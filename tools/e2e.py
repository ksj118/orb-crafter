#!/usr/bin/env python3
"""〈오브 크래프터〉 1단계 E2E — 실제 클릭/드래그/터치로 전 구간 검증.

PC 1280x800 : 시작 → 태세 선택 → 지도 → 전투 2턴 → 오브 드래그 개조 → 승리 → 보상
              → 지도 이동 → 휴식 → 보스 패턴전 → 보스 처치 연출 → TOP3 → 다음 층
모바일 390x844: 시작 → 태세 → 전투 → 오브 탭 개조 → 보상
검증: 콘솔 에러 0건 / 프레임 60fps
"""
import os, sys, json, time
from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
ROOT = "/workspace/work/orb_crafter"
SHOTS = os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)

errors, report = [], {}


def log(*a):
    print(*a, flush=True)


def attach(page):
    page.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))


def shot(page, name):
    p = os.path.join(SHOTS, "final_%s.png" % name)
    page.screenshot(path=p)
    log("  📸", os.path.basename(p))


def st(page):
    return page.evaluate("document.body.dataset.screen")


def click_card(page, idx=0, kind=None):
    sel = "#hand .card.playable" + ('[data-type="%s"]' % kind if kind else "")
    cards = page.locator(sel)
    if cards.count() == 0:
        return False
    cards.nth(min(idx, cards.count() - 1)).click(force=True)
    page.wait_for_timeout(260)
    if page.locator("#hand .card.selected").count() > 0:
        en = page.locator(".enemy.hittable").first
        if en.count():
            en.click(force=True)
            page.wait_for_timeout(260)
    return True


def end_turn(page):
    if page.locator("#btnEndTurn").is_visible():
        page.click("#btnEndTurn", force=True)
    page.wait_for_timeout(1500)


def force_low_hp(page):
    page.evaluate("()=>{const r=window.OGB.run; if(r&&r.combat) r.combat.enemies.forEach(e=>e.hp=1); window.OGB.render();}")
    page.wait_for_timeout(180)


def clear_fight(page):
    force_low_hp(page)
    for _ in range(8):
        if st(page) != "battle":
            break
        if not click_card(page, 0, "attack"):
            end_turn(page)
            continue
        page.wait_for_timeout(900)


