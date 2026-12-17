#!/usr/bin/env python3
"""〈오브 크래프터〉 v6.1 E2E — 손맛 QTE 3종(시작→끝 판정·별자리·PERFECT 밴드) · 8구역 테마 · 대장간 · 진엔딩 검수.

PC 1280×800
  타이틀 → 태세 → 출격 편성(구역 테마 루트·환경 룰·코스트) → 대장간 탭(분해·강화)
  → 출격 → 5×5 던전(테마 헤더·환경 배너) → 전투(테마 아레나·자원 칩) → 카드 사용
  → QTE 3종(스와이프·별자리·조준) 판정 → 오브 2회 각성 → 보상 → 제단 → 탈출 → 결과
  → 8구역 최종 보스 → 진엔딩·명예의 전당 → 대장간 분해 → 설정/저장
모바일 390×844 (노트10 세로)
  편성 모달 적합성 → 던전 → 전투 → QTE 3종 터치 판정·스테이지 크기 → 성능 모드

검증: 콘솔 에러 0 · 페이지 에러 0 · 깨진 이미지 0 · 주요 화면 스크린샷 v6_*.png
"""
import json, math, os, sys
from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screenshots")
REPORT = os.path.join(ROOT, "tools", "e2e_v6_report.json")
os.makedirs(SHOTS, exist_ok=True)

errors, broken, checks = [], [], []


def attach(pg, tag):
    pg.on("console", lambda m: errors.append("[%s console] %s" % (tag, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("[%s pageerror] %s" % (tag, str(e))))
    pg.on("dialog", lambda d: d.accept())


def shot(pg, name):
    p = os.path.join(SHOTS, "v6_%s.png" % name)
    pg.screenshot(path=p)
    print("  📸", os.path.basename(p), flush=True)
    return p


def check(name, cond, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})
    print(("  ✅ " if cond else "  ❌ ") + name + (" — " + str(detail) if detail != "" else ""), flush=True)
    return bool(cond)


def check_images(pg, tag):
    pg.evaluate("()=>document.querySelectorAll('img').forEach(i=>{i.loading='eager';})")
    pg.wait_for_timeout(450)
    data = pg.evaluate("""()=>Array.from(document.images).map(i=>({src:(i.currentSrc||i.src).split('/').pop(), w:i.naturalWidth, done:i.complete}))""")
    bad = [d for d in data if not d["done"] or d["w"] <= 0]
    for b in bad:
        broken.append((tag, b["src"]))
    return len(data), len(bad)


SEED_JS = """()=>{
  localStorage.clear();
  localStorage.setItem('orbcrafter.meta.v1', JSON.stringify({
    runs: 4, clears: 2, bestClear: false, bestEndless: 0, ach: {}, titles: [], corruptLog: [], bestCards: [],
    runsByStance: {}, clearsByStance: {}, history: [], hall: [], shards: 180,
    forge: { gold: 1, cap: 1, hp: 1, orb: 0, qte: 1 },
    warehouse: { unlocked: 8, relics: ['regenIdol', 'forgeTongs'], cards: [
      { uid: 'w1', id: 'crimsonEdge', m: { d: 3, b: 0, cost: 0, ex: ['draw1'], aff: null, cor: [], used: ['evolution','amplify'], mods: 2, awake: 1, qteBonus: 0.1 } },
      { uid: 'w2', id: 'heavy',   m: { d: 6, b: 0, cost: -1, ex: [], aff: null, cor: [], used: ['evolution'], mods: 1 } },
      { uid: 'w3', id: 'flurry',  m: { d: 0, b: 0, cost: 0, ex: [], aff: 'pierce', cor: ['double'], used: ['corrupt'], mods: 1 } },
      { uid: 'w4', id: 'preciseShot', m: { d: 0, b: 0, cost: 0, ex: [], aff: null, cor: [], used: ['awaken','refine'], mods: 2, awake: 1, qteBonus: 0.2 } },
      { uid: 'sal1', id: 'bulwark', m: { d: 3, b: 0, cost: 0, ex: [], aff: null, cor: [], used: ['evolution'], mods: 1 } }
    ] }
  }));
}"""


def teleport_next_to(pg, ttype):
    return pg.evaluate("""(t)=>{
      const r=OGB.run, d=r.dungeon; const tile=d.tiles.find(x=>x.t===t && x.i!==d.pos.y*d.size+d.pos.x);
      const nbs=Engine.gridNeighbors(tile.i,d.size).filter(j=>d.tiles[j].t!=='wall');
      const n=nbs[0]; d.pos={x:d.tiles[n].x,y:d.tiles[n].y}; r.tile=n;
      d.tiles[n].visited=true; d.tiles[n].cleared=true; Engine.revealAround(r); OGB.renderMap(); return tile.i;
    }""", ttype)


def tap_card(pg, idx=0):
    """손패에서 실제로 발동되는 카드 하나를 찾아 쓴다(타겟팅 카드면 적까지 눌러준다)"""
    played0 = pg.evaluate("()=>OGB.run.stats.cardsPlayed")
    els = pg.query_selector_all("#hand .card")
    for i in range(idx, len(els)):
        bb = els[i].bounding_box()
        if not bb:
            continue
        pg.mouse.click(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] * 0.55)
        pg.wait_for_timeout(450)
        if pg.evaluate("()=>OGB.ui.targeting !== null"):
            e = pg.query_selector("#enemyRow .enemy")
            if e:
                eb = e.bounding_box()
                pg.mouse.click(eb["x"] + eb["width"] / 2, eb["y"] + eb["height"] * 0.6)
                pg.wait_for_timeout(700)
        if pg.evaluate("()=>OGB.run.stats.cardsPlayed") > played0:
            pg.wait_for_timeout(500)
            return True
    pg.wait_for_timeout(300)
    return False


