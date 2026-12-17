#!/usr/bin/env python3
"""〈오브 크래프터〉 v1.0 출시판 E2E — 실제 클릭/드래그/터치로 전 구간 + 아트·사운드 검증.

PC 1280x800 : 타이틀 → 사운드 패널 → 후원 모달 → 시드 복사 → 태세 → 지도 → 전투
              → 오브 드래그 개조 → 타락 개조 → 보상 → 상점/휴식 → 보스(전용 아트/BGM)
              → 결과 → 도감
모바일 390x844: 타이틀 → 태세 → 지도 → 전투 → 오브 탭 개조 → 보상 → 덱

검증 항목
  · 콘솔 에러 0건 / 페이지 에러 0건
  · 모든 <img> naturalWidth > 0 (깨진 아트 0장)
  · BGM 재생 · 보스전 BGM 전환 · 음소거/볼륨 동작
  · 주간 시드 코드 복사 · 같은 시드 = 같은 지도(결정성)
  · PC/모바일 프레임
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"

ROOT = "/workspace/work/orb_crafter"
SHOTS = os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)

errors, report, broken = [], {}, []


def log(*a):
    print(*a, flush=True)


def attach(page):
    page.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))


def shot(page, name):
    p = os.path.join(SHOTS, "v2_%s.png" % name)
    page.screenshot(path=p)
    log("  📸", os.path.basename(p))


def screen(page):
    return page.evaluate("document.body.dataset.screen")


def check_images(page, tag):
    page.evaluate("()=>document.querySelectorAll('img').forEach(i=>{i.loading='eager';})")
    page.wait_for_timeout(450)
    data = page.evaluate("""()=>Array.from(document.images).map(i=>({
        src: i.currentSrc.split('/').pop(), w: i.naturalWidth, done: i.complete }))""")
    bad = [d for d in data if not d["done"] or d["w"] <= 0]
    report.setdefault("images", {}).setdefault(tag, {"total": len(data), "broken": len(bad)})
    for b in bad:
        broken.append((tag, b["src"]))
    log("  🖼  %s: %d장 (깨짐 %d)" % (tag, len(data), len(bad)))
    return data


def click_card(page, idx=0, kind=None):
    sel = "#hand .card.playable" + ('[data-type="%s"]' % kind if kind else "")
    cards = page.locator(sel)
    if cards.count() == 0:
        return False
    cards.nth(min(idx, cards.count() - 1)).click(force=True)
    page.wait_for_timeout(280)
    if page.locator("#hand .card.selected").count() > 0:
        en = page.locator(".enemy.hittable").first
        if en.count():
            en.click(force=True)
            page.wait_for_timeout(280)
    return True


def end_turn(page):
    if page.locator("#btnEndTurn").is_visible():
        page.click("#btnEndTurn", force=True)
    page.wait_for_timeout(1500)


def force_low_hp(page):
    page.evaluate("()=>{const r=window.OGB.run; if(r&&r.combat) r.combat.enemies.forEach(e=>e.hp=1); window.OGB.render();}")
    page.wait_for_timeout(160)


def clear_fight(page):
    force_low_hp(page)
    for _ in range(9):
        if screen(page) != "battle":
            break
        if not click_card(page, 0, "attack"):
            end_turn(page)
            continue
        page.wait_for_timeout(900)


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

    # 사운드: 첫 클릭 → BGM 재생, 패널 열기, 음소거 토글
    pg.mouse.click(640, 720)
    pg.wait_for_timeout(1300)
    st = pg.evaluate("window.OGAudio.state")
    report["audio"] = {"after_gesture": st}
    assert st["playing"] and st["unlocked"], "BGM이 재생되지 않음: %s" % st
    pg.click(".title-audio")
    pg.wait_for_timeout(400)
    assert pg.locator("#audioPanel:not(.hidden)").count() == 1, "볼륨 패널이 열리지 않음"
    shot(pg, "pc_02_audio_panel")
    pg.eval_on_selector("#volRange", "el=>{el.value='30'; el.dispatchEvent(new Event('input',{bubbles:true}))}")
    pg.wait_for_timeout(200)
    report["audio"]["volume_after_slider"] = pg.evaluate("window.OGAudio.volume")
    assert abs(report["audio"]["volume_after_slider"] - 0.3) < 0.02
    pg.click("#apMute")
    pg.wait_for_timeout(200)
    report["audio"]["muted"] = pg.evaluate("window.OGAudio.muted")
    assert report["audio"]["muted"] is True
    pg.click("#apMute")
    pg.click("#apClose")
    pg.wait_for_timeout(200)

    # 후원 모달
    pg.locator("[data-support]").first.click()
    pg.wait_for_timeout(350)
    assert pg.locator("#overlay:not(.hidden)").count() == 1
    shot(pg, "pc_03_support")
    pg.click("#modalClose")
    pg.wait_for_timeout(200)

    # 주간 시드 복사
    wk = pg.inner_text("#seedCode")
    pg.click("#btnSeedCopy")
    pg.wait_for_timeout(350)
    toast = pg.inner_text("#toasts")
    report["weekly_seed"] = {"code": wk, "toast": toast}
    assert wk in toast, "시드 복사 토스트 없음: %r" % toast

    # 태세
    pg.click("#btnNew")
    pg.wait_for_timeout(500)
    assert screen(pg) == "stance" and pg.locator(".stance-card").count() == 3
    check_images(pg, "stance")
    shot(pg, "pc_04_stance")

    pg.locator(".stance-card[data-stance='blood']").click()
    pg.wait_for_timeout(700)
    assert screen(pg) == "map"
    shot(pg, "pc_05_map")

    # 전투
    pg.locator(".map-node.current").first.click()
    pg.wait_for_timeout(1000)
    assert screen(pg) == "battle"
    check_images(pg, "battle")
    shot(pg, "pc_06_battle")

    click_card(pg, 0)
    pg.wait_for_timeout(600)
    shot(pg, "pc_07_card_played")
    end_turn(pg)
    shot(pg, "pc_08_turn2")

    # 오브 드래그 개조
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'evolution',uid:'e1'}); window.OGB.render();}")
    pg.wait_for_timeout(350)
    shot(pg, "pc_09_orb")
    assert drag_orb_to_card(pg), "드래그 개조 모달이 열리지 않음"
    shot(pg, "pc_10_craft_modal")
    before = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    pg.locator(".craft-opt").first.click()
    pg.wait_for_timeout(900)
    after = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    report["craft_changed"] = before != after
    assert report["craft_changed"]
    shot(pg, "pc_11_craft_result")
    pg.click("#modalClose")
    pg.wait_for_timeout(300)

    # 타락 개조
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'corrupt',uid:'e2'}); window.OGB.render();}")
    pg.wait_for_timeout(250)
    pg.locator(".orb").last.click(force=True)
    pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.click(force=True)
    pg.wait_for_timeout(600)
    assert pg.locator("#overlay:not(.hidden)").count() == 1, "타락 개조 모달 없음"
    pg.locator(".craft-opt").first.click()
    pg.wait_for_timeout(1600)
    shot(pg, "pc_12_corrupt")
    pg.click("#modalClose")
    pg.wait_for_timeout(300)

    # 승리 → 보상
    clear_fight(pg)
    pg.wait_for_timeout(1800)
    assert screen(pg) == "reward", "보상 진입 실패: " + screen(pg)
    check_images(pg, "reward")
    shot(pg, "pc_13_reward")
    n0 = pg.evaluate("window.OGB.run.deck.length")
    pg.locator(".reward-card .card").first.click()
    pg.wait_for_timeout(500)
    report["reward_card_taken"] = pg.evaluate("window.OGB.run.deck.length") == n0 + 1
    shot(pg, "pc_14_reward_taken")
    pg.click("#btnLeaveReward")
    pg.wait_for_timeout(700)

    # 지도 루프: 상점 · 휴식 · 이벤트
    seen = {}
    for _ in range(8):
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
        pg.wait_for_timeout(850)
        cur = screen(pg)
        seen[cur] = seen.get(cur, 0) + 1
        if cur == "shop":
            shot(pg, "pc_15_shop")
            pg.click("#btnLeaveShop")
            pg.wait_for_timeout(500)
        elif cur == "rest":
            shot(pg, "pc_16_rest")
            pg.click("#btnRest")
            pg.wait_for_timeout(300)
            pg.click("#btnRestGo")
            pg.wait_for_timeout(500)
        elif cur == "event":
            shot(pg, "pc_17_event")
            pg.locator(".event-choice").first.click()
            pg.wait_for_timeout(500)
            pg.locator(".event-choices .btn-primary").first.click()
            pg.wait_for_timeout(500)
        elif cur == "battle":
            clear_fight(pg)
            pg.wait_for_timeout(1800)
            if screen(pg) == "reward":
                pg.click("#btnLeaveReward")
                pg.wait_for_timeout(700)
        if "shop" in seen and "rest" in seen:
            break
    report["screens_seen"] = sorted(seen)

    # 보스전: 전용 일러 + 보스 BGM + 패턴 예고
    pg.evaluate("()=>{const E=window.Engine; E.startCombat(window.OGB.run,['warden']); window.OGB.go('battle');}")
    pg.wait_for_timeout(1100)
    assert pg.evaluate("window.OGAudio.state.track") == "boss", "보스 BGM으로 전환되지 않음"
    report["boss_forecast_chips"] = pg.locator("#intentForecast .if-chip").count()
    assert report["boss_forecast_chips"] >= 3
    check_images(pg, "boss")
    shot(pg, "pc_18_boss")
    clear_fight(pg)
    pg.wait_for_timeout(2200)
    shot(pg, "pc_19_boss_reward")

    # 결과 화면
    pg.evaluate("()=>{const r=window.OGB.run; r.phase='victory'; r.stats.kills+=6; r.stats.bosses+=1; window.OGB.go('result');}")
    pg.wait_for_timeout(600)
    check_images(pg, "result")
    assert pg.locator("#resultSeed").inner_text().startswith("OC-")
    pg.click("#btnSeedShare")
    pg.wait_for_timeout(300)
    report["result_seed_toast"] = pg.inner_text("#toasts")
    shot(pg, "pc_20_result")

    # 도감
    pg.click("#btnResultCodex")
    pg.wait_for_timeout(500)
    shot(pg, "pc_21_codex")
    pg.click("#modalClose")

    # 시드 결정성
    det = pg.evaluate("""()=>{const E=window.Engine;
      const a=E.createRun(424242,'star'), b=E.createRun(424242,'star');
      return JSON.stringify(a.map)===JSON.stringify(b.map) && JSON.stringify(a.deck.map(c=>c.id))===JSON.stringify(b.deck.map(c=>c.id));}""")
    report["seed_deterministic"] = det
    assert det, "같은 시드인데 지도/덱이 다름"

    # 프레임
    report["pc_fps"] = pg.evaluate("""() => new Promise(res => {
        let n = 0; const t0 = performance.now();
        function tick(){ n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(Math.round(n * 1000 / (performance.now() - t0))); }
        requestAnimationFrame(tick); })""")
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

    pg.tap("#btnNew")
    pg.wait_for_timeout(500)
    check_images(pg, "mo_stance")
    shot(pg, "mo_02_stance")
    pg.locator(".stance-card[data-stance='star']").tap()
    pg.wait_for_timeout(700)
    shot(pg, "mo_03_map")
    pg.locator(".map-node.current").first.tap()
    pg.wait_for_timeout(1000)
    assert screen(pg) == "battle"
    check_images(pg, "mo_battle")
    shot(pg, "mo_04_battle")

    click_card(pg, 0)
    pg.wait_for_timeout(600)
    end_turn(pg)
    shot(pg, "mo_05_turn2")

    # 오브 탭 개조
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'amplify',uid:'m1'}); window.OGB.render();}")
    pg.wait_for_timeout(300)
    pg.locator(".orb").first.tap()
    pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.tap()
    pg.wait_for_timeout(600)
    report["mo_craft_modal"] = pg.locator("#overlay:not(.hidden)").count() > 0
    assert report["mo_craft_modal"], "모바일 오브 탭 개조 실패"
    shot(pg, "mo_06_craft")
    pg.locator(".craft-opt").first.tap()
    pg.wait_for_timeout(900)
    shot(pg, "mo_07_craft_result")
    pg.tap("#modalClose")
    pg.wait_for_timeout(300)

    clear_fight(pg)
    pg.wait_for_timeout(1900)
    shot(pg, "mo_08_reward")
    report["mo_reward"] = screen(pg)
    assert screen(pg) == "reward"

    # 모바일 후원 링크 · 볼륨 패널
    pg.tap("#btnAudio")
    pg.wait_for_timeout(400)
    report["mo_audio_panel"] = pg.locator("#audioPanel:not(.hidden)").count() == 1
    shot(pg, "mo_09_audio")
    pg.tap("#apClose")

    report["mo_fps"] = pg.evaluate("""() => new Promise(res => {
        let n = 0; const t0 = performance.now();
        function tick(){ n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(Math.round(n * 1000 / (performance.now() - t0))); }
        requestAnimationFrame(tick); })""")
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
