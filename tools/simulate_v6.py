#!/usr/bin/env python3
"""v6.0 헤드리스 밸런스 시뮬레이션 — 8구역 테마 셔플 · 전술 기믹 · 오브 각성 · 대장간.

실제 엔진(js/engine.js)과 봇(js/bot.js)을 헤드리스 Chromium에서 그대로 돌린다.
  random  : 무지성 봇 (무작위 이동·카드·선택)
  smart   : 기본 출격 (창고 미사용) 전략 봇
  loadout : 창고를 farmN판 쌓은 뒤 출격 코스트 상한을 채운 풀세팅 봇
사용:
  python3 tools/simulate_v6.py [n] [out.json] [--farm N] [--zones 1,2,8] [--ladder]
"""
import json, os, sys, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
STANCES = ["blood", "star", "iron"]

def main():
    argv = sys.argv[1:]
    n = 400
    out_path = os.path.join(HERE, "sim_v6.json")
    farm = 140
    zones = [1]
    ladder = "--ladder" in argv
    rest = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--farm": farm = int(argv[i+1]); i += 2; continue
        if a == "--zones": zones = [int(z) for z in argv[i+1].split(",")]; i += 2; continue
        if a == "--ladder": i += 1; continue
        rest.append(a); i += 1
    if rest: n = int(rest[0])
    if len(rest) > 1: out_path = rest[1]
    results = {"n": n, "farm": farm, "zones": zones, "modes": {}}
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://%s/sim.html" % ROOT)
        pg.wait_for_function("typeof window.runBatchV6 === 'function'")
        audit = pg.evaluate("n => window.dungeonAudit(n)", 300)
        results["audit"] = audit
        print("audit 300:", audit, flush=True)

        for zone in zones:
            for mode in ("random", "smart", "loadout"):
                for st in STANCES:
                    cfg = {"stance": st, "n": n, "mode": mode, "zone": zone, "farmN": farm}
                    r = pg.evaluate("cfg => window.runBatchV6(cfg)", cfg)
                    key = "z%d_%s_%s" % (zone, mode, st)
                    results["modes"][key] = r
                    extra = ""
                    if mode == "loadout": extra = "  loadout=%d/%d" % (r["loadoutCost"], r["cap"])
                    print("z%-2d %-8s %-6s boss=%5.1f%% ext=%5.1f%% dead=%5.1f%% cleared=%.1f turns=%.0f qte=%.0f%% awake=%.1f%s" % (
                        zone, mode, st, r["bossRate"]*100, r["extractRate"]*100, r["deathRate"]*100,
                        r["avgCleared"], r["avgTurns"], r["qteRate"]*100, r["avgAwake"], extra), flush=True)
        # 무지성 봇 종합 (전 구역)
        if ladder:
            lad = {"smart": [], "loadout": []}
            for z in range(1, 9):
                for mode in ("smart", "loadout"):
                    cfg = {"stance": "blood", "n": max(30, n // 4), "mode": mode, "zone": z, "farmN": farm}
                    r = pg.evaluate("cfg => window.runBatchV6(cfg)", cfg)
                    lad[mode].append({"zone": z, "boss": r["bossRate"], "extract": r["extractRate"], "dead": r["deathRate"], "cleared": r["avgCleared"]})
            results["ladder"] = lad
            print("\n계단 사다리 (혈검)")
            for mode in ("smart", "loadout"):
                print(" %-8s" % mode, " ".join("z%d:%4.1f%%" % (x["zone"], x["boss"]*100) for x in lad[mode]), flush=True)
        results["errors"] = errs[:20]
        results["seconds"] = round(time.time() - t0, 1)
        b.close()
    json.dump(results, open(out_path, "w"), ensure_ascii=False, indent=1)
    print("saved", out_path, "errors", len(errs))

if __name__ == "__main__":
    main()
