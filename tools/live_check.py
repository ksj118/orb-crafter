#!/usr/bin/env python3
"""라이브(https://ksj118.github.io/orb-crafter/) 검수 — 실제 배포본으로 전투 화면 스크린샷 + 이미지/콘솔 확인."""
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
URL = "https://ksj118.github.io/orb-crafter/"
OUT = "/workspace/work/orb_crafter/screenshots"
errors, broken = [], []


def attach(pg):
    pg.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))


def images_ok(pg):
    return pg.evaluate("""()=>{const d=[...document.images].filter(i=>(!i.complete||i.naturalWidth<=0));
      return {total:document.images.length, broken:d.map(i=>i.currentSrc||i.src)};}""")


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])

    # PC
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page(); attach(pg)
    pg.goto(URL, wait_until="networkidle"); pg.wait_for_timeout(1200)
    ver = pg.inner_text(".ver-line")
    im = images_ok(pg)
    pg.click("#btnNew"); pg.wait_for_timeout(500)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(800)
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(1500)
    info = pg.evaluate("""()=>{const i=document.querySelector('#hero .sprite img');
      const cs=getComputedStyle(i);
      const r=i.getBoundingClientRect();
      return {src:i.currentSrc.split('/').pop(), nw:i.naturalWidth, mask:cs.maskImage||cs.webkitMaskImage,
              w:Math.round(r.width), h:Math.round(r.height), y:Math.round(r.bottom)};}""")
    pg.screenshot(path=os.path.join(OUT, "live_pc_battle.png"))
    print("live ver:", ver)
    print("title images:", im)
    print("hero sprite:", info)

    # 보스
    pg.evaluate("""()=>{const E=window.Engine; E.startCombat(window.OGB.run,['warden']); window.OGB.run.combatTier='boss'; window.OGB.go('battle');}""")
    pg.wait_for_timeout(1200)
    pg.screenshot(path=os.path.join(OUT, "live_pc_boss.png"))
    print("battle images:", images_ok(pg))
    print("pc errors:", errors)
    ctx.close()

    # MOBILE
    errors.clear()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    pg = ctx.new_page(); attach(pg)
    pg.goto(URL, wait_until="networkidle"); pg.wait_for_timeout(1000)
    pg.tap("#btnNew"); pg.wait_for_timeout(500)
    pg.locator(".stance-card[data-stance='star']").tap(); pg.wait_for_timeout(700)
    pg.locator(".map-node.current").first.tap(); pg.wait_for_timeout(1500)
    pg.screenshot(path=os.path.join(OUT, "live_mo_battle.png"))
    print("mo images:", images_ok(pg))
    print("mo errors:", errors)
    ctx.close()
    b.close()

bad = errors or broken
sys.exit(1 if bad else 0)
