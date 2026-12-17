#!/usr/bin/env python3
"""빠른 전투 화면 검수 — PC/모바일 아레나 + 지도 토스트 위치 스크린샷만 찍는다."""
import os
import sys
from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
ROOT = "/workspace/work/orb_crafter"
OUT = os.path.join(ROOT, "screenshots")
os.makedirs(OUT, exist_ok=True)

errors = []


def attach(pg):
    pg.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))


def battle_setup(pg, stance="blood", enemies=None, tier="normal"):
    pg.evaluate("""cfg => {
      const E = window.Engine;
      if (!window.OGB.run || window.OGB.run.phase === 'title') E.createRun(0, cfg.stance);
      const r = window.OGB.run;
      r.stance = cfg.stance;
      E.startCombat(r, cfg.enemies); r.combatTier = cfg.tier;
      window.OGB.go('battle');
    }""", {"stance": stance, "enemies": enemies or ["ghoulDog", "marauder"], "tier": tier})


with sync_playwright() as p:
    b = p.chromium.launch()

    # ── PC ──
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page(); attach(pg)
    pg.goto("file://%s/index.html" % ROOT); pg.wait_for_timeout(900)
    pg.click("#btnSeedCopy"); pg.wait_for_timeout(200)
    pg.click("#btnNew"); pg.wait_for_timeout(400)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(500)
    pg.screenshot(path=os.path.join(OUT, "_q_map.png"))
    print("toast box:", pg.evaluate("()=>{const r=document.getElementById('toasts').getBoundingClientRect(); return [r.x,r.y,r.width,r.height];}"))
    print("map head box:", pg.evaluate("()=>{const r=document.querySelector('.map-head').getBoundingClientRect(); return [r.x,r.y,r.width,r.height];}"))
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(1200)
    pg.screenshot(path=os.path.join(OUT, "_q_battle.png"))
    print("hero box:", pg.evaluate("()=>{const r=document.querySelector('#hero .sprite').getBoundingClientRect(); return [r.x|0,r.y|0,r.width|0,r.height|0];}"))
    print("enemy box:", pg.evaluate("()=>{const r=document.querySelector('#enemyRow').getBoundingClientRect(); return [r.x|0,r.y|0,r.width|0,r.height|0];}"))
    print("hint box:", pg.evaluate("()=>{const h=document.getElementById('battleHint'); const r=h.getBoundingClientRect(); return [h.className, r.x|0,r.y|0,r.width|0,r.height|0];}"))
    # 3적 + 호버
    battle_setup(pg, "blood", ["ghoulDog", "marauder", "shadowPriest"])
    pg.wait_for_timeout(900)
    pg.screenshot(path=os.path.join(OUT, "_q_battle3.png"))
    pg.locator("#hand .card").nth(2).hover(); pg.wait_for_timeout(400)
    pg.screenshot(path=os.path.join(OUT, "_q_hover.png"))
    # 보스
    battle_setup(pg, "star", ["warden"], "boss"); pg.wait_for_timeout(1000)
    pg.screenshot(path=os.path.join(OUT, "_q_boss.png"))
    print("pc errors:", errors)
    ctx.close()

    # ── 모바일 ──
    errors.clear()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    pg = ctx.new_page(); attach(pg)
    pg.goto("file://%s/index.html" % ROOT); pg.wait_for_timeout(900)
    pg.tap("#btnNew"); pg.wait_for_timeout(500)
    pg.locator(".stance-card[data-stance='star']").tap(); pg.wait_for_timeout(700)
    pg.locator(".map-node.current").first.tap(); pg.wait_for_timeout(1200)
    pg.screenshot(path=os.path.join(OUT, "_q_mo_battle.png"))
    print("mo hero:", pg.evaluate("()=>{const r=document.querySelector('#hero .sprite').getBoundingClientRect(); return [r.x|0,r.y|0,r.width|0,r.height|0];}"))
    print("mo enemy:", pg.evaluate("()=>{const r=document.querySelector('#enemyRow').getBoundingClientRect(); return [r.x|0,r.y|0,r.width|0,r.height|0];}"))
    battle_setup(pg, "iron", ["ghoulDog", "marauder", "shadowPriest"])
    pg.wait_for_timeout(900)
    pg.screenshot(path=os.path.join(OUT, "_q_mo_battle3.png"))
    battle_setup(pg, "iron", ["warden"], "boss"); pg.wait_for_timeout(1000)
    pg.screenshot(path=os.path.join(OUT, "_q_mo_boss.png"))
    print("mo errors:", errors)
    ctx.close()
    b.close()
sys.exit(1 if errors else 0)
