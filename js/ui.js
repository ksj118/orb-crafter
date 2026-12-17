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
  /* 후원 링크 — 투네이션(버건디 채널) 후원 페이지. 다른 링크로 바꾸려면 url 한 줄만 고치면 된다. */
  const SUPPORT = {
    url: 'https://toon.at/donate/burgundy0',
    label: '투네이션으로 커피 한 잔 후원하기',
    note: '이 게임은 광고도 과금도 없이 혼자 만들고 있습니다. 후원도 좋지만, 버그·불편한 점·이런 카드가 있었으면 하는 아이디어를 보내 주시는 게 더 큰 도움이 됩니다.'
  };
  const RARITY = { basic: '기본', common: '일반', uncommon: '희귀', rare: '전설' };
  /* 무료 공개 · 가벼운 후원/피드백 안내 문구 (현물 이벤트 없음) */
  const FREE_NOTE = {
    title: '무료로 공개하는 웹게임',
    body: '광고도 결제도 없다. 설치 없이 브라우저에서 바로, 끝까지 무료.',
    sub: '재미있었다면 커피 한 잔 · 버그나 불편한 점은 편하게 알려 주세요.'
  };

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
        m.warehouse = m.warehouse || { cards: [], relics: [], unlocked: 1 };
        m.warehouse.cards = m.warehouse.cards || []; m.warehouse.relics = m.warehouse.relics || []; m.warehouse.unlocked = m.warehouse.unlocked || 1;
        m.hall = m.hall || []; m.trueEnd = m.trueEnd || 0;
        m.shards = typeof m.shards === 'number' ? m.shards : 0;
        m.forge = m.forge || { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 };
        return m;
      }
    } catch (e) { /* 무시 */ }
    return { bestClear: false, bestEndless: 0, runs: 0, clears: 0, ach: {}, titles: [], corruptLog: [], bestCards: [], runsByStance: {}, clearsByStance: {}, fastest: 0,
      hall: [], trueEnd: 0, shards: 0, forge: { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 },
      warehouse: { cards: [], relics: [], unlocked: 1 } };
  }
  function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {} }
  /* v5.0 창고(보관함) — 출격에서 귀환한 개조 카드 · 유물 */
  function warehouse() {
    if (!meta.warehouse) meta.warehouse = { cards: [], relics: [], unlocked: 1 };
    const wh = meta.warehouse;
    wh.cards = wh.cards || []; wh.relics = wh.relics || []; wh.unlocked = Math.max(1, wh.unlocked || 1);
    return wh;
  }
  function saveWarehouse() { meta.warehouse = warehouse(); saveMeta(); }

  /* v6.2 — 진엔딩 클리어 시 완전 초기화: 창고 카드·유물·파편·대장간 강화·해금 구역을 백지로 되돌린다.
     (기록·도감·명예의 전당·칭호는 남긴다) */
  function resetAllProgress() {
    const wh = warehouse();
    wh.cards = []; wh.relics = []; wh.unlocked = 1;
    meta.shards = 0;
    meta.forge = { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 };
    saveWarehouse();
  }
  /* 소요 시간 표기 — MM분 SS초 */
  function fmtDuration(ms) {
    const total = Math.max(0, Math.round((ms || 0) / 1000));
    return Math.floor(total / 60) + '분 ' + String(total % 60).padStart(2, '0') + '초';
  }
  function runDurationMs() {
    if (!run) return 0;
    if (run.durationMs) return run.durationMs;
    if (run.playMs) return run.playMs;
    return Math.max(0, Date.now() - (run.startedAt || Date.now()));
  }

  /* ═══════════════ 저장/복원 ═══════════════ */
  function saveRun() {
    if (!run || run.phase === 'victory' || run.phase === 'dead' || run.phase === 'extracted') { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} return; }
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
      if (!r.dungeon) return null;   /* v4 이전 맵 저장본은 v5에서 버린다 */
      r.zone = r.zone || 1;
      r.zoneOrder = (r.zoneOrder && r.zoneOrder.length >= 8) ? r.zoneOrder : DB.themeOrder(r.seed);
      r.env = E.zoneOf(r).env;
      if (typeof r.blood !== 'number') r.blood = 0;
      if (typeof r.chain !== 'number') r.chain = 0;
      if (typeof r.heat !== 'number') r.heat = 20;
      if (typeof r.ammo !== 'number') r.ammo = 2;
      r.overheat = !!r.overheat;
      r.currentEvent = DB.events.find((e) => e.id === (r.event && r.event.id)) || null;
      return r;
    } catch (e) { return null; }
  }

  /* 소요 시간 계측 — 탭이 보이고 출격이 진행 중일 때만 1초씩 누적한다 (자리를 비운 시간·방치 시간은 빠진다) */
  let __tickAt = Date.now();
  const ACTIVE_PHASES = { map: 1, battle: 1, reward: 1, shop: 1, event: 1, altar: 1, exit: 1, rest: 1, endless_choice: 1 };
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(2000, Math.max(0, now - __tickAt));
    __tickAt = now;
    if (!run || document.hidden || !ACTIVE_PHASES[run.phase]) return;
    run.playMs = (run.playMs || 0) + dt;
  }, 1000);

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
    if (!meta.settings) meta.settings = { speed: 1, shake: true, qte: true, perf: 'normal' };
    if (meta.settings.speed !== 2) meta.settings.speed = 1;
    if (typeof meta.settings.shake !== 'boolean') meta.settings.shake = true;
    if (typeof meta.settings.qte !== 'boolean') meta.settings.qte = true;
    if (meta.settings.perf !== 'low') meta.settings.perf = 'normal';
    return meta.settings;
  }
  /* v5.0 성능 모드 — 저사양: 필름 그레인 · 안개 애니메이션 · 배경 앰비언트 입자만 비활성화 */
  function applyPerf() {
    const low = settings().perf === 'low';
    document.body.classList.toggle('perf-low', low);
    window.OG_PERF_LOW = low;
    if (low && window.Ambient && window.Ambient.stop) { try { window.Ambient.stop(); } catch (e) {} }
  }
  /* v6.0 구역 테마 — 팔레트 · 조명 · 안개 · 앰비언트를 구역마다 완전히 다르게 */
  function applyZoneVisuals() {
    const zi = run ? E.zoneOf(run) : null;
    const p = (zi && zi.palette) || DB.ZONE_THEMES.wall.palette;
    const b = document.body;
    b.dataset.zone = zi ? zi.theme : 'wall';
    b.style.setProperty('--z-a', p.a);
    b.style.setProperty('--z-b', p.b);
    b.style.setProperty('--z-c', p.c);
    b.style.setProperty('--z-glow', p.glow);
    b.style.setProperty('--z-fog', p.fog);
    b.style.setProperty('--z-accent', p.accent);
    const themeEl = $('#arenaTheme');
    if (themeEl) themeEl.dataset.zone = zi ? zi.theme : 'wall';
    const mapScr = $('#scr-map');
    if (mapScr) mapScr.dataset.zone = zi ? zi.theme : 'wall';
    return p;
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
    hideKwTips();   /* 화면을 옮기면 카드 옆 키워드 패널도 즉시 걷힌다(결과·엔딩 위에 남지 않게) */
    const tb = $('#topbar');
    tb.classList.toggle('hidden', s === 'title' || s === 'stance' || s === 'ending');
    const rb = $('#relicBar');
    rb.classList.toggle('hidden', s === 'title' || s === 'stance' || s === 'ending' || !run);
    const bossNow = s === 'battle' && run && run.combat && run.combat.enemies.some((e) => e.tier === 'boss' && e.hp > 0);
    applyZoneVisuals();
    AU.music(s === 'title' || s === 'stance' ? 'title' : bossNow ? 'boss' : (s === 'result' || s === 'ending') ? 'ending' : 'battle');
    if (AU.zone) { try { AU.zone(run ? E.zoneOf(run).theme : 'wall'); } catch (e) {} }
    if (s === 'result' && run) recordHistory(run.phase === 'dead' ? 'dead' : (run.extract && run.extract.reason === 'boss' ? 'boss' : 'exit'));
    if (s === 'battle') { try { window.Ambient && window.Ambient.start(); } catch (e) {} preloadBattlePoses(run); }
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
      case 'altar': renderAltar(); break;
      case 'exit': renderExit(); break;
      case 'endless': renderEndless(); break;
      case 'ending': renderEnding(); break;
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
    const zn = run.zone || 1;
    const ziNow = E.zoneOf(run);
    $('#tbAct').textContent = '구역 ' + zn;
    $('#tbStage').textContent = ziNow.name;
    const plaque = $('.act-plaque');
    if (plaque) {
      plaque.dataset.zone = ziNow.theme;
      plaque.dataset.tip = '구역 ' + zn + ' · ' + ziNow.name + (ziNow.final ? ' (최종)' : '') + '\n「' + ziNow.env.name + '」 ' + ziNow.env.text;
    }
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
    badge.textContent = zn > 3 ? ('∞' + (zn - 3)) : String(zn);
    const blk = $('#blockBadge');
    if (run.block > 0) { blk.classList.remove('hidden'); blk.querySelector('b').textContent = run.block; }
    else blk.classList.add('hidden');
    const e = $('#tbEndless');
    if (e) e.classList.add('hidden');
    /* v5.0 위협도(횃불) 배지 */
    const th = $('#tbThreat');
    if (th) {
      if (run.dungeon) {
        const ti = E.threatInfo(run);
        th.classList.remove('hidden');
        th.classList.toggle('hot', ti.lv >= 4);
        const b = $('#tbThreatLv'); if (b) b.textContent = ti.lv;
        th.dataset.tip = '위협도 ' + ti.threat + ' (Lv ' + ti.lv + ')' +
          (ti.maxed ? '\n최대치 — 적 체력 +' + Math.round(ti.lv * DB.D5.threatHp * 100) + '% · 공격 +' + Math.round(ti.lv * DB.D5.threatDmg * 100) + '%' :
            '\n적 체력 +' + Math.round(ti.lv * DB.D5.threatHp * 100) + '% · 공격 +' + Math.round(ti.lv * DB.D5.threatDmg * 100) + '% · 다음 강화까지 ' + ti.nextIn + '칸') + '\n한 칸 이동할 때마다 +1';
      } else th.classList.add('hidden');
    }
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
    const wh = warehouse();
    const bits = [];
    bits.push('해금 구역 <b>' + wh.unlocked + '</b>');
    bits.push('창고 카드 <b>' + wh.cards.length + '</b> · 유물 <b>' + wh.relics.length + '</b>');
    bits.push('총 출격 <b>' + (meta.runs || 0) + '</b> · 귀환 <b>' + (meta.clears || 0) + '</b>회');
    if (meta.titles && meta.titles.length) bits.push('칭호 <b>' + esc(meta.titles.slice(-1)[0]) + '</b>');
    $('#recordLine').innerHTML = bits.join(' · ');
    const wk = DB.weeklySeed();
    const seedEl = $('#seedCode');
    if (seedEl) seedEl.textContent = wk.code;
    const seedLine = $('#seedLine');
    if (seedLine) seedLine.dataset.code = wk.code;
    const saved = loadRun();
    $('#btnContinue').classList.toggle('hidden', !saved);
    if (saved) $('#btnContinue').textContent = '이어하기 · 구역 ' + (saved.zone || 1) + ' 던전 (위협 ' + ((saved.dungeon && saved.dungeon.threat) || 0) + ')';
    /* v6.2 — 무료 공개 · 가벼운 후원/피드백 안내 (타이틀) */
    const note = $('#titleNote');
    if (note) {
      note.innerHTML = '<span class="tn-sig" aria-hidden="true">◈</span>' +
        '<span class="tn-txt"><b>' + esc(FREE_NOTE.title) + '</b><i>' + esc(FREE_NOTE.sub) + '</i></span>';
    }
  }

  /* ═══════════════ 태세 선택 → 출격 편성 ═══════════════ */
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
        '<button class="sc-pick">' + s.name + '로 출격</button>';
      el.querySelector('.sc-pick').addEventListener('click', (ev) => { ev.stopPropagation(); openLoadout(id); });
      el.addEventListener('click', () => openLoadout(id));
      row.appendChild(el);
    });
  }

  /* ═══════════════ v6.0 출격 편성 — 구역 테마 순서 · 환경 룰 · 대장간 ═══════════════ */
  function previewOrder() {
    if (ui.pendingSeed) return DB.themeOrder(ui.pendingSeed);
    if (!ui.pendingOrder || ui.pendingOrder.length < 8) {
      ui.pendingOrder = DB.themeOrder((Math.random() * 2 ** 31) | 0);
    }
    return ui.pendingOrder;
  }
  function forgeState() {
    if (!meta.forge) meta.forge = { gold: 0, cap: 0, hp: 0, orb: 0, qte: 0 };
    if (typeof meta.shards !== 'number') meta.shards = 0;
    ['gold', 'cap', 'hp', 'orb', 'qte'].forEach((k) => { if (typeof meta.forge[k] !== 'number') meta.forge[k] = 0; });
    return { shards: meta.shards, lv: meta.forge };
  }
  function forgeBonus() { const f = forgeState(); return { gold: f.lv.gold, cap: f.lv.cap, hp: f.lv.hp, orb: f.lv.orb, qte: f.lv.qte }; }

  /* v6.2 — 일괄 분해: 중복 정리 / 저등급 정리 */
  function bulkSalvagePlan(mode) {
    const wh = warehouse();
    const out = [];
    if (mode === 'dup') {
      const byId = {};
      wh.cards.forEach((c) => { (byId[c.id] = byId[c.id] || []).push(c); });
      Object.keys(byId).forEach((id) => {
        const arr = byId[id].slice().sort((a, b) => E.cardPower(b) - E.cardPower(a));
        arr.slice(1).forEach((c) => out.push(c));
      });
    } else {
      wh.cards.forEach((c) => {
        const d = DB.cards[c.id]; if (!d) return;
        if ((d.rarity === 'basic' || d.rarity === 'common') && !E.isModified(c)) out.push(c);
      });
    }
    return out;
  }
  function runBulkSalvage(mode, redraw) {
    const wh = warehouse();
    const list = bulkSalvagePlan(mode);
    if (!list.length) { toast(mode === 'dup' ? '중복 카드가 없다' : '정리할 기본·일반 카드가 없다', ''); return; }
    const tongs = wh.relics.indexOf('forgeTongs') >= 0;
    const total = list.reduce((s, c) => s + E.salvageValue(c, { tongs: tongs }), 0);
    const label = mode === 'dup' ? '중복 카드' : '기본·일반 카드';
    const extra = mode === 'dup' ? '\n(같은 카드는 전투력이 가장 높은 1장만 남긴다)' : '\n(개조되지 않은 기본·일반 등급만 — 개조·각성 카드는 건드리지 않는다)';
    if (!confirm(label + ' ' + list.length + '장을 한 번에 분해해 파편 ' + total + '개로? (퇴돌릴 수 없다)' + extra)) return;
    list.forEach((c) => { const i = wh.cards.indexOf(c); if (i >= 0) wh.cards.splice(i, 1); });
    meta.shards = (meta.shards || 0) + total;
    saveWarehouse(); AU.sfx('shatter');
    toast(label + ' ' + list.length + '장 정리 — 파편 +' + total, 'good');
    redraw();
  }
  function bindBulk(wrap, redraw) {
    $$('[data-bulk]', wrap).forEach((b) => b.addEventListener('click', () => runBulkSalvage(b.dataset.bulk, redraw)));
  }

  /* 타이틀·메뉴에서 바로 여는 대장간 */
  function openForge() {
    const wh = warehouse();
    const wrap = document.createElement('div');
    wrap.className = 'lo-panel';
    function draw() {
      const f = forgeState();
      const tongs = wh.relics.indexOf('forgeTongs') >= 0;
      let h = '<div class="fg-head"><div class="fg-shards"><span>파편</span><b>' + f.shards + '</b></div>' +
        '<p>안 쓰는 개조 카드·중복 유물을 <b>분해</b>해 파편으로 바꾸고, 파편으로 <b>영구 강화</b>를 산다. 강화는 모든 출격에 적용되고 사망해도 유지된다.</p></div>';
      h += '<div class="fg-ups">';
      Object.keys(DB.D6.forge).forEach((k) => {
        const d = DB.D6.forge[k];
        const lv = f.lv[k] || 0;
        const cost = E.forgeCost(k, lv);
        const maxed = lv >= d.max;
        h += '<div class="fg-up' + (maxed ? ' maxed' : '') + '"><div class="fu-h"><b>' + d.name + '</b><span>Lv ' + lv + ' / ' + d.max + '</span></div>' +
          '<div class="fu-d">' + d.desc + '</div><button type="button" class="fu-buy" data-up="' + k + '"' + (maxed || f.shards < cost ? ' disabled' : '') + '>' + (maxed ? '최대' : '◈ ' + cost) + '</button></div>';
      });
      h += '</div><div class="fg-bulk"><button type="button" class="bulk-btn" data-bulk="dup">중복 카드 일괄 분해 <b>' + bulkSalvagePlan('dup').length + '장</b></button>' +
        '<button type="button" class="bulk-btn" data-bulk="low">기본·일반 카드 일괄 분해 <b>' + bulkSalvagePlan('low').length + '장</b></button></div>';
      h += '<div class="lo-sec">분해 — 카드 <span>' + wh.cards.length + '장' + (tongs ? ' · 집게 +40%' : '') + '</span></div><div class="fg-salv">';
      if (!wh.cards.length) h += '<span class="loot-none">분해할 카드가 없다</span>';
      wh.cards.slice().sort((a, b) => E.cardPower(a) - E.cardPower(b)).slice(0, 40).forEach((c) => {
        h += '<button type="button" class="fg-item" data-sal-card="' + c.uid + '"><b>' + esc(DB.cards[c.id].name) + '</b><span>' + E.cardPower(c) + '</span><i>◈ ' + E.salvageValue(c, { tongs: tongs }) + '</i></button>';
      });
      h += '</div><div class="lo-sec">분해 — 유물 <span>' + wh.relics.length + '개</span></div><div class="fg-salv relics">';
      if (!wh.relics.length) h += '<span class="loot-none">분해할 유물이 없다</span>';
      wh.relics.forEach((id) => {
        const d = DB.relics[id]; if (!d) return;
        h += '<button type="button" class="fg-item relic" data-sal-relic="' + id + '" style="--rh:' + d.hue + '"><b>' + esc(d.name) + '</b><i>◈ ' + E.relicSalvageValue(id, { tongs: tongs }) + '</i></button>';
      });
      h += '</div>';
      wrap.innerHTML = h;
      bindBulk(wrap, draw);
      $$('.fu-buy', wrap).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.up, d = DB.D6.forge[k], lv = (meta.forge[k] || 0);
        if (lv >= d.max) return;
        const cost = E.forgeCost(k, lv);
        if (meta.shards < cost) return toast('파편이 부족하다', 'bad');
        meta.shards -= cost; meta.forge[k] = lv + 1; saveMeta(); AU.sfx('craftOk');
        toast(d.name + ' Lv ' + (lv + 1), 'good'); draw();
      }));
      $$('[data-sal-card]', wrap).forEach((b) => b.addEventListener('click', () => {
        const i = wh.cards.findIndex((c) => c.uid === b.dataset.salCard);
        if (i < 0) return;
        const c = wh.cards[i];
        const v = E.salvageValue(c, { tongs: wh.relics.indexOf('forgeTongs') >= 0 });
        if (!confirm(DB.cards[c.id].name + ' 을(를) 분해해 파편 ' + v + '개로? (되돌릴 수 없다)')) return;
        wh.cards.splice(i, 1); meta.shards += v; saveWarehouse(); AU.sfx('shatter');
        toast('파편 +' + v, 'good'); draw();
      }));
      $$('[data-sal-relic]', wrap).forEach((b) => b.addEventListener('click', () => {
        const rid = b.dataset.salRelic;
        const i = wh.relics.indexOf(rid);
        if (i < 0) return;
        const v = E.relicSalvageValue(rid, { tongs: wh.relics.indexOf('forgeTongs') >= 0 });
        if (!confirm(DB.relics[rid].name + ' 을(를) 분해해 파편 ' + v + '개로?')) return;
        wh.relics.splice(i, 1); meta.shards += v; saveWarehouse(); AU.sfx('shatter');
        toast('파편 +' + v, 'good'); draw();
      }));
    }
    draw();
    openModal('대장간 · 분해와 영구 강화', wrap, [{ label: '닫기', primary: true, onClick: closeModal }]);
  }

  function openLoadout(stanceId) {
    const wh = warehouse();
    const unlocked = Math.max(1, wh.unlocked || 1);
    const order = previewOrder();
    let zone = Math.min(unlocked, Math.max(1, ui.zone || 1));
    let tab = 'deck';
    const sel = { cards: [], relics: [] };
    const st = DB.stances[stanceId];
    const wrap = document.createElement('div');
    wrap.className = 'lo-panel';

    function selectedCards() { return sel.cards.map((uid) => wh.cards.find((c) => c.uid === uid)).filter(Boolean); }
    function cap() { return DB.loadoutCap(zone, forgeBonus().cap); }
    function used() { return E.loadoutCost({ cards: selectedCards(), relics: sel.relics }); }

    function zoneStrip() {
      return '<div class="lo-route">' + order.map((tid, i) => {
        const z = i + 1;
        const zi = DB.zoneInfo(z, order);
        const on = z === zone;
        const locked = z > unlocked;
        return '<button type="button" class="lo-zone' + (on ? ' on' : '') + (locked ? ' locked' : '') + '" data-z="' + z + '" data-zone="' + zi.theme + '"' + (locked ? ' disabled' : '') + '>' +
          '<span class="lz-n">' + (z === 8 ? 'FINAL' : z) + '</span>' +
          '<span class="lz-name">' + esc(zi.name) + '</span>' +
          '<span class="lz-cap">코스트 ' + DB.loadoutCap(z, forgeBonus().cap) + '</span>' +
          (locked ? '<span class="lz-lock">🔒</span>' : '') + '</button>';
      }).join('') + '</div>';
    }

    function envPanel() {
      const zi = DB.zoneInfo(zone, order);
      return '<div class="lo-env" data-zone="' + zi.theme + '">' +
        '<div class="le-head"><b>구역 ' + zone + ' · ' + esc(zi.name) + '</b><span>' + esc(zi.sub) + '</span></div>' +
        '<p class="le-lore">' + esc(zi.lore) + '</p>' +
        '<div class="le-rule"><i>◈</i><b>' + esc(zi.env.name) + '</b><span>' + esc(zi.env.text) + '</span></div>' +
        '<div class="le-meta">적 풀 ' + (zi.pool.length + '종') + ' · 정예 ' + esc((DB.enemies[zi.elite] || {}).name || '') + ' · 보스 ' + esc((DB.bosses[zi.boss] || {}).name || '') + '</div>' +
        '</div>';
    }

    function deckTab() {
      const capN = cap(), usedN = used();
      const cards = wh.cards.slice().sort((a, b) => E.cardPower(b) - E.cardPower(a));
      let h = '<div class="lo-cap' + (usedN > capN ? ' over' : '') + '">출격 코스트 <b>' + usedN + '</b> / ' + capN + '</div>' +
        '<div class="lo-capbar"><i style="width:' + Math.min(100, capN ? usedN / capN * 100 : 0) + '%"></i></div>' +
        '<p class="lo-note">창고의 개조 카드·유물을 골라 출격에 들고 간다. 사망하면 <b>들고 간 것과 이번 판 전리품을 모두 잃는다</b>. 귀환하면 창고로 돌아온다.</p>';
      if (!cards.length && !wh.relics.length) {
        h += '<div class="lo-empty">창고가 비어 있다.<br>기본 덱만으로 출격한다 — 살아서 귀환하면 개조한 카드와 유물이 창고에 쌓인다.<br><b>대장간</b> 탭에서 중복 유물을 분해해 영구 강화를 노릴 수도 있다.</div>';
      }
      if (cards.length) {
        h += '<div class="lo-sec">보관 카드 <span>' + cards.length + '장</span></div><div class="lo-cards">';
        cards.forEach((c) => {
          const on = sel.cards.indexOf(c.uid) >= 0;
          const d = DB.cards[c.id];
          const corrupt = !!((c.m.cor || []).length);
          const selSame = selectedCards().filter((x) => x.id === c.id);
          const idx = selSame.findIndex((x) => x.uid === c.uid);
          const costShown = on ? E.cardLoadoutCost(c, idx) : E.cardLoadoutCost(c, selSame.length);
          h += '<button type="button" class="lo-card' + (on ? ' on' : '') + (corrupt ? ' corrupt' : '') + (c.m && c.m.awake ? ' awake' : '') + '" data-uid="' + c.uid + '">' +
            '<span class="lo-ccost">' + costShown + '</span>' +
            '<span class="lo-cname">' + esc(d.name) + (corrupt ? ' ☠' : '') + (c.m && c.m.awake ? ' ⚡' : '') + '</span>' +
            '<span class="lo-cpow">전투력 ' + E.cardPower(c) + '</span>' +
            '<span class="lo-ctext">' + hl(E.cardSignature(c) || '') + '</span>' +
            '</button>';
        });
        h += '</div>';
      }
      if (wh.relics.length) {
        h += '<div class="lo-sec">보관 유물 <span>' + wh.relics.length + '개</span></div><div class="lo-relics">';
        wh.relics.forEach((id) => {
          const def = DB.relics[id]; if (!def) return;
          const on = sel.relics.indexOf(id) >= 0;
          h += '<button type="button" class="lo-relic' + (on ? ' on' : '') + '" data-rid="' + id + '" style="--rh:' + def.hue + '">' +
            '<span class="lo-rcoat">' + E.relicLoadoutCost(id) + '</span>' +
            '<span class="lo-ric">' + RSIG(id) + '</span>' +
            '<span class="lo-rname">' + esc(def.name) + '</span>' +
            '<span class="lo-rdesc">' + esc(def.desc) + '</span>' +
            '</button>';
        });
        h += '</div>';
      }
      return h;
    }

    function forgeTab() {
      const f = forgeState();
      const tongs = wh.relics.indexOf('forgeTongs') >= 0;
      let h = '<div class="fg-head"><div class="fg-shards"><span>파편</span><b>' + f.shards + '</b></div>' +
        '<p>안 쓰는 개조 카드·중복 유물을 <b>분해</b>해 파편으로 바꾸고, 파편으로 <b>영구 강화</b>를 산다. 강화는 모든 출격에 적용된다.</p></div>';
      h += '<div class="fg-ups">';
      Object.keys(DB.D6.forge).forEach((k) => {
        const d = DB.D6.forge[k];
        const lv = f.lv[k] || 0;
        const cost = E.forgeCost(k, lv);
        const maxed = lv >= d.max;
        h += '<div class="fg-up' + (maxed ? ' maxed' : '') + '"><div class="fu-h"><b>' + d.name + '</b><span>Lv ' + lv + ' / ' + d.max + '</span></div>' +
          '<div class="fu-d">' + d.desc + '</div>' +
          '<button type="button" class="fu-buy" data-up="' + k + '"' + (maxed || f.shards < cost ? ' disabled' : '') + '>' +
          (maxed ? '최대' : '◈ ' + cost) + '</button></div>';
      });
      h += '</div>';
      h += '<div class="fg-bulk"><button type="button" class="bulk-btn" data-bulk="dup">중복 카드 일괄 분해 <b>' + bulkSalvagePlan('dup').length + '장</b></button>' +
        '<button type="button" class="bulk-btn" data-bulk="low">기본·일반 카드 일괄 분해 <b>' + bulkSalvagePlan('low').length + '장</b></button></div>';
      h += '<div class="lo-sec">분해 — 보관 카드 <span>' + wh.cards.length + '장' + (tongs ? ' · 집게 +40%' : '') + '</span></div><div class="fg-salv">';
      if (!wh.cards.length) h += '<span class="loot-none">분해할 카드가 없다</span>';
      wh.cards.slice().sort((a, b) => E.cardPower(a) - E.cardPower(b)).slice(0, 40).forEach((c) => {
        const v = E.salvageValue(c, { tongs: tongs });
        h += '<button type="button" class="fg-item" data-sal-card="' + c.uid + '"><b>' + esc(DB.cards[c.id].name) + '</b><span>전투력 ' + E.cardPower(c) + '</span><i>◈ ' + v + '</i></button>';
      });
      h += '</div>';
      h += '<div class="lo-sec">분해 — 보관 유물 <span>' + wh.relics.length + '개</span></div><div class="fg-salv relics">';
      if (!wh.relics.length) h += '<span class="loot-none">분해할 유물이 없다</span>';
      wh.relics.forEach((id) => {
        const d = DB.relics[id]; if (!d) return;
        const v = E.relicSalvageValue(id, { tongs: tongs });
        h += '<button type="button" class="fg-item relic" data-sal-relic="' + id + '" style="--rh:' + d.hue + '"><b>' + esc(d.name) + '</b><i>◈ ' + v + '</i></button>';
      });
      h += '</div>';
      return h;
    }

    function draw() {
      let h = '<div class="lo-head" style="--sc:' + st.color + '">' +
        '<div class="lo-stance"><span class="lo-dot"></span>' + st.name + ' · ' + st.job + '</div>' +
        '<div class="lo-tabs"><button type="button" class="lo-tab' + (tab === 'deck' ? ' on' : '') + '" data-tab="deck">편성</button>' +
        '<button type="button" class="lo-tab' + (tab === 'forge' ? ' on' : '') + '" data-tab="forge">대장간 <b>' + forgeState().shards + '</b></button></div>' +
        zoneStrip() + '</div>';
      h += envPanel();
      h += '<div class="lo-body">' + (tab === 'deck' ? deckTab() : forgeTab()) + '</div>';
      wrap.innerHTML = h;
      bindBulk(wrap, draw);
      $$('.lo-zone', wrap).forEach((b) => b.addEventListener('click', () => {
        if (b.disabled) return;
        zone = parseInt(b.dataset.z, 10); ui.zone = zone; AU.sfx('click'); draw();
      }));
      $$('.lo-tab', wrap).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; AU.sfx('click'); draw(); }));
      $$('.lo-card', wrap).forEach((b) => b.addEventListener('click', () => {
        const uid = b.dataset.uid;
        const i = sel.cards.indexOf(uid);
        if (i >= 0) sel.cards.splice(i, 1);
        else {
          const c = wh.cards.find((x) => x.uid === uid);
          const add = E.cardLoadoutCost(c, selectedCards().filter((x) => x.id === c.id).length);
          if (used() + add > cap()) { AU.sfx('block'); toast('출격 코스트 상한 초과 — 다른 카드를 빼야 한다', 'bad'); return; }
          sel.cards.push(uid);
        }
        AU.sfx('click'); draw();
      }));
      $$('.lo-relic', wrap).forEach((b) => b.addEventListener('click', () => {
        const rid = b.dataset.rid;
        const i = sel.relics.indexOf(rid);
        if (i >= 0) sel.relics.splice(i, 1);
        else {
          const add = E.relicLoadoutCost(rid);
          if (used() + add > cap()) { AU.sfx('block'); toast('출격 코스트 상한 초과 — 다른 카드를 빼야 한다', 'bad'); return; }
          sel.relics.push(rid);
        }
        AU.sfx('click'); draw();
      }));
      $$('.fu-buy', wrap).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.up;
        const f = forgeState();
        const d = DB.D6.forge[k];
        const lv = f.lv[k] || 0;
        if (lv >= d.max) return;
        const cost = E.forgeCost(k, lv);
        if (f.shards < cost) { toast('파편이 부족하다', 'bad'); return; }
        meta.shards -= cost;
        meta.forge[k] = lv + 1;
        saveMeta(); AU.sfx('craftOk');
        toast(d.name + ' Lv ' + (lv + 1) + ' — 영구 강화', 'good');
        draw();
      }));
      $$('[data-sal-card]', wrap).forEach((b) => b.addEventListener('click', () => {
        const uid = b.dataset.salCard;
        const idx = wh.cards.findIndex((c) => c.uid === uid);
        if (idx < 0) return;
        const c = wh.cards[idx];
        const v = E.salvageValue(c, { tongs: wh.relics.indexOf('forgeTongs') >= 0 });
        if (!confirm(DB.cards[c.id].name + ' 을(를) 분해해 파편 ' + v + '개로 바꿀까? (되돌릴 수 없다)')) return;
        wh.cards.splice(idx, 1);
        const si = sel.cards.indexOf(uid); if (si >= 0) sel.cards.splice(si, 1);
        meta.shards += v;
        saveWarehouse(); AU.sfx('shatter');
        toast('분해 완료 — 파편 +' + v, 'good');
        draw();
      }));
      $$('[data-sal-relic]', wrap).forEach((b) => b.addEventListener('click', () => {
        const rid = b.dataset.salRelic;
        const idx = wh.relics.indexOf(rid);
        if (idx < 0) return;
        const v = E.relicSalvageValue(rid, { tongs: wh.relics.indexOf('forgeTongs') >= 0 });
        if (wh.relics.length <= 1 && sel.relics.indexOf(rid) >= 0) { toast('마지막 유물은 분해할 수 없다', 'bad'); return; }
        if (!confirm(DB.relics[rid].name + ' 을(를) 분해해 파편 ' + v + '개로 바꿀까?')) return;
        wh.relics.splice(idx, 1);
        const si = sel.relics.indexOf(rid); if (si >= 0) sel.relics.splice(si, 1);
        meta.shards += v;
        if (meta.shards >= 100) meta.ach = meta.ach || {}, meta.ach.smith = meta.ach.smith || Date.now();
        saveWarehouse(); AU.sfx('shatter');
        toast('분해 완료 — 파편 +' + v, 'good');
        draw();
      }));
    }
    draw();

    openModal('출격 편성 · ' + st.name, wrap, [
      { label: '취소', onClick: closeModal },
      { label: '출격 시작', primary: true, onClick: () => {
        if (used() > cap()) { toast('출격 코스트 초과', 'bad'); return; }
        const lo = {
          cards: selectedCards().slice(0, sel.cards.length).map((c) => ({ uid: c.uid, id: c.id, m: JSON.parse(JSON.stringify(c.m || {})) })),
          relics: sel.relics.slice()
        };
        const ord = order.slice();
        closeModal();
        startRun(stanceId, { zone: zone, loadout: lo, zoneOrder: ord, forge: forgeBonus() });
      } }
    ]);
  }

  function startRun(stanceId, opts) {
    opts = opts || {};
    const zone = Math.max(1, opts.zone || 1);
    const lo = opts.loadout || null;
    /* 창고에서 꺼낸 카드·유물은 출격 순간 창고에서 빠진다 (사망 시 소실·귀환 시 반환) */
    if (lo && ((lo.cards && lo.cards.length) || (lo.relics && lo.relics.length))) {
      const wh = warehouse();
      const cu = {}; (lo.cards || []).forEach((c) => { cu[c.uid] = 1; });
      wh.cards = wh.cards.filter((c) => !cu[c.uid]);
      const ru = {}; (lo.relics || []).forEach((r) => { ru[r] = 1; });
      wh.relics = wh.relics.filter((r) => !ru[r]);
      saveWarehouse();
    }
    const seed = ui.pendingSeed || null;
    const zoneOrder = (opts.zoneOrder && opts.zoneOrder.length >= 8) ? opts.zoneOrder : previewOrder();
    run = E.createRun(seed, stanceId, { zone: zone, loadout: lo, zoneOrder: zoneOrder, forge: opts.forge || forgeBonus() });
    ui.pendingOrder = null;
    ui.log = [];
    ui.hintDone = false;
    ui.hintOpen = false;
    if (ui.hintTimer) { clearTimeout(ui.hintTimer); ui.hintTimer = null; }
    AU.sfx('click');
    go('map');
    const zi0 = E.zoneOf(run);
    toast(DB.stances[stanceId].name + ' · 구역 ' + zone + ' 「' + zi0.name + '」' + (seed ? ' — 시드 ' + DB.seedCode(seed) : '') + ' — 출격', 'good');
    ui.pendingSeed = null;
  }

  /* ═══════════════ v5.0 5×5 던전 그리드 — 안개 · 위협도 · 탈출구 ═══════════════ */
  function renderMap() {
    if (!run) { go('title'); return; }
    if (run.phase !== 'map') { resumePhase(); return; }
    const d = run.dungeon;
    if (!d) { go('title'); return; }
    const zi = E.zoneOf(run);
    applyZoneVisuals();
    $('#mapActTitle').textContent = '구역 ' + (run.zone || 1) + ' · ' + zi.name;
    $('#mapActName').textContent = zi.lore || zi.sub;
    const ti = E.threatInfo(run);
    const body = $('#mapBody');
    body.innerHTML = '';

    /* 위협도(횃불) 게이지 */
    const th = document.createElement('div');
    th.className = 'd5-threat' + (ti.lv >= 5 ? ' hot' : '') + (ti.maxed ? ' max' : '');
    th.innerHTML =
      '<div class="d5t-top"><span class="d5t-label">♨ 위협도<small>한 칸마다 +1</small></span>' +
      '<span class="d5t-lv">Lv <b>' + ti.lv + '</b> / ' + DB.D5.threatMaxLv + '</span>' +
      '<span class="d5t-mul">적 체력 +' + Math.round(ti.lv * DB.D5.threatHp * 100) + '% · 공격 +' + Math.round(ti.lv * DB.D5.threatDmg * 100) + '%</span></div>' +
      '<div class="d5t-bar"><i style="width:' + Math.min(100, d.threat / DB.D5.threatStep / DB.D5.threatMaxLv * 100) + '%"></i></div>' +
      '<div class="d5t-next">' + (ti.maxed ? '최대 위협 — 더 이상 오르지 않는다' : '다음 강화까지 ' + ti.nextIn + '칸 · 지금까지 ' + d.threat + '칸 이동') + '</div>';
    body.appendChild(th);

    /* 구역 환경 룰 — 테마마다 전투 계산이 달라진다 */
    const envBox = document.createElement('div');
    envBox.className = 'zone-env';
    envBox.dataset.zone = zi.theme;
    envBox.innerHTML = '<span class="ze-ic">◈</span><span class="ze-name">' + esc(zi.env.name) + '</span><span class="ze-text">' + esc(zi.env.text) + '</span>';
    body.appendChild(envBox);

    /* 그리드 */
    const grid = document.createElement('div');
    grid.className = 'd5-grid';
    grid.id = 'd5Grid';
    const cur = d.pos.y * d.size + d.pos.x;
    d.tiles.forEach((t) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'd5-tile';
      el.dataset.i = t.i; el.dataset.x = t.x; el.dataset.y = t.y; el.dataset.t = t.t;
      if (t.t === 'wall') el.classList.add('t-wall');
      if (!t.seen) el.classList.add('fog');
      else {
        el.classList.add('seen', 't-' + t.t);
        if (t.visited) el.classList.add('visited');
        if (t.cleared) el.classList.add('cleared');
      }
      if (t.i === cur) el.classList.add('current');
      const adj = E.canMoveTile(run, t.x, t.y);
      if (adj) el.classList.add('adj');
      const meta = DB.TILE_META[t.t] || { name: '', sig: 'sparkle', desc: '' };
      if (!t.seen) {
        el.innerHTML = '<span class="d5-fogmark">?</span>';
        el.disabled = true;
        el.dataset.tip = '안개에 가려 보이지 않는다\n인접한 칸까지 가면 드러난다';
      } else if (t.t === 'wall') {
        el.innerHTML = '<span class="d5-rock"></span>';
        el.disabled = true;
        el.dataset.tip = '암벽\n이동할 수 없다';
      } else {
        const label = t.t === 'start' ? '출발' : (t.t === 'battle' && t.cleared ? '정리됨' : meta.name);
        el.innerHTML =
          '<span class="d5-ic">' + DB.sigSvg(meta.sig) + '</span>' +
          '<span class="d5-name">' + esc(label) + '</span>' +
          (t.cleared && t.t !== 'start' ? '<span class="d5-done">✓</span>' : '') +
          (adj ? '<span class="d5-adj"></span>' : '');
        el.dataset.tip = meta.name + '\n' + meta.desc + (t.cleared ? '\n— 정리된 방 (통과 가능)' : (adj ? '\n— 클릭해 이동' : '\n— 인접하지 않음'));
        if (adj) el.addEventListener('click', () => pickTile(t.x, t.y));
        else el.disabled = true;
      }
      grid.appendChild(el);
    });
    body.appendChild(grid);

    const legend = document.createElement('div');
    legend.className = 'd5-legend';
    legend.innerHTML = '<span><i class="lg cur"></i>현재</span><span><i class="lg adj"></i>이동 가능</span><span><i class="lg fog"></i>안개</span><span><i class="lg done"></i>정리됨</span>';
    body.appendChild(legend);

    /* v6.1 — 창이 낮아도 5×5 그리드·범례·상태바가 한 화면에 들어오게 그리드를 실제 남는 높이까지 줄인다 */
    requestAnimationFrame(() => {
      if (!grid.isConnected || ui.screen !== 'map') return;
      let w = Math.max(230, Math.min(470, Math.round(body.clientWidth - 26)));
      grid.style.width = w + 'px';
      for (let i = 0; i < 14 && w > 230 && body.scrollHeight > body.clientHeight + 1; i++) {
        w -= 16;
        grid.style.width = w + 'px';
      }
    });

    const banked = (run.deck || []).filter((c) => E.isModified(c)).length;
    $('#mapFoot').innerHTML = '<span>정리 <b>' + d.roomsCleared + '</b> / ' + d.roomsTotal + ' 방</span> · 체력 <b>' + run.hp + '</b>/' + run.maxHp + ' · 오브 <b>' + run.orbs.length + '</b> · 유물 <b>' + (run.relics || []).length + '</b> · 개조 카드 <b>' + banked + '</b>' +
      (run.blood ? ' · <span class="mf-blood">혈기 <b>' + run.blood + '</b></span>' : '') +
      (run.stance === 'iron' ? ' · <span class="mf-heat">과열 <b>' + Math.round(run.heat) + '</b></span>' : '');
  }

  function pickTile(x, y) {
    if (!run || run.phase !== 'map') return;
    const res = E.moveDungeon(run, x, y);
    if (!res.ok) { if (res.reason) toast(res.reason, 'bad'); return; }
    AU.sfx('click');
    saveRun();
    if (res.kind === 'battle' || res.kind === 'elite' || res.kind === 'boss') {
      ui.log = [];
      go('battle');
      if (run.combatTier === 'boss') {
        const boss = run.combat.enemies[0];
        banner(boss.name, 'BOSS', 'rgba(255,70,100,.3)', '20%');
        flash('rgba(255,60,90,.8)');
      } else if (run.combatTier === 'elite') {
        toast('정예 — 강적의 살기가 느껴진다', 'bad');
      }
    } else if (res.kind === 'altar') go('altar');
    else if (res.kind === 'event') go('event');
    else if (res.kind === 'shop') go('shop');
    else if (res.kind === 'exit') go('exit');
    else render();
  }

  /* 지도→구방 호환 (v4 봇·테스트용) */
  function pickNode(i) { pickTile(i % DB.D5.size, Math.floor(i / DB.D5.size)); }

  function resumePhase() {
    const map = { battle: 'battle', reward: 'reward', rest: 'rest', shop: 'shop', event: 'event', altar: 'altar', exit: 'exit', endless_choice: 'endless', victory: run.ending ? 'ending' : 'result', dead: 'result', extracted: 'result' };
    if (run.phase === 'map') { renderMap(); return; }
    go(map[run.phase] || 'map');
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
    const descHtml = opts.compact
      ? '<span class="cmp">' + esc(DB.describeCompact(card, typeof opts.compact === 'number' ? opts.compact : 26)) + '</span>'
      : lines.map(hl).join(' · ');
    const badges = (card.m.used || []).map((u) => DB.sigSvg(DB.orbs[u].sig, 'badge-ic')).join('');
    const typeLabel = (def.stance !== 'any' ? DB.stances[def.stance].job : (def.type === 'attack' ? '공격' : '기술')) + ' · ' + (corrupt ? '타락' : (RARITY[rarity] || ''));

    const inner = document.createElement('div');
    inner.className = 'card-in';
    inner.innerHTML =
      '<div class="cost' + (cost === 0 ? ' free' : '') + '">' + cost + '</div>' +
      '<div class="art">' + artImg(DB.cardArt(card.id), 'artimg') + '<span class="sigil">' + DB.sigSvg(def.sig || 'sparkle') + '</span><i class="rar-gem"></i></div>' +
      '<div class="nameplate"><div class="name">' + esc(def.name) + '</div><div class="type">' + typeLabel + '</div>' +
      (card.m && card.m.awake ? '<span class="awake-mark" title="QTE 각성 — 사용 시 QTE 미니게임 · 보너스 배율">⚡각성</span>' : (opts.qte ? '<span class="qte-mark">QTE</span>' : '')) +
      ((card.m && card.m.mods) ? '<span class="slot-mark">+' + card.m.mods + '</span>' : '') + '</div>' +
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

    // 아레나 배경 — 구역 테마 아트
    const tierKey = c.enemies.some((e) => e.isBoss && e.hp > 0) ? 'boss' : (c.enemies.some((e) => e.tier === 'elite' && e.hp > 0) ? 'elite' : 'normal');
    const ziB = E.zoneOf(run);
    const artSrc = DB.arenaArt(ziB.art);
    const bg = $('#arenaBg');
    const artKey = ziB.theme + ':' + tierKey;
    if (bg.dataset.tier !== artKey) {
      bg.style.backgroundImage = 'url("' + artSrc + '")';
      bg.dataset.tier = artKey;
      bg.dataset.zone = ziB.theme;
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
      field.style.setProperty('--arena', 'url("' + new URL(artSrc, location.href).href + '")');
    }
    if (window.Ambient) {
      window.Ambient.setMood({ tier: tierKey === 'boss' ? 'boss' : 'wall', accent: ziB.palette.glow, fog: ziB.palette.fog, zone: ziB.theme });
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
      if (e.shell > 0) chips.push('<span class="chip shell" data-kw="shell" data-tip="' + attrTip('껍질 ' + e.shell + '\n피해를 25%만 받는다. 맞을 때마다 1씩 벗겨진다 — 다단히트로 벗겨라.') + '">◈ 껍질 ' + e.shell + '</span>');
      if (e.gimmick && e.gimmick.counter) chips.push('<span class="chip counter" data-tip="' + attrTip('반격 — 내 공격 ' + e.gimmick.counter + '회마다 반격한다') + '">↺ 반격 ' + (e.counterMade || 0) + '/' + e.gimmick.counter + '</span>');
      const idleDur = (3.2 + (i * 0.7) % 1.6).toFixed(2);
      el.innerHTML = (it ? intentHtml(e, it) : '') +
        '<div class="unit-stack"><div class="unit-ground"></div><div class="unit-fog"></div><div class="sprite" data-key="' + (e.isBoss ? e.key : '') + '" style="--idle-delay:' + (i * .45) + 's;--idle-dur:' + idleDur + 's">' +
        (e.isBoss && DB.bossSprite(e) ? artImg(DB.bossSprite(e), '') : DB.enemySprite(e) ? artImg(DB.enemySprite(e), '') : '') + '<span class="sprite-fb">' + DB.sigSvg(e.sig) + '</span></div><div class="unit-shadow"></div></div>' +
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
    if (run.stance === 'blood' && run.blood > 0) hchips.push('<span class="chip bloodres" data-kw="blood" data-tip="' + attrTip('혈기 ' + run.blood + ' / 10\n피격·자해로 쌓인다. 혈기 비례 피해 카드가 증폭되고 6 이상이면 방어무시 혈맥 카드가 열린다.') + '">✚ 혈기 ' + run.blood + '</span>');
    if (run.stance === 'star') hchips.push('<span class="chip chain" data-kw="chain" data-tip="' + attrTip('공명 체인 ' + (run.chain || 0) + ' / 3\n공격↔기술을 번갈아 내 3에 닿으면 에너지 +1 · 드로우 1.') + '">✦ 체인 ' + (run.chain || 0) + '</span>');
    if (run.stance === 'iron') {
      hchips.push('<span class="chip ammo" data-kw="ammo" data-tip="' + attrTip('탄환 ' + run.ammo + '\n공격 카드가 1발 소모해 피해 +7.') + '">▮ 탄환 ' + run.ammo + '</span>');
      const heat = Math.round(run.heat || 0);
      hchips.push('<span class="chip heat' + (heat >= 80 ? ' hot' : '') + '" data-kw="heat" data-tip="' + attrTip('과열 ' + heat + ' / 100\n80 이상이면 피해 +30%. 100을 넘기면 다음 턴 과부하(에너지 -1).') + '">♨ ' + heat + '</span>');
    }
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
      const el = buildCard(card, { qte: settings().qte && E.isQteCard(run, card), compact: mobile ? 30 : false });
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
    if (it.healAll || it.healSelf) { html += '<span class="ian support">' + DB.sigSvg('plus', 'i-ic') + '<span class="n">' + (it.healAll || it.healSelf) + '</span></span>'; tip.push('치유 ' + (it.healAll || it.healSelf) + ' — 먼저 처치하지 않으면 계속 회복한다'); }
    if (it.blkAll) { html += '<span class="ian support">' + DB.sigSvg('shield', 'i-ic') + '<span class="n">' + it.blkAll + '</span></span>'; tip.push('아군 전체 방어 ' + it.blkAll); }
    if (it.shellAll || it.shellSelf) { html += '<span class="ian support">◈<span class="n">' + (it.shellAll || it.shellSelf) + '</span></span>'; tip.push('껍질 부여 ' + (it.shellAll || it.shellSelf)); }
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
    const act = (run.zone || 1) > 3 ? ('ABYSS ' + ((run.zone || 1) - 3) + ' BOSS') : ('구역 ' + (run.zone || 1) + ' BOSS');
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
    if (QTE.active || ui.qteBusy) return;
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
    if (QTE.active || ui.qteBusy) return;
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

  /* ═══════════════ v5.0 다중 포즈 — 대기 ↔ 공격/피희 ═══════════════ */
  const POSE_TIMERS = {};
  const POSE_CACHE = {};
  function preloadPose(src) { if (!src || POSE_CACHE[src]) return; POSE_CACHE[src] = 1; const i = new Image(); i.src = src; }
  function preloadBattlePoses(r) {
    if (!r) return;
    preloadPose(DB.heroPose(r.stance, 'attack')); preloadPose(DB.heroPose(r.stance, 'hit'));
    if (r.combat) r.combat.enemies.forEach((e) => { if (e.isBoss && DB.bossPose(e.key, 'attack')) { preloadPose(DB.bossPose(e.key, 'attack')); preloadPose(DB.bossPose(e.key, 'hit')); } });
  }
  function setHeroPose(pose, ms) {
    const sp = $('#hero .sprite'); if (!sp || !run) return;
    const img = sp.querySelector('img'); if (!img) return;
    const stance = run.stance;
    clearTimeout(POSE_TIMERS.hero);
    sp.classList.remove('pose-attack', 'pose-hit');
    if (pose === 'idle') { img.src = DB.heroPose(stance, 'idle'); return; }
    img.src = DB.heroPose(stance, pose);
    void sp.offsetWidth;
    sp.classList.add(pose === 'attack' ? 'pose-attack' : 'pose-hit');
    POSE_TIMERS.hero = setTimeout(() => {
      const sp2 = $('#hero .sprite'); if (!sp2 || !run || run.stance !== stance) return;
      const img2 = sp2.querySelector('img');
      if (img2) img2.src = DB.heroPose(stance, 'idle');
      sp2.classList.remove('pose-attack', 'pose-hit');
    }, ms || (pose === 'attack' ? 580 : 500));
  }
  function setEnemyPose(idx, pose, ms) {
    const el = enemyEl(idx); if (!el || !run || !run.combat) return;
    const e = run.combat.enemies[idx]; if (!e || !e.isBoss) return;
    const sp = el.querySelector('.sprite'); const img = sp && sp.querySelector('img');
    if (!img) return;
    const src = DB.bossPose(e.key, pose); if (!src) return;
    const key = 'e' + idx;
    clearTimeout(POSE_TIMERS[key]);
    sp.classList.remove('pose-attack', 'pose-hit');
    img.src = src;
    void sp.offsetWidth;
    sp.classList.add(pose === 'attack' ? 'pose-attack' : 'pose-hit');
    POSE_TIMERS[key] = setTimeout(() => {
      const el2 = enemyEl(idx); if (!el2 || !run || !run.combat) return;
      const e2 = run.combat.enemies[idx]; if (!e2 || e2.key !== e.key) return;
      const sp2 = el2.querySelector('.sprite'); const img2 = sp2 && sp2.querySelector('img');
      if (img2 && DB.bossPose(e.key, 'idle')) img2.src = DB.bossPose(e.key, 'idle');
      if (sp2) sp2.classList.remove('pose-attack', 'pose-hit');
    }, ms || (pose === 'attack' ? 640 : 480));
  }

  /* ═══════════════ v6.0 QTE — 진짜 손맛 액션 3종 ═══════════════
   * 혈검: 랜덤 각도 검격 궤적을 따라 긋기 (등급만큼 연격)
   * 성좌: 3~6점 별자리 룬을 순서대로 이어 긋기
   * 기갑: 줄어드는 조준 원에 맞춰 1~4연속 리듬 탭
   */
  const QTE = { active: false, done: false, kind: null, result: null, cb: null, cleanup: null, raf: 0, timeout: 0, tier: 1, step: 0, total: 1, gen: 0 };
  function qteKindFor(stance) { return stance === 'star' ? 'rune' : stance === 'iron' ? 'aim' : 'slash'; }
  function closeQte() {
    const el = $('#qte'); if (el) { el.classList.add('hidden'); el.classList.remove('swiping'); el.dataset.kind = ''; }
    if (QTE.raf) { try { cancelAnimationFrame(QTE.raf); } catch (e) {} QTE.raf = 0; }
    if (QTE.timeout) { clearTimeout(QTE.timeout); QTE.timeout = 0; }
    if (QTE.cleanup) { try { QTE.cleanup(); } catch (e) {} QTE.cleanup = null; }
    QTE.active = false;
    QTE.gen++;   /* 이전 판의 지연 콜백(qteFinish 타이머)이 새 QTE를 닫지 못하게 */
  }
  function qteFinish(res) {
    if (!QTE.active || QTE.done) return;
    QTE.done = true; QTE.result = res;
    const msg = $('#qteMsg');
    const bonus = Math.round(((res === 'perfect' ? (run ? E.qteBonusOf(run, QTE.card) : 1.35) : 0.85) - 1) * 100);
    if (msg) { msg.textContent = res === 'perfect' ? 'PERFECT  +' + bonus + '%' : 'MISS  ' + bonus + '%'; msg.className = 'qte-msg show ' + res; }
    AU.sfx(res === 'perfect' ? 'qtePerfect' : 'qteFail');
    if (res === 'perfect') {
      cameraPunch('soft');
      const p = centerOf($('#qteStage'));
      try {
        VFX.shockwave(p.x, p.y, { color: '#ffe9a8', r: 160, dur: 520 });
        VFX.burst(p.x, p.y, { kind: 'star', r: 130, n: 26, rays: 12, dur: 560 });
      } catch (e) {}
    }
    const cb = QTE.cb; QTE.cb = null;
    const gen = QTE.gen;
    QTE.timeout = setTimeout(() => { if (QTE.gen !== gen) return; closeQte(); if (cb) cb(res); }, 420);
  }

  function startQte(kind, card, cb) {
    const el = $('#qte'), stage = $('#qteStage');
    if (!el || !stage) { cb('fail'); return; }
    closeQte();
    const tier = Math.max(1, Math.min(4, E.qteTier(card)));
    QTE.active = true; QTE.done = false; QTE.kind = kind; QTE.result = null; QTE.cb = cb; QTE.cleanup = null;
    QTE.tier = tier; QTE.step = 0; QTE.card = card;
    QTE.total = kind === 'slash' ? tier : kind === 'aim' ? tier : 2 + tier;
    stage.innerHTML = '';
    stage.dataset.kind = kind;
    const def = DB.cards[card.id];
    const bonus = Math.round((run ? E.qteBonusOf(run, card) : 1.35) * 100) - 100;
    $('#qteKind').textContent = kind === 'slash' ? '혈검 · 연격' : kind === 'rune' ? '성좌 · 별자리' : '기갑 · 연속 조준';
    $('#qteCard').textContent = def.name + ' · 등급 ' + tier + (card.m && card.m.awake ? ' ⚡' : '');
    $('#qteHint').textContent = kind === 'slash'
      ? '시작 링에서 끝 링까지 궤적을 따라 베어라 — ' + tier + '연격 (PERFECT +' + bonus + '%)'
      : kind === 'rune'
        ? '1 → ' + QTE.total + ' 순서로 별을 이어 별자리를 완성하라 — ' + QTE.total + '점 (PERFECT +' + bonus + '%)'
        : '금빛 원이 목표 테두리에 닿을 때 탭 — ' + tier + '연속 (PERFECT +' + bonus + '%)';
    const msg = $('#qteMsg'); msg.textContent = ''; msg.className = 'qte-msg';
    el.dataset.kind = kind;
    el.classList.remove('hidden');
    el.classList.add('go');
    setTimeout(() => el.classList.remove('go'), 260);
    AU.sfx(kind === 'slash' ? 'qteStart' : kind === 'rune' ? 'runeStart' : 'aimStart');
    if (kind === 'slash') qteSlash(stage, tier);
    else if (kind === 'rune') qteRune(stage, QTE.total);
    else qteAim(stage, tier);
  }

  /* ── 혈검: 시작 링 → 목표 링을 따라 긋는 연격 ── */
  function qteSlash(stage, count) {
    stage.innerHTML = '<div class="q-sl2">' +
      '<div class="qs-stage" id="qsStage">' +
        '<div class="qs-clock" id="qsClock"><i></i></div>' +
        '<canvas class="qs-trail" id="qsTrail" aria-hidden="true"></canvas>' +
        '<div class="qs-marks" id="qsMarks"></div>' +
        '<div class="qs-flash" id="qsFlash" aria-hidden="true"></div>' +
        '<div class="qs-callout" id="qsCallout"></div>' +
      '</div>' +
      '<div class="qs-bot"><div class="qs-pips">' +
        Array.from({ length: count }, (_, i) => '<i data-p="' + i + '"></i>').join('') +
      '</div><div class="qs-step" id="qsStep">1 / ' + count + '</div></div>' +
      '<div class="qs-tip"><b>시작</b> 링에서 <b>끝</b> 링까지 궤적을 따라 긋는다 — 궤적을 벗어나면 <b>빗나감</b></div>' +
      '</div>';
    const box = $('#qsStage'), cv = $('#qsTrail'), marks = $('#qsMarks');
    const clockFill = $('#qsClock i'), flashEl = $('#qsFlash'), callout = $('#qsCallout');
    const pips = $$('.qs-pips i', stage), stepEl = $('#qsStep');
    const cctx = cv.getContext('2d');
    const DUR_BASE = 1800;
    let W = 0, H = 0, dpr = 1, len = 1, tol = 30;
    let A = { x: 0, y: 0 }, B = { x: 0, y: 0 }, dir = { x: 1, y: 0 }, ang = 0;
    let idx = 0, dur = DUR_BASE, t0 = 0, down = false, judged = false, gest = null, cool = 0, sayT = 0;
    const trail = [], sparks = [];
    const snd = (n) => { try { AU.sfx(n); } catch (e) {} };

    function say(text, kind) {
      if (!callout) return;
      callout.textContent = text;
      callout.className = 'qs-callout show ' + (kind || '');
      clearTimeout(sayT);
      sayT = setTimeout(() => { callout.className = 'qs-callout'; }, 560);
    }

    function fit() {
      W = Math.max(120, Math.round(box.offsetWidth || 360));
      H = Math.max(120, Math.round(box.offsetHeight || 360));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    /* 화면 좌표 → 스테이지 내부 좌표 (모달 등장 애니메이션의 scale 보정) */
    function local(e) {
      const r = box.getBoundingClientRect();
      const sx = r.width ? W / r.width : 1, sy = r.height ? H / r.height : 1;
      return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    }
    function proj(x, y) {
      const dx = x - A.x, dy = y - A.y;
      return { t: (dx * dir.x + dy * dir.y) / len, d: Math.abs(-dx * dir.y + dy * dir.x) };
    }

    function newStrike() {
      if (QTE.done) return;
      judged = false; gest = null; down = false; cool = 0;
      trail.length = 0; sparks.length = 0;
      fit();
      const cx = W / 2, cy = H / 2;
      len = Math.min(W, H) * 0.62;
      tol = Math.max(24, Math.min(W, H) * 0.095);
      const base = [-90, -56, -28, 0, 26, 54, 90, 126, 152, 206, 234];
      ang = base[Math.floor(Math.random() * base.length)] + (Math.random() - .5) * 0.2;
      const rad = ang * Math.PI / 180;
      dir = { x: Math.cos(rad), y: Math.sin(rad) };
      A = { x: cx - dir.x * len / 2, y: cy - dir.y * len / 2 };
      B = { x: cx + dir.x * len / 2, y: cy + dir.y * len / 2 };
      dur = DUR_BASE; t0 = performance.now();
      const half = (len / 2).toFixed(1);
      marks.innerHTML =
        '<div class="qs-line" style="left:' + A.x.toFixed(1) + 'px;top:' + A.y.toFixed(1) + 'px;width:' + len.toFixed(1) + 'px;height:7px;transform:rotate(' + ang.toFixed(1) + 'deg);--len:' + len.toFixed(0) + 'px">' +
          '<i class="qs-h a" style="width:' + half + 'px"></i>' +
          '<i class="qs-h b" style="left:' + half + 'px;width:' + half + 'px"></i>' +
          '<i class="qs-blade"></i>' +
          '<i class="qs-seam"></i>' +
          '<i class="qs-flow" style="animation-duration:' + (DUR_BASE / 1000) + 's"></i>' +
        '</div>' +
        '<div class="qs-start" style="left:' + A.x.toFixed(1) + 'px;top:' + A.y.toFixed(1) + 'px">' +
          '<i class="qs-ring"></i><i class="qs-arrow" style="transform:rotate(' + ang.toFixed(1) + 'deg)"></i><b>시작</b>' +
        '</div>' +
        '<div class="qs-goal" style="left:' + B.x.toFixed(1) + 'px;top:' + B.y.toFixed(1) + 'px">' +
          '<i class="qs-ring"></i><i class="qs-ping"></i><b>끝</b>' +
        '</div>';
      if (clockFill) clockFill.style.width = '100%';
      if (stepEl) stepEl.textContent = (idx + 1) + ' / ' + count;
      if (pips[idx]) { pips[idx].classList.remove('whiff'); pips[idx].classList.add('now'); }
      snd('qteSlash');
    }

    function spark(x, y, n, colors) {
      const now = performance.now();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 260;
        sparks.push({
          x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          t: now, life: 260 + Math.random() * 300, size: 1.2 + Math.random() * 2.6,
          c: colors[Math.floor(Math.random() * colors.length)]
        });
      }
    }

    function draw(now) {
      cctx.clearRect(0, 0, W, H);
      /* 검기 잔상 — 손가락/마우스를 따라오는 붉은 궤적 */
      const LIFE = 300;
      cctx.globalCompositeOperation = 'lighter';
      cctx.lineCap = 'round';
      const pass = [
        { w: 26, col: '255,30,70', a: 0.5 },
        { w: 12, col: '255,105,130', a: 0.82 },
        { w: 4, col: '255,250,246', a: 1 }
      ];
      for (let k = 0; k < pass.length; k++) {
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1], b = trail[i];
          const age = (now - b.t) / LIFE;
          if (age >= 1) continue;
          const al = (1 - age) * pass[k].a;
          if (al <= 0.01) continue;
          cctx.strokeStyle = 'rgba(' + pass[k].col + ',' + al.toFixed(3) + ')';
          cctx.lineWidth = (pass[k].w * (1 - age)) + 1;
          cctx.beginPath(); cctx.moveTo(a.x, a.y); cctx.lineTo(b.x, b.y); cctx.stroke();
        }
      }
      /* 파편 */
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        const p = (now - s.t) / s.life;
        if (p >= 1) { sparks.splice(i, 1); continue; }
        s.x += s.vx * 0.016; s.y += s.vy * 0.016;
        s.vx *= 0.93; s.vy = s.vy * 0.93 + 26;
        cctx.globalAlpha = 1 - p;
        cctx.fillStyle = s.c;
        cctx.beginPath(); cctx.arc(s.x, s.y, s.size * (1 - p * 0.6), 0, Math.PI * 2); cctx.fill();
      }
      cctx.globalAlpha = 1;
      cctx.globalCompositeOperation = 'source-over';
    }

    function tick() {
      if (QTE.done) return;
      const now = performance.now();
      const p = (now - t0) / dur;
      if (clockFill) clockFill.style.width = Math.max(0, (1 - p) * 100).toFixed(1) + '%';
      draw(now);
      if (p >= 1) { QTE.raf = 0; qteFinish('fail'); return; }
      QTE.raf = requestAnimationFrame(tick);
    }

    function doCut(pt) {
      if (QTE.done || judged) return;
      judged = true; down = false;
      if (pips[idx]) { pips[idx].classList.remove('now'); pips[idx].classList.add('ok'); }
      if (marks.firstChild) marks.firstChild.classList.add('cut');
      if (flashEl) { flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go'); }
      spark(pt.x, pt.y, 26, ['#fff6e8', '#ffd0d8', '#ff3b5c', '#ffe9a8']);
      say('베었다', 'cut');
      snd('qteCut');
      const qin = $('.qte-inner');
      if (qin) { qin.classList.remove('punch'); void qin.offsetWidth; qin.classList.add('punch'); }
      idx++;
      if (idx >= count) { QTE.timeout = setTimeout(() => qteFinish('perfect'), 220); return; }
      QTE.timeout = setTimeout(newStrike, 240);
    }

    function whiff(x, y) {
      const now = performance.now();
      if (now < cool) return;
      cool = now + 480;
      gest = null; down = false;
      trail.length = 0;
      dur = Math.max(620, dur - 240);
      say('빗나감 · 시간 −0.24s', 'whiff');
      snd('qteWhiff');
      spark(x, y, 8, ['#ff6b81', '#8a1030', '#ffb0b8']);
      const qin = $('.qte-inner');
      if (qin) { qin.classList.remove('bad'); void qin.offsetWidth; qin.classList.add('bad'); }
    }

    function begin(e) {
      if (QTE.done || judged) return;
      const p = local(e);
      down = true;
      gest = { minT: 1, maxT: 0, maxD: 0, n: 0, dist: 0, last: null };
      trail.length = 0;
      trail.push({ x: p.x, y: p.y, t: performance.now() });
      e.preventDefault();
    }
    function move(e) {
      if (QTE.done || judged) return;
      const p = local(e);
      const now = performance.now();
      if (down) { trail.push({ x: p.x, y: p.y, t: now }); if (trail.length > 90) trail.shift(); }
      if (!down || !gest) return;
      const q = proj(p.x, p.y);
      gest.minT = Math.min(gest.minT, q.t);
      gest.maxT = Math.max(gest.maxT, q.t);
      if (q.t >= 0.02 && q.t <= 1.04) gest.maxD = Math.max(gest.maxD, q.d);
      if (gest.last) gest.dist += Math.hypot(p.x - gest.last.x, p.y - gest.last.y);
      gest.last = { x: p.x, y: p.y };
      gest.n++;
      if (gest.n < 2) return;
      const span = gest.maxT - gest.minT;
      if (now < cool) return;
      /* 명백한 헛스와이프 — 궤적에서 크게 벗어난 채로 이동 */
      if (gest.dist > 70 && q.t < 1.02 && q.d > tol * 1.85) { whiff(p.x, p.y); return; }
      if (gest.maxT >= 0.94) {
        if (gest.maxD <= tol && span >= 0.5) doCut(p);
        else if (gest.maxD > tol * 1.2) whiff(p.x, p.y);
      }
    }
    function end(e) {
      if (!down) return;
      down = false;
      if (QTE.done || judged || !gest) { gest = null; return; }
      const span = gest.maxT - gest.minT;
      const last = gest.last || { x: B.x, y: B.y };
      if (gest.maxT >= 0.9 && gest.maxD <= tol && span >= 0.45) { doCut({ x: B.x, y: B.y }); return; }
      if (gest.maxD > tol * 1.6 && gest.dist > 60) { whiff(last.x, last.y); return; }
      if (gest.maxD <= tol) {
        if (gest.maxT >= 0.55) say('끝 링까지!', 'hint');
        else if (span > 0.18) say('시작 링에서 끝 링까지', 'hint');
      }
      gest = null;
    }

    box.addEventListener('pointerdown', begin);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    QTE.cleanup = () => {
      box.removeEventListener('pointerdown', begin);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      clearTimeout(sayT);
    };
    newStrike();
    QTE.raf = requestAnimationFrame(tick);
  }

  /* ── 성좌: 진짜 별자리 패턴을 순서대로 잇기 ── */
  const RUNE_SETS = {
    3: [{ name: '삼각좌', pts: [[18, 82], [50, 14], [84, 78]] }],
    4: [
      { name: '페가수스의 사각형', pts: [[16, 26], [82, 20], [74, 78], [20, 84]] },
      { name: '거문고자리', pts: [[50, 8], [32, 34], [62, 40], [40, 68]] }
    ],
    5: [
      { name: '카시오페이아', pts: [[10, 32], [30, 62], [50, 30], [70, 62], [90, 32]] },
      { name: '백조자리', pts: [[50, 6], [45, 34], [10, 46], [52, 40], [88, 50]] },
      { name: '오리온', pts: [[22, 16], [76, 14], [58, 38], [48, 40], [38, 42]] }
    ],
    6: [
      { name: '북두칠성', pts: [[20, 26], [26, 50], [46, 54], [54, 30], [68, 22], [86, 18]] },
      { name: '오리온', pts: [[22, 14], [78, 12], [62, 40], [50, 42], [38, 44], [72, 80]] }
    ]
  };
  function qteRune(stage, n) {
    const set = RUNE_SETS[n] || RUNE_SETS[5];
    const pick = set[Math.floor(Math.random() * set.length)];
    stage.innerHTML = '<div class="q-rune2" id="qrWrap">' +
      '<div class="qr-clock" id="qrClock"><i></i></div>' +
      '<svg class="qr-svg" id="qrSvg">' +
        '<defs>' +
          '<linearGradient id="qrGrad" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#fffbe8"/><stop offset=".5" stop-color="#ffe9a8"/><stop offset="1" stop-color="#cfc4ff"/>' +
          '</linearGradient>' +
          '<linearGradient id="qrBeamGrad" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="#cfc4ff"/><stop offset="1" stop-color="#ffffff"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<g id="qrLines"></g>' +
        '<line class="qr-beam" id="qrBeam" pathLength="1"></line>' +
        '<circle class="qr-beam-head" id="qrBeamHead" r="4"></circle>' +
        '<g id="qrFx"></g>' +
      '</svg>' +
      '<div class="qr-dots" id="qrDots"></div>' +
      '<div class="qr-fx" id="qrDomFx"></div>' +
      '<div class="qr-name" id="qrName">' + esc(pick.name) + '</div>' +
      '<div class="qr-step" id="qrStepTxt">연결 0 / ' + n + '</div>' +
      '<div class="qr-tip"><b>1</b>번 별부터 순서대로 — 별을 눌러도, 끌어도 된다</div>' +
      '<div class="qr-callout" id="qrCallout"></div>' +
      '</div>';
    const wrap = $('#qrWrap'), svg = $('#qrSvg'), dotsBox = $('#qrDots'), beam = $('#qrBeam'), beamHead = $('#qrBeamHead');
    const linesG = $('#qrLines'), fxG = $('#qrFx'), domFx = $('#qrDomFx'), clockFill = $('#qrClock i');
    const nameEl = $('#qrName'), stepTxt = $('#qrStepTxt'), callout = $('#qrCallout');
    const NS = 'http://www.w3.org/2000/svg';
    const root = $('#qte');
    let W = 420, H = 380, pts = [], step = 0, down = false, done = false, fin = 0;
    let total = 2400 + n * 900, t0 = performance.now(), cursor = null;
    const snd = (s) => { try { AU.sfx(s); } catch (e) {} };

    /* 별자리 좌표: 회전 + 좌우 반전 + 정규화 */
    function place() {
      const raw = pick.pts.map((p) => p.slice());
      const rot = (Math.floor(Math.random() * 4) * 90 + (Math.random() - .5) * 24) * Math.PI / 180;
      const mir = Math.random() < .5 ? -1 : 1;
      const c = Math.cos(rot), s = Math.sin(rot);
      const out = raw.map((p) => {
        const dx = (p[0] - 50) * mir, dy = (p[1] - 50);
        return [dx * c - dy * s, dx * s + dy * c];
      });
      const xs = out.map((p) => p[0]), ys = out.map((p) => p[1]);
      const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
      const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      const sc = Math.min(74 / Math.max(1, maxX - minX), 74 / Math.max(1, maxY - minY));
      const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
      W = Math.max(160, wrap.offsetWidth || 360);
      H = Math.max(160, wrap.offsetHeight || 360);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      const pad = 34;
      const side = Math.max(80, Math.min(W, H) - pad * 2);
      const ox = (W - side) / 2, oy = (H - side) / 2;
      pts = out.map((p) => ({
        x: +(ox + (50 + (p[0] - mx) * sc) / 100 * side).toFixed(1),
        y: +(oy + (50 + (p[1] - my) * sc) / 100 * side).toFixed(1)
      }));
    }
    function center(i) { return pts[i]; }
    function hitR() { return Math.max(32, Math.min(W, H) * 0.075); }
    function hitIdx(x, y) {
      for (let i = 0; i < pts.length; i++) {
        if (Math.hypot(x - pts[i].x, y - pts[i].y) <= hitR() + 18) return i;
      }
      return -1;
    }
    function local(e) {
      const r = wrap.getBoundingClientRect();
      const sx = r.width ? W / r.width : 1, sy = r.height ? H / r.height : 1;
      return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    }

    /* 연결선 (빛줄기 + 유리 같은 안쪽 선) */
    function drawLink(i, j) {
      const a = center(i), b = center(j);
      const g = document.createElementNS(NS, 'line');
      g.setAttribute('x1', a.x); g.setAttribute('y1', a.y);
      g.setAttribute('x2', b.x); g.setAttribute('y2', b.y);
      g.setAttribute('class', 'qr-glow');
      linesG.appendChild(g);
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', a.x); l.setAttribute('y1', a.y);
      l.setAttribute('x2', b.x); l.setAttribute('y2', b.y);
      l.setAttribute('pathLength', '1');
      l.setAttribute('class', 'qr-line');
      l.style.animationDelay = '0ms';
      linesG.appendChild(l);
    }
    function burstAt(i) {
      const p = center(i);
      const ring = document.createElement('i');
      ring.className = 'qr-burst';
      ring.style.left = p.x + 'px'; ring.style.top = p.y + 'px';
      domFx.appendChild(ring);
      setTimeout(() => ring.remove(), 620);
      for (let k = 0; k < 9; k++) {
        const sp = document.createElement('i');
        const a = (k / 9) * Math.PI * 2 + Math.random() * .5;
        const d = 22 + Math.random() * 26;
        sp.className = 'qr-spark';
        sp.style.left = p.x + 'px'; sp.style.top = p.y + 'px';
        sp.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px');
        sp.style.setProperty('--dy', (Math.sin(a) * d).toFixed(0) + 'px');
        domFx.appendChild(sp);
        setTimeout(() => sp.remove(), 700);
      }
      /* 잔광 파동 */
      const wave = document.createElement('i');
      wave.className = 'qr-wave';
      wave.style.left = p.x + 'px'; wave.style.top = p.y + 'px';
      domFx.appendChild(wave);
      setTimeout(() => wave.remove(), 720);
    }
    function say(text, kind) {
      if (!callout) return;
      callout.textContent = text;
      callout.className = 'qr-callout show ' + (kind || '');
      clearTimeout(say._t);
      say._t = setTimeout(() => { callout.className = 'qr-callout'; }, 700);
    }

    function advance() {
      if (QTE.done || done) return;
      const dot = dots[step];
      if (dot) { dot.classList.remove('next'); dot.classList.add('lit'); }
      burstAt(step);
      snd('runeNote' + Math.min(6, step + 1));
      if (step > 0) drawLink(step - 1, step);
      step++;
      if (stepTxt) stepTxt.textContent = '연결 ' + step + ' / ' + n;
      if (step >= n) { finale(); return; }
      dots[step].classList.add('next');
    }
    function finale() {
      done = true; down = false;
      wrap.classList.add('finale');
      if (beam) beam.style.opacity = '0';
      if (beamHead) beamHead.style.opacity = '0';
      say('별자리 완성 — ' + pick.name, 'final');
      snd('runeComplete');
      const all = document.createElement('div');
      all.className = 'qr-complete';
      all.innerHTML = '<b>' + esc(pick.name) + '</b><span>성좌가 빛난다</span>';
      wrap.appendChild(all);
      fin = 1;
      QTE.timeout = setTimeout(() => { qteFinish('perfect'); }, 400);
    }

    function tick() {
      if (QTE.done) return;
      const p = (performance.now() - t0) / total;
      if (clockFill) clockFill.style.width = Math.max(0, (1 - Math.min(1, p)) * 100).toFixed(1) + '%';
      if (p >= 1 && !done) { qteFinish('fail'); return; }
      QTE.raf = requestAnimationFrame(tick);
    }

    function beamTo(p) {
      if (!beam) return;
      const last = step > 0 ? center(step - 1) : center(0);
      if (!p) { beam.style.opacity = '0'; if (beamHead) beamHead.style.opacity = '0'; return; }
      beam.setAttribute('x1', last.x); beam.setAttribute('y1', last.y);
      beam.setAttribute('x2', p.x); beam.setAttribute('y2', p.y);
      beam.style.opacity = '1';
      if (beamHead) { beamHead.setAttribute('cx', p.x); beamHead.setAttribute('cy', p.y); beamHead.style.opacity = '1'; }
    }

    const onDown = (e) => {
      if (QTE.done || done) return;
      const p = local(e);
      if (Math.hypot(p.x - pts[step].x, p.y - pts[step].y) <= hitR()) {
        down = true; advance(); e.preventDefault(); return;
      }
      const i = hitIdx(p.x, p.y);
      if (i >= 0 && i !== step) {
        const d = dots[i];
        d.classList.remove('bad'); void d.offsetWidth; d.classList.add('bad');
        say((i + 1) + '번이 아니라 ' + (step + 1) + '번 별', 'bad');
        snd('qteWhiff');
      }
    };
    const onMove = (e) => {
      if (QTE.done || done) return;
      const p = local(e);
      cursor = p;
      beamTo(p);
      if (!down) return;
      if (Math.hypot(p.x - pts[step].x, p.y - pts[step].y) <= hitR()) advance();
    };
    const onUp = () => { down = false; };
    const onLeave = () => { if (!down) beamTo(null); };
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    wrap.addEventListener('pointerleave', onLeave);
    QTE.cleanup = () => {
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      wrap.removeEventListener('pointerleave', onLeave);
    };

    place();
    dotsBox.innerHTML = pts.map((p, i) => '<button type="button" class="qr-dot" data-n="' + (i + 1) + '" style="left:' + p.x + 'px;top:' + p.y + 'px">' +
      '<i class="qr-halo"></i><i class="qr-ping"></i><span>' + (i + 1) + '</span></button>').join('');
    const dots = $$('.qr-dot', stage);
    dots[0].classList.add('next');
    beamTo(null);
    t0 = performance.now();
    QTE.raf = requestAnimationFrame(tick);
  }

  /* ── 기갑: 연속 조준 원 — PERFECT 밴드가 보이는 조준 ── */
  function qteAim(stage, count) {
    const R0 = 96, Rt = 30, TOL = 18, DUR = 980;
    /* v6.2 — 모달 등장 스케일(약 0.26초) 동안 타이머가 흐르지 않도록 시작을 늦춘다 */
    const START_DELAY = 300;
    /* v6.2 — 밴드 밖 탭은 즉시 FAIL이 아니라 시간 패널티(혈검 빗나감과 통일) */
    const PENALTY = 0.22;
    stage.innerHTML = '<div class="q-aim2"><div class="qa-clock" id="qaClock"><i></i></div>' +
      '<div class="qa-band" id="qaBand" style="width:' + ((Rt + TOL) * 2) + 'px;height:' + ((Rt + TOL) * 2) + 'px"></div>' +
      '<div class="qa-ticks"></div>' +
      '<div class="qa-ring-target"></div><div class="qa-ring" id="qaRing"></div><div class="qa-core"></div>' +
      '<div class="qa-pips">' + Array.from({ length: count }, (_, i) => '<i data-p="' + i + '"></i>').join('') + '</div>' +
      '<div class="qa-num" id="qaNum">1 / ' + count + '</div>' +
      '<div class="qa-mark" id="qaMark">PERFECT</div>' +
      '<div class="qa-tip">금빛 원이 목표 테두리에 닿을 때 탭 — 밴드 밖을 탭하면 시간 −0.22초</div></div>';
    const root = $('#qte'), ring = $('#qaRing'), num = $('#qaNum'), band = $('#qaBand');
    const mark = $('#qaMark'), clockFill = $('#qaClock i'), pips = $$('.qa-pips i', stage);
    let hitN = 0, t0 = performance.now() + START_DELAY, rNow = R0, cool = false, missN = 0;
    function tick() {
      if (QTE.done) return;
      const p = (performance.now() - t0) / DUR;
      rNow = R0 - (R0 + 6) * p;
      if (ring) {
        ring.style.width = Math.max(0, rNow) * 2 + 'px';
        ring.style.height = Math.max(0, rNow) * 2 + 'px';
        const near = Math.abs(rNow - Rt) <= TOL;
        ring.classList.toggle('hot', near);
        if (band) band.classList.toggle('near', Math.abs(rNow - Rt) <= TOL * 1.6);
      }
      if (clockFill) clockFill.style.width = Math.max(0, Math.min(100, (1 - p) * 100)).toFixed(1) + '%';
      if (p > 1.08) { qteFinish('fail'); return; }
      QTE.raf = requestAnimationFrame(tick);
    }
    QTE.raf = requestAnimationFrame(tick);
    function flashMark(text, cls) {
      if (!mark) return;
      mark.textContent = text;
      mark.className = 'qa-mark show ' + (cls || '');
      clearTimeout(flashMark._t);
      flashMark._t = setTimeout(() => { mark.className = 'qa-mark'; }, 620);
    }
    const onTap = () => {
      if (QTE.done || cool) return;
      /* 등장 애니메이션 구간(타이머 시작 전)의 탭은 벌하지 않고 무시한다 */
      if (performance.now() < t0) return;
      const qin = $('.qte-inner');
      if (Math.abs(rNow - Rt) <= TOL) {
        hitN++;
        if (pips[hitN - 1]) pips[hitN - 1].classList.add('ok');
        if (band) { band.classList.remove('hit'); void band.offsetWidth; band.classList.add('hit'); }
        AU.sfx('qteAim' + Math.min(4, hitN));
        flashMark(hitN >= count ? 'PERFECT' : 'HIT', hitN >= count ? 'perfect' : '');
        if (qin) { qin.classList.remove('punch'); void qin.offsetWidth; qin.classList.add('punch'); }
        if (hitN >= count) { qteFinish('perfect'); return; }
        if (num) num.textContent = (hitN + 1) + ' / ' + count;
        cool = true;
        setTimeout(() => { cool = false; t0 = performance.now(); rNow = R0; }, 90);
      } else {
        /* 밴드 밖 — 기회는 유지되고 남은 시간만 −0.22초 (시간이 다하면 tick 이 FAIL) */
        missN++;
        t0 -= PENALTY * 1000;
        AU.sfx('block');
        flashMark('빗나감 · 시간 −0.22초', 'miss');
        if (qin) { qin.classList.remove('bad'); void qin.offsetWidth; qin.classList.add('bad'); }
        cool = true;
        setTimeout(() => { cool = false; }, 110);
      }
    };
    root.addEventListener('pointerdown', onTap);
    QTE.cleanup = () => root.removeEventListener('pointerdown', onTap);
  }

  function doPlay(i, card, tgt, qteRes) {
    if (!run || !run.combat || ui.busy) return;
    if (qteRes === undefined && settings().qte && E.isQteCard(run, card)) {
      if (ui.qteBusy) return;
      ui.qteBusy = true;
      startQte(qteKindFor(run.stance), card, (res) => { ui.qteBusy = false; doPlay(i, card, tgt, res); });
      return;
    }
    const el = $('.card[data-uid="' + card.uid + '"]');
    const def = DB.cards[card.id];
    const from = el ? centerOf(el) : { x: window.innerWidth / 2, y: window.innerHeight - 120 };
    const r = E.playCard(run, i, tgt, qteRes ? { qte: qteRes } : undefined);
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
    AU.sfx('whoosh'); AU.sfx(isAtk ? (run.stance === 'iron' ? 'gunshot' : run.stance === 'star' ? 'play' : 'metalSlash') : 'play');
    renderBattle();
    setHeroPose('attack', 600);
    lungeHero(isAtk, tgt !== undefined && tgt !== null);
    playEvents(r.ev, null, 130);
  }

  /* 공격 모션 — 전진 돌진 + 무기 궤적 잔상 */
  function lungeHero(isAtk, towardEnemy) {
    const hero = $('#hero');
    if (!hero || settings().perf === 'low') return;
    const dir = towardEnemy ? 1 : 1;
    hero.style.setProperty('--lunge-x', (28 * dir) + 'px');
    hero.classList.remove('lunge'); void hero.offsetWidth; hero.classList.add('lunge');
    setTimeout(() => hero.classList.remove('lunge'), 380);
    if (isAtk) {
      const sp = $('#hero .sprite');
      if (sp) { sp.classList.remove('weapon-trail'); void sp.offsetWidth; sp.classList.add('weapon-trail'); setTimeout(() => sp.classList.remove('weapon-trail'), 520); }
    }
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
          if (run.combat.enemies[ev.idx] && run.combat.enemies[ev.idx].isBoss) setEnemyPose(ev.idx, 'attack', 660);
        }
        break;
      }
      case 'qte': {
        if (ev.res === 'perfect') {
          const pc = Math.round(((ev.mul || 1.35) - 1) * 100);
          ui.log.push('★ PERFECT — QTE 보너스 +' + pc + '%');
          flash('rgba(255,220,140,.32)');
          cameraPunch('soft');
          const p = centerOf($('#hero .sprite'));
          popup('PERFECT +' + pc + '%', p.x, p.y - 74, 'qte-pop perfect', 1100);
        } else {
          ui.log.push('MISS — QTE 패널티 -15%');
          const p = centerOf($('#hero .sprite'));
          popup('MISS -15%', p.x, p.y - 74, 'qte-pop miss', 950);
        }
        renderBattleLog();
        break;
      }
      case 'counter': {
        AU.sfx('counter');
        const p = centerOf($('#hero .sprite'));
        popup('반격!', p.x + 40, p.y - 60, 'counter-pop', 1000);
        ui.log.push(ev.name + ' 반격 — ' + ev.real + ' 피해');
        renderBattleLog();
        break;
      }
      case 'heat': {
        AU.sfx(ev.v > 0 ? 'heatUp' : 'coolDown');
        const p = centerOf($('#hero .sprite'));
        popup((ev.v > 0 ? '♨ +' : '♨ ') + ev.v, p.x - 48, p.y - 50, 'heat-pop' + (ev.value >= 80 ? ' hot' : ''), 900);
        renderBattle();
        break;
      }
      case 'ammo': {
        AU.sfx('reload');
        const p = centerOf($('#hero .sprite'));
        popup('▮ 탄환 ' + (ev.v > 0 ? '+' + ev.v : ev.v), p.x + 44, p.y - 44, 'ammo-pop', 900);
        renderBattle();
        break;
      }
      case 'blood': {
        AU.sfx('bloodGush');
        const p = centerOf($('#hero .sprite'));
        popup('✚ 혈기 ' + (ev.v > 0 ? '+' + ev.v : ev.v), p.x - 40, p.y - 34, 'blood-pop', 950);
        renderBattle();
        break;
      }
      case 'chain': {
        AU.sfx('chain' + Math.min(3, ev.v || 1));
        if (ev.v >= 2) {
          const p = centerOf($('#hero .sprite'));
          popup('체인 ×' + ev.v, p.x + 36, p.y - 64, 'chain-pop' + (ev.v >= 3 ? ' max' : ''), 950);
        }
        renderBattle();
        break;
      }
      case 'dmg': {
        hitstop(ev.side === 'foe' ? (ev.relic ? 26 : 45) : 55);
        if (ev.side === 'foe') {
          const p = enemyCenter(ev.idx);
          const el = enemyEl(ev.idx);
          const heavy = !!ev.crit || ev.v >= 16;
          if (ev.relic) { VFX.impact(p.x, p.y, { color: '#ffb07a', r: 56, n: 12 }); }
          else if (ev.shell) { VFX.impact(p.x, p.y, { color: '#c9a6ff', r: 60, n: 14 }); AU.sfx('shellCrack'); }
          else hitVfxForEnemy(p, heavy);
          AU.sfx(ev.crit ? 'crit' : heavy ? 'heavyHit' : 'hit');
          if (el) {
            el.classList.add('hit');
            restartClass(el, heavy ? 'knock-hard' : 'knock', heavy ? 520 : 380);
            if (settings().perf !== 'low') { restartClass(el, 'squash', 280); }
            const img = el.querySelector('.sprite img');
            if (img && settings().perf !== 'low') { img.classList.add('hitflash'); setTimeout(() => img.classList.remove('hitflash'), 110); }
            setTimeout(() => el.classList.remove('hit'), 340);
          }
          if (run.combat.enemies[ev.idx] && run.combat.enemies[ev.idx].isBoss) setEnemyPose(ev.idx, 'hit', 480);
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
          if (ev.real > 0) setHeroPose('hit', 520);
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
        if (ev.side === 'foe') {
          const p = enemyCenter(ev.idx);
          popup('+' + ev.v, p.x, p.y - 34, 'heal', 1000);
          VFX.sparkle(p.x, p.y - 10, { color: '#a8ffd8', r: 40, n: 6 });
          ui.log.push((run.combat.enemies[ev.idx] ? run.combat.enemies[ev.idx].name : '적') + ' 체력 +' + ev.v + (ev.support ? ' (서포터)' : ''));
          renderBattleLog();
          break;
        }
        const p = centerOf($('#hero .sprite'));
        popup('+' + ev.v, p.x, p.y - 30, 'heal', 1000);
        VFX.sparkle(p.x, p.y - 10, { color: '#a8ffd8', r: 40, n: 6 });
        renderTopbar();
        break;
      }
      case 'burnTick': {
        const poison = !!ev.poison;
        const col = poison ? '#8fe39a' : '#ff8a3c';
        if (ev.side === 'foe') {
          const p = enemyCenter(ev.idx);
          VFX.embers(p.x, p.y + 10, { color: col, n: 12, r: 60, dur: 700 });
          popup((poison ? '중독 ' : '화상 ') + ev.v, p.x - 30, p.y - 46, 'bleedt', 950);
        } else {
          const p = centerOf($('#hero .sprite'));
          VFX.embers(p.x, p.y + 10, { color: col, n: 10, r: 50, dur: 700 });
          popup((poison ? '중독 ' : '화상 ') + ev.v, p.x - 36, p.y - 30, 'dmg hurt', 950);
          renderTopbar();
        }
        break;
      }
      case 'hpx': {
        const p = centerOf($('#hero .sprite'));
        popup('-' + ev.v, p.x - 22, p.y - 20, 'dmg hurt', 900);
        VFX.impact(p.x, p.y, { color: '#b9a6ff', r: 44, n: 10 });
        setHeroPose('hit', 480);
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
        banner('제2형태', ev.text || '', 'rgba(255,70,90,.3)', '18%');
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
      banner(run.ending ? 'TRUE ENDING' : 'BOSS SLAIN', run.combat.enemies[0].name, 'rgba(255,220,140,.34)');
      if (run.ending) {
        setTimeout(() => { ui.resolving = false; concludeSortie('ending'); }, 2200);
        return;
      }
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
    if (!run.combat || run.combat.over || ui.busy || QTE.active || ui.qteBusy) return;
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
    $('#rewardSub').textContent = isBoss ? '구역의 주인을 쓰러뜨렸다 — 전리품을 챙기고 귀환하면 다음 구역이 해금된다' : '전리품을 챙기시오';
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

    // v5.0 보스 추가 희귀 유물 (두 번째 유물)
    if (rw.relic2 && !rw.relic2Taken) {
      const def = DB.relics[rw.relic2];
      const el = document.createElement('div');
      el.className = 'gain-chip gain-relic rare';
      el.style.setProperty('--h', def.hue);
      el.innerHTML = '<div class="ob">' + RSIG(def.id) + '</div><div><span class="tag">RARE RELIC</span><b>' + def.name + '</b><span>' + def.desc + '</span></div>';
      el.addEventListener('click', () => {
        const got = E.takeRewardRelic2(run);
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
    $('#btnLeaveReward').textContent = run.afterCombat && run.afterCombat.wasBoss ? '전리품 챙기고 귀환' : '계속';
  }

  function leaveReward() {
    if (!run.reward) return;
    const res = E.closeReward(run);
    if (run.phase === 'extracted') { concludeSortie('boss'); return; }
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
      $('#btnRestGo').addEventListener('click', () => { E.leaveRoom(run); go('map'); });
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
    if (!evt) { E.leaveRoom(run); go('map'); return; }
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
        btn.addEventListener('click', () => { E.leaveRoom(run); saveRun(); go('map'); });
        box.innerHTML = '';
        box.appendChild(wrap);
        box.appendChild(btn);
      });
      box.appendChild(b);
    });
  }

  /* ═══════════════ v5.0 오브 제단 ═══════════════ */
  const ORB_DESC = { evolution: '피해 +3 / 방어 +3 / 코스트 -1 (영구)', amplify: '보조 효과 추가 (카드당 2회)', transmute: '속성 재굴림', split: '개조 카드 복제', corrupt: '사기 옵션 2개 + 부작용 0~2개 (35% 대박)' };
  function renderAltar() {
    if (!run.altar) { E.leaveRoom(run); go('map'); return; }
    const box = $('#altarOpts');
    const after = $('#altarAfter');
    box.innerHTML = '';
    after.innerHTML = '';
    const a = run.altar;
    a.options.forEach((type, i) => {
      const def = DB.orbs[type];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'altar-opt' + (a.chosen === i ? ' picked' : '') + (a.chosen >= 0 && a.chosen !== i ? ' dim' : '');
      b.style.setProperty('--h', def.hue);
      b.disabled = a.chosen >= 0;
      b.innerHTML = '<span class="ao-ic">' + OSIG(type) + '</span><b>' + def.name + '</b><span>' + (ORB_DESC[type] || def.desc) + '</span>';
      b.addEventListener('click', () => {
        const r = E.altarTake(run, i);
        if (!r.ok) return;
        AU.sfx('craftOk');
        toast(def.name + ' 획득', 'good');
        renderTopbar(); saveRun(); renderAltar();
      });
      box.appendChild(b);
    });
    if (a.chosen >= 0) {
      const def = DB.orbs[a.options[a.chosen]];
      after.innerHTML = '<div class="altar-got">' + OSIG(a.options[a.chosen]) + ' <b>' + def.name + '</b>을(를) 챙겼다.</div>';
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary';
      btn.id = 'btnAltarGo';
      btn.textContent = '던전으로 돌아간다';
      btn.addEventListener('click', () => { E.leaveRoom(run); saveRun(); go('map'); });
      after.appendChild(btn);
    }
  }

  /* ═══════════════ v5.0 탈출구 — 전리품 챙겨 귀환 ═══════════════ */
  function lootPreviewHtml(r) {
    const lo = {}; (r.loadoutCardUids || []).forEach((u) => { lo[u] = 1; });
    const mod = (r.deck || []).filter((c) => lo[c.uid] || E.isModified(c));
    const relics = r.relics || [];
    let h = '<div class="loot-h">귀환 시 창고로 회수되는 전리품</div>';
    h += '<div class="loot-grp"><span class="loot-k">개조·편성 카드 <b>' + mod.length + '</b>장</span><div class="loot-cards">' +
      (mod.length ? mod.slice().sort((a, b) => E.cardPower(b) - E.cardPower(a)).slice(0, 8).map((c) =>
        '<span class="loot-chip' + ((c.m.cor || []).length ? ' corrupt' : '') + '">' + esc(DB.cards[c.id].name) + ' <i>' + E.cardPower(c) + '</i></span>').join('') +
        (mod.length > 8 ? '<span class="loot-more">+' + (mod.length - 8) + '</span>' : '') : '<span class="loot-none">없음 (개조한 카드가 없다)</span>') + '</div></div>';
    h += '<div class="loot-grp"><span class="loot-k">유물 <b>' + relics.length + '</b>개</span><div class="loot-relic-list">' +
      (relics.length ? relics.map((id) => '<span class="loot-chip relic" style="--rh:' + DB.relics[id].hue + '">' + DB.sigSvg(DB.relics[id].sig) + esc(DB.relics[id].name) + '</span>').join('') : '<span class="loot-none">없음</span>') + '</div></div>';
    return h;
  }

  function renderExit() {
    if (run.phase !== 'exit') { resumePhase(); return; }
    const lt = $('#exitLoot');
    if (lt) lt.innerHTML = lootPreviewHtml(run) +
      '<div class="exit-caution">⚠ 여기서 계속 탐험하면 언제든 사망할 수 있다 — 사망 시 위 전리품과 들고 간 편성을 모두 잃는다.</div>';
  }

  /* ═══════════════ 무한 심연 ═══════════════ */
  function renderEndless() {
    $('#epSig').innerHTML = DB.sigSvg('spiral');
    $('#endlessStat').innerHTML = '현재 ' + (run.endless.depth || 0) + '층 · 최고 기록 ' + Math.max(meta.bestEndless, run.endless.depth) + '층<br>체력 ' + run.hp + '/' + run.maxHp + ' · 오브 ' + run.orbs.length + '개 · 유물 ' + (run.relics || []).length + '개';
  }

  /* ═══════════════ 진엔딩 · 명예의 전당 ═══════════════ */
  function renderEnding() {
    if (!run) { go('title'); return; }
    const st = run.stats;
    const txt = $('#endingText');
    if (txt) txt.innerHTML = '여덟 구역을 지나 공허의 심장을 멎게 했다.<br>' +
      '네가 벼린 <b>' + (run.deck.length) + '장</b>의 카드 중 <b>' + (run.deck.filter((c) => c.m && c.m.awake).length) + '장</b>이 각성했고, ' +
      '오브 <b>' + st.orbsUsed + '개</b>로 이 세계의 규칙을 다시 썼다.<br>심연은 잠시 멎었지만, 주간 시드와 무한 심연은 남아 있다.';
    if ($('#endingStats')) $('#endingStats').innerHTML = [
      ['도달 구역', '8 / 8'], ['처치', st.kills], ['보스', st.bosses], ['개조', st.orbsUsed],
      ['각성 카드', run.deck.filter((c) => c.m && c.m.awake).length], ['QTE PERFECT', (st.qtePerfect || 0) + ' / ' + (st.qte || 0)],
      ['총 피해', st.damage], ['시드', DB.seedCode(run.seed)]
    ].map(([k, v]) => '<div class="es-item"><b>' + v + '</b><span>' + k + '</span></div>').join('');
    /* v6.2 — 클리어 소요 시간 · 최고 기록 · 초기화 안내 · 현물 이벤트 */
    const tEl = $('#endingTime');
    if (tEl) {
      const mine = run.durationMs || runDurationMs();
      const best = meta.fastest ? Math.min(meta.fastest, mine) : mine;
      tEl.innerHTML = '<span class="et-k">클리어 소요 시간</span><b>' + fmtDuration(mine) + '</b>' +
        '<i>최고 기록 ' + fmtDuration(best) + ' · ' + (meta.trueEnd || 1) + '번째 진엔딩</i>' +
        (run.wiped ? '<em class="et-wipe">창고 카드·유물·파편·대장간 강화·해금 구역이 모두 초기화되었다 — 다음 도전은 아무것도 없는 백지에서 시작한다.</em>' : '');
    }
    const noteEl = $('#endingNote');
    if (noteEl) {
      noteEl.innerHTML = '<div class="en-sig" aria-hidden="true">◈</div><div class="en-body"><b>끝까지 와 주셔서 고맙습니다</b>' +
        '<p>' + esc(FREE_NOTE.body) + '</p><p class="en-sub">' + esc(FREE_NOTE.sub) + '</p></div>' +
        '<button type="button" class="btn btn-ghost en-support" data-support>☕ 후원 · 피드백</button>';
      const sb = $('.en-support', noteEl);
      if (sb) sb.addEventListener('click', () => openSupport());
    }
    const hall = meta.hall || [];
    if ($('#hall')) $('#hall').innerHTML = hall.length ? hall.slice(0, 8).map((h, i) => {
      const d = new Date(h.at);
      const when = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      return '<div class="hall-row"><span class="hr-n">' + (i + 1) + '</span><span class="hr-st">' + esc(DB.stances[h.stance] ? DB.stances[h.stance].name : h.stance) + '</span>' +
        '<span class="hr-seed">' + esc(h.seed) + '</span><span class="hr-time">' + (h.ms ? fmtDuration(h.ms) : '—') + '</span><span class="hr-turns">개조 ' + h.orbs + ' · 각성 ' + (h.awake || 0) + '</span><span class="hr-at">' + when + '</span></div>';
    }).join('') : '<div class="empty-note">첫 진엔딩이다 — 이 기록이 전당의 1호가 된다.</div>';
  }

  /* ═══════════════ 결과 ═══════════════ */

  /* 최근 런 전적 — 최대 20개 (출격 결산에서 1회만) */
  function recordHistory(outcome) {
    if (!run || run.__histDone) return;
    run.__histDone = true;
    meta.history = meta.history || [];
    const ex = run.extract;
    meta.history.unshift({
      at: Date.now(), stance: run.stance, win: outcome !== 'dead', outcome: outcome || 'dead',
      act: run.zone || 1, depth: Math.max(0, (run.zone || 1) - 3),
      kills: run.stats.kills || 0, bosses: run.stats.bosses || 0,
      orbs: run.stats.orbsUsed || 0, relics: (run.relics || []).length,
      seed: DB.seedCode(run.seed), turns: run.stats.cardsPlayed || 0,
      threat: run.dungeon ? run.dungeon.threat : 0,
      lootCards: ex ? ex.cards.length : 0
    });
    meta.history = meta.history.slice(0, 20);
    saveMeta();
  }

  /* v5.0 출격 결산 — 'dead'(사망·전리품 소실) / 'exit'(탈출) / 'boss'(보스 격파·귀환) */
  function concludeSortie(outcome) {
    if (!run) return;
    if (run.__concluded && ui.screen === 'result') return;
    run.__concluded = true;
    if (outcome === 'dead') E.markDeath(run);
    else if (!run.extract) E.extractRun(run, outcome === 'boss' || outcome === 'ending' ? 'boss' : 'exit');
    /* v6.2 — 소요 시간 확정 (탭 누적 시간, 없으면 벽시계) */
    run.durationMs = Math.max(1000, Math.round(run.playMs || (Date.now() - (run.startedAt || Date.now()))));
    /* 창고 정산 — 귀환 시에만 전리품 합치기 (편성 카드는 출격 순간 이미 창고에서 빠졌다) */
    if (outcome !== 'dead' && !run.__banked) {
      run.__banked = true;
      E.applyExtraction(warehouse(), run);
      saveWarehouse();
    }
    const ok = outcome !== 'dead';
    meta.runs = (meta.runs || 0) + 1;
    if (ok) meta.clears = (meta.clears || 0) + 1;
    /* 사망 위로 파편 — 쓰라려야 다시 나가는 사람이 없다 */
    if (outcome === 'dead' && run.consolation) meta.shards = (meta.shards || 0) + run.consolation;
    meta.runsByStance[run.stance] = (meta.runsByStance[run.stance] || 0) + 1;
    if (ok) meta.clearsByStance[run.stance] = (meta.clearsByStance[run.stance] || 0) + 1;
    if (outcome === 'boss' || outcome === 'ending') {
      meta.bestClear = true;
      if ((run.zone || 1) > 8) meta.bestEndless = Math.max(meta.bestEndless || 0, (run.zone || 1) - 8);
    }
    if (outcome === 'ending') {
      meta.hall = meta.hall || [];
      meta.hall.unshift({
        at: Date.now(), stance: run.stance, seed: DB.seedCode(run.seed),
        orbs: run.stats.orbsUsed || 0, awake: run.deck.filter((c) => c.m && c.m.awake).length,
        turns: run.stats.cardsPlayed || 0, kills: run.stats.kills || 0, ms: run.durationMs
      });
      meta.hall = meta.hall.slice(0, 30);
      meta.trueEnd = (meta.trueEnd || 0) + 1;
      meta.fastest = meta.fastest ? Math.min(meta.fastest, run.durationMs) : run.durationMs;
    } else if (outcome === 'boss' && (!meta.fastestZone || meta.fastestZone.ms > run.durationMs)) {
      meta.fastestZone = { ms: run.durationMs, zone: run.zone || 1, at: Date.now() };
    }
    recordHistory(outcome);
    run.earned.forEach((id) => { if (DB.achievements[id] && !meta.ach[id]) meta.ach[id] = Date.now(); });
    (run.titles || []).forEach((t) => { if (meta.titles.indexOf(t) < 0) meta.titles.push(t); });
    (run.crafted || []).forEach((c) => {
      if (!meta.corruptLog.some((x) => x.uid === c.uid && x.at === c.at)) meta.corruptLog.push(c);
    });
    meta.corruptLog.sort((a, b) => b.power - a.power);
    meta.corruptLog = meta.corruptLog.slice(0, 60);
    const tops = E.topCards(run, 3);
    if (tops.length) {
      meta.bestCards.push({ at: Date.now(), stance: run.stance, cards: tops, win: ok });
      meta.bestCards = meta.bestCards.slice(-30);
    }
    saveMeta();
    /* v6.2 — 진엔딩 확정 시 완전 초기화: 창고·유물·파편·대장간·해금 구역을 백지로.
       남는 것은 클리어 기록(명예의 전당)·소요 시간·업적·도감뿐이다. */
    if (outcome === 'ending') {
      resetAllProgress();
      run.wiped = true;
    }
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    ui.resolving = false;
    go(outcome === 'ending' ? 'ending' : 'result');
    if (outcome === 'boss' || outcome === 'ending') {
      AU.sfx('fanfare');
      flash('rgba(255,220,140,.9)');
      particles(70, window.innerWidth / 2, window.innerHeight * .4, '#ffd479');
    } else if (outcome === 'exit') {
      AU.sfx('relic');
      flash('rgba(140,220,180,.45)');
      particles(36, window.innerWidth / 2, window.innerHeight * .4, '#a8ffd8');
    }
  }

  /* v4 호환용 — finishRun(false)는 사망 결산 */
  function finishRun(victory) {
    concludeSortie(victory === true ? 'boss' : 'dead');
  }

  function renderResult() {
    const outcome = run.phase === 'dead' ? 'dead' : (run.extract && run.extract.reason === 'boss' ? 'boss' : 'exit');
    const ok = outcome !== 'dead';
    const t = $('#resultTitle');
    t.textContent = outcome === 'boss' ? '구역 클리어 · 귀환' : outcome === 'exit' ? '탈출 성공' : '사망 · 전리품 소실';
    t.classList.toggle('win', ok);
    $('#resultSub').textContent = outcome === 'boss'
      ? '보스를 격파하고 전리품과 함께 돌아왔다 — 구역 ' + ((run.zone || 1) + 1) + ' 해금 · 추가 희귀 보상 확보'
      : outcome === 'exit'
        ? '보스를 잡지 않고 전리품을 챙겨 살아 돌아왔다 — 창고로 회수 완료'
        : '들고 간 창고 카드·유물과 이번 판 전리품을 모두 잃었다. 남은 것은 기본 덱과 창고의 다른 물건뿐.';
    const st = run.stats;
    const ex = run.extract;
    /* v6.2 — 소요 시간 크게 표기 */
    const timeEl = $('#resultTime');
    if (timeEl) {
      timeEl.className = 'run-time ' + (ok ? 'ok' : 'dead');
      timeEl.innerHTML = '<span class="rt-k">' + (outcome === 'dead' ? (run.zone || 1) + '구역에서 사망 · 여기까지 걸린 시간' : '클리어 소요 시간') + '</span>' +
        '<b>' + fmtDuration(runDurationMs()) + '</b>' +
        (outcome === 'boss' && meta.fastestZone && meta.fastestZone.ms === run.durationMs ? '<i>구역 클리어 최고 기록</i>' : '');
    }
    $('#resultStats').innerHTML = [
      ['구역', (run.zone || 1)],
      ['위협도', run.dungeon ? run.dungeon.threat : 0],
      ['처치', st.kills],
      ['보스', st.bosses],
      ['개조', st.orbsUsed || 0],
      ['유물', (run.relics || []).length],
      ['회수 카드', ok && ex ? ex.cards.length : 0],
      ['총 피해', st.damage],
      ['받은 피해', st.taken]
    ].map(([k, v]) => '<div class="rs-item"><b>' + v + '</b><span>' + k + '</span></div>').join('');

    /* v5.0 전리품 정산 박스 */
    let lootBox = $('#sortieLoot');
    if (!lootBox) {
      lootBox = document.createElement('div');
      lootBox.id = 'sortieLoot';
      lootBox.className = 'sortie-loot';
      const anchor = $('#runHighlights');
      anchor.parentNode.insertBefore(lootBox, anchor);
    }
    if (ok && ex) {
      const cards = ex.packed || [];
      lootBox.innerHTML = '<div class="sl-h">창고 회수 완료 — 카드 <b>' + cards.length + '</b>장 · 유물 <b>' + ex.relics.length + '</b>개' +
        (ex.reason === 'boss' ? ' · <span class="sl-bonus">보스 추가 보상: 금화 +' + ((ex.bonus && ex.bonus.gold) || 0) + ((ex.bonus && ex.bonus.orbs && ex.bonus.orbs.length) ? ' · ' + ex.bonus.orbs.map((o) => DB.orbs[o].name).join(',') : '') + '</span>' : '') + '</div>' +
        '<div class="sl-cards">' + cards.slice().sort((a, b) => b.power - a.power).slice(0, 12).map((c) =>
          '<span class="sl-chip' + (c.corrupt ? ' corrupt' : '') + '">' + esc(DB.cards[c.id].name) + ' <i>코스트 ' + c.cost + ' · 전투력 ' + c.power + '</i></span>').join('') +
        (cards.length ? '' : '<span class="loot-none">회수한 개조 카드 없음</span>') + '</div>' +
        (ex.relics.length ? '<div class="sl-relics">' + ex.relics.map((id) => '<span class="loot-chip relic" style="--rh:' + DB.relics[id].hue + '">' + DB.sigSvg(DB.relics[id].sig) + esc(DB.relics[id].name) + '</span>').join('') + '</div>' : '');
    } else {
      const lost = run.lost || {};
      const cs = run.consolation || (lost.shards || 0);
      lootBox.innerHTML = '<div class="sl-shards">위로 파편 <b>+◈ ' + cs + '</b><span>' + (run.zone || 1) + '구역 ' + ((run.dungeon && run.dungeon.roomsCleared) || 0) + '방 정리 — 다음 출격의 대장간 강화로 이어진다</span></div>' +
        '<div class="sl-h lost">전리품 소실 — 들고 간 편성 카드 <b>' + ((lost.cards || []).length) + '</b>장 · 유물 <b>' + ((lost.relics || []).length) + '</b>개 · 이번 판 개조·획득물 전부</div>' +
        '<div class="sl-cards">' + ((lost.cards || []).length ? lost.cards.map((c) => '<span class="sl-chip lost">' + esc(c.name) + ' <i>' + c.power + '</i></span>').join('') : '<span class="loot-none">편성 카드 없음 — 기본 덱만 잃었다</span>') + '</div>' +
        ((lost.relics || []).length ? '<div class="sl-relics">' + lost.relics.map((id) => '<span class="loot-chip relic lost">' + (DB.relics[id] ? DB.sigSvg(DB.relics[id].sig) + esc(DB.relics[id].name) : id) + '</span>').join('') + '</div>' : '');
    }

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
      '<p class="sb-quote">“운과 실력, 둘 다 없으면 죽는다.”<br>그 게임을 혼자 만들고 있습니다. 끝까지 무료입니다.</p>' +
      '<button class="btn btn-primary" id="btnSupportGo">' + SUPPORT.label + '</button>' +
      '<p class="sb-note">' + SUPPORT.note + '</p>';
    openModal('커피 한 잔 · 피드백', body, [{ label: '닫기', primary: true, onClick: closeModal }], true);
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
      '<div class="cd-meta"><span>코스트 ' + cost + '</span><span>' + (d.type === 'attack' ? '공격' : d.type === 'curse' ? '방해' : '기술') + '</span><span>' + esc(stance) + '</span>' + (d.exhaust ? '<span>소멸</span>' : '') + (d.retain ? '<span>보류</span>' : '') + (d.innate ? '<span>선천</span>' : '') + '</div>' +
      '<div class="cd-qte' + (card.m && card.m.awake ? ' awake' : '') + '">' +
        '<b>⚡ QTE ' + (card.m && card.m.awake ? '각성 — 등급 ' + E.qteTier(card) + ' · 보너스 +' + Math.round(((card.m.qteBonus || 0)) * 100) + '%' : (E.isQteCard(run, card) ? '발동 (고코스트·희귀)' : '미발동')) + '</b>' +
        '<span>개조 슬롯 ' + ((card.m && card.m.mods) || 0) + ' / ' + DB.MOD_SLOTS + ' — 2회 이상 바르면 각성</span></div>' +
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
      const m0 = card.m || {};
      const slotLine = document.createElement('div');
      slotLine.className = 'craft-rules';
      slotLine.innerHTML = '<div><b>개조 슬롯</b> ' + (m0.mods || 0) + ' / ' + DB.MOD_SLOTS + ' · <b>QTE</b> ' + (m0.awake ? '⚡ 각성 (등급 ' + E.qteTier(card) + ')' : (E.isQteCard(run, card) ? '발동' : '미발동')) + '</div>' +
        '<p>오브를 <b>2회 이상</b> 바르면 이 카드가 <b>QTE 각성</b>해 사용 시 미니게임이 열리고 보너스 배율을 얻는다.<br>각성의 오브는 즉시 각성, 연마의 오브는 슬롯과 QTE 보너스를 높인다.</p>';
      body.appendChild(slotLine);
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
      const rules = document.createElement('div');
      rules.className = 'craft-orbrules';
      rules.innerHTML = DB.ORB_IDS.map((id) => '<span data-tip="' + attrTip(DB.orbs[id].name + '\n' + DB.orbs[id].desc) + '" style="--h:' + DB.orbs[id].hue + '">' + DB.orbs[id].name.replace('의 오브', '') + '</span>').join('');
      body.appendChild(rules);
      openModal('어떤 오브를 바를까', body, [{ label: '닫기', onClick: closeModal }], true);
      return;
    }

    const def = DB.orbs[type];
    const idx = run.orbs.findIndex((o) => o.type === type);
    const head = document.createElement('div');
    head.style.cssText = 'font-size:12px;color:var(--muted);text-align:center;margin-top:4px';
    head.textContent = def.name + ' — ' + def.desc;
    body.appendChild(head);
    const mq = card.m || {};
    const qteNow = document.createElement('div');
    qteNow.className = 'craft-qte' + ((mq.mods || 0) + 1 >= DB.AWAKEN_AT && !mq.awake ? ' willawake' : mq.awake ? ' awake' : '');
    qteNow.innerHTML = (mq.awake ? '⚡ 이미 QTE 각성 — 등급 ' + E.qteTier(card) : ((mq.mods || 0) + 1 >= DB.AWAKEN_AT ? '⚡ 이 개조로 QTE 각성된다!' : '개조 ' + ((mq.mods || 0) + 1) + '/' + DB.AWAKEN_AT + ' — 2회째에 QTE 각성')) + ' · 슬롯 ' + ((mq.mods || 0) + (type === 'split' ? 0 : 1)) + '/' + DB.MOD_SLOTS;
    body.appendChild(qteNow);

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
        corrupt: '☠ 타락시킨다 — 사기 옵션 2개 vs 부작용',
        awaken: '⚡ 각성시킨다 — QTE 등급 +1 · 보너스 +10%',
        refine: '◈ 연마한다 — 슬롯 +1 · QTE 보너스 +10%'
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
      const orbLabel = type === 'amplify' ? '증폭 — ' : type === 'transmute' ? '변질 — ' : type === 'refine' ? '연마 — ' : '';
      body.appendChild(notebox((r.name ? orbLabel + r.name : (names[r.effect] || '개조 완료')) + (r.slots ? '  ·  슬롯 ' + r.slots : '') + (r.qteTier ? '  ·  QTE 등급 ' + r.qteTier : '')));
      if (r.newAwaken) {
        const aw = document.createElement('div');
        aw.className = 'awaken-burst';
        aw.innerHTML = '⚡ QTE 각성 — 사용할 때마다 미니게임 발동';
        body.appendChild(aw);
        setTimeout(() => {
          flash('rgba(255,220,140,.6)');
          particles(48, window.innerWidth / 2, window.innerHeight * .45, '#ffd479');
          banner('AWAKEN', '오브 개조가 카드를 각성시켰다', 'rgba(255,220,140,.34)');
          AU.sfx('awaken');
        }, 900);
      }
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
        ['진엔딩 (8구역)', meta.trueEnd ? meta.trueEnd + '회' : (meta.bestClear ? '달성' : '미달성')],
        ['무한 심연 최고', (meta.bestEndless || 0) + '층'],
        ['총 출격', (meta.runs || 0) + '회'],
        ['귀환', (meta.clears || 0) + '회'],
        ['대장간 파편', (meta.shards || 0) + '개'],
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
          const oc = r.outcome || (r.win ? 'boss' : 'dead');
          const where = oc === 'boss' ? '구역 ' + r.act + ' 클리어' : oc === 'exit' ? '구역 ' + r.act + ' 탈출' : '구역 ' + r.act + ' 사망';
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
  const bfq = $('#btnForgeQuick');
  if (bfq) bfq.addEventListener('click', () => openForge());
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

  /* ── 메뉴 · 설정 — 전투 속도(1×/2×) · 화면 흔들림 · QTE · 성능 모드 · 로그 (localStorage 유지) ── */
  function openMenu() {
    const s = settings();
    const body = document.createElement('div');
    body.className = 'menu-panel';
    body.innerHTML =
      '<div class="menu-note">' + (run ? esc(DB.stances[run.stance].name) + ' · 구역 ' + (run.zone || 1) + ' · 체력 ' + run.hp + '/' + run.maxHp + (run.dungeon ? ' · 위협 ' + run.dungeon.threat : '') : '런 없음') + '</div>' +
      '<div class="menu-row"><span>전투 속도</span><div class="seg" id="segSpeed">' +
        '<button type="button" data-v="1" class="' + (s.speed === 1 ? 'on' : '') + '">1×</button>' +
        '<button type="button" data-v="2" class="' + (s.speed === 2 ? 'on' : '') + '">2×</button></div></div>' +
      '<div class="menu-row"><span>화면 흔들림</span><div class="seg" id="segShake">' +
        '<button type="button" data-v="1" class="' + (s.shake ? 'on' : '') + '">ON</button>' +
        '<button type="button" data-v="0" class="' + (!s.shake ? 'on' : '') + '">OFF</button></div></div>' +
      '<div class="menu-row"><span>QTE 액션<small>고코스트·희귀·타락 카드</small></span><div class="seg" id="segQte">' +
        '<button type="button" data-v="1" class="' + (s.qte ? 'on' : '') + '">ON</button>' +
        '<button type="button" data-v="0" class="' + (!s.qte ? 'on' : '') + '">OFF</button></div></div>' +
      '<div class="menu-row"><span>성능 모드<small>저사양: 그레인·안개 애니·입자 OFF</small></span><div class="seg" id="segPerf">' +
        '<button type="button" data-v="normal" class="' + (s.perf !== 'low' ? 'on' : '') + '">일반</button>' +
        '<button type="button" data-v="low" class="' + (s.perf === 'low' ? 'on' : '') + '">저사양</button></div></div>' +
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
    const segQte = body.querySelector('#segQte');
    if (segQte) segQte.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      settings().qte = b.dataset.v === '1';
      saveMeta(); AU.sfx('click'); openMenu();
    });
    const segPerf = body.querySelector('#segPerf');
    if (segPerf) segPerf.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      settings().perf = b.dataset.v === 'low' ? 'low' : 'normal';
      saveMeta(); applyPerf(); AU.sfx('click'); openMenu();
    });
    const segLog = body.querySelector('#segLog');
    if (segLog) segLog.addEventListener('click', () => { closeModal(); if (ui.screen === 'battle') toggleLog(); });
    openModal('메뉴 · 설정', body, [
      { label: '유물', onClick: () => { closeModal(); openRelicList(); } },
      { label: '대장간', onClick: () => { closeModal(); openForge(); } },
      { label: '도감', onClick: () => { closeModal(); openCodex('record'); } },
      { label: '후원', onClick: () => { closeModal(); openSupport(); } },
      { label: '처음으로', onClick: () => { closeModal(); if (confirm('타이틀로 돌아갈까? (출격은 저장됩니다)')) go('title'); } },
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
  $('#btnLeaveShop').addEventListener('click', () => { E.leaveRoom(run); saveRun(); go('map'); });
  $('#btnEndlessGo').addEventListener('click', () => { E.endlessStep(run); go('battle'); });
  $('#btnEndlessStop').addEventListener('click', () => { concludeSortie('boss'); });
  const exGo = $('#btnExitGo');
  if (exGo) exGo.addEventListener('click', () => {
    if (!run || run.phase !== 'exit') return;
    E.exitChoice(run, true);
    concludeSortie('exit');
  });
  const exStay = $('#btnExitStay');
  if (exStay) exStay.addEventListener('click', () => {
    if (!run || run.phase !== 'exit') return;
    E.exitChoice(run, false);
    saveRun();
    AU.sfx('click');
    toast('계속 탐험한다 — 위협도가 오른다', 'bad');
    go('map');
  });
  $('#btnAgain').addEventListener('click', () => { ui.pendingSeed = null; run = null; go('stance'); });
  const beu = $('#btnEndlessUnlock');
  if (beu) beu.addEventListener('click', () => {
    if (!run) { go('title'); return; }
    run.endless = run.endless || { on: true, depth: 0, best: 0 };
    run.endless.on = true;
    E.endlessStep(run);
    AU.sfx('boss');
    toast('무한 심연 ' + run.endless.depth + '층 — 끝없이 내려간다', 'bad');
    go('battle');
  });
  const bec = $('#btnEndingCodex');
  if (bec) bec.addEventListener('click', () => openCodex('record'));
  const bet = $('#btnEndingTitle');
  if (bet) bet.addEventListener('click', () => { run = null; go('title'); });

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
  applyPerf();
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
    ambient: window.Ambient || null,
    /* v5.0 */
    warehouse: warehouse, saveWarehouse: saveWarehouse, openLoadout: openLoadout, startRun: startRun,
    applyPerf: applyPerf, concludeSortie: concludeSortie, renderMap: renderMap, pickTile: pickTile,
    setHeroPose: setHeroPose, setEnemyPose: setEnemyPose, openForge: openForge, fxBanner: banner,
    fmtDuration: fmtDuration, bulkSalvage: runBulkSalvage, resetAllProgress: resetAllProgress,
    zoneOf: () => (run ? E.zoneOf(run) : null), applyZoneVisuals: applyZoneVisuals,
    qte: { state: () => ({ active: QTE.active, done: QTE.done, kind: QTE.kind, result: QTE.result }), start: startQte, close: closeQte, isQteCard: (c) => E.isQteCard(run, c) }
  };
  AU.music('battle');
  render();
})();
