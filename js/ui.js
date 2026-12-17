/* 오브 크래프터 — UI · 연출 · 입력 (v2.0 게임성·타격감·유물 대개편)
 * 엔진 위에 얹는 얇은 층 + 캔버스 VFX 레이어(js/vfx.js) 연동 */
(function () {
  'use strict';
  const E = window.Engine, DB = window.DB, VFX = window.VFX;
  const GL = window.GLOSSARY;   /* v4.0 키워드 도감 */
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
  const RARITY = { basic: '기본', common: '일반', uncommon: '희귀', rare: '전설' };

  let meta = loadMeta();
  let run = null;
  let ui = {
    screen: 'title', selected: null, targeting: null, armedOrb: -1,
    busy: false, log: [], resolving: false, modalMode: null,
    pendingSeed: null, pendingLabel: '', hintDone: false, hintTimer: null, hintOpen: false,
    lastCardId: null, lastCardSig: null, lastCardStance: null,
    lastPointer: null, tipTimer: 0, bannerTimer: 0, lastHp: null,
    hoverCard: null, drag: null, bossIntroFor: null, lastPreview: null, hitstopLog: [],
    enemyHpPct: {}, hpGhostTimer: 0, kwFor: null, longPress: 0, camClass: null, logOpen: false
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
      r.relics = r.relics || [];
      r.relicFlags = r.relicFlags || {};
      if (r.combat && r.combat.enemies) r.combat.enemies.forEach((e) => { e.st = Object.assign({ curse: 0, thorns: 0 }, e.st || {}); });
      if (r.st) r.st = Object.assign({ curse: 0 }, r.st);
      r.currentEvent = DB.events.find((e) => e.id === (r.event && r.event.id)) || null;
      return r;
    } catch (e) { return null; }
  }

  /* ═══════════════ 유틸 ═══════════════ */
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function attrTip(s) { return esc(s).replace(/\n/g, '&#10;'); }
  function hl(s) { return esc(s).replace(/(-?\d+)/g, '<span class="hl">$1</span>'); }
  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  const OSIG = (t) => DB.sigSvg(DB.orbs[t].sig);
  const RSIG = (id) => DB.sigSvg(DB.relics[id].sig);
  const AU = window.OGAudio || { sfx: function () {}, music: function () {}, unlock: function () {}, mount: function () {}, syncUI: function () {} };

  /* 아트 <img> — 파일이 없거나 깨지면 부모에 imgfail 을 붙여 SVG 시길로 폴백 */
  function artImg(src, cls) {
    return '<img class="' + (cls || '') + '" src="' + esc(src) + '" alt="" loading="lazy" decoding="async" ' +
      'onerror="this.parentNode.classList.add(\'imgfail\')">';
  }
  function centerOf(el) {
    if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function enemyEl(i) { return $$('#enemyRow .enemy')[i] || null; }
  function enemyCenter(i) { const el = enemyEl(i); const sp = el && el.querySelector('.sprite'); return centerOf(sp || el); }
  function restartClass(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms || 520);
  }
  function settings() {
    if (!meta.settings) meta.settings = { speed: 1, shake: true };
    if (meta.settings.speed !== 2) meta.settings.speed = 1;
    if (typeof meta.settings.shake !== 'boolean') meta.settings.shake = true;
    return meta.settings;
  }
  function screenShake(hard) {
    if (!settings().shake) return;
    const el = $('#scr-battle');
    if (!el) return;
    el.classList.remove('screen-shake', 'screen-shake-hard'); void el.offsetWidth;
    el.classList.add(hard ? 'screen-shake-hard' : 'screen-shake');
    setTimeout(() => el.classList.remove('screen-shake', 'screen-shake-hard'), hard ? 600 : 360);
  }

  /* ── 카메라 펀치 줌 · 색수차 플래시 (v4.0) ──
     강타·치명타·보스 필살기·타락 대박에서 아레나 카메라가 살짝 밀려 들어간다. */
  function cameraPunch(kind) {
    const f = $('#battleField');
    if (!f) return;
    const cls = kind === 'kill' ? 'cam-kill' : (kind === 'soft' ? 'cam-punch-soft' : 'cam-punch');
    f.classList.remove('cam-punch', 'cam-punch-soft', 'cam-kill');
    void f.offsetWidth;
    f.classList.add(cls);
    clearTimeout(ui.camTimer);
    ui.camTimer = setTimeout(() => f.classList.remove('cam-punch', 'cam-punch-soft', 'cam-kill'), 560);
  }
  function aberration(strong) {
    const el = $('#caFlash');
    if (!el) return;
    el.classList.remove('go', 'strong');
    void el.offsetWidth;
    el.classList.add(strong ? 'strong' : 'go');
    clearTimeout(ui.caTimer);
    ui.caTimer = setTimeout(() => el.classList.remove('go', 'strong'), 520);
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

  function popup(html, x, y, cls, dur) {
    const d = document.createElement('div');
    d.className = 'pop v2 ' + (cls || '');
    d.innerHTML = html;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    if (dur) d.style.animationDuration = dur + 'ms';
    $('#popups').appendChild(d);
    setTimeout(() => d.remove(), dur || 950);
  }

  function flash(color) {
    const f = $('#flash');
    if (color) f.style.background = 'radial-gradient(circle at 50% 45%, ' + color + ', transparent 65%)';
    else f.style.background = 'radial-gradient(circle at 50% 45%, #fff, transparent 65%)';
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }
  function hitVignette() {
    const v = $('#hitVignette');
    if (!v) return;
    v.classList.remove('go'); void v.offsetWidth; v.classList.add('go');
  }

  /* DOM 파티클 (배너/잭팟 등 캔버스 밖 연출용) */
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

  /* ═══════════════ 툴팁 · 키워드 도감 (v4.0) ═══════════════ */
  function kwEntry(id) { return GL ? GL.entry(id) : null; }
  function kwTipHtml(id, full) {
    const k = kwEntry(id);
    if (!k) return '';
    const lines = full ? k.rule : [k.short];
    return '<div class="kw-tip" style="--kc:' + esc(k.color) + '">' +
      '<div class="kw-h"><b>' + esc(k.name) + '</b><i>' + esc(k.kind || '') + '</i></div>' +
      '<div class="kw-b">' + lines.map((l) => '<span>' + esc(l) + '</span>').join('') + '</div></div>';
  }
  function kwIdsOf(el) {
    if (!el || !el.dataset) return [];
    return String(el.dataset.kw || '').split(',').map((s) => s.trim()).filter(Boolean);
  }

  /* 카드 옆에 뜨는 슬더스식 키워드 패널 */
  function showKwTips(ids, anchorEl, full) {
    const box = $('#kwtips');
    if (!box) return;
    const list = (ids || []).filter((id) => kwEntry(id));
    if (!anchorEl || !list.length) { hideKwTips(); return; }
    box.innerHTML = list.map((id) => kwTipHtml(id, !!full)).join('');
    box.classList.remove('hidden', 'side-left');
    ui.kwFor = anchorEl;
    placeKwTips();
  }
  function placeKwTips() {
    const box = $('#kwtips');
    if (!box || box.classList.contains('hidden') || !ui.kwFor) return;
    const r = ui.kwFor.getBoundingClientRect ? ui.kwFor.getBoundingClientRect() : null;
    if (!r) return;
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const gap = 14;
    let left = r.right + gap, side = 'right';
    if (left + bw > window.innerWidth - 10) { left = r.left - bw - gap; side = 'left'; }
    left = Math.max(8, Math.min(window.innerWidth - bw - 8, left));
    let top = r.top - 8;
    top = Math.max(72, Math.min(window.innerHeight - bh - 10, top));
    box.classList.toggle('side-left', side === 'left');
    box.style.left = Math.round(left) + 'px';
    box.style.top = Math.round(top) + 'px';
  }
  function hideKwTips() {
    const box = $('#kwtips');
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
    ui.kwFor = null;
  }

  function showTipFor(el) {
    if (!el || !el.dataset) return;
    const text = el.dataset.tip || '';
    const kws = kwIdsOf(el);
    if (!text && !kws.length) return;
    const tt = $('#tooltip');
    let html = '';
    if (text) {
      const lines = String(text).split('\n');
      html += '<span class="tt-h">' + esc(lines[0]) + '</span>' + lines.slice(1).map((l) => '<span class="tt-line">' + esc(l) + '</span>').join('');
    }
    if (kws.length) html += '<div class="tt-kws">' + kws.map((id) => kwTipHtml(id, false)).join('') + '</div>';
    tt.innerHTML = html;
    tt.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    const tw = tt.offsetWidth, th = tt.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    let y = r.top - th - 10;
    if (y < 8) y = r.bottom + 10;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    y = Math.max(8, Math.min(window.innerHeight - th - 8, y));
    tt.style.left = Math.round(x) + 'px'; tt.style.top = Math.round(y) + 'px';
  }
  function hideTip() { const tt = $('#tooltip'); if (tt) tt.classList.add('hidden'); }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target && e.target.closest ? e.target.closest('[data-tip],[data-kw]') : null;
    if (el) showTipFor(el);
  });
  document.addEventListener('pointerout', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-tip],[data-kw]') : null;
    if (el) hideTip();
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const el = e.target && e.target.closest ? e.target.closest('[data-tip],[data-kw]') : null;
    if (el) {
      e.stopPropagation();
      showTipFor(el);
      clearTimeout(ui.tipTimer);
      ui.tipTimer = setTimeout(hideTip, kwIdsOf(el).length ? 4200 : 2400);
    }
  }, true);
  document.addEventListener('scroll', () => { hideTip(); hideKwTips(); }, true);

  /* ═══════════════ 화면 전환 ═══════════════ */
  function go(s) {
    ui.screen = s;
    document.body.dataset.screen = s;
    ui.selected = null; ui.targeting = null;
    hideTargetLayer();
    hideTip();
    const tb = $('#topbar');
    tb.classList.toggle('hidden', s === 'title' || s === 'stance');
    const rb = $('#relicBar');
    rb.classList.toggle('hidden', s === 'title' || s === 'stance' || !run);
    const bossNow = s === 'battle' && run && run.combat && run.combat.enemies.some((e) => e.tier === 'boss' && e.hp > 0);
    AU.music(bossNow ? 'boss' : 'battle');
    if (s === 'result' && run) recordHistory(run.phase === 'victory');
    if (s === 'battle') { try { window.Ambient && window.Ambient.start(); } catch (e) {} }
    else { try { window.Ambient && window.Ambient.stop(); } catch (e) {} }
    if (s !== 'battle') { ui.drag = null; ui.hoverCard = null; clearHpPreview(); }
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
    const fill = $('#hpFill'), ghost = $('#hpGhost');
    if (fill) fill.style.width = pct + '%';
    if (ghost) {
      const prev = (ui.hpPct == null) ? pct : ui.hpPct;
      if (pct >= prev) {
        ghost.style.transition = 'none';
        ghost.style.width = pct + '%';
        void ghost.offsetWidth;
        ghost.style.transition = '';
      } else {
        /* 피해: 빨간 바는 즉시, 흰/금색 잔상 바는 0.4초 뒤 천천히 따라 준다 */
        ghost.style.width = pct + '%';
      }
    }
    ui.hpPct = pct;
    $('#hpText').textContent = Math.max(0, run.hp) + ' / ' + run.maxHp;
    $('#tbGold').textContent = run.gold;
    $('#tbAct').textContent = run.endless.on ? 'ABYSS' : 'ACT ' + run.map.act;
    $('#tbStage').textContent = run.endless.on ? (run.endless.depth + '층') : run.map.name;
    $('#deckCount').textContent = run.deck.length;
    const st = DB.stances[run.stance];
    const img = $('#hudPortraitImg');
    if (img && img.dataset.stance !== run.stance) {
      img.src = DB.heroFace(run.stance);
      img.dataset.stance = run.stance;
      img.onerror = function () { this.parentNode.classList.add('imgfail'); };
    }
    const p = $('#hudPortrait');
    if (p) p.dataset.tip = st.name + '\n' + st.passive + ' — ' + st.passiveText;
    $('#hudName').textContent = st.name;
    const badge = $('#hudActBadge');
    badge.textContent = run.endless.on ? ('∞' + run.endless.depth) : (['I', 'II', 'III'][Math.min(2, run.map.act - 1)] || 'I');
    const blk = $('#blockBadge');
    if (run.block > 0) { blk.classList.remove('hidden'); blk.querySelector('b').textContent = run.block; }
    else blk.classList.add('hidden');
    const e = $('#tbEndless');
    if (run.endless.on) { e.classList.remove('hidden'); e.querySelector('b').textContent = run.endless.depth; }
    else e.classList.add('hidden');
    renderRelics();
  }

  function renderRelics() {
    const bar = $('#relicBar');
    if (!run || ui.screen === 'title' || ui.screen === 'stance') { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    const ids = run.relics || [];
    bar.innerHTML = '';
    ids.forEach((id) => {
      const r = DB.relics[id]; if (!r) return;
      const b = document.createElement('div');
      b.className = 'relic';
      b.dataset.relic = id;
      b.style.setProperty('--rh', r.hue);
      b.dataset.tip = r.name + '\n' + r.desc + '\n— 유물 ' + (ids.length) + '/' + DB.RELIC_IDS.length;
      b.innerHTML = DB.sigSvg(r.sig);
      bar.appendChild(b);
    });
  }

  function flashRelic(id) {
    const el = $('#relicBar .relic[data-relic="' + id + '"]');
    if (!el) return;
    AU.sfx('relic');
    el.classList.remove('triggered'); void el.offsetWidth; el.classList.add('triggered');
    const p = centerOf(el);
    const r = DB.relics[id];
    if (r) VFX.relicFlare(p.x, p.y, { color: 'hsl(' + r.hue + ' 95% 66%)', r: 42 });
    setTimeout(() => el.classList.remove('triggered'), 760);
    popup('✦ ' + esc(r ? r.name : id), p.x + 20, p.y + 30, 'relicx', 1100);
  }

  /* 유물 획득 연출 */
  function acquireRelicFx(def) {
    if (!def) return;
    AU.sfx('relicGet');
    flash('rgba(255,210,130,.55)');
    const el = document.createElement('div');
    el.className = 'relic-burst';
    el.innerHTML = '<div class="rb-card" style="--rh:' + def.hue + '">' +
      '<div class="rb-ic">' + DB.sigSvg(def.sig) + '</div>' +
      '<div class="rb-tag">RELIC ACQUIRED</div>' +
      '<div class="rb-name">' + esc(def.name) + '</div>' +
      '<div class="rb-desc">' + esc(def.desc) + '</div></div>';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1650);
    VFX.relicFlare(window.innerWidth / 2, window.innerHeight * 0.42, { color: 'hsl(' + def.hue + ' 95% 66%)', r: 120 });
    VFX.burst(window.innerWidth / 2, window.innerHeight * 0.42, { kind: 'holy', colors: ['#fffbe8', 'hsl(' + def.hue + ' 90% 65%)', '#ffb638', '#ffffff'], r: 160, n: 36, rays: 12, dur: 850 });
    const slot = $('#relicBar .relic[data-relic="' + def.id + '"]');
    if (slot) { slot.classList.add('newly'); setTimeout(() => slot.classList.remove('newly'), 1250); }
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
    ui.hintDone = false;
    ui.hintOpen = false;
    if (ui.hintTimer) { clearTimeout(ui.hintTimer); ui.hintTimer = null; }
    AU.sfx('click');
    go('map');
    toast(DB.stances[stanceId].name + (seed ? ' — 시드 ' + DB.seedCode(seed) : ' — 오브를 찾아라'), 'good');
    ui.pendingSeed = null;
  }

  /* ═══════════════ 지도: 던전 루트 ═══════════════ */
  const NODE_META = {
    battle: { sig: 'sword', t: '전투', s: '적과 조우한다' },
    elite: { sig: 'skull', t: '정예', s: '강적 · 유물 + 오브 확정' },
    rest: { sig: 'flame', t: '휴식', s: '회복 또는 대장간' },
    shop: { sig: 'bag', t: '상점', s: '카드 · 오브 · 유물' },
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
    const rows = run.map.rows;
    const mobile = window.innerWidth <= 860;
    const rowH = mobile ? 86 : 98;
    const topPad = 40;
    const height = rows.length * rowH + 34;

    const canvas = document.createElement('div');
    canvas.className = 'map-canvas';
    canvas.style.height = height + 'px';
    body.appendChild(canvas);
    const W = Math.max(280, canvas.clientWidth || body.clientWidth || 600);

    const pts = rows.map((nodes, r) => nodes.map((n, i) => {
      const xPct = nodes.length === 1 ? 50 : (i === 0 ? 30 : 70);
      return { x: W * xPct / 100, y: topPad + r * rowH + rowH / 2 - 8 };
    }));

    /* 루트 선 SVG */
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'map-lines');
    svg.setAttribute('width', W); svg.setAttribute('height', height);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + height);
    for (let r = 0; r < rows.length - 1; r++) {
      rows[r].forEach((n, i) => {
        rows[r + 1].forEach((m2, j) => {
          const a = pts[r][i], b2 = pts[r + 1][j];
          const p = document.createElementNS(svgNS, 'path');
          const midY = (a.y + b2.y) / 2;
          p.setAttribute('d', 'M' + a.x + ' ' + a.y + ' C' + a.x + ' ' + midY + ' ' + b2.x + ' ' + midY + ' ' + b2.x + ' ' + b2.y);
          let cls = 'map-edge';
          if (r < run.row || (r === run.row && rows[r][i].done)) cls += ' past';
          else if (r === run.row) cls += ' live';
          p.setAttribute('class', cls);
          svg.appendChild(p);
        });
      });
    }
    canvas.appendChild(svg);

    /* 노드 */
    rows.forEach((nodes, r) => {
      nodes.forEach((n, i) => {
        const m = NODE_META[n.t];
        const el = document.createElement('div');
        let cls = 'map-node ' + n.t;
        if (n.t === 'boss') cls += ' boss';
        if (r < run.row) cls += ' past';
        else if (r === run.row) cls += n.done ? ' past' : ' current';
        else cls += ' future';
        el.className = cls;
        el.style.left = (pts[r][i].x / W * 100) + '%';
        el.style.top = pts[r][i].y + 'px';
        el.innerHTML = '<div class="mn-sig">' + DB.sigSvg(m.sig) + '</div><div class="mn-label">' + m.t + '</div>';
        el.dataset.tip = m.t + '\n' + m.s + (r === run.row ? '\n— 클릭해 입장' : '');
        if (r === run.row && !n.done) {
          el.addEventListener('click', () => pickNode(i));
        }
        canvas.appendChild(el);
      });
    });

    const cur = E.currentNode(run);
    $('#mapFoot').innerHTML = cur ? '<span>' + (run.row + 1) + ' / ' + run.map.rows.length + ' 행로</span> · 오브 <b>' + run.orbs.length + '</b>개 · 유물 <b>' + (run.relics || []).length + '</b>개 · 체력 <b>' + run.hp + '</b>' : '';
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
      } else if (run.combatTier === 'elite') {
        toast('정예 — 머리 사냥꾼의 살기가 느껴진다', 'bad');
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

  /* ═══════════════ 카드 DOM (TCG 프레임) ═══════════════ */
  function buildCard(card, opts) {
    opts = opts || {};
    const def = DB.cards[card.id];
    const el = document.createElement('div');
    const stanceCol = def.stance === 'any' ? '#efd084' : DB.stances[def.stance].color;
    const corrupt = (card.m.cor || []).length > 0;
    const rarity = def.rarity || 'common';
    el.className = 'card t-' + (def.type === 'attack' ? 'atk' : 'skill') + ' r-' + rarity;
    el.dataset.type = def.type;
    el.dataset.rarity = rarity;
    el.dataset.uid = card.uid;
    el.style.setProperty('--accent', stanceCol);
    el.style.setProperty('--accent-soft', hexA(stanceCol, .32));
    if (corrupt) el.classList.add('corrupt');
    if (card.m.d || card.m.b || card.m.cost < 0) el.classList.add('upgraded');

    const cost = E.cardCost(card);
    const lines = DB.describe(card);
    const descHtml = lines.map(hl).join(' · ');
    const badges = (card.m.used || []).map((u) => DB.sigSvg(DB.orbs[u].sig, 'badge-ic')).join('');
    const typeLabel = (def.stance !== 'any' ? DB.stances[def.stance].job : (def.type === 'attack' ? '공격' : '기술')) + ' · ' + (corrupt ? '타락' : (RARITY[rarity] || ''));

    const inner = document.createElement('div');
    inner.className = 'card-in';
    inner.innerHTML =
      '<div class="cost' + (cost === 0 ? ' free' : '') + '">' + cost + '</div>' +
      '<div class="art">' + artImg(DB.cardArt(card.id), 'artimg') + '<span class="sigil">' + DB.sigSvg(def.sig || 'sparkle') + '</span><i class="rar-gem"></i></div>' +
      '<div class="nameplate"><div class="name">' + esc(def.name) + '</div><div class="type">' + typeLabel + '</div></div>' +
      '<div class="desc">' + descHtml + '</div>' +
      '<div class="badges">' + badges + '</div>' +
      '<div class="glow"></div>';
    el.appendChild(inner);

    // 3D 틸트 + 포일 광택 — 마우스/터치 위치를 따라 카드가 기울고 금박이 표면을 스친다
    let touching = false;
    const untilt = () => {
      inner.style.transform = '';
      el.style.setProperty('--tx', '0');
      el.style.setProperty('--ty', '0');
    };
    el.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'touch') touching = true; });
    el.addEventListener('pointerup', () => { touching = false; });
    el.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'touch' && !touching) return;
      const r = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
      const amp = ev.pointerType === 'touch' ? .55 : 1;
      inner.style.transform = 'perspective(760px) rotateY(' + ((px - .5) * 18 * amp).toFixed(2) + 'deg) rotateX(' + (-(py - .5) * 15 * amp).toFixed(2) + 'deg) translateZ(8px)';
      el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      el.style.setProperty('--tx', ((px - .5) * 160).toFixed(0));
      el.style.setProperty('--ty', ((py - .5) * 160).toFixed(0));
    });
    el.addEventListener('pointerleave', untilt);
    return el;
  }

  /* 롱프레스/우클릭 — 모바일에서도 호버 없이 카드 상세를 연다 */
  function bindLongPress(el, fn) {
    let timer = 0, sx = 0, sy = 0;
    el.addEventListener('pointerdown', (ev) => {
      sx = ev.clientX; sy = ev.clientY;
      clearTimeout(timer);
      timer = setTimeout(() => {
        ui.suppress = Date.now() + 520;
        fn();
      }, 520);
    });
    el.addEventListener('pointermove', (ev) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 12) clearTimeout(timer);
    });
    el.addEventListener('pointerup', () => clearTimeout(timer));
    el.addEventListener('pointercancel', () => clearTimeout(timer));
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); fn(); });
  }

  /* ═══════════════ 전투 ═══════════════ */
  function renderBattle() {
    if (!run.combat) { go('map'); return; }
    const c = run.combat;
    renderTopbar();
    const scrEl = $('#scr-battle');
    if (scrEl) scrEl.classList.toggle('log-open', !!ui.logOpen);
    const lb = $('#btnLog');
    if (lb) lb.classList.toggle('on', !!ui.logOpen);

    // 아레나 배경 (보스는 붉은 심연)
    const tierKey = c.enemies.some((e) => e.isBoss && e.hp > 0) ? 'boss' : (c.enemies.some((e) => e.tier === 'elite' && e.hp > 0) ? 'elite' : 'normal');
    const bg = $('#arenaBg');
    if (bg.dataset.tier !== tierKey) {
      bg.style.backgroundImage = 'url("' + DB.arenaArt(tierKey) + '")';
      bg.dataset.tier = tierKey;
      bg.classList.toggle('boss', tierKey === 'boss');
    }

    /* 아레나·캐릭터 시각 통합 (v3.0) — 바닥색 · 림라이트 · 앰비언트를 한 톤으로 묶는다 */
    const hst = DB.stances[run.stance];
    document.body.dataset.stance = run.stance;
    const field = $('#battleField');
    if (field) {
      field.classList.toggle('tier-boss', tierKey === 'boss');
      field.classList.toggle('tier-elite', tierKey === 'elite');
      field.style.setProperty('--sc', hst.color);
      field.style.setProperty('--sg', hst.glow);
      field.style.setProperty('--arena', 'url("' + new URL(DB.arenaArt(tierKey), location.href).href + '")');
    }
    if (window.Ambient) {
      window.Ambient.setMood({ tier: tierKey === 'boss' ? 'boss' : (run.endless.on ? 'abyss' : 'wall'), accent: hst.glow });
      window.Ambient.start();
    }

    // 적
    const rowEl = $('#enemyRow');
    rowEl.innerHTML = '';
    rowEl.dataset.n = String(c.enemies.length);
    c.enemies.forEach((e, i) => {
      const el = document.createElement('div');
      el.className = 'enemy' + (e.hp <= 0 ? ' dead' : ' hittable') + (e.tier === 'elite' ? ' elite' : '') + (e.tier === 'boss' ? ' boss-unit' : '');
      el.dataset.idx = i;
      const it = e.hp > 0 ? E.intentOf(e) : null;
      const pct = Math.max(0, (e.hp / e.maxHp) * 100);
      const prevPct = ui.enemyHpPct[i];
      const ghostPct = (prevPct != null && prevPct > pct) ? prevPct : pct;
      ui.enemyHpPct[i] = pct;
      const chips = [];
      if (e.hp > 0 && e.block > 0) chips.push('<span class="chip block" data-kw="block" data-tip="' + attrTip('방어 ' + e.block + '\n받는 피해를 ' + e.block + '까지 막는다. 적의 턴이 시작되면 사라진다.') + '">⛨ ' + e.block + '</span>');
      Object.keys(e.st).filter((k) => e.st[k] > 0).forEach((k) => {
        const S = DB.STATUS[k] || { name: k, cls: '', desc: '' };
        chips.push('<span class="chip ' + S.cls + '" data-kw="' + k + '" data-tip="' + attrTip(S.name + ' ' + e.st[k] + '\n' + S.desc) + '">' + S.name + ' ' + e.st[k] + '</span>');
      });
      const idleDur = (3.2 + (i * 0.7) % 1.6).toFixed(2);
      el.innerHTML = (it ? intentHtml(e, it) : '') +
        '<div class="unit-stack"><div class="unit-ground"></div><div class="unit-fog"></div><div class="sprite" style="--idle-delay:' + (i * .45) + 's;--idle-dur:' + idleDur + 's">' +
        (DB.enemySprite(e) ? artImg(DB.enemySprite(e), '') : '') + '<span class="sprite-fb">' + DB.sigSvg(e.sig) + '</span></div><div class="unit-shadow"></div></div>' +
        '<div class="enemy-plate">' +
        '<div class="enemy-name">' + esc(e.name) + (e.tier === 'boss' ? '<span class="tier">BOSS</span>' : e.tier === 'elite' ? '<span class="tier">ELITE</span>' : '') + '</div>' +
        '<div class="hpbar"><i class="hp-fill" style="width:' + pct + '%"></i><i class="hp-ghost" data-to="' + pct + '" style="width:' + ghostPct + '%"></i><i class="hp-prev"></i><span>' + Math.max(0, e.hp) + ' / ' + e.maxHp + '</span></div>' +
        '<div class="statuses">' + chips.join('') + '</div></div>';
      el.addEventListener('click', () => onEnemyClick(i));
      rowEl.appendChild(el);
    });
    /* 피해 잔상 바 — 방금 바뀐 바는 이전 폭에서 0.4초 머문 뒤 줄어든다 */
    requestAnimationFrame(() => {
      $$('#enemyRow .hpbar .hp-ghost').forEach((g) => {
        const to = g.dataset.to;
        if (to != null) g.style.width = to + '%';
      });
    });

    // 보스/정예 패턴 예고
    const fc = $('#intentForecast');
    const boss = c.enemies.find((e) => e.tier === 'boss' && e.hp > 0) || c.enemies.find((e) => e.tier === 'elite' && e.hp > 0);
    if (boss) {
      const pat = E.previewIntents(boss);
      fc.innerHTML = '<span style="letter-spacing:.16em;color:var(--gold)">' + esc(boss.name) + ' 패턴</span>' +
        pat.map((it, i) => {
          let t = it.text || '';
          const atk = it.atk ? Math.round((it.atk.v + boss.st.str) * (boss.dmgScale || 1) * (it.atk.pierce ? 1 : (boss.st.weak > 0 ? 0.75 : 1))) : 0;
          if (atk) t += ' ' + atk + (it.atk.hits > 1 ? '×' + it.atk.hits : '') + (it.atk.pierce ? '⟂' : '');
          else if (it.blk) t += ' ⛨' + it.blk;
          return '<span class="if-chip' + (i === 0 ? ' now' : '') + '">' + (i === 0 ? '▶ ' : '') + esc(t) + '</span>';
        }).join('<span style="opacity:.3">→</span>');
      fc.classList.remove('hidden');
      if (boss.tier === 'boss') maybeBossIntro(boss);
    } else fc.classList.add('hidden');

    // 히어로
    const hero = $('#hero');
    hero.style.setProperty('--sc', hst.color);
    const hchips = [];
    if (run.block > 0) hchips.push('<span class="chip block" data-kw="block" data-tip="' + attrTip('방어 ' + run.block + '\n이번 턴 받는 피해를 ' + run.block + '까지 막는다. 턴 시작 시 사라진다.') + '">⛨ ' + run.block + '</span>');
    Object.keys(run.st).filter((k) => run.st[k] > 0).forEach((k) => {
      const S = DB.STATUS[k] || { name: k, cls: '', desc: '' };
      hchips.push('<span class="chip ' + S.cls + '" data-kw="' + k + '" data-tip="' + attrTip(S.name + ' ' + run.st[k] + '\n' + S.desc) + '">' + S.name + ' ' + run.st[k] + '</span>');
    });
    if (run.charge > 0) hchips.push('<span class="chip str">장전 ×' + run.charge + '</span>');
    hero.innerHTML = '<div class="unit-stack"><div class="unit-ground"></div><div class="unit-fog"></div><div class="sprite" style="--idle-delay:0s;--idle-dur:3.8s">' +
      artImg(DB.heroSprite(run.stance), '') + '<span class="sprite-fb">' + DB.sigSvg(hst.sig) + '</span></div><div class="unit-shadow"></div></div>' +
      '<div class="hero-plate"><div class="hero-name">' + hst.name + '</div><div class="hero-chips">' + hchips.join('') + '</div></div>';

    // 손패 — 부채꼴
    const hand = $('#hand');
    hand.innerHTML = '';
    const n = run.hand.length;
    const mid = (n - 1) / 2;
    const mobile = window.innerWidth <= 860;
    const step = mobile ? 1.6 : Math.min(3.4, 20 / Math.max(1, n));
    run.hand.forEach((card, i) => {
      const el = buildCard(card);
      const playable = E.playable(run, card) && !c.over;
      el.classList.add(playable ? 'playable' : 'unplayable');
      if (ui.selected === card.uid) el.classList.add('selected');
      const off = i - mid;
      el.style.setProperty('--rot', (off * step).toFixed(1) + 'deg');
      el.style.setProperty('--dy', (off * off * (mobile ? .7 : 1.05)).toFixed(1) + 'px');
      el.style.zIndex = String(10 + i);
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onCardClick(i, card); });
      el.addEventListener('pointerenter', () => onCardEnter(i, card));
      el.addEventListener('pointerleave', () => onCardLeave(card));
      el.addEventListener('pointerdown', (ev) => onCardDown(ev, i, card));
      bindLongPress(el, () => { hideKwTips(); openCardDetail(card, { craft: true }); });
      hand.appendChild(el);
    });

    updateBattleHud();

    // 첫 전투 안내 — 아레나 최상단 얇은 바 · 자동 페이드 · ? 토글로 다시 보기
    const hint = $('#battleHint');
    const isMobile = window.innerWidth <= 860;
    const hintWanted = !boss && (ui.hintOpen || (!ui.hintDone && run.stats.fights <= 2));
    if (hintWanted) {
      hint.innerHTML = isMobile
        ? '카드를 눌러 사용 · 오브를 카드로 끌어 개조'
        : '<b>카드</b>를 눌러 사용 · <b>오브를 카드로 끌어</b> 영구 개조 · 적 위의 <b>의도</b>에 마우스를 올려 상세 확인';
      hint.classList.remove('hidden');
      if (!ui.hintOpen && !ui.hintTimer) {
        ui.hintTimer = setTimeout(() => {
          ui.hintDone = true;
          ui.hintTimer = null;
          const h = $('#battleHint');
          if (h) h.classList.add('hidden');
        }, isMobile ? 5200 : 9000);
      }
    } else hint.classList.add('hidden');
    const hb = $('#btnHint');
    if (hb) hb.classList.toggle('on', !!(ui.hintOpen && !boss));

    $('#btnEndTurn').classList.toggle('pulse', !c.over && run.hand.every((x) => !E.playable(run, x)));
    if (ui.targeting !== null) hint.classList.add('hidden');
    renderOrbRail();
    renderBattleLog();
    if (ui.targeting !== null) { enableTargeting(); }
    else if (ui.hoverCard) {
      const hc = run.hand.find((x) => x.uid === ui.hoverCard);
      if (hc) applyHpPreview(hc);
    }
    if (!c.over && !ui.busy && ui.targeting === null && !ui.hoverCard) clearHpPreview();
  }

  function intentHtml(e, it) {
    let html = '';
    const tip = [];
    const title = (it.text || (it.atk ? '공격' : it.blk ? '방어' : '행동')) + (e.tier === 'boss' || e.tier === 'elite' ? ' — ' + e.name : '');
    if (it.atk) {
      html += '<span class="ian">' + DB.sigSvg('sword', 'i-ic') + '<span class="n">' + it.atk + '</span>' +
        (it.hits > 1 ? '<span class="hits">×' + it.hits + '</span>' : '') +
        (it.pierce ? DB.sigSvg('pierce', 'i-ic pierce-ic') : '') + '</span>';
      tip.push('공격 ' + it.atk + (it.hits > 1 ? ' × ' + it.hits + '회 (총 ' + it.total + ')' : '') + (it.pierce ? ' — 방어 관통 (방어도 무시)' : ''));
      if (it.total > 0) {
        const after = Math.max(0, it.total - (it.pierce ? 0 : run.block));
        tip.push('내 피해 미리보기: ' + (after === 0 ? '방어로 완전히 막힘' : '-' + after + ' (현재 체력 ' + run.hp + (after >= run.hp ? ' ⚠ 치명적!)' : ')')) + (it.pierce ? ' · 관통이라 방어 무시' : ''));
      }
    }
    if (it.blk) { html += '<span class="ian">' + DB.sigSvg('shield', 'i-ic') + '<span class="n">' + it.blk + '</span></span>'; tip.push('방어 ' + it.blk + ' 획득'); }
    it.stFoe.forEach((s) => {
      html += '<span class="ian">' + DB.sigSvg('down', 'i-ic') + '<span class="st">' + DB.statusName(s.key) + ' ' + s.v + '</span></span>';
      tip.push('나에게 ' + DB.statusName(s.key) + ' ' + s.v + ' — ' + (DB.STATUS[s.key] ? DB.STATUS[s.key].desc : ''));
    });
    it.stSelf.forEach((s) => {
      html += '<span class="ian">' + DB.sigSvg('up', 'i-ic') + '<span class="st">' + DB.statusName(s.key) + ' ' + s.v + '</span></span>';
      tip.push('자신에게 ' + DB.statusName(s.key) + ' ' + s.v + ' — ' + (DB.STATUS[s.key] ? DB.STATUS[s.key].desc : ''));
    });
    if (!html) html = esc(it.text || '…');
    const kw = [];
    if (it.atk) kw.push(it.pierce ? 'pierce' : 'damage');
    if (it.blk) kw.push('block');
    it.stFoe.forEach((s) => kw.push(s.key));
    it.stSelf.forEach((s) => kw.push(s.key));
    const lethal = it.total > 0 && Math.max(0, it.total - (it.pierce ? 0 : run.block)) >= run.hp;
    return '<div class="intent ' + it.kind + (lethal ? ' danger' : '') + '" data-kw="' + kw.join(',') + '" data-tip="' + attrTip(title + '\n' + tip.join('\n')) + '">' + html + '</div>';
  }

  function updateBattleHud() {
    if (!run || !run.combat) return;
    const gem = $('#energyCore .ec-gem');
    if (gem) gem.innerHTML = '<b>' + run.energy + '</b><i>/' + run.maxEnergy + '</i>';
    const dc = $('#drawCount'), xc = $('#discardCount');
    if (dc) dc.textContent = run.drawPile.length;
    if (xc) xc.textContent = run.discardPile.length;
    const exh = $('#pileExhaust'), exc = $('#exhaustCount');
    if (exh) {
      const n = (run.exhaustPile || []).length;
      if (exc) exc.textContent = n;
      exh.classList.toggle('hidden', n <= 0);
    }
  }

  function renderBattleLog() {
    const el = $('#battleLog');
    if (!el) return;
    el.innerHTML = ui.log.slice(-9).map((t) => '<div>' + esc(t) + '</div>').join('');
  }

  function toggleLog() {
    ui.logOpen = !ui.logOpen;
    const scr = $('#scr-battle');
    if (scr) scr.classList.toggle('log-open', !!ui.logOpen);
    const b = $('#btnLog');
    if (b) b.classList.toggle('on', !!ui.logOpen);
    AU.sfx('click');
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

  /* ── 타겟팅 ── */
  function enableTargeting() {
    const layer = $('#targetLayer');
    if (!layer) return;
    layer.classList.remove('hidden');
    $$('#enemyRow .enemy.hittable').forEach((el) => el.classList.add('targetable'));
    updateTargetArrow(ui.lastPointer);
  }
  function hideTargetLayer() {
    const layer = $('#targetLayer');
    if (layer) layer.classList.add('hidden');
    $$('.enemy').forEach((el) => el.classList.remove('targetable', 'hovered'));
  }
  function updateTargetArrow(pt) {
    if (ui.targeting === null || !run || !run.combat) return;
    const svg = $('#targetArrowSvg');
    if (!svg) return;
    const se = $('#hand .card.selected');
    const from = se ? centerOf(se) : { x: window.innerWidth / 2, y: window.innerHeight - 110 };
    let to = null, hovered = null;
    if (pt) {
      const en = document.elementFromPoint(pt.x, pt.y);
      const ee = en && en.closest ? en.closest('.enemy.hittable') : null;
      if (ee) { hovered = ee; to = centerOf(ee.querySelector('.sprite') || ee); }
    }
    if (!to) { const first = $('#enemyRow .enemy.hittable .sprite'); if (first) to = centerOf(first); }
    $$('#enemyRow .enemy').forEach((el) => el.classList.toggle('hovered', el === hovered));
    if (hovered && ui.targeting !== null) {
      const hc = run.hand[ui.targeting];
      if (hc) applyHpPreview(hc, parseInt(hovered.dataset.idx, 10));
    }
    if (!to) return;
    const cx = (from.x + to.x) / 2, cy = Math.min(from.y, to.y) - 90;
    const endY = to.y + 14;
    const d = 'M' + from.x.toFixed(0) + ' ' + (from.y - 24).toFixed(0) + ' Q' + cx.toFixed(0) + ' ' + cy.toFixed(0) + ' ' + to.x.toFixed(0) + ' ' + endY.toFixed(0);
    const ang = Math.atan2(endY - cy, to.x - cx) * 180 / Math.PI;
    svg.setAttribute('viewBox', '0 0 ' + window.innerWidth + ' ' + window.innerHeight);
    svg.innerHTML = '<path id="targetArrowPath" d="' + d + '"/>' +
      '<polygon id="targetArrowHead" points="0,-11 24,0 0,11" transform="translate(' + to.x.toFixed(0) + ',' + endY.toFixed(0) + ') rotate(' + ang.toFixed(0) + ')"/>';
  }
  document.addEventListener('pointermove', (e) => {
    if (ui.targeting === null) return;
    ui.lastPointer = { x: e.clientX, y: e.clientY };
    updateTargetArrow(ui.lastPointer);
  }, { passive: true });

  /* ── 피해 미리보기 — 적 HP바에 깎일 구간을 점멸 표시 ── */
  function clearHpPreview() {
    ui.lastPreview = null;
    $$('#enemyRow .hp-prev').forEach((el) => { el.style.width = '0%'; el.style.left = '0%'; });
    $$('#enemyRow .hp-prev-num').forEach((el) => el.remove());
    $$('#enemyRow .hpbar.previewing').forEach((bar) => {
      const span = bar.querySelector('span');
      if (span && span.dataset.orig) { span.textContent = span.dataset.orig; delete span.dataset.orig; }
      bar.classList.remove('previewing');
    });
    $$('#enemyRow .enemy').forEach((el) => el.classList.remove('hp-prev-on', 'hp-lethal'));
  }
  function applyHpPreview(card, hoverIdx) {
    if (!run || !run.combat || !card) { clearHpPreview(); return; }
    if (!E.isAttack(card)) { clearHpPreview(); return; }
    let pv;
    try { pv = E.previewDamage(run, card, hoverIdx); } catch (e) { pv = null; }
    clearHpPreview();
    if (!pv) return;
    ui.lastPreview = pv;
    pv.targets.forEach((t) => {
      const el = enemyEl(t.idx);
      if (!el) return;
      const e = run.combat.enemies[t.idx];
      const bar = el.querySelector('.hpbar');
      if (!bar || !e) return;
      const pct = (v) => Math.max(0, Math.min(100, (v / e.maxHp) * 100));
      const prev = bar.querySelector('.hp-prev');
      const left = pct(t.hpAfterMax);
      const w = Math.max(0, pct(e.hp) - left);
      if (prev) { prev.style.left = left + '%'; prev.style.width = w + '%'; }
      const span = bar.querySelector('span');
      if (span) {
        if (!span.dataset.orig) span.dataset.orig = span.textContent;
        span.textContent = Math.max(0, t.hpAfterMax) + ' / ' + e.maxHp;
        bar.classList.add('previewing');
      }
      el.classList.add('hp-prev-on');
      if (t.lethal) el.classList.add('hp-lethal');
      const num = document.createElement('b');
      num.className = 'hp-prev-num' + (t.lethal ? ' lethal' : '') + (t.dmgMax === 0 ? ' blocked' : '');
      if (t.dmgMax === 0) num.textContent = '⛨ 막힘';
      else num.textContent = '-' + t.dmgMin + (t.dmgMax !== t.dmgMin ? '~' + t.dmgMax : '') + (t.lethal ? (t.lethalCertain ? ' 처치' : ' 처치?') : '');
      bar.appendChild(num);
    });
  }

  function onCardEnter(i, card) {
    if (!run || !run.combat || ui.busy || run.combat.over) return;
    ui.hoverCard = card.uid;
    applyHpPreview(card, ui.targeting !== null ? undefined : undefined);
    /* 슬더스식: 카드 옆에 이 카드의 키워드 설명이 나란히 뜬다 */
    if (window.innerWidth > 860 && GL) {
      const el = $('.card[data-uid="' + card.uid + '"]');
      showKwTips(GL.forCard(card), el, false);
    }
  }
  function onCardLeave(card) {
    if (ui.drag) return;
    if (ui.hoverCard === card.uid) ui.hoverCard = null;
    if (ui.targeting === null) clearHpPreview();
    hideKwTips();
  }

  /* 카드를 적까지 끌어서 바로 쓰기 — 끌면 조준선 + HP 미리보기가 따라온다 */
  function onCardDown(ev, i, card) {
    if (ev.button !== undefined && ev.button !== 0) return;
    if (!run || !run.combat || run.combat.over || ui.busy) return;
    if (ui.drag) return;
    if (ui.armedOrb >= 0) return;
    if (!E.playable(run, card)) return;
    const alive = E.aliveEnemies(run);
    if (!E.needsTarget(card) || alive.length < 2) return;
    const start = { x: ev.clientX, y: ev.clientY };
    let started = false;
    const move = (e) => {
      if (!started) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 12) return;
        started = true;
        ui.drag = { i: i, uid: card.uid };
        ui.targeting = i; ui.selected = card.uid;
        const el = $('.card[data-uid="' + card.uid + '"]');
        if (el) el.classList.add('dragging');
        enableTargeting();
        AU.sfx('click');
      }
      ui.lastPointer = { x: e.clientX, y: e.clientY };
      updateTargetArrow(ui.lastPointer);
    };
    const up = (e) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      if (!started) return;
      ui.suppress = Date.now() + 340;
      ui.drag = null;
      const el = $('.card[data-uid="' + card.uid + '"]');
      if (el) el.classList.remove('dragging');
      const node = document.elementFromPoint(e.clientX, e.clientY);
      const hit = node && node.closest ? node.closest('.enemy.hittable') : null;
      ui.targeting = null; ui.selected = null; ui.hoverCard = null;
      hideTargetLayer(); clearHpPreview();
      if (hit) doPlay(i, card, parseInt(hit.dataset.idx, 10));
      else { toast('대상을 놓쳤다 — 적 위에서 놓으면 바로 발동한다'); renderBattle(); }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  /* ── 히트스톱 — 타격 순간 45ms 동안 전장을 멈춘다 ── */
  function hitstop(ms) {
    const d = ms || 45;
    const t0 = performance.now();
    const end = t0 + d;
    document.body.classList.add('hitstop');
    try { VFX.hold(Math.max(20, d - 6)); } catch (e) {}
    clearTimeout(ui.hitstopTimer);
    ui.hitstopId = (ui.hitstopId || 0) + 1;
    const myId = ui.hitstopId;
    /* rAF로 해제 — setTimeout은 프레임 부하에 밀려 45ms가 90ms까지 늘어난다 */
    const tick = () => {
      if (ui.hitstopId !== myId) return;
      frames++;
      if (performance.now() < end) { requestAnimationFrame(tick); return; }
      document.body.classList.remove('hitstop');
      ui.hitstopLog.push({ ms: Math.round(performance.now() - t0), frames: frames });
      if (ui.hitstopLog.length > 12) ui.hitstopLog.shift();
    };
    let frames = 0;
    requestAnimationFrame(tick);
  }

  /* ── 보스 등장 인트로 — 암전 → 붉은 심연 점등 → 배너 ── */
  function maybeBossIntro(boss) {
    const c = run && run.combat;
    if (!c || c.introShown) return;
    c.introShown = true;
    const el = $('#bossIntro');
    const field = $('#battleField');
    if (!el || !field) return;
    const act = run.endless.on ? ('ABYSS ' + run.endless.depth + ' BOSS') : ('ACT ' + (run.map ? run.map.act : 1) + ' BOSS');
    const $act = $('#biAct'), $name = $('#biName'), $sub = $('#biSub');
    if ($act) $act.textContent = act;
    if ($name) $name.textContent = boss.name;
    if ($sub) $sub.textContent = boss.tier === 'boss' && boss.isBoss ? '심연이 그를 깨웠다' : '강적이 길을 막는다';
    ui.busy = true;
    field.classList.add('intro-dark');
    const scr = $('#scr-battle');
    if (scr) scr.classList.add('intro-running');
    el.classList.remove('hidden', 'out');
    void el.offsetWidth;
    el.classList.add('go');
    AU.sfx('boss');
    if (window.Ambient) { window.Ambient.setMood({ tier: 'boss', accent: DB.stances[run.stance].glow }); }
    setTimeout(() => {
      field.classList.remove('intro-dark');
      field.classList.add('intro-lit');
      AU.sfx('whoosh');
      flash('rgba(255,50,80,.42)');
      const p = boss ? enemyCenter(c.enemies.indexOf(boss)) : centerOf(field);
      try {
        VFX.shockwave(p.x, p.y, { color: '#ff4d63', r: 240, dur: 780 });
        VFX.burst(p.x, p.y, { kind: 'abyss', r: 170, n: 34, rays: 12, dur: 820 });
      } catch (e) {}
      if (window.Ambient) window.Ambient.surge(22);
    }, 820);
    setTimeout(() => { el.classList.add('out'); }, 2050);
    setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('go', 'out');
      field.classList.remove('intro-lit');
      if (scr) scr.classList.remove('intro-running');
      ui.busy = false;
      saveRun();
    }, 2650);
  }

  function denyCard(el, card) {
    if (el) restartClass(el, 'deny', 400);
    const ec = $('#energyCore');
    if (ec) { ec.classList.remove('empty'); void ec.offsetWidth; ec.classList.add('empty'); setTimeout(() => ec.classList.remove('empty'), 450); }
    const need = E.cardCost(card), have = run ? run.energy : 0;
    toast('에너지가 부족하다 — 필요 ' + need + ' / 보유 ' + have, 'bad');
  }

  function onCardClick(i, card) {
    if (ui.suppress && Date.now() < ui.suppress) return;
    if (!run.combat || run.combat.over || ui.busy) return;
    const el = $('.card[data-uid="' + card.uid + '"]');
    if (!E.playable(run, card)) { AU.sfx('block'); denyCard(el, card); return; }
    if (ui.armedOrb >= 0) { openCraft(card.uid, run.orbs[ui.armedOrb].type); return; }
    const alive = E.aliveEnemies(run);
    if (E.needsTarget(card) && alive.length > 1) {
      if (ui.selected === card.uid) { ui.selected = null; ui.targeting = null; hideTargetLayer(); renderBattle(); return; }
      ui.selected = card.uid; ui.targeting = i;
      renderBattle();
      enableTargeting();
      AU.sfx('click');
      toast('공격할 적을 선택하세요 — 빛나는 화살표를 따라 적을 클릭');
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
      ui.targeting = null; ui.selected = null; hideTargetLayer();
      doPlay(i, card, idx);
    }
  }

  function cardColor(cardId, stance) {
    const def = DB.cards[cardId] || {};
    const own = def.stance && def.stance !== 'any' ? def.stance : null;
    const pal = { blood: '#ff3b5c', star: '#b3a8ff', iron: '#ffb638' };
    if (own) return pal[own] || '#efd084';
    /* 중립 카드는 지금 태세의 색으로 — 카드 이펙트 톤이 태세와 통일된다 */
    return (DB.stances[stance] && DB.stances[stance].color) || '#efd084';
  }

  function doPlay(i, card, tgt) {
    if (!run || !run.combat || ui.busy) return;
    const el = $('.card[data-uid="' + card.uid + '"]');
    const def = DB.cards[card.id];
    const from = el ? centerOf(el) : { x: window.innerWidth / 2, y: window.innerHeight - 120 };
    const r = E.playCard(run, i, tgt);
    if (!r.ok) { toast(r.reason || '사용 불가', 'bad'); return; }
    ui.lastCardId = card.id; ui.lastCardSig = def.sig; ui.lastCardStance = def.stance;
    const col = cardColor(card.id, run.stance);
    const isAtk = def.ops.some((o) => o.op === 'dmg');
    let to;
    if (tgt !== undefined && tgt !== null && run.combat.enemies[tgt]) to = enemyCenter(tgt);
    else if (isAtk) to = centerOf($('#battleField'));
    else to = centerOf($('#hero .sprite'));

    // 카드가 적/중앙을 향해 날아가며 빛 궤적을 남기고 소멸
    if (el) {
      const rect = el.getBoundingClientRect();
      const clone = el.cloneNode(true);
      clone.classList.add('fly');
      clone.classList.remove('selected', 'unplayable');
      clone.style.left = rect.left + 'px'; clone.style.top = rect.top + 'px';
      clone.style.width = rect.width + 'px'; clone.style.height = rect.height + 'px';
      document.body.appendChild(clone);
      const dx = to.x - (rect.left + rect.width / 2), dy = to.y - (rect.top + rect.height / 2);
      const dir = dx >= 0 ? 1 : -1;
      try {
        const anim = clone.animate([
          { transform: 'translate(0px, 0px) rotate(0deg) scale(1)', opacity: 1 },
          { transform: 'translate(' + (dx * 0.45).toFixed(0) + 'px,' + (dy * 0.45 - 64).toFixed(0) + 'px) rotate(' + (12 * dir) + 'deg) scale(.94)', opacity: 1, offset: 0.45 },
          { transform: 'translate(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px) rotate(' + (26 * dir) + 'deg) scale(.36)', opacity: 0 }
        ], { duration: 350, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' });
        anim.onfinish = () => clone.remove();
      } catch (e2) { setTimeout(() => clone.remove(), 360); }
      setTimeout(() => { try { clone.remove(); } catch (e3) {} }, 620);
      VFX.trail(from.x, from.y - 10, to.x, to.y, { color: col, color2: DB.stances[run.stance].glow, dur: 380, bend: -70 });
    }
    ui.selected = null; ui.targeting = null; ui.hoverCard = null; hideTargetLayer(); clearHpPreview();
    AU.sfx('whoosh'); AU.sfx('play');
    renderBattle();
    playEvents(r.ev, null, 130);
  }

  function evDelay(ev) {
    switch (ev.t) {
      case 'enemyPhase': return 460;
      case 'intentAct': return 300;
      case 'dmg': return 190;
      case 'kill': return 150;
      case 'win': return 360;
      case 'lose': return 360;
      case 'phase': return 780;
      case 'turn': return 560;
      case 'blk': return 90;
      case 'status': return 100;
      case 'heal': return 110;
      case 'relic': return 70;
      case 'energy': return 90;
      case 'hpx': return 130;
      case 'bleedTick': return 190;
      case 'shuffle': return 0;
      case 'draw': return 0;
      case 'discard': return 0;
      default: return 70;
    }
  }

  function playEvents(evList, done, initialDelay) {
    if (!evList || !evList.length) { if (done) done(); return; }
    ui.busy = true;
    const sp = settings().speed === 2 ? 0.55 : 1;
    let delay = (initialDelay || 0) * sp;
    let ended = false;
    evList.forEach((ev) => {
      delay += evDelay(ev) * sp;
      setTimeout(() => applyEvent(ev), delay);
      if (ev.t === 'win') ended = 'win';
      if (ev.t === 'lose') ended = 'lose';
    });
    setTimeout(() => {
      ui.busy = false;
      if (done) done();
      if (ended === 'win') resolveWin();
      else if (ended === 'lose') resolveLose();
    }, delay + 280 * sp);
  }

  function showTurnBanner(side, n) {
    const el = $('#turnBanner');
    if (!el) return;
    el.classList.remove('show', 'enemy', 'player');
    el.classList.add(side === 'enemy' ? 'enemy' : 'player');
    el.querySelector('b').textContent = side === 'enemy' ? 'ENEMY TURN' : 'PLAYER TURN';
    el.querySelector('span').textContent = side === 'enemy' ? '적의 차례다' : ('턴 ' + (n || 1) + ' — 카드를 사용하라');
    void el.offsetWidth;
    el.classList.remove('hidden');
    el.classList.add('show');
    clearTimeout(ui.bannerTimer);
    ui.bannerTimer = setTimeout(() => { el.classList.remove('show'); el.classList.add('hidden'); }, 1050);
  }

  function hitVfxForEnemy(p, heavy) {
    const stance = run ? run.stance : 'blood';
    const sig = ui.lastCardSig;
    if (sig === 'star') {
      VFX.burst(p.x, p.y, { kind: 'star', r: heavy ? 130 : 92, n: heavy ? 34 : 22, rays: 10, dur: 560 });
    } else if (sig === 'crosshair') {
      VFX.impact(p.x, p.y, { big: heavy, color: '#ffd479', r: heavy ? 110 : 62 });
      VFX.trail(p.x - 140, p.y - 60, p.x, p.y, { color: '#ffb638', color2: '#fff3cf', dur: 240, bend: -10 });
    } else if (sig === 'shield' || sig === 'plus' || sig === 'sparkle') {
      VFX.burst(p.x, p.y, { kind: 'holy', r: heavy ? 110 : 76, n: 20, dur: 520 });
    } else if (stance === 'star') {
      VFX.burst(p.x, p.y, { kind: 'star', r: heavy ? 120 : 84, n: 22, dur: 520 });
      VFX.slash(p.x, p.y, { color: '#d9ccff', color2: '#7fa8ff', r: heavy ? 100 : 78 });
    } else if (stance === 'blood') {
      VFX.slash(p.x, p.y, { color: '#ffd6dc', color2: '#ff2e52', r: heavy ? 112 : 88 });
      VFX.burst(p.x, p.y, { kind: 'blood', r: heavy ? 80 : 52, n: 14, rays: 6, dur: 420 });
    } else {
      VFX.slash(p.x, p.y, { color: '#fff0d8', color2: '#ffb638', r: heavy ? 112 : 88 });
    }
    VFX.impact(p.x, p.y, { big: heavy, color: heavy ? '#ffe9a8' : '#fff2d8', r: heavy ? 100 : 52 });
  }

  function applyEvent(ev) {
    if (!run || !run.combat) return;
    switch (ev.t) {
      case 'log': ui.log.push(ev.text); if (ui.log.length > 60) ui.log.splice(0, ui.log.length - 60); renderBattleLog(); break;
      case 'turn': {
        showTurnBanner('player', ev.n);
        AU.sfx('turn');
        updateBattleHud();
        break;
      }
      case 'enemyPhase': {
        showTurnBanner('enemy');
        break;
      }
      case 'intentAct': {
        const el = enemyEl(ev.idx);
        if (el && ev.atk) {
          el.classList.add('lunge');
          setTimeout(() => el.classList.remove('lunge'), 520);
          AU.sfx('whoosh');
        }
        break;
      }
      case 'dmg': {
        hitstop(ev.side === 'foe' ? (ev.relic ? 26 : 45) : 55);
        if (ev.side === 'foe') {
          const p = enemyCenter(ev.idx);
          const el = enemyEl(ev.idx);
          const heavy = !!ev.crit || ev.v >= 16;
          if (ev.relic) { VFX.impact(p.x, p.y, { color: '#ffb07a', r: 56, n: 12 }); }
          else hitVfxForEnemy(p, heavy);
          AU.sfx(ev.crit ? 'crit' : 'hit');
          if (el) {
            el.classList.add('hit');
            restartClass(el, heavy ? 'knock-hard' : 'knock', heavy ? 520 : 380);
            setTimeout(() => el.classList.remove('hit'), 340);
          }
          const jx = (Math.random() - 0.5) * 46, jy = -20 - Math.random() * 26;
          popup('-' + ev.v + (ev.crit ? '<span class="pk">CRIT</span>' : ''), p.x + jx, p.y - 36 + jy,
            'dmg' + (ev.crit ? ' crit' : heavy ? ' heavy' : '') + (ev.pierce ? ' pier' : ''), heavy || ev.crit ? 1150 : 950);
          const cn = DB.cards[ev.cardId] ? DB.cards[ev.cardId].name : '공격';
          const en = run.combat.enemies[ev.idx] ? run.combat.enemies[ev.idx].name : '적';
          ui.log.push(cn + ' → ' + en + ' -' + ev.v + (ev.crit ? ' (치명타)' : '') + (ev.pierce ? ' 관통' : ''));
          renderBattleLog();
          if (ev.crit) popup('치명타!', p.x, p.y - 86, 'crit-sub dmg crit', 1150);
          if (heavy) {
            screenShake(!!ev.crit || ev.v >= 20);
            flash(ev.crit ? 'rgba(255,200,120,.45)' : 'rgba(255,180,120,.3)');
            VFX.shockwave(p.x, p.y, { color: ev.crit ? '#ffe9a8' : '#ffb07a', r: heavy ? 150 : 110, dur: 460 });
            cameraPunch(ev.crit || ev.v >= 20 ? 'punch' : 'soft');
            aberration(!!ev.crit || ev.v >= 20);
          }
        } else {
          // 플레이어 피격
          const hp = centerOf($('#hero .sprite'));
          VFX.impact(hp.x, hp.y, { big: ev.real >= 12, color: '#ff5b7a', r: ev.real >= 12 ? 96 : 56, n: 16 });
          AU.sfx(ev.real >= 15 ? 'crit' : 'hit');
          const h = $('#hero');
          if (h) { h.classList.add('hit'); restartClass(h, 'recoil', 420); setTimeout(() => h.classList.remove('hit'), 360); }
          hitVignette();
          screenShake(ev.real >= 12);
          if (ev.real >= 12) { cameraPunch('soft'); aberration(ev.real >= 20); }
          popup('-' + (ev.pierce ? ev.v : (ev.v)) + (ev.pierce ? '<span class="pk">관통</span>' : ''), hp.x + (Math.random() - .5) * 20, hp.y - 24, 'dmg hurt' + (ev.real >= 15 ? ' heavy' : ''), 1050);
          if (ev.blocked > 0) popup('⛨ -' + ev.blocked, hp.x - 44, hp.y + 6, 'block', 900);
          if (ev.thorns) popup('가시 반격', hp.x + 40, hp.y - 46, 'status', 900);
          ui.log.push('나 -' + ev.real + (ev.blocked ? ' (방어 ' + ev.blocked + ' 흡수)' : '') + (ev.pierce ? ' 관통' : ''));
          renderBattleLog();
          renderTopbar();
        }
        updateBattleHud();
        break;
      }
      case 'blk': {
        AU.sfx('block');
        ui.log.push((ev.side === 'me' ? '나' : '적') + ' 방어 +' + ev.v);
        renderBattleLog();
        if (ev.side === 'me') {
          const p = centerOf($('#hero .sprite'));
          VFX.shield(p.x, p.y, { color: ev.relic ? '#ffe9a8' : '#9fd8ff', r: 86 });
          popup('⛨ +' + ev.v, p.x + 26, p.y - 28, 'block', 900);
        } else {
          const p = enemyCenter(ev.idx);
          VFX.shield(p.x, p.y, { color: '#9fd8ff', r: 72 });
          popup('⛨ +' + ev.v, p.x, p.y - 30, 'block', 900);
        }
        renderTopbar();
        break;
      }
      case 'heal': {
        AU.sfx('heal');
        const p = centerOf($('#hero .sprite'));
        popup('+' + ev.v, p.x, p.y - 30, 'heal', 1000);
        VFX.sparkle(p.x, p.y - 10, { color: '#a8ffd8', r: 40, n: 6 });
        renderTopbar();
        break;
      }
      case 'hpx': {
        const p = centerOf($('#hero .sprite'));
        popup('-' + ev.v, p.x - 22, p.y - 20, 'dmg hurt', 900);
        VFX.impact(p.x, p.y, { color: '#b9a6ff', r: 44, n: 10 });
        renderTopbar();
        break;
      }
      case 'status': {
        AU.sfx('status');
        const label = DB.statusName(ev.key) + (ev.v > 0 ? ' +' + ev.v : ' ' + ev.v);
        const key = ev.key;
        const color = key === 'bleed' ? '#ff7d95' : key === 'mark' ? '#ffd166' : key === 'curse' ? '#d59bff' : key === 'weak' ? '#b8c0dc' : key === 'str' ? '#ff9d5c' : key === 'thorns' ? '#ffb07a' : '#b9a6ff';
        if (ev.side === 'me') {
          const p = centerOf($('#hero .sprite'));
          popup(label, p.x + 34, p.y - 54, 'status', 950);
          VFX.sparkle(p.x, p.y - 30, { color: color, r: 34, n: 4 });
          ui.log.push('나 ' + label);
        } else {
          const p = enemyCenter(ev.idx);
          popup(label, p.x, p.y - 70, 'status', 950);
          VFX.sparkle(p.x, p.y - 40, { color: color, r: 34, n: 4 });
          ui.log.push((run.combat.enemies[ev.idx] ? run.combat.enemies[ev.idx].name : '적') + ' ' + label);
        }
        renderBattleLog();
        break;
      }
      case 'relic': {
        flashRelic(ev.id);
        ui.log.push('[유물] ' + ((DB.relics[ev.id] || {}).name || ev.id));
        renderBattleLog();
        break;
      }
      case 'kill': {
        AU.sfx('shatter');
        const p = enemyCenter(ev.idx);
        const el = enemyEl(ev.idx);
        VFX.shatter(p.x, p.y, { r: 170 });
        VFX.embers(p.x, p.y + 20, { color: '#ff8fa5', n: 24, r: 110 });
        VFX.burst(p.x, p.y, { kind: 'abyss', r: 130, n: 26, rays: 8, dur: 620 });
        if (el && el.classList.contains('boss-unit')) { cameraPunch('kill'); aberration(true); }
        if (el) {
          el.classList.add('dying');
          setTimeout(() => { el.classList.add('dead'); el.classList.remove('dying'); }, 520);
        }
        screenShake(false);
        break;
      }
      case 'phase': {
        AU.sfx('boss');
        const p = enemyCenter(ev.idx);
        VFX.shockwave(p.x, p.y, { color: '#ff5b7a', r: 220, dur: 700 });
        VFX.burst(p.x, p.y, { kind: 'abyss', r: 180, n: 40, rays: 14, dur: 800 });
        particles(26, p.x, p.y, '#ff6b8a');
        flash('rgba(255,60,90,.55)');
        cameraPunch('punch');
        aberration(true);
        banner('제2형태', ev.text || '', 'rgba(255,70,90,.3)');
        toast(ev.text || '보스가 변했다', 'bad');
        break;
      }
      case 'bleedTick': {
        if (ev.side === 'foe') {
          const p = enemyCenter(ev.idx);
          VFX.embers(p.x, p.y + 10, { color: '#ff4062', n: 12, r: 60, dur: 700 });
          popup('출혈 ' + ev.v, p.x - 34, p.y - 46, 'bleedt', 950);
        } else {
          const p = centerOf($('#hero .sprite'));
          VFX.embers(p.x, p.y + 10, { color: '#ff4062', n: 10, r: 50, dur: 700 });
          popup('출혈 ' + ev.v, p.x - 36, p.y - 30, 'dmg hurt', 950);
          renderTopbar();
        }
        updateBattleHud();
        break;
      }
      case 'energy': {
        const p = centerOf($('#energyCore'));
        popup('+' + ev.v + ' 에너지', p.x + 10, p.y - 38, 'heal', 950);
        VFX.sparkle(p.x, p.y, { color: '#9fd8ff', r: 30, n: 5 });
        updateBattleHud();
        break;
      }
      case 'discard': updateBattleHud(); break;
      case 'shuffle': toast('더미를 섞어 다시 뽑는다'); break;
      case 'win': break;
      case 'lose': break;
    }
  }

  function resolveWin() {
    if (!run.combat || !run.combat.over || ui.resolving) return;
    ui.resolving = true;
    const wasBoss = run.combatTier === 'boss';
    const hpBefore = run.hp;
    E.finishCombat(run);
    if (run.hp > hpBefore && E.hasRelic(run, 'regenIdol')) {
      flashRelic('regenIdol');
      const p = centerOf($('#hero .sprite'));
      popup('+' + (run.hp - hpBefore), p.x, p.y - 30, 'heal', 1000);
    }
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
    screenShake(true);
    setTimeout(() => { ui.resolving = false; finishRun(false); }, 900);
  }

  function endTurn() {
    if (!run.combat || run.combat.over || ui.busy) return;
    ui.selected = null; ui.targeting = null; hideTargetLayer();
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

    // 유물 (정예 · 보스)
    if (rw.relic && !rw.relicTaken) {
      const def = DB.relics[rw.relic];
      const el = document.createElement('div');
      el.className = 'gain-chip gain-relic';
      el.style.setProperty('--h', def.hue);
      el.innerHTML = '<div class="ob">' + RSIG(def.id) + '</div><div><span class="tag">RELIC</span><b>' + def.name + '</b><span>' + def.desc + '</span></div>';
      el.addEventListener('click', () => {
        const got = E.takeRewardRelic(run);
        if (!got) return;
        el.classList.add('taken');
        renderTopbar();
        acquireRelicFx(got);
        saveRun();
      });
      gains.appendChild(el);
    }

    rw.orbs.forEach((type, i) => {
      const def = DB.orbs[type];
      const el = document.createElement('div');
      el.className = 'gain-chip gain-orb' + (rw.orbTaken[i] ? ' taken' : '');
      el.style.setProperty('--h', def.hue);
      el.innerHTML = '<div class="ob">' + OSIG(type) + '</div><div><b>' + def.name + '</b><span>' + def.desc + '</span></div>';
      el.addEventListener('click', () => {
        E.takeRewardOrb(run, i);
        el.classList.add('taken');
        AU.sfx('craftOk');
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
          if (ui.suppress && Date.now() < ui.suppress) return;
          E.takeRewardCard(run, i);
          AU.sfx('draw');
          toast(DB.cards[id].name + ' 획득', 'good');
          saveRun(); renderTopbar(); renderReward();
        });
        box.appendChild(el);
        const info = document.createElement('button');
        info.type = 'button';
        info.className = 'card-info';
        info.title = '카드 상세 — 키워드·개조 이력';
        info.textContent = 'ⓘ';
        info.addEventListener('click', (ev) => { ev.stopPropagation(); openCardDetail(card, {}); });
        box.appendChild(info);
        bindLongPress(el, () => openCardDetail(card, {}));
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
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'card-info';
      info.title = '카드 상세 — 키워드·개조 이력';
      info.textContent = 'ⓘ';
      info.addEventListener('click', (ev) => { ev.stopPropagation(); openCardDetail(E.makeCard(it.id), {}); });
      d.appendChild(info);
      bindLongPress(d, () => openCardDetail(E.makeCard(it.id), {}));
      const p = document.createElement('div');
      p.className = 'price';
      p.textContent = it.sold ? '판매 완료' : '◉ ' + it.price;
      d.appendChild(p);
      d.addEventListener('click', () => {
        if (ui.suppress && Date.now() < ui.suppress) return;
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

    if (s.relic) {
      const secR = document.createElement('div');
      secR.className = 'shop-sec';
      secR.innerHTML = '<h3>유물</h3>';
      const rowR = document.createElement('div');
      rowR.className = 'shop-row';
      const def = DB.relics[s.relic.id];
      const it = s.relic;
      const d = document.createElement('div');
      d.className = 'shop-item relic-item' + (it.sold ? ' sold' : '') + (run.gold < it.price ? ' too-poor' : '');
      d.style.setProperty('--h', def.hue);
      d.innerHTML = '<div class="relic-pick"><div class="ob">' + RSIG(def.id) + '</div><div><b>' + def.name + '</b><span>' + def.desc + '</span></div></div><div class="price">' + (it.sold ? '판매 완료' : '◉ ' + it.price) + '</div>';
      d.addEventListener('click', () => {
        const r = E.shopBuyRelic(run);
        if (!r.ok) return toast(r.reason, 'bad');
        AU.sfx('coin');
        renderTopbar();
        acquireRelicFx(r.relic);
        renderShop(); saveRun();
      });
      rowR.appendChild(d);
      secR.appendChild(rowR);
      body.appendChild(secR);
    }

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
        if (out.relics && out.relics.length) { out.relics.forEach((id) => acquireRelicFx(DB.relics[id])); }
        else if (out.orbs && out.orbs.length) AU.sfx('craftOk');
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
    $('#endlessStat').innerHTML = '현재 ' + (run.endless.depth || 0) + '층 · 최고 기록 ' + Math.max(meta.bestEndless, run.endless.depth) + '층<br>체력 ' + run.hp + '/' + run.maxHp + ' · 오브 ' + run.orbs.length + '개 · 유물 ' + (run.relics || []).length + '개';
  }

  /* ═══════════════ 결과 ═══════════════ */

  /* 최근 런 전적 — 최대 20개 (finishRun·결과 화면 진입 양쪽에서 1회만) */
  function recordHistory(victory) {
    if (!run || run.__histDone) return;
    run.__histDone = true;
    meta.history = meta.history || [];
    meta.history.unshift({
      at: Date.now(), stance: run.stance, win: !!victory,
      act: run.map ? run.map.act : 1, depth: run.endless.on ? run.endless.depth : 0,
      kills: run.stats.kills || 0, bosses: run.stats.bosses || 0,
      orbs: run.stats.orbsUsed || 0, relics: (run.relics || []).length,
      seed: DB.seedCode(run.seed), turns: run.stats.turns || 0
    });
    meta.history = meta.history.slice(0, 20);
    saveMeta();
  }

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
    recordHistory(!!victory);
    run.earned.forEach((id) => { if (!meta.ach[id]) meta.ach[id] = Date.now(); });
    (run.titles || []).forEach((t) => { if (meta.titles.indexOf(t) < 0) meta.titles.push(t); });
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
      ['개조', st.orbsUsed || 0],
      ['유물', (run.relics || []).length],
      ['총 피해', st.damage],
      ['받은 피해', st.taken]
    ].map(([k, v]) => '<div class="rs-item"><b>' + v + '</b><span>' + k + '</span></div>').join('');

    const tops = E.topCards(run, 3);
    $('#top3').innerHTML = tops.map((c, i) =>
      '<div class="top3-item' + (c.corrupt ? ' corrupt' : '') + '"><div class="rank">' + (i + 1) + '</div><div><div class="t3n">' + esc(c.name) + (c.corrupt ? ' ☠' : '') + '</div><div class="t3d">' + hl(c.text) + '</div></div><div class="pw">전투력 ' + c.power + '</div></div>'
    ).join('') || '<div class="empty-note">개조한 카드가 없다</div>';

    /* 이번 런 하이라이트 — 최다 피해 카드 · 개조 · 처치 · 유물을 한눈에 */
    const hlBox = $('#runHighlights');
    if (hlBox) {
      const best = bestDamageCard();
      const items = [];
      items.push({
        k: '최다 피해 카드',
        v: best ? esc(best.name) + (best.corrupt ? ' ☠' : '') : '—',
        s: best ? '누적 ' + best.dmg + ' 피해' : '아직 기록 없음',
        cls: best && best.corrupt ? ' corrupt' : ''
      });
      items.push({
        k: '한 방 최고',
        v: st.bestHit ? st.bestHit : 0,
        s: st.bestHit ? (DB.cards[st.bestHitCard] ? DB.cards[st.bestHitCard].name : '') + (st.bestHitTo ? ' → ' + st.bestHitTo : '') : '—'
      });
      items.push({ k: '오브 개조', v: st.orbsUsed || 0, s: '타락 ' + (run.crafted || []).length + '장 · 대박 ' + (run.crafted || []).filter((c) => c.jackpot).length });
      items.push({ k: '처치', v: st.kills || 0, s: '정예 ' + (st.elites || 0) + ' · 보스 ' + (st.bosses || 0) });
      items.push({ k: '유물', v: (run.relics || []).length, s: (run.relics || []).slice(0, 3).map((id) => (DB.relics[id] || {}).name).filter(Boolean).join(' · ') || '없음' });
      items.push({ k: '시드', v: DB.seedCode(run.seed), s: '같은 판을 다시 — 코드를 복사해 도전', cls: ' seed' });
      hlBox.innerHTML = items.map((it) =>
        '<div class="rh-item' + (it.cls || '') + '"><span class="rh-k">' + esc(it.k) + '</span><b class="rh-v">' + (typeof it.v === 'number' ? it.v : it.v) + '</b><span class="rh-s">' + esc(it.s) + '</span></div>'
      ).join('');
    }

    const badges = [];
    run.earned.forEach((id) => { const a = DB.achievements[id]; if (a) badges.push('<span class="badge">' + a.name + '</span>'); });
    (run.titles || []).forEach((x) => badges.push('<span class="badge">칭호 · ' + x + '</span>'));
    $('#unlocked').innerHTML = badges.join('');
    $('#resultSeed').textContent = DB.seedCode(run.seed);
  }

  /* 결과 화면 — 이번 런 최다 피해 카드 */
  function bestDamageCard() {
    const cd = (run && run.stats && run.stats.cardDmg) || {};
    let uid = null, best = 0;
    Object.keys(cd).forEach((u) => { if (cd[u] > best) { best = cd[u]; uid = u; } });
    if (!uid) {
      if (run && run.stats.bestHitCard && DB.cards[run.stats.bestHitCard]) {
        return { name: DB.cards[run.stats.bestHitCard].name, dmg: run.stats.bestHit || 0, corrupt: false };
      }
      return null;
    }
    const pools = [run.deck, run.hand, run.discardPile, run.exhaustPile];
    let card = null;
    for (let i = 0; i < pools.length && !card; i++) card = (pools[i] || []).find((c) => c.uid === uid) || null;
    const def = card ? DB.cards[card.id] : null;
    if (!def) return { name: '알 수 없음', dmg: best, corrupt: false };
    return { name: def.name, dmg: best, corrupt: !!(card && card.m && (card.m.cor || []).length) };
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

  /* ═══════════════ 후원 ═══════════════ */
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
    hideTip(); hideKwTips();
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

  /* ═══════════════ 카드 상세 (v4.0) ═══════════════
     확대 카드 + 오브 개조 이력 + 키워드 규칙을 한 화면에. 모바일도 호버 없이 열린다. */
  function cardHistoryHtml(card) {
    const m = card.m || {};
    const hist = (m.hist || []).slice().reverse();
    if (hist.length) {
      return '<div class="cd-hist">' + hist.map((h) =>
        '<div class="hrow"><i>' + esc(h.orb || '오브') + '</i><span>' + esc(h.label || '') + '</span>' +
        (h.power ? '<span class="d">전투력 ' + h.power + '</span>' : '') + '</div>').join('') + '</div>';
    }
    const rows = [];
    if (m.d) rows.push(['진화', '피해 +' + m.d]);
    if (m.b) rows.push(['진화', '방어 +' + m.b]);
    if (m.cost) rows.push(['진화', '코스트 ' + (m.cost > 0 ? '+' : '') + m.cost]);
    (m.ex || []).forEach((id) => { const e = (DB.ampExtras || []).find((x) => x.id === id); rows.push(['증폭', e ? e.name : id]); });
    if (m.aff) { const a = (DB.affixes || []).find((x) => x.id === m.aff); rows.push(['변질', a ? a.name : m.aff]); }
    (m.cor || []).forEach((id) => {
      const b = (DB.boons || []).find((x) => x.id === id);
      const c = (DB.curses || []).find((x) => x.id === id);
      if (b) rows.push(['대박', b.name]); else if (c) rows.push(['부작용', c.name]); else rows.push(['타락', id]);
    });
    if (!rows.length) return '<div class="none">아직 오브로 개조하지 않은 원본 카드다.</div>';
    return '<div class="cd-hist">' + rows.map((r) => '<div class="hrow"><i>' + esc(r[0]) + '</i><span>' + esc(r[1]) + '</span></div>').join('') + '</div>';
  }

  function openCardDetail(card, opts) {
    opts = opts || {};
    if (!card) return;
    const d = DB.cards[card.id];
    if (!d) return;
    const rarity = d.rarity || 'common';
    const stance = d.stance === 'any' ? '중립' : DB.stances[d.stance].job;
    const cost = E.cardCost(card);
    const kws = GL ? GL.forCard(card) : [];
    const body = document.createElement('div');
    body.className = 'card-detail';
    const left = document.createElement('div');
    left.className = 'cd-card';
    const big = buildCard(card);
    big.style.cssText = 'width:224px;height:314px;margin:0;--rot:0deg;--dy:0px';
    left.appendChild(big);
    const right = document.createElement('div');
    right.className = 'cd-info';
    right.innerHTML =
      '<div class="cd-name">' + esc(d.name) + '<span class="cd-rar">' + (RARITY[rarity] || '') + '</span></div>' +
      '<div class="cd-meta"><span>코스트 ' + cost + '</span><span>' + (d.type === 'attack' ? '공격' : '기술') + '</span><span>' + esc(stance) + '</span>' + (d.exhaust ? '<span>소멸</span>' : '') + '</div>' +
      '<div class="cd-block"><h4>현재 수치</h4><p>' + DB.describe(card).map(hl).join('<br>') + '</p></div>' +
      '<div class="cd-block"><h4>오브 개조 이력</h4>' + cardHistoryHtml(card) + '</div>' +
      '<div class="cd-block"><h4>키워드 · 규칙</h4>' + (kws.length ? '<div class="cd-kws">' + kws.map((id) => kwTipHtml(id, true)).join('') + '</div>' : '<div class="cd-empty">이 카드에 특수 키워드는 없다.</div>') + '</div>';
    body.appendChild(left);
    body.appendChild(right);
    const foot = [{ label: '닫기', onClick: () => { closeModal(); if (run && run.combat) renderBattle(); } }];
    if (opts.craft && run && (run.orbs || []).length) {
      foot.unshift({ label: '오브로 개조', primary: true, onClick: () => { closeModal(); openCraft(card.uid); } });
    }
    openModal('카드 상세', body, foot);
    AU.sfx('click');
  }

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
        openCardDetail(card, { craft: true });
      });
      if (!opts.removeMode) bindLongPress(el, () => openCardDetail(card, { craft: true }));
      grid.appendChild(el);
    });

    openModal(opts.removeMode ? '카드 제거 — 1장 선택' : '덱', wrap, [{ label: '닫기', onClick: closeModal }]);
  }

  /* 더미 확인 — 뽑을 더미 / 버릴 더미 실제 카드 목록 */
  function openPile(kind) {
    if (!run || !run.combat) return;
    const list = kind === 'draw'
      ? run.drawPile.slice().sort((a, b) => DB.cards[a.id].name.localeCompare(DB.cards[b.id].name, 'ko'))
      : kind === 'exhaust'
        ? (run.exhaustPile || []).slice().sort((a, b) => DB.cards[a.id].name.localeCompare(DB.cards[b.id].name, 'ko'))
        : run.discardPile.slice().reverse();
    const wrap = document.createElement('div');
    const note = document.createElement('p');
    note.className = 'pile-modal-note';
    note.textContent = kind === 'draw'
      ? '뽑을 더미 — 다음에 뽑힐 카드들 (이름순 · 실제 순서는 비공개) · 소멸 ' + run.exhaustPile.length + '장'
      : kind === 'exhaust'
        ? '소멸 더미 — 이번 전투에서 소멸한 카드 (이름순 · 전투가 끝나면 덱으로 돌아온다)'
        : '버릴 더미 — 가장 최근에 버린 카드부터 · 소멸 ' + run.exhaustPile.length + '장';
    wrap.appendChild(note);
    const grid = document.createElement('div');
    grid.className = 'deck-grid';
    list.forEach((card) => {
      const el = buildCard(card);
      el.style.width = '112px'; el.style.height = '160px'; el.style.margin = '0';
      el.addEventListener('click', () => { if (ui.suppress && Date.now() < ui.suppress) return; openCardDetail(card, {}); });
      grid.appendChild(el);
    });
    wrap.appendChild(grid);
    if (!list.length) {
      const e = document.createElement('div');
      e.className = 'empty-note';
      e.textContent = '아직 카드가 없다';
      wrap.appendChild(e);
    }
    openModal((kind === 'draw' ? '뽑을 더미' : kind === 'exhaust' ? '소멸 더미' : '버릴 더미') + ' · ' + list.length + '장', wrap, [{ label: '닫기', onClick: closeModal }]);
  }

  function openRelicList() {
    if (!run) return;
    const wrap = document.createElement('div');
    wrap.className = 'relic-list';
    const ids = run.relics || [];
    if (!ids.length) wrap.innerHTML = '<div class="empty-note">아직 유물이 없다.<br>정예 · 보스 · 이벤트 · 상점에서 얻는다.</div>';
    ids.forEach((id) => {
      const r = DB.relics[id]; if (!r) return;
      const row = document.createElement('div');
      row.className = 'relic-row';
      row.style.setProperty('--rh', r.hue);
      row.innerHTML = '<div class="ob">' + DB.sigSvg(r.sig) + '</div><div><b>' + esc(r.name) + '</b><span>' + esc(r.desc) + '</span></div>';
      wrap.appendChild(row);
    });
    openModal('유물 · ' + ids.length + ' / ' + DB.RELIC_IDS.length, wrap, [{ label: '닫기', onClick: closeModal }], true);
  }

  /* ── 개조 ── */
  function openCraft(cardUid, forcedType) {
    const card = E.findCard(run, cardUid);
    if (!card) return;
    const type = forcedType || null;
    const body = document.createElement('div');
    body.className = 'craft-center';
    const bgArt = type === 'corrupt' ? 'assets/art/card_curse.webp' : 'assets/art/card_orb.webp';
    body.innerHTML = '<div class="craft-bg" aria-hidden="true" style="background-image:url(' + bgArt + ')"></div>';
    const cardWrap = buildCard(card);
    cardWrap.style.width = '150px'; cardWrap.style.height = '212px'; cardWrap.style.margin = '0';
    body.appendChild(cardWrap);
    cardWrap.addEventListener('click', () => { if (type) openCardDetail(card, {}); });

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
    const orbDef = run.orbs[orbIndex] || DB.orbs.evolution;
    const type = orbDef.type;
    const r = E.craft(run, orbIndex, cardUid, option);
    if (!r.ok) { toast(r.reason || '개조 실패', 'bad'); return; }
    ui.armedOrb = -1; /* 개조 후 장착 상태 해제 */
    bolt(cardEl);
    const cp = centerOf(cardEl);
    const corrupt = r.effect === 'corrupt';
    VFX.magicCircle(cp.x, cp.y, { color: corrupt ? '#ff5b7a' : '#b9a6ff', r: 96, dur: 900 });
    VFX.radialLightning(cp.x, cp.y, { n: 6, len: 150, color: corrupt ? '#ff8fa5' : '#c9b8ff', dur: 380 });
    VFX.sparkle(cp.x, cp.y, { color: corrupt ? '#ffd479' : '#d9ccff', r: 60, n: 6 });
    AU.sfx(r.effect === 'corrupt' && r.jackpot ? 'jackpot' : r.effect === 'corrupt' ? 'orb' : 'craftOk');
    flash(corrupt ? 'rgba(255,60,90,.45)' : 'rgba(154,125,255,.5)');
    saveMeta(); saveRun();
    const body = document.createElement('div');
    body.className = 'craft-center craft-seq';
    const newCard = E.findCard(run, cardUid) || { uid: 'x', id: 'strike', m: { d: 0, b: 0, cost: 0, ex: [], aff: null, cor: [], used: [] } };
    const cw = window.innerWidth <= 520 ? 104 : 134;
    const ch = Math.round(cw * 1.41);
    const side = (kind, label, cardObj) => {
      const box = document.createElement('div');
      box.className = 'cs-side cs-' + kind;
      const tag = document.createElement('span');
      tag.className = 'cs-tag';
      tag.textContent = label;
      const el = buildCard(cardObj);
      el.style.width = cw + 'px'; el.style.height = ch + 'px'; el.style.margin = '0';
      box.appendChild(tag);
      box.appendChild(el);
      return box;
    };
    const stage = document.createElement('div');
    stage.className = 'cs-stage';
    const beforeBox = side('before', 'BEFORE', prevCard || newCard);
    const mid = document.createElement('div');
    mid.className = 'cs-orb';
    mid.style.setProperty('--h', orbDef.hue);
    mid.innerHTML = OSIG(type) + '<i class="cs-orb-ring"></i><i class="cs-orb-spark"></i>';    const afterBox = side('after', 'AFTER', newCard);
    stage.appendChild(beforeBox);
    stage.appendChild(mid);
    stage.appendChild(afterBox);
    const flashEl = document.createElement('div');
    flashEl.className = 'cs-flash';
    body.appendChild(stage);
    body.appendChild(flashEl);

    const delta = document.createElement('div');
    delta.className = 'craft-delta cs-delta';
    body.appendChild(delta);

    if (r.effect === 'corrupt') {
      const box = document.createElement('div');
      box.className = 'roll-reveal cs-rolls';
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
    } else {
      const names = { dmg: '진화 — 피해 +3', blk: '진화 — 방어 +3', cost: '진화 — 코스트 -1' };
      const orbLabel = type === 'amplify' ? '증폭 — ' : type === 'transmute' ? '변질 — ' : '';
      body.appendChild(notebox(r.name ? orbLabel + r.name : (names[r.effect] || '개조 완료')));
      delta.innerHTML = '<span>' + hl(prevText) + '</span><span>→</span><b>' + hl(r.text) + '</b>';
    }

    toast('개조 성공 — ' + DB.cards[newCard.id].name + ' · 전투력 ' + r.power, 'good');
    const openResult = () => {
      openModal('오브 크래프팅', body, [
        { label: '덱 보기', onClick: () => openDeck({}) },
        { label: '확인', primary: true, onClick: () => { closeModal(); render(); } }
      ], true);
      /* Before → 오브 주입 섬광 → After 변신 */
      setTimeout(() => {
        body.classList.add('inject');
        AU.sfx('orb');
        const mp = centerOf(mid);
        try {
          VFX.magicCircle(mp.x, mp.y, { color: corrupt ? '#ff5b7a' : '#c9b8ff', r: 58, dur: 700 });
          VFX.sparkle(mp.x, mp.y, { color: '#fff3cf', r: 38, n: 6, dur: 480 });
        } catch (e) {}
      }, 300);
      setTimeout(() => {
        flashEl.classList.add('go');
        AU.sfx(corrupt && r.jackpot ? 'jackpot' : 'craftOk');
        try {
          const mp = centerOf(afterBox);
          VFX.burst(mp.x, mp.y, { kind: corrupt ? 'abyss' : 'star', r: 86, n: 18, rays: 8, dur: 560 });
          if (corrupt) VFX.radialLightning(mp.x, mp.y, { n: 5, len: 90, color: '#ff8fa5', dur: 340 });
          else VFX.radialLightning(mp.x, mp.y, { n: 4, len: 70, color: '#c9b8ff', dur: 300 });
        } catch (e) {}
      }, 620);
      setTimeout(() => { body.classList.add('revealed'); }, 760);
      setTimeout(() => { body.classList.remove('inject'); }, 1400);
    };
    if (r.effect === 'corrupt' && r.jackpot) {
      openResult();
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
      }, 1650);
    } else {
      if (corrupt) setTimeout(() => flash('rgba(255,60,90,.55)'), 640);
      openResult();
    }
  }

  /* ═══════════════ 도감 ═══════════════ */
  function openCodex(tab) {
    tab = tab || 'record';
    const body = document.createElement('div');
    const tabs = document.createElement('div');
    tabs.className = 'codex-tabs';
    [['record', '기록'], ['corrupt', '타락 도감'], ['titles', '칭호 · 업적'], ['relics', '유물']].forEach(([k, label]) => {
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
      /* 최근 런 전적 (최대 20) */
      if ((meta.history || []).length) {
        const h = document.createElement('div');
        h.className = 'hist-box';
        h.innerHTML = '<div class="hist-h">최근 런 전적</div>' + meta.history.map((r) => {
          const d = new Date(r.at);
          const when = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
          const where = r.win ? (r.depth ? '심연 ' + r.depth + '층' : '클리어') : 'ACT ' + r.act + ' 몰사';
          return '<div class="hist-row' + (r.win ? ' win' : '') + '"><span class="hs">' + esc(DB.stances[r.stance].name) + '</span>' +
            '<span class="hw">' + where + '</span><span class="hk">처치 ' + r.kills + ' · 개조 ' + r.orbs + ' · 유물 ' + r.relics + '</span>' +
            '<span class="hd">' + when + '</span></div>';
        }).join('');
        body.appendChild(h);
      }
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
    } else if (tab === 'relics') {
      list.innerHTML = DB.RELIC_IDS.map((id) => {
        const r = DB.relics[id];
        return '<div class="relic-row" style="--rh:' + r.hue + '"><div class="ob">' + DB.sigSvg(r.sig) + '</div><div><b>' + esc(r.name) + '</b><span>' + esc(r.desc) + ' · ' + ({ common: '일반', uncommon: '희귀', rare: '전설' }[r.tier] || '') + '</span></div></div>';
      }).join('');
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
  $('#pileDraw').addEventListener('click', () => openPile('draw'));
  $('#pileDiscard').addEventListener('click', () => openPile('discard'));
  const pex = $('#pileExhaust');
  if (pex) pex.addEventListener('click', () => openPile('exhaust'));
  const blog = $('#btnLog');
  if (blog) blog.addEventListener('click', toggleLog);
  $('#relicBar').addEventListener('click', (e) => { if (run && (run.relics || []).length) openRelicList(); });
  $('#btnMenu').addEventListener('click', () => openMenu());

  /* ── 메뉴 · 설정 — 전투 속도(1×/2×) · 화면 흔들림 · 로그 (localStorage 유지) ── */
  function openMenu() {
    const s = settings();
    const body = document.createElement('div');
    body.className = 'menu-panel';
    body.innerHTML =
      '<div class="menu-note">' + (run ? esc(DB.stances[run.stance].name) + ' · ACT ' + (run.map ? run.map.act : 1) + ' · 체력 ' + run.hp + '/' + run.maxHp : '런 없음') + '</div>' +
      '<div class="menu-row"><span>전투 속도</span><div class="seg" id="segSpeed">' +
        '<button type="button" data-v="1" class="' + (s.speed === 1 ? 'on' : '') + '">1×</button>' +
        '<button type="button" data-v="2" class="' + (s.speed === 2 ? 'on' : '') + '">2×</button></div></div>' +
      '<div class="menu-row"><span>화면 흔들림</span><div class="seg" id="segShake">' +
        '<button type="button" data-v="1" class="' + (s.shake ? 'on' : '') + '">ON</button>' +
        '<button type="button" data-v="0" class="' + (!s.shake ? 'on' : '') + '">OFF</button></div></div>' +
      '<div class="menu-row"><span>전투 로그</span><div class="seg"><button type="button" id="segLog" class="' + (ui.logOpen ? 'on' : '') + '">' + (ui.logOpen ? '켜짐' : '꺼짐') + '</button></div></div>' +
      '<p class="menu-tip">단축키 — 1~9 카드 · Space 턴 종료 · D 덱 · L 로그 · Esc 닫기</p>';
    const segSpeed = body.querySelector('#segSpeed');
    if (segSpeed) segSpeed.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      settings().speed = parseInt(b.dataset.v, 10) === 2 ? 2 : 1;
      saveMeta(); AU.sfx('click'); openMenu();
    });
    const segShake = body.querySelector('#segShake');
    if (segShake) segShake.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      settings().shake = b.dataset.v === '1';
      saveMeta(); AU.sfx('click'); openMenu();
    });
    const segLog = body.querySelector('#segLog');
    if (segLog) segLog.addEventListener('click', () => { closeModal(); if (ui.screen === 'battle') toggleLog(); });
    openModal('메뉴 · 설정', body, [
      { label: '유물', onClick: () => { closeModal(); openRelicList(); } },
      { label: '도감', onClick: () => { closeModal(); openCodex('record'); } },
      { label: '후원', onClick: () => { closeModal(); openSupport(); } },
      { label: '처음으로', onClick: () => { closeModal(); if (confirm('타이틀로 돌아갈까? (런은 저장됩니다)')) go('title'); } },
      { label: '닫기', primary: true, onClick: closeModal }
    ]);
  }
  $('#btnHome').addEventListener('click', () => {
    if (confirm('타이틀로 돌아갈까? (런은 저장됩니다)')) go('title');
  });
  $('#modalClose').addEventListener('click', closeModal);
  $('#overlay').addEventListener('click', (e) => { if (e.target === $('#overlay')) closeModal(); });
  $('#btnHint').addEventListener('click', () => {
    ui.hintOpen = !ui.hintOpen;
    if (ui.hintTimer) { clearTimeout(ui.hintTimer); ui.hintTimer = null; }
    renderBattle();
  });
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
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    /* Esc — 어느 화면에서든 모달·툴팁 닫기 */
    if (e.key === 'Escape') {
      ui.selected = null; ui.targeting = null; hideTargetLayer(); hideKwTips(); hideTip(); closeModal();
      if (run && run.combat && ui.screen === 'battle') renderBattle();
      return;
    }
    if (ui.screen !== 'battle') return;
    if (e.key >= '1' && e.key <= '9') {
      const i = parseInt(e.key, 10) - 1;
      if (run.hand[i]) onCardClick(i, run.hand[i]);
    } else if (e.key === ' ') { e.preventDefault(); endTurn(); }
    else if (e.key === 'd' || e.key === 'D') { openDeck({}); }
    else if (e.key === 'l' || e.key === 'L') { toggleLog(); }
  });
  /* 아레나 전경 패럴랙스 — 마우스가 움직이면 전경 기둥이 살짝 따라 흐른다 */
  (function bindParallax() {
    const f = $('#battleField');
    if (!f) return;
    f.addEventListener('pointermove', (e) => {
      const r = f.getBoundingClientRect();
      if (!r.width) return;
      const nx = (e.clientX - r.left) / r.width - .5;
      f.style.setProperty('--par', (nx * 18).toFixed(1));
    }, { passive: true });
    f.addEventListener('pointerleave', () => f.style.setProperty('--par', '0'));
  })();

  window.addEventListener('resize', () => {
    if (ui.screen === 'map' && run && run.phase === 'map') renderMap();
    if (ui.targeting !== null) updateTargetArrow(ui.lastPointer);
    placeKwTips();
  });

  /* 시작 */
  VFX.init($('#vfx'));
  if (window.Ambient) window.Ambient.init($('#ambient'));
  /* 아레나 배경 미리 불러오기 */
  [dummy('assets/art/arena_wall.webp'), dummy('assets/art/arena_abyss.webp')].forEach((im) => {});
  function dummy(src) { const i = new Image(); i.src = src; return i; }

  window.OGB = {
    get run() { return run; }, set run(v) { run = v; }, ui: ui, go: go, render: render, renderBattle: renderBattle,
    openDeck: openDeck, openCraft: openCraft, openPile: openPile, endTurn: endTurn, meta: () => meta,
    audio: AU, support: openSupport, seedCode: (s) => DB.seedCode(s), weeklySeed: () => DB.weeklySeed(),
    showTipFor: showTipFor, flashRelic: flashRelic, acquireRelicFx: acquireRelicFx,
    previewDamage: (card, idx) => E.previewDamage(run, card, idx), applyHpPreview: applyHpPreview,
    clearHpPreview: clearHpPreview, bossIntro: maybeBossIntro, hitstop: hitstop,
    openCardDetail: openCardDetail, glossary: GL, settings: settings, toggleLog: toggleLog,
    history: () => (meta.history || []), cameraPunch: cameraPunch, aberration: aberration,
    kwTips: showKwTips, hideKwTips: hideKwTips,
    ambient: window.Ambient || null
  };
  AU.music('battle');
  render();
})();