def _line_geom(pg):
    """현재 검격 궤적의 (각도, 길이, 스테이지 중심) — 화면 좌표"""
    return pg.evaluate("""()=>{const l=document.querySelector('.qs-line'), st=document.querySelector('#qsStage');
      if(!l||!st) return null; const m=/rotate\\(([-\\d.]+)deg\\)/.exec(l.style.transform);
      const r=st.getBoundingClientRect();
      return {ang:m?parseFloat(m[1]):0, len:parseFloat(l.style.width), cx:r.x+r.width/2, cy:r.y+r.height/2};}""")


def _slash_gesture(pg, geom, frac_from=-0.96, frac_to=1.12, shot_mid=None, shot_at=0.15):
    rad = math.radians(geom["ang"])
    half = geom["len"] / 2
    cx, cy = geom["cx"], geom["cy"]
    sx, sy = cx + math.cos(rad) * half * frac_from, cy + math.sin(rad) * half * frac_from
    ex, ey = cx + math.cos(rad) * half * frac_to, cy + math.sin(rad) * half * frac_to
    pg.mouse.move(sx, sy); pg.mouse.down()
    pg.mouse.move(cx + math.cos(rad) * half * shot_at, cy + math.sin(rad) * half * shot_at, steps=4)
    if shot_mid:
        pg.wait_for_timeout(150)
        shot(pg, shot_mid)
    pg.mouse.move(ex, ey, steps=4)
    pg.mouse.up()


def qte_slash(pg):
    """혈검: 시작 링 → 끝 링을 따라 그어 전 타 통과하면 perfect"""
    pg.evaluate("""()=>{const r=OGB.run; const c=r.deck.find(x=>DB.cards[x.id].rarity==='rare')||r.deck[0];
      window.__q=[]; OGB.qte.start('slash', c, (x)=>{window.__q=window.__q||[]; window.__q.push(x);});}""")
    pg.wait_for_timeout(180)
    total = pg.evaluate("()=>document.querySelectorAll('.qs-pips i').length")
    missed = 0
    for step in range(total):
        geom = _line_geom(pg)
        if not geom:
            break
        _slash_gesture(pg, geom)
        pg.wait_for_timeout(300)
    pg.wait_for_timeout(520)
    res = pg.evaluate("()=>(window.__q||[]).slice(-1)[0]")
    pg.evaluate("()=>{OGB.qte.close(); window.__q=[];}")
    return total, res


