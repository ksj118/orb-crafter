/* 오브 크래프터 — 자동 플레이 봇 (v5.0 · 5×5 던전 탐험 + 탈출 + 창고 출격 코스트)
 * smart : 방어 계산 + 오브 시너지 + 처치각 + BFS 길찾기 + 탈출/보스 판단 + QTE 기대값
 * random: 무지성 (무작위 이동·무작위 카드·무작위 선택) */
(function (root) {
  'use strict';
  const E = root.Engine, DB = root.DB;

  function aliveE(run) { return E.aliveEnemies(run); }

  function threatOf(run) {
    const a = aliveE(run);
    let t = 0;
    a.forEach((e) => { const it = E.intentOf(e); if (it && it.total) t += it.total; });
    return t;
  }

  /* 카드의 대략적 가치 (덱 평가 / 보상 선택용) */
  function cardValue(card, run) {
    const ops = E.buildOps(card);
    const stance = run.stance;
    let v = 0;
    for (const o of ops) {
      if (o.op === 'dmg') {
        v += o.v * (o.hits || 1) * (o.all ? 1.5 : 1) * 0.95;
        if (o.resScale) v += 5;
      } else if (o.op === 'blk') v += Math.max(0, o.v) * 0.72;
      else if (o.op === 'draw') v += o.v * 5;
      else if (o.op === 'eng') v += o.v * 5.5;
      else if (o.op === 'heal') v += o.v * 1.1;
      else if (o.op === 'hpx') v -= o.v * 1.6;
      else if (o.op === 'st') {
        if (o.key === 'bleed') v += o.v * 2.6;
        else if (o.key === 'mark') v += o.v * (stance === 'iron' ? 4.2 : 2.4);
        else if (o.key === 'res') v += o.v * (stance === 'star' ? 7 : 4.5);
        else if (o.key === 'str') v += o.v * 7;
        else v += o.v * 1.0;
      } else if (o.op === 'charge') v += o.v * 4;
      else if (o.op === 'nextEng') v += o.v * 3.5;
    }
    const m = card.m || {};
    if (m.aff === 'duel') v += 6;
    if ((m.cor || []).length) v += 6;
    const cost = E.cardCost(card);
    v = v - cost * 2.2;
    return Math.max(0.5, v);
  }

  /* 그 순간의 최선 카드 점수 */
  function playScore(run, card) {
    const ops = E.buildOps(card);
    const stance = run.stance;
    const a = aliveE(run);
    const threat = threatOf(run);
    const need = Math.max(0, threat - run.block);
    let s = 0;
    let dmgOut = 0;
    const lowHp = run.hp < run.maxHp * 0.35;
    for (const o of ops) {
      if (o.op === 'dmg') {
        let base = o.v;
        if (o.resScale) base += run.st.res * o.resScale;
        let d = base * (o.hits || 1);
        if (run.stance === 'blood') d += 3;
        if (o.all) d *= a.length;
        if (run.st.str) d += run.st.str * (o.hits || 1) * (o.all ? a.length : 1);
        if (run.stance === 'blood' && run.hp <= run.maxHp * 0.5) d *= 1.35;
        if (run.charge > 1) d *= run.charge;
        dmgOut += d;
        s += d;
        const tgts = o.all ? a : a.slice(0, 1);
        tgts.forEach((t) => { if (t.st.thorns > 0) s -= t.st.thorns * (o.hits || 1) * 1.15; });
      } else if (o.op === 'blk') {
        const v = Math.max(0, o.v);
        const lethal = threat >= run.hp;
        s += v * (lethal ? 5.0 : need > 0 ? 2.4 : 0.25);
        if (need > 0 && v >= need) s += 8;
      } else if (o.op === 'draw') s += o.v * 5;
      else if (o.op === 'eng') s += o.v * 5.5;
      else if (o.op === 'heal') s += o.v * (lowHp ? 2.4 : 0.9);
      else if (o.op === 'hpx') s -= o.v * (lowHp ? 5 : 1.5);
      else if (o.op === 'st') {
        if (o.key === 'bleed') s += o.v * 3.0;
        else if (o.key === 'mark') s += o.v * (stance === 'iron' ? 4.6 : 2.6);
        else if (o.key === 'res') s += o.v * (stance === 'star' ? 6.5 : 4);
        else if (o.key === 'str') s += o.v * 7;
        else if (o.key === 'weak') s += o.v * 2.5;
      } else if (o.op === 'charge') s += o.v * 5;
      else if (o.op === 'nextEng') s += o.v * 3.5;
    }
    if (dmgOut > 0) {
      const weakest = a.slice().sort((x, y) => x.hp - y.hp)[0];
      if (weakest && dmgOut >= weakest.hp + weakest.block) s += 22;
      s += Math.min(dmgOut, threat) * 0.15;
    }
    const cost = E.cardCost(card);
    s -= cost * 1.2;
    return s;
  }

  function bestTarget(run, card) {
    const a = aliveE(run);
    if (!a.length) return null;
    const ops = E.buildOps(card);
    let base = 0;
    ops.forEach((o) => { if (o.op === 'dmg' && !o.all) base += o.v * (o.hits || 1); });
    const killable = a.filter((e) => e.hp <= base);
    if (killable.length) return run.combat.enemies.indexOf(killable[0]);
    const marked = a.filter((e) => e.st.mark > 0);
    if (run.stance === 'iron' && marked.length) return run.combat.enemies.indexOf(marked[0]);
    let best = a[0], bestT = -1;
    a.forEach((e) => { const it = E.intentOf(e); const t = it ? it.total : 0; if (t > bestT) { bestT = t; best = e; } });
    return run.combat.enemies.indexOf(best);
  }

  /* smart 봇은 QTE 기대값(성공 확률 × 보너스/페널티)으로 판정한다 */
  function qteOpt(run, smart) {
    if (!smart) return undefined;
    const ch = (DB.D5.qte && DB.D5.qte.smartChance) || 0.6;
    return { qte: run.rng.chance(ch) ? 'perfect' : 'fail' };
  }

  function playTurnSmart(run) {
    let guard = 0;
    while (guard++ < 40) {
      const playable = [];
      run.hand.forEach((c, i) => { if (E.playable(run, c)) playable.push(i); });
      if (!playable.length) break;
      let bestI = -1, bestS = -1;
      for (const i of playable) {
        const s = playScore(run, run.hand[i]);
        if (s > bestS) { bestS = s; bestI = i; }
      }
      if (bestI < 0 || bestS < 1) break;
      const card = run.hand[bestI];
      let tgt = null;
      if (E.needsTarget(card)) {
        tgt = bestTarget(run, card);
        if (tgt === null) break;
      }
      const r = E.playCard(run, bestI, tgt, qteOpt(run, true));
      if (!r.ok) break;
      if (run.combat.over) break;
    }
    if (!run.combat.over) E.endTurn(run);
  }

  function playTurnRandom(run, rng) {
    let guard = 0;
    while (guard++ < 40) {
      const playable = [];
      run.hand.forEach((c, i) => { if (E.playable(run, c)) playable.push(i); });
      if (!playable.length) break;
      if (rng.chance(0.12)) break;
      const i = rng.pick(playable);
      const card = run.hand[i];
      let tgt = null;
      if (E.needsTarget(card)) {
        const a = aliveE(run);
        if (!a.length) break;
        tgt = run.combat.enemies.indexOf(rng.pick(a));
      }
      const r = E.playCard(run, i, tgt);
      if (!r.ok) break;
      if (run.combat.over) break;
    }
    if (!run.combat.over) E.endTurn(run);
  }

  /* 오브 사용 */
  function useOrbsSmart(run) {
    let guard = 0;
    while (run.orbs.length && guard++ < 30) {
      const orb = run.orbs[0];
      let card = null, option = null;
      const attacks = run.deck.filter((c) => E.isAttack(c));
      const bestAtk = attacks.slice().sort((a, b) => E.cardPower(b) - E.cardPower(a))[0];
      if (orb.type === 'evolution') {
        card = bestAtk || run.deck[0];
        if (!card) break;
        const opts = E.evolutionOptions(card);
        option = opts.indexOf('cost') >= 0 && E.cardCost(card) >= 2 ? 'cost' : opts[0];
      } else if (orb.type === 'amplify') {
        card = attacks.filter((c) => (c.m.ex || []).length < 2).sort((a, b) => E.cardPower(b) - E.cardPower(a))[0] || run.deck[0];
        if (!card) break;
      } else if (orb.type === 'transmute' || orb.type === 'corrupt') {
        card = bestAtk || run.deck[0];
        if (!card) break;
      } else if (orb.type === 'split') {
        const modded = run.deck.filter((c) => { const m = c.m; return m.d || m.b || m.cost || (m.ex || []).length || m.aff || (m.cor || []).length; });
        if (!modded.length) break;
        card = modded.sort((a, b) => E.cardPower(b) - E.cardPower(a))[0];
      }
      const r = E.craft(run, 0, card.uid, option);
      if (!r.ok) {
        run.orbs.push(run.orbs.shift());
        if (run.orbs.length === 1) break;
        continue;
      }
      if (r.effect === 'corrupt') { run._jpot = (run._jpot || 0) + (r.jackpot ? 1 : 0); run._corrupts = (run._corrupts || 0) + 1; }
    }
  }

  function useOrbsRandom(run, rng) {
    let guard = 0;
    while (run.orbs.length && guard++ < 20) {
      const orb = run.orbs[0];
      const card = rng.pick(run.deck);
      if (!card) break;
      const opts = orb.type === 'evolution' ? E.evolutionOptions(card) : [null];
      const r = E.craft(run, 0, card.uid, rng.pick(opts));
      if (!r.ok) {
        run.orbs.push(run.orbs.shift());
        if (run.orbs.length === 1 && !r.ok) break;
        continue;
      }
      if (r.effect === 'corrupt') { run._jpot = (run._jpot || 0) + (r.jackpot ? 1 : 0); run._corrupts = (run._corrupts || 0) + 1; }
    }
  }

  /* 보상 선택 */
  function takeRewards(run, rng, smart) {
    if (!run.reward) return;
    if (run.reward.relic && !run.reward.relicTaken) E.takeRewardRelic(run);
    if (run.reward.relic2 && !run.reward.relic2Taken) E.takeRewardRelic2(run);
    for (let i = 0; i < run.reward.orbs.length; i++) E.takeRewardOrb(run, i);
    if (smart) {
      let best = -1, bestV = 0;
      run.reward.cards.forEach((id, i) => {
        const c = E.makeCard(id);
        const v = cardValue(c, run);
        if (v > bestV) { bestV = v; best = i; }
      });
      const avg = run.deck.reduce((acc, c) => acc + cardValue(c, run), 0) / Math.max(1, run.deck.length);
      const deckBonus = run.deck.length > 16 ? -2.5 : 0;
      const need = avg * 1.12 + deckBonus;
      if (best >= 0 && bestV > need) E.takeRewardCard(run, best);
      else E.skipReward(run);
    } else {
      if (rng.chance(0.6)) E.takeRewardCard(run, rng.int(run.reward.cards.length));
    }
    if (smart) useOrbsSmart(run); else useOrbsRandom(run, rng);
    E.closeReward(run);
  }

  function doShop(run, rng, smart) {
    if (!smart) {
      if (run.shop.cards.length) E.shopBuyCard(run, rng.int(run.shop.cards.length));
      if (run.shop.orbs.length) E.shopBuyOrb(run, rng.int(run.shop.orbs.length));
      if (run.shop.relic && !run.shop.relic.sold && rng.chance(0.5)) E.shopBuyRelic(run);
    } else {
      if (run.shop.relic && !run.shop.relic.sold && run.gold >= run.shop.relic.price) E.shopBuyRelic(run);
      if (run.gold >= 100) E.shopBuyOrb(run, 1);
      if (run.gold >= 75) E.shopBuyOrb(run, 0);
      const cheapest = run.deck.filter((c) => DB.cards[c.id].rarity === 'basic');
      if (run.gold >= 65 && run.deck.length > 12 && cheapest.length) E.removeCard(run, cheapest[0].uid, false);
      if (run.gold >= 120) {
        let bestI = -1, bestV = 0;
        run.shop.cards.forEach((it, i) => { if (!it.sold) { const v = cardValue(E.makeCard(it.id), run); if (v > bestV) { bestV = v; bestI = i; } } });
        if (bestI >= 0) E.shopBuyCard(run, bestI);
      }
    }
    useOrbsSmart(run);
    E.leaveRoom(run);
  }

  function doEvent(run, rng, smart) {
    const evt = run.currentEvent;
    let idx = 0;
    if (smart) {
      let bestS = -1e9;
      evt.choices.forEach((ch, i) => {
        let s = 0;
        const eff = ch.effect || '';
        if (eff.indexOf('relic') >= 0) s += 13;
        if (eff.indexOf('orb:corrupt') >= 0) s += 14;
        if (eff.indexOf('orb:') >= 0) s += 9;
        if (eff.indexOf('hpPct:-') >= 0) s -= 18 * (1 - run.hp / run.maxHp) + 6;
        if (eff.indexOf('hp:-') >= 0) s -= 4;
        if (eff.indexOf('maxHp') >= 0) s += 8;
        if (eff.indexOf('gold:') >= 0) s += 3;
        if (eff.indexOf('removeRandom') >= 0) s += run.deck.length > 13 ? 7 : 1;
        if (ch.req && ch.req.indexOf('gold:') === 0) {
          const need = parseInt(ch.req.split(':')[1], 10);
          if (run.gold < need) s -= 100;
        }
        if (run.hp < run.maxHp * 0.35 && (eff.indexOf('hp:') >= 0 || eff.indexOf('hpPct:-') >= 0)) s -= 30;
        if (s > bestS) { bestS = s; idx = i; }
      });
    } else {
      idx = rng.int(evt.choices.length);
    }
    E.eventChoice(run, idx);
    if (smart) useOrbsSmart(run);
    E.leaveRoom(run);
  }

  const ORB_PREF = { corrupt: 5.0, evolution: 4.5, amplify: 4.2, transmute: 3.4, split: 3.0 };
  function doAltar(run, rng, smart) {
    if (!run.altar) { E.leaveRoom(run); return; }
    let idx = 0;
    if (smart) {
      let best = -1;
      run.altar.options.forEach((t, i) => { const v = ORB_PREF[t] || 3; if (v > best) { best = v; idx = i; } });
      if (run.hp < run.maxHp * 0.4 && run.altar.options.indexOf('evolution') >= 0) idx = run.altar.options.indexOf('evolution');
    } else idx = rng.int(run.altar.options.length);
    E.altarTake(run, idx);
    if (smart) useOrbsSmart(run);
    E.leaveRoom(run);
  }

  /* ───────────── v5.0 던전 이동 계획 (BFS · 시야 안에서만) ───────────── */
  function bfsStep(run, goalFn) {
    const d = run.dungeon, S = d.size;
    const start = d.pos.y * S + d.pos.x;
    const prev = {}; prev[start] = -1;
    const q = [start]; let goal = -1;
    while (q.length) {
      const c = q.shift();
      if (c !== start && goalFn(c)) { goal = c; break; }
      const ns = E.gridNeighbors(c, S);
      for (let k = 0; k < ns.length; k++) {
        const j = ns[k];
        const t = d.tiles[j];
        if (t.t === 'wall' || !t.seen || prev[j] !== undefined) continue;
        prev[j] = c; q.push(j);
      }
    }
    if (goal < 0) return null;
    let cur = goal;
    while (prev[cur] !== start && prev[cur] !== -1) cur = prev[cur];
    return cur;
  }

  function hasUnseenNeighbor(d, i) {
    const ns = E.gridNeighbors(i, d.size);
    for (let k = 0; k < ns.length; k++) if (!d.tiles[ns[k]].seen) return true;
    return false;
  }

  /* smart 봇의 목표 판단 */
  function smartGoal(run) {
    const d = run.dungeon, S = d.size, B = DB.D5.bot;
    const hpPct = run.hp / run.maxHp;
    const ti = E.threatInfo(run);
    const cleared = d.roomsCleared;
    const bossT = d.tiles[d.boss], exitT = d.tiles[d.exit];
    const wantExtract = hpPct <= B.exitHp || ti.lv >= B.exitThreatLv;
    const canBoss = hpPct >= B.bossHp && cleared >= B.bossRooms && ti.lv <= B.bossMaxThreatLv;

    if (wantExtract) {
      if (exitT.seen) return { target: d.exit, mode: 'exit' };
    } else if (canBoss && bossT.seen) {
      return { target: d.boss, mode: 'boss' };
    }

    /* 보이는 미방문 방 점수 */
    let best = -1, bestS = 0;
    for (let i = 0; i < d.tiles.length; i++) {
      const t = d.tiles[i];
      if (!t.seen || t.visited || t.t === 'wall' || t.t === 'start' || t.t === 'exit' || t.t === 'boss') continue;
      let s = 0;
      if (t.t === 'altar') s = 30;
      else if (t.t === 'shop') s = run.gold >= 55 ? 15 : 6;
      else if (t.t === 'event') s = 9;
      else if (t.t === 'elite') s = hpPct >= B.eliteHp ? 12 : 0;
      else if (t.t === 'battle') s = hpPct > 0.45 ? 7 : 0;
      /* 보스 준비가 끝났으면 방을 더 돌지 않는다 */
      if (canBoss && s > 0 && t.t !== 'altar' && t.t !== 'shop') s = 0;
      if (ti.lv >= B.exitThreatLv - 2 && t.t === 'battle') s = Math.min(s, 3);
      if (s > bestS) { bestS = s; best = i; }
    }
    if (best >= 0) return { target: best, mode: 'room' };

    /* 앞이 안 보이면 개척 — 보스가 목표면 보스 쪽으로 치우치게 */
    const start = d.pos.y * S + d.pos.x;
    const bx = d.boss % S, by = Math.floor(d.boss / S);
    let fBest = -1, fScore = 1e9;
    const seenDist = bfsDist(run);
    for (let i = 0; i < d.tiles.length; i++) {
      const t = d.tiles[i];
      if (!t.seen || t.t === 'wall' || seenDist[i] === undefined) continue;
      if (!hasUnseenNeighbor(d, i)) continue;
      const bias = canBoss ? 0.7 * (Math.abs(t.x - bx) + Math.abs(t.y - by)) : 0;
      const sc = seenDist[i] + bias;
      if (sc < fScore) { fScore = sc; fBest = i; }
    }
    if (fBest >= 0) return { target: fBest, mode: 'frontier' };
    /* 맵을 다 봤다 — 남은 선택: 보스 or 탈출 */
    if (hpPct >= B.bossHp && ti.lv <= B.bossMaxThreatLv) return { target: d.boss, mode: 'boss' };
    return { target: d.exit, mode: 'exit' };
  }

  function bfsDist(run) {
    const d = run.dungeon, S = d.size;
    const start = d.pos.y * S + d.pos.x;
    const dist = {}; dist[start] = 0; const q = [start];
    while (q.length) {
      const c = q.shift();
      E.gridNeighbors(c, S).forEach((j) => {
        const t = d.tiles[j];
        if (t.t === 'wall' || !t.seen || dist[j] !== undefined) return;
        dist[j] = dist[c] + 1; q.push(j);
      });
    }
    return dist;
  }

  function smartMove(run) {
    const d = run.dungeon;
    if (!d) { E.leaveRoom(run); return; }
    const g = smartGoal(run);
    let next = null;
    if (g && g.target >= 0 && g.target !== d.pos.y * d.size + d.pos.x) {
      next = bfsStep(run, (i) => i === g.target);
    }
    if (next === null) {
      /* 목표 경로가 막혔으면 아무 개척 가능 칸으로 */
      next = bfsStep(run, (i) => hasUnseenNeighbor(d, i));
    }
    if (next === null) {
      /* 갈 곳이 없다: 인접 아무 곳이나 */
      const ns = E.gridNeighbors(d.pos.y * d.size + d.pos.x, d.size).filter((j) => d.tiles[j].t !== 'wall');
      next = ns.length ? ns[0] : null;
    }
    if (next === null) return;
    const t = d.tiles[next];
    E.moveDungeon(run, t.x, t.y);
  }

  function randomMove(run, rng) {
    const d = run.dungeon, S = d.size;
    const ns = E.gridNeighbors(d.pos.y * S + d.pos.x, S).filter((j) => d.tiles[j].t !== 'wall');
    if (!ns.length) return;
    const j = rng.pick(ns);
    const t = d.tiles[j];
    E.moveDungeon(run, t.x, t.y);
  }

  /* 한 판 (v5.0) — zone 하나에 출격해서 보스 클리어 / 탈출 / 사망 */
  function runOne(seed, stance, opts) {
    opts = opts || {};
    const smart = opts.smart !== false;
    const zone = Math.max(1, opts.zone | 0 || 1);
    const rng = new E.RNG((seed ^ 0x5bf03635) >>> 0);
    const run = E.createRun(seed, stance, { zone: zone, loadout: opts.loadout || null });
    run._jpot = 0; run._corrupts = 0;
    let guard = 0;
    let deathTier = null, deathEnemies = [];
    let bossClear = false, extracted = false, reason = null;

    while (guard++ < 5000) {
      const ph = run.phase;
      if (ph === 'map') {
        if (smart) useOrbsSmart(run);
        if (smart) smartMove(run); else randomMove(run, rng);
        if (run.phase === 'map' && ++guard > 4000) break;
      } else if (ph === 'battle') {
        let tguard = 0;
        while (!run.combat.over && tguard++ < 300) {
          if (smart) playTurnSmart(run); else playTurnRandom(run, rng);
          if (!run.combat.over && run.combat.turn > 60) break;
        }
        if (run.combat.result === 'win') {
          E.finishCombat(run);
        } else {
          deathTier = run.combatTier; deathEnemies = run.combat.enemies.map((e) => e.name);
          E.markDeath(run);
          break;
        }
      } else if (ph === 'reward') {
        takeRewards(run, rng, smart);
      } else if (ph === 'altar') {
        doAltar(run, rng, smart);
      } else if (ph === 'shop') {
        doShop(run, rng, smart);
      } else if (ph === 'event') {
        doEvent(run, rng, smart);
      } else if (ph === 'exit') {
        if (smart) {
          const B = DB.D5.bot, ti = E.threatInfo(run), hpPct = run.hp / run.maxHp;
          const wantExtract = hpPct <= B.exitHp || ti.lv >= B.exitThreatLv || run.dungeon.roomsCleared >= 16;
          E.exitChoice(run, wantExtract);
        } else {
          E.exitChoice(run, rng.chance(0.5));
        }
        if (run.phase === 'extracted') {
          extracted = true; reason = run.extract ? run.extract.reason : 'exit';
          bossClear = reason === 'boss';
          break;
        }
      } else if (ph === 'extracted') {
        extracted = true; reason = run.extract ? run.extract.reason : null; bossClear = reason === 'boss';
        break;
      } else if (ph === 'dead') {
        break;
      } else if (ph === 'endless_choice' || ph === 'victory') {
        break;
      } else {
        break;
      }
    }

    const d = run.dungeon || {};
    const ti = E.threatInfo(run);
    return {
      win: bossClear, extracted: extracted, bossClear: bossClear, dead: run.phase === 'dead',
      reason: reason, zone: zone, stance: stance, hp: run.hp, maxHp: run.maxHp,
      threat: d.threat || 0, threatLv: ti.lv, moves: d.moves || 0, cleared: d.roomsCleared || 0,
      roomsTotal: d.roomsTotal || 0,
      depth: Math.max(0, zone - 3),
      kills: run.stats.kills, turns: run.stats.cardsPlayed,
      deck: run.deck, relics: (run.relics || []).slice(), relicCount: (run.relics || []).length,
      corrupts: run._corrupts || 0, jackpots: run._jpot || 0, crafted: run.crafted,
      extract: run.extract || null, lost: run.lost || null,
      deathTier: deathTier, deathEnemies: deathEnemies,
      stats: run.stats
    };
  }

  /* ───────────── 창고(스태시) 시뮬레이션 헬퍼 ───────────── */
  const RELIC_VAL = { common: 18, uncommon: 26, rare: 36 };
  function newWarehouse() { return { cards: [], relics: [], unlocked: 1 }; }

  /* farmRuns 판을 돌려 귀환한 전리품만 창고에 쌓는다 (사망 시 출격 편성만 소실) */
  function buildStash(stance, farmRuns, opts) {
    opts = opts || {};
    const wh = newWarehouse();
    for (let i = 0; i < farmRuns; i++) {
      const seed = 700001 + i * 6151 + (opts.seedOffset || 0);
      const r = runOne(seed, stance, { smart: true, zone: opts.zone || 1 });
      if (r.extracted && r.extract) {
        E.applyExtraction(wh, { extract: r.extract });
      }
    }
    return wh;
  }

  /* 코스트 상한 안에서 최고 가치의 카드·유물을 그리디로 채운다 ("풀세팅") */
  function pickLoadout(wh, cap) {
    const items = [];
    (wh.cards || []).forEach((c) => {
      const baseCost = E.cardLoadoutCost(c, 0);
      const val = E.cardPower(c) + (E.isModified(c) ? 6 : 0);
      items.push({ kind: 'card', c: c, base: baseCost, val: val, id: c.uid, cardId: c.id });
    });
    (wh.relics || []).forEach((id) => {
      const def = DB.relics[id]; if (!def) return;
      items.push({ kind: 'relic', id: id, base: E.relicLoadoutCost(id), val: RELIC_VAL[def.tier] || 13 });
    });
    items.sort((a, b) => (b.val / Math.max(1, b.base)) - (a.val / Math.max(1, a.base)) || b.val - a.val);
    let used = 0;
    const out = { cards: [], relics: [] };
    const dup = {};
    items.forEach((it) => {
      const cost = it.kind === 'card' ? (it.base + (dup[it.cardId] || 0)) : it.base;
      if (used + cost > cap) return;
      used += cost;
      if (it.kind === 'card') { dup[it.cardId] = (dup[it.cardId] || 0) + 1; out.cards.push({ uid: it.c.id, id: it.c.id, m: JSON.parse(JSON.stringify(it.c.m || {})) }); }
      else out.relics.push(it.id);
    });
    return out;
  }

  root.Bot = {
    runOne, playTurnSmart, playTurnRandom, cardValue, playScore, useOrbsSmart, useOrbsRandom,
    smartMove, randomMove, smartGoal, buildStash, pickLoadout, newWarehouse
  };
})(window);