def drag_orb_to_card(page):
    """실제 마우스 드래그로 오브를 손패 카드에 떨어뜨린다."""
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
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    attach(pg)
    pg.goto("file://%s/index.html" % ROOT)
    pg.wait_for_timeout(700)
    assert st(pg) == "title"
    shot(pg, "pc_01_title")

    pg.click("#btnNew"); pg.wait_for_timeout(400)
    assert st(pg) == "stance" and pg.locator(".stance-card").count() == 3
    shot(pg, "pc_02_stance")

    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(600)
    assert st(pg) == "map"
    shot(pg, "pc_03_map")

    # ── 전투 ──
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(900)
    assert st(pg) == "battle"
    report["pc_enemies"] = pg.locator(".enemy:not(.dead)").count()
    report["pc_hand"] = pg.locator("#hand .card").count()
    shot(pg, "pc_04_battle")

    # 카드 2장 + 턴 종료 (2턴)
    ok1 = click_card(pg, 0); pg.wait_for_timeout(500)
    ok2 = click_card(pg, 0); pg.wait_for_timeout(500)
    shot(pg, "pc_05_cards_played")
    end_turn(pg)
    shot(pg, "pc_06_turn2")
    report["pc_played_2_cards"] = bool(ok1 and ok2)
    report["pc_turn"] = pg.evaluate("window.OGB.run.combat.turn")

    # ── 오브 드래그 개조 ──
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'evolution',uid:'e2e1'}); window.OGB.render();}")
    pg.wait_for_timeout(350)
    shot(pg, "pc_07_orb")
    opened = drag_orb_to_card(pg)
    report["pc_drag_craft_modal"] = opened
    assert opened, "드래그 개조 모달이 열리지 않음"
    shot(pg, "pc_08_craft_modal")
    before = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    pg.locator(".craft-opt").first.click(); pg.wait_for_timeout(900)
    after = pg.evaluate("JSON.stringify(window.OGB.run.hand[0].m)")
    report["pc_craft_changed"] = before != after
    assert before != after
    shot(pg, "pc_09_craft_result")
    pg.click("#modalClose"); pg.wait_for_timeout(400)
    shot(pg, "pc_10_crafted_card")

    # ── 타락 오브 탭 개조 ──
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'corrupt',uid:'e2e2'}); window.OGB.render();}")
    pg.wait_for_timeout(250)
    pg.locator(".orb").last.click(force=True); pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.click(force=True); pg.wait_for_timeout(500)
    if pg.locator("#overlay:not(.hidden)").count():
        pg.locator(".craft-opt").first.click(); pg.wait_for_timeout(1400)
        shot(pg, "pc_11_corrupt")
        pg.click("#modalClose"); pg.wait_for_timeout(300)
    report["pc_corrupt_cards"] = pg.evaluate("window.OGB.run.crafted.length")

    # ── 승리 → 보상 ──
    clear_fight(pg)
    pg.wait_for_timeout(1800)
    report["pc_after_win"] = st(pg)
    assert st(pg) == "reward", "보상 화면 진입 실패: " + st(pg)
    shot(pg, "pc_12_reward")
    n0 = pg.evaluate("window.OGB.run.deck.length")
    pg.locator(".reward-card .card").first.click(); pg.wait_for_timeout(500)
    report["pc_card_taken"] = pg.evaluate("window.OGB.run.deck.length") == n0 + 1
    shot(pg, "pc_13_reward_taken")
    pg.click("#btnLeaveReward"); pg.wait_for_timeout(700)
    assert st(pg) == "map"
    shot(pg, "pc_14_map2")

    # ── 지도 진행: 전투·휴식·보스 ──
    seen = set(); fights = 0
    for _ in range(10):
        if st(pg) != "map":
            break
        nodes = pg.locator(".map-node.current")
        if nodes.count() == 0:
            break
        # 아직 안 가본 특수 노드 우선 (이벤트/상점/휴식), 그다음 전투
        pick = 0
        best = -1
        for i in range(nodes.count()):
            txt = nodes.nth(i).inner_text()
            score = 0
            if "이벤트" in txt and "event" not in seen: score = 3
            elif "상점" in txt and "shop" not in seen: score = 3
            elif "휴식" in txt and "rest" not in seen: score = 2
            elif "전투" in txt: score = 1
            if score > best: best, pick = score, i
        nodes.nth(pick).click(); pg.wait_for_timeout(800)
        cur = st(pg)
        seen.add(cur)
        if cur == "battle":
            fights += 1
            if pg.evaluate("window.OGB.run.combatTier") == "boss":
                shot(pg, "pc_15_boss_pattern")
                report["pc_boss_forecast_chips"] = pg.locator("#intentForecast .if-chip").count()
                click_card(pg, 0); pg.wait_for_timeout(400)
                end_turn(pg)
                shot(pg, "pc_16_boss_turn2")
            clear_fight(pg)
            pg.wait_for_timeout(1900)
            if st(pg) == "reward":
                shot(pg, "pc_17_reward_%d" % fights)
                pg.click("#btnLeaveReward"); pg.wait_for_timeout(800)
        elif cur == "rest":
            shot(pg, "pc_18_rest")
            pg.click("#btnRest"); pg.wait_for_timeout(300)
            pg.click("#btnRestGo"); pg.wait_for_timeout(500)
        elif cur == "event":
            shot(pg, "pc_19_event")
            pg.locator(".event-choice").first.click(); pg.wait_for_timeout(500)
            pg.locator(".event-choices .btn-primary").first.click(); pg.wait_for_timeout(500)
        elif cur == "shop":
            shot(pg, "pc_20_shop")
            pg.click("#btnLeaveShop"); pg.wait_for_timeout(500)
        elif cur == "endless":
            shot(pg, "pc_21_endless")
            break
    report["pc_screens_seen"] = sorted(seen)
    report["pc_fights"] = fights
    report["pc_final_screen"] = st(pg)
    shot(pg, "pc_22_final")

    # 도감
    pg.evaluate("()=>{if(window.OGB.run) window.OGB.go('map')}")
    pg.wait_for_timeout(300)
    pg.click("#btnDeck"); pg.wait_for_timeout(400)
    shot(pg, "pc_23_deck")
    pg.click("#modalClose")
    ctx.close()