def qte_slash_whiff(pg):
    """궤적과 수직으로 동떨어진 헛스와이프 → '빗나감' 피드백 + 기회 유지(즉시 실패 아님)"""
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('slash', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(240)
    geom = _line_geom(pg)
    rad = math.radians((geom["ang"] if geom else 0) + 90)   # 궤적에 정확히 수직인 헛스와이프
    cx, cy = geom["cx"], geom["cy"]
    pg.mouse.move(cx - math.cos(rad) * 110, cy - math.sin(rad) * 110); pg.mouse.down()
    txt, st = "", {}
    for i in range(6):
        px, py = cx - math.cos(rad) * 110 + math.cos(rad) * 44 * (i + 1), cy - math.sin(rad) * 110 + math.sin(rad) * 44 * (i + 1)
        pg.mouse.move(px, py)
        pg.wait_for_timeout(25)
        txt, st = pg.evaluate("()=>{const c=document.querySelector('.qs-callout'); return [c?c.textContent:'', OGB.qte.state()];}")
        if "빗나감" in txt:
            break
    pg.mouse.up()
    pg.evaluate("()=>OGB.qte.close()")
    pg.wait_for_timeout(420)
    kept = bool(st.get("active")) and st.get("done") is False
    return txt, kept, st


def qte_slash_shot(pg, name="pc_07_qte_slash"):
    pg.evaluate("""()=>{const r=OGB.run; const c=r.deck.find(x=>DB.cards[x.id].rarity==='rare')||r.deck[0];
      OGB.qte.start('slash', c, ()=>{});}""")
    pg.wait_for_timeout(360)
    geom = _line_geom(pg)
    if geom:
        _slash_gesture(pg, geom, frac_from=-0.92, frac_to=0.52, shot_mid=name, shot_at=0.62)
    pg.mouse.up()
    pg.wait_for_timeout(200)
    pg.evaluate("()=>OGB.qte.close()")
    pg.wait_for_timeout(400)


def qte_rune(pg):
    pg.evaluate("""()=>{const r=OGB.run; window.__q2=null; OGB.qte.start('rune', r.deck[0], (x)=>{window.__q2=x;});}""")
    pg.wait_for_timeout(300)
    n = pg.evaluate("()=>document.querySelectorAll('.qr-dot').length")
    first = pg.query_selector('.qr-dot[data-n="1"]')
    if first:
        bb = first.bounding_box()
        pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down()
    for i in range(2, n + 1):
        el = pg.query_selector('.qr-dot[data-n="%d"]' % i)
        if not el:
            continue
        bb = el.bounding_box()
        pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2, steps=5)
        pg.wait_for_timeout(60)
    pg.mouse.up()
    pg.wait_for_timeout(1250)
    res = pg.evaluate("()=>window.__q2")
    pg.evaluate("()=>{OGB.qte.close(); window.__q2=null;}")
    return n, res


