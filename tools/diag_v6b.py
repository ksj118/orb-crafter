import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto("file://%s/sim.html"%ROOT); pg.wait_for_timeout(300)
    print(pg.evaluate("""()=>{
      const forge={gold:5,cap:4,hp:3,orb:1,qte:3};
      const out={};
      for (const st of ['blood','star','iron']) {
        const wh = Bot.buildStash(st, 140, {zone:1, seedOffset:5000000, forge});
        const cap = DB.loadoutCap(8, forge.cap);
        const lo = Bot.pickLoadout(wh, cap);
        let boss=0, dead=0, ext=0, clearSum=0;
        const N=60;
        for (let i=0;i<N;i++){
          const seed=1000003+i*7919;
          const r=Bot.runOne(seed, st, {smart:true, zone:8, loadout:lo, forge});
          if(r.bossClear)boss++; if(r.dead)dead++; if(r.extracted)ext++; clearSum+=r.cleared;
        }
        out[st]={boss:boss/N, dead:dead/N, ext:ext/N, avgClear:clearSum/N, cards:lo.cards.length, cost:Engine.loadoutCost(lo)};
      }
      return out;
    }"""))
    b.close()
