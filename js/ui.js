/* 오브 크래프터 — UI · 연출 (엔진 위에 얹는 얇은 층) */
(function () {
  'use strict';
  const E = window.Engine, DB = window.DB;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));

  const META_KEY = 'orbcrafter.meta.v1';
  const SAVE_KEY = 'orbcrafter.save.v1';
  /* 후원 링크 — 실제 링크(카카오페이 · 부이미 · ko-fi 등)가 생기면 url 한 줄만 채우면 된다. */
  const SUPPORT = {
    url: '',
    label: '커피 한 잔 보내기',
    note: '이 게임은 광고도 과금도 없이 혼자 만들고 있습니다. 후원은 다음 업데이트의 연료가 됩니다.'
  };

  let meta = loadMeta();
  let run = null;
  let ui = {
    screen: 'title', selected: null, targeting: null, armedOrb: -1,
    busy: false, log: [], resolving: false, filter: 'all', modalMode: null,
    pendingSeed: null, pendingLabel: ''
  };

  /* ═══════════════ 메타(도감/기록) ═══════════════ */
  function loadMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      if (raw) {
        const m = JSON.parse(raw);
        m.ach = m.ach || {}; m.titles = m.titles || []; m.corruptLog = m.corruptLog || [];
        m.bestCards = m.bestCards || []; m.runsByStance = m.runsByStance || {};
        m.clearsByStance = m.clearsByStance || {};
        return m;
      }
    } catch (e) { /* 무시 */ }
    return { bestClear: false, bestEndless: 0, runs: 0, clears: 0, ach: {}, titles: [], corruptLog: [], bestCards: [], runsByStance: {}, clearsByStance: {}, fastest: 0 };
  }
  function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {} }

  /* ═══════════════ 저장/복원 ═══════════════ */
  function saveRun() {
    if (!run || run.phase === 'victory' || run.phase === 'dead') { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} return; }
    try {
      const rngS = run.rng.s;
      const copy = JSON.parse(JSON.stringify(run, (k, v) => (k === 'rng' ? undefined : v)));
      copy.rngState = rngS;
      localStorage.setItem(SAVE_KEY, JSON.stringify(copy));
    } catch (e) {}
  }
  function loadRun() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const r = JSON.parse(raw);
      r.rng = new E.RNG(r.rngState || 1);
      delete r.rngState;
      r.currentEvent = DB.events.find((e) => e.id === (r.event && r.event.id)) || null;
      return r;
    } catch (e) { return null; }
  }

  /* ═══════════════ 유틸 ═══════════════ */
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function hl(s) { return esc(s).replace(/(-?\d+)/g, '<span class="hl">$1</span>'); }
  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  const OSIG = (t) => DB.sigSvg(DB.orbs[t].sig);
  const AU = window.OGAudio || { sfx: function () {}, music: function () {}, unlock: function () {}, mount: function () {}, syncUI: function () {} };

  /* 아트 <img> — 파일이 없거나 깨지면 부모에 imgfail 을 붙여 SVG 시길로 폴백 */
  function artImg(src, cls) {
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="" loading="lazy" decoding="async" ' +
      'onerror="this.parentNode.classList.add(\'imgfail\')">';
  }

  /* 텍스트 복사 — file:// 에서도 동작하도록 execCommand 폴백 */
  function copyText(text) {
    const done = () => toast('복사했다 — ' + text, 'good');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => legacyCopy(text, done));
    } else legacyCopy(text, done);
  }
  function legacyCopy(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) done(); else toast('복사 실패 — ' + text, 'bad');
    } catch (e) { toast('복사 실패 — ' + text, 'bad'); }
  }

  function toast(text, kind) {
    const box = $('#toasts');
    const last = box.lastElementChild;
    if (last && last.textContent === text) return;
    while (box.children.length >= 2) box.removeChild(box.firstChild);
    const d = document.createElement('div');
    d.className = 'toast ' + (kind || '');
    d.textContent = text;
    box.appendChild(d);
    setTimeout(() => d.remove(), 2700);
  }

  function popup(text, x, y, cls) {
    const d = document.createElement('div');
    d.className = 'pop ' + (cls || '');
    d.textContent = text;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    $('#popups').appendChild(d);
    setTimeout(() => d.remove(), 900);
  }

  function rectCenter(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function flash(color) {
    const f = $('#flash');
    if (color) f.style.background = 'radial-gradient(circle at 50% 45%, ' + color + ', transparent 65%)';
    else f.style.background = 'radial-gradient(circle at 50% 45%, #fff, transparent 65%)';
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  function particles(n, x, y, color) {
    for (let i = 0; i < n; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      if (color) { p.style.background = color; p.style.boxShadow = '0 0 10px ' + color; }
      const ang = Math.random() * Math.PI * 2;
      const dist = 90 + Math.random() * 260;
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      p.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
      p.style.animationDelay = (Math.random() * .2) + 's';
      $('#fx').appendChild(p);
      setTimeout(() => p.remove(), 1900);
    }
  }

  function banner(big, sub, color, top) {
    const wrap = document.createElement('div');
    wrap.className = 'fx-banner';
    if (top) wrap.style.top = top;
    const b = document.createElement('div');
    b.className = 'big';
    b.textContent = big;
    const s = document.createElement('div');
    s.className = 'sub';
    s.textContent = sub || '';
    wrap.appendChild(b); wrap.appendChild(s);
    const spokes = document.createElement('div');
    spokes.className = 'fx-spokes';
    for (let i = 0; i < 18; i++) {
      const sp = document.createElement('i');
      sp.style.transform = 'rotate(' + (i * 20) + 'deg)';
      sp.style.background = 'linear-gradient(180deg, transparent, ' + (color || 'rgba(255,226,160,.5)') + ', transparent)';
      spokes.appendChild(sp);
    }
    $('#fx').appendChild(spokes);
    $('#fx').appendChild(wrap);
    setTimeout(() => { spokes.remove(); wrap.remove(); }, 2600);
  }

  function bolt(targetEl) {
    if (!targetEl) return;
    const r = targetEl.getBoundingClientRect();
    const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'bolt-svg');
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * Math.PI * 2;
      const len = 90 + Math.random() * 130;
      let x = ox, y = oy;
      let d = 'M' + x + ' ' + y;
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        x += Math.cos(a) * (len / steps) + (Math.random() - .5) * 34;
        y += Math.sin(a) * (len / steps) + (Math.random() - .5) * 34;
        d += ' L' + x.toFixed(0) + ' ' + y.toFixed(0);
      }
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'bolt-path');
      p.style.animationDelay = (k * 40) + 'ms';
      svg.appendChild(p);
    }
    const wrap = document.createElement('div');
    wrap.className = 'bolt-overlay';
    wrap.appendChild(svg);
    $('#fx').appendChild(wrap);
    setTimeout(() => wrap.remove(), 800);
  }

  /* ═══════════════ 화면 전환 ═══════════════ */
  function go(s) {
    ui.screen = s;
    document.body.dataset.screen = s;
    ui.selected = null; ui.targeting = null;
    const tb = $('#topbar');
    tb.classList.toggle('hidden', s === 'title' || s === 'stance');
    const bossNow = s === 'battle' && run && run.combat && run.combat.enemies.some((e) => e.tier === 'boss' && e.hp > 0);
    AU.music(bossNow ? 'boss' : 'battle');
    render();
    saveRun();
  }

  function render() {
    renderTopbar();
    switch (ui.screen) {
      case 'title': renderTitle(); break;
      case 'stance': renderStance(); break;
      case 'map': renderMap(); break;
      case 'battle': renderBattle(); break;
      case 'reward': renderReward(); break;
      case 'rest': renderRest(); break;
      case 'shop': renderShop(); break;
      case 'event': renderEvent(); break;
      case 'endless': renderEndless(); break;
      case 'result': renderResult(); break;
    }
  }

  function renderTopbar() {
    if (!run) return;
    const pct = Math.max(0, Math.min(100, (run.hp / run.maxHp) * 100));
    $('#hpFill').style.width = pct + '%';
    $('#hpText').textContent = Math.max(0, run.hp) + ' / ' + run.maxHp;
    $('#tbGold').textContent = run.gold;
    $('#tbAct').textContent = run.endless.on ? 'ABYSS' : 'ACT ' + run.map.act;
    $('#tbStage').textContent = run.endless.on ? (run.endless.depth + '층') : run.map.name;
    $('#deckCount').textContent = run.deck.length;
    const blk = $('#blockBadge');
    if (run.block > 0) { blk.classList.remove('hidden'); blk.querySelector('b').textContent = run.block; }
    else blk.classList.add('hidden');
    const e = $('#tbEndless');
    if (run.endless.on) { e.classList.remove('hidden'); e.querySelector('b').textContent = run.endless.depth; }
    else e.classList.add('hidden');
  }

  /* ═══════════════ 타이틀 ═══════════════ */
  function renderTitle() {
    const bits = [];
    if (meta.bestClear) bits.push('<b>3층 클리어</b> 달성');
    if (meta.bestEndless > 0) bits.push('무한 심연 최고 <b>' + meta.bestEndless + '층</b>');
    bits.push('총 <b>' + (meta.runs || 0) + '</b>런 · 클리어 <b>' + (meta.clears || 0) + '</b>회');
    if (meta.titles.length) bits.push('칭호 <b>' + meta.titles.slice(-1)[0] + '</b>');
    $('#recordLine').innerHTML = bits.join(' · ');
    const wk = DB.weeklySeed();
    const seedEl = $('#seedCode');
    if (seedEl) seedEl.textContent = wk.code;
    const seedLine = $('#seedLine');
    if (seedLine) seedLine.dataset.code = wk.code;
    const saved = loadRun();
    $('#btnContinue').classList.toggle('hidden', !saved);
    if (saved) $('#btnContinue').textContent = '이어하기 · ACT ' + saved.map.act + ' ' + saved.map.name;
  }

  /* ═══════════════ 태세 선택 ═══════════════ */
  function renderStance() {
    const row = $('#stanceRow');
    row.innerHTML = '';
    ['blood', 'star', 'iron'].forEach((id) => {
      const s = DB.stances[id];
      const el = document.createElement('div');
      el.className = 'stance-card';
      el.style.setProperty('--sc', s.color);
      el.dataset.stance = id;
      el.innerHTML =
        '<div class="sc-art">' + artImg(DB.heroFace(id), 'sc-portrait') + DB.sigSvg(s.sig) + '</div>' +
        '<div class="sc-name">' + s.name + '</div>' +
        '<div class="sc-job">' + s.job + '</div>' +
        '<div class="sc-desc">' + s.desc + '</div>' +
        '<div class="sc-passive">「' + s.passive + '」 ' + s.passiveText + '</div>' +
        '<div class="sc-stat"><span>체력 <b>' + s.hp + '</b></span><span>에너지 <b>' + s.energy + '</b></span><span>시작 덱 <b>10장</b></span></div>' +
        '<button class="sc-pick">' + s.name + '로 시작</button>';
      el.querySelector('.sc-pick').addEventListener('click', (ev) => { ev.stopPropagation(); startRun(id); });
      el.addEventListener('click', () => startRun(id));
      row.appendChild(el);
    });
  }

  function startRun(stanceId) {
    const seed = ui.pendingSeed || null;
    run = E.createRun(seed, stanceId);
    ui.log = [];
    AU.sfx('click');
    go('map');
    toast(DB.stances[stanceId].name + (seed ? ' — 시드 ' + DB.seedCode(seed) : ' — 오브를 찾아라'), 'good');
    ui.pendingSeed = null;
  }

  /* ═══════════════ 지도 ═══════════════ */
  const NODE_META = {
    battle: { sig: 'sword', t: '전투', s: '적과 조우한다' },
    elite: { sig: 'skull', t: '정예', s: '강적 · 오브 확정' },
    rest: { sig: 'flame', t: '휴식 / 대장간', s: '회복 또는 강화' },
    shop: { sig: 'bag', t: '상점', s: '카드 · 오브 구매' },
    event: { sig: 'sparkle', t: '이벤트', s: '알 수 없는 일' },
    boss: { sig: 'crown', t: '보스', s: '층의 주인' }
  };

  function renderMap() {
    if (!run) { go('title'); return; }
    if (run.phase !== 'map') { resumePhase(); return; }
    $('#mapActTitle').textContent = run.endless.on ? ('심연 ' + run.endless.depth + '층') : ('ACT ' + run.map.act);
    $('#mapActName').textContent = run.endless.on ? '무한 심연' : run.map.name;
    const body = $('#mapBody');
    body.innerHTML = '';
    run.map.rows.forEach((nodes, r) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'map-row';
      nodes.forEach((n, i) => {
        const m = NODE_META[n.t];
        const el = document.createElement('div');
        el.className = 'map-node' + (n.t === 'boss' ? ' boss' : '');
        if (r < run.row) el.classList.add('past');
        if (r === run.row && !n.done) el.classList.add('current');
        if (r === run.row && n.done) el.classList.add('past');
        if (r > run.row + 0) el.style.opacity = r === run.row ? 1 : .55;
        el.innerHTML = '<div class="mn-sig">' + DB.sigSvg(m.sig) + '</div><div><div class="mn-t">' + m.t + '</div><div class="mn-s">' + m.s + '</div></div>';
        if (r === run.row && !n.done) {
          el.addEventListener('click', () => pickNode(i));
        }
        rowEl.appendChild(el);
      });
      body.appendChild(rowEl);
    });
    const cur = E.currentNode(run);
    $('#mapFoot').innerHTML = cur ? '<span>' + (run.row + 1) + ' / ' + run.map.rows.length + ' 행로</span> · 오브 <b>' + run.orbs.length + '</b>개 · 체력 <b>' + run.hp + '</b>' : '';
    setTimeout(() => {
      const c = $('.map-node.current');
      if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  }

  function pickNode(i) {
    const res = E.chooseNode(run, i);
    if (!res.ok) return;
    saveRun();
    if (res.kind === 'battle' || res.kind === 'elite' || res.kind === 'boss') {
      ui.log = [];
      go('battle');
      if (run.combatTier === 'boss') {
        const boss = run.combat.enemies[0];
        banner(boss.name, 'BOSS', 'rgba(255,70,100,.3)', '20%');
        flash('rgba(255,60,90,.8)');
      }
    } else if (res.kind === 'rest') go('rest');
    else if (res.kind === 'shop') go('shop');
    else if (res.kind === 'event') go('event');
  }

  function resumePhase() {
    const map = { battle: 'battle', reward: 'reward', rest: 'rest', shop: 'shop', event: 'event', endless_choice: 'endless', victory: 'result', dead: 'result' };
    const s = map[run.phase] || 'map';
    if (run.phase === 'map') return;
    go(s);
  }

  /* ═══════════════ 카드 DOM ═══════════════ */
  function buildCard(card, opts) {
    opts = opts || {};
    const def = DB.cards[card.id];
    const el = document.createElement('div');
    const stanceCol = def.stance === 'any' ? '#efd084' : DB.stances[def.stance].color;
    el.className = 'card t-' + (def.type === 'attack' ? 'atk' : 'skill');
    el.dataset.type = def.type;
    el.dataset.uid = card.uid;
    el.style.setProperty('--accent', stanceCol);
    el.style.setProperty('--accent-soft', hexA(stanceCol, .32));
    if ((card.m.cor || []).length) el.classList.add('corrupt');
    if (card.m.d || card.m.b || card.m.cost < 0) el.classList.add('upgraded');

    const cost = E.cardCost(card);
    const lines = DB.describe(card);
    const descHtml = lines.map(hl).join(' · ');
    const badges = (card.m.used || []).map((u) => DB.sigSvg(DB.orbs[u].sig, 'badge-ic')).join('');

    const inner = document.createElement('div');
    inner.className = 'card-in';
    inner.innerHTML =
      '<div class="cost' + (cost === 0 ? ' free' : '') + '">' + cost + '</div>' +
      '<div class="art">' + artImg(DB.cardArt(card.id), 'artimg') + '<span class="sigil">' + DB.sigSvg(def.sig || 'sparkle') + '</span></div>' +
      '<div class="name">' + esc(def.name) + '</div>' +
      '<div class="type">' + (def.stance !== 'any' ? DB.stances[def.stance].job : (def.type === 'attack' ? '공격' : '기술')) + '</div>' +
      '<div class="desc">' + descHtml + '</div>' +
      '<div class="badges">' + badges + '</div>' +
      '<div class="glow"></div>';
    el.appendChild(inner);

    // 3D 틸트 (데스크톱)
    el.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      const px = (ev.clientX - r.left) / r.width;
      const py = (ev.clientY - r.top) / r.height;
      inner.style.transform = 'perspective(600px) rotateY(' + ((px - .5) * 18).toFixed(2) + 'deg) rotateX(' + (-(py - .5) * 15).toFixed(2) + 'deg) translateZ(6px)';
      el.style.setProperty('--mx', (px * 100).toFixed(0) + '%');
      el.style.setProperty('--my', (py * 100).toFixed(0) + '%');
    });
    el.addEventListener('pointerleave', () => { inner.style.transform = ''; });
    return el;
  }

  /* ═══════════════ 전투 ═══════════════ */
  function renderBattle() {
    if (!run.combat) { go('map'); return; }
    const c = run.combat;
    renderTopbar();

    // 적
    const rowEl = $('#enemyRow');
    rowEl.innerHTML = '';
    c.enemies.forEach((e, i) => {
      const el = document.createElement('div');
      el.className = 'enemy' + (e.hp <= 0 ? ' dead' : '') + (e.hp > 0 ? ' hittable' : '');
      el.dataset.idx = i;
      const it = e.hp > 0 ? E.intentOf(e) : null;
      const pct = Math.max(0, (e.hp / e.maxHp) * 100);
      let intentHtml = '';
      if (it) {
        let cls = it.kind === 'blk' ? 'blk' : it.kind === 'buff' ? 'buff' : it.kind === 'debuff' ? 'debuff' : it.kind === 'multi' ? 'multi' : '';
        let txt = '';
        if (it.atk) txt += DB.sigSvg('sword', 'i-ic') + ' ' + it.atk + (it.hits > 1 ? ' <span class="hits">×' + it.hits + '</span>' : '');
        if (it.blk) txt += (txt ? ' · ' : '') + DB.sigSvg('shield', 'i-ic') + ' ' + it.blk;
        if (it.stFoe) txt += (txt ? ' · ' : '') + DB.sigSvg('down', 'i-ic') + ' ' + DB.statusName(it.stFoe.key) + it.stFoe.v;
        if (it.stSelf) txt += (txt ? ' · ' : '') + DB.sigSvg('up', 'i-ic') + ' ' + DB.statusName(it.stSelf.key) + it.stSelf.v;
        if (!txt) txt = it.text || '…';
        intentHtml = '<div class="intent ' + cls + '">' + txt + '</div>';
      }
      const stChips = Object.keys(e.st).filter((k) => e.st[k] > 0).map((k) => '<span class="chip ' + DB.STATUS[k].cls + '" title="' + DB.STATUS[k].desc + '">' + DB.statusName(k) + ' ' + e.st[k] + '</span>').join('');
      el.innerHTML = intentHtml +
        (e.block > 0 ? '<div class="enemy-block">⛨ ' + e.block + '</div>' : '') +
        '<div class="enemy-art">' + (DB.artForEnemy(e) ? artImg(DB.artForEnemy(e), 'enemyimg') : '') + DB.sigSvg(e.sig) + '</div>' +
        '<div class="enemy-name">' + esc(e.name) + (e.tier === 'boss' ? '<span class="tier">BOSS</span>' : e.tier === 'elite' ? '<span class="tier">ELITE</span>' : '') + '</div>' +
        '<div class="hpbar"><i style="width:' + pct + '%"></i><span>' + Math.max(0, e.hp) + ' / ' + e.maxHp + '</span></div>' +
        '<div class="statuses">' + stChips + '</div>';
      if (e.tier === 'boss') el.classList.add('charging');
      el.addEventListener('click', () => onEnemyClick(i));
      rowEl.appendChild(el);
    });

    // 보스 패턴 예고
    const fc = $('#intentForecast');
    const boss = c.enemies.find((e) => e.tier === 'boss' && e.hp > 0) || c.enemies.find((e) => e.tier === 'elite' && e.hp > 0);
    if (boss) {
      const pat = E.previewIntents(boss);
      fc.innerHTML = '<span style="letter-spacing:.16em;color:var(--gold)">' + esc(boss.name) + ' 패턴</span>' +
        pat.map((it, i) => {
          let t = it.text || '';
          if (it.atk) t += ' ' + (it.atk.v + boss.st.str) * (boss.phase2Active ? 1 : 1) + (it.atk.hits > 1 ? '×' + it.atk.hits : '');
          else if (it.blk) t += ' ⛨' + it.blk;
          return '<span class="if-chip' + (i === 0 ? ' now' : '') + '">' + (i === 0 ? '▶ ' : '') + esc(t) + '</span>';
        }).join('<span style="opacity:.3">→</span>');
      fc.classList.remove('hidden');
    } else fc.classList.add('hidden');

    // 히어로
    const hero = $('#hero');
    const hst = DB.stances[run.stance];
    hero.style.setProperty('--sc', hst.color);
    const hchips = Object.keys(run.st).filter((k) => run.st[k] > 0).map((k) => '<span class="chip ' + DB.STATUS[k].cls + '" title="' + DB.STATUS[k].desc + '">' + DB.statusName(k) + ' ' + run.st[k] + '</span>').join('');
    hero.innerHTML = '<div class="hero-disc">' + artImg(DB.heroFace(run.stance), 'heroimg') + DB.sigSvg(hst.sig) + '</div>' +
      '<div class="hero-name">' + hst.name + '</div>' +
      '<div class="hero-chips">' + (run.block > 0 ? '<span class="chip" style="color:#9fd8ff;border-color:rgba(120,190,255,.5)">⛨ ' + run.block + '</span>' : '') + hchips + (run.charge > 0 ? '<span class="chip str">장전 ×' + run.charge + '</span>' : '') + '</div>';


    // 손패
    const hand = $('#hand');
    hand.innerHTML = '';
    run.hand.forEach((card, i) => {
      const el = buildCard(card);
      const playable = E.playable(run, card) && !c.over;
      el.classList.add(playable ? 'playable' : 'unplayable');
      if (ui.selected === card.uid) el.classList.add('selected');
      const n = run.hand.length;
      const mid = (n - 1) / 2;
      const off = i - mid;
      const fan = window.innerWidth > 860;
      el.style.setProperty('--rot', (fan ? off * 3.2 : 0).toFixed(1) + 'deg');
      el.style.setProperty('--dy', '0px');
      el.style.zIndex = String(10 + i);
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onCardClick(i, card); });
      hand.appendChild(el);
    });

    // 첫 전투 안내
    const hint = $('#battleHint');
    const isMobile = window.innerWidth <= 860;
    if (run.stats.fights <= 2 && !ui.hintDone && isMobile) {
      hint.classList.add('hidden');
      if (!ui.hintTimer) {
        ui.hintTimer = setTimeout(() => {
          ui.hintDone = true;
          toast('카드를 눌러 사용 · 오브를 끌어 개조');
        }, 700);
      }
    } else if (run.stats.fights <= 2 && !ui.hintDone) {
      hint.classList.remove('hidden');
      hint.innerHTML = '<b>카드</b>를 눌러 사용 · <b>오브를 카드로 끌어</b> 영구 개조 · 적 위의 <b>의도</b>를 보고 방어 타이밍을 잡으세요';
      if (!ui.hintTimer) {
        ui.hintTimer = setTimeout(() => { ui.hintDone = true; const h = $('#battleHint'); if (h) h.classList.add('hidden'); }, 14000);
      }
    } else hint.classList.add('hidden');

    // 에너지 · 오브
    $('#energyCore').innerHTML = '<b>' + run.energy + '</b><i>/' + run.maxEnergy + '</i>';
    $('#btnEndTurn').classList.toggle('pulse', !c.over && run.hand.every((x) => !E.playable(run, x)));
    renderOrbRail();
    renderBattleLog();
  }

  function renderBattleLog() {
    const el = $('#battleLog');
    el.innerHTML = ui.log.slice(-5).map((t) => '<div>' + esc(t) + '</div>').join('');
  }

  function renderOrbRail() {
    const rail = $('#orbRail');
    rail.innerHTML = '';
    if (!run || !run.orbs.length) return;
    const groups = {};
    run.orbs.forEach((o, i) => { (groups[o.type] = groups[o.type] || []).push(i); });
    Object.keys(groups).forEach((type) => {
      const def = DB.orbs[type];
      const idxs = groups[type];
      const el = document.createElement('div');
      el.className = 'orb' + (ui.armedOrb >= 0 && run.orbs[ui.armedOrb] && run.orbs[ui.armedOrb].type === type ? ' armed' : '');
      el.style.setProperty('--h', def.hue);
      el.innerHTML = DB.sigSvg(def.sig) + '<span class="cnt">' + idxs.length + '</span>';
      el.title = def.name + ' — ' + def.desc;
      el.dataset.type = type;
      el.addEventListener('pointerdown', (ev) => startOrbDrag(ev, idxs[0], def));
      rail.appendChild(el);
    });
  }

  function startOrbDrag(ev, orbIndex, def) {
    ev.preventDefault();
    const orb = run.orbs[orbIndex];
    if (!orb) return;
    const ghost = document.createElement('div');
    ghost.className = 'orb-ghost';
    ghost.style.setProperty('--h', def.hue);
    ghost.style.left = ev.clientX + 'px';
    ghost.style.top = ev.clientY + 'px';
    document.body.appendChild(ghost);
    let moved = false;
    const move = (e) => {
      moved = true;
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
      const el = document.elementFromPoint(e.clientX, e.clientY);
      $$('.card').forEach((c) => c.classList.remove('crafting-target'));
      const cardEl = el && el.closest ? el.closest('.card') : null;
      if (cardEl) cardEl.classList.add('crafting-target');
    };
    const up = (e) => {
      ghost.remove();
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      $$('.card').forEach((c) => c.classList.remove('crafting-target'));
      if (!moved) {
        ui.armedOrb = (ui.armedOrb >= 0) ? -1 : orbIndex;
        toast(ui.armedOrb >= 0 ? def.name + ' 장착 — 카드를 선택하세요' : '오브 장착 해제');
        render();
        return;
      }
      ui.suppress = Date.now() + 260;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cardEl = el && el.closest ? el.closest('.card') : null;
      ui.suppress = Date.now() + 320;
      if (cardEl && cardEl.dataset.uid) openCraft(cardEl.dataset.uid, orb.type);
      else { ui.armedOrb = -1; render(); }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  function onCardClick(i, card) {
    if (ui.suppress && Date.now() < ui.suppress) return;
    if (!run.combat || run.combat.over) return;
    if (!E.playable(run, card)) { toast('에너지가 부족하다', 'bad'); $('#energyCore').classList.add('empty'); setTimeout(() => $('#energyCore').classList.remove('empty'), 320); return; }
    if (ui.armedOrb >= 0) { openCraft(card.uid, run.orbs[ui.armedOrb].type); return; }
    const alive = E.aliveEnemies(run);
    if (E.needsTarget(card) && alive.length > 1) {
      ui.selected = card.uid; ui.targeting = i;
      renderBattle();
      toast('공격할 적을 선택하세요');
      return;
    }
    if (E.needsTarget(card) && alive.length === 0) return;
    const tgt = E.needsTarget(card) ? run.combat.enemies.indexOf(alive[0]) : undefined;
    doPlay(i, card, tgt);
  }

  function onEnemyClick(idx) {
    if (ui.targeting !== null) {
      const card = run.hand[ui.targeting];
      if (!card) return;
      const i = ui.targeting;
      ui.targeting = null; ui.selected = null;
      doPlay(i, card, idx);
    }
  }

  function doPlay(i, card, tgt) {
    const el = $('.card[data-uid="' + card.uid + '"]');
    const r = E.playCard(run, i, tgt);
    if (!r.ok) { toast(r.reason || '사용 불가', 'bad'); return; }
    if (el) {
      const rect = el.getBoundingClientRect();
      const clone = el.cloneNode(true);
      clone.classList.add('fly');
      clone.style.left = rect.left + 'px';
      clone.style.top = rect.top + 'px';
      clone.style.width = rect.width + 'px';
      clone.style.height = rect.height + 'px';
      document.body.appendChild(clone);
      requestAnimationFrame(() => {
        clone.style.left = (window.innerWidth / 2 - rect.width / 2) + 'px';
        clone.style.top = '26%';
        clone.style.transform = 'scale(.6)';
        clone.style.opacity = '0';
      });
      setTimeout(() => clone.remove(), 420);
    }
    ui.selected = null; ui.targeting = null;
    AU.sfx('play');
    renderBattle();
    playEvents(r.ev);
  }

  function playEvents(evList, done) {
    if (!evList || !evList.length) { if (done) done(); return; }
    ui.busy = true;
    let delay = 0;
    let ended = false;
    evList.forEach((ev) => {
      const step = ev.t === 'turn' ? 0 : ev.t === 'log' ? 0 : 78;
      delay += step;
      setTimeout(() => applyEvent(ev), delay);
      if (ev.t === 'win') ended = 'win';
      if (ev.t === 'lose') ended = 'lose';
    });
    setTimeout(() => {
      ui.busy = false;
      if (done) done();
      if (ended === 'win') resolveWin();
      else if (ended === 'lose') resolveLose();
    }, delay + 260);
  }

  function applyEvent(ev) {
    if (!run || !run.combat) return;
    const c = run.combat;
    switch (ev.t) {
      case 'log':
        ui.log.push(ev.text); renderBattleLog(); break;
      case 'dmg': {
        AU.sfx(ev.crit ? 'crit' : 'hit');
        if (ev.side === 'foe') {
          const el = $$('#enemyRow .enemy')[ev.idx];
          if (el) {
            const p = rectCenter(el);
            popup('-' + ev.v, p.x, p.y - 10, ev.crit ? 'crit' : '');
            el.classList.add('shake');
            setTimeout(() => el.classList.remove('shake'), 340);
            if (ev.crit) { el.classList.add('shake-hard'); setTimeout(() => el.classList.remove('shake-hard'), 500); }
            if (ev.v >= 18) { flash('rgba(255,200,120,.35)'); }
          }
        } else {
          const p = rectCenter($('#hero'));
          popup('-' + ev.v, p.x, p.y, '');
          const app = $('#screen');
          app.classList.add(ev.v >= 15 ? 'shake-hard' : 'shake');
          setTimeout(() => app.classList.remove('shake', 'shake-hard'), 500);
          if (ev.blocked > 0) popup('⛨' + ev.blocked, p.x - 46, p.y - 6, 'block');
        }
        break;
      }
      case 'blk': {
        AU.sfx('block');
        if (ev.side === 'me') { const p = rectCenter($('#hero')); popup('⛨+' + ev.v, p.x + 20, p.y, 'block'); }
        else { const el = $$('#enemyRow .enemy')[ev.idx]; if (el) { const p = rectCenter(el); popup('⛨+' + ev.v, p.x, p.y - 20, 'block'); } }
        renderTopbar();
        break;
      }
      case 'heal': {
        AU.sfx('heal');
        if (ev.side === 'me') { const p = rectCenter($('#hero')); popup('+' + ev.v, p.x, p.y - 14, 'heal'); }
        break;
      }
      case 'hpx': {
        const p = rectCenter($('#hero'));
        popup('-' + ev.v, p.x - 26, p.y, '');
        break;
      }
      case 'status': {
        AU.sfx('status');
        const label = DB.statusName(ev.key) + (ev.v > 0 ? ' +' + ev.v : ' ' + ev.v);
        if (ev.side === 'me') { const p = rectCenter($('#hero')); popup(label, p.x + 44, p.y - 8, 'status'); }
        else { const el = $$('#enemyRow .enemy')[ev.idx]; if (el) { const p = rectCenter(el); popup(label, p.x, p.y + 6, 'status'); } }
        break;
      }
      case 'kill': {
        AU.sfx('crit');
        const el = $$('#enemyRow .enemy')[ev.idx];
        if (el) {
          const p = rectCenter(el);
          particles(16, p.x, p.y, '#ff9fb0');
          el.classList.add('dead');
        }
        break;
      }
      case 'phase': {
        AU.sfx('boss');
        const el = $$('#enemyRow .enemy')[ev.idx];
        if (el) {
          const p = rectCenter(el);
          particles(26, p.x, p.y, '#ff6b8a');
          flash('rgba(255,60,90,.55)');
        }
        banner('제2형태', ev.text || '', 'rgba(255,70,90,.3)');
        toast(ev.text || '보스가 변했다', 'bad');
        break;
      }
      case 'bleedTick': {
        if (ev.side === 'foe') {
          const el = $$('#enemyRow .enemy')[ev.idx];
          if (el) { const p = rectCenter(el); popup('출혈 ' + ev.v, p.x - 30, p.y, 'status'); }
        } else {
          const p = rectCenter($('#hero'));
          popup('출혈 ' + ev.v, p.x - 40, p.y, '');
        }
        break;
      }
      case 'win': break;
      case 'lose': break;
      case 'energy': {
        const p = rectCenter($('#energyCore'));
        popup('+에너지 ' + ev.v, p.x, p.y - 20, 'heal');
        break;
      }
    }
  }

  function resolveWin() {
    if (!run.combat || !run.combat.over || ui.resolving) return;
    ui.resolving = true;
    const wasBoss = run.combatTier === 'boss';
    E.finishCombat(run);
    if (wasBoss) {
      AU.sfx('fanfare');
      flash('rgba(255,220,140,.9)');
      particles(60, window.innerWidth / 2, window.innerHeight * .42, '#ffd479');
      banner('BOSS SLAIN', run.combat.enemies[0].name, 'rgba(255,220,140,.34)');
      setTimeout(() => { ui.resolving = false; go('reward'); }, 1500);
    } else {
      setTimeout(() => { ui.resolving = false; go('reward'); }, 420);
    }
  }

  function resolveLose() {
    if (ui.resolving) return;
    ui.resolving = true;
    AU.sfx('lose');
    flash('rgba(255,40,70,.75)');
    const app = $('#screen');
    app.classList.add('shake-hard');
    setTimeout(() => {
      app.classList.remove('shake-hard');
      ui.resolving = false;
      finishRun(false);
    }, 900);
  }

  function endTurn() {
    if (!run.combat || run.combat.over || ui.busy) return;
    AU.sfx('turn');
    const r = E.endTurn(run);
    playEvents(r.ev, () => { AU.sfx('draw'); renderBattle(); saveRun(); });
  }

  /* ═══════════════ 보상 ═══════════════ */
  function renderReward() {
    const rw = run.reward;
    if (!rw) { go('map'); return; }
    const t = rw.tier;
    const isBoss = t === 'boss';
    $('#rewardTitle').textContent = isBoss ? '보스 격파' : t === 'elite' ? '정예 격파' : '승리';
    $('#rewardSub').textContent = isBoss ? '심연이 조금 더 가까워졌다 — 전리품을 챙기시오' : '전리품을 챙기시오';
    const wrap = $('#rewardGrid');
    wrap.innerHTML = '';
    wrap.className = 'reward-body';

    // 획득물
    const gains = document.createElement('div');
    gains.className = 'reward-gains';
    const gold = document.createElement('div');
    gold.className = 'gain-chip gold';
    gold.innerHTML = '<span>◉</span> +' + rw.gold + ' 골드';
    gains.appendChild(gold);
    rw.orbs.forEach((type, i) => {
      const def = DB.orbs[type];
      const el = document.createElement('div');
      el.className = 'gain-chip gain-orb' + (rw.orbTaken[i] ? ' taken' : '');
      el.style.setProperty('--h', def.hue);
      el.innerHTML = '<div class="ob">' + OSIG(type) + '</div><div><b>' + def.name + '</b><span>' + def.desc + '</span></div>';
      el.addEventListener('click', () => {
        E.takeRewardOrb(run, i);
        el.classList.add('taken');
        toast(def.name + ' 획득', 'good');
        renderTopbar(); saveRun();
      });
      gains.appendChild(el);
    });
    wrap.appendChild(gains);

    // 보스 격파 시 TOP3 박제
    if (isBoss && run.topCards && run.topCards.length) {
      const t3 = document.createElement('div');
      t3.className = 'reward-top3';
      t3.innerHTML = '<div class="rt3-h">이번 판 최강 개조 카드</div>' + run.topCards.map((c, i) =>
        '<div class="rt3-i"><span class="r">' + (i + 1) + '</span><b>' + esc(c.name) + '</b><span class="d">' + hl(c.text) + '</span><span class="p">' + c.power + '</span></div>').join('');
      wrap.appendChild(t3);
    }

    // 카드 선택
    const sec = document.createElement('div');
    sec.className = 'reward-cards';
    if (!rw.cardTaken) {
      const label = document.createElement('div');
      label.className = 'rw-label';
      label.textContent = '카드 1장 선택';
      sec.appendChild(label);
      const rowEl = document.createElement('div');
      rowEl.className = 'rw-row';
      rw.cards.forEach((id, i) => {
        const card = E.makeCard(id);
        const box = document.createElement('div');
        box.className = 'reward-card';
        const el = buildCard(card);
        el.addEventListener('click', () => {
          E.takeRewardCard(run, i);
          AU.sfx('draw');
          toast(DB.cards[id].name + ' 획득', 'good');
          saveRun(); renderReward();
        });
        box.appendChild(el);
        rowEl.appendChild(box);
      });
      sec.appendChild(rowEl);
    } else {
      const n = document.createElement('div');
      n.className = 'empty-note';
      n.textContent = '카드 획득 완료';
      sec.appendChild(n);
    }
    wrap.appendChild(sec);
    $('#btnSkipReward').classList.toggle('hidden', rw.cardTaken);
    $('#btnLeaveReward').textContent = run.afterCombat && run.afterCombat.wasBoss && run.map.act >= 3 ? '심연으로' : '계속';
  }

  function leaveReward() {
    if (!run.reward) return;
    const res = E.closeReward(run);
    saveRun();
    if (res.choice) go('endless');
    else go('map');
  }

  /* ═══════════════ 휴식 ═══════════════ */
  function renderRest() {
    const done = run.rest && run.rest.done;
    $('#btnRest').disabled = done;
    $('#btnForge').disabled = done;
    if (done) {
      $('#restLeft').innerHTML = '<button class="btn btn-primary" id="btnRestGo">계속</button>';
      $('#btnRestGo').addEventListener('click', () => { E.advanceRow(run); go('map'); });
    } else {
      $('#restLeft').innerHTML = '현재 체력 ' + run.hp + ' / ' + run.maxHp;
    }
  }

  /* ═══════════════ 상점 ═══════════════ */
  function renderShop() {
    const s = run.shop;
    if (!s) { go('map'); return; }
    const body = $('#shopBody');
    body.innerHTML = '';
    const sec1 = document.createElement('div');
    sec1.className = 'shop-sec';
    sec1.innerHTML = '<h3>카드</h3>';
    const row1 = document.createElement('div');
    row1.className = 'shop-row';
    s.cards.forEach((it, i) => {
      const d = document.createElement('div');
      d.className = 'shop-item' + (it.sold ? ' sold' : '') + (run.gold < it.price ? ' too-poor' : '');
      const el = buildCard(E.makeCard(it.id));
      el.style.pointerEvents = 'none';
      d.appendChild(el);
      const p = document.createElement('div');
      p.className = 'price';
      p.textContent = it.sold ? '판매 완료' : '◉ ' + it.price;
      d.appendChild(p);
      d.addEventListener('click', () => {
        const r = E.shopBuyCard(run, i);
        if (!r.ok) return toast(r.reason, 'bad');
        AU.sfx('coin');
        toast(DB.cards[it.id].name + ' 구매', 'good');
        renderTopbar(); renderShop(); saveRun();
      });
      row1.appendChild(d);
    });
    sec1.appendChild(row1);
    body.appendChild(sec1);

    const sec2 = document.createElement('div');
    sec2.className = 'shop-sec';
    sec2.innerHTML = '<h3>오브</h3>';
    const row2 = document.createElement('div');
    row2.className = 'shop-row';
    s.orbs.forEach((it, i) => {
      const def = DB.orbs[it.type];
      const d = document.createElement('div');
      d.className = 'shop-item' + (it.sold ? ' sold' : '') + (run.gold < it.price ? ' too-poor' : '');
      d.style.width = '210px';
      d.innerHTML = '<div class="orb-pick" style="--h:' + def.hue + '"><div class="ob">' + OSIG(it.type) + '</div><div><b>' + def.name + '</b><span>' + def.desc + '</span></div></div><div class="price">' + (it.sold ? '판매 완료' : '◉ ' + it.price) + '</div>';
      d.addEventListener('click', () => {
        const r = E.shopBuyOrb(run, i);
        if (!r.ok) return toast(r.reason, 'bad');
        AU.sfx('coin');
        toast(def.name + ' 구매', 'good');
        renderTopbar(); renderShop(); saveRun();
      });
      row2.appendChild(d);
    });
    sec2.appendChild(row2);
    body.appendChild(sec2);

    const sec3 = document.createElement('div');
    sec3.className = 'shop-sec';
    sec3.innerHTML = '<h3>서비스</h3>';
    const rm = document.createElement('div');
    rm.className = 'shop-item' + (s.remove.sold ? ' sold' : '') + (run.gold < s.remove.price ? ' too-poor' : '');
    rm.style.padding = '16px';
    rm.innerHTML = '<div style="font-size:13px;font-weight:800">카드 제거</div><div style="font-size:11px;color:var(--muted)">덱에서 1장을 영구히 지운다</div><div class="price">' + (s.remove.sold ? '사용 완료' : '◉ ' + s.remove.price) + '</div>';
    rm.addEventListener('click', () => {
      if (s.remove.sold) return;
      if (run.gold < s.remove.price) return toast('골드 부족', 'bad');
      openDeck({ removeMode: true });
    });
    sec3.appendChild(rm);
    body.appendChild(sec3);
  }

  /* ═══════════════ 이벤트 ═══════════════ */
  function renderEvent() {
    const evt = run.currentEvent;
    if (!evt) { E.advanceRow(run); go('map'); return; }
    $('#eventTitle').textContent = evt.title;
    $('#eventText').textContent = evt.text;
    const box = $('#eventChoices');
    box.innerHTML = '';
    evt.choices.forEach((ch, i) => {
      const b = document.createElement('button');
      b.className = 'event-choice';
      b.textContent = ch.label;
      if (ch.req && ch.req.indexOf('gold:') === 0) {
        const need = parseInt(ch.req.split(':')[1], 10);
        if (run.gold < need) { b.disabled = true; b.style.opacity = .4; }
      }
      b.addEventListener('click', () => {
        const out = E.eventChoice(run, i);
        const lines = (out.lines || []).join(' · ');
        toast(lines || '아무 일도 없었다', out.orbs && out.orbs.length ? 'good' : '');
        renderTopbar();
        saveRun();
        const wrap = document.createElement('div');
        wrap.className = 'event-choices';
        wrap.innerHTML = '<div class="empty-note">' + esc(lines) + '</div>';
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary';
        btn.textContent = '계속';
        btn.addEventListener('click', () => { E.advanceRow(run); go('map'); });
        box.innerHTML = '';
        box.appendChild(wrap);
        box.appendChild(btn);
      });
      box.appendChild(b);
    });
  }

  /* ═══════════════ 무한 심연 ═══════════════ */
  function renderEndless() {
    $('#epSig').innerHTML = DB.sigSvg('spiral');
    $('#endlessStat').innerHTML = '현재 ' + (run.endless.depth || 0) + '층 · 최고 기록 ' + Math.max(meta.bestEndless, run.endless.depth) + '층<br>체력 ' + run.hp + '/' + run.maxHp + ' · 오브 ' + run.orbs.length + '개';
  }

  /* ═══════════════ 결과 ═══════════════ */
  function finishRun(victory) {
    if (!run) return;
    if (victory) { AU.sfx('fanfare'); if (run.endless.on) { AU.music('battle'); } }
    run.phase = victory ? 'victory' : 'dead';
    const clears = victory ? 1 : 0;
    meta.runs = (meta.runs || 0) + 1;
    meta.clears = (meta.clears || 0) + clears;
    meta.runsByStance[run.stance] = (meta.runsByStance[run.stance] || 0) + 1;
    if (victory) {
      meta.clearsByStance[run.stance] = (meta.clearsByStance[run.stance] || 0) + 1;
      if (run.endless.on) meta.bestEndless = Math.max(meta.bestEndless || 0, run.endless.depth);
      else meta.bestClear = true;
    }
    if (run.endless.on) meta.bestEndless = Math.max(meta.bestEndless || 0, run.endless.depth);
    run.earned.forEach((id) => { if (!meta.ach[id]) meta.ach[id] = Date.now(); });
    (run.titles || []).forEach((t) => { if (meta.titles.indexOf(t) < 0) meta.titles.push(t); });
    // 도감: 타락 카드
    (run.crafted || []).forEach((c) => {
      if (!meta.corruptLog.some((x) => x.uid === c.uid && x.at === c.at)) meta.corruptLog.push(c);
    });
    meta.corruptLog.sort((a, b) => b.power - a.power);
    meta.corruptLog = meta.corruptLog.slice(0, 60);
    const tops = E.topCards(run, 3);
    if (tops.length) {
      meta.bestCards.push({ at: Date.now(), stance: run.stance, cards: tops, win: victory });
      meta.bestCards = meta.bestCards.slice(-30);
    }
    saveMeta();
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    go('result');
    if (victory) {
      flash('rgba(255,220,140,.9)');
      particles(70, window.innerWidth / 2, window.innerHeight * .4, '#ffd479');
      banner('CLEAR', '심연이 잠시 눈을 감았다', 'rgba(255,220,140,.3)');
    }
    ui.resolving = false;
  }

  function renderResult() {
    const win = run.phase === 'victory';
    const t = $('#resultTitle');
    t.textContent = win ? (run.endless.on ? '심연 ' + run.endless.depth + '층' : '클리어') : '사망';
    t.classList.toggle('win', win);
    $('#resultSub').textContent = win
      ? (run.endless.on ? '무한 심연에서 살아 돌아왔다' : '3층을 모두 돌파했다 — 오브 크래프터')
      : '여기서 끝났다. 다음엔 다를 것이다.';
    const st = run.stats;
    $('#resultStats').innerHTML = [
      ['도달', run.endless.on ? '심연 ' + run.endless.depth + '층' : 'ACT ' + run.map.act],
      ['처치', st.kills],
      ['보스', st.bosses],
      ['개조', run.crafted.length],
      ['총 피해', st.damage],
      ['받은 피해', st.taken]
    ].map(([k, v]) => '<div class="rs-item"><b>' + v + '</b><span>' + k + '</span></div>').join('');

    const tops = E.topCards(run, 3);
    $('#top3').innerHTML = tops.map((c, i) =>
      '<div class="top3-item' + (c.corrupt ? ' corrupt' : '') + '"><div class="rank">' + (i + 1) + '</div><div><div class="t3n">' + esc(c.name) + (c.corrupt ? ' ☠' : '') + '</div><div class="t3d">' + hl(c.text) + '</div></div><div class="pw">전투력 ' + c.power + '</div></div>'
    ).join('') || '<div class="empty-note">개조한 카드가 없다</div>';

    const badges = [];
    run.earned.forEach((id) => { const a = DB.achievements[id]; if (a) badges.push('<span class="badge">' + a.name + '</span>'); });
    (run.titles || []).forEach((x) => badges.push('<span class="badge">칭호 · ' + x + '</span>'));
    $('#unlocked').innerHTML = badges.join('');
    $('#resultSeed').textContent = DB.seedCode(run.seed);
  }

  /* ═══════════════ 시드 코드 입력 ═══════════════ */
  function startWithSeed(seed) {
    if (!seed) { toast('코드를 알아볼 수 없다', 'bad'); return; }
    ui.pendingSeed = seed;
    closeModal();
    AU.sfx('click');
    toast('시드 ' + DB.seedCode(seed) + ' — 태세를 고르시오', 'good');
    go('stance');
  }
  function openSeedImport() {
    const body = document.createElement('div');
    body.className = 'seed-import';
    body.innerHTML =
      '<p class="si-note">공유받은 코드를 넣으면 <b>같은 지도·같은 보상</b>으로 시작한다.<br>예: OC-1QVRZFY (그 판 시드) · OC26W51-RZFY (이번 주 시드)</p>' +
      '<input id="seedInput" class="seed-input" type="text" placeholder="OC-XXXXXXX" maxlength="24" autocomplete="off" spellcheck="false">';
    const submit = () => {
      const raw = ($('#seedInput') || {}).value || '';
      const wk = DB.weeklySeed();
      let seed = String(raw).trim().toUpperCase() === wk.code ? wk.seed : DB.parseSeedCode(raw);
      startWithSeed(seed);
    };
    openModal('시드 코드로 시작', body, [
      { label: '닫기', onClick: closeModal },
      { label: '이 코드로 도전', primary: true, onClick: submit }
    ], true);
    const inp = $('#seedInput');
    if (inp) {
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => inp.focus(), 60);
    }
  }

  /* ═══════════════ 후원 ─══════════════ */
  function openSupport() {
    const body = document.createElement('div');
    body.className = 'support-body';
    body.innerHTML =
      '<p class="sb-quote">“운과 실력, 둘 다 없으면 죽는다.”<br>그 게임을 혼자 만들고 있습니다.</p>' +
      '<button class="btn btn-primary" id="btnSupportGo">' + SUPPORT.label + '</button>' +
      '<p class="sb-note">' + SUPPORT.note + '</p>';
    openModal('개발자 커피 한 잔 후원', body, [{ label: '닫기', primary: true, onClick: closeModal }], true);
    body.querySelector('#btnSupportGo').addEventListener('click', () => {
      AU.sfx('click');
      if (SUPPORT.url) window.open(SUPPORT.url, '_blank', 'noopener');
      else toast('후원 링크를 준비 중입니다 — 곧 열립니다', '');
    });
  }

  /* ═══════════════ 모달 ═══════════════ */
  function openModal(title, bodyHtml, foot, narrow) {
    $('#modal').classList.toggle('narrow', !!narrow);
    $('#modalTitle').textContent = title;
    const body = $('#modalBody');
    if (typeof bodyHtml === 'string') body.innerHTML = bodyHtml;
    else { body.innerHTML = ''; body.appendChild(bodyHtml); }
    const footEl = $('#modalFoot');
    footEl.innerHTML = '';
    (foot || []).forEach((b) => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.primary ? 'btn-primary' : 'btn-ghost');
      btn.textContent = b.label;
      if (b.disabled) btn.disabled = true;
      btn.addEventListener('click', b.onClick);
      footEl.appendChild(btn);
    });
    $('#overlay').classList.remove('hidden');
  }
  function closeModal() { $('#overlay').classList.add('hidden'); ui.modalMode = null; }

  function openDeck(opts) {
    opts = opts || {};
    const grid = document.createElement('div');
    grid.className = 'deck-grid';
    const tools = document.createElement('div');
    tools.className = 'deck-tools';
    tools.innerHTML = '<span>덱 ' + run.deck.length + '장</span><span>·</span><span>오브 ' + run.orbs.length + '개 (오브를 누른 뒤 카드를 고르면 개조)</span>';
    const wrap = document.createElement('div');
    wrap.appendChild(tools);
    wrap.appendChild(grid);

    run.deck.forEach((card) => {
      const el = buildCard(card);
      el.style.width = '128px'; el.style.height = '180px'; el.style.margin = '0';
      el.style.setProperty('--rot', '0deg'); el.style.setProperty('--dy', '0px');
      el.addEventListener('click', () => {
        if (opts.removeMode) {
          if (run.deck.length <= 5) { toast('덱이 너무 적다', 'bad'); return; }
          const r = E.removeCard(run, card.uid, false);
          if (!r.ok) return toast(r.reason, 'bad');
          toast(DB.cards[card.id].name + ' 제거', 'good');
          renderTopbar(); saveRun(); closeModal(); renderShop();
          return;
        }
        openCraft(card.uid);
      });
      grid.appendChild(el);
    });

    openModal(opts.removeMode ? '카드 제거 — 1장 선택' : '덱', wrap, [{ label: '닫기', onClick: closeModal }]);
  }

  /* ── 개조 ── */
  function openCraft(cardUid, forcedType) {
    const card = E.findCard(run, cardUid);
    if (!card) return;
    const type = forcedType || null;
    const body = document.createElement('div');
    body.className = 'craft-center';
    // 개조 화면 배경 — 오브 아트 / 타락은 저주 아트
    const bgArt = type === 'corrupt' ? 'assets/art/card_curse.webp' : 'assets/art/card_orb.webp';
    body.innerHTML = '<div class="craft-bg" aria-hidden="true" style="background-image:url(' + bgArt + ')"></div>';
    const cardWrap = buildCard(card);
    cardWrap.style.width = '150px'; cardWrap.style.height = '212px'; cardWrap.style.margin = '0';
    body.appendChild(cardWrap);

    if (!type) {
      const counts = {};
      run.orbs.forEach((o) => { counts[o.type] = (counts[o.type] || 0) + 1; });
      if (!Object.keys(counts).length) {
        body.appendChild(notebox('보유한 오브가 없다. 전투 보상·상점·대장간에서 획득하자.'));
        openModal('개조', body, [{ label: '닫기', onClick: closeModal }]);
        return;
      }
      const opts = document.createElement('div');
      opts.className = 'craft-opts';
      Object.keys(counts).forEach((t) => {
        const def = DB.orbs[t];
        const b = document.createElement('button');
        b.className = 'craft-opt';
        b.innerHTML = '<span style="color:hsl(' + def.hue + ' 90% 65%)">' + OSIG(t) + '</span> ' + def.name + ' ×' + counts[t] + '<div style="font-size:10.5px;color:var(--muted);margin-top:3px">' + def.desc + '</div>';
        b.addEventListener('click', () => openCraft(cardUid, t));
        opts.appendChild(b);
      });
      body.appendChild(opts);
      openModal('어떤 오브를 바를까', body, [{ label: '닫기', onClick: closeModal }], true);
      return;
    }

    const def = DB.orbs[type];
    const idx = run.orbs.findIndex((o) => o.type === type);
    const head = document.createElement('div');
    head.style.cssText = 'font-size:12px;color:var(--muted);text-align:center;margin-top:4px';
    head.textContent = def.name + ' — ' + def.desc;
    body.appendChild(head);

    if (type === 'evolution') {
      const opts = document.createElement('div');
      opts.className = 'craft-opts';
      const choices = E.evolutionOptions(card);
      const labels = { dmg: '피해 +3', blk: '방어 +3', cost: '코스트 -1' };
      choices.forEach((c) => {
        const b = document.createElement('button');
        b.className = 'craft-opt';
        b.textContent = labels[c];
        b.addEventListener('click', () => doCraft(idx, card.uid, c, cardWrap));
        opts.appendChild(b);
      });
      body.appendChild(opts);
    } else {
      const labels = {
        amplify: '증폭한다 — 무작위 보조효과',
        transmute: '변질한다 — 무작위 속성',
        split: '복제한다 — 이 카드를 1장 더',
        corrupt: '☠ 타락시킨다 — 사기 옵션 2개 vs 부작용'
      };
      const opts = document.createElement('div');
      opts.className = 'craft-opts';
      const b = document.createElement('button');
      b.className = 'craft-opt';
      if (type === 'corrupt') b.style.cssText = 'border-color:rgba(255,64,98,.5);color:#ffc0cd;background:rgba(255,60,90,.08)';
      b.textContent = labels[type];
      b.addEventListener('click', () => doCraft(idx, card.uid, null, cardWrap));
      opts.appendChild(b);
      body.appendChild(opts);
      if (type === 'corrupt') {
        const warn = notebox('35% 확률로 무저주 대박 · 45% 부작용 1개 · 20% 부작용 2개');
        body.appendChild(warn);
      }
      if (type === 'split' && !(card.m.d || card.m.b || card.m.cost || (card.m.ex || []).length || card.m.aff || (card.m.cor || []).length)) {
        body.appendChild(notebox('개조되지 않은 카드는 복제할 수 없다'));
      }
    }
    openModal('오브 크래프팅', body, [{ label: '닫기', onClick: closeModal }], true);
  }

  function notebox(text) {
    const d = document.createElement('div');
    d.style.cssText = 'font-size:11.5px;color:var(--muted);text-align:center;line-height:1.6;max-width:320px';
    d.textContent = text;
    return d;
  }

  function doCraft(orbIndex, cardUid, option, cardEl) {
    const prevCard = E.findCard(run, cardUid);
    const prevText = prevCard ? DB.describe(prevCard).join(' · ') : '';
    const r = E.craft(run, orbIndex, cardUid, option);
    if (!r.ok) { toast(r.reason || '개조 실패', 'bad'); return; }
    ui.armedOrb = -1; /* 개조 후 장착 상태 해제 */
    bolt(cardEl);
    AU.sfx(r.effect === 'corrupt' && r.jackpot ? 'jackpot' : r.effect === 'corrupt' ? 'orb' : 'craftOk');
    flash('rgba(154,125,255,.5)');
    saveMeta(); saveRun();
    // 결과 연출
    const body = document.createElement('div');
    body.className = 'craft-center';
    const newCard = E.findCard(run, cardUid) || { uid: 'x', id: 'strike', m: { d: 0, b: 0, cost: 0, ex: [], aff: null, cor: [], used: [] } };
    const el = buildCard(newCard);
    el.style.width = '170px'; el.style.height = '240px'; el.style.margin = '0';
    body.appendChild(el);

    if (r.effect === 'corrupt') {
      const box = document.createElement('div');
      box.className = 'roll-reveal';
      r.boons.forEach((b, i) => {
        const d = document.createElement('div');
        d.className = 'roll-line boon';
        d.style.animationDelay = (i * 160) + 'ms';
        d.textContent = '▲ ' + (DB.boons.find((x) => x.id === b) || {}).name;
        box.appendChild(d);
      });
      r.curses.forEach((c, i) => {
        const d = document.createElement('div');
        d.className = 'roll-line curse';
        d.style.animationDelay = (600 + i * 160) + 'ms';
        d.textContent = '▼ ' + (DB.curses.find((x) => x.id === c) || {}).name;
        box.appendChild(d);
      });
      body.appendChild(box);
      body.appendChild(notebox(r.jackpot ? '대박 — 부작용 없음!' : '부작용이 붙었다…'));
      if (r.jackpot) {
        setTimeout(() => {
          flash('rgba(255,120,60,.9)');
          particles(70, window.innerWidth / 2, window.innerHeight * .45, '#ffd479');
          banner('JACKPOT', '부작용 없는 타락', 'rgba(255,190,80,.34)');
          const t = $('#toasts');
          const d = document.createElement('div');
          d.className = 'toast good';
          d.textContent = '칭호 해금 — 오브 도박꾼';
          t.appendChild(d);
          setTimeout(() => d.remove(), 2700);
        }, 900);
      } else {
        flash('rgba(255,60,90,.55)');
      }
    } else {
      const names = { dmg: '피해 +3', blk: '방어 +3', cost: '코스트 -1' };
      body.appendChild(notebox(r.name || names[r.effect] || '개조 완료'));
      const delta = document.createElement('div');
      delta.className = 'craft-delta';
      delta.innerHTML = '<span>' + hl(prevText) + '</span><span>→</span><b>' + hl(r.text) + '</b>';
      body.appendChild(delta);
    }
    toast('개조 성공 — ' + DB.cards[newCard.id].name + ' · 전투력 ' + r.power, 'good');
    const openResult = () => openModal('개조 결과', body, [
      { label: '덱 보기', onClick: () => openDeck({}) },
      { label: '확인', primary: true, onClick: () => { closeModal(); render(); } }
    ], true);
    if (r.effect === 'corrupt' && r.jackpot) {
      closeModal();
      setTimeout(openResult, 1500);
    } else {
      openResult();
    }
  }

  /* ═══════════════ 도감 ═══════════════ */
  function openCodex(tab) {
    tab = tab || 'record';
    const body = document.createElement('div');
    const tabs = document.createElement('div');
    tabs.className = 'codex-tabs';
    [['record', '기록'], ['corrupt', '타락 도감'], ['titles', '칭호 · 업적']].forEach(([k, label]) => {
      const b = document.createElement('button');
      b.className = 'mini-btn' + (tab === k ? ' on' : '');
      b.textContent = label;
      b.addEventListener('click', () => { closeModal(); openCodex(k); });
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    const list = document.createElement('div');
    list.className = 'codex-list';
    body.appendChild(list);

    if (tab === 'record') {
      const rows = [
        ['3층 클리어', meta.bestClear ? '달성' : '미달성'],
        ['무한 심연 최고', (meta.bestEndless || 0) + '층'],
        ['총 런', (meta.runs || 0) + '회'],
        ['클리어', (meta.clears || 0) + '회'],
        ['타락 카드 제작', (meta.corruptLog.length || 0) + '장'],
        ['이번 주 시드', DB.weeklySeed().code]
      ];
      ['blood', 'star', 'iron'].forEach((s) => {
        const r = meta.runsByStance[s] || 0, c = meta.clearsByStance[s] || 0;
        if (r) rows.push([DB.stances[s].name, c + ' / ' + r + ' (' + Math.round((c / r) * 100) + '%)']);
      });
      list.innerHTML = rows.map(([k, v]) => '<div class="codex-row"><div><div class="crn">' + k + '</div></div><div class="crp">' + v + '</div></div>').join('');
      if (meta.bestCards.length) {
        const last = meta.bestCards[meta.bestCards.length - 1];
        const t = document.createElement('div');
        t.className = 'top3-title';
        t.textContent = '최근 런 최강 카드';
        body.appendChild(t);
        const box = document.createElement('div');
        box.className = 'top3';
        box.innerHTML = last.cards.map((c, i) => '<div class="top3-item"><div class="rank">' + (i + 1) + '</div><div><div class="t3n">' + esc(c.name) + '</div><div class="t3d">' + hl(c.text) + '</div></div><div class="pw">' + c.power + '</div></div>').join('');
        body.appendChild(box);
      }
    } else if (tab === 'corrupt') {
      if (!meta.corruptLog.length) list.innerHTML = '<div class="empty-note">아직 타락 카드를 만들지 않았다.<br>타락의 오브로 도박해 보자.</div>';
      else list.innerHTML = meta.corruptLog.map((c) =>
        '<div class="codex-row' + (c.jackpot ? ' jackpot' : '') + '"><div><div class="crn">' + esc(c.name) + (c.jackpot ? ' ✦대박' : '') + '</div><div class="crd">' + hl(c.text) + '</div></div><div class="crp">전투력 ' + c.power + '</div></div>'
      ).join('');
    } else {
      const ach = Object.keys(DB.achievements).map((id) => {
        const a = DB.achievements[id];
        const got = !!meta.ach[id];
        return '<div class="codex-row" style="opacity:' + (got ? 1 : .45) + '"><div><div class="crn">' + (got ? '✦ ' : '· ') + a.name + '</div><div class="crd">' + a.desc + '</div></div><div class="crp">' + (got ? '달성' : '—') + '</div></div>';
      }).join('');
      list.innerHTML = '<div class="crn" style="margin-bottom:6px;color:var(--gold)">칭호</div>' + (meta.titles.length ? meta.titles.map((t) => '<span class="badge" style="margin:0 4px 6px 0">' + esc(t) + '</span>').join('') : '<div class="empty-note">아직 칭호가 없다</div>') + '<div class="crn" style="margin:14px 0 6px;color:var(--gold)">업적</div>' + ach;
    }
    openModal('도감 · 기록', body, [{ label: '닫기', onClick: closeModal }]);
  }

  /* ═══════════════ 이벤트 바인딩 ═══════════════ */
  $('#btnNew').addEventListener('click', () => { ui.pendingSeed = null; run = null; go('stance'); });
  $('#btnContinue').addEventListener('click', () => {
    const r = loadRun();
    if (!r) return toast('저장된 런이 없다', 'bad');
    run = r; go('map'); resumePhase();
  });
  $('#btnCodex').addEventListener('click', () => openCodex('record'));
  $('#btnResultCodex').addEventListener('click', () => openCodex('record'));
  $('#btnDeck').addEventListener('click', () => openDeck({}));
  $('#btnMenu').addEventListener('click', () => {
    openModal('메뉴', '<div class="empty-note">' + (run ? DB.stances[run.stance].name + ' · ACT ' + run.map.act + ' · 체력 ' + run.hp + '/' + run.maxHp : '') + '</div>', [
      { label: '도감', onClick: () => { closeModal(); openCodex('record'); } },
      { label: '후원', onClick: () => { closeModal(); openSupport(); } },
      { label: '처음으로', onClick: () => { closeModal(); if (confirm('타이틀로 돌아갈까? (런은 저장됩니다)')) go('title'); } },
      { label: '닫기', primary: true, onClick: closeModal }
    ]);
  });
  $('#btnHome').addEventListener('click', () => {
    if (confirm('타이틀로 돌아갈까? (런은 저장됩니다)')) go('title');
  });
  $('#modalClose').addEventListener('click', closeModal);
  $('#overlay').addEventListener('click', (e) => { if (e.target === $('#overlay')) closeModal(); });
  $('#btnEndTurn').addEventListener('click', endTurn);
  $('#btnSkipReward').addEventListener('click', () => { E.skipReward(run); renderReward(); saveRun(); });
  $('#btnLeaveReward').addEventListener('click', leaveReward);
  $('#btnRest').addEventListener('click', () => {
    const healed = E.restHeal(run);
    AU.sfx('heal');
    toast('체력 +' + healed, 'good');
    renderTopbar(); saveRun(); renderRest();
  });
  $('#btnForge').addEventListener('click', () => {
    E.restForge(run);
    AU.sfx('craftOk');
    toast('진화의 오브 획득', 'good');
    saveRun(); renderRest(); openDeck({});
  });
  $('#btnLeaveShop').addEventListener('click', () => { E.advanceRow(run); go('map'); });
  $('#btnEndlessGo').addEventListener('click', () => { E.endlessStep(run); go('battle'); });
  $('#btnEndlessStop').addEventListener('click', () => { E.winRun(run); finishRun(true); });
  $('#btnAgain').addEventListener('click', () => { ui.pendingSeed = null; run = null; go('stance'); });

  /* ── 주간 시드 · 공유 코드 ── */
  $('#btnSeedCopy').addEventListener('click', () => {
    const line = $('#seedLine');
    copyText((line && line.dataset.code) || DB.weeklySeed().code);
  });
  $('#btnSeedRun').addEventListener('click', () => {
    const wk = DB.weeklySeed();
    ui.pendingSeed = wk.seed;
    AU.sfx('click');
    toast('주간 시드 ' + wk.code + ' — 태세를 고르시오', 'good');
    go('stance');
  });
  $('#btnSeedShare').addEventListener('click', () => { if (run) copyText(DB.seedCode(run.seed)); });
  $('#btnSeedInput').addEventListener('click', openSeedImport);
  $$('[data-support]').forEach((b) => b.addEventListener('click', () => { AU.sfx('click'); openSupport(); }));
  AU.mount();

  document.addEventListener('keydown', (e) => {
    if (ui.screen !== 'battle') return;
    if (e.key >= '1' && e.key <= '9') {
      const i = parseInt(e.key, 10) - 1;
      if (run.hand[i]) onCardClick(i, run.hand[i]);
    } else if (e.key === ' ') { e.preventDefault(); endTurn(); }
    else if (e.key === 'Escape') { ui.selected = null; ui.targeting = null; closeModal(); renderBattle(); }
  });

  /* 시작 */
  window.OGB = { get run() { return run; }, set run(v) { run = v; }, ui: ui, go: go, render: render, openDeck: openDeck, openCraft: openCraft, endTurn: endTurn, meta: () => meta, audio: AU, support: openSupport, seedCode: (s) => DB.seedCode(s), weeklySeed: () => DB.weeklySeed() };
  AU.music('battle');
  render();
})();
