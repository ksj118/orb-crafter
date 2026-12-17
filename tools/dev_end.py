import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS=os.path.join(ROOT,"screenshots")
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":800})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(600)
    print(pg.evaluate("""()=>{
      OGB.startRun('star',{zone:8, zoneOrder:DB.themeOrder(9)});
      const r=OGB.run;
      const d=r.dungeon; const t=d.tiles[d.boss];
      const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
      d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y);
      return {phase:r.phase, enemy:r.combat.enemies[0].name, hp:r.combat.enemies[0].hp, isBoss:r.combat.enemies[0].isBoss, theme:Engine.zoneOf(r).name, sprite:DB.bossSprite(r.combat.enemies[0])};
    }"""))
    pg.wait_for_timeout(2200)
    pg.screenshot(path=SHOTS+"/v6_boss_intro.png")
    # 보스 처치 → 진엔딩
    print(pg.evaluate("""()=>{
      const r=OGB.run;
      r.combat.enemies.forEach(e=>{e.hp=0;});
      return {phase:r.phase};
    }"""))
    pg.evaluate("()=>{const r=OGB.run; r.combat.over=true; r.combat.result='win'; }")
    # resolveWin은 내부 함수이므로 이벤트 없이 finishCombat + conclude 경로를 직접 재현
    pg.evaluate("""()=>{
      const r=OGB.run;
      Engine.finishCombat(r);
      OGB.concludeSortie(r.phase==='victory' ? 'ending' : (r.extract && r.extract.reason==='boss' ? 'boss':'exit'));
    }""")
    pg.wait_for_timeout(1800)
    print(pg.evaluate("()=>({screen:OGB.ui.screen, hall:document.getElementById('hall').innerHTML.slice(0,120), title:document.querySelector('.ending-title')&&document.querySelector('.ending-title').textContent})"))
    pg.screenshot(path=SHOTS+"/v6_ending.png")
    print("errs", errs[:8])
    b.close()
