/* 오브 크래프터 — 자동 플레이 봇 v6.0
 * 8구역 테마 · 혈기/과열/탄환/공명 체인 · 껍질/반격/서포터 · 오브 각성 · 대장간
 * smart : 전술 봇 (자원 운용 + 껍질 파쇄 + 반격 회피 + 서포터 우선 + QTE 기대값)
 * random: 무지성 (무작위 이동·카드·선택)
 */
(function (root) {
  'use strict';
  const E = root.Engine, DB = root.DB;

  function aliveE(run) { return E.aliveEnemies(run); }
  function threatOf(run) {
    let t = 0;
    aliveE(run).forEach((e) => { const it = E.intentOf(e); if (it && it.total) t += it.total; });
    return t;
  }
  function modsOf(card) { return ((card.m && card.m.used) || []).length; }

  /* 카드 가치 (덱 평가 · 보상 선택) */
  function cardValue(card, run) {
    const ops = E.buildOps(card);
    const stance = run ? run.stance : 'blood';
    let v = 0;
    for (const o of ops) {
      if (o.op === 'dmg') {
        v += (o.v + (o.modScale ? modsOf(card) * o.modScale : 0)) * (o.hits || 1) * (o.all ? 1.5 : 1) * 0.95;
        if (o.resScale) v += 5;
        if (o.bloodScale) v += 6;
        if (o.chainScale) v += 5;
        if (o.ammoAll) v += 8;
      } else if (o.op === 'blk') v += Math.max(0, o.v) * 0.72;
      else if (o.op === 'draw') v += o.v * 5;
      else if (o.op === 'eng') v += o.v * 5.5;
      else if (o.op === 'heal') v += o.v * 1.1;
      else if (o.op === 'hpx') v -= o.v * 1.6;
      else if (o.op === 'ammo') v += o.v * 3.4;
      else if (o.op === 'heat') v += o.v > 0 ? 1.2 : -o.v * 0.16;
      else if (o.op === 'blood') v += o.v * 2.4;
      else if (o.op === 'st') {
        if (o.key === 'bleed') v += o.v * 2.6;
        else if (o.key === 'mark') v += o.v * (stance === 'iron' ? 4.2 : 2.4);
        else if (o.key === 'res') v += o.v * (stance === 'star' ? 7 : 4.5);
        else if (o.key === 'str') v += o.v * 7;
        else if (o.key === 'burn') v += o.v * 2.2;
        else v += o.v * 1.0;
      } else if (o.op === 'charge') v += o.v * 4;
      else if (o.op === 'nextEng') v += o.v * 3.5;
    }
    const d = DB.cards[card.id];
    if (d && d.retain) v += 3;
    if (d && d.innate) v += 3;
    if (d && d.rarity === 'curse') v = -6;
    const cost = E.cardCost(card);
    v = v - cost * 2.2;
    return Math.max(0.5, v);
  }

  /* 그 순간 최고 카드 점수 */
  function playScore(run, card) {
    const ops = E.buildOps(card);
    const a = aliveE(run);
    const threat = threatOf(run);
    const need = Math.max(0, threat - run.block);
    const d = DB.cards[card.id];
    if (d && d.rarity === 'curse') {
      /* 방해 카드는 손패를 막는다 — 여유가 있으면 태운다 */
      return run.energy >= 3 ? 6 : -4;
    }
    let s = 0, dmgOut = 0;
    const lowHp = run.hp < run.maxHp * 0.35;
    const shellTotal = a.reduce((acc, e) => acc + (e.shell || 0), 0);
    const heat = run.heat || 0;
    const overheatRisk = run.stance === 'iron' && heat >= 88;

    for (const o of ops) {
      if (o.op === 'dmg') {
        let base = o.v + (o.modScale ? modsOf(card) * o.modScale : 0);
        if (o.resScale) base += run.st.res * o.resScale;
        if (o.chainScale) base += (run.chain || 0) * o.chainScale;
        if (o.bloodScale) base += (run.blood || 0) * o.bloodScale;
        let hits = o.hits || 1;
        if (o.ammoAll) hits = 1 + Math.min(run.ammo || 0, 3);
        let per = base;
        if (run.stance === 'iron' && run.ammo > 0) per += 7;
        if (run.stance === 'iron' && heat >= 80) per *= 1.3;
        let dm = per * hits;
        if (o.all) dm *= a.length;
        if (run.st.str) dm += run.st.str * hits * (o.all ? a.length : 1);
        if (run.stance === 'blood' && run.hp <= run.maxHp * 0.5) dm *= 1.35;
        if (o.markedBonus) dm *= 1;
        if (run.charge > 1) dm *= run.charge;
        dmgOut += dm;
        s += dm;
        /* 껍질 — 다단히트가 훨씬 효율적 */
        if (shellTotal > 0) s += hits * 9;
        /* 반격 스탠스 — 공격 횟수를 세어 맞을 각오 */
        a.forEach((t) => {
          const cn = t.gimmick && t.gimmick.counter;
          if (cn) { const before = t.counterMade || 0; if (before + 1 >= cn) s -= Math.min(28, t.hp * 0.2); }
          if (t.st.thorns > 0) s -= t.st.thorns * hits * 1.15;
        });
      } else if (o.op === 'blk') {
        const v = Math.max(0, o.v);
        const lethal = threat >= run.hp;
        s += v * (lethal ? 5.0 : need > 0 ? 2.4 : 0.25);
        if (need > 0 && v >= need) s += 8;
      } else if (o.op === 'draw') s += o.v * 5;
      else if (o.op === 'eng') s += o.v * 5.5;
      else if (o.op === 'heal') s += o.v * (lowHp ? 2.4 : 0.9);
      else if (o.op === 'hpx') s -= o.v * (lowHp ? 5 : 1.5);
      else if (o.op === 'ammo') s += o.v * 3.6;
      else if (o.op === 'heat') s += o.v > 0 ? (overheatRisk ? -8 : 1.6) : Math.min(10, -o.v * 0.2);
      else if (o.op === 'blood') s += o.v * 2.6;
      else if (o.op === 'spendBlood') s += (run.blood >= o.v ? 6 : -20);
      else if (o.op === 'st') {
        if (o.key === 'bleed') s += o.v * 3.0;
        else if (o.key === 'mark') s += o.v * (run.stance === 'iron' ? 4.6 : 2.6);
        else if (o.key === 'res') s += o.v * (run.stance === 'star' ? 6.5 : 4);
        else if (o.key === 'str') s += o.v * 7;
        else if (o.key === 'weak') s += o.v * 2.5;
        else if (o.key === 'burn') s += o.v * 2.4;
      } else if (o.op === 'charge') s += o.v * 5;
      else if (o.op === 'nextEng') s += o.v * 3.5;
    }
    if (dmgOut > 0) {
      const weakest = a.slice().sort((x, y) => x.hp - y.hp)[0];
      if (weakest && dmgOut >= weakest.hp + (weakest.block || 0)) s += 22;
      s += Math.min(dmgOut, threat) * 0.15;
    }
    /* 서포터 — 먼저 처치할 가치 */
    const sup = a.find((e) => e.gimmick && e.gimmick.supporter);
    if (sup && dmgOut >= sup.hp) s += 14;
    s -= E.cardCost(card) * 1.2;
    return s;
  }

  function bestTarget(run, card) {
    const a = aliveE(run);
    if (!a.length) return null;
    const ops = E.buildOps(card);
    let base = 0;
    ops.forEach((o) => { if (o.op === 'dmg' && !o.all) base += (o.v + (o.modScale ? modsOf(card) * o.modScale : 0)) * (o.hits || 1); });
    if (run.stance === 'iron' && run.ammo > 0) base += 7;
    const killable = a.filter((e) => e.hp + (e.block || 0) <= base);
    if (killable.length) {
      const sup = killable.find((e) => e.gimmick && e.gimmick.supporter);
      return run.combat.enemies.indexOf(sup || killable[0]);
    }
    const sup = a.find((e) => e.gimmick && e.gimmick.supporter);
    if (sup && base >= sup.hp * 0.5) return run.combat.enemies.indexOf(sup);
    const marked = a.filter((e) => e.st.mark > 0);
    if (run.stance === 'iron' && marked.length) return run.combat.enemies.indexOf(marked[0]);
    let best = a[0], bestT = -1;
    a.forEach((e) => { const it = E.intentOf(e); const t = it ? it.total : 0; if (t > bestT) { bestT = t; best = e; } });
    return run.combat.enemies.indexOf(best);
  }

  function qteOpt(run, smart) {
    if (!smart) return undefined;
    const ch = (DB.D6.qte && DB.D6.qte.smartChance) || 0.6;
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
      if (E.needsTarget(card)) { tgt = bestTarget(run, card); if (tgt === null) break; }
      const useQte = E.isQteCard(run, card) ? qteOpt(run, true) : undefined;
      const r = E.playCard(run, bestI, tgt, useQte);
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
      if (E.needsTarget(card)) { const a = aliveE(run); if (!a.length) break; tgt = run.combat.enemies.indexOf(rng.pick(a)); }
      const r = E.playCard(run, i, tgt);
      if (!r.ok) break;
      if (run.combat.over) break;
    }
    if (!run.combat.over) E.endTurn(run);
  }

  /* 오브 사용 — v6: 각성/연마 포함 */
  function pickCraftCard(run, orbType) {
    const deck = run.deck.filter((c) => DB.cards[c.id].rarity !== 'curse');
    const attacks = deck.filter((c) => E.isAttack(c)).sort((a, b) => E.cardPower(b) - E.cardPower(a));
    if (orbType === 'amplify') return attacks.filter((c) => (c.m.ex || []).length < 2)[0] || deck[0];
    if (orbType === 'split') {
      const modded = deck.filter((c) => E.isModified(c)).sort((a, b) => E.cardPower(b) - E.cardPower(a));
      return modded[0] || null;
    }
    if (orbType === 'awaken' || orbType === 'refine') {
      /* QTE 각성은 고코스트/희귀에 — 가장 강한 공격 카드 */
      return attacks[0] || deck[0];
    }
    return attacks[0] || deck[0];
  }
  function useOrbsSmart(run) {
    let guard = 0;
    while (run.orbs.length && guard++ < 40) {
      const orb = run.orbs[0];
      const card = pickCraftCard(run, orb.type);
      if (!card) break;
      let option = null;
      if (orb.type === 'evolution') {
        const opts = E.evolutionOptions(card);
        option = opts.indexOf('cost') >= 0 && E.cardCost(card) >= 2 ? 'cost' : opts[0];
      }
      const r = E.craft(run, 0, card.uid, option);
      if (!r.ok) {
        run.orbs.push(run.orbs.shift());
        if (run.orbs.length <= 1) break;
        continue;
      }
      if (r.effect === 'corrupt') { run._jpot = (run._jpot || 0) + (r.jackpot ? 1 : 0); run._corrupts = (run._corrupts || 0) + 1; }
      if (r.effect === 'awaken' || r.newAwaken) run._awakes = (run._awakes || 0) + 1;
    }
  }
  function useOrbsRandom(run, rng) {
    let guard = 0;
    while (run.orbs.length && guard++ < 20) {
      const orb = run.orbs[0];
      const deck = run.deck.filter((c) => DB.cards[c.id].rarity !== 'curse');
      const card = rng.pick(deck);
      if (!card) break;
      const opts = orb.type === 'evolution' ? E.evolutionOptions(card) : [null];
      const r = E.craft(run, 0, card.uid, rng.pick(opts));
      if (!r.ok) {
        run.orbs.push(run.orbs.shift());
        if (run.orbs.length <= 1) break;
        continue;
      }
      if (r.effect === 'corrupt') { run._jpot = (run._jpot || 0) + (r.jackpot ? 1 : 0); run._corrupts = (run._corrupts || 0) + 1; }
    }
  }

  function takeRewards(run, rng, smart) {
    if (!run.reward) return;
    if (run.reward.relic && !run.reward.relicTaken) E.takeRewardRelic(run);
    if (run.reward.relic2 && !run.reward.relic2Taken) E.takeRewardRelic2(run);
    for (let i = 0; i < run.reward.orbs.length; i++) E.takeRewardOrb(run, i);
    if (smart) {
      let best = -1, bestV = 0;
      run.reward.cards.forEach((id, i) => {
        const v = cardValue(E.makeCard(id), run);
        if (v > bestV) { bestV = v; best = i; }
      });
      const avg = run.deck.reduce((acc, c) => acc + cardValue(c, run), 0) / Math.max(1, run.deck.length);
      const deckPenalty = run.deck.length > 18 ? -2.5 : 0;
      /* 수비 카드가 부족하면 방어/회복 카드를 우선 집는다 */
      const blockCount = run.deck.filter((c) => E.buildOps(c).some((o) => o.op === 'blk' || o.op === 'heal')).length;
      if (blockCount < 3) {
        let dIdx = -1, dVal = 0;
        run.reward.cards.forEach((id, i) => {
          const c = E.makeCard(id);
          const d = E.buildOps(c).reduce((acc, o) => acc + (o.op === 'blk' ? Math.max(0, o.v) : o.op === 'heal' ? o.v * 1.2 : 0), 0);
          if (d > dVal) { dVal = d; dIdx = i; }
        });
        if (dIdx >= 0 && dVal >= 5) { E.takeRewardCard(run, dIdx); }
        else if (best >= 0 && bestV > avg * 1.12 + deckPenalty) E.takeRewardCard(run, best);
        else E.skipReward(run);
      } else if (best >= 0 && bestV > avg * 1.12 + deckPenalty) E.takeRewardCard(run, best);
      else E.skipReward(run);
    } else if (rng.chance(0.6)) E.takeRewardCard(run, rng.int(run.reward.cards.length));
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
      if (run.gold >= 120) E.shopBuyOrb(run, 1);
      if (run.gold >= 110) E.shopBuyOrb(run, 2);
      if (run.gold >= 80) E.shopBuyOrb(run, 0);
      const basics = run.deck.filter((c) => DB.cards[c.id].rarity === 'basic');
      if (run.gold >= 65 && run.deck.length > 12 && basics.length) E.removeCard(run, basics[0].uid, false);
      if (run.gold >= 130) {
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
        if (eff.indexOf('orb:awaken') >= 0) s += 16;
        if (eff.indexOf('orb:') >= 0) s += 9;
        if (eff.indexOf('hpPct:-') >= 0) s -= 18 * (1 - run.hp / run.maxHp) + 6;
        if (eff.indexOf('hp:-') >= 0 || eff.indexOf('hp:') === 0) s -= 4;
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
    } else idx = rng.int(evt.choices.length);
    E.eventChoice(run, idx);
    if (smart) useOrbsSmart(run);
    E.leaveRoom(run);
  }

  const ORB_PREF = { corrupt: 5.0, awaken: 4.9, evolution: 4.5, amplify: 4.2, refine: 3.9, transmute: 3.4, split: 3.0 };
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

  /* ── 던전 이동 ── */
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
  function smartGoal(run) {
    const d = run.dungeon, S = d.size, B = DB.D6.bot;
    const hpPct = run.hp / run.maxHp;
    const ti = E.threatInfo(run);
    const cleared = d.roomsCleared;
    const bossT = d.tiles[d.boss], exitT = d.tiles[d.exit];
    const wantExtract = hpPct <= B.exitHp || ti.lv >= B.exitThreatLv;
    const canBoss = hpPct >= B.bossHp && cleared >= B.bossRooms && ti.lv <= B.bossMaxThreatLv;
    if (wantExtract) { if (exitT.seen) return { target: d.exit, mode: 'exit' }; }
    else if (canBoss && bossT.seen) return { target: d.boss, mode: 'boss' };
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
      if (canBoss && s > 0 && t.t !== 'altar' && t.t !== 'shop') s = 0;
      if (ti.lv >= B.exitThreatLv - 2 && t.t === 'battle') s = Math.min(s, 3);
      if (s > bestS) { bestS = s; best = i; }
    }
    if (best >= 0) return { target: best, mode: 'room' };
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
    if (hpPct >= B.bossHp && ti.lv <= B.bossMaxThreatLv) return { target: d.boss, mode: 'boss' };
    return { target: d.exit, mode: 'exit' };
  }
  function smartMove(run) {
    const d = run.dungeon;
    if (!d) { E.leaveRoom(run); return; }
    const g = smartGoal(run);
    let next = null;
    if (g && g.target >= 0 && g.target !== d.pos.y * d.size + d.pos.x) next = bfsStep(run, (i) => i === g.target);
    if (next === null) next = bfsStep(run, (i) => hasUnseenNeighbor(d, i));
    if (next === null) {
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
    const t = d.tiles[rng.pick(ns)];
    E.moveDungeon(run, t.x, t.y);
  }

  /* 한 판 */
  function runOne(seed, stance, opts) {
    opts = opts || {};
    const smart = opts.smart !== false;
    const zone = Math.max(1, opts.zone | 0 || 1);
    const rng = new E.RNG((seed ^ 0x5bf03635) >>> 0);
    const run = E.createRun(seed, stance, { zone: zone, loadout: opts.loadout || null, zoneOrder: opts.zoneOrder || null, forge: opts.forge || null });
    run._jpot = 0; run._corrupts = 0; run._awakes = 0;
    let guard = 0, deathTier = null, deathEnemies = [], bossClear = false, extracted = false, reason = null, ending = false;

    while (guard++ < 6000) {
      const ph = run.phase;
      if (ph === 'map') {
        if (smart) useOrbsSmart(run);
        if (smart) smartMove(run); else randomMove(run, rng);
        if (run.phase === 'map' && ++guard > 4500) break;
      } else if (ph === 'battle') {
        let tguard = 0;
        while (!run.combat.over && tguard++ < 300) {
          if (smart) playTurnSmart(run); else playTurnRandom(run, rng);
          if (!run.combat.over && run.combat.turn > 70) break;
        }
        if (run.combat.result === 'win') {
          E.finishCombat(run);
          if (run.phase === 'victory') {
            ending = true; bossClear = true; reason = 'boss';
            E.extractRun(run, 'boss');
            break;
          }
        } else {
          deathTier = run.combatTier; deathEnemies = run.combat.enemies.map((e) => e.name);
          E.markDeath(run);
          break;
        }
      } else if (ph === 'reward') takeRewards(run, rng, smart);
      else if (ph === 'altar') doAltar(run, rng, smart);
      else if (ph === 'shop') doShop(run, rng, smart);
      else if (ph === 'event') doEvent(run, rng, smart);
      else if (ph === 'exit') {
        if (smart) {
          const B = DB.D6.bot, ti = E.threatInfo(run), hpPct = run.hp / run.maxHp;
          const want = hpPct <= B.exitHp || ti.lv >= B.exitThreatLv || run.dungeon.roomsCleared >= 16;
          E.exitChoice(run, want);
        } else E.exitChoice(run, rng.chance(0.5));
        if (run.phase === 'extracted') { extracted = true; reason = run.extract ? run.extract.reason : 'exit'; bossClear = reason === 'boss'; break; }
      } else if (ph === 'extracted') { extracted = true; reason = run.extract ? run.extract.reason : null; bossClear = reason === 'boss'; break; }
      else if (ph === 'victory') { ending = true; bossClear = true; E.extractRun(run, 'boss'); break; }
      else if (ph === 'dead') break;
      else break;
    }

    const d = run.dungeon || {};
    const ti = E.threatInfo(run);
    const zi = E.zoneOf(run);
    return {
      win: bossClear, extracted: extracted, bossClear: bossClear, dead: run.phase === 'dead', ending: ending,
      reason: reason, zone: zone, theme: zi.theme, themeName: zi.name, stance: stance, hp: run.hp, maxHp: run.maxHp,
      threat: d.threat || 0, threatLv: ti.lv, moves: d.moves || 0, cleared: d.roomsCleared || 0,
      roomsTotal: d.roomsTotal || 0, depth: Math.max(0, zone - 8),
      kills: run.stats.kills, turns: run.stats.cardsPlayed,
      deck: run.deck, relics: (run.relics || []).slice(), relicCount: (run.relics || []).length,
      corrupts: run._corrupts || 0, jackpots: run._jpot || 0, awakes: run._awakes || 0, crafted: run.crafted,
      qte: run.stats.qte || 0, qtePerfect: run.stats.qtePerfect || 0,
      extract: run.extract || null, lost: run.lost || null,
      deathTier: deathTier, deathEnemies: deathEnemies, stats: run.stats
    };
  }

  /* ── 창고 시뮬레이션 ── */
  const RELIC_VAL = { common: 18, uncommon: 26, rare: 36 };
  function newWarehouse() { return { cards: [], relics: [], unlocked: 1 }; }
  function buildStash(stance, farmRuns, opts) {
    opts = opts || {};
    const wh = newWarehouse();
    for (let i = 0; i < farmRuns; i++) {
      const seed = 700001 + i * 6151 + (opts.seedOffset || 0);
      const r = runOne(seed, stance, { smart: true, zone: opts.zone || 1, forge: opts.forge || null });
      if (r.extracted && r.extract) E.applyExtraction(wh, { extract: r.extract });
    }
    return wh;
  }
  function pickLoadout(wh, cap) {
    const items = [];
    (wh.cards || []).forEach((c) => {
      const baseCost = E.cardLoadoutCost(c, 0);
      const ops = E.buildOps(c);
      /* 수비·회복 카드도 출격에 넣는다 — 딜만 고르면 깊은 구역에서 녹는다 */
      let defVal = 0;
      ops.forEach((o) => {
        if (o.op === 'blk') defVal += Math.max(0, o.v) * 1.1;
        else if (o.op === 'heal') defVal += o.v * 1.3;
        else if (o.op === 'st' && (o.key === 'weak' || o.key === 'mark')) defVal += o.v * 2;
        else if (o.op === 'hpx') defVal -= o.v * 2;
      });
      const val = E.cardPower(c) + defVal + (E.isModified(c) ? 6 : 0) + (c.m && c.m.awake ? 6 : 0);
      items.push({ kind: 'card', c: c, base: baseCost, val: val, defVal: defVal, cardId: c.id });
    });
    (wh.relics || []).forEach((id) => {
      const def = DB.relics[id]; if (!def) return;
      items.push({ kind: 'relic', id: id, base: E.relicLoadoutCost(id), val: RELIC_VAL[def.tier] || 13, defVal: 0 });
    });
    let used = 0;
    const out = { cards: [], relics: [] };
    const dup = {};
    const taken = {};
    function tryTake(it) {
      const cost = it.kind === 'card' ? (it.base + (dup[it.cardId] || 0)) : it.base;
      if (taken[it.kind + ':' + (it.cardId || it.id)]) return false;
      if (it.kind === 'card' && (dup[it.cardId] || 0) >= 2) return false;
      if (used + cost > cap) return false;
      used += cost;
      taken[it.kind + ':' + (it.cardId || it.id)] = 1;
      if (it.kind === 'card') { dup[it.cardId] = (dup[it.cardId] || 0) + 1; out.cards.push({ uid: it.c.id, id: it.c.id, m: JSON.parse(JSON.stringify(it.c.m || {})) }); }
      else out.relics.push(it.id);
      return true;
    }
    /* 1) 방어 예산 — 출격 코스트의 40%까지 수비/회복 카드를 먼저 확보 */
    const defBudget = Math.round(cap * 0.4);
    let defUsed = 0;
    items.filter((it) => it.kind === 'card' && it.defVal > 6)
      .sort((a, b) => (b.defVal / Math.max(1, b.base)) - (a.defVal / Math.max(1, a.base)))
      .forEach((it) => {
        if (defUsed >= defBudget) return;
        const before = used;
        if (tryTake(it)) defUsed += used - before;
      });
    /* 2) 나머지는 가치/코스트 순으로 채운다 */
    items.filter((it) => !taken[it.kind + ':' + (it.cardId || it.id)])
      .sort((a, b) => (b.val / Math.max(1, b.base)) - (a.val / Math.max(1, a.base)) || b.val - a.val)
      .forEach((it) => { tryTake(it); });
    return out;
  }

  /* 대장간 강화 시뮬 — 파편을 모아 골드/코스트/체력 순으로 산다 */
  function forgeFromShards(shards) {
    const lv = { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 };
    const order = ['gold', 'cap', 'hp', 'qte', 'orb'];
    let left = shards;
    let changed = true;
    while (changed) {
      changed = false;
      for (const k of order) {
        const d = DB.D6.forge[k];
        if (lv[k] >= d.max) continue;
        const cost = E.forgeCost(k, lv[k]);
        if (left >= cost) { left -= cost; lv[k]++; changed = true; }
      }
    }
    return lv;
  }

  root.Bot = {
    runOne, playTurnSmart, playTurnRandom, cardValue, playScore, useOrbsSmart, useOrbsRandom,
    smartMove, randomMove, smartGoal, buildStash, pickLoadout, newWarehouse, forgeFromShards, cardValueOf: cardValue
  };
})(window);
