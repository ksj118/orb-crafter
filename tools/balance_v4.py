#!/usr/bin/env python3
"""v4.0 밸런스 검증 — 3태세 승률·무지성 봇·카드/유물 픽률·1층 첫 전투 공정성.

실제 엔진(js/engine.js)+봇(js/bot.js)을 sim.html에서 그대로 돌린다.
  python3 tools/balance_v4.py [n_per_stance]
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"

N = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
STANCES = ["blood", "star", "iron"]

PROBE = r"""
() => {
  const E = window.Engine, B = window.Bot;
  window.__firstFight = function (seed, stance, mode) {
    const run = E.createRun(seed, stance);
    const row = run.map.rows[0] || [];
    let i = row.findIndex((n) => n.t === 'battle');
    if (i < 0) return null;
    E.chooseNode(run, i);
    if (run.phase !== 'battle') return null;
    const hp0 = run.hp, maxHp = run.maxHp;
    const hand0 = run.hand.map((c) => c.id);
    const blockCards = run.hand.filter((c) => E.buildOps(c).some((o) => o.op === 'blk') && E.playable(run, c)).length;
    const playable = run.hand.filter((c) => E.playable(run, c)).length;
    if (mode === 'smart') B.playTurnSmart(run);
    else if (mode === 'def') {
      // 방어 카드만, 남는 에너지로 공격 카드 1장
      let guard = 0;
      while (guard++ < 12) {
        const idx = run.hand.findIndex((c) => E.playable(run, c) && E.buildOps(c).some((o) => o.op === 'blk'));
        if (idx < 0) break;
        E.playCard(run, idx, 0);
      }
      const a = run.hand.findIndex((c) => E.playable(run, c));
      if (a >= 0) E.playCard(run, a, 0);
    }
    const it = run.combat.enemies.filter((e) => e.hp > 0).map((e) => {
      const x = E.intentOf(e);
      return { name: e.name, total: x.total || 0, pierce: !!(x.atk && x.atk.pierce), hits: (x.atk && x.atk.hits) || 1 };
    });
    const ev = E.endTurn(run).ev;
    let taken = 0, blocked = 0;
    ev.forEach((e) => { if (e.t === 'dmg' && e.side === 'me') { taken += e.real || 0; blocked += e.blocked || 0; } });
    return { hp0, maxHp, taken, blocked, hand: hand0, playable, blockCards,
             intents: it, dead: run.hp <= 0, hp1: run.hp };
  };
}
"""


def main():
    out = {"n": N, "stances": {}}
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://%s/sim.html" % ROOT)
        pg.wait_for_function("typeof window.runBatch === 'function'")

        for st in STANCES:
            smart = pg.evaluate("cfg => window.runBatch(cfg)", {"stance": st, "n": N, "smart": True})
            rand = pg.evaluate("cfg => window.runBatch(cfg)", {"stance": st, "n": max(300, N // 3), "smart": False})
            out["stances"][st] = {
                "smart": {k: smart[k] for k in ("winRate", "avgAct", "avgDeck", "avgTurnCards", "avgRelics", "card", "death")},
                "random": {"winRate": rand["winRate"], "avgAct": rand["avgAct"]},
            }
            print("%-6s smart win=%5.1f%%  avgAct=%.2f  random win=%5.1f%%"
                  % (st, smart["winRate"] * 100, smart["avgAct"], rand["winRate"] * 100), flush=True)

        # 1층 첫 전투 공정성
        pg.evaluate(PROBE)
        first = {}
        for st in STANCES:
            for mode in ("none", "def", "smart"):
                rows = pg.evaluate(
                    """cfg => {
                        const out = [];
                        for (let i = 0; i < cfg.n; i++) {
                          const r = window.__firstFight(cfg.seed0 + i * 31, cfg.st, cfg.mode);
                          if (r) out.push(r);
                        }
                        return out;
                    }""",
                    {"n": 400, "seed0": 770000 + (hash(st) if False else {"blood": 0, "star": 100000, "iron": 200000}[st]),
                     "st": st, "mode": mode},
                )
                takens = sorted(x["taken"] for x in rows)
                half = [x for x in rows if x["taken"] >= x["maxHp"] * 0.5]
                heavy = [x for x in rows if x["taken"] >= x["maxHp"] * 0.4]
                dead = [x for x in rows if x["dead"]]
                n = len(rows)
                first["%s_%s" % (st, mode)] = {
                    "n": n,
                    "avg": round(sum(takens) / max(1, n), 2),
                    "p50": takens[n // 2] if n else 0,
                    "p95": takens[int(n * 0.95)] if n else 0,
                    "max": takens[-1] if n else 0,
                    "halfPct": round(100 * len(half) / max(1, n), 2),
                    "heavyPct": round(100 * len(heavy) / max(1, n), 2),
                    "deadPct": round(100 * len(dead) / max(1, n), 2),
                    "noBlockPct": round(100 * len([x for x in rows if x["blockCards"] == 0]) / max(1, n), 2),
                    "worst": sorted(rows, key=lambda x: -x["taken"])[:3],
                }
                print("  first-fight %-5s %-5s avg=%5.2f p95=%3d max=%3d  반피=%4.1f%% 사망=%4.1f%% 방어카드없음=%4.1f%%"
                      % (st, mode, first["%s_%s" % (st, mode)]["avg"], first["%s_%s" % (st, mode)]["p95"],
                         first["%s_%s" % (st, mode)]["max"], first["%s_%s" % (st, mode)]["halfPct"],
                         first["%s_%s" % (st, mode)]["deadPct"], first["%s_%s" % (st, mode)]["noBlockPct"]), flush=True)
        out["first_fight"] = first

        # 카드·유물 픽률
        card_pool = {}
        for st in STANCES:
            for cid, rec in out["stances"][st]["smart"]["card"].items():
                d = card_pool.setdefault(cid, {"runs": 0, "wins": 0})
                d["runs"] += rec["runs"]
                d["wins"] += rec["wins"]
        total_runs = N * len(STANCES)
        cards = sorted(card_pool.items(), key=lambda kv: kv[1]["runs"], reverse=True)
        out["cards"] = {cid: {"runs": v["runs"], "winRate": round(v["wins"] / max(1, v["runs"]) * 100, 1),
                              "pickPct": round(v["runs"] / total_runs * 100, 1)} for cid, v in cards}
        out["card_dead"] = [cid for cid, v in out["cards"].items() if v["runs"] == 0]
        print("\n  카드 최다: %s" % [(cid, v["runs"], v["winRate"]) for cid, v in list(out["cards"].items())[:6]])
        print("  카드 최소: %s" % [(cid, v["runs"], v["winRate"]) for cid, v in list(out["cards"].items())[-6:]])

        relic_pool = {}
        for st in STANCES:
            for rid, cnt in out["stances"][st]["smart"].get("card", {}).items():
                pass
        # 유물은 runBatch relicCounts(개별 배치에는 없음) → 별도 집계
        relic_counts = pg.evaluate("""cfg => {
            const acc = {};
            for (let i = 0; i < cfg.n; i++) {
              const r = window.Bot.runOne(cfg.seed0 + i * 17, cfg.st, { smart: true });
              (r.relics || []).forEach((id) => { acc[id] = (acc[id] || 0) + 1; });
            }
            return acc;
        }""", {"n": max(200, N // 3), "seed0": 550000, "st": "blood"})
        out["relics"] = relic_counts
        print("  유물 픽업: %s" % sorted(relic_counts.items(), key=lambda kv: -kv[1])[:8])

        if errs:
            print("PAGE ERRORS:", errs[:5])
        b.close()
    out["seconds"] = round(time.time() - t0, 1)
    path = os.path.join(HERE, "balance_v4.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print("saved ->", path, "(%.1fs)" % (time.time() - t0))


if __name__ == "__main__":
    main()
