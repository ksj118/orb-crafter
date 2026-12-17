#!/usr/bin/env python3
"""라이브(https://ksj118.github.io/orb-crafter/) v3.0 검수 — 실제 배포본에서 통합감·손맛 연출 확인."""
import os
import sys

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
URL = "https://ksj118.github.io/orb-crafter/"
OUT = "/workspace/work/orb_crafter/screenshots"
errors, bad_res = [], []


def attach(pg):
    pg.on("console", lambda m: errors.append("[console] " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[pageerror] " + str(e)))
    pg.on("response", lambda r: bad_res.append((r.status, r.url)) if r.status >= 400 else None)


def images_ok(pg):
    return pg.evaluate("""()=>{const d=[...document.images].filter(i=>(!i.complete||i.naturalWidth<=0));
      return {total:document.images.length, broken:d.map(i=>i.currentSrc||i.src)};}""")


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    attach(pg)
    pg.goto(URL, wait_until="networkidle")
    pg.wait_for_timeout(1200)
    print("ver:", pg.inner_text(".ver-line"))
    print("title images:", images_ok(pg))

    pg.click("#btnNew"); pg.wait_for_timeout(500)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(800)
    pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(1600)
    pg.evaluate("()=>{const E=window.Engine; E.startCombat(window.OGB.run,['ghoulDog','ghoulDog']); window.OGB.run.combatTier='normal'; window.OGB.run.energy=3; window.OGB.go('battle');}")
    pg.wait_for_timeout(1200)
    live = pg.evaluate("""()=>{const c=document.getElementById('ambient');
      let nz=0; try{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        for(let i=3;i<d.length;i+=4*11){ if(d[i]>0) nz++; }}catch(e){nz=-1}
      return {canvas:[c.width,c.height], n:window.Ambient.count(), on:window.Ambient.active(), px:nz,
        ground:document.querySelectorAll('.unit-ground').length, fog:document.querySelectorAll('.unit-fog').length,
        floor:getComputedStyle(document.getElementById('battleField')).getPropertyValue('--floor-1').trim(),
        hitstopApi:typeof window.VFX.hold==='function'};}""")
    print("live battle:", live)
    idx = pg.evaluate("()=>{const r=window.OGB.run; for(let i=0;i<r.hand.length;i++) if(window.Engine.isAttack(r.hand[i])) return i; return 0;}")
    pg.locator("#hand .card").nth(idx).hover(); pg.wait_for_timeout(300)
    prev = pg.evaluate("""()=>{const e=document.querySelector('.enemy.hp-prev-on'); if(!e) return null;
      const b=e.querySelector('.hpbar'); return {num:(b.querySelector('.hp-prev-num')||{}).textContent||'',
        w:b.querySelector('.hp-prev').style.width, text:(b.querySelector('span')||{}).textContent};}""")
    print("hp preview:", prev)
    pg.screenshot(path=os.path.join(OUT, "live_v3_pc_preview.png"))
    pg.mouse.move(640, 300); pg.wait_for_timeout(150)
    shot_before = os.path.join(OUT, "live_v3_pc_battle.png")
    pg.screenshot(path=shot_before)

    # 보스 인트로
    pg.evaluate("()=>{const E=window.Engine; E.startCombat(window.OGB.run,['warden']); window.OGB.run.combatTier='boss'; window.OGB.go('battle');}")
    pg.wait_for_timeout(1200)
    intro = pg.evaluate("""()=>({vis:!document.getElementById('bossIntro').classList.contains('hidden'),
      act:(document.getElementById('biAct')||{}).textContent||'', name:(document.getElementById('biName')||{}).textContent||''})""")
    print("boss intro:", intro)
    pg.screenshot(path=os.path.join(OUT, "live_v3_pc_boss_intro.png"))
    pg.wait_for_function("()=>document.getElementById('bossIntro').classList.contains('hidden')", timeout=8000)
    pg.screenshot(path=os.path.join(OUT, "live_v3_pc_boss.png"))

    print("pc errors:", errors)
    print("bad responses:", bad_res)
    print("battle images:", images_ok(pg))
    ctx.close()

    # 모바일
    errors.clear(); bad_res.clear()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    pg = ctx.new_page(); attach(pg)
    pg.goto(URL, wait_until="networkidle"); pg.wait_for_timeout(1000)
    pg.tap("#btnNew"); pg.wait_for_timeout(500)
    pg.locator(".stance-card[data-stance='star']").tap(); pg.wait_for_timeout(700)
    pg.locator(".map-node.current").first.tap(); pg.wait_for_timeout(1600)
    mo = pg.evaluate("""()=>{const c=document.getElementById('ambient'); return {canvas:[c.width,c.height],
      on:window.Ambient.active(), ground:document.querySelectorAll('.unit-ground').length};}""")
    print("mo battle:", mo)
    pg.screenshot(path=os.path.join(OUT, "live_v3_mo_battle.png"))
    print("mo images:", images_ok(pg))
    print("mo errors:", errors)
    print("mo bad responses:", bad_res)
    ctx.close()
    b.close()

sys.exit(1 if errors or bad_res else 0)
