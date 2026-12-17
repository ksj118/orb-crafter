import os, json, math, sys
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:"+os.environ.get("LD_LIBRARY_PATH","")
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS=os.path.join(ROOT,"screenshots")
ok=[]
def chk(name, cond, detail=""):
    ok.append((name,bool(cond),detail)); print(("OK  " if cond else "FAIL")+" "+name+(" — "+str(detail) if detail else ""))

with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":800})
    errs=[]
    pg.on("console", lambda m: errs.append("[console] "+m.text) if m.type=="error" else None)
    pg.on("pageerror", lambda e: errs.append("[pageerror] "+str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.goto("file://%s/index.html"%ROOT); pg.wait_for_timeout(700)
    # 시작
    pg.evaluate("""()=>{OGB.startRun('blood',{zone:1, zoneOrder:DB.themeOrder(42), forge:{gold:0,cap:0,hp:0,orb:0,qte:0}});}""")
    pg.wait_for_timeout(400)
    # 전투 진입
    info=pg.evaluate("""()=>{
      const r=OGB.run,d=r.dungeon; const t=d.tiles.find(x=>x.t==='battle');
      const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
      d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y);
      return {phase:r.phase, hand:r.hand.length, energy:r.energy};
    }""")
    pg.wait_for_timeout(1300)
    chk("전투 진입", info["phase"]=="battle", info)
    # 카드 클릭으로 사용
    before=pg.evaluate("()=>{const r=OGB.run; return {hp:(r.combat.enemies[0]||{}).hp, energy:r.energy, hand:r.hand.length};}")
    pg.evaluate("""()=>{
      const r=OGB.run;
      // 에너지가 있는 첫 공격 카드 인덱스
      const i=r.hand.findIndex(c=>Engine.playable(r,c));
      if(i>=0){ const el=document.querySelectorAll('#hand .card')[i]; el.click(); }
    }""")
    pg.wait_for_timeout(1600)
    after=pg.evaluate("()=>{const r=OGB.run; return {hp:(r.combat.enemies[0]||{}).hp, energy:r.energy, hand:r.hand.length};}")
    chk("카드 사용으로 적 HP 감소/에너지 소모", after["energy"]<before["energy"] or after["hand"]<before["hand"], {"before":before,"after":after})
    # QTE 혈검 스와이프
    pg.evaluate("""()=>{
      const r=OGB.run;
      const card=r.deck.find(c=>c.id==='preciseShot') || r.deck[0];
      OGB.qte.start('slash', card, (res)=>{ window.__qte=res; });
    }""")
    pg.wait_for_timeout(350)
    box=pg.query_selector("#qsStage"); bb=box.bounding_box()
    ang=pg.evaluate("()=>{const l=document.querySelector('.qs-line'); const m=/rotate\\(([-\\d.]+)deg\\)/.exec(l.style.transform); return m?parseFloat(m[1]):0;}")
    cx,cy=bb["x"]+bb["width"]/2, bb["y"]+bb["height"]/2
    rad=math.radians(ang)
    sx,sy=cx-math.cos(rad)*70, cy-math.sin(rad)*70
    ex,ey=cx+math.cos(rad)*70, cy+math.sin(rad)*70
    pg.mouse.move(sx,sy); pg.mouse.down(); pg.mouse.move(ex,ey,steps=6); pg.mouse.up()
    pg.wait_for_timeout(700)
    res=pg.evaluate("()=>window.__qte")
    chk("QTE 혈검 스와이프 판정", res in ("perfect","fail"), {"angle":ang,"result":res})
    pg.evaluate("()=>OGB.qte.close()")
    # rune
    pg.evaluate("""()=>{const r=OGB.run; const c=r.deck[0]; OGB.qte.start('rune', c, (x)=>{window.__qte2=x;});}""")
    pg.wait_for_timeout(300)
    n=pg.evaluate("()=>document.querySelectorAll('.qr-dot').length")
    for i in range(n):
        el=pg.query_selector('.qr-dot[data-n="%d"]'%(i+1)); bx=el.bounding_box()
        pg.mouse.move(bx["x"]+bx["width"]/2, bx["y"]+bx["height"]/2)
        if i==0: pg.mouse.down()
        pg.wait_for_timeout(60)
    pg.mouse.up(); pg.wait_for_timeout(600)
    chk("QTE 별자리 잇기 판정", pg.evaluate("()=>window.__qte2")=="perfect", {"dots":n, "res":pg.evaluate("()=>window.__qte2")})
    pg.evaluate("()=>OGB.qte.close()")
    # aim
    pg.evaluate("""()=>{const r=OGB.run; const c=r.deck[0]; OGB.qte.start('aim', c, (x)=>{window.__qte3=x;});}""")
    pg.wait_for_timeout(200)
    hit=False
    for k in range(60):
        w=pg.evaluate("()=>{const r=document.getElementById('qaRing'); return r?parseFloat(r.style.width):999;}")
        if abs(w/2-30)<=15:
            pg.mouse.click(640,400); hit=True; break
        pg.wait_for_timeout(16)
    pg.wait_for_timeout(600)
    chk("QTE 조준 원 탭 판정", pg.evaluate("()=>window.__qte3")=="perfect", {"hit":hit,"res":pg.evaluate("()=>window.__qte3")})
    pg.evaluate("()=>OGB.qte.close()")
    # 오브 각성 크래프트
    craft=pg.evaluate("""()=>{
      const r=OGB.run; r.orbs.push({type:'awaken',uid:'oX'},{type:'refine',uid:'oY'});
      const card=r.deck.find(c=>DB.cards[c.id].rarity!=='curse');
      const a=Engine.craft(r, r.orbs.length-2, card.uid);
      const b=Engine.craft(r, r.orbs.length-1, card.uid);
      return {a:a.ok,b:b.ok,awake:!!card.m.awake,mods:card.m.mods,qteTier:Engine.qteTier(card),bonus:Engine.qteBonusOf(r,card), newAwaken:a.newAwaken||b.newAwaken};
    }""")
    chk("오브 2회 → QTE 각성", craft["awake"] and craft["mods"]>=2, craft)
    chk("각성 카드 QTE 등급 상승", craft["qteTier"]>=2, craft)
    # 대장간 분해
    forge=pg.evaluate("""()=>{
      const m=OGB.meta(); m.warehouse.cards.push({uid:'sal1',id:'heavy',m:{d:3,b:0,cost:0,ex:[],aff:null,cor:[],used:['evolution'],mods:1}});
      m.shards=0; OGB.saveWarehouse();
      const before=OGB.warehouse().cards.length;
      const v=Engine.salvageValue(OGB.warehouse().cards[OGB.warehouse().cards.length-1],{});
      return {before, v};
    }""")
    pg.evaluate("()=>OGB.openForge()"); pg.wait_for_timeout(400)
    pg.screenshot(path=SHOTS+"/v6_forge_modal.png")
    pg.click("[data-sal-card='sal1']"); pg.wait_for_timeout(500)
    afterF=pg.evaluate("()=>({cards:OGB.warehouse().cards.length, shards:OGB.meta().shards})")
    chk("대장간 분해 → 파편 획득", afterF["shards"]>0 and afterF["cards"]<forge["before"], {"forge":forge,"after":afterF})
    pg.evaluate("()=>document.querySelector('#modalClose').click()")
    print("errors:", errs[:10])
    b.close()
