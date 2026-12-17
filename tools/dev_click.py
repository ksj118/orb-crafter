import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":800})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(700)
    pg.evaluate("()=>OGB.startRun('blood',{zone:1, zoneOrder:DB.themeOrder(42)})")
    pg.wait_for_timeout(400)
    pg.evaluate("""()=>{const r=OGB.run,d=r.dungeon; const t=d.tiles.find(x=>x.t==='battle');
      const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
      d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1500)
    print(pg.evaluate("""()=>({screen:OGB.ui.screen, busy:OGB.ui.busy, suppress:OGB.ui.suppress, qte:OGB.qte.state(), cards:document.querySelectorAll('#hand .card').length, hand:OGB.run.hand.map(c=>({id:c.id,cost:Engine.cardCost(c),playable:Engine.playable(OGB.run,c)})), toasts:[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent)})"""))
    # 실제 좌표 클릭
    bb=pg.query_selector("#hand .card").bounding_box()
    pg.mouse.click(bb["x"]+bb["width"]/2, bb["y"]+bb["height"]*0.6)
    pg.wait_for_timeout(1200)
    print(pg.evaluate("""()=>({hand:OGB.run.hand.length, energy:OGB.run.energy, ehp:OGB.run.combat.enemies[0].hp, toasts:[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent), busy:OGB.ui.busy})"""))
    print("errs",errs[:5])
    b.close()
