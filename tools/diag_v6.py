import os, json
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto("file://%s/sim.html"%ROOT); pg.wait_for_timeout(300)
    print(pg.evaluate("""()=>{
      const wh = Bot.buildStash('blood', 140, {zone:1, seedOffset:5000000});
      const lo = Bot.pickLoadout(wh, DB.loadoutCap(8));
      const run=Engine.createRun(1000003,'blood',{zone:8, loadout:lo});
      const log=[];
      let guard=0;
      while(guard++<4000){
        const ph=run.phase;
        if(ph==='map'){ Bot.useOrbsSmart(run); Bot.smartMove(run); }
        else if(ph==='battle'){
          const first={enemies:run.combat.enemies.map(e=>({n:e.name,hp:e.hp,shell:e.shell,st:e.st.str})), hp:run.hp, block:run.block};
          let tg=0, turns=0;
          while(!run.combat.over && tg++<200){ Bot.playTurnSmart(run); turns++; }
          log.push({turns:turns, start:first, endHp:run.hp, result:run.combat.result, dealt:run.stats.damage});
          if(run.combat.result==='win') { Engine.finishCombat(run); if(run.phase==='victory') break; }
          else break;
        }
        else if(ph==='reward') { Bot.useOrbsSmart(run); Engine.closeReward(run); }
        else if(ph==='altar') { Engine.altarTake(run,0); Bot.useOrbsSmart(run); Engine.leaveRoom(run); }
        else if(ph==='shop') { Engine.leaveRoom(run); }
        else if(ph==='event') { Engine.eventChoice(run,0); Engine.leaveRoom(run); }
        else if(ph==='exit') { Engine.exitChoice(run,true); break; }
        else break;
      }
      return {deck:lo.cards.map(c=>DB.cards[c.id].name), cost:Engine.loadoutCost(lo), log, phase:run.phase, hp:run.hp, maxHp:run.maxHp, theme:Engine.zoneOf(run).name};
    }"""))
    b.close()
