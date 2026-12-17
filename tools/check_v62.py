#!/usr/bin/env python3
"""v6.2 빠른 점검 — 콘솔 에러 · 모바일 손패 카드 잘림 · 2페이즈 배너 위치 · 타이틀 이벤트 리본"""
import os, json, sys
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "file://%s/index.html" % ROOT
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    for label, vp, mob in [("pc", {"width": 1280, "height": 800}, False), ("mobile", {"width": 390, "height": 844}, True)]:
        pg = b.new_page(viewport=vp, is_mobile=mob, has_touch=mob)
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL, wait_until="load"); pg.wait_for_timeout(600)
        res = {"errors": errs[:8]}
        res["ribbon"] = pg.evaluate("() => { const e=document.querySelector('#eventRibbon'); return e ? e.innerText.replace(/\\n/g,' | ') : null; }")
        pg.evaluate("() => OGB.startRun('blood', {zone:1})"); pg.wait_for_timeout(400)
        # 전투 타일로 이동
        pg.evaluate("""() => { const r=OGB.run, d=r.dungeon; const t=d.tiles.find(x=>x.t==='battle');
            const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
            d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; r.tile=nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x,t.y); }""")
        pg.wait_for_timeout(1400)
        res["screen"] = pg.evaluate("() => document.body.dataset.screen")
        pg.screenshot(path=os.path.join(ROOT, "screenshots", "v62_%s_battle.png" % label))
        res["cards"] = pg.evaluate("""() => Array.from(document.querySelectorAll('#hand .card')).map(el => {
            const d = el.querySelector('.desc'); const r = el.getBoundingClientRect();
            return { name: (el.querySelector('.name')||{}).textContent, cw: Math.round(r.width), ch: Math.round(r.height),
                     dh: d ? d.clientHeight : -1, sh: d ? d.scrollHeight : -1, text: d ? d.textContent : '' }; })""")
        res["descOver"] = [c for c in res["cards"] if c["sh"] > c["dh"] + 0]
        res["errors"] = errs[:8]
        out[label] = res
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
