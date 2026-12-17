#!/usr/bin/env python3
"""v6.2 라이브 배포 검증 — https://ksj118.github.io/orb-crafter/
  · HTTP 200: index·js·css·아레나 (v6.2 반영 대기)
  · 라이브 런타임: 3직업·성좌 QTE 카드·기갑 QTE(타이머/빗나감)·소요 시간·진엔딩 초기화·일괄 분해·2줄 요약
  · 콘솔/페이지 에러 0
사용: python3 tools/live_check_v62.py [--wait 240]
"""
import json, os, sys, time, urllib.request

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://ksj118.github.io/orb-crafter/"
REPORT = os.path.join(ROOT, "tools", "live_check_v62.json")
ASSETS = [
    "index.html", "css/v6.css", "js/data.js", "js/engine.js", "js/ui.js", "js/bot.js", "js/audio.js", "js/glossary.js",
    "assets/art/arena_wall.webp", "assets/art/arena_void.webp", "sim.html",
]


def fetch(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url + ("?cb=%d" % time.time() if i else ""), headers={"Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, r.read()
        except Exception as e:
            last = e
            time.sleep(2)
    return None, str(last).encode()


def main():
    wait_s = 240
    if "--wait" in sys.argv:
        wait_s = int(sys.argv[sys.argv.index("--wait") + 1])
    out = {"base": BASE, "assets": {}, "errors": [], "checks": {}}
    t0 = time.time()
    ok = False
    while time.time() - t0 < wait_s:
        st, body = fetch(BASE + "index.html")
        if st == 200 and "v6.2".encode() in body:
            ok = True
            break
        print("  … 배포 반영 대기 (%s)" % st, flush=True)
        time.sleep(10)
    out["checks"]["index_200_v62"] = ok
    print(("✅" if ok else "❌") + " index HTTP 200 · v6.2", flush=True)
    for a in ASSETS:
        st, body = fetch(BASE + a)
        out["assets"][a] = st
        good = st == 200 and len(body) > 200
        print(("  ✅ " if good else "  ❌ ") + "%-30s %s  %d bytes" % (a, st, len(body)), flush=True)
        if not good:
            out["errors"].append("asset %s -> %s" % (a, st))

    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("console", lambda m: out["errors"].append("[console] " + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: out["errors"].append("[pageerror] " + str(e)))
        pg.goto(BASE, wait_until="load")
        pg.wait_for_timeout(2500)
        checks = out["checks"]
        checks["title"] = pg.evaluate("() => !!document.querySelector('.logo')")
        checks["version_v62"] = pg.evaluate("() => (document.querySelector('.ver-line') || {}).textContent.includes('v6.2')")
        checks["free_note"] = pg.evaluate("() => ((document.querySelector('#titleNote') || {}).innerText || '').includes('무료')")
        checks["no_prize_event"] = pg.evaluate("() => !document.querySelector('#eventRibbon') && !document.querySelector('#endingEvent')")
        checks["cards_91"] = pg.evaluate("() => Object.keys(DB.cards).length") == 91
        checks["forge_cap_40"] = pg.evaluate("() => Engine.forgeCost('cap', 0)") == 40
        checks["consolation"] = pg.evaluate("() => [1, 3, 8].map((z) => Engine.consolationShards(z, 6))")
        checks["consolation_ok"] = all(5 <= v <= 15 for v in (checks["consolation"] or []))
        checks["fmt"] = pg.evaluate("() => OGB.fmtDuration(754000)") == "12분 34초"
        # 3직업 출격
        checks["stances"] = pg.evaluate("""() => { const out = [];
            ['blood','star','iron'].forEach((s) => { OGB.startRun(s, {zone: 1});
              out.push({ s: s, deck: OGB.run.deck.length, qte: OGB.run.deck.filter((c) => Engine.isQteCard(OGB.run, c)).length }); });
            return out; }""")
        checks["all_stances_qte"] = all(x["qte"] >= 1 for x in (checks["stances"] or []))
        # 성좌 QTE 발동 (라이브)
        pg.evaluate("() => OGB.startRun('star', {zone: 1})")
        pg.wait_for_timeout(400)
        pg.evaluate("""() => { const r = OGB.run, d = r.dungeon; const t = d.tiles.find((x) => x.t === 'battle');
            const nb = Engine.gridNeighbors(t.i, d.size).filter((j) => d.tiles[j].t !== 'wall')[0];
            d.pos = { x: d.tiles[nb].x, y: d.tiles[nb].y }; r.tile = nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x, t.y); }""")
        pg.wait_for_timeout(1500)
        checks["star_qte_kind"] = pg.evaluate("""() => { const r = OGB.run; const c = r.deck.find((x) => x.id === 'starStrike');
            if (!c) return null; OGB.qte.start('rune', c, () => {}); const k = OGB.qte.state().kind; OGB.qte.close(); return k; }""")
        checks["star_qte_ok"] = checks["star_qte_kind"] == "rune"
        # 기갑 조준 — 타이머 시작 보정 + 빗나감 패널티
        # A) 등장 애니메이션 후 타이머 시작 (탭 없이 측정)
        aim_t = pg.evaluate("""async () => {
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const ringR = () => { const e = document.getElementById('qaRing'); const w = e ? parseFloat(e.style.width) : NaN; return isFinite(w) ? w / 2 : NaN; };
            const t0 = performance.now();
            OGB.qte.start('aim', Engine.makeCard('snipe'), () => {});
            let bandAt = null;
            while (performance.now() - t0 < 3000) {
                if (Math.abs(ringR() - 30) <= 18) { bandAt = Math.round(performance.now() - t0); break; }
                await sleep(4);
            }
            OGB.qte.close();
            return { bandAt: bandAt };
        }""")
        # B) 밴드 밖 탭 = 시간 패널티 (즉시 FAIL 아님)
        aim = pg.evaluate("""async () => {
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const ringR = () => { const e = document.getElementById('qaRing'); const w = e ? parseFloat(e.style.width) : NaN; return isFinite(w) ? w / 2 : NaN; };
            window.__r = null;
            OGB.qte.start('aim', Engine.makeCard('snipe'), (r) => { window.__r = r; });
            while (!(ringR() > 0)) await sleep(2);
            while (!(ringR() <= 95)) await sleep(2);
            document.getElementById('qte').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            await sleep(80);
            const miss = { done: OGB.qte.state().done, mark: (document.querySelector('#qaMark') || {}).textContent };
            OGB.qte.close();
            return { miss: miss, bandAtRing: Math.round(ringR()) };
        }""")
        checks["aim"] = {"timing": aim_t, "miss": aim}
        checks["aim_timer_ok"] = (aim_t.get("bandAt") or 0) >= 650
        checks["aim_miss_ok"] = aim["miss"]["done"] is False and "빗나감" in (aim["miss"]["mark"] or "")
        # 결과·진엔딩 화면 요소
        checks["duration_ui"] = pg.evaluate("""() => { OGB.run.playMs = 60000; OGB.concludeSortie('dead');
            return ((document.querySelector('#resultTime') || {}).innerText || '').includes('1분 00초'); }""")
        pg.wait_for_timeout(300)
        end = pg.evaluate("""() => { const m = OGB.meta();
            m.warehouse.cards = [{ uid: 'x1', id: 'heavy', m: {} }]; m.warehouse.relics = ['bloodChalice'];
            m.warehouse.unlocked = 4; m.shards = 90; m.forge = { gold: 1, cap: 1, hp: 0, orb: 0, qte: 0 };
            OGB.saveWarehouse(); OGB.startRun('iron', {zone: 8}); OGB.run.playMs = 300000;
            OGB.concludeSortie('ending'); const n = OGB.meta();
            return { screen: document.body.dataset.screen, cards: n.warehouse.cards.length, relics: n.warehouse.relics.length,
                     shards: n.shards, unlocked: n.warehouse.unlocked, forge: n.forge,
                     time: (document.querySelector('#endingTime') || {}).innerText || '' }; }""")
        checks["ending"] = end
        checks["ending_ok"] = (end["screen"] == "ending" and end["cards"] == 0 and end["relics"] == 0 and end["shards"] == 0
                               and end["unlocked"] == 1 and all(v == 0 for v in end["forge"].values()) and "5분 00초" in end["time"])
        # 대장간 일괄 분해 · 모바일 2줄 요약
        checks["bulk_ui"] = pg.evaluate("() => { OGB.openForge(); return document.querySelectorAll('[data-bulk]').length; }") == 2
        pg.evaluate("() => document.getElementById('modalClose').click()")
        mob = b.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mob.on("pageerror", lambda e: out["errors"].append("[mob pageerror] " + str(e)))
        mob.goto(BASE, wait_until="load")
        mob.wait_for_timeout(1800)
        mob.evaluate("() => OGB.startRun('blood', {zone: 1})")
        mob.wait_for_timeout(400)
        mob.evaluate("""() => { const r = OGB.run, d = r.dungeon; const t = d.tiles.find((x) => x.t === 'battle');
            const nb = Engine.gridNeighbors(t.i, d.size).filter((j) => d.tiles[j].t !== 'wall')[0];
            d.pos = { x: d.tiles[nb].x, y: d.tiles[nb].y }; r.tile = nb; Engine.revealAround(r); OGB.renderMap(); OGB.pickTile(t.x, t.y); }""")
        mob.wait_for_timeout(1500)
        mobres = mob.evaluate("""() => { const cs = Array.from(document.querySelectorAll('#hand .card'));
            const over = cs.filter((el) => { const d = el.querySelector('.desc'); return d && d.scrollHeight > d.clientHeight; }).length;
            return { cards: cs.length, over: over }; }""")
        checks["mobile_cards"] = mobres
        checks["mobile_ok"] = mobres["cards"] >= 3 and mobres["over"] == 0
        b.close()

    bad = [k for k, v in out["checks"].items() if v is False or v is None]
    out["ok"] = (not bad) and (not out["errors"]) and out["checks"].get("index_200_v62") and all(v == 200 for v in out["assets"].values())
    json.dump(out, open(REPORT, "w"), ensure_ascii=False, indent=1)
    print("\n결과:", "PASS" if out["ok"] else "FAIL", "| 실패:", bad, "| 에러:", out["errors"][:4])
    sys.exit(0 if out["ok"] else 1)


if __name__ == "__main__":
    main()
