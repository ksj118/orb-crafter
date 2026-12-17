#!/usr/bin/env python3
"""v6.1 라이브 배포 검증 — https://ksj118.github.io/orb-crafter/
  · HTTP 200: index · js · css · 신규 아레나 6장
  · 라이브 페이지를 실제로 열어 v6 기능(테마 순서·환경 룰·QTE·대장간)이 동작하는지 확인
  · 콘솔/페이지 에러 0
사용: python3 tools/live_check_v6.py [--wait 180]
"""
import json, os, sys, time, urllib.request

os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://ksj118.github.io/orb-crafter/"
REPORT = os.path.join(ROOT, "tools", "live_check_v6.json")
ASSETS = [
    "index.html", "css/v6.css", "js/data.js", "js/engine.js", "js/ui.js", "js/bot.js", "js/audio.js", "js/glossary.js",
    "assets/art/arena_wall.webp", "assets/art/arena_chapel.webp", "assets/art/arena_frost.webp",
    "assets/art/arena_forge.webp", "assets/art/arena_venom.webp", "assets/art/arena_gold.webp",
    "assets/art/arena_abyss.webp", "assets/art/arena_void.webp", "sim.html",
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
    wait_s = 180
    if "--wait" in sys.argv:
        wait_s = int(sys.argv[sys.argv.index("--wait") + 1])
    out = {"base": BASE, "assets": {}, "errors": [], "checks": {}}
    t0 = time.time()
    # 1) index 200 + v6 확인 (배포 반영 대기)
    ok = False
    while time.time() - t0 < wait_s:
        st, body = fetch(BASE + "index.html")
        if st == 200 and b"v6.1" in body:
            ok = True
            break
        print("  … 배포 반영 대기 (%s)" % st, flush=True)
        time.sleep(10)
    out["checks"]["index_200_v6"] = ok
    print(("✅" if ok else "❌") + " index HTTP 200 · v6.1", flush=True)
    # 2) 자산
    for a in ASSETS:
        st, body = fetch(BASE + a)
        out["assets"][a] = st
        good = st == 200 and len(body) > 200
        print(("  ✅ " if good else "  ❌ ") + "%-34s %s  %d bytes" % (a, st, len(body)), flush=True)
        if not good:
            out["errors"].append("asset %s -> %s" % (a, st))
    # 3) 라이브 런타임
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        pg.on("console", lambda m: out["errors"].append("[console] " + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: out["errors"].append("[pageerror] " + str(e)))
        pg.goto(BASE, wait_until="load")
        pg.wait_for_timeout(2500)
        out["checks"]["title"] = pg.evaluate("()=>!!document.querySelector('.logo')")
        out["checks"]["version_v61"] = pg.evaluate("()=>document.querySelector('.ver-line') && document.querySelector('.ver-line').textContent.includes('v6.1')")
        out["checks"]["themes"] = pg.evaluate("()=>typeof DB!=='undefined' && Object.keys(DB.ZONE_THEMES).length")
        out["checks"]["cards"] = pg.evaluate("()=>typeof DB!=='undefined' ? Object.keys(DB.cards).length : 0")
        out["checks"]["order"] = pg.evaluate("()=>DB.themeOrder(777).join(',')")
        # 실제 출격 → 던전 → 전투
        pg.evaluate("()=>{localStorage.clear(); OGB.startRun('blood',{zone:1, zoneOrder:DB.themeOrder(777)});}")
        pg.wait_for_timeout(800)
        out["checks"]["map_screen"] = pg.evaluate("()=>OGB.ui.screen==='map'")
        out["checks"]["zone_env"] = pg.evaluate("()=>!!document.querySelector('.zone-env')")
        pg.evaluate("""()=>{const d=OGB.run.dungeon; const t=d.tiles.find(x=>x.t==='battle');
            const nb=Engine.gridNeighbors(t.i,d.size).filter(j=>d.tiles[j].t!=='wall')[0];
            d.pos={x:d.tiles[nb].x,y:d.tiles[nb].y}; OGB.run.tile=nb; Engine.revealAround(OGB.run); OGB.renderMap(); OGB.pickTile(t.x,t.y);}""")
        pg.wait_for_timeout(1800)
        out["checks"]["battle"] = pg.evaluate("()=>OGB.run.phase==='battle'")
        out["checks"]["arena_theme"] = pg.evaluate("()=>!!document.getElementById('arenaTheme')")
        # QTE 정의 + v6.1 손맛 요소(시작/끝 링 · 별자리 프리셋 · PERFECT 밴드)
        out["checks"]["qte3"] = pg.evaluate("()=>{const r=OGB.run; let n=0; ['slash','rune','aim'].forEach(k=>{OGB.qte.start(k,r.deck[0],()=>{}); if(OGB.qte.state().active) n++; OGB.qte.close();}); return n;}")
        pg.evaluate("()=>{OGB.qte.start('slash', OGB.run.deck[0], ()=>{});}")
        pg.wait_for_timeout(200)
        out["checks"]["qte_slash_rings"] = pg.evaluate("()=>!!document.querySelector('.qs-start .qs-ring') && !!document.querySelector('.qs-goal .qs-ring') && !!document.querySelector('.qs-line')")
        pg.evaluate("()=>OGB.qte.close()")
        pg.evaluate("()=>{OGB.qte.start('rune', OGB.run.deck[0], ()=>{});}")
        pg.wait_for_timeout(200)
        out["checks"]["qte_rune_pattern"] = pg.evaluate("()=>document.querySelectorAll('.qr-dot').length>=3 && !!document.querySelector('#qrBeam') && !!document.querySelector('.qr-clock')")
        pg.evaluate("()=>OGB.qte.close()")
        pg.evaluate("()=>{OGB.qte.start('aim', OGB.run.deck[0], ()=>{});}")
        pg.wait_for_timeout(200)
        out["checks"]["qte_aim_band"] = pg.evaluate("()=>!!document.querySelector('.qa-band') && !!document.querySelector('.qa-ring-target')")
        pg.evaluate("()=>OGB.qte.close()")
        pg.wait_for_timeout(300)
        out["checks"]["forge"] = pg.evaluate("()=>{OGB.openForge(); return !!document.querySelector('.fg-ups');}")
        pg.evaluate("()=>document.getElementById('modalClose').click()")
        pg.wait_for_timeout(300)
        # 콘솔 에러 중 404 등 수집
        pg.wait_for_timeout(800)
        b.close()
    bad = [k for k, v in out["checks"].items() if not v]
    out["ok"] = (not bad) and (not out["errors"]) and out["checks"].get("index_200_v6") and all(v == 200 for v in out["assets"].values())
    json.dump(out, open(REPORT, "w"), ensure_ascii=False, indent=1)
    print("\n결과:", "PASS" if out["ok"] else "FAIL", "| 실패 체크:", bad, "| 에러:", out["errors"][:5])
    sys.exit(0 if out["ok"] else 1)


if __name__ == "__main__":
    main()
