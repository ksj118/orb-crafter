#!/usr/bin/env python3
"""v5.0 밸런스 튜닝 러너 — DB.D5 노브를 런타임에 바꿔가며 여러 세트를 빠르게 비교한다.

사용: python3 tools/tune_v5.py <sets.json> [n] [farm]
sets.json: [{"label": "...", "d5": {...}, "bot": {...}}, ...]  (d5는 DB.D5에 깊은 병합)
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

JS_APPLY = """(patch) => {
  if (!window.__D5BASE) window.__D5BASE = JSON.parse(JSON.stringify(DB.D5));
  const base = JSON.parse(JSON.stringify(window.__D5BASE));
  const merge = (dst, src) => { for (const k in src) { if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k])) { dst[k] = dst[k] || {}; merge(dst[k], src[k]); } else dst[k] = src[k]; } };
  for (const k in DB.D5) delete DB.D5[k];
  merge(DB.D5, base); merge(DB.D5, patch);
  return JSON.parse(JSON.stringify(DB.D5));
}"""


def main():
    sets_path = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 300
    farm = int(sys.argv[3]) if len(sys.argv) > 3 else 80
    sets = json.load(open(sets_path, encoding="utf-8"))
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://%s/sim.html" % ROOT)
        pg.wait_for_function("typeof window.runBatchV5 === 'function'")
        for s in sets:
            pg.evaluate(JS_APPLY, s.get("d5", {}))
            t0 = time.time()
            row = {"random": [], "smart": [], "loadout": []}
            for mode in ("smart", "loadout", "random"):
                for st in STANCES:
                    cfg = {"stance": st, "n": n if mode != "random" else max(150, n // 2), "mode": mode,
                           "zone": 1, "farmN": farm}
                    r = pg.evaluate("cfg => window.runBatchV5(cfg)", cfg)
                    row[mode].append((r["bossRate"] * 100, r["extractRate"] * 100, r["deathRate"] * 100,
                                      r["avgThreat"], r["avgCleared"]))
            def avg(mode, i):
                xs = row[mode]
                return sum(x[i] for x in xs) / len(xs)
            print("%-26s smart boss=%5.1f%% exit=%5.1f%% death=%4.1f%% | loadout boss=%5.1f%% (ex %5.1f%%) | random boss=%4.2f%%  [%.0fs]"
                  % (s.get("label", "?"), avg("smart", 0), avg("smart", 1), avg("smart", 2),
                     avg("loadout", 0), avg("loadout", 1), avg("random", 0), time.time() - t0), flush=True)
            print("    per-stance smart:", ["%.1f" % x[0] for x in row["smart"]], " loadout:", ["%.1f" % x[0] for x in row["loadout"]],
                  " random:", ["%.2f" % x[0] for x in row["random"]], flush=True)
        if errs:
            print("ERRORS", errs[:5])
        b.close()


if __name__ == "__main__":
    main()
