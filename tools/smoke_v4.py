#!/usr/bin/env python3
"""v4.0 스모크 — 콘솔 에러·새 화면 스샷만 빠르게."""
import os, sys
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright
ROOT = "/workspace/work/orb_crafter"
SHOT = os.path.join(ROOT, "screenshots")
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.on("console", lambda m: errs.append("[console] " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("[pageerror] " + str(e)))
    pg.goto("file://" + ROOT + "/index.html", wait_until="load")
    pg.wait_for_timeout(1200)
    pg.screenshot(path=SHOT + "/sm_title.png")
    pg.click("#btnNew"); pg.wait_for_timeout(500)
    pg.screenshot(path=SHOT + "/sm_stance.png")
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(800)
    pg.screenshot(path=SHOT + "/sm_map.png")
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(1200)
    pg.screenshot(path=SHOT + "/sm_battle.png")
    # 카드 호버 키워드
    pg.locator("#hand .card").first.hover(); pg.wait_for_timeout(450)
    pg.screenshot(path=SHOT + "/sm_hover.png")
    kw = pg.evaluate("()=>{const b=document.getElementById('kwtips');return {hidden:b.classList.contains('hidden'), n:b.children.length, text:(b.textContent||'').slice(0,120)};}")
    print("kwtips:", kw)
    # 메뉴
    pg.click("#btnMenu"); pg.wait_for_timeout(400)
    pg.screenshot(path=SHOT + "/sm_menu.png")
    pg.click("#modalClose"); pg.wait_for_timeout(200)
    # 로그
    pg.click("#btnLog"); pg.wait_for_timeout(400)
    pg.screenshot(path=SHOT + "/sm_log.png")
    # 덱 → 카드 상세
    pg.click("#btnLog"); pg.wait_for_timeout(150)
    pg.click("#btnDeck"); pg.wait_for_timeout(400)
    pg.locator(".deck-grid .card").first.click(); pg.wait_for_timeout(500)
    pg.screenshot(path=SHOT + "/sm_detail.png")
    print("detail:", pg.evaluate("()=>{const d=document.querySelector('.card-detail');return d?{n:d.querySelectorAll('.kw-tip').length, hist:(d.querySelector('.cd-hist')||{}).textContent}:null;}"))
    print("errors:", errs)
    b.close()
