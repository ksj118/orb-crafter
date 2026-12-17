#!/usr/bin/env python3
"""오브 크래프터 v6.2 최종 출시판 — E2E 검수 (PC 1280×800 / 모바일 390×844)

검수 항목
 1) 부팅 · 콘솔 에러 0 · 깨진 이미지 0 · 타이틀 무료 공개 안내
 2) 카드 수치 표기 (공명 1당 +N · 체인/혈기/소멸 곱셈 표기 잔존 0)
 3) 성좌 기본 덱 QTE 카드 · 1구역 전투에서 별자리 QTE 실제 발동/완성
 4) 기갑 조준 QTE — 등장 애니메이션 후 타이머 시작 · 밴드 밖 탭 = 시간 패널티(즉시 FAIL 아님) · 재도전 성공
 5) 보스 2페이즈 배너 — 턴 배너와 비겹침 (PC/모바일)
 6) 390px 손패 카드 설명 잘림 0
 7) 사망 결과 — 소요 시간 MM분 SS초 + 위로 파편 지급
 8) 진엔딩 — 소요 시간 표기 · 창고/유물/파편/대장간/해금 완전 초기화 · 명예의 전당 기록
 9) 대장간 일괄 분해 · 출격 코스트 강화 40
"""
import os, json, sys, time
os.environ["LD_LIBRARY_PATH"] = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screenshots")
URL = "file://%s/index.html" % ROOT
REPORT = {"checks": [], "errors": [], "shots": []}


