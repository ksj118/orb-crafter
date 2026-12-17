import os
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SHOTS=os.path.join(ROOT,"screenshots")
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":800})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(600)
    pg.evaluate("()=>{OGB.startRun('blood',{zone:2, zoneOrder:DB.themeOrder(31)});}")
    pg.wait_for_timeout(400)
    # 개조 모달 (오브 여러 종)
    pg.evaluate("""()=>{const r=OGB.run; ['evolution','amplify','corrupt','awaken','refine'].forEach((t,i)=>r.orbs.push({type:t,uid:'o'+i}));
      const card=r.deck.find(c=>DB.cards[c.id].rarity!=='curse');
      OGB.openCraft(card.uid);}""")
    pg.wait_for_timeout(500); pg.screenshot(path=SHOTS+"/v6_craft_modal.png")
    pg.evaluate("()=>document.querySelector('#modalClose').click()")
    # 카드 상세
    pg.evaluate("()=>{const r=OGB.run; const c=r.deck[3]; OGB.openCardDetail(c,{craft:true});}")
    pg.wait_for_timeout(400); pg.screenshot(path=SHOTS+"/v6_card_detail.png")
    pg.evaluate("()=>document.querySelector('#modalClose').click()")
    # 상점
    pg.evaluate("()=>{const r=OGB.run; Engine.startShop(r); OGB.go('shop');}")
    pg.wait_for_timeout(400); pg.screenshot(path=SHOTS+"/v6_shop.png")
    # 이벤트
    pg.evaluate("()=>{const r=OGB.run; Engine.startEvent(r); OGB.go('event');}")
    pg.wait_for_timeout(300); pg.screenshot(path=SHOTS+"/v6_event.png")
    # 보상
    pg.evaluate("()=>{const r=OGB.run; r.phase='map'; Engine.startReward(r,'elite'); OGB.go('reward');}")
    pg.wait_for_timeout(400); pg.screenshot(path=SHOTS+"/v6_reward.png")
    print("errors:", errs[:6])
    b.close()
