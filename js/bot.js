/* 오브 크래프터 — 자동 플레이 봇 (엔진과 완전히 같은 로직 사용)
 * smart: 방어 계산 + 오브 시너지 + 처치각 계산
 * random: 무지성 */
(function (root) {
  'use strict';
  const E = root.Engine, DB = root.DB;

  const AGG = { dmg: 1, blk: 1 };

  function aliveE(run) { return E.aliveEnemies(run); }

  function threatOf(run) {
    const a = aliveE(run);
    let t = 0;
    a.forEach((e) => { const it = E.intentOf(e); if (it && it.total) t += it.total; });
    return t;
  }

  /* 카드의 대략적 가치 (덱 평가 / 보상 선택용) */
  function cardValue(card, run, ctx) {
    const ops = E.buildOps(card);
    const stance = run.stance;
    let v = 0;
    let hasDmg = false;
    for (const o of ops) {
      if (o.op === 'dmg') {
        hasDmg = true;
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
    // 코스트 효율: 낮을수록 가산, 높으면 감산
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
        // 가시 달린 적을 치면 내가 다친다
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
    // 처치각
    if (dmgOut > 0) {
      const weakest = a.slice().sort((x, y) => x.hp - y.hp)[0];
      if (weakest && dmgOut >= weakest.hp + weakest.block) s += 22;
      // 위협이 큰 적 우선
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
    // 가장 위협적인(공격력 높은) 적
    let best = a[0], bestT = -1;
    a.forEach((e) => { const it = E.intentOf(e); const t = it ? it.total : 0; if (t > bestT) { bestT = t; best = e; } });
    return run.combat.enemies.indexOf(best);
  }

  function playTurnSmart(run) {
    let guard = 0;
    while (guard++ < 40) {
      const playable = [];
      run.hand.forEach((c, i) => { if (E.playable(run, c)) playable.push(i); });
      if (!playable.length) break;
      // 손패가 넘칠 때 (드로우 카드) 체크는 단순화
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
      const r = E.playCard(run, bestI, tgt);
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
      } else if (orb.type === 'transmute') {
        card = bestAtk || run.deck[0];
        if (!card) break;
      } else if (orb.type === 'corrupt') {
        card = bestAtk || run.deck[0];
        if (!card) break;
      } else if (orb.type === 'split') {
        const modded = run.deck.filter((c) => { const m = c.m; return m.d || m.b || m.cost || (m.ex || []).length || m.aff || (m.cor || []).length; });
        if (!modded.length) break;
        card = modded.sort((a, b) => E.cardPower(b) - E.cardPower(a))[0];
      }
      const r = E.craft(run, 0, card.uid, option);
      if (!r.ok) {
        // 이 오브는 지금 못 씀 → 뒤로 미룸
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

  /* 지도 선택 */
  function pickNode(run, rng, smart) {
    const row = run.map.rows[run.row];
    if (!row) return 0;
    if (!smart) return rng.int(row.length);
    const hpPct = run.hp / run.maxHp;
    let best = 0, bestS = -1e9;
    row.forEach((n, i) => {
      let s = 0;
      if (n.t === 'battle') s = 6;
      else if (n.t === 'elite') s = hpPct > 0.62 ? 9 : 1;
      else if (n.t === 'rest') s = hpPct < 0.55 ? 14 : 5;
      else if (n.t === 'shop') s = run.gold > 100 ? 8 : 3;
      else if (n.t === 'event') s = 7;
      else if (n.t === 'boss') s = 100;
      if (n.t === 'elite' && run.orbs.length > 1) s += 2;
      bestS = s > bestS ? (best = i, s) : bestS;
    });
    return best;
  }

  /* 보상 선택 */
  function takeRewards(run, rng, smart) {
    if (!run.reward) return;
    // 유물 · 오브는 전부 획득
    if (run.reward.relic && !run.reward.relicTaken) E.takeRewardRelic(run);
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

  function doRest(run, rng, smart) {
    if (!smart) {
      if (rng.chance(0.6)) E.restHeal(run); else E.restForge(run);
    } else {
      if (run.hp < run.maxHp * 0.62) E.restHeal(run); else E.restForge(run);
    }
    useOrbsSmart(run);
    E.advanceRow(run);
  }

  function doShop(run, rng, smart) {
    if (!smart) {
      E.shopBuyCard(run, rng.int(run.shop.cards.length));
      E.shopBuyOrb(run, rng.int(run.shop.orbs.length));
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
    E.advanceRow(run);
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
    useOrbsSmart(run);
    E.advanceRow(run);
  }

  /* 한 판 */
  function runOne(seed, stance, opts) {
    opts = opts || {};
    const smart = opts.smart !== false;
    const rng = new E.RNG(seed ^ 0x5bf03635);
    const run = E.createRun(seed, stance);
    run._jpot = 0; run._corrupts = 0;
    let guard = 0;
    let maxAct = 1, maxRow = 0;
    let win = false, deathTier = null, deathAct = 0, deathEnemies = [];

    while (guard++ < 4000) {
      maxAct = Math.max(maxAct, run.map ? run.map.act : 1);
      if (run.phase === 'map') {
        if (run.map.act > maxAct) maxAct = run.map.act;
        // 보스 방 진입 전 오브 정리
        useOrbsSmart(run);
        const i = pickNode(run, rng, smart);
        E.chooseNode(run, i);
      } else if (run.phase === 'battle') {
        let tguard = 0;
        while (!run.combat.over && tguard++ < 300) {
          if (smart) playTurnSmart(run); else playTurnRandom(run, rng);
          if (!run.combat.over && run.combat.turn > 60) break;
        }
        if (run.combat.result === 'win') {
          E.finishCombat(run);
        } else {
          run.phase = 'dead';
          deathTier = run.combatTier;
          deathAct = run.map.act;
          deathEnemies = run.combat.enemies.map((e) => e.name);
          break;
        }
      } else if (run.phase === 'reward') {
        takeRewards(run, rng, smart);
      } else if (run.phase === 'rest') {
        doRest(run, rng, smart);
      } else if (run.phase === 'shop') {
        doShop(run, rng, smart);
      } else if (run.phase === 'event') {
        doEvent(run, rng, smart);
      } else if (run.phase === 'endless_choice') {
        if (opts.endless) {
          useOrbsSmart(run);
          E.endlessStep(run);
        } else {
          win = true;
          run.phase = 'victory';
          break;
        }
      } else {
        break;
      }
      if (run.phase === 'victory') { win = true; break; }
    }

    return {
      win: win,
      stance: stance,
      act: maxAct,
      row: run.row,
      depth: run.endless.depth,
      hp: run.hp,
      turns: run.stats.turns,
      kills: run.stats.kills,
      deck: run.deck,
      corrupts: run._corrupts || 0,
      jackpots: run._jpot || 0,
      crafted: run.crafted,
      relics: (run.relics || []).slice(),
      relicCount: (run.relics || []).length,
      deathTier: deathTier, deathAct: deathAct, deathEnemies: deathEnemies,
      stats: run.stats
    };
  }

  root.Bot = { runOne, playTurnSmart, playTurnRandom, cardValue, playScore, useOrbsSmart, useOrbsRandom };
})(window);