def qte_rune_order(pg):
    """순서 건너뛰기 버그 회귀 검사 — 1번 전에 마지막 별을 눌러도 진행되지 않아야 한다"""
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('rune', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(320)
    n = pg.evaluate("()=>document.querySelectorAll('.qr-dot').length")
    el = pg.query_selector('.qr-dot[data-n="%d"]' % n)
    bb = el.bounding_box()
    pg.mouse.click(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
    pg.wait_for_timeout(160)
    lit = pg.evaluate("()=>document.querySelectorAll('.qr-dot.lit').length")
    lines = pg.evaluate("()=>document.querySelectorAll('.qr-line').length")
    callout = pg.evaluate("()=>{const c=document.querySelector('.qr-callout'); return c?c.textContent:'';}")
    pg.evaluate("()=>OGB.qte.close()")
    pg.wait_for_timeout(420)
    return n, lit, lines, callout


def qte_rune_shot(pg, name="pc_08_qte_rune"):
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('rune', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(320)
    n = pg.evaluate("()=>document.querySelectorAll('.qr-dot').length")
    pts = pg.evaluate("""()=>[...document.querySelectorAll('.qr-dot')].map(d=>{const r=d.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2};})""")
    pg.mouse.move(pts[0]["x"], pts[0]["y"]); pg.mouse.down()
    pg.wait_for_timeout(120)
    if n > 1:
        pg.mouse.move(pts[1]["x"], pts[1]["y"], steps=6); pg.wait_for_timeout(140)
    if n > 2:
        pg.mouse.move((pts[1]["x"] + pts[2]["x"]) / 2, (pts[1]["y"] + pts[2]["y"]) / 2 - 44, steps=6)
    pg.wait_for_timeout(60)
    shot(pg, name)
    pg.mouse.up()
    pg.wait_for_timeout(120)
    pg.evaluate("()=>OGB.qte.close()")
    pg.wait_for_timeout(400)


def qte_aim(pg):
    pg.evaluate("""()=>{const r=OGB.run; window.__q3=null; OGB.qte.start('aim', r.deck[0], (x)=>{window.__q3=x;});}""")
    pg.wait_for_timeout(140)
    n = pg.evaluate("()=>document.querySelectorAll('.qa-pips i').length")
    bb = pg.evaluate("()=>{const e=document.querySelector('.q-aim2'); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};}")
    hits = 0
    for h in range(n):
        for _ in range(90):
            d = pg.evaluate("""()=>{const r=document.getElementById('qaRing'); if(!r) return 999; return parseFloat(r.style.width)/2;}""")
            if abs(d - 30) <= 8:
                pg.mouse.click(bb["x"], bb["y"])
                hits += 1
                break
            pg.wait_for_timeout(10)
        pg.wait_for_timeout(140)
    pg.wait_for_timeout(560)
    res = pg.evaluate("()=>window.__q3")
    pg.evaluate("()=>{OGB.qte.close(); window.__q3=null;}")
    return n, hits, res


def qte_aim_shot(pg, name="pc_09_qte_aim"):
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('aim', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(120)
    for _ in range(90):
        d = pg.evaluate("""()=>{const r=document.getElementById('qaRing'); if(!r) return 999; return parseFloat(r.style.width)/2;}""")
        if abs(d - 30) <= 10:
            shot(pg, name)
            break
        pg.wait_for_timeout(8)
    pg.evaluate("()=>OGB.qte.close()")
    pg.wait_for_timeout(400)


def pc_suite(p):
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    attach(pg, "pc")
    pg.goto("file://%s/index.html" % ROOT)
    pg.wait_for_timeout(800)
    pg.evaluate(SEED_JS)
    pg.reload(); pg.wait_for_timeout(800)

    print("\n[PC] 타이틀")
    check("타이틀 렌더", pg.evaluate("()=>!!document.querySelector('.logo')"), "")
    check("버전 v6.2 표기", pg.evaluate("()=>document.querySelector('.ver-line').textContent.includes('v6.2')"))
    shot(pg, "pc_01_title")

    print("[PC] 태세 → 출격 편성")
    pg.click("#btnNew"); pg.wait_for_timeout(400)
    shot(pg, "pc_02_stance")
    pg.click(".stance-card[data-stance='blood']"); pg.wait_for_timeout(500)
    zones = pg.evaluate("()=>[...document.querySelectorAll('.lo-zone')].map(b=>({z:b.dataset.z,zone:b.dataset.zone,name:b.querySelector('.lz-name').textContent,dis:b.disabled}))")
    check("구역 루트 8칸 + 테마명", len(zones) == 8 and all(z["name"] for z in zones), [z["name"] for z in zones])
    check("1~7 테마 서로 다름", len(set(z["zone"] for z in zones[:7])) == 7)
    check("8구역 고정 void", zones[7]["zone"] == "void")
    check("환경 룰 패널", pg.evaluate("()=>!!document.querySelector('.lo-env .le-rule')"))
    shot(pg, "pc_03_loadout")
    # 카드 선택
    pg.click(".lo-card"); pg.wait_for_timeout(300)
    used = pg.evaluate("()=>document.querySelector('.lo-cap b').textContent")
    check("카드 선택 시 코스트 증가", int(used) > 0, used)
    # 대장간 탭
    pg.query_selector_all(".lo-tab")[1].click(); pg.wait_for_timeout(350)
    check("대장간 탭 — 강화 목록", pg.evaluate("()=>document.querySelectorAll('.fg-up').length>=5"))
    check("대장간 탭 — 분해 목록", pg.evaluate("()=>document.querySelectorAll('[data-sal-card],[data-sal-relic]').length>0"))
    shot(pg, "pc_04_forge_tab")
    pg.query_selector_all(".lo-tab")[0].click(); pg.wait_for_timeout(250)
    # 출격
    pg.evaluate("""()=>{const btns=[...document.querySelectorAll('#modalFoot .btn')]; btns[btns.length-1].click();}""")
    pg.wait_for_timeout(900)
    check("출격 → 던전", pg.evaluate("()=>OGB.ui.screen==='map'"))
    check("지도에 환경 배너", pg.evaluate("()=>!!document.querySelector('.zone-env')"))
    env = pg.evaluate("()=>{const e=document.querySelector('.zone-env'); return e?e.textContent:'';}")
    check("환경 룰 문구 표시", len(env) > 10, env[:60])
    fit = pg.evaluate("""()=>{const b=document.querySelector('#mapBody'), g=document.querySelector('.d5-grid'), f=document.querySelector('#mapFoot');
      const fr=f.getBoundingClientRect(), gr=g.getBoundingClientRect();
      return {vh:innerHeight, scroll:b.scrollHeight, client:b.clientHeight, gridW:Math.round(gr.width),
              gridBottom:Math.round(gr.bottom), footBottom:Math.round(fr.bottom), footText:f.textContent.trim().slice(0,14)};}""")
    check("지도 상태바가 잘리지 않음", fit["scroll"] <= fit["client"] + 1 and fit["footBottom"] <= fit["vh"] - 4, fit)
    check("5×5 그리드가 지도 안에 다 들어옴", fit["gridBottom"] <= fit["footBottom"], fit)
    shot(pg, "pc_05_map")

    print("[PC] 전투")
    teleport_next_to(pg, "battle")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='battle'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1500)
    check("전투 진입", pg.evaluate("()=>OGB.run.phase==='battle'"))
    check("테마 아레나 레이어", pg.evaluate("()=>!!document.getElementById('arenaTheme')"))
    check("구역 테마 dataset", pg.evaluate("()=>document.body.dataset.zone && document.body.dataset.zone!=='undefined'"), pg.evaluate("()=>document.body.dataset.zone"))
    shot(pg, "pc_06_battle")
    pg.evaluate("()=>{OGB.settings().qte=false;}")  # QTE 없이 순수 카드 발동만 검증
    before = pg.evaluate("()=>{const r=OGB.run; return {e:(r.combat.enemies[0]||{}).hp, hp:r.hp, en:r.energy, hand:r.hand.length, played:r.stats.cardsPlayed};}")
    tapped = tap_card(pg, 0)
    after = pg.evaluate("()=>{const r=OGB.run; return {e:(r.combat.enemies[0]||{}).hp, hp:r.hp, en:r.energy, hand:r.hand.length, played:r.stats.cardsPlayed};}")
    check("카드 클릭으로 발동", after["played"] > before["played"], {"before": before, "after": after, "tapped": tapped})
    check("카드 애니메이션 후 전투 유지", pg.evaluate("()=>!!OGB.run.combat && !OGB.run.combat.over"))
    # 자원 칩 — 혈기를 넣고 렌더하면 히어로 칩에 나타난다
    pg.evaluate("()=>{OGB.run.blood=4; OGB.run.block=5; OGB.renderBattle();}")
    pg.wait_for_timeout(300)
    chips = pg.evaluate("()=>[...document.querySelectorAll('#hero .chip')].map(c=>c.textContent)")
    check("태세 자원 칩 표시", len(chips) >= 1 and any("혈기" in c for c in chips), chips)
    pg.evaluate("()=>{OGB.run.blood=0; OGB.run.block=0; OGB.renderBattle();}")
    pg.evaluate("()=>{OGB.settings().qte=true;}")

    print("[PC] QTE 3종 — 판정")
    total, res = qte_slash(pg)
    check("QTE 혈검 시작→끝 판정", total >= 1 and res == "perfect", {"slashes": total, "result": res})
    whiff_txt, still_active, whiff_state = qte_slash_whiff(pg)
    check("QTE 혈검 헛스와이프 → 빗나감 피드백", "빗나감" in whiff_txt and still_active, {"callout": whiff_txt, "기회유지": still_active, "state": whiff_state})
    n, res2 = qte_rune(pg)
    check("QTE 별자리 잇기(순서 고정)", n >= 3 and res2 == "perfect", {"dots": n, "result": res2})
    rn, rlit, rlines, rcall = qte_rune_order(pg)
    check("QTE 별자리 순서 건너뛰기 차단", rlit == 0 and rlines == 0 and ("번" in rcall), {"dots": rn, "lit": rlit, "lines": rlines, "callout": rcall})
    n, hits, res3 = qte_aim(pg)
    check("QTE 조준 탭(PERFECT 밴드)", n >= 1 and hits == n and res3 == "perfect", {"rings": n, "hits": hits, "result": res3})
    print("[PC] QTE 3종 — 스크린샷")
    qte_slash_shot(pg)
    qte_rune_shot(pg)
    qte_aim_shot(pg)

    print("[PC] 오브 각성")
    craft = pg.evaluate("""()=>{
      const r=OGB.run;
      r.orbs.push({type:'evolution',uid:'oa'},{type:'amplify',uid:'ob'});
      const card=r.deck.find(c=>DB.cards[c.id].rarity!=='curse' && !c.m.awake);
      const a=Engine.craft(r, r.orbs.length-2, card.uid, 'dmg');
      const b=Engine.craft(r, r.orbs.length-1, card.uid);
      r.hand[0]=card; r.energy=9; OGB.renderBattle();   /* 배지 확인용으로 손패에 올린다 */
      return {a:a.ok,b:b.ok,awake:!!card.m.awake,mods:card.m.mods,tier:Engine.qteTier(card),bonus:Engine.qteBonusOf(r,card),newAwaken:a.newAwaken||b.newAwaken};
    }""")
    check("개조 2회 → 자동 QTE 각성", craft["awake"] and craft["mods"] >= 2, craft)
    check("각성 카드 등급 상승", craft["tier"] >= 2, craft)
    check("새 각성 알림", bool(craft["newAwaken"]), craft.get("newAwaken"))
    pg.evaluate("()=>OGB.renderBattle()")
    badge = pg.evaluate("()=>document.querySelectorAll('#hand .awake-mark, #hand .qte-mark').length")
    check("카드에 QTE/각성 배지", badge > 0, badge)
    shot(pg, "pc_10_awakened_card")

    print("[PC] 보상 → 제단 → 탈출")
    # 보상
    pg.evaluate("""()=>{const r=OGB.run; r.combat.enemies.forEach(e=>{e.hp=0}); r.combat.over=true; r.combat.result='win'; Engine.finishCombat(r); OGB.go('reward');}""")
    pg.wait_for_timeout(600)
    check("보상 화면", pg.evaluate("()=>OGB.ui.screen==='reward'"))
    shot(pg, "pc_11_reward")
    pg.evaluate("()=>{Engine.skipReward(OGB.run); Engine.closeReward(OGB.run); OGB.go('map');}"); pg.wait_for_timeout(400)
    teleport_next_to(pg, "altar")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='altar'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(500)
    if not pg.evaluate("()=>OGB.ui.screen==='altar'"):
        # 이미 정리된 제단 칸이면 엔진에서 직접 제단을 연다 (테스트 단축)
        pg.evaluate("()=>{Engine.startAltar(OGB.run); OGB.go('altar');}"); pg.wait_for_timeout(300)
    check("제단 화면", pg.evaluate("()=>OGB.ui.screen==='altar'"))
    pg.evaluate("()=>{Engine.altarTake(OGB.run,0); OGB.render(); OGB.saveWarehouse && 0;}")
    pg.wait_for_timeout(300)
    pg.evaluate("()=>{Engine.leaveRoom(OGB.run); OGB.go('map');}"); pg.wait_for_timeout(300)
    teleport_next_to(pg, "exit")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='exit'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(500)
    check("탈출구 화면", pg.evaluate("()=>OGB.ui.screen==='exit'"))
    shot(pg, "pc_12_exit")
    wh_before = pg.evaluate("()=>OGB.warehouse().cards.length")
    pg.click("#btnExitGo"); pg.wait_for_timeout(1200)
    check("결과 화면(탈출)", pg.evaluate("()=>OGB.ui.screen==='result'"))
    wh_after = pg.evaluate("()=>OGB.warehouse().cards.length")
    check("창고 회수", wh_after >= wh_before, {"before": wh_before, "after": wh_after})
    shot(pg, "pc_13_result")

    print("[PC] 8구역 최종 보스 → 진엔딩")
    pg.evaluate("""()=>{OGB.startRun('star',{zone:8, zoneOrder:DB.themeOrder(9), forge:{gold:1,cap:1,hp:1,orb:0,qte:1}});}""")
    pg.wait_for_timeout(600)
    teleport_next_to(pg, "boss")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='boss'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(2400)
    check("최종 보스 등장", pg.evaluate("()=>{const r=OGB.run; return r.combat && r.combat.enemies[0] && r.combat.enemies[0].key==='voidHeart';}"))
    shot(pg, "pc_14_final_boss")
    pg.evaluate("""()=>{const r=OGB.run; r.combat.enemies.forEach(e=>{e.hp=0}); r.combat.over=true; r.combat.result='win'; Engine.finishCombat(r); OGB.concludeSortie(r.phase==='victory'?'ending':(r.extract&&r.extract.reason==='boss'?'boss':'exit'));}""")
    pg.wait_for_timeout(1600)
    check("진엔딩 화면", pg.evaluate("()=>OGB.ui.screen==='ending'"))
    check("명예의 전당 기록", pg.evaluate("()=>document.querySelectorAll('#hall .hall-row').length>=1"))
    check("무한 심연 해금 버튼", pg.evaluate("()=>!!document.getElementById('btnEndlessUnlock')"))
    shot(pg, "pc_15_ending")
    pg.click("#btnEndlessUnlock"); pg.wait_for_timeout(1400)
    check("무한 심연 진입", pg.evaluate("()=>OGB.run.zone>8 && OGB.ui.screen==='battle'"), pg.evaluate("()=>OGB.run.zone"))
    pg.evaluate("()=>{Engine.markDeath(OGB.run); OGB.concludeSortie('dead');}") if False else None
    pg.evaluate("()=>{OGB.go('title');}"); pg.wait_for_timeout(500)

    print("[PC] 대장간 · 설정")
    # v6.2 — 진엔딩에서 창고·파편·강화가 초기화되므로, 대장간 검수용 창고를 다시 심는다
    pg.evaluate("""()=>{const m=OGB.meta(); m.shards=180; m.forge={gold:1,cap:1,hp:1,orb:0,qte:1};
      m.warehouse.cards=[{uid:'sal1',id:'bulwark',m:{d:3,b:0,cost:0,ex:[],aff:null,cor:[],used:['evolution'],mods:1}}];
      m.warehouse.relics=['forgeTongs']; m.warehouse.unlocked=8; OGB.saveWarehouse();}""")
    pg.evaluate("()=>OGB.openForge()"); pg.wait_for_timeout(500)
    shards0 = pg.evaluate("()=>OGB.meta().shards")
    cards0 = pg.evaluate("()=>OGB.warehouse().cards.length")
    pg.click("[data-sal-card='sal1']"); pg.wait_for_timeout(500)
    shards1 = pg.evaluate("()=>OGB.meta().shards")
    cards1 = pg.evaluate("()=>OGB.warehouse().cards.length")
    check("대장간 분해 → 파편", shards1 > shards0 and cards1 < cards0, {"shards": [shards0, shards1], "cards": [cards0, cards1]})
    buy = pg.query_selector(".fu-buy:not([disabled])")
    if buy:
        buy.click(); pg.wait_for_timeout(400)
    check("대장간 강화 구매", pg.evaluate("()=>Object.values(OGB.meta().forge).reduce((a,b)=>a+b,0)>0"), pg.evaluate("()=>OGB.meta().forge"))
    shot(pg, "pc_16_forge")
    pg.evaluate("()=>document.getElementById('modalClose').click()"); pg.wait_for_timeout(250)
    pg.evaluate("()=>OGB.openMenu ? OGB.openMenu() : document.getElementById('btnMenu').click()") if False else None
    pg.evaluate("()=>document.getElementById('btnMenu').click()"); pg.wait_for_timeout(400)
    check("설정 모달", pg.evaluate("()=>!!document.querySelector('.menu-panel')"))
    pg.evaluate("""()=>{const b=[...document.querySelectorAll('#segPerf button')].find(x=>x.dataset.v==='low'); if(b) b.click();}""")
    pg.wait_for_timeout(350)
    check("저사양 모드 적용", pg.evaluate("()=>document.body.classList.contains('perf-low')"))
    shot(pg, "pc_17_settings_low")
    pg.evaluate("""()=>{const b=[...document.querySelectorAll('#segPerf button')].find(x=>x.dataset.v==='normal'); if(b) b.click();}""")
    pg.wait_for_timeout(250)
    pg.evaluate("()=>document.getElementById('modalClose').click()")
    print("[PC] v6.1 — 엔딩·결과 화면 툴팁 잔상")
    pg.evaluate("()=>{OGB.startRun('blood',{zone:1, zoneOrder:DB.themeOrder(777)});}")
    pg.wait_for_timeout(500)
    teleport_next_to(pg, "battle")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='battle'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1500)
    card = pg.query_selector("#hand .card")
    if card:
        card.hover()
        pg.wait_for_timeout(300)
    kv = pg.evaluate("()=>{const b=document.getElementById('kwtips'); return {hidden:b.classList.contains('hidden'), n:b.children.length};}")
    pg.evaluate("()=>OGB.go('ending')")
    pg.wait_for_timeout(250)
    ka = pg.evaluate("()=>{const b=document.getElementById('kwtips'); return {hidden:b.classList.contains('hidden'), n:b.children.length};}")
    check("카드 호버 시 키워드 패널 표시", kv["n"] > 0 and not kv["hidden"], kv)
    check("화면 전환 시 키워드 패널 즉시 제거", ka["hidden"] and ka["n"] == 0, ka)
    pg.evaluate("()=>OGB.go('title')")
    pg.wait_for_timeout(200)
    n_img, n_bad = check_images(pg, "pc")
    check("이미지 로드", n_bad == 0, {"images": n_img, "broken": n_bad})
    b.close()


def mobile_suite(p):
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    attach(pg, "mo")
    pg.goto("file://%s/index.html" % ROOT); pg.wait_for_timeout(700)
    pg.evaluate(SEED_JS); pg.reload(); pg.wait_for_timeout(700)
    print("\n[모바일] 편성")
    pg.tap("#btnNew"); pg.wait_for_timeout(400)
    shot(pg, "mo_01_stance")
    pg.tap(".stance-card[data-stance='star']"); pg.wait_for_timeout(500)
    box = pg.evaluate("()=>{const r=document.getElementById('modal').getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),vw:innerWidth,vh:innerHeight};}")
    check("편성 모달 화면 안", box["w"] <= box["vw"] and box["h"] <= box["vh"], box)
    shot(pg, "mo_02_loadout")
    pg.evaluate("()=>document.querySelector('#modalClose').click()"); pg.wait_for_timeout(250)
    print("[모바일] 전투")
    pg.evaluate("()=>OGB.startRun('star',{zone:3, zoneOrder:DB.themeOrder(5), forge:{gold:1,cap:1,hp:1,orb:0,qte:1}})")
    pg.wait_for_timeout(500)
    shot(pg, "mo_03_map")
    teleport_next_to(pg, "battle")
    pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='battle'); OGB.pickTile(t.x,t.y);}""")
    pg.wait_for_timeout(1600)
    lay = pg.evaluate("""()=>{const g=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),bottom:Math.round(r.bottom)};};
      return {vw:innerWidth,vh:innerHeight,hand:g('.hand-wrap'),card:g('.hand .card'),hero:g('.hero .sprite'),endTurn:g('#btnEndTurn')};}""")
    check("손패가 화면 안", lay["hand"]["bottom"] <= lay["vh"] + 1, lay["hand"])
    check("카드 터치 크기", lay["card"]["w"] >= 70, lay["card"])
    check("영웅 크기 적정", lay["hero"]["h"] <= 220, lay["hero"])
    shot(pg, "mo_04_battle")
    # 터치로 카드 사용
    els = pg.query_selector_all("#hand .card")
    if els:
        bb = els[0].bounding_box()
        pg.touchscreen.tap(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
        pg.wait_for_timeout(1200)
    print("[모바일] QTE")
    n, res = qte_slash(pg)
    check("모바일 혈검 QTE", res == "perfect", {"slashes": n, "result": res})
    qte_slash_shot(pg, "mo_05_qte_slash")
    n2, res2 = qte_rune(pg)
    check("모바일 별자리 QTE", res2 == "perfect", {"dots": n2, "result": res2})
    qte_rune_shot(pg, "mo_06_qte_rune")
    n3, hits, res3 = qte_aim(pg)
    check("모바일 조준 QTE", res3 == "perfect", {"rings": n3, "result": res3})
    qte_aim_shot(pg, "mo_07_qte_aim")
    sizes = pg.evaluate("()=>{const g=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top),bottom:Math.round(r.bottom)};}; return {slash:null};}")
    pg.evaluate("""()=>{const r=OGB.run; OGB.qte.start('rune', r.deck[0], ()=>{});}""")
    pg.wait_for_timeout(300)
    rune = pg.evaluate("()=>{const r=document.querySelector('.q-rune2').getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top),bottom:Math.round(r.bottom),vh:innerHeight};}")
    check("별자리 스테이지 화면 안", rune["top"] > 60 and rune["bottom"] < rune["vh"] - 60, rune)
    pg.evaluate("()=>OGB.qte.close()")
    n_img, n_bad = check_images(pg, "mo")
    check("모바일 이미지 로드", n_bad == 0, {"images": n_img, "broken": n_bad})
    b.close()


def main():
    with sync_playwright() as p:
        pc_suite(p)
        mobile_suite(p)
    okN = sum(1 for c in checks if c["ok"])
    report = {
        "checks": checks, "pass": okN, "total": len(checks),
        "errors": errors, "broken": broken, "ok": okN == len(checks) and not errors and not broken,
    }
    json.dump(report, open(REPORT, "w"), ensure_ascii=False, indent=1)
    print("\n결과: %d/%d 통과 · 콘솔/페이지 에러 %d · 깨진 이미지 %d" % (okN, len(checks), len(errors), len(broken)))
    if errors:
        print("에러:", errors[:10])
    if broken:
        print("깨진 이미지:", broken[:10])
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
