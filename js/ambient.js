/* 오브 크래프터 — 아레나 앰비언트 레이어 (v3.0)
 * 배경·캐릭터·전경이 같은 공기 속에 있는 느낌을 만드는 캔버스 배경 레이어.
 * 부유하는 불씨(ember) · 먼지(dust) · 안개 입자(mote)를 유닛 뒤에서 천천히 흘린다.
 * DOM/엔진 의존 없음. 전투 화면에서만 돌고, 보스전에서는 붉은 심연 톤으로 바뀐다. */
(function (root) {
  'use strict';

  const PRESETS = {
    wall: { ember: ['#ffb066', '#ffd7a0', '#ff8a4c', '#c9a8ff'], dust: ['#9fb6e8', '#c8d4ff'], mote: '#8f7bd8', up: 1 },
    boss: { ember: ['#ff4d63', '#ff9a76', '#ffd479', '#ff7b90'], dust: ['#ff9fb0', '#e0b6ff'], mote: '#ff3b5c', up: 1.25 },
    abyss: { ember: ['#ff3b5c', '#c86bff', '#ffd479', '#8a6bff'], dust: ['#b98cff', '#ff9fb0'], mote: '#7a2bff', up: 1.1 }
  };

  let cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  let raf = 0, running = false, last = 0;
  let mood = { tier: 'wall', accent: null, scale: 1 };
  let ps = [];
  const sprites = {};

  function glowSprite(color) {
    if (sprites[color]) return sprites[color];
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const c = s.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, hexA(color, 1));
    g.addColorStop(0.25, hexA(color, 0.62));
    g.addColorStop(0.62, hexA(color, 0.16));
    g.addColorStop(1, hexA(color, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    sprites[color] = s;
    return s;
  }
  function hexA(hex, a) {
    if (!hex) return 'rgba(255,255,255,' + a + ')';
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function palette() {
    const p = PRESETS[mood.tier] || PRESETS.wall;
    const ember = p.ember.slice();
    if (mood.accent) ember.push(mood.accent);
    return { ember: ember, dust: p.dust, mote: p.mote, up: p.up };
  }

  function makeParticle(seed) {
    const pal = palette();
    const r = Math.random();
    const kind = r < 0.7 ? 'ember' : (r < 0.92 ? 'dust' : 'mote');
    const mobile = W < 560;
    const sizeK = (mobile ? 0.85 : 1) * mood.scale;
    let p;
    if (kind === 'ember') {
      p = {
        kind: 'ember', x: Math.random() * W, y: H * (0.32 + Math.random() * 0.72),
        r: (1.1 + Math.random() * 2.4) * sizeK, vy: -(9 + Math.random() * 26) * pal.up,
        sway: 5 + Math.random() * 20, swaySp: 0.25 + Math.random() * 0.7, phase: Math.random() * 6.28,
        life: 3.2 + Math.random() * 5, age: Math.random() * 4,
        color: pal.ember[(Math.random() * pal.ember.length) | 0], tw: 0.85 + Math.random() * 2.4
      };
    } else if (kind === 'dust') {
      p = {
        kind: 'dust', x: Math.random() * W, y: H * (0.2 + Math.random() * 0.8),
        r: (1.1 + Math.random() * 2.6) * sizeK, vy: -(2 + Math.random() * 8), vx: (Math.random() - 0.5) * 9,
        sway: 6 + Math.random() * 16, swaySp: 0.1 + Math.random() * 0.3, phase: Math.random() * 6.28,
        life: 8 + Math.random() * 10, age: Math.random() * 9,
        color: pal.dust[(Math.random() * pal.dust.length) | 0], tw: 0.22 + Math.random() * 0.4
      };
    } else {
      p = {
        kind: 'mote', x: Math.random() * W, y: H * (0.45 + Math.random() * 0.55),
        r: (18 + Math.random() * 34) * sizeK, vy: -(1.5 + Math.random() * 5), vx: (Math.random() - 0.5) * 4,
        sway: 10 + Math.random() * 26, swaySp: 0.08 + Math.random() * 0.2, phase: Math.random() * 6.28,
        life: 9 + Math.random() * 9, age: Math.random() * 6,
        color: pal.mote, tw: 0.035 + Math.random() * 0.05
      };
    }
    p.seedDelay = seed ? Math.random() * 2 : 0;
    return p;
  }

  function targetCount() {
    const area = (W * H) / (1280 * 720);
    const base = W < 560 ? 30 : 54;
    return Math.max(14, Math.round(base * Math.min(1.35, Math.max(0.7, area))));
  }

  function reseed() {
    ps = [];
    const n = targetCount();
    for (let i = 0; i < n; i++) ps.push(makeParticle(true));
  }

  function resize() {
    if (!cv) return;
    dpr = Math.min(1.6, root.devicePixelRatio || 1);
    const box = cv.parentElement ? cv.parentElement.getBoundingClientRect() : null;
    W = Math.max(1, Math.round(box ? box.width : root.innerWidth));
    H = Math.max(1, Math.round(box ? box.height : root.innerHeight));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    reseed();
    if (!running) drawAt(performance.now(), 0);
  }

  function init(canvas) {
    cv = canvas;
    if (!cv || !cv.getContext) return;
    ctx = cv.getContext('2d');
    resize();
    root.addEventListener('resize', resize);
  }

  function setMood(m) {
    const next = Object.assign({}, mood, m || {});
    const changed = next.tier !== mood.tier || next.accent !== mood.accent;
    mood = next;
    if (changed) {
      /* 새 공기로 갈아끼울 때 기존 입자는 살짝 위로 흩어지게 */
      ps.forEach((p) => { p.age += 1.2; });
      for (let i = 0; i < 12; i++) if (ps.length < targetCount() + 8) ps.push(makeParticle(false));
    }
    if (!running) drawAt(performance.now(), 0);
  }

  /** 보스 등장·페이즈 전환처럼 한 번 크게 이펙트를 뿌릴 때 */
  function surge(n) {
    const k = n || 22;
    for (let i = 0; i < k; i++) {
      const p = makeParticle(false);
      p.kind = 'ember';
      p.y = H * (0.72 + Math.random() * 0.28);
      p.x = W * (0.15 + Math.random() * 0.7);
      p.vy = -(40 + Math.random() * 90);
      p.r = 1.2 + Math.random() * 2.2;
      p.age = 0; p.life = 1.6 + Math.random() * 2.4;
      ps.push(p);
    }
  }

  function step(dt, now) {
    const pal = palette();
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      if (p.age > p.life || p.y < -80) {
        ps.splice(i, 1);
        if (ps.length < targetCount()) ps.push(makeParticle(false));
        continue;
      }
      p.y += p.vy * dt;
      p.x += (p.vx || 0) * dt + Math.sin(now * 0.001 * p.swaySp + p.phase) * p.sway * dt;
      if (p.x < -40) p.x = W + 30;
      if (p.x > W + 40) p.x = -30;
      if (p.kind !== 'ember' && p.y < -40) p.y = H + 30;
    }
    while (ps.length < 8) ps.push(makeParticle(false));
    void pal;
  }

  function drawAt(now, dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const pal = palette();
    ctx.globalCompositeOperation = 'lighter';
    /* 뒤 → 앞: mote(안개) → dust(먼지) → ember(불씨) */
    for (let k = 0; k < 3; k++) {
      const kind = k === 0 ? 'mote' : k === 1 ? 'dust' : 'ember';
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.kind !== kind) continue;
        const lifeK = Math.min(1, Math.min(p.age, p.life - p.age) * 2.2);
        if (lifeK <= 0) continue;
        const flick = kind === 'ember' ? (0.62 + 0.38 * Math.sin(now * 0.001 * p.tw + p.phase)) : 1;
        const a = Math.min(1, p.tw * flick * lifeK);
        if (a <= 0.004) continue;
        const spr = glowSprite(p.color);
        const size = p.r * 6;
        ctx.globalAlpha = a;
        ctx.drawImage(spr, p.x - size / 2, p.y - size / 2, size, size);
        if (kind === 'ember') {
          /* 불씨 심지 — 작고 밝은 점 */
          ctx.globalAlpha = Math.min(1, a * 1.25);
          ctx.fillStyle = pal.ember[0];
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.r * 0.42), 0, 6.2832);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    void dt;
  }

  function loop(now) {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!document.hidden) {
      step(dt, now);
      drawAt(now, dt);
    }
    raf = root.requestAnimationFrame(loop);
  }

  function start() {
    if (!ctx) return;
    /* v5.0 성능 모드(저사양): 배경 앰비언트 입자 비활성화 */
    if (root.OG_PERF_LOW) { stop(); return; }
    /* 전투 화면이 처음 열릴 때는 부모 박스가 0이었을 수 있으니 크기를 다시 잡는다 */
    const box = cv && cv.parentElement ? cv.parentElement.getBoundingClientRect() : null;
    if (box && (Math.abs(box.width - W) > 2 || Math.abs(box.height - H) > 2)) resize();
    if (running) return;
    running = true;
    last = performance.now();
    if (!ps.length) reseed();
    raf = root.requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    if (raf) { root.cancelAnimationFrame(raf); raf = 0; }
    if (ctx) ctx.clearRect(0, 0, W, H);
  }

  root.Ambient = {
    init: init, resize: resize, setMood: setMood, surge: surge, start: start, stop: stop,
    count: function () { return ps.length; },
    active: function () { return running; },
    mood: function () { return Object.assign({}, mood); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