def ck(name, ok, detail=None):
    REPORT["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(("  OK  " if ok else " FAIL ") + name + ("" if detail is None else "  " + str(detail)[:400]), flush=True)


def shot(pg, name):
    p = os.path.join(SHOTS, "v62_%s.png" % name)
    try:
        pg.screenshot(path=p)
        REPORT["shots"].append(p)
    except Exception as e:
        print("  shot fail", name, str(e)[:80], flush=True)
    return p


def battle(pg, stance="blood", zone=1):
    """출격 → 전투 타일 진입"""
    pg.evaluate("s => OGB.startRun(s, {zone: %d})" % zone, stance)
    pg.wait_for_timeout(350)
    pg.evaluate("""() => { const r = OGB.run, d = r.dungeon; const t = d.tiles.find((x) => x.t === 'battle');
        const nb = Engine.gridNeighbors(t.i, d.size).filter((j) => d.tiles[j].t !== 'wall')[0];
        d.pos = { x: d.tiles[nb].x, y: d.tiles[nb].y }; r.tile = nb; Engine.revealAround(r);
        OGB.renderMap(); OGB.pickTile(t.x, t.y); }""")
    pg.wait_for_timeout(1300)


def tap_card(pg, uid):
    """손패 카드를 눌러 사용 — 적이 2명 이상이면 카드 선택 후 적 지정 2단계"""
    pg.click('.card[data-uid="%s"]' % uid, timeout=4000)
    pg.wait_for_timeout(420)
    if not pg.evaluate("() => OGB.qte.state().active"):
        try:
            pg.click('#enemyRow .enemy >> nth=0', timeout=2500)
        except Exception:
            pass
        pg.wait_for_timeout(420)
    return pg.evaluate("() => OGB.qte.state()")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
        # ══════════════ 1. 부팅 (PC / 모바일) ══════════════
        pages = {}
        for label, vp, mob in [("pc", {"width": 1280, "height": 800}, False), ("mobile", {"width": 390, "height": 844}, True)]:
            pg = b.new_page(viewport=vp, is_mobile=mob, has_touch=mob)
            errs = []
            pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(URL, wait_until="load")
            pg.wait_for_timeout(700)
            imgs = pg.evaluate("() => { const a = Array.from(document.images); return { total: a.length, broken: a.filter((i) => i.complete && i.naturalWidth === 0).length }; }")
            note = pg.evaluate("() => { const e = document.querySelector('#titleNote'); return e ? e.innerText.replace(/\\n/g, ' | ') : null; }")
            ck("[%s] 부팅 콘솔 에러 0" % label, len(errs) == 0, errs[:4])
            ck("[%s] 깨진 이미지 0" % label, imgs["broken"] == 0, imgs)
            ck("[%s] 타이틀 무료 공개 안내" % label, bool(note) and "무료" in (note or ""), note)
            shot(pg, "%s_title" % label)
            pages[label] = (pg, errs)
        pg, errs = pages["pc"]

        # ══════════════ 2. 카드 수치 표기 ══════════════
        bad = pg.evaluate("""() => { const out = []; Object.keys(DB.cards).forEach((id) => {
            const t = DB.describe(Engine.makeCard(id)).join(' · ');
            if (/공명×|체인×|혈기×|소멸×/.test(t)) out.push([id, t]); }); return out; }""")
        ck("곱셈 표기(공명×N) 잔존 0", len(bad) == 0, bad[:3])
        z = pg.evaluate("() => DB.describe(Engine.makeCard('zenith')).join(' · ')")
        ck("천정 — '공명 1당 +9' 표기", "공명 1당 +9" in z, z)
        ch = pg.evaluate("() => DB.describe(Engine.makeCard('chainNova')).join(' · ')")
        ck("연쇄 신성 — '공명 체인 1당 +7'", "공명 체인 1당 +7" in ch, ch)
        ck("소요 시간 포맷 12분 34초", pg.evaluate("() => OGB.fmtDuration(754000)") == "12분 34초", pg.evaluate("() => OGB.fmtDuration(754000)"))

        # ══════════════ 3. 성좌 기본 덱 + 별자리 QTE 실제 발동 ══════════════
        star = pg.evaluate("""() => { OGB.startRun('star', {zone: 1}); const r = OGB.run;
            return { deck: r.deck.map((c) => c.id), qte: r.deck.filter((c) => Engine.isQteCard(r, c)).map((c) => c.id) }; }""")
        ck("성좌 기본 덱에 QTE 카드 1장", len(star["qte"]) >= 1, star)
        pg.wait_for_timeout(300)
        battle(pg, "star")
        pg.evaluate("""() => { const r = OGB.run, c = r.deck.find((x) => x.id === 'starStrike');
            if (c && r.hand.indexOf(c) < 0) { r.hand = r.hand.filter((x) => x.uid !== c.uid); r.hand.unshift(c); }
            OGB.renderBattle(); }""")
        pg.wait_for_timeout(250)
        uid = pg.evaluate("() => { const r = OGB.run; const c = r.hand.find((x) => x.id === 'starStrike'); return c ? c.uid : null; }")
        st = tap_card(pg, uid)
        ck("성좌 1구역 — 별자리 QTE 발동", st.get("active") and st.get("kind") == "rune", st)
        shot(pg, "star_rune_qte")
        dots = pg.evaluate("""() => { const w = document.getElementById('qrWrap'); if (!w) return [];
            const r = w.getBoundingClientRect();
            return Array.from(document.querySelectorAll('.qr-dot')).map((d) => ({ n: +d.dataset.n,
                x: r.left + parseFloat(d.style.left), y: r.top + parseFloat(d.style.top) })); }""")
        for d in sorted(dots, key=lambda x: x["n"]):
            pg.mouse.click(d["x"], d["y"])
            pg.wait_for_timeout(110)
        pg.wait_for_timeout(1100)
        ck("성좌 QTE 완성 (PERFECT)", pg.evaluate("() => OGB.qte.state().result") == "perfect",
           pg.evaluate("() => OGB.qte.state()"))
        ck("QTE 판정이 전투 통계에 반영", pg.evaluate("() => OGB.run.stats.qte") >= 1, pg.evaluate("() => OGB.run.stats.qte"))

        # ══════════════ 4. 기갑 조준 QTE — 타이머 시작 보정 · 빗나감 완화 ══════════════
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(600)
        battle(pg, "iron")
        # A) 등장 애니메이션 후 타이머 시작 — 탭 없이 첫 밴드 도달 시각만 측정
        timing = pg.evaluate("""async () => {
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const ringR = () => { const e = document.getElementById('qaRing'); const w = e ? parseFloat(e.style.width) : NaN; return isFinite(w) ? w / 2 : NaN; };
            const t0 = performance.now();
            OGB.qte.start('aim', Engine.makeCard('snipe'), () => {});
            let bandAt = null, firstTick = null;
            while (performance.now() - t0 < 3000) {
                const r = ringR();
                if (firstTick === null && r < 200) firstTick = Math.round(performance.now() - t0);
                if (Math.abs(r - 30) <= 18) { bandAt = Math.round(performance.now() - t0); break; }
                await sleep(4);
            }
            OGB.qte.close();
            return { bandAt: bandAt, firstTick: firstTick };
        }""")
        ck("기갑 — 등장 애니메이션 후 타이머 시작(첫 밴드 ≥ 650ms)", (timing["bandAt"] or 0) >= 650, timing)

        # B) 밴드 밖 탭 = 시간 패널티(즉시 FAIL 아님) → 재도전 성공
        trial = pg.evaluate("""async () => {
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const ringR = () => { const e = document.getElementById('qaRing'); const w = e ? parseFloat(e.style.width) : NaN; return isFinite(w) ? w / 2 : NaN; };
            window.__res = null;
            const t0 = performance.now();
            OGB.qte.start('aim', Engine.makeCard('snipe'), (r) => { window.__res = { res: r, ms: Math.round(performance.now() - t0) }; });
            /* 링이 뜨자마자(목표에서 한참 바깥) 탭 → 시간 패널티만, 기회 유지 */
            while (!(ringR() > 0)) await sleep(2);
            while (!(ringR() <= 95)) await sleep(2);   /* 타이머가 시작된 뒤(=등장 애니메이션 종료) */
            const ringBefore = ringR();
            const tapAt = Math.round(performance.now() - t0);
            document.getElementById('qte').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            await sleep(60);
            const afterMiss = { done: OGB.qte.state().done, active: OGB.qte.state().active,
                mark: document.getElementById('qaMark').textContent, ringBefore: Math.round(ringBefore),
                ringAfter: Math.round(ringR()), tapAt: tapAt };
            /* 밴드 안에서 다시 탭 → 성공 (쿨다운 110ms 뒤부터, 최대 5회) */
            await sleep(130);
            let hitTap = 0;
            while (performance.now() - t0 < 4000 && hitTap < 5) {
                const st = OGB.qte.state();
                if (!st.active || st.done) break;
                if (Math.abs(ringR() - 30) <= 10) {
                    document.getElementById('qte').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
                    hitTap++;
                    await sleep(150);
                }
                await sleep(3);
            }
            await sleep(900);
            return { afterMiss: afterMiss, hitTap: hitTap, result: window.__res };
        }""")
        ck("기갑 — 밴드 밖 탭이 즉시 FAIL 아님", trial["afterMiss"]["done"] is False and trial["afterMiss"]["active"] is True, trial["afterMiss"])
        ck("기갑 — 빗나감 피드백 문구", "빗나감" in (trial["afterMiss"]["mark"] or ""), trial["afterMiss"]["mark"])
        ck("기갑 — 빗나감 뒤 재도전 탭 성공(PERFECT)", (trial["result"] or {}).get("res") == "perfect" and trial["hitTap"] >= 1, {"result": trial["result"], "taps": trial["hitTap"]})

        # 빗나감 연출 스크린샷 (별도 트라이얼 — 탭 직후 바로 캡처)
        pg.evaluate("""async () => { const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            const ringR = () => { const e = document.getElementById('qaRing'); const w = e ? parseFloat(e.style.width) : NaN; return isFinite(w) ? w / 2 : -1; };
            OGB.qte.start('aim', Engine.makeCard('snipe'), () => {});
            while (!(ringR() > 0)) await sleep(2);
            while (!(ringR() <= 95)) await sleep(2);
            document.getElementById('qte').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }""")
        pg.wait_for_timeout(180)  # 마크 페이드인(0.14s) 뒤에 캡처
        shot(pg, "iron_aim_miss")
        pg.evaluate("() => OGB.qte.close()")

        # 시간 소진 FAIL 은 그대로 (탭하지 않으면 실패)
        timeout_trial = pg.evaluate("""async () => {
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            window.__t = null;
            const t0 = performance.now();
            OGB.qte.start('aim', Engine.makeCard('snipe'), (r) => { window.__t = { res: r, ms: Math.round(performance.now() - t0) }; });
            while (performance.now() - t0 < 4000 && !window.__t) await sleep(20);
            return window.__t;
        }""")
        ck("기갑 — 손 놓으면 시간 소진 FAIL", (timeout_trial or {}).get("res") == "fail", timeout_trial)
        REPORT["aim_timeout_ms"] = (timeout_trial or {}).get("ms")

        # ══════════════ 5. 보스 2페이즈 배너 비겹침 ══════════════
        for label in ("pc", "mobile"):
            page = pages[label][0]
            if page != pg:
                page.goto(URL, wait_until="load")
                page.wait_for_timeout(500)
                battle(page, "blood")
            box = page.evaluate("""() => {
                const tb = document.querySelector('.turn-banner');
                tb.classList.remove('hidden'); tb.classList.remove('show');
                const r1 = tb.getBoundingClientRect();
                OGB.fxBanner('제2형태', '성흔이 뒤틀린다', 'rgba(255,70,90,.3)', '18%');
                const arr = Array.from(document.querySelectorAll('.fx-banner'));
                const r2 = arr[arr.length - 1].getBoundingClientRect();
                const inter = !(r2.bottom <= r1.top || r2.top >= r1.bottom || r2.right <= r1.left || r2.left >= r1.right);
                return { turn: { top: Math.round(r1.top), bottom: Math.round(r1.bottom) },
                         phase: { top: Math.round(r2.top), bottom: Math.round(r2.bottom) }, overlap: inter,
                         vh: innerHeight };
            }""")
            ck("[%s] 2페이즈 배너가 턴 배너와 겹치지 않음" % label, not box["overlap"], box)
            page.wait_for_timeout(950)   # 배너 페이드인(.12s 지연 + .9s) 완료 뒤 캡처
            shot(page, "%s_phase_banner" % label)
            page.evaluate("() => { document.querySelectorAll('.fx-banner').forEach((e) => e.remove()); }")

        # ══════════════ 6. 390px 손패 카드 잘림 0 ══════════════
        mob = pages["mobile"][0]
        mob.goto(URL, wait_until="load")
        mob.wait_for_timeout(500)
        battle(mob, "blood")
        cards = mob.evaluate("""() => Array.from(document.querySelectorAll('#hand .card')).map((el) => {
            const d = el.querySelector('.desc'); const r = el.getBoundingClientRect();
            return { name: (el.querySelector('.name') || {}).textContent, w: Math.round(r.width), h: Math.round(r.height),
                     dh: d ? d.clientHeight : -1, sh: d ? d.scrollHeight : -1, text: d ? d.textContent : '' }; })""")
        over = [c for c in cards if c["sh"] > c["dh"]]
        ck("390px 손패 카드 설명 잘림 0", len(over) == 0 and len(cards) >= 3, {"cards": len(cards), "over": over})
        shot(mob, "mobile_hand")
        # 모바일에서 카드 사용 → QTE 까지 (탭 조작 확인)
        mob.evaluate("""() => { const r = OGB.run; const c = r.deck.find((x) => x.id === 'bleedSlash');
            if (c) { r.hand = r.hand.filter((x) => x.uid !== c.uid); r.hand.unshift(c); } OGB.renderBattle(); }""")
        mob.wait_for_timeout(200)
        muid = mob.evaluate("() => { const c = OGB.run.hand.find((x) => x.id === 'bleedSlash'); return c ? c.uid : null; }")
        mres = {"qte": tap_card(mob, muid), "enemies": mob.evaluate("() => (OGB.run.combat ? OGB.run.combat.enemies.length : 0)")}
        ck("모바일 손패 탭 → QTE 진입", bool(mres.get("qte", {}).get("active")), mres)
        shot(mob, "mobile_qte")
        mob.evaluate("() => OGB.qte.close()")

        # ══════════════ 7. 사망 결과 — 소요 시간 + 위로 파편 ══════════════
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(600)
        pg.evaluate("() => { OGB.startRun('blood', {zone: 1}); }")
        pg.wait_for_timeout(400)
        dead = pg.evaluate("""() => {
            const before = OGB.meta().shards || 0;
            OGB.run.playMs = 132000;
            OGB.concludeSortie('dead');
            const m = OGB.meta();
            return { before: before, after: m.shards || 0, consolation: OGB.run.consolation,
                     lostShards: (OGB.run.lost || {}).shards, screen: document.body.dataset.screen,
                     time: (document.querySelector('#resultTime') || {}).innerText || '',
                     shardBox: (document.querySelector('.sl-shards') || {}).innerText || '' };
        }""")
        pg.wait_for_timeout(400)
        ck("사망 — 결과 화면 표시", dead["screen"] == "result", dead["screen"])
        ck("사망 — 소요 시간 '2분 12초'", "2분 12초" in dead["time"], dead["time"])
        ck("사망 — 위로 파편 지급(5~15)", 5 <= (dead["consolation"] or 0) <= 15 and dead["after"] - dead["before"] == dead["consolation"], dead)
        ck("사망 — 위로 파편 안내 노출", "+◈" in (dead["shardBox"] or ""), dead["shardBox"])
        shot(pg, "pc_death_result")

        # ══════════════ 8. 진엔딩 — 소요 시간 · 완전 초기화 ══════════════
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(600)
        end = pg.evaluate("""() => {
            const m = OGB.meta();
            m.warehouse.cards = [{ uid: 'w1', id: 'heavy', m: {} }, { uid: 'w2', id: 'strike', m: {} }, { uid: 'w3', id: 'mend', m: {} }];
            m.warehouse.relics = ['bloodChalice', 'thornMail'];
            m.warehouse.unlocked = 6;
            m.shards = 240;
            m.forge = { gold: 3, cap: 2, hp: 1, orb: 1, qte: 2 };
            OGB.saveWarehouse();
            OGB.startRun('star', {zone: 8});
            return { cards: OGB.meta().warehouse.cards.length, unlocked: OGB.meta().warehouse.unlocked };
        }""")
        pg.wait_for_timeout(500)
        ended = pg.evaluate("""() => {
            OGB.run.playMs = 754000;
            OGB.concludeSortie('ending');
            const m = OGB.meta();
            return { screen: document.body.dataset.screen,
                     cards: m.warehouse.cards.length, relics: m.warehouse.relics.length,
                     unlocked: m.warehouse.unlocked, shards: m.shards,
                     forge: m.forge, hall: (m.hall[0] || {}), trueEnd: m.trueEnd,
                     time: (document.querySelector('#endingTime') || {}).innerText || '',
                     note: (document.querySelector('#endingNote') || {}).innerText || '',
                     hallText: (document.querySelector('#hall') || {}).innerText || '' };
        }""")
        pg.wait_for_timeout(500)
        ck("진엔딩 — 화면 표시", ended["screen"] == "ending", ended["screen"])
        ck("진엔딩 — 소요 시간 '12분 34초'", "12분 34초" in ended["time"], ended["time"])
        ck("진엔딩 — 창고 카드 초기화", ended["cards"] == 0, ended["cards"])
        ck("진엔딩 — 유물 초기화", ended["relics"] == 0, ended["relics"])
        ck("진엔딩 — 파편 초기화", ended["shards"] == 0, ended["shards"])
        ck("진엔딩 — 대장간 강화 초기화", all(v == 0 for v in ended["forge"].values()), ended["forge"])
        ck("진엔딩 — 해금 구역 1로 초기화", ended["unlocked"] == 1, ended["unlocked"])
        ck("진엔딩 — 전당에 소요 시간 기록", (ended["hall"] or {}).get("ms") == 754000, ended["hall"])
        ck("진엔딩 — 무료 공개/후원 안내 문구", "고맙습니다" in (ended["note"] or ""), ended["note"])
        ck("진엔딩 — 초기화 안내 문구", "초기화" in (ended["time"] or ""), ended["time"])
        shot(pg, "pc_ending")
        shot(mob, "mobile_ending") if False else None
        # 초기화 후 타이틀 상태
        pg.evaluate("() => OGB.go('title')")
        pg.wait_for_timeout(400)
        after_title = pg.evaluate("() => { const m = OGB.meta(); return { unlocked: m.warehouse.unlocked, cards: m.warehouse.cards.length, shards: m.shards, line: (document.querySelector('#recordLine') || {}).innerText || '' }; }")
        ck("진엔딩 후 타이틀 — 백지 상태", after_title["unlocked"] == 1 and after_title["cards"] == 0 and after_title["shards"] == 0, after_title)
        shot(pg, "pc_title_after_clear")

        # ══════════════ 9. 대장간 — 일괄 분해 · 코스트 강화 40 ══════════════
        ck("출격 코스트 강화 비용 40", pg.evaluate("() => DB.D6.forge.cap.cost") == 40 and pg.evaluate("() => Engine.forgeCost('cap', 0)") == 40,
           pg.evaluate("() => Engine.forgeCost('cap', 0)"))
        seed = pg.evaluate("""() => {
            const m = OGB.meta();
            const mk = (id, uid, mod) => ({ uid: uid, id: id, m: mod || {} });
            m.warehouse.cards = [mk('heavy', 'a1'), mk('heavy', 'a2'), mk('heavy', 'a3'), mk('heavy', 'a4'),
                                 mk('strike', 'b1'), mk('strike', 'b2'), mk('mend', 'c1'),
                                 mk('crimsonEdge', 'd1', { d: 4, used: ['evo'] })];
            m.warehouse.relics = ['forgeTongs'];
            m.shards = 0;
            OGB.saveWarehouse();
            OGB.openForge();
            const btns = Array.from(document.querySelectorAll('[data-bulk]')).map((b) => b.innerText.replace(/\\n/g, ' '));
            return { cards: OGB.meta().warehouse.cards.length, bullets: btns };
        }""")
        pg.wait_for_timeout(300)
        shot(pg, "pc_forge_bulk")
        ck("대장간 — 일괄 분해 버튼 2종 노출", len(seed["bullets"]) == 2, seed["bullets"])
        pg.on("dialog", lambda d: d.accept())
        pg.click('[data-bulk="dup"]')
        pg.wait_for_timeout(350)
        dup = pg.evaluate("() => ({ cards: OGB.meta().warehouse.cards.length, shards: OGB.meta().shards, ids: OGB.meta().warehouse.cards.map((c) => c.id) })")
        ck("중복 일괄 분해 — 종류별 1장만 남김", dup["ids"].count("heavy") == 1 and dup["ids"].count("strike") == 1, dup)
        ck("중복 일괄 분해 — 파편 획득", dup["shards"] > 0, dup)
        pg.click('[data-bulk="low"]')
        pg.wait_for_timeout(350)
        low = pg.evaluate("() => ({ cards: OGB.meta().warehouse.cards.map((c) => c.id), shards: OGB.meta().shards })")
        ck("저등급 일괄 분해 — 개조 카드 보존", "crimsonEdge" in low["cards"] and "heavy" not in low["cards"], low)
        pg.click('#modalClose')
        pg.evaluate("() => { const m = OGB.meta(); m.warehouse.cards = []; m.warehouse.relics = []; m.shards = 0; m.forge = { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 }; m.warehouse.unlocked = 1; OGB.saveWarehouse(); }")

        # ══════════════ 콘솔 에러 종합 ══════════════
        for label, (page, e) in pages.items():
            ck("[%s] 세션 전체 콘솔 에러 0" % label, len(e) == 0, e[:4])
        b.close()

    ok = sum(1 for c in REPORT["checks"] if c["ok"])
    total = len(REPORT["checks"])
    REPORT["summary"] = {"ok": ok, "total": total, "pass": ok == total}
    print("\n=== %d / %d 통과 ===" % (ok, total), flush=True)
    with open(os.path.join(ROOT, "tools", "e2e_v62_report.json"), "w") as f:
        json.dump(REPORT, f, ensure_ascii=False, indent=1)
    sys.exit(0 if ok == total else 1)


if __name__ == "__main__":
    main()
