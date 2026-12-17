/* 오브 크래프터 — 전용 캔버스 VFX 레이어 (v2.0 Combat Juice)
 * 베기 궤적 · 방패 파동 · 화염/성좌 폭발 · 오브 마법진/번개 · 파티클 · 카드 궤적 · 산산조각을
 * 한 장의 전체 화면 캔버스(pointer-events: none)에 그린다. DOM/엔진 의존 없음. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  let cv = null, ctx = null, W = 0, H = 0, dpr = 1, raf = 0, paused = false;
  const fx = [];
  let spawned = 0;
  /* 히트스톱 — 45ms 동안 캔버스 시계를 멈춘다(적 넉백·데미지 팝업·타격음과 같은 프레임에서) */
  let holdUntil = 0, freezeT = 0, shift = 0;

  function init(canvas) {
    cv = canvas;
    ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    /* shadowBlur는 소프트웨어 캔버스에서 프레임을 3~10배 느리게 만든다(측정: 134ms → 46ms).
       대신 'lighter' 합성 + 넓은 저알파 두 번째 획으로 글로우를 낸다. */
    if (ctx) {
      try {
        Object.defineProperty(ctx, 'shadowBlur', { get: function () { return 0; }, set: function () {}, configurable: true });
      } catch (e) { /* 무시 */ }
    }
    resize();
    window.addEventListener('resize', resize);
  }
  function resize() {
    if (!cv) return;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = window.innerWidth || 1280; H = window.innerHeight || 800;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function hexA(hex, a) {
    if (!hex) return 'rgba(255,255,255,' + a + ')';
    if (hex.indexOf('rgb') === 0) return hex;
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  const easeOut = (p, k) => 1 - Math.pow(1 - p, k || 3);

  function add(dur, draw, kind) {
    if (!ctx) return;
    fx.push({ t0: performance.now() - shift, dur: dur, draw: draw, kind: kind || '' });
    spawned++;
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    if (!ctx) return;
    if (paused) return; /* 일시정지(연출 캡처용) — 마지막 프레임을 그대로 남긴다 */
    let t = now - shift;
    if (holdUntil) {
      if (now < holdUntil) t = freezeT;
      else { shift += now - holdUntil; holdUntil = 0; t = freezeT; }
    }
    ctx.clearRect(0, 0, W, H);
    let drawn = 0;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const p = (t - f.t0) / f.dur;
      if (p >= 1) { fx.splice(i, 1); continue; }
      ctx.save();
      try { f.draw(Math.max(0, p), t); drawn++; } catch (e) { /* 그리기 실패는 무시 */ }
      ctx.restore();
    }
    if (drawn) bloom();
    if (fx.length || holdUntil) raf = requestAnimationFrame(loop);
    else ctx.clearRect(0, 0, W, H);
  }

  /* 저비용 블룸 — 프레임을 1/8로 줄였다 'lighter'로 되엮어 부드러운 빛 번짐을 만든다 */
  let bloomCv = null, bloomCtx = null;
  function bloom() {
    if (!ctx) return;
    const w = Math.max(1, Math.round(W / 8)), h = Math.max(1, Math.round(H / 8));
    if (!bloomCv) { bloomCv = document.createElement('canvas'); bloomCtx = bloomCv.getContext('2d'); }
    if (bloomCv.width !== w || bloomCv.height !== h) { bloomCv.width = w; bloomCv.height = h; }
    try {
      bloomCtx.clearRect(0, 0, w, h);
      bloomCtx.drawImage(cv, 0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5;
      ctx.drawImage(bloomCv, 0, 0, W, H);
      ctx.restore();
    } catch (e) { /* 무시 */ }
  }

  /** 히트스톱 — ms 동안 연출 시계를 멈춘다. 프레임을 복사해 그리므로 화면은 얼어붙는다. */
  function hold(ms) {
    const now = performance.now();
    const end = now + (ms || 45);
    if (end > holdUntil) { holdUntil = end; freezeT = now - shift; }
    if (!raf && ctx && !paused) raf = requestAnimationFrame(loop);
  }

  /* ─────────── 베기 궤적 (Slash Arc) ─────────── */
  function slash(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#fff0d8';
    const color2 = opts.color2 || '#ff5b7a';
    const R = opts.r || 96;
    const ang = (opts.ang !== undefined ? opts.ang : -0.5) + (Math.random() * 0.5 - 0.25);
    const sign = opts.sign !== undefined ? opts.sign : (Math.random() < 0.5 ? 1 : -1);
    const sweep = opts.sweep || 0.62 * Math.PI;
    const sparks = [];
    for (let i = 0; i < 14; i++) sparks.push({ a: ang + (Math.random() - 0.5) * sweep, r: R * (0.6 + Math.random() * 0.45), s: 1 + Math.random() * 2.4, v: 30 + Math.random() * 70 });
    add(opts.dur || 380, (p) => {
      const e = easeOut(p, 3);
      const alpha = p < 0.3 ? 1 : 1 - (p - 0.3) / 0.7;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      // 세 겹의 초승달 궤적
      for (let k = 0; k < 3; k++) {
        const rr = R * (1 - k * 0.14) + e * 12;
        const len = sweep * (0.25 + e * 0.85);
        const a0 = ang - sign * sweep * 0.45 + sign * e * sweep * 0.5;
        const a1 = a0 + sign * len;
        ctx.beginPath();
        ctx.arc(x, y, rr, Math.min(a0, a1), Math.max(a0, a1));
        ctx.strokeStyle = k === 0 ? color : color2;
        ctx.globalAlpha = alpha * (k === 0 ? 0.95 : 0.5);
        ctx.lineWidth = (k === 0 ? 9 : 3.5) * (1 - p * 0.65);
        ctx.shadowColor = color; ctx.shadowBlur = k === 0 ? 26 : 12;
        ctx.stroke();
      }
      // 튀는 불꽃
      sparks.forEach((s) => {
        const a = s.a + sign * e * 0.4;
        const rr = s.r + e * s.v;
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = color;
        ctx.shadowColor = color2; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, s.s * (1 - p * 0.6), 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'slash');
  }

  /* ─────────── 폭발류 (Burst: fire / star / blood / holy) ─────────── */
  const PALETTES = {
    fire: ['#ffe9a8', '#ff9a3c', '#ff4d2e', '#ffd479'],
    star: ['#e9deff', '#9a7dff', '#6fb7ff', '#ffd479'],
    blood: ['#ffd0d8', '#ff4062', '#a81030', '#ff8fa5'],
    holy: ['#fffbe8', '#efd084', '#ffb638', '#ffffff'],
    iron: ['#fff3cf', '#ffb638', '#ff7a3c', '#ffe9a8'],
    abyss: ['#ff9fb0', '#ff2e52', '#7a1030', '#ffd479']
  };
  function burst(x, y, opts) {
    opts = opts || {};
    const pal = opts.colors || PALETTES[opts.kind || 'fire'] || PALETTES.fire;
    const N = opts.n || 30, R = opts.r || 120;
    const rays = opts.rays !== undefined ? opts.rays : 10;
    const rot = opts.rot !== undefined ? opts.rot : Math.random() * TAU;
    const parts = [];
    for (let i = 0; i < N; i++) {
      const a = Math.random() * TAU, sp = 0.35 + Math.random() * 0.95;
      parts.push({ a: a, sp: sp, size: 1.6 + Math.random() * 3.8, c: pal[i % pal.length], d: Math.random() * 0.18 });
    }
    add(opts.dur || 600, (p) => {
      const e = easeOut(p, 2.4);
      ctx.globalCompositeOperation = 'lighter';
      // 중심 섬광
      if (p < 0.45) {
        const a = (1 - p / 0.45) * 0.9;
        const rad = R * (0.35 + e * 0.8);
        const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,' + a + ')');
        gr.addColorStop(0.3, hexA(pal[1], a * 0.8));
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
      }
      // 확산 고리
      ctx.beginPath(); ctx.arc(x, y, R * (0.2 + e * 0.9), 0, TAU);
      ctx.strokeStyle = pal[0]; ctx.globalAlpha = (1 - p) * 0.85;
      ctx.lineWidth = 4.5 * (1 - p) + 1; ctx.shadowColor = pal[1]; ctx.shadowBlur = 20; ctx.stroke();
      ctx.shadowBlur = 0;
      // 광선 — 길이를 제각각으로 두어 폭발처럼 튀게
      for (let i = 0; i < rays; i++) {
        const a = rot + (i / rays) * TAU + Math.sin(i * 2.7) * 0.18;
        const lenVar = 0.55 + ((i * 37) % 100) / 100 * 0.85;
        const l = R * (0.28 + e * 1.15) * lenVar;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * l * 0.16, y + Math.sin(a) * l * 0.16);
        ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        ctx.strokeStyle = pal[i % 2 === 0 ? 0 : 2];
        ctx.globalAlpha = (1 - p) * 0.75;
        ctx.lineWidth = (2.8 - (i % 3) * 0.6) * (1 - p) + 0.5; ctx.stroke();
      }
      // 바깥으로 튀는 작은 삼각 파편
      for (let i = 0; i < rays * 1.5; i++) {
        const a = rot * 1.7 + (i / (rays * 1.5)) * TAU;
        const d = R * (0.55 + e * 1.25) * (0.5 + ((i * 53) % 100) / 100);
        const sz = (3.4 - (i % 4) * 0.5) * (1 - p * 0.7);
        ctx.save();
        ctx.translate(x + Math.cos(a) * d, y + Math.sin(a) * d);
        ctx.rotate(a + p * 2);
        ctx.globalAlpha = (1 - p) * 0.8;
        ctx.fillStyle = pal[i % pal.length]; ctx.shadowColor = pal[1]; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.moveTo(0, -sz); ctx.lineTo(sz * 0.8, sz * 0.7); ctx.lineTo(-sz * 0.8, sz * 0.7); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // 파티클
      parts.forEach((pt) => {
        const t = Math.max(0, p - pt.d) / (1 - pt.d);
        if (t <= 0) return;
        const rr = R * pt.sp * easeOut(t, 2);
        const px = x + Math.cos(pt.a) * rr, py = y + Math.sin(pt.a) * rr + t * t * 30;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.fillStyle = pt.c; ctx.shadowColor = pt.c; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(px, py, pt.size * (1 - t * 0.6), 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'burst');
  }

  /* ─────────── 방패 파동 (Shield Pulse) ─────────── */
  function shield(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#9fd8ff';
    const R = opts.r || 70;
    const segs = 6;
    add(opts.dur || 520, (p) => {
      const e = easeOut(p, 2.2);
      const rad = R * (0.75 + e * 0.45);
      const alpha = p < 0.25 ? 1 : 1 - (p - 0.25) / 0.75;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 20;
      // 육각 방패
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU + Math.PI / 6 + p * 0.5;
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad * 1.08;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.lineWidth = 4 * (1 - p * 0.5) + 1; ctx.stroke();
      // 안쪽 파동
      ctx.beginPath(); ctx.arc(x, y, rad * (0.55 + e * 0.35), 0, TAU);
      ctx.globalAlpha = alpha * 0.55; ctx.lineWidth = 2; ctx.stroke();
      // 중심 문양
      ctx.beginPath(); ctx.moveTo(x, y - rad * .32); ctx.lineTo(x, y + rad * .32); ctx.moveTo(x - rad * .2, y - rad * .04); ctx.lineTo(x + rad * .2, y - rad * .04);
      ctx.lineWidth = 3; ctx.globalAlpha = alpha * 0.9; ctx.stroke();
      // 튀는 빛
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.3;
        const rr = rad * (1.02 + e * 0.35);
        ctx.globalAlpha = alpha * (1 - p) * 0.9;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 1.8 * (1 - p * 0.5), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }, 'shield');
  }

  /* ─────────── 오브 개조 마법진 (Magic Circle) ─────────── */
  function magicCircle(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#b9a6ff';
    const R = opts.r || 86;
    const runes = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      runes.push({ a: a, len: 10 + Math.random() * 12, w: 2 + Math.random() * 2 });
    }
    add(opts.dur || 900, (p) => {
      const e = easeOut(p, 3);
      const alpha = p < 0.2 ? p / 0.2 : 1 - Math.pow((p - 0.2) / 0.8, 2);
      const rad = R * (0.4 + e * 0.7);
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y);
      ctx.rotate(p * 2.6);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 18;
      // 바깥 원
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.stroke();
      // 안쪽 원
      ctx.lineWidth = 1.5; ctx.globalAlpha = alpha * 0.8;
      ctx.beginPath(); ctx.arc(0, 0, rad * 0.72, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, rad * 0.42, 0, TAU); ctx.stroke();
      // 육각 별 (두 삼각형)
      ctx.lineWidth = 2.2; ctx.globalAlpha = alpha * 0.95;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        for (let i = 0; i <= 3; i++) {
          const a = (i / 3) * TAU + k * Math.PI / 3;
          const px = Math.cos(a) * rad * 0.72, py = Math.sin(a) * rad * 0.72;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
      }
      // 룬 눈금
      ctx.lineWidth = 2.4;
      runes.forEach((r) => {
        const c = Math.cos(r.a), s = Math.sin(r.a);
        ctx.beginPath();
        ctx.moveTo(c * rad * 0.79, s * rad * 0.79);
        ctx.lineTo(c * rad * 0.79 + (-s) * r.len * 0.35, s * rad * 0.79 + c * r.len * 0.35);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }, 'magicCircle');
  }

  /* ─────────── 번개 (Lightning) ─────────── */
  function zigPath(x1, y1, x2, y2, segs, jitter) {
    const pts = [[x1, y1]];
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = (Math.random() - 0.5) * jitter;
      pts.push([x1 + dx * t + nx * off, y1 + dy * t + ny * off]);
    }
    pts.push([x2, y2]);
    return pts;
  }
  function lightning(x1, y1, x2, y2, opts) {
    opts = opts || {};
    const color = opts.color || '#c9b8ff';
    const dur = opts.dur || 300;
    const builds = [];
    for (let i = 0; i < 2; i++) builds.push(zigPath(x1, y1, x2, y2, 7, 30 + i * 14));
    add(dur, (p) => {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = fx.length; i >= 0; i--) { /* noop */ break; }
      const alpha = (1 - p) * (0.55 + Math.random() * 0.45);
      builds.forEach((pts, bi) => {
        ctx.beginPath();
        const j = (Math.random() - 0.5) * 10;
        pts.forEach((pt, idx) => {
          const px = pt[0] + (idx > 0 && idx < pts.length - 1 ? (Math.random() - 0.5) * 12 + j : 0);
          const py = pt[1] + (idx > 0 && idx < pts.length - 1 ? (Math.random() - 0.5) * 12 : 0);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = bi === 0 ? '#ffffff' : color;
        ctx.globalAlpha = alpha * (bi === 0 ? 1 : 0.7);
        ctx.lineWidth = bi === 0 ? 2.6 : 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.shadowColor = color; ctx.shadowBlur = 22; ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }, 'lightning');
  }
  function radialLightning(x, y, opts) {
    opts = opts || {};
    const n = opts.n || 5, len = opts.len || 130, color = opts.color || '#c9b8ff';
    const bolts = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const l = len * (0.65 + Math.random() * 0.5);
      bolts.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l]);
    }
    add(opts.dur || 320, (p) => {
      const alpha = (1 - p) * (0.6 + Math.random() * 0.4);
      ctx.globalCompositeOperation = 'lighter';
      bolts.forEach((b) => {
        const pts = zigPath(b[0], b[1], b[2], b[3], 5, 22);
        ctx.beginPath();
        pts.forEach((pt, idx) => { if (idx === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0] + (Math.random() - .5) * 8, pt[1] + (Math.random() - .5) * 8); });
        ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.shadowColor = color; ctx.shadowBlur = 20; ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }, 'lightning');
  }

  /* ─────────── 카드 궤적 (Trail streak) ─────────── */
  function trail(x1, y1, x2, y2, opts) {
    opts = opts || {};
    const color = opts.color || '#ffd479';
    const color2 = opts.color2 || '#9a7dff';
    const bend = opts.bend !== undefined ? opts.bend : -70;
    const mx = (x1 + x2) / 2 + (y2 - y1) * 0.18, my = (y1 + y2) / 2 + bend;
    const sparks = [];
    for (let i = 0; i < 16; i++) sparks.push({ t: Math.random(), off: (Math.random() - 0.5) * 26, s: 1 + Math.random() * 2.2, d: Math.random() * 0.4 });
    const qp = (t) => {
      const u = 1 - t;
      return [u * u * x1 + 2 * u * t * mx + t * t * x2, u * u * y1 + 2 * u * t * my + t * t * y2];
    };
    add(opts.dur || 340, (p) => {
      const e = easeOut(p, 2.2);
      ctx.globalCompositeOperation = 'lighter';
      const head = Math.min(1, e * 1.15);
      const tail = Math.max(0, e * 1.15 - 0.72);
      const steps = 18;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = tail + (head - tail) * (i / steps);
          const pt = qp(t);
          if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.strokeStyle = k === 0 ? '#ffffff' : (k === 1 ? color : color2);
        ctx.globalAlpha = (1 - p * 0.75) * (k === 0 ? 1 : 0.7);
        ctx.lineWidth = (k === 0 ? 5 : 11) * (1 - p * 0.5);
        ctx.lineCap = 'round'; ctx.shadowColor = color; ctx.shadowBlur = 22; ctx.stroke();
      }
      sparks.forEach((s) => {
        const t = Math.max(0, Math.min(1, s.t * e));
        const pt = qp(t);
        ctx.globalAlpha = (1 - p) * (1 - s.d);
        ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(pt[0] + s.off * (Math.random() - .5), pt[1] + s.off * (Math.random() - .5), s.s, 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'trail');
  }

  /* ─────────── 산산조각 (Shatter — 적 사망) ─────────── */
  function shatter(x, y, opts) {
    opts = opts || {};
    const pal = opts.colors || ['#ff8fa5', '#ff4062', '#ffd479', '#f4e8ff'];
    const R = opts.r || 150;
    const shards = [];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU, sp = 0.3 + Math.random() * 1.0;
      shards.push({
        a: a, sp: sp, w: 5 + Math.random() * 12, h: 4 + Math.random() * 9,
        rot: Math.random() * TAU, vr: (Math.random() - .5) * 10,
        c: pal[i % pal.length], d: Math.random() * 0.25, y0: (Math.random() - 0.5) * R * 0.6
      });
    }
    // 중심에서 퍼지는 빛무리
    add(opts.dur || 720, (p) => {
      const e = easeOut(p, 2);
      ctx.globalCompositeOperation = 'lighter';
      if (p < 0.4) {
        const a = (1 - p / 0.4) * 0.75;
        const rad = R * (0.2 + e * 0.8);
        const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,' + a + ')');
        gr.addColorStop(0.4, hexA(pal[1], a * 0.7));
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
      }
      shards.forEach((s) => {
        const t = Math.max(0, p - s.d) / (1 - s.d);
        if (t <= 0) return;
        const dist = R * s.sp * easeOut(t, 2.4);
        const px = x + Math.cos(s.a) * dist;
        const py = y + s.y0 * 0.5 + Math.sin(s.a) * dist * 0.8 + t * t * 60;
        ctx.save();
        ctx.translate(px, py); ctx.rotate(s.rot + s.vr * t);
        ctx.globalAlpha = Math.max(0, 1 - t * t);
        ctx.fillStyle = s.c; ctx.shadowColor = s.c; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(0, -s.h); ctx.lineTo(s.w, s.h * 0.6); ctx.lineTo(-s.w * 0.6, s.h);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    }, 'shatter');
  }

  /* ─────────── 피격 임팩트 (Impact) ─────────── */
  function impact(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#fff2d8';
    const big = !!opts.big;
    const R = opts.r || (big ? 90 : 48);
    const n = opts.n || (big ? 18 : 10);
    const spikes = [];
    for (let i = 0; i < n; i++) spikes.push({ a: Math.random() * TAU, l: 0.5 + Math.random() * 0.8, w: 1.5 + Math.random() * 2.2 });
    add(opts.dur || 320, (p) => {
      const e = easeOut(p, 2.4);
      ctx.globalCompositeOperation = 'lighter';
      if (p < 0.35) {
        const a = (1 - p / 0.35) * 0.9;
        const rad = R * 0.5 * (0.5 + e);
        ctx.fillStyle = hexA('#ffffff', a);
        ctx.shadowColor = color; ctx.shadowBlur = 30;
        ctx.beginPath(); ctx.arc(x, y, rad * 0.45, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 16;
      spikes.forEach((s) => {
        const r0 = R * 0.22 * (0.6 + e), r1 = R * s.l * (0.4 + e * 1.1);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(s.a) * r0, y + Math.sin(s.a) * r0);
        ctx.lineTo(x + Math.cos(s.a) * r1, y + Math.sin(s.a) * r1);
        ctx.globalAlpha = (1 - p) * 0.95;
        ctx.lineWidth = s.w * (1 - p * 0.6); ctx.lineCap = 'round'; ctx.stroke();
      });
      ctx.beginPath(); ctx.arc(x, y, R * (0.25 + e * 0.9), 0, TAU);
      ctx.globalAlpha = (1 - p) * 0.7; ctx.lineWidth = 3 * (1 - p) + 0.5; ctx.stroke();
      ctx.globalAlpha = 1;
    }, 'impact');
  }

  /* ─────────── 파티클 / 스파클 / 유물 섬광 ─────────── */
  function particles(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#ffd479';
    const n = opts.n || 26, R = opts.r || 150, dur = opts.dur || 650;
    const ps = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 0.25 + Math.random() * 0.95;
      ps.push({ a: a, sp: sp, s: 1.4 + Math.random() * 3.2, c: color, d: Math.random() * 0.2 });
    }
    add(dur, (p) => {
      const e = easeOut(p, 2.2);
      ctx.globalCompositeOperation = 'lighter';
      ps.forEach((pt) => {
        const t = Math.max(0, p - pt.d) / (1 - pt.d);
        if (t <= 0) return;
        const rr = R * pt.sp * e;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.fillStyle = pt.c; ctx.shadowColor = pt.c; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x + Math.cos(pt.a) * rr, y + Math.sin(pt.a) * rr - e * 20, pt.s * (1 - t * 0.5), 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'particles');
  }
  function sparkle(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#ffe9a8';
    const R = opts.r || 14;
    const n = opts.n || 4;
    const stars = [];
    for (let i = 0; i < n; i++) stars.push({ dx: (Math.random() - .5) * R * 2.4, dy: (Math.random() - .5) * R * 2.4, s: 2 + Math.random() * 3, d: Math.random() * 0.3 });
    add(opts.dur || 480, (p) => {
      ctx.globalCompositeOperation = 'lighter';
      stars.forEach((s) => {
        const t = Math.max(0, p - s.d) / (1 - s.d);
        if (t <= 0) return;
        const a = Math.sin(t * Math.PI) * 0.95;
        ctx.globalAlpha = a;
        ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(x + s.dx, y + s.dy - s.s * (1 - t * .3));
        ctx.lineTo(x + s.dx + s.s * .32, y + s.dy);
        ctx.lineTo(x + s.dx, y + s.dy + s.s * (1 - t * .3));
        ctx.lineTo(x + s.dx - s.s * .32, y + s.dy);
        ctx.closePath(); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'sparkle');
  }
  function shockwave(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#ffd479';
    const R = opts.r || 130;
    add(opts.dur || 420, (p) => {
      const e = easeOut(p, 2.6);
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath(); ctx.arc(x, y, R * e, 0, TAU);
      ctx.strokeStyle = color; ctx.globalAlpha = (1 - p) * 0.8;
      ctx.lineWidth = 6 * (1 - p) + 1; ctx.shadowColor = color; ctx.shadowBlur = 24; ctx.stroke();
      ctx.globalAlpha = 1;
    }, 'shockwave');
  }
  function relicFlare(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#ffd479';
    shockwave(x, y, { color: color, r: opts.r || 46, dur: 480 });
    sparkle(x, y, { color: color, r: 12, n: 5, dur: 560 });
    burst(x, y, { kind: 'holy', colors: ['#fffbe8', color, '#ffb638', '#ffffff'], r: 56, n: 12, rays: 8, dur: 520 });
  }
  /* 적 처치 시 남기는 잿가루 — shatter와 함께 */
  function embers(x, y, opts) {
    opts = opts || {};
    const color = opts.color || '#ff8fa5';
    const n = opts.n || 18, R = opts.r || 90;
    const ps = [];
    for (let i = 0; i < n; i++) ps.push({ x: (Math.random() - .5) * R, v: 20 + Math.random() * 60, s: 1.4 + Math.random() * 2.4, d: Math.random() * .3 });
    add(opts.dur || 900, (p) => {
      ctx.globalCompositeOperation = 'lighter';
      ps.forEach((pt) => {
        const t = Math.max(0, p - pt.d) / (1 - pt.d);
        if (t <= 0) return;
        ctx.globalAlpha = Math.max(0, 1 - t) * 0.9;
        ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(x + pt.x + Math.sin(t * 6 + pt.x) * 8, y - pt.v * t - (Math.random() - .5) * 4, pt.s * (1 - t * .5), 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }, 'embers');
  }

  root.VFX = {
    init: init, resize: resize,
    slash: slash, burst: burst, shield: shield, magicCircle: magicCircle,
    lightning: lightning, radialLightning: radialLightning, trail: trail,
    shatter: shatter, impact: impact, particles: particles, sparkle: sparkle,
    shockwave: shockwave, relicFlare: relicFlare, embers: embers, hold: hold,
    PALETTES: PALETTES,
    active: function () { return fx.length; },
    spawnedCount: function () { return spawned; },
    pause: function () { paused = true; },
    resume: function () { if (paused) { paused = false; if (fx.length && !raf) raf = requestAnimationFrame(loop); } },
    clear: function () { fx.length = 0; if (ctx) ctx.clearRect(0, 0, W, H); }
  };
})(window);
