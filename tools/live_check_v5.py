#!/usr/bin/env python3
"""라이브(https://ksj118.github.io/orb-crafter/) v5.0 검수 — 배포본에서 5×5 던전·창고·포즈·QTE·성능 모드 확인.

확인: HTTP 200 · v5.0 표기 · 5×5 안개 그리드(25칸) · 편성 모달 · 제단 · 전투(QTE 표식·포즈 스프라이트 로드)
      · 모바일(390×844) 던전 타일 크기/화면 안 · 콘솔/페이지 에러 0 · 깨진 이미지 0 · 4xx/5xx 0
"""
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
URL = "https://ksj118.github.io/orb-crafter/"
OUT = "/workspace/work/orb_crafter/screenshots"
errors, bad_res, checks = [], [], []


def attach(pg, tag):
    pg.on("console", lambda m: errors.append("[%s console] %s" % (tag, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[%s pageerror] %s" % (tag, str(e))))
    pg.on("response", lambda r: bad_res.append((tag, r.status, r.url)) if r.status >= 400 else None)


def check(name, cond, detail=""):
    checks.append((name, bool(cond), detail))
    print(("  ✅ " if cond else "  ❌ ") + name + (" — " + str(detail) if detail != "" else ""), flush=True)


def images_ok(pg):
    pg.evaluate("()=>document.querySelectorAll('img').forEach(i=>{i.loading='eager';})")
    pg.wait_for_timeout(450)
    d = pg.evaluate("""()=>Array.from(document.images).map(i=>({src:(i.currentSrc||i.src).split('/').pop(), w:i.naturalWidth, ok:i.complete}))""")
    return len(d), [x for x in d if not x["ok"] or x["w"] <= 0]


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page(); attach(pg, "pc")
    resp = pg.goto(URL, wait_until="networkidle")
    pg.wait_for_timeout(1000)
    check("라이브 HTTP 200", resp is not None and resp.status == 200, resp.status if resp else None)
    ver = pg.inner_text(".ver-line")
    check("라이브 버전 v5.0", "v5.0" in ver, ver)
    pg.screenshot(path=os.path.join(OUT, "live_v5_pc_title.png"))
    pg.click("#btnNew"); pg.wait_for_timeout(400)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(500)
    check("편성 모달", "출격 편성" in pg.inner_text("#modalTitle"), pg.inner_text("#modalTitle"))
    pg.screenshot(path=os.path.join(OUT, "live_v5_pc_loadout.png"))
    pg.locator("#modalFoot .btn").last.click(); pg.wait_for_timeout(700)
    tiles = pg.locator(".d5-tile").count(); fog = pg.locator(".d5-tile.fog").count()
    check("라이브 5×5 안개 그리드", tiles == 25 and fog >= 14, "tiles=%d fog=%d" % (tiles, fog))
    pg.screenshot(path=os.path.join(OUT, "live_v5_pc_dungeon.png"))
    if pg.locator(".d5-tile.adj[data-t='altar']").count():
        pg.locator(".d5-tile.adj[data-t='altar']").first.click(); pg.wait_for_timeout(500)
        check("라이브 제단 화면", pg.evaluate("document.body.dataset.screen") == "altar")
        pg.screenshot(path=os.path.join(OUT, "live_v5_pc_altar.png"))
        pg.locator(".altar-opt").first.click(); pg.wait_for_timeout(350)
        pg.click("#btnAltarGo"); pg.wait_for_timeout(450)
    for step in range(6):
        scr = pg.evaluate("document.body.dataset.screen")
        if scr == "battle": break
        if scr == "event":
            pg.locator(".event-choice").first.click(); pg.wait_for_timeout(300)
            go = pg.locator(".event-choices .btn-primary, .event-choices button.btn")
            if go.count(): go.first.click(); pg.wait_for_timeout(350)
        elif scr == "shop":
            pg.click("#btnLeaveShop"); pg.wait_for_timeout(350)
        elif scr == "exit":
            pg.click("#btnExitStay"); pg.wait_for_timeout(350)
        elif scr == "altar":
            pg.locator(".altar-opt").first.click(); pg.wait_for_timeout(250)
            pg.click("#btnAltarGo"); pg.wait_for_timeout(350)
        # 다음 인접 칸: 전투 우선
        bt = pg.locator(".d5-tile.adj[data-t='battle']")
        any_adj = pg.locator(".d5-tile.adj:not(.cleared)")
        if bt.count(): bt.first.click()
        elif any_adj.count(): any_adj.first.click()
        else: break
        pg.wait_for_timeout(1100)
    scr = pg.evaluate("document.body.dataset.screen")
    if scr == "battle":
        check("라이브 전투 진입", True)
        pg.evaluate("()=>{const r=OGB.run; r.energy=9; if(!r.hand.some(c=>Engine.isQteCard(r,c))) r.hand.push(Engine.makeCard('bleedSlash')); OGB.renderBattle();}")
        check("라이브 QTE 표식", pg.locator("#hand .qte-mark").count() >= 1, pg.locator("#hand .qte-mark").count())
        n, bad = images_ok(pg)
        check("라이브 전투 이미지 깨짐 0 (%d장)" % n, len(bad) == 0, bad)
        # 포즈 스프라이트 직접 로드 확인
        pose_ok = pg.evaluate("""()=>new Promise(res=>{const im=new Image(); im.onload=()=>res(im.naturalWidth>0); im.onerror=()=>res(false); im.src='assets/art/hero_blood_attack.webp';})""")
        check("라이브 포즈 스프라이트 로드", pose_ok is True)
        pg.screenshot(path=os.path.join(OUT, "live_v5_pc_battle.png"))
    else:
        check("라이브 전투 진입", scr in ("battle",), scr)
    n, bad = images_ok(pg)
    check("PC 이미지 깨짐 0 (%d장)" % n, len(bad) == 0, bad)
    ctx.close()

    # 모바일
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (Linux; Android 10; SM-N970F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36")
    pg = ctx.new_page(); attach(pg, "mo")
    pg.goto(URL, wait_until="networkidle"); pg.wait_for_timeout(1000)
    pg.tap("#btnNew"); pg.wait_for_timeout(350)
    pg.locator(".stance-card[data-stance='star']").tap(); pg.wait_for_timeout(450)
    pg.locator("#modalFoot .btn").last.tap(); pg.wait_for_timeout(650)
    tb = pg.evaluate("()=>{const ts=Array.from(document.querySelectorAll('.d5-tile')).map(t=>t.getBoundingClientRect()); return {n:ts.length, minW:Math.min(...ts.map(r=>r.width)), minH:Math.min(...ts.map(r=>r.height)), maxB:Math.max(...ts.map(r=>r.bottom)), vh:innerHeight};}")
    check("라이브 모바일 5×5 타일", tb["n"] == 25 and tb["minW"] >= 54 and tb["maxB"] <= tb["vh"], tb)
    pg.screenshot(path=os.path.join(OUT, "live_v5_mo_dungeon.png"))
    n, bad = images_ok(pg)
    check("모바일 이미지 깨짐 0 (%d장)" % n, len(bad) == 0, bad)
    ctx.close()
    b.close()

print("\nlive check:", sum(1 for c in checks if c[1]), "/", len(checks))
print("errors:", errors)
print("bad responses:", bad_res)
ok = all(c[1] for c in checks) and not errors and not bad_res
sys.exit(0 if ok else 1)
