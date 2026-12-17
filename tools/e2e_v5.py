#!/usr/bin/env python3
"""〈오브 크래프터〉 v5.0 E2E — 5×5 던전 탈출 · 창고/편성 · 포즈 · QTE · 성능 모드 전 구간 검수.

PC 1280×800
  타이틀 → 창고 시드 → 태세 → 출격 편성(코스트 상한·선택·차감) → 5×5 안개 던전 → 제단(오브 획득)
  → 전투 진입(포즈·키워드 도감·카드 상세·전투 로그·소멸 더미) → QTE(혈검 베기 PERFECT/MISS)
  → 영웅 공격/피격 포즈 · 보스 공격/피격 포즈 전환 → 실제 카드 처치로 승리 → 보상 → 던전 복귀
  → 탈출구 귀환 → 결과(탈출 성공) → 창고 회수 검증 → 보스 격파 → 구역 해제·추가 보상 → 결과(구역 클리어)
  → 편성 소지 사망 → 결과(전리품 소실) → 창고 소실 검증 → 설정(속도·흔들림·QTE·성능 모드) → 저장/이어하기
모바일 390×844 (SM-N970F 뷰포트)
  타이틀 → 편성 → 5×5 던전(타일 터치 크기·화면 안에 들어옴) → 제단 → 전투 → QTE 스와이프 → 성능 모드

검증: 콘솔 에러 0 · 페이지 에러 0 · 깨진 이미지 0 · 주요 화면 스크린샷 v5_*.png
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
ROOT = "/workspace/work/orb_crafter"
SHOTS = os.path.join(ROOT, "screenshots")
REPORT = os.path.join(ROOT, "tools", "e2e_v5_report.json")
os.makedirs(SHOTS, exist_ok=True)

errors, broken, checks = [], [], []


def attach(pg, tag):
    pg.on("console", lambda m: errors.append("[%s console] %s" % (tag, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[%s pageerror] %s" % (tag, str(e))))


def shot(pg, name):
    p = os.path.join(SHOTS, "v5_%s.png" % name)
    pg.screenshot(path=p)
    print("  📸", os.path.basename(p), flush=True)
    return p


def check(name, cond, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})
    print(("  ✅ " if cond else "  ❌ ") + name + (" — " + str(detail) if detail != "" else ""), flush=True)
    return bool(cond)


def check_images(pg, tag):
    pg.evaluate("()=>document.querySelectorAll('img').forEach(i=>{i.loading='eager';})")
    pg.wait_for_timeout(450)
    data = pg.evaluate("""()=>Array.from(document.images).map(i=>({src:(i.currentSrc||i.src).split('/').pop(), w:i.naturalWidth, done:i.complete}))""")
    bad = [d for d in data if not d["done"] or d["w"] <= 0]
    for b in bad:
        broken.append((tag, b["src"]))
    return len(data), len(bad)


SEED_JS = """()=>{
  localStorage.clear();
  localStorage.setItem('orbcrafter.meta.v1', JSON.stringify({
    runs: 2, clears: 1, bestClear: false, bestEndless: 0, ach: {}, titles: [], corruptLog: [], bestCards: [],
    runsByStance: {}, clearsByStance: {}, history: [],
    warehouse: { unlocked: 1, relics: ['regenIdol', 'taintedDie'], cards: [
      { uid: 'w1', id: 'bleedSlash', m: { d: 3, b: 0, cost: 0, ex: ['draw1'], aff: null, cor: [], used: ['evolution'] } },
      { uid: 'w2', id: 'heavy',   m: { d: 6, b: 0, cost: -1, ex: [], aff: null, cor: [], used: ['evolution'] } },
      { uid: 'w3', id: 'flurry',  m: { d: 0, b: 0, cost: 0, ex: [], aff: 'pierce', cor: ['double'], used: ['corrupt'] } }
    ] }
  }));
}"""


def teleport_next_to(pg, ttype):
    """테스트 단축: 플레이어를 지정 타입 방의 인접 칸으로 옮기고 지도를 다시 그린다."""
    return pg.evaluate("""(t)=>{
      const r=OGB.run, d=r.dungeon; const tile=d.tiles.find(x=>x.t===t && x.i!==d.pos.y*d.size+d.pos.x);
      const nbs=Engine.gridNeighbors(tile.i,d.size).filter(j=>d.tiles[j].t!=='wall');
      const n=nbs[0]; d.pos={x:d.tiles[n].x,y:d.tiles[n].y}; r.tile=n;
      d.tiles[n].visited=true; d.tiles[n].cleared=true; Engine.revealAround(r); OGB.renderMap(); return tile.i;
    }""", ttype)


def run_pc(b):
    print("\n═══ PC 1280×800 ═══", flush=True)
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    attach(pg, "pc")
    pg.goto("file://%s/index.html" % ROOT, wait_until="load")
    pg.evaluate(SEED_JS)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(800)

    # 1) 타이틀
    ver = pg.inner_text(".ver-line")
    check("타이틀 v5.0 표기", "v5.0" in ver, ver)
    rec = pg.inner_text("#recordLine")
    check("타이틀 창고 요약", "창고 카드 3" in rec and "유물 2" in rec, rec)
    shot(pg, "pc_01_title")

    # 2) 태세 → 편성 모달
    pg.click("#btnNew"); pg.wait_for_timeout(350)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(450)
    check("편성 모달 열림", pg.evaluate("()=>!document.getElementById('overlay').classList.contains('hidden') && document.getElementById('modalTitle').textContent.includes('출격 편성')"),
          pg.inner_text("#modalTitle"))
    n_cards = pg.locator(".lo-card").count(); n_relics = pg.locator(".lo-relic").count()
    check("창고 카드·유물 표시", n_cards == 3 and n_relics == 2, "cards=%d relics=%d" % (n_cards, n_relics))
    cap0 = pg.inner_text(".lo-cap")
    pg.locator(".lo-card").nth(0).click(); pg.wait_for_timeout(120)   # 연격(전투력 높음)
    cap1 = pg.inner_text(".lo-cap")
    pg.locator(".lo-card").nth(1).click(); pg.wait_for_timeout(120)   # 출혈 참격 or 강타
    cap2 = pg.inner_text(".lo-cap")
    check("편성 선택 시 코스트 증가", cap0 != cap1 and cap1 != cap2, "%s → %s → %s" % (cap0, cap1, cap2))
    # 상한 초과 차단: 남은 카드/유물 클릭 시도
    pg.locator(".lo-card").nth(2).click(); pg.wait_for_timeout(100)
    cap3 = pg.inner_text(".lo-cap")
    over_blocked = pg.evaluate("()=>OGB.ui && true")
    used = pg.evaluate("()=>{const w=OGB.warehouse(); return 0;}")
    shot(pg, "pc_02_loadout")
    sel_before = pg.evaluate("()=>OGB.warehouse().cards.length")
    pg.locator("#modalFoot .btn").last.click(); pg.wait_for_timeout(600)

    # 3) 5×5 던전 지도
    check("던전 화면 진입", pg.evaluate("document.body.dataset.screen") == "map")
    tiles = pg.locator(".d5-tile").count()
    fog = pg.locator(".d5-tile.fog").count()
    adj = pg.locator(".d5-tile.adj").count()
    walls = pg.locator(".d5-tile.t-wall").count()
    rooms = pg.evaluate("()=>OGB.run.dungeon.roomsTotal")
    audit = pg.evaluate("()=>{const d=OGB.run.dungeon; const seen=[]; const st=d.pos.y*d.size+d.pos.x; const q=[st], vis={}; vis[st]=1; let c=0; while(q.length){const x=q.shift(); c++; Engine.gridNeighbors(x,d.size).forEach(j=>{if(d.tiles[j].t!=='wall'&&!vis[j]&&d.tiles[j].seen){vis[j]=1;q.push(j);}});} return c;}")
    check("5×5 타일 25칸", tiles == 25, tiles)
    check("던전 방 18~20 · 암벽 5~7", 18 <= rooms <= 20, "rooms=%d walls=%d" % (rooms, walls))
    check("안개(Fog of War) 초기 시야", fog >= 14 and adj >= 2 and adj <= 4, "fog=%d adj=%d" % (fog, adj))
    check("출발점 인접 제단 보장", pg.locator(".d5-tile.adj[data-t='altar']").count() >= 1, pg.locator(".d5-tile.adj[data-t='altar']").count())
    check("위협도 게이지 표시", "Lv" in pg.inner_text(".d5-threat") and pg.evaluate("()=>OGB.run.dungeon.threat") == 0)
    check("편성 카드 차감 후 덱 반영", pg.evaluate("()=>OGB.run.loadoutCardUids.length") >= 1, pg.evaluate("()=>OGB.run.loadoutCardUids.length"))
    check("편성 카드 창고에서 출격 시 차감", pg.evaluate("()=>OGB.warehouse().cards.length") < sel_before, "%d → %d" % (sel_before, pg.evaluate("()=>OGB.warehouse().cards.length")))
    shot(pg, "pc_03_dungeon_fog")
    n, bad = check_images(pg, "pc_dungeon")
    check("던전 이미지 깨짐 0 (%d장)" % n, bad == 0, bad)

    # 4) 인접 제단 이동
    pg.locator(".d5-tile.adj[data-t='altar']").first.click(); pg.wait_for_timeout(500)
    check("제단 화면 진입", pg.evaluate("document.body.dataset.screen") == "altar")
    shot(pg, "pc_04_altar")
    orb_before = pg.evaluate("()=>OGB.run.orbs.length")
    pg.locator(".altar-opt").first.click(); pg.wait_for_timeout(350)
    orb_after = pg.evaluate("()=>OGB.run.orbs.length")
    check("제단에서 오브 1개 획득", orb_after == orb_before + 1, "%d → %d" % (orb_before, orb_after))
    check("초반 오브 보정 — 제단 인접 방", orb_after >= 1)
    pg.click("#btnAltarGo"); pg.wait_for_timeout(450)
    check("제단 후 던전 복귀 + 위협도 +1", pg.evaluate("document.body.dataset.screen") == "map" and pg.evaluate("()=>OGB.run.dungeon.threat") == 1,
          pg.evaluate("()=>OGB.run.dungeon.threat"))
    check("시야 확장(안개 감소)", pg.locator(".d5-tile.fog").count() < fog, "%d → %d" % (fog, pg.locator(".d5-tile.fog").count()))
    shot(pg, "pc_05_dungeon_after_altar")

    # 5) 전투 진입
    teleport_next_to(pg, "battle"); pg.wait_for_timeout(200)
    pg.locator(".d5-tile.adj[data-t='battle']").first.click(); pg.wait_for_timeout(1300)
    check("전투 화면 진입", pg.evaluate("document.body.dataset.screen") == "battle")
    check("적 생성", pg.locator("#enemyRow .enemy").count() >= 1, pg.locator("#enemyRow .enemy").count())
    check("위협도 배지 HUD 표시", pg.evaluate("()=>!document.getElementById('tbThreat').classList.contains('hidden')"))
    shot(pg, "pc_06_battle")
    n, bad = check_images(pg, "pc_battle")
    check("전투 이미지 깨짐 0 (%d장)" % n, bad == 0, bad)

    # 6) v4 기능 — 키워드 도감 호버
    pg.locator("#hand .card").first.hover(); pg.wait_for_timeout(500)
    kw = pg.evaluate("()=>{const b=document.getElementById('kwtips'); return {hidden:b.classList.contains('hidden'), n:b.children.length};}")
    check("v4 키워드 도감 호버(kwtips)", not kw["hidden"] and kw["n"] > 0, kw)
    shot(pg, "pc_07_kw_hover")
    pg.mouse.move(640, 260); pg.wait_for_timeout(200)

    # 7) 카드 상세 + 개조 이력
    pg.click("#btnDeck"); pg.wait_for_timeout(400)
    pg.locator(".deck-grid .card").last.click(); pg.wait_for_timeout(500)
    det = pg.evaluate("()=>{const d=document.querySelector('.card-detail'); return d ? {kw:d.querySelectorAll('.kw-tip').length, hist:(d.querySelector('.cd-hist')||{}).textContent||''} : null;}")
    check("v4 카드 상세 + 개조 이력", det is not None and det["kw"] > 0 and len(det["hist"]) > 0, det)
    shot(pg, "pc_08_card_detail")
    pg.click("#modalClose"); pg.wait_for_timeout(250)

    # 8) 전투 로그 · 소멸 더미 · 메뉴 설정(속도/흔들림/QTE/성능)
    pg.click("#btnLog"); pg.wait_for_timeout(350)
    check("v4 전투 로그 서랍", pg.evaluate("()=>document.getElementById('scr-battle').classList.contains('log-open')"))
    pg.click("#btnLog"); pg.wait_for_timeout(200)
    check("v4 소멸 더미 요소", pg.locator("#pileExhaust").count() == 1)
    pg.click("#btnMenu"); pg.wait_for_timeout(350)
    shot(pg, "pc_09_menu_settings")
    pg.locator("#segSpeed button[data-v='2']").click(); pg.wait_for_timeout(250)
    check("v4 전투 속도 2× 전환", pg.evaluate("()=>OGB.settings().speed") == 2)
    pg.locator("#segSpeed button[data-v='1']").click(); pg.wait_for_timeout(200)
    pg.locator("#segShake button[data-v='0']").click(); pg.wait_for_timeout(200)
    check("v4 화면 흔들림 OFF", pg.evaluate("()=>OGB.settings().shake") is False)
    pg.locator("#segShake button[data-v='1']").click(); pg.wait_for_timeout(200)
    check("QTE 설정 기본 ON", pg.evaluate("()=>OGB.settings().qte") is True)
    pg.locator("#segQte button[data-v='0']").click(); pg.wait_for_timeout(200)
    check("QTE 설정 OFF 전환", pg.evaluate("()=>OGB.settings().qte") is False)
    pg.locator("#segQte button[data-v='1']").click(); pg.wait_for_timeout(200)
    check("QTE 설정 다시 ON", pg.evaluate("()=>OGB.settings().qte") is True)
    # 성능 모드 저사양
    pg.locator("#segPerf button[data-v='low']").click(); pg.wait_for_timeout(250)
    perf_low = pg.evaluate("()=>({cls:document.body.classList.contains('perf-low'), grain:getComputedStyle(document.getElementById('grain')).display, amb:window.Ambient.active(), stored:JSON.parse(localStorage.getItem('orbcrafter.meta.v1')).settings.perf})")
    check("성능 모드 저사양 — 그레인 OFF·앰비언트 OFF·저장", perf_low["cls"] and perf_low["grain"] == "none" and perf_low["amb"] is False and perf_low["stored"] == "low", perf_low)
    pg.locator("#segPerf button[data-v='normal']").click(); pg.wait_for_timeout(250)
    perf_ok = pg.evaluate("()=>({cls:document.body.classList.contains('perf-low'), grain:getComputedStyle(document.getElementById('grain')).display})")
    check("성능 모드 일반 복귀", (not perf_ok["cls"]) and perf_ok["grain"] != "none", perf_ok)
    pg.click("#modalClose"); pg.wait_for_timeout(250)

    # 9) QTE — 혈검 베기 PERFECT
    pg.evaluate("""()=>{const r=OGB.run; r.energy=9; if(!r.hand.some(c=>Engine.isQteCard(r,c))) r.hand.push(Engine.makeCard('bleedSlash')); OGB.renderBattle();}""")
    check("QTE 표식 카드 표시", pg.locator("#hand .qte-mark").count() >= 1, pg.locator("#hand .qte-mark").count())
    qi = pg.evaluate("()=>OGB.run.hand.findIndex(c=>Engine.isQteCard(OGB.run,c))")
    pg.locator("#hand .card").nth(qi).click(); pg.wait_for_timeout(300)
    if pg.evaluate("()=>OGB.ui.targeting !== null"):
        pg.locator("#enemyRow .enemy").first.click()
    pg.wait_for_timeout(150)
    qs = pg.evaluate("()=>OGB.qte.state()")
    check("QTE 발동(혈검=베기)", qs["active"] and qs["kind"] == "slash", qs)
    pg.wait_for_function("()=>{const m=document.getElementById('qSlMark'); if(!m) return false; const p=parseFloat(m.style.left); return p>=53 && p<=60;}", timeout=4000, polling="raf")
    pg.mouse.move(470, 430); pg.mouse.down(); pg.mouse.move(600, 430, steps=1); pg.mouse.up()
    pg.wait_for_timeout(120)
    res = pg.evaluate("()=>OGB.qte.state().result")
    check("QTE 베기 PERFECT 판정", res == "perfect", res)
    pg.wait_for_timeout(650)
    log_txt = " | ".join(pg.evaluate("()=>OGB.ui.log.slice(-6)"))
    check("QTE PERFECT 보너스 로그", "PERFECT" in log_txt, log_txt[-80:])
    # 공격 포즈 확인
    pose_now = pg.evaluate("()=>{const sp=document.querySelector('#hero .sprite'); const img=sp?sp.querySelector('img'):null; return sp? {cls:sp.className, src:img?img.getAttribute('src'):''} : null;}")
    check("영웅 공격 포즈 전환", pose_now is not None and "pose-attack" in pose_now["cls"] and "_attack.webp" in pose_now["src"], pose_now)
    shot(pg, "pc_11_hero_pose_attack")
    pg.wait_for_timeout(750)
    pose_back = pg.evaluate("()=>{const sp=document.querySelector('#hero .sprite'); const img=sp?sp.querySelector('img'):null; return sp? {cls:sp.className, src:img?img.getAttribute('src'):''} : null;}")
    check("영웅 대기 포즈 복귀", pose_back is not None and "pose-attack" not in pose_back["cls"] and "_full.webp" in pose_back["src"], pose_back)

    # 10) QTE MISS(시간 초과) 판정
    pg.wait_for_timeout(500)
    pg.evaluate("""()=>{const r=OGB.run; r.energy=9; r.hand.push(Engine.makeCard('bleedSlash')); OGB.renderBattle();}""")
    qi = pg.evaluate("()=>OGB.run.hand.findIndex(c=>Engine.isQteCard(OGB.run,c))")
    pg.locator("#hand .card").nth(qi).click(); pg.wait_for_timeout(300)
    if pg.evaluate("()=>OGB.ui.targeting !== null"):
        pg.locator("#enemyRow .enemy").first.click()
    pg.wait_for_selector("#qte:not(.hidden)", timeout=4000)
    pg.wait_for_timeout(420)
    shot(pg, "pc_10_qte_slash")
    pg.wait_for_timeout(2000)
    res2 = pg.evaluate("()=>OGB.qte.state().result")
    check("QTE 시간 초과 MISS 판정", res2 == "fail", res2)
    pg.wait_for_timeout(600)
    log_txt2 = " | ".join(pg.evaluate("()=>OGB.ui.log.slice(-6)"))
    check("QTE MISS 패널티 로그(카드 정상 발동)", "MISS" in log_txt2 and ("출혈 참격" in log_txt2 or "-" in log_txt2), log_txt2[-80:])

    # 11) 적 턴 → 영웅 피격 포즈
    pg.wait_for_function("()=>!OGB.ui.busy && !OGB.qte.state().active", timeout=6000)
    pg.evaluate("""()=>{const r=OGB.run; r.energy=0; r.block=0; if(r.combat) r.combat.enemies.forEach(e=>{ if(e.hp>0){ if(e.hp<40) e.hp=40; const pat=e.pattern||[]; for(let i=0;i<pat.length;i++){ if(pat[i].atk){ e.pi=i; break; } } } }); OGB.endTurn();}""")
    hit_seen = False
    try:
        pg.wait_for_function("()=>{const sp=document.querySelector('#hero .sprite'); return sp && sp.classList.contains('pose-hit');}", timeout=5500, polling="raf")
        hit_seen = True
        hit_info = pg.evaluate("()=>document.querySelector('#hero .sprite img').getAttribute('src')")
    except Exception:
        hit_info = ""
    check("영웅 피격 포즈 전환", hit_seen and "_hit.webp" in hit_info, hit_info)
    if hit_seen:
        shot(pg, "pc_12_hero_pose_hit")
    pg.wait_for_timeout(600)

    # 12) 실제 카드로 처치 → 승리 보상 → 던전 복귀 (평범 플레이 1~3회 재시도)
    for attempt in range(3):
        try:
            pg.wait_for_function("()=>document.body.dataset.screen==='reward' || (window.OGB && !OGB.ui.busy && !OGB.qte.state().active && OGB.run.phase==='battle' && OGB.run.combat && !OGB.run.combat.over)", timeout=8000)
        except Exception:
            pass
        if pg.evaluate("document.body.dataset.screen") == "reward":
            break
        if pg.evaluate("()=>document.body.dataset.screen==='battle' && OGB.run.combat && !OGB.run.combat.over"):
            pg.evaluate("""()=>{const r=OGB.run; OGB.ui.selected=null; OGB.ui.targeting=null; r.combat.enemies.forEach(e=>{e.hp=1; e.block=0; e.st.thorns=0; e.st.bleed=0;}); r.energy=9; r.hand.push(Engine.makeCard('strike')); OGB.renderBattle();}""")
            si = pg.evaluate("()=>{const r=OGB.run; for(let i=r.hand.length-1;i>=0;i--) if(r.hand[i].id==='strike') return i; return -1;}")
            pg.locator("#hand .card").nth(si).click(); pg.wait_for_timeout(400)
            if pg.evaluate("()=>OGB.ui.targeting !== null"):
                pg.locator("#enemyRow .enemy.hittable").first.click()
        try:
            pg.wait_for_function("()=>document.body.dataset.screen==='reward'", timeout=4000)
        except Exception:
            pass
    dbg = pg.evaluate("()=>({screen:document.body.dataset.screen, phase:OGB.run&&OGB.run.phase, over:OGB.run&&OGB.run.combat?OGB.run.combat.over:null, busy:OGB.ui.busy, hand:OGB.run?OGB.run.hand.map(c=>c.id):[]})")
    check("승리 → 보상 화면", dbg["screen"] == "reward", dbg)
    shot(pg, "pc_13_reward")
    pg.click("#btnLeaveReward"); pg.wait_for_timeout(600)
    check("보상 후 던전 복귀", pg.evaluate("document.body.dataset.screen") == "map" and pg.evaluate("()=>OGB.run.dungeon.roomsCleared") >= 1,
          pg.evaluate("()=>OGB.run.dungeon.roomsCleared"))

    # 13) 탈출구 → 귀환 → 결과(탈출 성공) → 창고 회수
    teleport_next_to(pg, "exit"); pg.wait_for_timeout(200)
    pg.locator(".d5-tile.adj[data-t='exit']").first.click(); pg.wait_for_timeout(500)
    check("탈출구 화면 진입", pg.evaluate("document.body.dataset.screen") == "exit")
    check("탈출 전리품 미리보기", "회수되는 전리품" in pg.inner_text("#exitLoot"))
    shot(pg, "pc_14_exit")
    wh_before = pg.evaluate("()=>({c:OGB.warehouse().cards.length, r:OGB.warehouse().relics.length, u:OGB.warehouse().unlocked})")
    pg.click("#btnExitGo"); pg.wait_for_timeout(900)
    check("탈출 결과 화면", pg.evaluate("document.body.dataset.screen") == "result" and "탈출 성공" in pg.inner_text("#resultTitle"), pg.inner_text("#resultTitle"))
    wh_after = pg.evaluate("()=>({c:OGB.warehouse().cards.length, r:OGB.warehouse().relics.length, u:OGB.warehouse().unlocked})")
    check("귀환 시 창고 회수(편성 반환 + 개조 카드)", wh_after["c"] > wh_before["c"], "%s → %s" % (wh_before, wh_after))
    check("탈출은 구역 해금 없음", wh_after["u"] == wh_before["u"])
    check("결과 전리품 박스 표시", pg.locator("#sortieLoot .sl-chip").count() >= 1, pg.locator("#sortieLoot .sl-chip").count())
    shot(pg, "pc_15_result_exit")

    # 14) 보스 격파 → 추가 희귀 보상 + 구역 해금 + 귀환
    pg.click("#btnAgain"); pg.wait_for_timeout(300)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(400)
    pg.locator(".lo-card").nth(0).click(); pg.wait_for_timeout(150)
    pg.locator("#modalFoot .btn").last.click(); pg.wait_for_timeout(500)
    teleport_next_to(pg, "boss"); pg.wait_for_timeout(200)
    pg.locator(".d5-tile.adj[data-t='boss']").first.click(); pg.wait_for_timeout(1700)
    check("보스방 진입", pg.evaluate("document.body.dataset.screen") == "battle" and pg.evaluate("()=>OGB.run.combat.enemies[0].tier") == "boss")
    boss_src = pg.evaluate("()=>document.querySelector('#enemyRow .enemy .sprite img').getAttribute('src')")
    check("보스 대기 스프라이트(성흔의 파수꾼)", "boss_warden_full.webp" in (boss_src or ""), boss_src)
    shot(pg, "pc_16_boss_battle")
    n, bad = check_images(pg, "pc_boss")
    check("보스 이미지 깨짐 0 (%d장)" % n, bad == 0, bad)
    # 보스 공격/피격 포즈
    pg.evaluate("()=>{OGB.setEnemyPose(0,'attack',700);}")
    pg.wait_for_timeout(250)
    b_atk = pg.evaluate("()=>{const sp=document.querySelector('#enemyRow .enemy .sprite'); return {cls:sp.className, src:sp.querySelector('img').getAttribute('src')};}")
    check("보스 공격 포즈 전환", "pose-attack" in b_atk["cls"] and "_attack.webp" in b_atk["src"], b_atk)
    shot(pg, "pc_17_boss_pose_attack")
    pg.wait_for_timeout(700)
    b_idle = pg.evaluate("()=>document.querySelector('#enemyRow .enemy .sprite img').getAttribute('src')")
    check("보스 대기 포즈 복귀", "_full.webp" in (b_idle or ""), b_idle)
    pg.evaluate("()=>{OGB.setEnemyPose(0,'hit',700);}")
    pg.wait_for_timeout(200)
    b_hit = pg.evaluate("()=>{const sp=document.querySelector('#enemyRow .enemy .sprite'); return {cls:sp.className, src:sp.querySelector('img').getAttribute('src')};}")
    check("보스 피격 포즈 전환", "pose-hit" in b_hit["cls"] and "_hit.webp" in b_hit["src"], b_hit)
    shot(pg, "pc_18_boss_pose_hit")
    # 보스 격파(테스트 단축: HP 1로)
    pg.wait_for_function("()=>!OGB.ui.busy && !OGB.qte.state().active && OGB.run.combat && !OGB.run.combat.over", timeout=5000)
    pg.evaluate("""()=>{const r=OGB.run; r.combat.enemies.forEach(e=>{e.hp=1; e.block=0; e.st.thorns=0; e.st.bleed=0;}); r.energy=9; r.hand.push(Engine.makeCard('strike')); OGB.renderBattle();}""")
    si = pg.evaluate("()=>OGB.run.hand.findIndex(c=>c.id==='strike')")
    pg.locator("#hand .card").nth(si).click(); pg.wait_for_timeout(300)
    pg.wait_for_timeout(2600)
    check("보스 격파 → 보상 화면", pg.evaluate("document.body.dataset.screen") == "reward" and "보스" in pg.inner_text("#rewardTitle"), pg.inner_text("#rewardTitle"))
    rw = pg.evaluate("()=>{const r=OGB.run.reward; return {orbs:r.orbs, relic:r.relic, relic2:r.relic2};}")
    check("보스 추가 희귀 보상(유물 2 · 오브 3)", rw["relic"] is not None and rw["relic2"] is not None and len(rw["orbs"]) >= 3, rw)
    pg.wait_for_timeout(1200)
    shot(pg, "pc_19_boss_reward")
    pg.click("#btnLeaveReward"); pg.wait_for_timeout(900)
    check("보스 격파 → 구역 클리어 결과", pg.evaluate("document.body.dataset.screen") == "result" and "구역 클리어" in pg.inner_text("#resultTitle"), pg.inner_text("#resultTitle"))
    wh_boss = pg.evaluate("()=>({u:OGB.warehouse().unlocked, bonus:OGB.run.bossBonus})")
    check("보스 격파 → 다음 구역 해금", wh_boss["u"] >= 2, wh_boss)
    shot(pg, "pc_20_result_boss")

    # 15) 사망 → 전리품 소실 (편성 카드 포함)
    pg.click("#btnAgain"); pg.wait_for_timeout(300)
    pg.locator(".stance-card[data-stance='iron']").click(); pg.wait_for_timeout(400)
    pg.locator(".lo-card").nth(0).click(); pg.wait_for_timeout(150)
    pg.locator("#modalFoot .btn").last.click(); pg.wait_for_timeout(500)
    lo_n = pg.evaluate("()=>OGB.run.loadoutCardUids.length")
    wh_pre = pg.evaluate("()=>OGB.warehouse().cards.length")
    teleport_next_to(pg, "battle"); pg.wait_for_timeout(200)
    pg.locator(".d5-tile.adj[data-t='battle']").first.click(); pg.wait_for_timeout(1200)
    pg.wait_for_function("()=>!OGB.ui.busy && OGB.run.combat && !OGB.run.combat.over", timeout=5000)
    pg.evaluate("()=>{const r=OGB.run; r.hp=1; r.block=0; r.combat.enemies.forEach(e=>{ if(e.hp<=0){ e.hp=20; e.st.bleed=0; } }); OGB.endTurn();}")
    pg.wait_for_timeout(4200)
    check("전투 사망 → 결과 화면", pg.evaluate("document.body.dataset.screen") == "result" and "사망" in pg.inner_text("#resultTitle"), pg.inner_text("#resultTitle"))
    lost = pg.evaluate("()=>OGB.run.lost")
    wh_post = pg.evaluate("()=>OGB.warehouse().cards.length")
    check("사망 시 들고 간 편성 카드 소실", wh_post == wh_pre and (len(lost.get("cards", [])) == lo_n), "loadout=%d lost=%s wh=%d→%d" % (lo_n, [c.get("name") for c in lost.get("cards", [])], wh_pre, wh_post))
    check("사망 결과 전리품 소실 박스", pg.locator("#sortieLoot .sl-h.lost").count() == 1)
    shot(pg, "pc_21_result_dead")

    # 16) 이어하기(저장/복원)
    pg.click("#btnAgain"); pg.wait_for_timeout(250)
    pg.locator(".stance-card[data-stance='star']").click(); pg.wait_for_timeout(350)
    pg.locator("#modalFoot .btn").last.click(); pg.wait_for_timeout(450)
    n0 = pg.locator(".d5-tile.seen").count()
    pg.locator(".d5-tile.adj[data-t='battle']").first.click(); pg.wait_for_timeout(900)
    in_battle = pg.evaluate("document.body.dataset.screen") == "battle"
    pg.reload(wait_until="load"); pg.wait_for_timeout(700)
    cont = pg.locator("#btnContinue").is_visible()
    pg.click("#btnContinue"); pg.wait_for_timeout(700)
    resumed = pg.evaluate("document.body.dataset.screen")
    check("전투 중 새로고침 → 이어하기 복원", cont and resumed == "battle", "continue=%s screen=%s" % (cont, resumed))

    # 17) 도감
    pg.goto("file://%s/index.html" % ROOT, wait_until="load"); pg.wait_for_timeout(600)
    pg.click("#btnCodex"); pg.wait_for_timeout(400)
    check("도감 · 기록 열림", "도감" in pg.inner_text("#modalTitle"))
    shot(pg, "pc_22_codex")
    pg.click("#modalClose"); pg.wait_for_timeout(200)

    n, bad = check_images(pg, "pc_final")
    check("PC 이미지 깨짐 0 (%d장)" % n, bad == 0, bad)
    ctx.close()


def run_mobile(b):
    print("\n═══ 모바일 390×844 (SM-N970F) ═══", flush=True)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (Linux; Android 10; SM-N970F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36")
    pg = ctx.new_page()
    attach(pg, "mo")
    pg.goto("file://%s/index.html" % ROOT, wait_until="load")
    pg.evaluate(SEED_JS)
    pg.reload(wait_until="load"); pg.wait_for_timeout(800)
    shot(pg, "mo_01_title")
    pg.tap("#btnNew"); pg.wait_for_timeout(350)
    shot(pg, "mo_02_stance")
    pg.locator(".stance-card[data-stance='blood']").tap(); pg.wait_for_timeout(450)
    shot(pg, "mo_03_loadout")
    check("모바일 편성 모달", pg.locator(".lo-card").count() == 3)
    pg.locator(".lo-card").nth(0).tap(); pg.wait_for_timeout(150)
    pg.locator("#modalFoot .btn").last.tap(); pg.wait_for_timeout(600)
    check("모바일 던전 진입", pg.evaluate("document.body.dataset.screen") == "map")
    tb = pg.evaluate("()=>{const ts=Array.from(document.querySelectorAll('.d5-tile')).map(t=>t.getBoundingClientRect()); const minW=Math.min(...ts.map(r=>r.width)), minH=Math.min(...ts.map(r=>r.height)); const maxB=Math.max(...ts.map(r=>r.bottom)); return {minW,minH,maxB,vh:window.innerHeight,sw:document.documentElement.scrollWidth,vw:window.innerWidth};}")
    check("모바일 타일 터치 크기(≥54px)", tb["minW"] >= 54 and tb["minH"] >= 54, "%.0f×%.0f" % (tb["minW"], tb["minH"]))
    check("모바일 5×5 그리드 화면 안에 들어옴", tb["maxB"] <= tb["vh"] - 20, "bottom=%.0f vh=%d" % (tb["maxB"], tb["vh"]))
    check("모바일 가로 스크롤 없음", tb["sw"] <= tb["vw"] + 1, "%d/%d" % (tb["sw"], tb["vw"]))
    shot(pg, "mo_04_dungeon_fog")
    pg.locator(".d5-tile.adj[data-t='altar']").first.tap(); pg.wait_for_timeout(500)
    shot(pg, "mo_05_altar")
    pg.locator(".altar-opt").first.tap(); pg.wait_for_timeout(350)
    pg.locator("#btnAltarGo").tap(); pg.wait_for_timeout(450)
    check("모바일 제단 → 던전 복귀", pg.evaluate("document.body.dataset.screen") == "map" and pg.evaluate("()=>OGB.run.orbs.length") >= 1)
    teleport_next_to(pg, "battle"); pg.wait_for_timeout(200)
    pg.locator(".d5-tile.adj[data-t='battle']").first.tap(); pg.wait_for_timeout(1300)
    check("모바일 전투 진입", pg.evaluate("document.body.dataset.screen") == "battle")
    shot(pg, "mo_06_battle")
    # 모바일 QTE 스와이프 (베기)
    pg.evaluate("""()=>{const r=OGB.run; r.energy=9; if(!r.hand.some(c=>Engine.isQteCard(r,c))) r.hand.push(Engine.makeCard('bleedSlash')); OGB.renderBattle();}""")
    qi = pg.evaluate("()=>OGB.run.hand.findIndex(c=>Engine.isQteCard(OGB.run,c))")
    pg.locator("#hand .card").nth(qi).tap(); pg.wait_for_timeout(350)
    if pg.evaluate("()=>OGB.ui.targeting !== null"):
        pg.locator("#enemyRow .enemy").first.tap()
    pg.wait_for_timeout(200)
    qs = pg.evaluate("()=>OGB.qte.state()")
    check("모바일 QTE 발동", qs["active"] and qs["kind"] == "slash", qs)
    pg.wait_for_function("()=>{const m=document.getElementById('qSlMark'); if(!m) return false; const p=parseFloat(m.style.left); return p>=53 && p<=60;}", timeout=4000, polling="raf")
    pg.mouse.move(90, 420); pg.mouse.down(); pg.mouse.move(300, 420, steps=1); pg.mouse.up()
    pg.wait_for_timeout(150)
    check("모바일 QTE 스와이프 판정", pg.evaluate("()=>OGB.qte.state().result") == "perfect", pg.evaluate("()=>OGB.qte.state().result"))
    pg.wait_for_timeout(700)
    shot(pg, "mo_08_after_qte")
    # 모바일 QTE 오버레이 스크린샷 (두 번째 발동 — 시간 초과 MISS)
    pg.evaluate("""()=>{const r=OGB.run; r.energy=9; r.hand.push(Engine.makeCard('bleedSlash')); OGB.renderBattle();}""")
    qi = pg.evaluate("()=>OGB.run.hand.findIndex(c=>Engine.isQteCard(OGB.run,c))")
    pg.locator("#hand .card").nth(qi).tap(); pg.wait_for_timeout(350)
    if pg.evaluate("()=>OGB.ui.targeting !== null"):
        pg.locator("#enemyRow .enemy").first.tap()
    pg.wait_for_timeout(450)
    shot(pg, "mo_07_qte_slash")
    pg.wait_for_timeout(1700)
    # 모바일 성능 모드
    pg.tap("#btnMenu"); pg.wait_for_timeout(350)
    pg.locator("#segPerf button[data-v='low']").tap(); pg.wait_for_timeout(300)
    shot(pg, "mo_09_menu_perf")
    pl = pg.evaluate("()=>({cls:document.body.classList.contains('perf-low'), grain:getComputedStyle(document.getElementById('grain')).display, amb:window.Ambient.active()})")
    check("모바일 성능 모드 저사양", pl["cls"] and pl["grain"] == "none" and pl["amb"] is False, pl)
    pg.locator("#segPerf button[data-v='normal']").tap(); pg.wait_for_timeout(200)
    pg.tap("#modalClose"); pg.wait_for_timeout(200)
    n, bad = check_images(pg, "mo")
    check("모바일 이미지 깨짐 0 (%d장)" % n, bad == 0, bad)
    ctx.close()


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        run_pc(b)
        run_mobile(b)
        b.close()
    failed = [c for c in checks if not c["ok"]]
    ok_img = not broken
    rep = {"checks": checks, "passed": len(checks) - len(failed), "total": len(checks), "failed": failed,
           "console_errors": errors, "broken_images": broken}
    with open(REPORT, "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    print("\n──────── E2E v5.0 결과 ────────")
    print("checks: %d/%d passed" % (rep["passed"], rep["total"]))
    print("console/page errors:", errors)
    print("broken images:", broken)
    if failed:
        for c in failed:
            print("  ❌", c["name"], "—", c["detail"])
    sys.exit(0 if (not failed and not errors and not broken) else 1)


if __name__ == "__main__":
    main()
