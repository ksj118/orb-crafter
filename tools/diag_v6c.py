import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto("file://%s/sim.html"%ROOT); pg.wait_for_timeout(300)
    print(pg.evaluate("""()=>{
      const forge={gold:5,cap:4,hp:3,orb:1,qte:3};
      const wh = Bot.buildStash('blood', 140, {zone:1, seedOffset:5000000, forge});
      const lo = Bot.pickLoadout(wh, DB.loadoutCap(8, forge.cap));
      const tiers={}; const names={}; let reachedBoss=0, bossWins=0;
      for (let i=0;i<60;i++){
        const r=Bot.runOne(1000003+i*7919,'blood',{smart:true,zone:8,loadout:lo,forge});
        const k=r.deathTier||'none'; tiers[k]=(tiers[k]||0)+1;
        (r.deathEnemies||[]).forEach(n=>names[n]=(names[n]||0)+1);
        if(r.bossClear)bossWins++;
      }
      return {tiers,names,deck:lo.cards.map(c=>DB.cards[c.id].name),cost:Engine.loadoutCost(lo)};
    }"""))
    b.close()
