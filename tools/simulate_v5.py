#!/usr/bin/env python3
"""v5.0 헤드리스 밸런스 시뮬레이션 — 5×5 던전 · 위협도 · 탈출/보스 · 출격 코스트.

실제 엔진(js/engine.js)과 봇(js/bot.js)을 헤드리스 Chromium에서 그대로 돌린다.
모드
  random  : 무지성 봇 (무작위 이동·카드·선택)
  smart   : 기본 출격 (창고 미사용) 전략 봇
  loadout : 창고에 전리품을 쌓은(farmN판) 뒤 출격 코스트 상한을 가득 채운 풀세팅 전략 봇
사용: python3 tools/simulate_v5.py [n] [out.json] [--farm N] [--zone Z]
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
STANCES = ["blood", "star", "iron"]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    farm = 140
    zone = 1
    for i, a in enumerate(sys.argv):
        if a == "--farm":
            farm = int(sys.argv[i + 1])
        if a == "--zone":
            zone = int(sys.argv[i + 1])
    args = [a for a in args if a not in ("--farm", "--zone", str(farm), str(zone))]
    n = int(args[0]) if len(args) > 0 else 1000
    out_path = args[1] if len(args) > 1 else os.path.join(HERE, "sim_v5.json")
    results = {"n": n, "farm": farm, "zone": zone, "modes": {}}
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://%s/sim.html" % ROOT)
        pg.wait_for_function("typeof window.runBatchV5 === 'function'")

        audit = pg.evaluate("n => window.dungeonAudit(n)", 400)
        results["audit"] = audit
        print("audit 400 seeds:", audit, flush=True)

        for mode in ("random", "smart", "loadout"):
            for st in STANCES:
                cfg = {"stance": st, "n": n, "mode": mode, "zone": zone, "farmN": farm}
                r = pg.evaluate("cfg => window.runBatchV5(cfg)", cfg)
                results["modes"]["%s_%s" % (mode, st)] = r
                extra = ""
                if mode == "loadout":
                    extra = "  loadoutCost=%d/%d" % (r["loadoutCost"], r["cap"])
                print(
                    "%-18s boss=%5.1f%%  extract=%5.1f%%  death=%5.1f%%  threat=%.1f(lv%.1f)  cleared=%.1f%s"
                    % ("%s/%s" % (mode, st), r["bossRate"] * 100, r["extractRate"] * 100, r["deathRate"] * 100,
                       r["avgThreat"], r["avgLv"], r["avgCleared"], extra),
                    flush=True,
                )
        if errs:
            print("CONSOLE ERRORS:", errs[:10])
            results["errors"] = errs[:10]
        b.close()
    results["seconds"] = round(time.time() - t0, 1)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    print("saved ->", out_path, "(%.1fs)" % (time.time() - t0))


if __name__ == "__main__":
    main()