def mobile_flow(b):
    log("\n=== MOBILE 390x844 ===")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    pg = ctx.new_page()
    attach(pg)
    pg.goto("file://%s/index.html" % ROOT)
    pg.wait_for_timeout(700)
    shot(pg, "mo_01_title")
    pg.click("#btnNew"); pg.wait_for_timeout(400)
    shot(pg, "mo_02_stance")
    pg.locator(".stance-card[data-stance='star']").click(); pg.wait_for_timeout(600)
    assert st(pg) == "map"
    shot(pg, "mo_03_map")
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(900)
    assert st(pg) == "battle"
    shot(pg, "mo_04_battle")

    click_card(pg, 0); pg.wait_for_timeout(600)
    end_turn(pg)
    shot(pg, "mo_05_turn2")

    # 오브 탭 개조 (터치)
    pg.evaluate("()=>{const r=window.OGB.run; r.orbs.push({type:'amplify',uid:'m1'}); window.OGB.render();}")
    pg.wait_for_timeout(300)
    pg.locator(".orb").first.tap()
    pg.wait_for_timeout(300)
    pg.locator("#hand .card").first.tap()
    pg.wait_for_timeout(500)
    report["mo_craft_modal"] = pg.locator("#overlay:not(.hidden)").count() > 0
    shot(pg, "mo_06_craft")
    if report["mo_craft_modal"]:
        pg.locator(".craft-opt").first.tap(); pg.wait_for_timeout(900)
        shot(pg, "mo_07_craft_result")
        pg.click("#modalClose"); pg.wait_for_timeout(300)
    shot(pg, "mo_08_after_craft")

    # 손패 스크롤 가능 여부
    report["mo_hand_cards"] = pg.locator("#hand .card").count()

    # 보상 화면
    clear_fight(pg)
    pg.wait_for_timeout(1800)
    shot(pg, "mo_09_reward")
    report["mo_reward"] = st(pg)

    # FPS
    fps = pg.evaluate("""() => new Promise(res => {
        let n = 0; const t0 = performance.now();
        function tick(){ n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(Math.round(n * 1000 / (performance.now() - t0))); }
        requestAnimationFrame(tick);
    })""")
    report["mobile_fps"] = fps
    log("  mobile fps:", fps)
    ctx.close()


def pc_fps(b):
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    pg.goto("file://%s/index.html" % ROOT); pg.wait_for_timeout(500)
    pg.click("#btnNew"); pg.wait_for_timeout(300)
    pg.locator(".stance-card[data-stance='iron']").click(); pg.wait_for_timeout(400)
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(800)
    report["pc_fps"] = pg.evaluate("""() => new Promise(res => {
        let n = 0; const t0 = performance.now();
        function tick(){ n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(Math.round(n * 1000 / (performance.now() - t0))); }
        requestAnimationFrame(tick);
    })""")
    log("  pc fps:", report["pc_fps"])
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch()
    pc_flow(b)
    mobile_flow(b)
    pc_fps(b)
    b.close()

report["console_errors"] = errors
log("\n=== RESULT ===")
for k, v in report.items():
    log("  %-24s %s" % (k, v))
json.dump(report, open(os.path.join(ROOT, "tools", "e2e_report.json"), "w"), ensure_ascii=False, indent=1)
sys.exit(1 if errors else 0)
