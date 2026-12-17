import os, time
from playwright.sync_api import sync_playwright
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
ROOT="/workspace/work/orb_crafter"; SH=ROOT+"/screenshots"; T=time.strftime("%H%M%S")
errs=[]; ok={}
def shot(pg,n): pg.screenshot(path="%s/fl_%s_%s.png"%(SH,T,n))
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":1280,"height":800}); pg=ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(400)
    pg.click("#btnNew"); pg.wait_for_timeout(300)
    pg.locator(".stance-card[data-stance='star']").click(); pg.wait_for_timeout(400)
    # 저장 확인
    ok["saved"] = pg.evaluate("!!localStorage.getItem('orbcrafter.save.v1')")
    pg.reload(); pg.wait_for_timeout(500)
    ok["continue_visible"] = pg.locator("#btnContinue").is_visible()
    pg.click("#btnContinue"); pg.wait_for_timeout(700)
    ok["continue_screen"] = pg.evaluate("document.body.dataset.screen")
    shot(pg,"continue")
    # 3층 보스 처치 → 무한 심연 선택
    pg.evaluate("""()=>{const r=window.OGB.run; r.map.act=3; r.row=4; r.node=0; r.phase='battle'; r.combatTier='boss';
      window.Engine.startCombat(r,['abyssLord']); window.OGB.go('battle');}""")
    pg.wait_for_timeout(600)
    pg.evaluate("()=>{const r=window.OGB.run; r.combat.enemies.forEach(e=>e.hp=1); window.OGB.render();}")
    pg.wait_for_timeout(200)
    for _ in range(6):
        if pg.evaluate("document.body.dataset.screen")!="battle": break
        c=pg.locator('#hand .card.playable[data-type="attack"]')
        if c.count()==0:
            if pg.locator("#btnEndTurn").is_visible(): pg.click("#btnEndTurn",force=True)
            pg.wait_for_timeout(1500); continue
        c.first.click(force=True); pg.wait_for_timeout(400)
        if pg.locator("#hand .card.selected").count(): pg.locator(".enemy.hittable").first.click(force=True); pg.wait_for_timeout(300)
        pg.wait_for_timeout(2200)
    ok["after_act3_boss"] = pg.evaluate("document.body.dataset.screen")
    pg.locator(".reward-card .card").first.click() if pg.locator(".reward-card .card").count() else None
    pg.wait_for_timeout(300)
    pg.click("#btnLeaveReward"); pg.wait_for_timeout(700)
    ok["endless_screen"] = pg.evaluate("document.body.dataset.screen")
    shot(pg,"endless_choice")
    pg.click("#btnEndlessGo"); pg.wait_for_timeout(900)
    ok["endless_battle"] = pg.evaluate("document.body.dataset.screen")
    ok["endless_depth"] = pg.evaluate("window.OGB.run.endless.depth")
    shot(pg,"endless_battle")
    # 심연 클리어 연출 빼고 종료
    pg.evaluate("()=>{const r=window.OGB.run; r.phase='victory'; r.endless.depth=4; window.OGB.go('result');}")
    pg.wait_for_timeout(500); shot(pg,"victory")
    ok["victory_screen"] = pg.evaluate("document.body.dataset.screen")
    print("FLOW:", ok)
    print("errors:", errs[:6])
    b.close()
