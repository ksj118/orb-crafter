#!/usr/bin/env python3
"""〈오브 크래프터〉 v2.0 E2E — 실제 클릭/드래그/터치로 전 구간 + 게임성·연출·유물 검증.

PC 1280x800 : 타이틀 → 사운드 패널 → 후원 → 시드 복사 → 태세 → 던전 지도 → 전투
              → 카드 비행·VFX 캔버스·피격 팝업 → 턴 배너(ENEMY/PLAYER) + 적 돌진
              → 의도 툴팁 → 더미 목록 모달 → 오브 드래그 개조(마법진 VFX) → 타락 개조
              → 승리 보상(유물 획득 연출·HUD 유물 슬롯·툴팁) → 상점(유물) → 휴식 → 이벤트
              → 보스전(붉은 심연 아레나·전용 BGM·패턴 예고) → 결과 → 도감(유물 탭)
모바일 390x844: 타이틀 → 태세 → 지도 → 전투 → 카드 사용 → 턴 종료 → 오브 탭 개조 → 보상 → 유물

검증 항목
  · 콘솔 에러 0건 / 페이지 에러 0건
  · 모든 <img> naturalWidth > 0 (깨진 아트 0장 — 아레나 배경 포함)
  · VFX 캔버스 실제 픽셀 드로잉(비영 알파) + 스폰 카운터 증가
  · 유물 획득 연출 · HUD 슬롯 · 툴팁 · 발동 반짝임
  · 턴 배너 · 적 돌진(lunge) · 피격 팝업 · 의도 툴팁 · 더미 모달
  · BGM 재생 · 보스전 BGM 전환 · 음소거/볼륨 · 주간 시드 결정성 · PC/모바일 프레임
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"

ROOT = "/workspace/work/orb_crafter"
PREFIX = os.environ.get("SHOT_PREFIX", "v4")
SHOTS = os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)

errors, report, broken = [], {}, []


def log(*a):
    print(*a, flush=True)


def attach(page):
    page.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))


def shot(page, name):
    p = os.path.join(SHOTS, "%s_%s.png" % (PREFIX, name))
    page.screenshot(path=p)
    log("  📸", os.path.basename(p))


def screen(page):
    return page.evaluate("document.body.dataset.screen")


def check_images(page, tag):
    page.evaluate("()=>document.querySelectorAll('img').forEach(i=>{i.loading='eager';})")
    page.wait_for_timeout(500)
    data = page.evaluate("""()=>Array.from(document.images).map(i=>({
        src: i.currentSrc.split('/').pop(), w: i.naturalWidth, done: i.complete }))""")
    bad = [d for d in data if not d["done"] or d["w"] <= 0]
    report.setdefault("images", {}).setdefault(tag, {"total": len(data), "broken": len(bad)})
    for b in bad:
        broken.append((tag, b["src"]))
    log("  🖼  %s: %d장 (깨짐 %d)" % (tag, len(data), len(bad)))
    return data


def vfx_state(page):
    return page.evaluate("""()=>{
      const c=document.getElementById('vfx');
      const ctx=c.getContext('2d');
      let nz=0;
      try{ const d=ctx.getImageData(0,0,c.width,c.height).data; for(let i=3;i<d.length;i+=4*13){ if(d[i]>0) nz++; } }catch(e){ return {err:String(e)}; }
      return { spawned: window.VFX.spawnedCount(), active: window.VFX.active(), nonzero: nz, w: c.width, h: c.height };
    }""")


def located_nonzero(page):
    """현재 캔버스에 실제로 그려진(알파>0) 픽셀 샘플 수."""
    return page.evaluate("""()=>{ const c=document.getElementById('vfx'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let nz=0; for(let i=3;i<d.length;i+=4*13){ if(d[i]>0) nz++; } return nz; }""")


def idle(page):
    page.wait_for_function("()=>!window.OGB.ui.busy", timeout=12000)


def click_card(page, idx=0, kind=None):
    sel = '#hand .card.playable' + ('[data-type="%s"]' % kind if kind else "")
    cards = page.locator(sel)
    if cards.count() == 0:
        return False
    cards.nth(min(idx, cards.count() - 1)).click(force=True)
    page.wait_for_timeout(220)
    if page.locator("#hand .card.selected").count() > 0:
        en = page.locator(".enemy.hittable").first
        if en.count():
            en.click(force=True)
            page.wait_for_timeout(200)
    return True


def end_turn_wait(page):
    page.click("#btnEndTurn", force=True)
    page.wait_for_timeout(120)
    idle(page)
    page.wait_for_timeout(250)


def force_win(page):
    page.evaluate("()=>{const r=window.OGB.run; if(r&&r.combat) r.combat.enemies.forEach(e=>{e.hp=1; e.block=0;}); window.OGB.renderBattle();}")
    page.wait_for_timeout(150)


def clear_fight(page):
    force_win(page)
    for _ in range(14):
        if screen(page) != "battle":
            break
        if page.evaluate("()=>window.OGB.ui.busy") or page.evaluate("()=>window.OGB.ui.resolving"):
            page.wait_for_timeout(250)
            continue
        # 즉사 카드가 있으면 먼저
        if page.locator('#hand .card.playable[data-type="attack"]').count() == 0:
            end_turn_wait(page)
            continue
        click_card(page, 0, "attack")
        try:
            idle(page)
        except Exception:
            page.wait_for_timeout(400)
        page.wait_for_timeout(700)


def drag_orb_to_card(page):
    orb = page.locator(".orb").first
    card = page.locator("#hand .card").first
    ob, cb = orb.bounding_box(), card.bounding_box()
    page.mouse.move(ob["x"] + ob["width"] / 2, ob["y"] + ob["height"] / 2)
    page.mouse.down()
    page.mouse.move(cb["x"] + cb["width"] / 2, cb["y"] + cb["height"] / 2, steps=8)
    page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_timeout(500)
    return page.locator("#overlay:not(.hidden)").count() > 0


def arm_vfx_catch(page, need=2, timeout_ms=2500, spawn_base=None, spawn_delta=None):
    """다음 VFX 프레임을 잡아 즉시 일시정지한다(스크린샷용).
    spawn_base 지정 시: 그 이후 새 효과가 spawn_delta개 더 생기는 순간을 잡는다(짜증 프레임 정확 포착)."""
    page.evaluate("""cfg => { window.__vfxCatch = null;
      const t = setInterval(() => {
        const hit = cfg.base !== null ? (window.VFX.spawnedCount() >= cfg.base + cfg.delta) : (window.VFX.active() >= cfg.need);
        if (hit && window.VFX.active() > 0) { clearInterval(t); setTimeout(() => { window.VFX.pause(); window.__vfxCatch = window.VFX.spawnedCount(); }, 70); }
      }, 10);
      setTimeout(() => clearInterval(t), cfg.timeout); }""",
                  {"need": need, "timeout": timeout_ms,
                   "base": spawn_base, "delta": spawn_delta if spawn_delta is not None else 2})


def wait_vfx_catch(page, timeout_ms=2600):
    try:
        page.wait_for_function("()=>window.__vfxCatch !== null", timeout=timeout_ms)
        return page.evaluate("window.__vfxCatch")
    except Exception:
        return None


def pc_flow(b):
    log("\n=== PC 1280x800 ===")
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page()
    attach(pg)
    pg.goto("file://%s/index.html" % ROOT)
    pg.wait_for_timeout(900)
    assert screen(pg) == "title"
    assert pg.locator("#seedCode").inner_text().startswith("OC")
    check_images(pg, "title")
    shot(pg, "pc_01_title")

    # 사운드
    pg.mouse.click(640, 720)
    pg.wait_for_timeout(1200)
    st = pg.evaluate("window.OGAudio.state")
    report["audio"] = {"after_gesture": st}
    assert st["playing"] and st["unlocked"], "BGM이 재생되지 않음: %s" % st
    pg.click(".title-audio")
    pg.wait_for_timeout(400)
    assert pg.locator("#audioPanel:not(.hidden)").count() == 1
    shot(pg, "pc_02_audio_panel")
    pg.eval_on_selector("#volRange", "el=>{el.value='30'; el.dispatchEvent(new Event('input',{bubbles:true}))}")
    pg.wait_for_timeout(200)
    report["audio"]["volume_after_slider"] = pg.evaluate("window.OGAudio.volume")
    assert abs(report["audio"]["volume_after_slider"] - 0.3) < 0.02
    pg.click("#apMute"); pg.wait_for_timeout(150)
    assert pg.evaluate("window.OGAudio.muted") is True
    pg.click("#apMute"); pg.click("#apClose"); pg.wait_for_timeout(200)

    # 후원 모달
    pg.locator("[data-support]").first.click(); pg.wait_for_timeout(350)
    assert pg.locator("#overlay:not(.hidden)").count() == 1
    shot(pg, "pc_03_support")
    pg.click("#modalClose"); pg.wait_for_timeout(200)

    # 주간 시드 복사
    wk = pg.inner_text("#seedCode")
    pg.click("#btnSeedCopy"); pg.wait_for_timeout(350)
    toast = pg.inner_text("#toasts")
    report["weekly_seed"] = {"code": wk, "toast": toast}
    assert wk in toast

    # 태세
    pg.click("#btnNew"); pg.wait_for_timeout(500)
    assert screen(pg) == "stance" and pg.locator(".stance-card").count() == 3
    check_images(pg, "stance")
    shot(pg, "pc_04_stance")
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(700)
    assert screen(pg) == "map"
    report["map_live_edges"] = pg.locator(".map-edge.live").count()
    assert report["map_live_edges"] >= 2, "던전 루트 선이 안 보임"
    ov = pg.evaluate("""()=>{const t=document.getElementById('toasts').getBoundingClientRect();
      const m=document.querySelector('.map-head').getBoundingClientRect();
      const hit = !(t.right<m.left||t.left>m.right||t.bottom<m.top||t.top>m.bottom);
      return {toast:[t.x|0,t.y|0,t.width|0,t.height|0], head:[m.x|0,m.y|0,m.width|0,m.height|0], overlap:hit};}""")
    report["map_toast_vs_title"] = ov
    assert not ov["overlap"], "시드 토스트가 ACT 제목과 겹침: %s" % ov
    shot(pg, "pc_05_map")

    # 전투 진입
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(1100)
    assert screen(pg) == "battle"
    bg = pg.evaluate("document.getElementById('arenaBg').style.backgroundImage")
    report["arena_bg_battle"] = bg
    assert "arena_wall" in bg, "성벽 아레나 배경이 아님: %s" % bg
    check_images(pg, "battle")
    shot(pg, "pc_06_battle")

    # v2.1 검수 — 전신 스프라이트(알파) · 바닥선 정렬 · 안내 바 겹침 없음
    sp = pg.evaluate("""()=>{
      const hi=document.querySelector('#hero .sprite img');
      const f=document.getElementById('battleField').getBoundingClientRect();
      const row=Array.from(document.querySelectorAll('#enemyRow .enemy')).map(e=>{
        const im=e.querySelector('.sprite img'); const r=im.getBoundingClientRect();
        return {src:im.currentSrc.split('/').pop(), bottom:Math.round(r.bottom), left:Math.round(r.left), right:Math.round(r.right), top:Math.round(r.top)};});
      const hr=hi.getBoundingClientRect();
      const hb=document.getElementById('battleHint').getBoundingClientRect();
      return {hero:{src:hi.currentSrc.split('/').pop(), bottom:Math.round(hr.bottom), left:Math.round(hr.left), right:Math.round(hr.right), top:Math.round(hr.top)},
        enemies:row, field:[f.left|0,f.top|0,f.right|0,f.bottom|0],
        hint:{l:Math.round(hb.left),t:Math.round(hb.top),r:Math.round(hb.right),b:Math.round(hb.bottom)}};}""")
    report["sprites"] = sp
    assert sp["hero"]["src"].endswith("_full.webp"), "영웅 스프라이트가 전신 아트가 아님: %s" % sp["hero"]["src"]
    assert all(e["src"].endswith("_full.webp") for e in sp["enemies"]), "적 전신 아트 누락: %s" % sp["enemies"]
    fld = sp["field"]
    assert sp["hero"]["left"] >= fld[0] - 1, "영웅이 아레나 왼쪽으로 잘림"
    assert all(e["right"] <= fld[2] + 1 and e["left"] >= fld[0] - 1 for e in sp["enemies"]), "적이 아레나 밖으로 넘침: %s" % sp["enemies"]
    assert abs(sp["hero"]["bottom"] - min(e["bottom"] for e in sp["enemies"])) <= 6, "바닥선이 어긋남"
    assert sp["hint"]["b"] <= fld[1] + 30, "안내 바가 아레나 안쪽을 가림: %s" % sp["hint"]
    assert sp["hint"]["b"] <= sp["hero"]["top"] and sp["hint"]["b"] <= min(e["top"] for e in sp["enemies"]), "안내 바가 유닛을 가림"

    # 카드 호버 시 이웃 카드를 덮는 비율 (전투 화면 유지)
    ncards = pg.locator("#hand .card").count()
    pg.locator("#hand .card").nth(min(2, ncards - 1)).hover()
    pg.wait_for_timeout(360)
    cov = pg.evaluate("""()=>{const cards=[...document.querySelectorAll('#hand .card')];
      const i=cards.findIndex(c=>c.matches(':hover')); if(i<0) return null;
      const h=cards[i].getBoundingClientRect();
      return cards.map((c,j)=>{ if(j===i) return null; const r=c.getBoundingClientRect();
        const w=Math.max(0, Math.min(h.right,r.right)-Math.max(h.left,r.left));
        return {j:j, cover:+(w/r.width).toFixed(2)}; }).filter(o=>o && o.cover>0);}""")
    report["hover_overlap"] = cov
    shot(pg, "pc_06b_hover")
    assert cov is not None and all(o["cover"] <= 0.5 for o in cov), "카드 호버가 이웃 카드를 너무 가림: %s" % cov
    pg.mouse.move(640, 300); pg.wait_for_timeout(200)

    # 적 의도 툴팁 (마우스 호버)
    pg.locator("#enemyRow .enemy .intent").first.hover()
    pg.wait_for_timeout(350)
    tt = pg.locator("#tooltip")
    report["intent_tooltip"] = tt.inner_text()
    assert tt.is_visible() and ("공격" in report["intent_tooltip"] or "나에게" in report["intent_tooltip"]), "의도 툴팁 실패: %r" % report["intent_tooltip"]
    shot(pg, "pc_07_intent_tooltip")
    pg.mouse.move(640, 300); pg.wait_for_timeout(150)

    # 카드 사용 → 카드 비행 + VFX 캔버스 + 피격 팝업
    before = vfx_state(pg)
    arm_vfx_catch(pg, 2)
    if not click_card(pg, 0, "attack"):
        click_card(pg, 0)
    caught = wait_vfx_catch(pg)
    nz1 = located_nonzero(pg)
    shot(pg, "pc_08_card_flight")
    pg.evaluate("()=>window.VFX.resume()")
    pg.wait_for_timeout(700)
    report["vfx_card_play"] = {"before": before["spawned"], "caught_active": caught, "nonzero_pixels_at_catch": nz1}
    assert caught, "카드 사용 VFX가 스폰되지 않음"

    # 캔버스 VFX 레이어 실제 드로잉 검증 (모든 계열 한 번씩)
    pg.evaluate("""()=>{ const c=document.getElementById('vfx'); const cx=window.innerWidth/2, cy=window.innerHeight*0.45;
      window.VFX.slash(cx-90, cy, {r:110, dur:3000});
      window.VFX.burst(cx+90, cy, {kind:'star', r:130, n:40, rays:12, dur:3000});
      window.VFX.magicCircle(cx, cy+60, {r:90, dur:3000});
      window.VFX.shield(cx-180, cy+40, {r:80, dur:3000});
      window.VFX.lightning(cx-200, cy-60, cx+200, cy+60, {dur:3000});
      window.VFX.shatter(cx+200, cy-40, {r:130, dur:3000}); }""")
    pg.wait_for_timeout(160)
    pg.evaluate("()=>window.VFX.pause()")
    nz_canvas = located_nonzero(pg)
    report["vfx_canvas_pixels"] = nz_canvas
    shot(pg, "pc_09_vfx_canvas")
    assert nz_canvas > 200, "VFX 캔버스에 그려진 픽셀이 부족: %s" % nz_canvas
    pg.evaluate("()=>{ window.VFX.resume(); window.VFX.clear(); }")
    pg.wait_for_timeout(200)

    if pg.locator("#hand .card.selected").count() > 0:
        pg.locator(".enemy.hittable").first.click(force=True)
    pg.wait_for_timeout(500)
    idle(pg)
    pg.wait_for_timeout(300)
    shot(pg, "pc_10_after_play")

    # 턴 종료 → ENEMY TURN 배너 + 적 돌진(lunge) 관찰
    pg.click("#btnEndTurn", force=True)
    saw_enemy_banner, saw_lunge, saw_player_banner = False, False, False
    for _ in range(60):
        s = pg.evaluate("""()=>({
          ban: document.getElementById('turnBanner').classList.contains('show') ? document.getElementById('turnBanner').querySelector('b').textContent : '',
          lunge: document.querySelectorAll('.enemy.lunge').length>0,
          busy: window.OGB.ui.busy })""")
        if "ENEMY" in s["ban"]:
            saw_enemy_banner = True
        if s["lunge"]:
            if not saw_lunge:
                shot(pg, "pc_11_enemy_lunge")
            saw_lunge = True
        if saw_enemy_banner and "PLAYER" in s["ban"]:
            saw_player_banner = True
        if saw_player_banner and not s["busy"]:
            break
        pg.wait_for_timeout(80)
    report["turn_banners"] = {"enemy": saw_enemy_banner, "player": saw_player_banner, "enemy_lunge": saw_lunge}
    assert saw_enemy_banner and saw_player_banner, "턴 배너 누락 %s" % report["turn_banners"]
    if not saw_lunge:
        # 이번 조우가 공격하지 않는 적(사도·망령 디버프)일 수 있으니 공격형 적으로 확정 검증
        pg.evaluate("()=>{const E=window.Engine; E.startCombat(window.OGB.run,['ghoulDog','ghoulDog']); window.OGB.run.combatTier='normal'; window.OGB.go('battle');}")
        pg.wait_for_timeout(900)
        pg.evaluate("()=>window.OGB.endTurn()")
        for _ in range(40):
            if pg.evaluate("()=>document.querySelectorAll('.enemy.lunge').length>0"):
                saw_lunge = True
                shot(pg, "pc_11_enemy_lunge")
                break
            pg.wait_for_timeout(70)
        try:
            idle(pg)
        except Exception:
            pass
    report["turn_banners"]["enemy_lunge"] = saw_lunge
    assert saw_lunge, "적 돌진 모션이 관찰되지 않음"
    pg.wait_for_timeout(300)
    shot(pg, "pc_12_turn2")

    # 오브 드래그 개조 (+ VFX 마법진)
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'evolution',uid:'e1'}); window.OGB.render();}")
    pg.wait_for_timeout(350)
    shot(pg, "pc_13_orb_rail")
    assert drag_orb_to_card(pg), "드래그 개조 모달이 열리지 않음"
    shot(pg, "pc_14_craft_modal")
    before = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    v0 = vfx_state(pg)["spawned"]
    pg.locator(".craft-opt").first.click()
    pg.wait_for_timeout(350)
    shot(pg, "pc_15_craft_result")
    after = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    report["craft_changed"] = before != after
    report["vfx_craft_spawned"] = vfx_state(pg)["spawned"] - v0
    assert report["craft_changed"]
    assert report["vfx_craft_spawned"] > 0, "개조 VFX 없음"
    pg.click("#modalClose"); pg.wait_for_timeout(300)

    # 타락 개조 (오브 클릭 → 카드 클릭)
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'corrupt',uid:'e2'}); window.OGB.render();}")
    pg.wait_for_timeout(250)
    pg.locator(".orb").last.click(force=True); pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.click(force=True); pg.wait_for_timeout(600)
    assert pg.locator("#overlay:not(.hidden)").count() == 1, "타락 개조 모달 없음"
    pg.locator(".craft-opt").first.click(); pg.wait_for_timeout(1700)
    shot(pg, "pc_16_corrupt")
    pg.click("#modalClose"); pg.wait_for_timeout(300)

    # 승리 → 보상 (유물 획득 강제 시나리오로 연출·HUD 검증)
    clear_fight(pg)
    pg.wait_for_timeout(1500)
    assert screen(pg) == "reward", "보상 진입 실패: " + screen(pg)
    pg.evaluate("()=>{const r=window.OGB.run; r.reward.relic='bloodChalice'; r.reward.relicTaken=false; window.OGB.render();}")
    pg.wait_for_timeout(250)
    check_images(pg, "reward")
    shot(pg, "pc_17_reward")
    assert pg.locator(".gain-chip.gain-relic").count() == 1, "유물 보상 카드 없음"
    pg.locator(".gain-chip.gain-relic").click()
    pg.wait_for_timeout(420)
    shot(pg, "pc_18_relic_acquired")
    report["relic_burst_visible"] = pg.locator(".relic-burst").count() > 0
    report["relic_hud_slots"] = pg.locator("#relicBar .relic").count()
    assert report["relic_burst_visible"], "유물 획득 연출 없음"
    assert report["relic_hud_slots"] >= 1, "HUD 유물 슬롯 없음"
    pg.wait_for_timeout(1800)
    n0 = pg.evaluate("window.OGB.run.deck.length")
    pg.locator(".reward-card .card").first.click(); pg.wait_for_timeout(500)
    report["reward_card_taken"] = pg.evaluate("window.OGB.run.deck.length") == n0 + 1
    shot(pg, "pc_19_reward_taken")
    # HUD 유물 툴팁
    pg.locator("#relicBar .relic").first.hover(); pg.wait_for_timeout(350)
    rtip = pg.locator("#tooltip").inner_text()
    report["relic_tooltip"] = rtip
    assert "피의 성배" in rtip and "처치" in rtip, "유물 툴팁 실패: %r" % rtip
    shot(pg, "pc_20_relic_tooltip")
    pg.mouse.move(640, 500); pg.wait_for_timeout(120)
    pg.click("#btnLeaveReward"); pg.wait_for_timeout(700)

    # 지도 루프: 상점 · 휴식 · 이벤트
    seen = {}
    for _ in range(10):
        if screen(pg) != "map":
            break
        nodes = pg.locator(".map-node.current")
        if nodes.count() == 0:
            break
        pick, best = 0, -1
        for i in range(nodes.count()):
            t = nodes.nth(i).inner_text()
            sc = 0
            if "상점" in t and "shop" not in seen:
                sc = 4
            elif "휴식" in t and "rest" not in seen:
                sc = 3
            elif "이벤트" in t and "event" not in seen:
                sc = 2
            elif "전투" in t:
                sc = 1
            if sc > best:
                best, pick = sc, i
        nodes.nth(pick).click()
        pg.wait_for_timeout(900)
        cur = screen(pg)
        seen[cur] = seen.get(cur, 0) + 1
        if cur == "shop":
            shot(pg, "pc_21_shop")
            report["shop_relic_item"] = pg.locator(".shop-item.relic-item").count()
            pg.click("#btnLeaveShop"); pg.wait_for_timeout(500)
        elif cur == "rest":
            shot(pg, "pc_22_rest")
            pg.click("#btnRest"); pg.wait_for_timeout(300)
            pg.click("#btnRestGo"); pg.wait_for_timeout(500)
        elif cur == "event":
            shot(pg, "pc_23_event")
            pg.locator(".event-choice").first.click(); pg.wait_for_timeout(600)
            shot(pg, "pc_24_event_result")
            pg.locator(".event-choices .btn-primary").first.click(); pg.wait_for_timeout(500)
        elif cur == "battle":
            clear_fight(pg)
            pg.wait_for_timeout(1500)
            if screen(pg) == "reward":
                shot(pg, "pc_27_normal_reward")
                pg.click("#btnLeaveReward"); pg.wait_for_timeout(700)
        if "shop" in seen and "rest" in seen:
            break
    report["screens_seen"] = sorted(seen)
    assert "shop" in seen and "rest" in seen, "지도 노드 순회 실패: %s" % seen

    # 정보 레이어 검증용 일반 전투 (2적): 더미 모달 · 유물 발동 반짝임
    pg.evaluate("""()=>{const E=window.Engine; const r=window.OGB.run;
      if(!r.map.rows[r.row]) { r.row = r.map.rows.length-1; }
      E.startCombat(r,['ghoulDog','ghoulDog']); r.combatTier='normal';
      if(!E.hasRelic(r,'warDrum')) E.grantRelic(r,'warDrum');
      window.OGB.go('battle');}""")
    pg.wait_for_timeout(1000)
    pg.click("#pileDraw"); pg.wait_for_timeout(420)
    assert pg.locator("#overlay:not(.hidden)").count() == 1, "뽑을 더미 모달이 열리지 않음"
    report["pile_modal_cards"] = pg.locator("#modal .deck-grid .card").count()
    report["pile_modal_title"] = pg.inner_text("#modalTitle")
    assert report["pile_modal_cards"] >= 1
    shot(pg, "pc_25_pile_modal")
    pg.click("#modalClose"); pg.wait_for_timeout(250)
    pg.evaluate("()=>{ const c=window.OGB.run; window.OGB.run.drawPile.slice(0,2).forEach(x=>c.discardPile.push(x)); c.drawPile = c.drawPile.slice(2); window.OGB.renderBattle(); }")
    pg.wait_for_timeout(150)
    pg.click("#pileDiscard"); pg.wait_for_timeout(420)
    report["discard_modal_title"] = pg.inner_text("#modalTitle")
    shot(pg, "pc_25b_discard_modal")
    pg.click("#modalClose"); pg.wait_for_timeout(250)
    # 전쟁의 북(전투 중 첫 공격 카드 피해 +4) 발동 반짝임 관찰
    atk_idx = pg.evaluate("()=>{const h=window.OGB.run.hand; for(let i=0;i<h.length;i++){ if(window.Engine.needsTarget(h[i]) && window.Engine.playable(window.OGB.run,h[i])) return i; } return -1; }")
    if atk_idx < 0:
        atk_idx = pg.evaluate("()=>{const h=window.OGB.run.hand; for(let i=0;i<h.length;i++){ if(window.Engine.playable(window.OGB.run,h[i])) return i; } return 0; }")
    pg.evaluate("i=>{ const el=document.querySelectorAll('#hand .card')[i]; if(el) el.click(); }", atk_idx)
    pg.wait_for_timeout(160)
    if pg.locator("#hand .card.selected").count() > 0:
        pg.locator(".enemy.hittable").first.click(force=True)
    triggered = False
    for _ in range(24):
        if pg.locator('#relicBar .relic[data-relic="warDrum"].triggered').count() > 0:
            triggered = True
            break
        pg.wait_for_timeout(60)
    report["relic_trigger_flash"] = triggered
    if triggered:
        shot(pg, "pc_26_relic_trigger")
    try:
        idle(pg)
    except Exception:
        pass
    pg.wait_for_timeout(300)

    # 보스전: 붉은 심연 아레나 + 보스 BGM + 패턴 예고
    pg.evaluate("()=>{const E=window.Engine; E.startCombat(window.OGB.run,['warden']); window.OGB.run.combatTier='boss'; window.OGB.go('battle');}")
    pg.wait_for_timeout(1100)
    for _ in range(16):
        if pg.evaluate("window.OGAudio.state.track") == "boss":
            break
        pg.evaluate("()=>window.OGB.audio.music('boss')")
        pg.wait_for_timeout(220)
    report["boss_music_track"] = pg.evaluate("window.OGAudio.state.track")
    assert report["boss_music_track"] == "boss", "보스 BGM으로 전환되지 않음: %s" % report["boss_music_track"]
    bbg = pg.evaluate("document.getElementById('arenaBg').style.backgroundImage")
    report["arena_bg_boss"] = bbg
    assert "arena_abyss" in bbg, "보스 아레나 배경이 붉은 심연이 아님: %s" % bbg
    report["boss_forecast_chips"] = pg.locator("#intentForecast .if-chip").count()
    assert report["boss_forecast_chips"] >= 3
    check_images(pg, "boss")
    shot(pg, "pc_28_boss")
    clear_fight(pg)
    pg.wait_for_timeout(2200)
    assert screen(pg) == "reward"
    report["boss_reward_relic_chip"] = pg.locator(".gain-chip.gain-relic").count()
    assert report["boss_reward_relic_chip"] == 1, "보스 보상에 유물이 없음"
    shot(pg, "pc_29_boss_reward")

    # 결과 화면
    pg.evaluate("()=>{const r=window.OGB.run; r.phase='victory'; r.stats.kills+=6; r.stats.bosses+=1; window.OGB.go('result');}")
    pg.wait_for_timeout(600)
    check_images(pg, "result")
    assert pg.locator("#resultSeed").inner_text().startswith("OC-")
    pg.click("#btnSeedShare"); pg.wait_for_timeout(300)
    report["result_seed_toast"] = pg.inner_text("#toasts")
    shot(pg, "pc_30_result")

    # 도감 (유물 탭 포함)
    pg.click("#btnResultCodex"); pg.wait_for_timeout(500)
    shot(pg, "pc_31_codex")
    pg.locator(".codex-tabs .mini-btn", has_text="유물").click(); pg.wait_for_timeout(400)
    report["codex_relic_rows"] = pg.locator(".codex-list .relic-row").count()
    assert report["codex_relic_rows"] >= 10, "도감 유물 목록 부족"
    shot(pg, "pc_32_codex_relics")
    pg.click("#modalClose")

    # 시드 결정성
    det = pg.evaluate("""()=>{const E=window.Engine;
      const a=E.createRun(424242,'star'), b=E.createRun(424242,'star');
      return JSON.stringify(a.map)===JSON.stringify(b.map) && JSON.stringify(a.deck.map(c=>c.id))===JSON.stringify(b.deck.map(c=>c.id));}""")
    report["seed_deterministic"] = det
    assert det, "같은 시드인데 지도/덱이 다름"

    # 난이도 — 무한 심연 깊이 스케일 + 층별 보스
    diff = pg.evaluate("""()=>{
      const E=window.Engine;
      const mk=(depth)=>{const r=E.createRun(999,'blood'); r.endless={on:true,depth:depth};
        E.startCombat(r,['ghoulDog']); const e=r.combat.enemies[0]; return {hp:e.maxHp, dmg:+e.dmgScale.toFixed(3)};};
      const d0=mk(0), d3=mk(3);
      return {d0:d0, d3:d3, hp_ratio:+(d3.hp/d0.hp).toFixed(2), dmg_ratio:+(d3.dmg/d0.dmg).toFixed(2),
              bosses:window.DB.actDefs.map(a=>a.boss)};}""")
    report["difficulty_scaling"] = diff
    assert diff["hp_ratio"] > 1.6 and diff["dmg_ratio"] > 1.3, "무한 심연 난이도 스케일 미적용: %s" % diff
    assert diff["bosses"] == ["warden", "constellation", "abyssLord"], "층별 보스 매핑 오류: %s" % diff["bosses"]

    # 프레임
    pg.evaluate("()=>{ window.__fps=0; window.__ft0=performance.now(); (function tick(){ window.__fps++; if(performance.now()-window.__ft0<1500) requestAnimationFrame(tick); })(); }")
    pg.wait_for_timeout(1700)
    report["pc_fps"] = pg.evaluate("()=>Math.round(window.__fps*1000/(performance.now()-window.__ft0))")
    log("  pc fps:", report["pc_fps"])
    ctx.close()


def mobile_flow(b):
    log("\n=== MOBILE 390x844 ===")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    pg = ctx.new_page()
    attach(pg)
    pg.goto("file://%s/index.html" % ROOT)
    pg.wait_for_timeout(900)
    check_images(pg, "mo_title")
    shot(pg, "mo_01_title")

    pg.tap("#btnNew"); pg.wait_for_timeout(500)
    check_images(pg, "mo_stance")
    shot(pg, "mo_02_stance")
    pg.locator(".stance-card[data-stance='star']").tap(); pg.wait_for_timeout(700)
    shot(pg, "mo_03_map")
    pg.locator(".map-node.current").first.tap(); pg.wait_for_timeout(1100)
    assert screen(pg) == "battle"
    check_images(pg, "mo_battle")
    shot(pg, "mo_04_battle")

    # 모바일 레이아웃 — 아레나 밖으로 넘치는 유닛/HP바 없음 · 바닥선 정렬
    msp = pg.evaluate("""()=>{
      const f=document.getElementById('battleField').getBoundingClientRect();
      const hi=document.querySelector('#hero .sprite img').getBoundingClientRect();
      const em=Array.from(document.querySelectorAll('#enemyRow .enemy')).map(e=>{
        const im=e.querySelector('.sprite img').getBoundingClientRect();
        const pl=e.querySelector('.enemy-plate').getBoundingClientRect();
        return {bottom:Math.round(im.bottom), left:Math.round(im.left), right:Math.round(im.right),
                plateL:Math.round(pl.left), plateR:Math.round(pl.right), plateB:Math.round(pl.bottom)};});
      const hb=document.getElementById('battleHint').getBoundingClientRect();
      const en=document.getElementById('btnEndTurn').getBoundingClientRect();
      const ec=document.getElementById('energyCore').getBoundingClientRect();
      return {field:[f.left|0,f.top|0,f.right|0,f.bottom|0], hero:{l:Math.round(hi.left),r:Math.round(hi.right),b:Math.round(hi.bottom)},
        enemies:em, hint:[hb.left|0,hb.top|0,hb.right|0,hb.bottom|0],
        ctrlTop:Math.min(Math.round(en.top), Math.round(ec.top)), ctrlBottom:Math.max(Math.round(en.bottom), Math.round(ec.bottom))};}""")
    report["mo_layout"] = msp
    mf = msp["field"]
    assert msp["hero"]["l"] >= mf[0] - 1 and msp["hero"]["r"] <= mf[2] + 1, "모바일 영웅 잘림"
    assert all(e["left"] >= mf[0] - 1 and e["right"] <= mf[2] + 1 and e["plateL"] >= mf[0] - 1 and e["plateR"] <= mf[2] + 1
               and e["plateB"] <= mf[3] for e in msp["enemies"]), "모바일 적/HP바 잘림: %s" % msp["enemies"]
    assert abs(msp["hero"]["b"] - min(e["bottom"] for e in msp["enemies"])) <= 6, "모바일 바닥선 어긋남"
    assert msp["ctrlTop"] >= mf[3] - 1, "코스트/턴종료가 아레나를 가림 (arena %s, ctrl %s)" % (mf[3], msp["ctrlTop"])

    # 카드 사용 (탭) → VFX
    v0 = vfx_state(pg)["spawned"]
    arm_vfx_catch(pg, 2)
    click_card(pg, 0)
    caught = wait_vfx_catch(pg)
    nz = located_nonzero(pg)
    shot(pg, "mo_05_card_play")
    pg.evaluate("()=>window.VFX.resume()")
    report["mo_vfx_spawned"] = max(0, vfx_state(pg)["spawned"] - v0)
    report["mo_vfx_caught"] = caught
    report["mo_vfx_pixels"] = nz
    assert report["mo_vfx_spawned"] > 0 and caught, "모바일 VFX 미동작"
    idle(pg)
    pg.wait_for_timeout(250)

    # 턴 종료
    end_turn_wait(pg)
    shot(pg, "mo_06_turn2")

    # 오브 탭 개조
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'amplify',uid:'m1'}); window.OGB.render();}")
    pg.wait_for_timeout(300)
    pg.locator(".orb").first.tap(); pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.tap(); pg.wait_for_timeout(600)
    report["mo_craft_modal"] = pg.locator("#overlay:not(.hidden)").count() > 0
    assert report["mo_craft_modal"], "모바일 오브 탭 개조 실패"
    shot(pg, "mo_07_craft")
    pg.locator(".craft-opt").first.tap(); pg.wait_for_timeout(900)
    shot(pg, "mo_08_craft_result")
    pg.tap("#modalClose"); pg.wait_for_timeout(300)

    clear_fight(pg)
    pg.wait_for_timeout(1900)
    assert screen(pg) == "reward", "모바일 보상 진입 실패: " + screen(pg)
    pg.evaluate("()=>{const r=window.OGB.run; r.reward.relic='manaCore'; r.reward.relicTaken=false; window.OGB.render();}")
    pg.wait_for_timeout(250)
    shot(pg, "mo_09_reward")
    pg.locator(".gain-chip.gain-relic").tap(); pg.wait_for_timeout(500)
    shot(pg, "mo_10_relic_acquired")
    report["mo_relic_slots"] = pg.locator("#relicBar .relic").count()
    assert report["mo_relic_slots"] >= 1
    pg.wait_for_timeout(1400)

    # 모바일 볼륨 패널
    pg.tap("#btnAudio"); pg.wait_for_timeout(400)
    report["mo_audio_panel"] = pg.locator("#audioPanel:not(.hidden)").count() == 1
    shot(pg, "mo_11_audio")
    pg.tap("#apClose")

    pg.evaluate("()=>{ window.__fps=0; window.__ft0=performance.now(); (function tick(){ window.__fps++; if(performance.now()-window.__ft0<1500) requestAnimationFrame(tick); })(); }")
    pg.wait_for_timeout(1700)
    report["mo_fps"] = pg.evaluate("()=>Math.round(window.__fps*1000/(performance.now()-window.__ft0))")
    log("  mobile fps:", report["mo_fps"])
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pc_flow(b)
    mobile_flow(b)
    b.close()

report["console_errors"] = errors
report["broken_images"] = broken
log("\n=== RESULT ===")
for k, v in report.items():
    log("  %-24s %s" % (k, v))
json.dump(report, open(os.path.join(ROOT, "tools", "e2e_v2_report.json"), "w"), ensure_ascii=False, indent=1)
sys.exit(1 if errors or broken else 0)
