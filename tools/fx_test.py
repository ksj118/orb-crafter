import os, time
from playwright.sync_api import sync_playwright
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
ROOT="/workspace/work/orb_crafter"; SH=ROOT+"/screenshots"; T=time.strftime("%H%M%S")
def shot(pg,n): pg.screenshot(path="%s/fx_%s_%s.png"%(SH,T,n)); print(" shot",n,flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":800})
    pg.on("pageerror", lambda e: print("PAGEERR", e))
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(400)
    pg.click("#btnNew"); pg.wait_for_timeout(300)
    pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(400)
    # 보스전 + 처치 순간
    pg.evaluate("()=>{const r=window.OGB.run; r.phase='battle'; r.combatTier='boss'; window.Engine.startCombat(r,['warden']); window.OGB.go('battle');}")
    pg.wait_for_timeout(400)
    pg.evaluate("()=>{const r=window.OGB.run; r.combat.enemies.forEach(e=>e.hp=1); window.OGB.render();}")
    pg.wait_for_timeout(200)
    for _ in range(4):
        c=pg.locator('#hand .card.playable[data-type="attack"]')
        if c.count()==0: pg.click("#btnEndTurn",force=True); pg.wait_for_timeout(1500); continue
        c.first.click(force=True); break
    pg.wait_for_timeout(450); shot(pg,"boss_slain_fx")
    pg.wait_for_timeout(400); shot(pg,"boss_slain_fx2")
    pg.wait_for_timeout(1600); shot(pg,"top3_reward")
    # 타락 대박
    pg.wait_for_timeout(800)
    pg.evaluate("()=>{const r=window.OGB.run; r.phase='battle'; window.Engine.startCombat(r,['marauder']); for(let i=0;i<10;i++) r.orbs.push({type:'corrupt',uid:'j'+i}); window.OGB.go('battle');}")
    pg.wait_for_timeout(300)
    got=False
    for i in range(10):
        if pg.locator(".orb:visible").count()==0: break
        pg.locator(".orb:visible").first.click(force=True); pg.wait_for_timeout(250)
        card=pg.locator("#hand .card:visible").first
        if card.count()==0: break
        card.click(force=True); pg.wait_for_timeout(350)
        if pg.locator("#overlay:not(.hidden)").count()==0: continue
        pg.evaluate("()=>{const r=window.OGB.run; r._origNext=r.rng.next; r.rng.next=function(){ return 0.1; };}")
        btn=pg.locator(".craft-opt").first
        btn.click(); pg.wait_for_timeout(1400)
        txt=pg.evaluate("document.querySelector('#modalBody')?.innerText || ''")
        if "대박" in txt:
            shot(pg,"corrupt_jackpot_%d"%i); got=True
        else:
            shot(pg,"corrupt_curse_%d"%i)
        pg.evaluate("()=>{const r=window.OGB.run; if(r._origNext) r.rng.next=r._origNext;}")
        pg.wait_for_timeout(2200)
        shot(pg,"jackpot_after")
        pg.click("#modalClose"); pg.wait_for_timeout(250)
        if got: break
    print("jackpot found:", got)
    b.close()
