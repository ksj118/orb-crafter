import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(500)
    pg.evaluate("()=>OGB.startRun('star',{zone:2, zoneOrder:DB.themeOrder(5)})"); pg.wait_for_timeout(300)
    pg.evaluate("""()=>{const r=OGB.run,d=r.dungeon; const t=d.tiles.find(x=>x.t==='battle');
      const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
      d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1500)
    print(pg.evaluate("""()=>{
      const g=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),bottom:Math.round(r.bottom)};};
      return {vw:innerWidth,vh:innerHeight, hero:g('.hero .sprite'), field:g('.battle-field'), hand:g('#hand'), handWrap:g('.hand-wrap'), card:g('.hand .card'), enemy:g('#enemyRow .enemy'), energy:g('#energyCore'), endTurn:g('#btnEndTurn'), cardStyle:{w:getComputedStyle(document.querySelector('.hand .card')).width,h:getComputedStyle(document.querySelector('.hand .card')).height}, heroH:getComputedStyle(document.querySelector('.hero .sprite')).height};
    }"""))
    b.close()
