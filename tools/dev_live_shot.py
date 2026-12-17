import os, math
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://ksj118.github.io/orb-crafter/"
errs = []

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(BASE, wait_until="load"); pg.wait_for_timeout(2500)
    print("ver:", pg.evaluate("()=>document.querySelector('.ver-line').textContent"))
    pg.evaluate("()=>{localStorage.clear(); OGB.startRun('blood',{zone:1, zoneOrder:DB.themeOrder(777)});}")
    pg.wait_for_timeout(700)
    pg.screenshot(path=ROOT + "/screenshots/live_v61_map.png")
    m = pg.evaluate("""()=>{const b=document.querySelector('#mapBody'), f=document.querySelector('#mapFoot');
      const fr=f.getBoundingClientRect(); return {scroll:b.scrollHeight, client:b.clientHeight, footBottom:Math.round(fr.bottom), vh:innerHeight};}""")
    print("map fit:", m)
    pg.evaluate("""()=>{const r=OGB.run,d=r.dungeon; const t=d.tiles.find(x=>x.t==='battle');
      const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
      d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1800)
    # 혈검
    pg.evaluate("""()=>{const r=OGB.run; const c=r.deck.find(x=>DB.cards[x.id].rarity==='rare')||r.deck[0]; OGB.qte.start('slash', c, ()=>{});}""")
    pg.wait_for_timeout(300)
    g = pg.evaluate("""()=>{const l=document.querySelector('.qs-line'), st=document.querySelector('#qsStage'); const m=/rotate\\(([-\\d.]+)deg\\)/.exec(l.style.transform); const r=st.getBoundingClientRect(); return {ang:parseFloat(m[1]), len:parseFloat(l.style.width), cx:r.x+r.width/2, cy:r.y+r.height/2};}""")
    rad = math.radians(g["ang"]); half = g["len"] / 2
    pg.mouse.move(g["cx"] - math.cos(rad) * half * 0.92, g["cy"] - math.sin(rad) * half * 0.92); pg.mouse.down()
    pg.mouse.move(g["cx"] + math.cos(rad) * half * 0.6, g["cy"] + math.sin(rad) * half * 0.6, steps=6)
    pg.wait_for_timeout(130)
    pg.screenshot(path=ROOT + "/screenshots/live_v61_qte_slash.png")
    pg.mouse.move(g["cx"] + math.cos(rad) * half * 1.1, g["cy"] + math.sin(rad) * half * 1.1, steps=4); pg.mouse.up()
    pg.wait_for_timeout(700)
    print("slash result:", pg.evaluate("()=>OGB.qte.state()"))
    pg.evaluate("()=>OGB.qte.close()"); pg.wait_for_timeout(500)
    # 성좌
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('rune', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(300)
    pts = pg.evaluate("""()=>[...document.querySelectorAll('.qr-dot')].map(d=>{const r=d.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})""")
    pg.mouse.move(pts[0]["x"], pts[0]["y"]); pg.mouse.down(); pg.wait_for_timeout(120)
    for q in pts[1:]:
        pg.mouse.move(q["x"], q["y"], steps=5); pg.wait_for_timeout(90)
        if q is pts[1]:
            pg.mouse.move((pts[1]["x"] + pts[-1]["x"]) / 2, (pts[1]["y"] + pts[-1]["y"]) / 2 - 50, steps=4)
    pg.wait_for_timeout(120)
    pg.screenshot(path=ROOT + "/screenshots/live_v61_qte_rune.png")
    pg.mouse.up()
    pg.wait_for_timeout(900)
    print("rune result:", pg.evaluate("()=>OGB.qte.state()"))
    pg.evaluate("()=>OGB.qte.close()"); pg.wait_for_timeout(400)
    # 기갑
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('aim', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(120)
    for _ in range(90):
        d = pg.evaluate("()=>{const r=document.getElementById('qaRing'); return r?parseFloat(r.style.width)/2:999;}")
        if abs(d - 30) <= 10:
            pg.screenshot(path=ROOT + "/screenshots/live_v61_qte_aim.png")
            break
        pg.wait_for_timeout(8)
    pg.evaluate("()=>OGB.qte.close()")
    print("errs:", errs[:6])
    b.close()
