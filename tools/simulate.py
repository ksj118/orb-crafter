#!/usr/bin/env python3
"""헤드리스 밸런스 시뮬레이션 러너 — 실제 게임 엔진(js/engine.js)을 그대로 돌린다."""
import json
import os
import sys
import time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LIB = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
os.environ["LD_LIBRARY_PATH"] = LIB + ":" + os.environ.get("LD_LIBRARY_PATH", "")

STANCES = ["blood", "star", "iron"]


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    out_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "sim_results.json")
    results = {}
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://%s/sim.html" % ROOT)
        pg.wait_for_function("typeof window.runBatch === 'function'")
        for smart in (False, True):
            for st in STANCES:
                r = pg.evaluate(
                    "cfg => window.runBatch(cfg)",
                    {"stance": st, "n": n, "smart": smart},
                )
                results["%s_%s" % (st, "smart" if smart else "random")] = r
                print(
                    "%-16s win=%5.1f%%  avgAct=%.2f  avgDeck=%.1f  avgRelics=%.1f  corrupt=%d jackpot=%d"
                    % (
                        "%s/%s" % (st, "smart" if smart else "random"),
                        r["winRate"] * 100,
                        r["avgAct"],
                        r["avgDeck"],
                        r.get("avgRelics", 0),
                        r["corrupts"],
                        r["jackpots"],
                    ),
                    flush=True,
                )
        # 무한 심연 측정
        for st in STANCES:
            r = pg.evaluate(
                "cfg => window.runBatch(cfg)",
                {"stance": st, "n": max(300, n // 2), "smart": True, "endless": True},
            )
            results["%s_endless" % st] = r
            print(
                "%-16s endless avgDepth=%.2f max=%d"
                % ("%s/endless" % st, r["avgDepth"], r["depthMax"]),
                flush=True,
            )
        if errs:
            print("CONSOLE ERRORS:", errs[:10])
        b.close()
    results["_meta"] = {"n": n, "seconds": round(time.time() - t0, 1)}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    print("saved ->", out_path, "(%.1fs)" % (time.time() - t0))


if __name__ == "__main__":
    main()
