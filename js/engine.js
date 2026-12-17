/* 오브 크래프터 — 코어 엔진 (DOM 비의존, UI와 봇이 동일 로직 사용) */
(function (root) {
  'use strict';
  const DB = root.DB;

  /* ───────────── RNG (시드 기반, 상태 직렬화 가능) ───────────── */
  function RNG(seed) { this.s = (seed >>> 0) || 0x9e3779b9; }
  RNG.prototype.next = function () {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  RNG.prototype.int = function (n) { return Math.floor(this.next() * n); };
  RNG.prototype.range = function (a, b) { return a + Math.floor(this.next() * (b - a + 1)); };
  RNG.prototype.pick = function (arr) { return arr[this.int(arr.length)]; };
  RNG.prototype.chance = function (p) { return this.next() < p; };
  RNG.prototype.shuffle = function (arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = this.int(i + 1); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  };

  let UID = 1;
  function newUid() { return 'c' + (UID++) + '_' + Math.floor(Math.random() * 1e6); }

  /* ───────────── 카드 인스턴스 ───────────── */
  function makeCard(id) {
    return { uid: newUid(), id: id, m: { d: 0, b: 0, cost: 0, ex: [], aff: null, cor: [], used: [] } };
  }
  function cloneCard(c) {
    return { uid: newUid(), id: c.id, m: JSON.parse(JSON.stringify(c.m)) };
  }
  function cardDef(c) { return DB.cards[c.id]; }
  function isAttack(c) { const d = cardDef(c); return d && d.ops.some((o) => o.op === 'dmg'); }
  function hasOp(c, op) { const d = cardDef(c); return d && d.ops.some((o) => o.op === op); }

  function cardCost(card) {
    const d = cardDef(card); const m = card.m || {};
    let c = d.cost + (m.cost || 0);
    if (m.aff) { const a = DB.affixes.find((x) => x.id === m.aff); if (a && a.cost) c += a.cost; }
    const cor = m.cor || [];
    if (cor.indexOf('costUp') >= 0) c += 1;
    if (cor.indexOf('costZero') >= 0) c = 0;
    return Math.max(0, c);
  }

  /* 카드 전투력 점수 (도감 · TOP3 연출용) */
  function cardPower(card) {
    const d = cardDef(card); if (!d) return 0;
    const m = card.m || {};
    let s = 0;
    d.ops.forEach((o) => {
      if (o.op === 'dmg') s += (o.v + (m.d || 0)) * (o.hits || 1) * (o.all ? 1.6 : 1);
      else if (o.op === 'blk') s += Math.max(0, o.v + (m.b || 0)) * 0.7;
      else if (o.op === 'draw') s += o.v * 3;
      else if (o.op === 'eng') s += o.v * 4;
      else if (o.op === 'heal') s += o.v * 0.8;
      else if (o.op === 'st') s += o.v * (o.key === 'res' ? 4 : o.key === 'mark' ? 2.5 : o.key === 'bleed' ? 2 : 2);
    });
    (m.ex || []).forEach((id) => { s += 4; });
    if (m.aff) s += 7;
    const cor = m.cor || [];
    cor.forEach((id) => {
      const b = DB.boons.find((x) => x.id === id);
      if (b) s += 8 + b.tier * 6;
    });
    if (cor.indexOf('double') >= 0) s *= 1.55;
    if (cor.indexOf('dmgDouble') >= 0) s *= 1.4;
    if (cor.indexOf('critAlways') >= 0) s *= 1.3;
    return Math.round(s);
  }

  function cardSignature(card) {
    // 도감 표시용 한 줄 요약
    return DB.describe(card).join(' · ');
  }

  /* ───────────── 상태(버프/디버프) ───────────── */
  function blankStatus() { return { bleed: 0, mark: 0, res: 0, weak: 0, str: 0, curse: 0, thorns: 0 }; }

  /* ───────────── 유물 (Relic) 헬퍼 ───────────── */
  function hasRelic(run, id) { return !!(run && run.relics && run.relics.indexOf(id) >= 0); }
  function grantRelic(run, id) {
    if (!id || !DB.relics[id]) return null;
    if (!run.relics) run.relics = [];
    if (run.relics.indexOf(id) >= 0) return null;
    run.relics.push(id);
    return DB.relics[id];
  }
  function randomRelicId(run, exclude) {
    const pool = DB.RELIC_IDS.filter((id) => (run.relics || []).indexOf(id) < 0 && id !== exclude);
    if (!pool.length) return null;
    return run.rng.pick(pool);
  }
  function relicEv(ev, id, text) { ev.push({ t: 'relic', id: id, text: text || '' }); }
  function squeezeMoney(run, v) { return hasRelic(run, 'greedRing') ? Math.round(v * 0.85) : v; }

  /* ───────────── 런 생성 (v5.0 — 구역별 5×5 던전 출격) ───────────── */
  function blankMod() { return { d: 0, b: 0, cost: 0, ex: [], aff: null, cor: [], used: [] }; }

  function createRun(seed, stanceId, opts) {
    seed = seed || Math.floor(Math.random() * 2 ** 31);
    opts = opts || {};
    const zone = Math.max(1, opts.zone | 0 || 1);
    const zi = DB.zoneInfo(zone);
    const st = DB.stances[stanceId];
    const run = {
      seed: seed, stance: stanceId, rng: new RNG(seed),
      hp: Math.round(st.hp * DB.BAL.playerHp), maxHp: Math.round(st.hp * DB.BAL.playerHp), gold: 30, maxEnergy: st.energy,
      energy: 0, block: 0, st: blankStatus(), charge: 0, nextEng: 0,
      deck: [], hand: [], drawPile: [], discardPile: [], exhaustPile: [],
      orbs: [], zone: zone, map: { act: zone, name: zi.name }, phase: 'map',
      combat: null, reward: null, shop: null, event: null, rest: null,
      log: [], stats: {
        kills: 0, elites: 0, bosses: 0, turns: 0, damage: 0, taken: 0, cardsPlayed: 0, orbsUsed: 0, fights: 0,
        bestHit: 0, bestHitCard: null, bestHitTo: '', cardDmg: {}
      },
      crafted: [], earned: [], tiles: [], titles: [],
      endless: { on: zi.endless, depth: Math.max(0, zone - 3) }, pendingBossNoDmg: true,
      relics: [], relicFlags: {}, relicFx: [],
      runId: 'r' + seed + '_' + Date.now(),
      history: [],
      dungeon: null, tile: null, altar: null, exit: null, extract: null, lost: null, bossBonus: null,
      starterUids: [], loadoutCardUids: [], loadoutRelics: []
    };
    st.deck.forEach((id) => { const c = makeCard(id); run.deck.push(c); run.starterUids.push(c.uid); });
    /* 창고에서 꺼내 온 출격 편성 (Loadout) */
    const lo = opts.loadout || {};
    (lo.cards || []).forEach((wc) => {
      if (!wc || !DB.cards[wc.id]) return;
      const c = { uid: newUid(), id: wc.id, m: JSON.parse(JSON.stringify(wc.m || blankMod())) };
      run.deck.push(c); run.loadoutCardUids.push(c.uid);
    });
    (lo.relics || []).forEach((rid) => { if (grantRelic(run, rid)) run.loadoutRelics.push(rid); });
    genDungeon(run, zone);
    return run;
  }

  /* ═════════════ v5.0 5×5 던전 그리드 — 안개 · 위협도 · 탈출구 ═════════════ */
  function gridNeighbors(i, S) {
    S = S || DB.D5.size;
    const x = i % S, y = Math.floor(i / S);
    const out = [];
    if (x > 0) out.push(i - 1);
    if (x < S - 1) out.push(i + 1);
    if (y > 0) out.push(i - S);
    if (y < S - 1) out.push(i + S);
    return out;
  }

  function genDungeon(run, zone) {
    const D5 = DB.D5, S = D5.size, rng = run.rng;
    const plan = zone <= 1 ? D5.plan.z1 : zone === 2 ? D5.plan.z2 : zone === 3 ? D5.plan.z3 : D5.plan.ze;
    const startIdx = (S - 1) * S + Math.floor(S / 2);   // 하단 중앙 출발
    let walls = null;
    for (let attempt = 0; attempt < 500 && !walls; attempt++) {
      const wallN = rng.range(D5.wallsMin, D5.wallsMax);
      const set = {}; let n = 0, guard = 0;
      while (n < wallN && guard++ < 300) {
        const i = rng.int(S * S);
        if (i === startIdx || set[i]) continue;
        set[i] = 1; n++;
      }
      const nb = gridNeighbors(startIdx, S).filter((j) => !set[j]);
      if (nb.length < 2) continue;                       // 출발점 인접 통로 2개 이상
      /* BFS — 모든 비-암벽 칸이 출발점에서 도달 가능한지 */
      const seen = {}; seen[startIdx] = 1; const q = [startIdx]; let cnt = 1;
      while (q.length) {
        const c = q.shift();
        gridNeighbors(c, S).forEach((j) => { if (!set[j] && !seen[j]) { seen[j] = 1; cnt++; q.push(j); } });
      }
      if (cnt !== S * S - n) continue;                   // 고립된 방 폐기
      if (cnt < D5.roomsMin || cnt > D5.roomsMax) continue;
      walls = set;
    }
    if (!walls) { walls = {}; [0, 4, 20, 24, 12].forEach((i) => { walls[i] = 1; }); }

    const open = [];
    for (let i = 0; i < S * S; i++) if (!walls[i]) open.push(i);
    /* 출발점으로부터의 거리 */
    const dist = {}; dist[startIdx] = 0; const q = [startIdx];
    while (q.length) {
      const c = q.shift();
      gridNeighbors(c, S).forEach((j) => { if (!walls[j] && dist[j] === undefined) { dist[j] = dist[c] + 1; q.push(j); } });
    }
    const maxDist = Math.max.apply(null, open.map((i) => dist[i] || 0));
    const tiles = [];
    for (let i = 0; i < S * S; i++) {
      tiles.push({ i: i, x: i % S, y: Math.floor(i / S), t: walls[i] ? 'wall' : 'floor', seen: false, visited: false, cleared: false });
    }
    const take = (cands, key) => {
      let pool = cands.filter((i) => tiles[i].t === 'floor');
      if (!pool.length) pool = open.filter((i) => tiles[i].t === 'floor');
      const pick = pool.length ? rng.pick(pool) : null;
      if (pick !== null) tiles[pick].t = key;
      return pick;
    };
    tiles[startIdx].t = 'start'; tiles[startIdx].visited = true; tiles[startIdx].cleared = true;

    /* 보스 — 가장 먼 쪽 */
    const bossPool = open.filter((i) => i !== startIdx && (dist[i] || 0) >= Math.max(3, maxDist - 1));
    const bossIdx = take(bossPool.length ? bossPool : open.filter((i) => i !== startIdx), 'boss');

    /* 탈출구 — 출발점에서 2칸 이상 */
    const exitIdx = take(open.filter((i) => i !== startIdx && i !== bossIdx && (dist[i] || 0) >= 2), 'exit');

    /* 출발 인접 제단 — 초반 오브 보정 (확정 1개 이상 만질 수 있게) */
    const startNb = gridNeighbors(startIdx, S).filter((j) => !walls[j]);
    const nearAltar = take(startNb, 'altar');

    /* 상점 — 출발점에서 2칸 이상 */
    const shopIdx = take(open.filter((i) => i !== startIdx && i !== bossIdx && i !== exitIdx && (dist[i] || 0) >= 2), 'shop');
    /* 두 번째 제단 */
    for (let k = 1; k < (plan.altar || 0); k++) take(open.filter((i) => i !== startIdx && i !== exitIdx && (dist[i] || 0) >= 2), 'altar');
    /* 이벤트 */
    for (let k = 0; k < (plan.event || 0); k++) take(open.filter((i) => i !== startIdx && i !== exitIdx && (dist[i] || 0) >= 2), 'event');
    /* 정예 — 출발점 인접은 피한다 */
    for (let k = 0; k < (plan.elite || 0); k++) take(open.filter((i) => i !== startIdx && i !== exitIdx && (dist[i] || 0) >= 2 && startNb.indexOf(i) < 0), 'elite');
    /* 나머지는 일반 전투 */
    open.forEach((i) => { if (tiles[i].t === 'floor') tiles[i].t = 'battle'; });

    run.dungeon = {
      size: S, zone: zone, tiles: tiles, start: startIdx, boss: bossIdx, exit: exitIdx,
      pos: { x: startIdx % S, y: Math.floor(startIdx / S) },
      threat: 0, moves: 0, roomsCleared: 0, roomsTotal: open.length, nearAltar: nearAltar
    };
    run.tile = startIdx;
    revealAround(run);
    return run.dungeon;
  }

  function revealAround(run) {
    const d = run.dungeon; if (!d) return;
    const S = d.size, c = d.pos.y * S + d.pos.x;
    d.tiles[c].seen = true;
    gridNeighbors(c, S).forEach((j) => { d.tiles[j].seen = true; });
  }

  function tileAt(d, x, y) {
    if (!d || x < 0 || y < 0 || x >= d.size || y >= d.size) return null;
    return d.tiles[y * d.size + x];
  }
  function curTile(run) { return run && run.dungeon && run.dungeon.tiles[run.tile] ? run.dungeon.tiles[run.tile] : null; }
  function canMoveTile(run, x, y) {
    if (!run || !run.dungeon) return false;
    const d = run.dungeon, t = tileAt(d, x, y);
    if (!t || t.t === 'wall') return false;
    return Math.abs(d.pos.x - x) + Math.abs(d.pos.y - y) === 1;
  }

  /* 위협도(횃불 게이지) — 이동 1칸 +1, threatStep 마다 적 스케일 상승 */
  function threatLv(run) {
    if (!run || !run.dungeon) return 0;
    return Math.min(DB.D5.threatMaxLv, Math.floor(run.dungeon.threat / DB.D5.threatStep));
  }
  function threatInfo(run) {
    const D5 = DB.D5; const lv = threatLv(run); const th = run && run.dungeon ? run.dungeon.threat : 0;
    const maxed = lv >= D5.threatMaxLv;
    return {
      threat: th, lv: lv, hpMul: 1 + lv * D5.threatHp, dmgMul: 1 + lv * D5.threatDmg,
      nextIn: maxed ? 0 : (D5.threatStep - (th % D5.threatStep)), maxed: maxed, step: D5.threatStep
    };
  }

  /* 한 칸 이동 → 시야 확장 → 방 이벤트 진입 */
  function moveDungeon(run, x, y) {
    if (!run || run.phase !== 'map' || !run.dungeon) return { ok: false, reason: '지금은 이동할 수 없다' };
    if (!canMoveTile(run, x, y)) return { ok: false, reason: '인접한 통로로만 이동할 수 있다' };
    const d = run.dungeon;
    d.pos = { x: x, y: y }; d.threat++; d.moves++;
    revealAround(run);
    const t = tileAt(d, x, y);
    run.tile = t.i;
    if (t.t === 'exit') {
      run.phase = 'exit'; run.exit = { tile: t.i }; t.visited = true;
      return { ok: true, kind: 'exit', tile: t };
    }
    if (t.t === 'start') return { ok: true, kind: 'start', tile: t };
    if (t.t === 'shop') {
      t.visited = true;
      if (!run.shop) startShop(run); else run.phase = 'shop';
      return { ok: true, kind: 'shop', tile: t };
    }
    if (t.visited && t.cleared) return { ok: true, kind: 'move', tile: t };
    t.visited = true;
    if (t.t === 'battle' || t.t === 'elite' || t.t === 'boss') {
      startTileCombat(run, t);
      return { ok: true, kind: t.t, tile: t };
    }
    if (t.t === 'altar') { startAltar(run); return { ok: true, kind: 'altar', tile: t }; }
    if (t.t === 'event') { startEvent(run); return { ok: true, kind: 'event', tile: t }; }
    return { ok: true, kind: 'move', tile: t };
  }

  function startTileCombat(run, tile) {
    const zi = DB.zoneInfo(run.zone);
    let keys = [];
    if (tile.t === 'boss') keys = [zi.boss];
    else if (tile.t === 'elite') keys = [zi.elite];
    else {
      const n = run.rng.chance(0.42) ? 2 : 1;
      for (let i = 0; i < n; i++) keys.push(run.rng.pick(zi.pool));
      if (n === 1 && run.zone >= 2 && run.rng.chance(0.35)) keys.push(run.rng.pick(zi.pool));
    }
    run.combatTier = tile.t;
    startCombat(run, keys);
    run.phase = 'battle';
    return keys;
  }

  function startAltar(run) {
    const opts = [rollOrb(run, 'normal'), rollOrb(run, 'elite')];
    run.altar = { options: opts, chosen: -1 };
    run.phase = 'altar';
  }
  function altarTake(run, idx) {
    if (!run.altar || run.altar.chosen >= 0) return { ok: false };
    const t = run.altar.options[idx];
    if (!t) return { ok: false };
    run.orbs.push({ type: t, uid: 'o' + (UID++) });
    run.altar.chosen = idx;
    const tile = curTile(run);
    if (tile && !tile.cleared) { tile.cleared = true; run.dungeon.roomsCleared++; }
    return { ok: true, type: t };
  }

  /* 이벤트·상점·제단 등 방 화면에서 던전으로 복귀 */
  function leaveRoom(run) {
    const tile = curTile(run);
    if (tile && tile.t !== 'exit' && !tile.cleared) { tile.cleared = true; if (run.dungeon) run.dungeon.roomsCleared++; }
    run.phase = 'map';
    return { ok: true };
  }

  /* 탈출구 — 전리품 챙겨 귀환 vs 계속 탐험 */
  function exitChoice(run, extract) {
    if (!run || run.phase !== 'exit') return { ok: false };
    if (extract) { extractRun(run, 'exit'); return { ok: true, extracted: true, reason: 'exit' }; }
    const tile = curTile(run);
    if (tile && !tile.cleared) { tile.cleared = true; run.dungeon.roomsCleared++; }
    run.phase = 'map';
    return { ok: true, extracted: false };
  }

  /* ═════════════ 창고 · 출격 코스트 · 정산 ═════════════ */
  function isModified(c) {
    const m = (c && c.m) || {};
    return !!(m.d || m.b || m.cost || (m.ex && m.ex.length) || m.aff || (m.cor && m.cor.length));
  }
  function cardLoadoutCost(card, dup) {
    const D5 = DB.D5; const d = cardDef(card); if (!d) return 0;
    if (!isModified(card) && d.rarity === 'basic') return 0;
    /* 출격 코스트 = 전투력 비례 + 같은 카드 중복 편성 편당 +1 (사기 카드 도배 방지) */
    const p = Math.max(1, cardPower(card));
    const base = Math.max(1, Math.min(D5.cardCostMax || 20, Math.ceil(p / D5.cardCostDiv)));
    return base + (dup || 0);
  }
  function relicLoadoutCost(id) {
    const r = DB.relics[id]; if (!r) return 0;
    return DB.D5.relicCost[r.tier] || 2;
  }
  function loadoutCost(lo) {
    lo = lo || {}; let c = 0; const seen = {};
    (lo.cards || []).forEach((x) => { const k = seen[x.id] || 0; seen[x.id] = k + 1; c += cardLoadoutCost(x, k); });
    (lo.relics || []).forEach((id) => { c += relicLoadoutCost(id); });
    return c;
  }
  function bankUid(run) { return 'w' + run.rng.int(0x7fffffff).toString(36) + run.rng.int(0xffffff).toString(36); }

  function extractRun(run, reason) {
    if (!run || run.phase === 'extracted' || run.phase === 'dead') return false;
    const d = run.dungeon;
    if (reason === 'boss' && d) { const t = curTile(run); if (t && !t.cleared) { t.cleared = true; if (d) d.roomsCleared++; } }
    const lo = {}; (run.loadoutCardUids || []).forEach((u) => { lo[u] = 1; });
    const st = {}; (run.starterUids || []).forEach((u) => { st[u] = 1; });
    const cards = [], packed = [];
    run.deck.forEach((c) => {
      if (!(lo[c.uid] || isModified(c))) return;   // 회수 = 들고 간 편성 카드 + 이번 판에 개조한 카드 (미개조 획득 카드는 남지 않는다)
      const copy = { uid: bankUid(run), id: c.id, m: JSON.parse(JSON.stringify(c.m || blankMod())) };
      cards.push(copy);
      packed.push({ uid: copy.uid, id: copy.id, power: cardPower(copy), cost: cardLoadoutCost(copy), modified: isModified(copy), corrupt: !!((copy.m.cor || []).length) });
    });
    run.extract = {
      reason: reason, zone: run.zone, cards: cards, packed: packed, relics: (run.relics || []).slice(),
      gold: run.gold, threat: d ? d.threat : 0, moves: d ? d.moves : 0, cleared: d ? d.roomsCleared : 0,
      unlocked: reason === 'boss' ? run.zone + 1 : 0, bonus: run.bossBonus || null
    };
    run.phase = 'extracted';
    return true;
  }

  function bossExtract(run) {
    const D5 = DB.D5; const b = D5.bossBonus || {};
    const bonus = { gold: b.gold || 0, orbs: [] };
    if (b.gold) run.gold += b.gold;
    if (b.orb) { run.orbs.push({ type: b.orb, uid: 'o' + (UID++) }); bonus.orbs.push(b.orb); }
    run.bossBonus = bonus;
    run.zoneUnlocked = run.zone + 1;
    extractRun(run, 'boss');
    return run.extract;
  }

  function markDeath(run) {
    if (!run) return;
    const lo = {}; (run.loadoutCardUids || []).forEach((u) => { lo[u] = 1; });
    const lostCards = run.deck.filter((c) => lo[c.uid]).map((c) => ({ id: c.id, name: DB.cards[c.id].name, power: cardPower(c) }));
    run.lost = { cards: lostCards, relics: (run.loadoutRelics || []).slice(), threat: run.dungeon ? run.dungeon.threat : 0 };
    run.phase = 'dead';
  }

  /* 창고에 귀환 전리품 합치기 (localStorage 매니저 · 시뮬 공용) */
  function applyExtraction(wh, run) {
    if (!wh) wh = { cards: [], relics: [], unlocked: 1 };
    wh.cards = wh.cards || []; wh.relics = wh.relics || []; wh.unlocked = wh.unlocked || 1;
    const ex = run && run.extract; if (!ex) return wh;
    (ex.cards || []).forEach((c) => wh.cards.push(c));
    (ex.relics || []).forEach((id) => { if (wh.relics.indexOf(id) < 0) wh.relics.push(id); });
    if (ex.reason === 'boss' && ex.unlocked) wh.unlocked = Math.max(wh.unlocked, ex.unlocked);
    return wh;
  }

  /* QTE — 고코스트/희귀/타락 카드 한정 판정 대상 */
  function isQteCard(run, card) {
    const d = cardDef(card); if (!d) return false;
    const cost = cardCost(card);
    const core = cost >= 2 || d.rarity === 'rare' || ((card.m && card.m.cor) || []).length > 0;
    if (!core) return false;
    return hasOp(card, 'dmg') || hasOp(card, 'blk') || hasOp(card, 'heal');
  }

  /* ───────────── 지도 (v4 이하 호환용 — v5는 던전 그리드) ───────────── */
  function genActMap(run, act) {
    const layout = [
      ['battle', 'battle'],
      ['battle', 'event'],
      ['elite', 'shop'],
      ['rest', 'battle'],
      ['boss', null]
    ];
    const rows = layout.map((types, r) => {
      const nodes = [];
      types.forEach((t, lane) => {
        if (!t) return;
        nodes.push({ t: t, lane: lane, done: false });
      });
      return nodes;
    });
    run.map = { act: act, name: DB.actDefs[act - 1].name, rows: rows };
    run.row = 0; run.node = 0; run.phase = 'map';
  }

  function currentNode(run) {
    if (!run.map) return null;
    const row = run.map.rows[run.row];
    return row ? row[run.node] : null;
  }

  /* ───────────── 전투 시작 ───────────── */
  function enemyMaxHp(def, scale) {
    const base = def.hp ? (def.hp[0] + def.hp[1]) / 2 : 30;
    return Math.round(base * (scale || 1));
  }

  function spawnEnemy(key, scale, dmgScale, isBoss) {
    const def = isBoss ? DB.bosses[key] : DB.enemies[key];
    const B = DB.BAL;
    let hm = isBoss ? B.bossHp : (def.tier === 'elite' ? B.eliteHp : B.enemyHp);
    let dm = isBoss ? B.bossDmg : (def.tier === 'elite' ? B.eliteDmg : B.enemyDmg);
    const hp = Math.round(enemyMaxHp(def, scale) * hm);
    dmgScale = (dmgScale || 1) * dm;
    return {
      key: key, name: def.name, sig: def.sig,
      hp: hp, maxHp: hp, block: 0, st: blankStatus(), pi: 0,
      tier: def.tier, phase2: def.phase2 || null, phase2Active: false,
      pattern: def.pattern, dmgScale: dmgScale, isBoss: !!isBoss
    };
  }

  function startCombat(run, keys) {
    run.hand = []; run.drawPile = []; run.discardPile = []; run.exhaustPile = [];
    run.block = 0; run.st = blankStatus(); run.charge = 0; run.nextEng = 0;
    /* v5.0 — 위협도(횃불) · 구역 · 등급 스케일 */
    const D5 = DB.D5;
    const th = threatInfo(run);
    let zHp = 1, zDmg = 1;
    if (run.zone > 3) { const k = run.zone - 3; zHp = Math.pow(D5.zoneHp, k); zDmg = Math.pow(D5.zoneDmg, k); }
    /* 구역 2·3 보정 — v4의 후반 적 풀을 단일 출격(구역 1 시작 덱 기준)으로 상대하므로 별도 완충 */
    const zm = (D5.zoneMul && D5.zoneMul[run.zone]) || [1, 1];
    zHp *= zm[0]; zDmg *= zm[1];
    const enemies = keys.map((k, i) => {
      const isBoss = DB.bosses[k] !== undefined;
      const def = isBoss ? DB.bosses[k] : DB.enemies[k];
      const tier = isBoss ? 'boss' : (def && def.tier === 'elite' ? 'elite' : 'normal');
      const tm = tier === 'boss' ? [D5.bossHp, D5.bossDmg] : tier === 'elite' ? [D5.eliteHp, D5.eliteDmg] : [D5.eHp, D5.eDmg];
      let scale = 1, dmg = 1;
      if (run.endless && run.endless.on && !run.dungeon) {
        scale = Math.pow(1.22, run.endless.depth); dmg = Math.pow(1.14, run.endless.depth);
      }
      const e = spawnEnemy(k, scale, dmg, isBoss);
      e.maxHp = e.hp = Math.max(1, Math.round(e.hp * zHp * th.hpMul * tm[0]));
      e.dmgScale *= zDmg * th.dmgMul * tm[1];
      return e;
    });
    run.combat = { enemies: enemies, turn: 1, over: false, result: null, log: [] };
    run.pendingBossNoDmg = true;
    run.relicFlags = { warDrum: false };
    run.stats.fights++;
    run.drawPile = run.rng.shuffle(run.deck.slice());
    startPlayerTurn(run, true);
  }

  function startPlayerTurn(run, first) {
    const ev = [];
    run.block = 0;
    run.relicFlags = { warDrum: false };
    let bonusEng = 0;
    if (run.nextEng) { bonusEng += run.nextEng; ev.push({ t: 'log', text: '이월된 에너지 +' + run.nextEng }); run.nextEng = 0; }
    if (first && hasRelic(run, 'manaCore')) { bonusEng += 1; relicEv(ev, 'manaCore', '첫 턴 에너지 +1'); }
    if (hasRelic(run, 'crackedHourglass') && run.combat.turn % 3 === 0) { bonusEng += 1; relicEv(ev, 'crackedHourglass', '에너지 +1'); }
    run.energy = run.maxEnergy + bonusEng;
    // 유물: 수호자의 인장 — 매 턴 시작 방어 4
    if (hasRelic(run, 'wardenSeal')) { run.block += 4; ev.push({ t: 'blk', side: 'me', v: 4, relic: true }); relicEv(ev, 'wardenSeal', '방어 +4'); }
    // 태세 패시브
    if (run.stance === 'star' && run.st.res < 3) { run.st.res += 1; ev.push({ t: 'status', side: 'me', key: 'res', v: 1, passive: true }); }
    // 손패 정리 후 5장 드로우
    if (!first) run.hand = [];
    drawCards(run, 5, ev);
    ev.push({ t: 'turn', n: run.combat.turn, first: !!first });
    return ev;
  }

  function drawCards(run, n, ev) {
    for (let i = 0; i < n; i++) {
      if (run.hand.length >= 10) { ev.push({ t: 'log', text: '손패가 가득 찼다' }); break; }
      if (run.drawPile.length === 0) {
        if (run.discardPile.length === 0) break;
        run.drawPile = run.rng.shuffle(run.discardPile);
        run.discardPile = [];
        ev.push({ t: 'shuffle' });
      }
      const c = run.drawPile.pop();
      run.hand.push(c);
      ev.push({ t: 'draw', uid: c.uid });
    }
  }

  /* ───────────── 카드 사용 ───────────── */
  function playable(run, card) {
    return cardCost(card) <= run.energy;
  }

  function aliveEnemies(run) {
    return run.combat ? run.combat.enemies.filter((e) => e.hp > 0) : [];
  }

  function needsTarget(card) {
    const d = cardDef(card);
    return d.ops.some((o) => o.op === 'dmg' && !o.all) || d.ops.some((o) => o.op === 'st' && o.who === 'foe' && !o.all);
  }

  function playCard(run, handIndex, targetIndex, opts) {
    const ev = [];
    if (!run.combat || run.combat.over) return { ok: false, reason: '전투 중이 아니다', ev: ev };
    const card = run.hand[handIndex];
    if (!card) return { ok: false, reason: '카드가 없다', ev: ev };
    const cost = cardCost(card);
    if (cost > run.energy) return { ok: false, reason: '에너지 부족', ev: ev };
    opts = opts || {};
    const qteRes = (opts.qte === 'perfect' || opts.qte === 'fail') ? opts.qte : null;
    const qteMul = qteRes === 'perfect' ? DB.D5.qte.perfect : qteRes === 'fail' ? DB.D5.qte.fail : 1;

    const alive = aliveEnemies(run);
    let target = null;
    if (needsTarget(card)) {
      if (targetIndex === undefined || targetIndex === null) {
        if (alive.length === 1) target = alive[0];
        else return { ok: false, reason: '대상을 선택해야 한다', ev: ev };
      } else {
        target = run.combat.enemies[targetIndex];
        if (!target || target.hp <= 0) target = alive[0] || null;
      }
      if (!target) return { ok: false, reason: '대상이 없다', ev: ev };
    }

    run.energy -= cost;
    run.hand.splice(handIndex, 1);
    run.stats.cardsPlayed++;
    run.stats.turns = run.stats.turns;
    ev.push({ t: 'play', uid: card.uid, id: card.id, cost: cost, target: target ? run.combat.enemies.indexOf(target) : -1 });
    if (qteRes) ev.push({ t: 'qte', res: qteRes, mul: qteMul, cardId: card.id });

    const m = card.m || {};
    const cor = m.cor || [];
    let repeats = 1;
    if (cor.indexOf('double') >= 0) { repeats += 1; ev.push({ t: 'log', text: '[타락] 2회 재발동' }); }
    if (run.st.res > 0) {
      run.st.res -= 1; repeats += 1;
      ev.push({ t: 'status', side: 'me', key: 'res', v: -1, consumed: true });
      ev.push({ t: 'log', text: '공명 발동 — 효과 1회 추가' });
    }

    const chargeMult = run.charge > 0 ? run.charge : 1;
    const hadDmg = hasOp(card, 'dmg');
    if (run.charge > 0 && hadDmg) { run.charge = 0; ev.push({ t: 'log', text: '장전된 일격 — 피해 ' + chargeMult + '배' }); }

    /* 유물: 타락한 주사위 · 전쟁의 북 */
    const mods = { mult: 1, dmg: 0 };
    if (hasRelic(run, 'taintedDie') && hadDmg && run.rng.chance(0.12)) {
      mods.mult = 1.5; relicEv(ev, 'taintedDie', '도박 성공 — 피해 ×1.5');
    }
    if (hasRelic(run, 'warDrum') && hadDmg && !(run.relicFlags && run.relicFlags.warDrum)) {
      run.relicFlags = run.relicFlags || {}; run.relicFlags.warDrum = true;
      mods.dmg = 4; relicEv(ev, 'warDrum', '첫 공격 피해 +4');
    }

    run._qteMul = qteMul; run._qteRes = qteRes;
    for (let r = 0; r < repeats; r++) {
      executeOps(run, card, target, chargeMult, ev, r, mods);
      if (run.hp <= 0) break;
    }
    run._qteMul = 1; run._qteRes = null;

    // 처치 시 마나
    if (cor.indexOf('killEnergy') >= 0) {
      const killed = ev.some((x) => x.t === 'kill');
      if (killed) { run.energy += 2; ev.push({ t: 'energy', v: 2 }); ev.push({ t: 'log', text: '처치 — 에너지 +2' }); }
    }

    const exhaust = cardDef(card).exhaust || cor.indexOf('exhaust') >= 0;
    if (exhaust) { run.exhaustPile.push(card); ev.push({ t: 'exhaust', uid: card.uid }); }
    else { run.discardPile.push(card); }

    checkCombatEnd(run, ev);
    return { ok: true, ev: ev };
  }

  function buildOps(card) {
    const d = cardDef(card); const m = card.m || {};
    const ops = d.ops.map((o) => Object.assign({}, o));
    ops.forEach((o) => {
      if (o.op === 'dmg') o.v = Math.max(0, o.v + (m.d || 0));
      if (o.op === 'blk') o.v = Math.max(0, o.v + (m.b || 0));
    });
    (m.ex || []).forEach((id) => {
      const e = DB.ampExtras.find((x) => x.id === id);
      if (e) e.ops.forEach((o) => ops.push(Object.assign({}, o)));
    });
    if (m.aff) {
      const a = DB.affixes.find((x) => x.id === m.aff);
      if (a) a.ops.forEach((o) => ops.push(Object.assign({}, o)));
    }
    const cor = m.cor || [];
    if (cor.indexOf('draw2') >= 0) ops.push({ op: 'draw', v: 2 });
    if (cor.indexOf('str2') >= 0) ops.push({ op: 'st', who: 'me', key: 'str', v: 2 });
    if (cor.indexOf('selfHp') >= 0) ops.push({ op: 'hpx', v: 3 });
    if (cor.indexOf('curseMark') >= 0) ops.push({ op: 'st', who: 'foe', key: 'mark', v: 1 });
    if (cor.indexOf('curseMark') >= 0) ops.push({ op: 'st', who: 'me', key: 'weak', v: 1 });
    return ops;
  }

  function executeOps(run, card, target, chargeMult, ev, rep, mods) {
    if (!run.combat) return;
    const ops = buildOps(card);
    const m = card.m || {};
    const cor = m.cor || [];
    const qm = run._qteMul || 1;
    let usedCharge = false;
    for (const o of ops) {
      if (o.op === 'dmg') {
        const mult = (usedCharge ? 1 : chargeMult) * ((mods && mods.mult) || 1);
        if (chargeMult > 1) usedCharge = true;
        const targets = o.all ? aliveEnemies(run) : (target && target.hp > 0 ? [target] : aliveEnemies(run).slice(0, 1));
        const hits = o.hits || 1;
        for (const tgt of targets) {
          for (let h = 0; h < hits; h++) {
            if (tgt.hp <= 0) break;
            let base = o.v + ((mods && mods.dmg) || 0);
            if (o.resScale) base += run.st.res * o.resScale;
            if (o.markedBonus && tgt.st.mark > 0) base *= 2;
            const info = calcDamage(run, card, base, tgt, mult, cor);
            if (qm !== 1) info.dmg = Math.max(0, Math.round(info.dmg * qm));
            const dmg = applyEnemyDamage(run, tgt, info.dmg, o.pierce || cor.indexOf('pierce') >= 0);
            run.stats.damage += dmg;
            /* 런 하이라이트 — 카드별 누적 피해 · 최대 한 방 */
            if (run.stats.cardDmg) run.stats.cardDmg[card.uid] = (run.stats.cardDmg[card.uid] || 0) + dmg;
            if (dmg > (run.stats.bestHit || 0)) {
              run.stats.bestHit = dmg;
              run.stats.bestHitCard = card.id;
              run.stats.bestHitTo = tgt.name;
            }
            ev.push({ t: 'dmg', side: 'foe', idx: run.combat.enemies.indexOf(tgt), v: dmg, crit: info.crit, pierce: o.pierce, raw: info.dmg, cardId: card.id });
            if (tgt.hp <= 0) { ev.push({ t: 'kill', idx: run.combat.enemies.indexOf(tgt) }); onKill(run, tgt, ev); }
            // 적의 가시 — 공격할 때마다 반격
            if (tgt.st.thorns > 0 && tgt.hp > 0) {
              let th = tgt.st.thorns;
              const blocked = Math.min(run.block, th); run.block -= blocked;
              const real = th - blocked;
              if (real > 0) { run.hp -= real; run.stats.taken += real; run.pendingBossNoDmg = false; if (run.hp < 0) run.hp = 0; }
              ev.push({ t: 'dmg', side: 'me', v: th, blocked: blocked, real: real, thorns: true });
              if (run.hp <= 0) { ev.push({ t: 'lose' }); return; }
            }
          }
        }
      } else if (o.op === 'blk') {
        const bv = qm !== 1 ? Math.round(o.v * qm) : o.v;
        if (bv > 0) { run.block += bv; ev.push({ t: 'blk', side: 'me', v: bv }); }
      } else if (o.op === 'draw') {
        drawCards(run, o.v, ev);
      } else if (o.op === 'eng') {
        run.energy += o.v; ev.push({ t: 'energy', v: o.v });
      } else if (o.op === 'nextEng') {
        run.nextEng = (run.nextEng || 0) + o.v;
      } else if (o.op === 'hpx') {
        run.hp -= o.v; run.stats.taken += o.v; run.pendingBossNoDmg = false;
        ev.push({ t: 'hpx', v: o.v });
        if (run.hp <= 0) { run.hp = 0; }
      } else if (o.op === 'heal') {
        const before = run.hp;
        const hv = qm !== 1 ? Math.round(o.v * qm) : o.v;
        run.hp = Math.min(run.maxHp, run.hp + hv);
        ev.push({ t: 'heal', side: 'me', v: run.hp - before });
      } else if (o.op === 'charge') {
        run.charge = o.v; ev.push({ t: 'log', text: '장전 — 다음 공격 피해 ' + o.v + '배' });
      } else if (o.op === 'st') {
        applyStatus(run, o, target, ev);
      }
    }
    if (cor.indexOf('discard') >= 0 && run.hand.length) {
      const i = run.rng.int(run.hand.length);
      const c = run.hand.splice(i, 1)[0];
      run.discardPile.push(c);
      ev.push({ t: 'discard', uid: c.uid });
    }
  }

  function applyStatus(run, o, target, ev) {
    if (o.who === 'me') {
      run.st[o.key] = (run.st[o.key] || 0) + o.v;
      if (o.key === 'res' && run.st.res > 3) run.st.res = 3;
      ev.push({ t: 'status', side: 'me', key: o.key, v: o.v });
      return;
    }
    const list = o.all ? aliveEnemies(run) : (target && target.hp > 0 ? [target] : aliveEnemies(run).slice(0, 1));
    list.forEach((t) => {
      let v = o.v;
      if (o.key === 'mark' && run.stance === 'iron') v += 1;
      if (o.key === 'bleed' && run.stance === 'blood') v += 1;
      t.st[o.key] = (t.st[o.key] || 0) + v;
      ev.push({ t: 'status', side: 'foe', idx: run.combat.enemies.indexOf(t), key: o.key, v: v });
    });
    /* 유물: 성흔 파편 — 적에게 상태이상을 부여할 때마다 방어 2 */
    if (list.length && hasRelic(run, 'sigilShard')) {
      run.block += 2; ev.push({ t: 'blk', side: 'me', v: 2, relic: true }); relicEv(ev, 'sigilShard', '방어 +2');
    }
  }

  function calcDamage(run, card, base, target, mult, cor) {
    let dmg = base + (run.st.str || 0);
    if (run.st.weak > 0) dmg = dmg * 0.75;
    const m = card.m || {};
    if (m.aff === 'duel' && run.hp <= run.maxHp * 0.5) dmg *= 2;
    if (run.stance === 'blood') {
      if (run.hp <= run.maxHp * 0.5) dmg *= 1.35;
      dmg += Math.min(6, target.st.bleed || 0);
    }
    if (hasRelic(run, 'emberHeart') && run.hp <= run.maxHp * 0.5) dmg *= 1.15;
    if (mult > 1) dmg *= mult;
    cor = cor || [];
    if (cor.indexOf('dmgDouble') >= 0) dmg *= 2;
    let crit = false;
    if (cor.indexOf('critAlways') >= 0) crit = true;
    else if (run.stance === 'iron' && target.st.mark > 0) {
      const p = Math.min(0.9, 0.28 * target.st.mark);
      crit = run.rng.chance(p);
    }
    if (crit) dmg *= 2;
    if (target.st.mark > 0) dmg *= (1 + (run.stance === 'iron' ? 0.20 : 0.15) * target.st.mark);
    return { dmg: Math.max(0, Math.round(dmg)), crit: crit };
  }

  /* ───────────── 피해 미리보기 (RNG 소비 없음 · 상태 변경 없음) ─────────────
   * 카드 호버·드래그 시 적 HP바에 "어디까지 깎이는지"를 보여주기 위한 계산.
   * calcDamage()와 같은 식을 쓰되, 치명타는 확률이라 최소(비치명)·최대(치명) 두 값을 낸다. */
  function previewDamage(run, card, targetIdx) {
    if (!run || !run.combat || !card) return null;
    const d = cardDef(card);
    if (!d) return null;
    const ops = buildOps(card).filter((o) => o.op === 'dmg');
    if (!ops.length) return null;
    const m = card.m || {};
    const cor = m.cor || [];
    const alive = aliveEnemies(run);
    if (!alive.length) return null;

    let targets;
    const first = ops[0];
    if (first.all) targets = alive.slice();
    else if (targetIdx !== undefined && targetIdx !== null && run.combat.enemies[targetIdx] && run.combat.enemies[targetIdx].hp > 0) targets = [run.combat.enemies[targetIdx]];
    else targets = alive.slice(0, 1);

    let repeats = 1;
    if (cor.indexOf('double') >= 0) repeats += 1;
    if (run.st.res > 0) repeats += 1;
    const chargeMult = run.charge > 0 ? run.charge : 1;
    const mods = { mult: 1, dmg: 0 };
    if (hasRelic(run, 'warDrum') && !(run.relicFlags && run.relicFlags.warDrum)) mods.dmg = 4;

    /* 한 번의 피해량 — calcDamage()에서 난수(치명타)만 뺀 것 */
    function oneHit(base, tgt, mult) {
      let dmg = base + (run.st.str || 0);
      if (run.st.weak > 0) dmg = dmg * 0.75;
      if (m.aff === 'duel' && run.hp <= run.maxHp * 0.5) dmg *= 2;
      if (run.stance === 'blood') {
        if (run.hp <= run.maxHp * 0.5) dmg *= 1.35;
        dmg += Math.min(6, tgt.st.bleed || 0);
      }
      if (hasRelic(run, 'emberHeart') && run.hp <= run.maxHp * 0.5) dmg *= 1.15;
      if (mult > 1) dmg *= mult;
      if (cor.indexOf('dmgDouble') >= 0) dmg *= 2;
      if (tgt.st.mark > 0) dmg *= (1 + (run.stance === 'iron' ? 0.20 : 0.15) * tgt.st.mark);
      return Math.max(0, Math.round(dmg));
    }
    function critInfo(tgt) {
      if (cor.indexOf('critAlways') >= 0) return { chance: 1, forced: true };
      if (run.stance === 'iron' && tgt.st.mark > 0) return { chance: Math.min(0.9, 0.28 * tgt.st.mark), forced: false };
      return { chance: 0, forced: false };
    }

    const out = [];
    let totalMin = 0, totalMax = 0;
    targets.forEach((tgt) => {
      let block = tgt.block || 0;
      let hpMin = tgt.hp, hpMax = tgt.hp;
      const ci = critInfo(tgt);
      const pierce = first.pierce || cor.indexOf('pierce') >= 0;
      let hitsCount = 0;
      ops.forEach((o) => {
        const hits = o.hits || 1;
        for (let r = 0; r < repeats; r++) {
          for (let h = 0; h < hits; h++) {
            if (hpMin <= 0) break;
            let base = o.v + mods.dmg;
            if (o.resScale) base += run.st.res * o.resScale;
            if (o.markedBonus && tgt.st.mark > 0) base *= 2;
            const useCharge = (o === ops[0]);
            const per = oneHit(base, tgt, useCharge ? chargeMult : 1);
            const perMax = ci.chance >= 1 ? per * 2 : per;
            const absorbMin = pierce ? 0 : Math.min(block, per);
            const absorbMax = pierce ? 0 : Math.min(block, perMax);
            hpMin = Math.max(0, hpMin - (per - absorbMin));
            hpMax = Math.max(0, hpMax - (perMax - absorbMax));
            block = Math.max(0, block - absorbMax);
            totalMin += per - absorbMin;
            totalMax += perMax - absorbMax;
            hitsCount++;
          }
        }
      });
      out.push({
        idx: run.combat.enemies.indexOf(tgt), name: tgt.name,
        hits: hitsCount, block: tgt.block || 0, pierced: pierce,
        dmgMin: tgt.hp - hpMin, dmgMax: tgt.hp - hpMax,
        hpAfterMin: hpMin, hpAfterMax: hpMax,
        lethal: hpMax <= 0, lethalCertain: hpMin <= 0,
        critChance: ci.chance, forcedCrit: ci.forced
      });
    });
    return { targets: out, totalMin, totalMax, repeats };
  }

  function applyEnemyDamage(run, e, amount, pierce) {
    let dmg = amount;
    if (!pierce && e.block > 0) {
      const abs = Math.min(e.block, dmg);
      e.block -= abs; dmg -= abs;
    }
    e.hp -= dmg;
    if (e.hp < 0) e.hp = 0;
    return dmg;
  }

  function onKill(run, e, ev) {
    run.stats.kills++;
    if (e.tier === 'elite') run.stats.elites++;
    /* 유물: 피의 성배 · 고대의 해골 */
    if (hasRelic(run, 'bloodChalice')) {
      const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + 3);
      if (run.hp > before) ev.push({ t: 'heal', side: 'me', v: run.hp - before, relic: true });
      relicEv(ev, 'bloodChalice', '처치 — 체력 +' + (run.hp - before));
    }
    if (hasRelic(run, 'ancientSkull')) {
      run.energy += 1; ev.push({ t: 'energy', v: 1, relic: true }); relicEv(ev, 'ancientSkull', '처치 — 에너지 +1');
    }
  }

  function checkCombatEnd(run, ev) {
    if (!run.combat || run.combat.over) return;
    if (aliveEnemies(run).length === 0) {
      run.combat.over = true; run.combat.result = 'win';
      ev.push({ t: 'win' });
      return;
    }
    if (run.hp <= 0) {
      run.combat.over = true; run.combat.result = 'lose';
      ev.push({ t: 'lose' });
    }
  }

  /* ───────────── 턴 종료 / 적 페이즈 ───────────── */
  function endTurn(run) {
    const ev = [];
    if (!run.combat || run.combat.over) return { ev: ev };
    const c = run.combat;

    // 손패 버리기
    while (run.hand.length) { run.discardPile.push(run.hand.pop()); }
    // 플레이어 상태 틱 (출혈/약화)
    if (run.st.bleed > 0) {
      run.hp -= run.st.bleed; run.stats.taken += run.st.bleed;
      ev.push({ t: 'bleedTick', side: 'me', v: run.st.bleed });
      run.st.bleed -= 1;
      if (run.hp <= 0) { run.hp = 0; c.over = true; c.result = 'lose'; ev.push({ t: 'lose' }); return { ev: ev }; }
    }
    if (run.st.weak > 0) run.st.weak -= 1;
    if (run.st.curse > 0) run.st.curse -= 1;

    ev.push({ t: 'enemyPhase' });
    for (let i = 0; i < c.enemies.length; i++) {
      const e = c.enemies[i];
      if (e.hp <= 0) continue;
      e.block = 0;
      // 페이즈 전환
      if (e.phase2 && !e.phase2Active && e.hp <= e.maxHp * e.phase2.hpPct) {
        e.phase2Active = true; e.pi = 0; e.block += 10;
        ev.push({ t: 'phase', idx: i, text: e.phase2.text });
      }
      const pat = e.phase2Active ? e.phase2.pattern : e.pattern;
      const it = pat[e.pi % pat.length];
      ev.push({ t: 'intentAct', idx: i, kind: it.text || '', atk: !!it.atk, pierce: !!(it.atk && it.atk.pierce) });

      if (it.blk) { e.block += it.blk; ev.push({ t: 'blk', side: 'foe', idx: i, v: it.blk }); }
      for (const s of toArr(it.stSelf)) { e.st[s.key] = (e.st[s.key] || 0) + s.v; ev.push({ t: 'status', side: 'foe', idx: i, key: s.key, v: s.v }); }
      for (const s of toArr(it.stFoe)) {
        run.st[s.key] = (run.st[s.key] || 0) + s.v;
        ev.push({ t: 'status', side: 'me', key: s.key, v: s.v });
      }
      if (it.atk) {
        const hits = it.atk.hits || 1;
        const pierce = !!it.atk.pierce;
        for (let h = 0; h < hits; h++) {
          let dmg = (it.atk.v + e.st.str) * (e.dmgScale || 1);
          if (e.st.weak > 0) dmg *= 0.75;
          if (run.st.curse > 0) dmg *= 1.25;
          dmg = Math.max(1, Math.round(dmg));
          const blocked = pierce ? 0 : Math.min(run.block, dmg);
          if (!pierce) run.block -= blocked;
          const real = dmg - blocked;
          if (real > 0) run.pendingBossNoDmg = false;
          run.hp -= real;
          run.stats.taken += real;
          ev.push({ t: 'dmg', side: 'me', idx: i, v: dmg, blocked: blocked, real: real, pierce: pierce });
          if (run.hp <= 0) {
            run.hp = 0; c.over = true; c.result = 'lose'; ev.push({ t: 'lose' });
            return { ev: ev };
          }
        }
        /* 유물: 가시 갑옷 — 적이 공격할 때마다 반격 4 (방어 무시) */
        if (hasRelic(run, 'thornMail') && e.hp > 0) {
          e.hp -= 4; run.stats.damage += 4; if (e.hp < 0) e.hp = 0;
          ev.push({ t: 'dmg', side: 'foe', idx: i, v: 4, relic: true });
          relicEv(ev, 'thornMail', '가시 반격 4');
          if (e.hp <= 0) { ev.push({ t: 'kill', idx: i }); onKill(run, e, ev); }
        }
      }
      e.pi++;
      // 적 상태 틱
      if (e.st.bleed > 0) {
        const b = e.st.bleed;
        e.hp -= b; run.stats.damage += b;
        ev.push({ t: 'bleedTick', side: 'foe', idx: i, v: b });
        e.st.bleed -= 1;
        if (run.stance === 'blood' && run.hp > 0) {
          const heal = Math.floor(b * 0.6);
          if (heal > 0) {
            const before = run.hp;
            run.hp = Math.min(run.maxHp, run.hp + heal);
            if (run.hp > before) ev.push({ t: 'heal', side: 'me', v: run.hp - before, vamp: true });
          }
        }
        if (e.hp <= 0) { e.hp = 0; ev.push({ t: 'kill', idx: i }); onKill(run, e, ev); }
      }
      if (e.st.mark > 0) e.st.mark -= 1;
      if (e.st.weak > 0) e.st.weak -= 1;
    }

    if (aliveEnemies(run).length === 0) {
      c.over = true; c.result = 'win'; ev.push({ t: 'win' });
      return { ev: ev };
    }
    if (run.hp <= 0) { c.over = true; c.result = 'lose'; ev.push({ t: 'lose' }); return { ev: ev }; }
    c.turn++;
    const startEv = startPlayerTurn(run, false);
    startEv.forEach((x) => ev.push(x));
    return { ev: ev };
  }

  function toArr(x) { return !x ? [] : (Array.isArray(x) ? x : [x]); }

  /* ───────────── 인텐트 정보 (UI 표시용) ───────────── */
  function intentOf(e) {
    if (!e || e.hp <= 0) return null;
    const pat = e.phase2Active ? e.phase2.pattern : e.pattern;
    const it = pat[e.pi % pat.length];
    const out = {
      kind: 'atk', text: it.text || '', atk: 0, rawAtk: 0, hits: 1, blk: 0,
      pierce: !!(it.atk && it.atk.pierce),
      stFoe: toArr(it.stFoe), stSelf: toArr(it.stSelf),
      danger: 0, total: 0
    };
    if (it.blk) { out.kind = 'blk'; out.blk = it.blk; }
    if (out.stFoe.length) out.kind = out.blk ? 'multi' : 'debuff';
    if (out.stSelf.length) out.kind = out.blk ? 'multi' : 'buff';
    if (it.atk) {
      out.kind = (it.blk || out.stFoe.length || out.stSelf.length) ? 'multi' : 'atk';
      let v = (it.atk.v + e.st.str) * (e.dmgScale || 1);
      if (e.st.weak > 0) v *= 0.75;
      out.atk = Math.max(1, Math.round(v));
      out.rawAtk = it.atk.v;
      out.hits = it.atk.hits || 1;
      out.total = out.atk * out.hits;
    }
    out.danger = out.total || 0;
    return out;
  }

  function previewIntents(e) {
    const pat = e.phase2Active ? e.phase2.pattern : e.pattern;
    const out = [];
    for (let i = 0; i < 3; i++) {
      const it = pat[(e.pi + i) % pat.length];
      out.push(it);
    }
    return out;
  }

  /* ───────────── 보상 ───────────── */
  function rollCardReward(run, n, opts) {
    opts = opts || {};
    const pool = [];
    Object.keys(DB.cards).forEach((id) => {
      const d = DB.cards[id];
      if (d.rarity === 'basic') return;
      const stanceOK = d.stance === 'any' || d.stance === run.stance;
      if (!stanceOK) return;
      let weight = d.rarity === 'rare' ? 3 : d.rarity === 'uncommon' ? 9 : 16;
      if (d.stance === run.stance) weight *= 1.5;
      for (let i = 0; i < weight; i++) pool.push(id);
    });
    const picks = [];
    let guard = 0;
    while (picks.length < n && guard++ < 200) {
      const id = run.rng.pick(pool);
      if (picks.indexOf(id) >= 0) continue;
      picks.push(id);
    }
    return picks;
  }

  function rollOrb(run, tier) {
    const r = run.rng.next();
    if (tier === 'boss') return run.rng.chance(0.5) ? 'corrupt' : run.rng.pick(['evolution', 'amplify', 'transmute']);
    let pCorrupt = 0.18, pEvo = 0.30, pAmp = 0.24, pTrans = 0.16;
    if (tier === 'elite') { pCorrupt = 0.28; pEvo = 0.26; pAmp = 0.22; pTrans = 0.16; }
    if (r < pCorrupt) return 'corrupt';
    if (r < pCorrupt + pEvo) return 'evolution';
    if (r < pCorrupt + pEvo + pAmp) return 'amplify';
    if (r < pCorrupt + pEvo + pAmp + pTrans) return 'transmute';
    return 'split';
  }

  function startReward(run, tier) {
    let gold, orbs = [], nCards = 3, relic = null, relic2 = null;
    const D5 = DB.D5;
    if (tier === 'elite') { gold = run.rng.range(30, 42); orbs.push(rollOrb(run, 'elite')); if (run.rng.chance(0.5)) orbs.push(rollOrb(run, 'normal')); relic = randomRelicId(run); }
    else if (tier === 'boss') {
      gold = run.rng.range(65, 85);
      orbs.push(rollOrb(run, 'boss')); orbs.push(rollOrb(run, 'elite'));
      if (D5.bossBonus && D5.bossBonus.orb) orbs.push(D5.bossBonus.orb);
      relic = randomRelicId(run);
      if (D5.bossBonus && D5.bossBonus.extraRelic) relic2 = randomRelicId(run, relic);
    }
    else {
      gold = run.rng.range(14, 22) + run.zone * 2;
      /* 초반 오브 보정 — 첫 전투는 오브 확정 */
      if ((D5.firstBattleOrb && run.stats.fights === 1) || run.rng.chance(0.45)) orbs.push(rollOrb(run, 'normal'));
    }
    if (hasRelic(run, 'greedRing')) gold = Math.round(gold * 1.3);
    run.reward = {
      tier: tier, gold: gold, orbs: orbs, cards: rollCardReward(run, nCards), relic: relic, relic2: relic2,
      goldTaken: false, orbTaken: orbs.map(() => false), cardTaken: false, relicTaken: false, relic2Taken: false, done: false
    };
    run.gold += gold; run.reward.goldTaken = true;
    run.phase = 'reward';
  }

  function takeRewardRelic(run) {
    if (!run.reward || !run.reward.relic || run.reward.relicTaken) return null;
    const def = grantRelic(run, run.reward.relic);
    run.reward.relicTaken = true;
    return def;
  }

  function takeRewardRelic2(run) {
    if (!run.reward || !run.reward.relic2 || run.reward.relic2Taken) return null;
    const def = grantRelic(run, run.reward.relic2);
    run.reward.relic2Taken = true;
    return def;
  }

  function takeRewardCard(run, idx) {
    if (!run.reward || run.reward.cardTaken) return null;
    const id = run.reward.cards[idx];
    if (!id) return null;
    const c = makeCard(id);
    run.deck.push(c);
    run.reward.cardTaken = true;
    return c;
  }

  function takeRewardOrb(run, idx) {
    if (!run.reward) return false;
    const t = run.reward.orbs[idx];
    if (!t || run.reward.orbTaken[idx]) return false;
    run.orbs.push({ type: t, uid: 'o' + (UID++) });
    run.reward.orbTaken[idx] = true;
    return true;
  }

  function skipReward(run) { if (run.reward) run.reward.cardTaken = true; }

  /* ───────────── 오브 크래프팅 ───────────── */
  function findCard(run, uid) {
    return run.deck.find((c) => c.uid === uid) || run.hand.find((c) => c.uid === uid) || null;
  }

  function craft(run, orbIndex, cardUid, option) {
    const orb = run.orbs[orbIndex];
    if (!orb) return { ok: false, reason: '오브가 없다' };
    const card = findCard(run, cardUid);
    if (!card) return { ok: false, reason: '카드가 없다' };
    const m = card.m; const d = cardDef(card);
    const res = { ok: false, ev: [] };

    if (orb.type === 'evolution') {
      const opts = evolutionOptions(card);
      const pick = option || opts[0];
      if (opts.indexOf(pick) < 0) return { ok: false, reason: '이 카드에는 해당 강화를 할 수 없다' };
      if (pick === 'dmg') m.d += 3;
      else if (pick === 'blk') m.b += 3;
      else if (pick === 'cost') m.cost -= 1;
      markUsed(m, 'evolution');
      res.ok = true; res.effect = pick;
    } else if (orb.type === 'amplify') {
      if ((m.ex || []).length >= 2) return { ok: false, reason: '증폭은 카드당 2회까지' };
      const used = m.ex || [];
      const pool = DB.ampExtras.filter((e) => used.indexOf(e.id) < 0);
      const e = run.rng.pick(pool);
      m.ex = used.concat([e.id]);
      markUsed(m, 'amplify');
      res.ok = true; res.effect = e.id; res.name = e.name;
    } else if (orb.type === 'transmute') {
      const pool = DB.affixes.filter((a) => a.id !== m.aff);
      const a = run.rng.pick(pool);
      m.aff = a.id;
      markUsed(m, 'transmute');
      res.ok = true; res.effect = a.id; res.name = a.name;
    } else if (orb.type === 'split') {
      const modded = (m.d || m.b || m.cost || (m.ex || []).length || m.aff || (m.cor || []).length);
      if (!modded) return { ok: false, reason: '개조된 카드만 복제할 수 있다' };
      const copy = cloneCard(card);
      run.deck.push(copy);
      res.ok = true; res.effect = 'split'; res.copy = copy.uid;
    } else if (orb.type === 'corrupt') {
      const pool = DB.boons.slice();
      const two = [];
      for (let k = 0; k < 2 && pool.length; k++) {
        two.push(pool.splice(run.rng.int(pool.length), 1)[0].id);
      }
      const r = run.rng.next();
      let nCurse = 0;
      if (r < 0.35) nCurse = 0;
      else if (r < 0.80) nCurse = 1;
      else nCurse = 2;
      const cs = [];
      const pool2 = DB.curses.slice();
      for (let i = 0; i < nCurse && pool2.length; i++) {
        cs.push(pool2.splice(run.rng.int(pool2.length), 1)[0].id);
      }
      m.cor = two.concat(cs);
      markUsed(m, 'corrupt');
      res.ok = true; res.effect = 'corrupt'; res.boons = two; res.curses = cs;
      res.jackpot = nCurse === 0;
      // 도감 · 연출용 기록
      const rec = {
        uid: card.uid, id: card.id, name: d.name, stance: run.stance,
        text: cardSignature(card), power: cardPower(card),
        boons: two.map((b) => (DB.boons.find((x) => x.id === b) || {}).name),
        curses: cs.map((c) => (DB.curses.find((x) => x.id === c) || {}).name),
        jackpot: res.jackpot, turn: run.stats.cardsPlayed, at: Date.now()
      };
      run.crafted.push(rec);
      run.earned.push('firstCorrupt');
      if (res.jackpot) run.earned.push('jackpot');
      if (res.jackpot && (run.titles || []).indexOf('오브 도박꾼') < 0) run.titles.push('오브 도박꾼');
    }

    if (res.ok) {
      run.orbs.splice(orbIndex, 1);
      run.stats.orbsUsed++;
      if ((m.used || []).length >= 4) run.earned.push('masterCraft');
      res.power = cardPower(card);
      res.text = cardSignature(card);
      res.cardName = d.name;
      /* v4.0 — 카드 상세에 보여줄 개조 이력 (오브별로 무엇이 어떻게 바뀌었는지) */
      const ORB_LABEL = { evolution: '진화', amplify: '증폭', transmute: '변질', split: '분열', corrupt: '타락' };
      let label = '';
      if (orb.type === 'evolution') label = (pickLabel(res.effect) + '');
      else if (orb.type === 'amplify') label = res.name || '';
      else if (orb.type === 'transmute') label = res.name || '';
      else if (orb.type === 'corrupt') {
        const bn = (res.boons || []).map((b) => (DB.boons.find((x) => x.id === b) || {}).name).filter(Boolean);
        const cn = (res.curses || []).map((c) => (DB.curses.find((x) => x.id === c) || {}).name).filter(Boolean);
        label = '대박 ' + bn.join(' · ') + (cn.length ? ' / 부작용 ' + cn.join(' · ') : ' / 부작용 없음');
      } else if (orb.type === 'split') label = '개조 카드 복제';
      const hist = (card.m.hist = card.m.hist || []);
      hist.push({ orb: ORB_LABEL[orb.type] || '오브', label: label, turn: run.stats.turns || 0, power: res.power });
      if (hist.length > 12) hist.splice(0, hist.length - 12);
    }
    return res;
  }

  function pickLabel(effect) {
    if (effect === 'dmg') return '피해 +3';
    if (effect === 'blk') return '방어 +3';
    if (effect === 'cost') return '코스트 -1';
    return effect || '';
  }

  function markUsed(m, t) { m.used = m.used || []; if (m.used.indexOf(t) < 0) m.used.push(t); }

  function evolutionOptions(card) {
    const opts = [];
    if (hasOp(card, 'dmg')) opts.push('dmg');
    if (hasOp(card, 'blk')) opts.push('blk');
    if (cardCost(card) > 0) opts.push('cost');
    if (!opts.length) opts.push('dmg');
    return opts;
  }

  /* ───────────── 휴식 / 대장간 ───────────── */
  function startRest(run) {
    run.phase = 'rest';
    run.rest = { done: false, healed: 0 };
  }
  function restHeal(run) {
    if (!run.rest || run.rest.done) return 0;
    const v = Math.round(run.maxHp * 0.3);
    const before = run.hp;
    run.hp = Math.min(run.maxHp, run.hp + v);
    run.rest.done = true;
    return run.hp - before;
  }

  /* 대장간: 무료 진화의 오브 1개 */
  function restForge(run) {
    if (!run.rest || run.rest.done) return false;
    run.orbs.push({ type: 'evolution', uid: 'o' + (UID++) });
    run.rest.done = true;
    return true;
  }

  /* ───────────── 상점 ───────────── */
  function startShop(run) {
    const cards = rollCardReward(run, 3);
    const price = (id) => {
      const r = DB.cards[id].rarity;
      return squeezeMoney(run, (r === 'rare' ? 105 : r === 'uncommon' ? 68 : 42) + run.rng.range(-6, 6));
    };
    const orbPrice = squeezeMoney(run, 62 + run.rng.range(-6, 6));
    const relicId = randomRelicId(run);
    run.shop = {
      cards: cards.map((id) => ({ id: id, price: price(id), sold: false })),
      orbs: [
        { type: run.rng.pick(['evolution', 'amplify', 'transmute']), price: orbPrice, sold: false },
        { type: 'corrupt', price: orbPrice + 30, sold: false }
      ],
      relic: relicId ? { id: relicId, price: squeezeMoney(run, 88 + run.rng.range(-8, 10)), sold: false } : null,
      remove: { price: squeezeMoney(run, 65), sold: false },
      phase: 'shop'
    };
    run.phase = 'shop';
  }

  function shopBuyRelic(run) {
    const it = run.shop && run.shop.relic;
    if (!it || it.sold) return { ok: false, reason: '품절' };
    if (run.gold < it.price) return { ok: false, reason: '골드 부족' };
    run.gold -= it.price; it.sold = true;
    const def = grantRelic(run, it.id);
    return { ok: true, relic: def };
  }

  function shopBuyCard(run, i) {
    const it = run.shop.cards[i];
    if (!it || it.sold) return { ok: false, reason: '품절' };
    if (run.gold < it.price) return { ok: false, reason: '골드 부족' };
    run.gold -= it.price; it.sold = true;
    const c = makeCard(it.id); run.deck.push(c);
    return { ok: true, card: c };
  }
  function shopBuyOrb(run, i) {
    const it = run.shop.orbs[i];
    if (!it || it.sold) return { ok: false, reason: '품절' };
    if (run.gold < it.price) return { ok: false, reason: '골드 부족' };
    run.gold -= it.price; it.sold = true;
    run.orbs.push({ type: it.type, uid: 'o' + (UID++) });
    return { ok: true, type: it.type };
  }
  function removeCard(run, uid, free) {
    const i = run.deck.findIndex((c) => c.uid === uid);
    if (i < 0) return { ok: false, reason: '카드 없음' };
    if (!free) {
      if (run.shop && run.shop.remove.sold) return { ok: false, reason: '이미 사용' };
      const price = run.shop ? run.shop.remove.price : 65;
      if (run.gold < price) return { ok: false, reason: '골드 부족' };
      run.gold -= price; run.shop.remove.sold = true;
    }
    const [c] = run.deck.splice(i, 1);
    return { ok: true, card: c };
  }

  /* ───────────── 이벤트 ───────────── */
  function startEvent(run) {
    const ev = run.rng.pick(DB.events);
    run.event = { id: ev.id, done: false, rolled: run.rng.next() };
    run.phase = 'event';
    run.currentEvent = ev;
  }

  function eventChoice(run, idx) {
    const ev = run.currentEvent;
    if (!ev) return { ok: false };
    const ch = ev.choices[idx];
    if (!ch) return { ok: false };
    const out = { ok: true, lines: [], orbs: [] };
    const parts = (ch.effect || 'none').split(';');
    for (const p of parts) {
      const [k, v] = p.split(':');
      if (k === 'hpPct') { const d = Math.round(run.maxHp * parseFloat(v)); run.hp = Math.max(1, run.hp - d); out.lines.push('체력 -' + d); }
      else if (k === 'hp') { run.hp = Math.max(1, run.hp - parseInt(v, 10)); out.lines.push('체력 -' + v); }
      else if (k === 'maxHp') { run.maxHp += parseInt(v, 10); run.hp += parseInt(v, 10); out.lines.push('최대 체력 +' + v); }
      else if (k === 'gold') { const d = parseInt(v, 10); run.gold = Math.max(0, run.gold + d); out.lines.push((d > 0 ? '골드 +' : '골드 ') + d); }
      else if (k === 'orb') { run.orbs.push({ type: v, uid: 'o' + (UID++) }); out.orbs.push(v); out.lines.push(DB.orbs[v].name + ' 획득'); }
      else if (k === 'relic') {
        const rid = (v && DB.relics[v]) ? v : randomRelicId(run);
        if (rid) {
          const def = grantRelic(run, rid);
          out.relics = out.relics || []; out.relics.push(rid);
          out.lines.push('유물 획득: ' + (def ? def.name : DB.relics[rid].name));
        } else { run.gold += 30; out.lines.push('유물 대신 골드 +30'); }
      }
      else if (k === 'removeRandom') {
        if (run.deck.length > 3) {
          const i = run.rng.int(run.deck.length);
          const c = run.deck.splice(i, 1)[0];
          out.lines.push('카드 제거: ' + DB.cards[c.id].name);
        }
      }
    }
    run.event.done = true;
    return out;
  }

  /* ───────────── 지도 진행 ───────────── */
  function chooseNode(run, idx) {
    const row = run.map.rows[run.row];
    if (!row || !row[idx]) return { ok: false };
    run.node = idx;
    const node = row[idx];
    node.done = true;
    const act = run.map.act;
    if (node.t === 'battle' || node.t === 'elite' || node.t === 'boss') {
      let keys = [];
      if (node.t === 'boss') keys = [DB.actDefs[act - 1].boss];
      else if (node.t === 'elite') keys = [DB.actDefs[act - 1].elite];
      else {
        const pool = DB.actDefs[act - 1].pool;
        const n = run.rng.chance(0.45) ? 2 : 1;
        for (let i = 0; i < n; i++) keys.push(run.rng.pick(pool));
        if (n === 1 && run.act >= 2 && run.rng.chance(0.35)) keys.push(run.rng.pick(pool));
      }
      run.combatTier = node.t;
      startCombat(run, keys);
      run.phase = 'battle';
      return { ok: true, kind: node.t };
    }
    if (node.t === 'rest') { startRest(run); return { ok: true, kind: 'rest' }; }
    if (node.t === 'shop') { startShop(run); return { ok: true, kind: 'shop' }; }
    if (node.t === 'event') { startEvent(run); return { ok: true, kind: 'event' }; }
    return { ok: false };
  }

  function advanceRow(run) {
    run.row++;
    if (run.row >= run.map.rows.length) run.row = run.map.rows.length - 1;
    run.node = 0;
    run.phase = 'map';
  }

  /* 전투 승리 후 호출 */
  function finishCombat(run) {
    const tier = run.combatTier || 'normal';
    const wasBoss = tier === 'boss';
    const noDmg = run.pendingBossNoDmg;
    const ev = [];
    /* 유물: 재생의 성물 — 전투 승리 시 최대 체력의 8% 회복 */
    if (hasRelic(run, 'regenIdol')) {
      const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.08));
      if (run.hp > before) ev.push({ t: 'heal', side: 'me', v: run.hp - before, relic: true });
      relicEv(ev, 'regenIdol', '전투 승리 — 체력 +' + (run.hp - before));
    }
    /* 방 클리어 표시 */
    const tile = curTile(run);
    if (tile && !tile.cleared) { tile.cleared = true; if (run.dungeon) run.dungeon.roomsCleared++; }
    const zone = run.zone || (run.map ? run.map.act : 1);
    if (wasBoss) {
      run.stats.bosses++;
      if (zone === 1) run.earned.push('boss1');
      if (zone === 2) run.earned.push('boss2');
      if (zone === 3) { run.earned.push('boss3'); if (run.titles.indexOf('심연의 주인') < 0) run.titles.push('심연의 주인'); }
      if (zone >= 3) { run.earned.push('firstClear'); }
      if (zone >= 8) { run.earned.push('abyss5'); }
      if (zone >= 13) run.earned.push('abyss10');
      if (noDmg) run.earned.push('noDamageBoss');
      ev.push({ t: 'bossSlain', act: zone });
    }
    run.topCards = topCards(run, 3);
    startReward(run, tier);
    run.afterCombat = { wasBoss: wasBoss, tier: tier };
    if (wasBoss) run.phase = 'reward';
    return ev;
  }

  function topCards(run, n) {
    const arr = run.deck.map((c) => ({ uid: c.uid, name: DB.cards[c.id].name, power: cardPower(c), text: cardSignature(c), corrupt: (c.m.cor || []).length > 0, mods: (c.m.used || []).length }));
    arr.sort((a, b) => b.power - a.power);
    return arr.slice(0, n);
  }

  /* 보상 화면 종료 → 다음 단계 (v5: 보상 후 던전 복귀, 보스는 구역 클리어·귀환) */
  function closeReward(run) {
    const after = run.afterCombat || {};
    if (after.wasBoss && run.dungeon) {
      bossExtract(run);
      return { next: 'extracted', boss: true };
    }
    if (after.wasBoss) {
      if (run.zone >= 3) { run.phase = 'endless_choice'; return { choice: true }; }
      genActMap(run, run.map.act + 1);
      run.phase = 'map';
      return { next: 'map' };
    }
    run.phase = 'map';
    return { next: 'map' };
  }

  function nextAct(run) {
    if (run.map.act >= 3) {
      run.phase = 'endless_choice';
      return;
    }
    genActMap(run, run.map.act + 1);
    run.phase = 'map';
  }

  function endlessStep(run) {
    run.endless.on = true;
    run.endless.depth++;
    // 심연 진입 정비: 최대 체력의 35% 회복 (승리의 보상)
    run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.35));
    const pool = [];
    DB.actDefs.forEach((a) => a.pool.forEach((p) => pool.push(p)));
    pool.push('abyssEcho');
    let keys;
    const d = run.endless.depth;
    if (d % 5 === 0) keys = [run.rng.pick(['warden', 'constellation', 'abyssLord'])];
    else if (d % 3 === 0) keys = [run.rng.pick(['eliteHunter', 'twinEnd', 'eliteJudge'])];
    else { keys = [run.rng.pick(pool)]; if (run.rng.chance(0.5)) keys.push(run.rng.pick(pool)); }
    run.combatTier = d % 5 === 0 ? 'boss' : (d % 3 === 0 ? 'elite' : 'normal');
    startCombat(run, keys);
    run.phase = 'battle';
    if (d > (run.endless.best || 0)) run.endless.best = d;
    return d;
  }

  function winRun(run) {
    run.phase = 'victory';
    run.earned.push('firstClear');
  } 

  /* ───────────── 유틸 ───────────── */
  function deckSorted(run) {
    return run.deck.slice().sort((a, b) => {
      const ra = DB.cards[a.id].rarity, rb = DB.cards[b.id].rarity;
      return 0;
    });
  }

  root.Engine = {
    RNG, createRun, genActMap, genDungeon, startCombat, playCard, endTurn, drawCards,
    cardCost, cardPower, cardSignature, describe: DB.describe,
    playable, needsTarget, aliveEnemies, intentOf, previewIntents, previewDamage,
    startReward, takeRewardCard, takeRewardOrb, takeRewardRelic, takeRewardRelic2, skipReward, closeReward,
    craft, evolutionOptions, makeCard, cloneCard, findCard,
    startRest, restHeal, restForge, startShop, shopBuyCard, shopBuyOrb, shopBuyRelic, removeCard,
    startEvent, eventChoice, chooseNode, advanceRow, finishCombat, topCards,
    nextAct, endlessStep, winRun, currentNode,
    hasRelic, grantRelic, randomRelicId,
    buildOps, blankStatus, isAttack,
    /* v5.0 */
    moveDungeon, canMoveTile, tileAt, curTile, threatLv, threatInfo, revealAround, gridNeighbors,
    startAltar, altarTake, leaveRoom, exitChoice, extractRun, bossExtract, markDeath,
    isModified, cardLoadoutCost, relicLoadoutCost, loadoutCost, applyExtraction, isQteCard
  };
})(typeof window !== 'undefined' ? window : globalThis);
