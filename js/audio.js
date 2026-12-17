/* 오브 크래프터 — 사운드 엔진 (js/audio.js)
 *  · BGM  : assets/audio/*.mp3 (HTMLAudioElement 루프 · 크로스페이드)
 *  · SFX  : WebAudio API 실시간 합성 (네트워크·파일 0 → 0ms 지연)
 *  · 첫 사용자 제스처 이후에만 소리를 낸다(브라우저 자동재생 정책).
 */
(function (root) {
  'use strict';

  const PREF_KEY = 'orbcrafter.audio.v2';
  const TRACKS = {
    battle: 'assets/audio/battle.mp3',
    boss: 'assets/audio/boss.mp3'
  };

  const S = {
    ctx: null,
    master: null,
    comp: null,
    unlocked: false,
    muted: false,
    volume: 0.75,
    musicVol: 0.55,
    current: null,
    el: null,
    fading: null
  };

  /* ── 설정 복원 ── */
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    if (typeof p.muted === 'boolean') S.muted = p.muted;
    if (typeof p.volume === 'number') S.volume = Math.min(1, Math.max(0, p.volume));
  } catch (e) {}
  function savePref() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ muted: S.muted, volume: S.volume })); } catch (e) {}
  }

  /* ── WebAudio 초기화 ── */
  function ensureCtx() {
    if (S.ctx) {
      if (S.ctx.state === 'suspended') { try { S.ctx.resume(); } catch (e) {} }
      return S.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      S.ctx = new AC();
      S.master = S.ctx.createGain();
      S.master.gain.value = S.muted ? 0 : 1;
      // 과하지 않은 리미터 — 효과음이 겹쳐도 찢어지지 않게
      S.comp = S.ctx.createDynamicsCompressor();
      S.comp.threshold.value = -16;
      S.comp.knee.value = 22;
      S.comp.ratio.value = 5;
      S.comp.attack.value = 0.003;
      S.comp.release.value = 0.22;
      S.master.connect(S.comp);
      S.comp.connect(S.ctx.destination);
    } catch (e) { S.ctx = null; }
    return S.ctx;
  }

  function unlock() {
    if (S.unlocked) { ensureCtx(); return; }
    S.unlocked = true;
    ensureCtx();
    if (S.current) playTrack(S.current, 0);
  }

  /* ── 합성 헬퍼 ── */
  function noise(dur) {
    const ctx = S.ctx;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  function tone(o) {
    const ctx = S.ctx;
    const t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.dur || 0.2));
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter;
      f.frequency.setValueAtTime(o.fc || 1200, t0);
      if (o.fc1) f.frequency.exponentialRampToValueAtTime(o.fc1, t0 + (o.dur || 0.2));
      f.Q.value = o.q == null ? 1 : o.q;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(S.master);
    const peak = o.peak == null ? 0.2 : o.peak;
    const a = o.a == null ? 0.004 : o.a;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.2));
    osc.start(t0);
    osc.stop(t0 + (o.dur || 0.2) + 0.02);
  }

  function burst(o) {
    const ctx = S.ctx;
    const t0 = ctx.currentTime + (o.delay || 0);
    const src = noise(o.dur || 0.15);
    const f = ctx.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.setValueAtTime(o.fc || 1200, t0);
    if (o.fc1) f.frequency.exponentialRampToValueAtTime(o.fc1, t0 + (o.dur || 0.15));
    f.Q.value = o.q == null ? 1.2 : o.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.peak == null ? 0.3 : o.peak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
    src.connect(f); f.connect(g); g.connect(S.master);
    src.start(t0); src.stop(t0 + (o.dur || 0.15) + 0.02);
  }

  /* ── 효과음 정의 ── */
  const SFX = {
    click: () => tone({ type: 'triangle', f0: 880, f1: 660, dur: 0.06, peak: 0.09 }),
    hover: () => tone({ type: 'sine', f0: 1320, dur: 0.04, peak: 0.035 }),
    draw: () => { burst({ fc: 2600, fc1: 700, dur: 0.18, peak: 0.16, q: 0.8 }); tone({ type: 'sine', f0: 520, f1: 900, dur: 0.12, peak: 0.05 }); },
    play: () => { burst({ fc: 1400, fc1: 420, dur: 0.16, peak: 0.14, filter: 'lowpass' }); tone({ type: 'sawtooth', f0: 300, f1: 560, dur: 0.16, peak: 0.07, filter: 'lowpass', fc: 1800 }); },
    hit: () => { tone({ type: 'sine', f0: 168, f1: 62, dur: 0.2, peak: 0.32 }); burst({ fc: 1100, fc1: 260, dur: 0.14, peak: 0.24, filter: 'lowpass' }); },
    crit: () => { tone({ type: 'sine', f0: 150, f1: 54, dur: 0.28, peak: 0.38 }); burst({ fc: 1800, fc1: 320, dur: 0.2, peak: 0.3, filter: 'lowpass' }); tone({ type: 'square', f0: 1450, f1: 900, dur: 0.16, peak: 0.09, delay: 0.02, filter: 'bandpass', fc: 2000, q: 3 }); },
    block: () => { tone({ type: 'square', f0: 420, f1: 300, dur: 0.11, peak: 0.11, filter: 'bandpass', fc: 1400, q: 2 }); burst({ fc: 3200, fc1: 1200, dur: 0.1, peak: 0.14, q: 2 }); },
    heal: () => { [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.26, peak: 0.09, delay: i * 0.06 })); },
    status: () => tone({ type: 'triangle', f0: 620, f1: 760, dur: 0.12, peak: 0.07 }),
    turn: () => { burst({ fc: 240, fc1: 1200, dur: 0.26, peak: 0.1, filter: 'lowpass' }); tone({ type: 'sine', f0: 110, f1: 220, dur: 0.28, peak: 0.1 }); },
    orb: () => {
      tone({ type: 'sawtooth', f0: 1700, f1: 140, dur: 0.26, peak: 0.14, filter: 'bandpass', fc: 2200, fc1: 700, q: 4 });
      burst({ fc: 5200, fc1: 900, dur: 0.24, peak: 0.13, q: 2 });
      tone({ type: 'square', f0: 980, f1: 60, dur: 0.2, peak: 0.06, delay: 0.04 });
    },
    craftOk: () => { [392, 523, 659, 880].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, peak: 0.08, delay: i * 0.07 })); },
    jackpot: () => {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.34, peak: 0.075, delay: i * 0.085, filter: 'lowpass', fc: 3600 }));
      burst({ fc: 6000, fc1: 2200, dur: 1.1, peak: 0.08, q: 0.7, delay: 0.2 });
      tone({ type: 'sawtooth', f0: 130, f1: 65, dur: 1.0, peak: 0.1, filter: 'lowpass', fc: 700 });
    },
    fanfare: () => {
      const seq = [[392, 0], [523, 0.13], [659, 0.26], [784, 0.42], [1046, 0.58]];
      seq.forEach(([f, d]) => {
        tone({ type: 'sawtooth', f0: f, dur: 0.62, peak: 0.075, delay: d, filter: 'lowpass', fc: 2600 });
        tone({ type: 'triangle', f0: f * 2, dur: 0.4, peak: 0.05, delay: d });
      });
      [196, 261, 329].forEach((f) => tone({ type: 'sine', f0: f, dur: 1.3, peak: 0.09, delay: 0.58 }));
      burst({ fc: 7000, fc1: 3000, dur: 1.4, peak: 0.06, q: 0.6, delay: 0.6 });
    },
    lose: () => {
      tone({ type: 'sawtooth', f0: 220, f1: 62, dur: 1.2, peak: 0.14, filter: 'lowpass', fc: 1400, fc1: 300 });
      burst({ fc: 700, fc1: 120, dur: 1.0, peak: 0.1, filter: 'lowpass' });
    },
    coin: () => { tone({ type: 'square', f0: 1180, dur: 0.07, peak: 0.08, filter: 'bandpass', fc: 1800, q: 2 }); tone({ type: 'square', f0: 1760, dur: 0.09, peak: 0.06, delay: 0.05 }); },
    relic: () => { [784, 988, 1318].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.22, peak: 0.055, delay: i * 0.05 })); burst({ fc: 5200, fc1: 2400, dur: 0.18, peak: 0.05, q: 1.2 }); },
    relicGet: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.42, peak: 0.09, delay: i * 0.075 })); burst({ fc: 6400, fc1: 2800, dur: 0.9, peak: 0.06, q: 0.7, delay: 0.15 }); },
    shatter: () => { burst({ fc: 4200, fc1: 500, dur: 0.34, peak: 0.22, q: 0.6 }); tone({ type: 'sawtooth', f0: 520, f1: 70, dur: 0.3, peak: 0.1, filter: 'lowpass', fc: 1600 }); },
    whoosh: () => { burst({ fc: 500, fc1: 2600, dur: 0.2, peak: 0.1, filter: 'bandpass', fc: 1800, q: 1.2 }); },
    boss: () => {
      tone({ type: 'sawtooth', f0: 58, f1: 42, dur: 1.6, peak: 0.24, filter: 'lowpass', fc: 420 });
      [110, 165, 220].forEach((f) => tone({ type: 'sine', f0: f, dur: 1.5, peak: 0.08, delay: 0.1 }));
      burst({ fc: 900, fc1: 180, dur: 1.4, peak: 0.16, filter: 'lowpass' });
    }
  };

  function sfx(name) {
    if (S.muted) return;
    if (!S.unlocked) return;
    if (!ensureCtx()) return;
    const fn = SFX[name];
    if (!fn) return;
    S.sfxCount = (S.sfxCount || 0) + 1;
    try { fn(); } catch (e) {}
  }

  /* ── BGM ── */
  function fadeTo(el, target, ms, cb) {
    if (!el) return;
    const t0 = performance.now();
    const from = el.volume;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else if (cb) cb();
    };
    requestAnimationFrame(step);
  }

  function playTrack(name, fadeMs) {
    const src = TRACKS[name];
    if (!src) return;
    if (!S.el) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('aria-hidden', 'true');
      S.el = el;
    }
    const el = S.el;
    if (el.dataset.track === name && !el.paused) return;
    const target = S.muted ? 0 : S.volume * S.musicVol;
    const swap = () => {
      el.src = src;
      el.dataset.track = name;
      el.volume = 0;
      const p = el.play();
      if (p && p.catch) p.catch(() => {});
      fadeTo(el, target, fadeMs == null ? 900 : fadeMs);
    };
    if (el.dataset.track && !el.paused && fadeMs !== 0) {
      fadeTo(el, 0, 320, swap);
    } else swap();
  }

  function music(name) {
    S.current = name;
    if (!name) { if (S.el) fadeTo(S.el, 0, 400, () => { if (S.el) S.el.pause(); }); return; }
    if (!S.unlocked) return; // 첫 제스처 뒤 unlock()이 재생
    playTrack(name);
  }

  function applyVolume() {
    if (S.master) S.master.gain.value = S.muted ? 0 : 1;
    if (S.el) S.el.volume = S.muted ? 0 : S.volume * S.musicVol;
  }

  function setMuted(v) { S.muted = !!v; savePref(); applyVolume(); syncUI(); }
  function toggleMute() { setMuted(!S.muted); return S.muted; }
  function setVolume(v) { S.volume = Math.min(1, Math.max(0, v)); savePref(); applyVolume(); syncUI(); }

  /* ── UI (버튼 · 볼륨 패널) ── */
  function syncUI() {
    document.querySelectorAll('[data-audio-toggle]').forEach((b) => {
      b.classList.toggle('muted', S.muted);
      b.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
      b.title = S.muted ? '소리 켜기' : '소리 끄기 (클릭) · 볼륨 조절';
      const ic = b.querySelector('.au-ic');
      if (ic) ic.textContent = S.muted ? '🔇' : S.volume < 0.34 ? '🔉' : '🔊';
    });
    const r = document.getElementById('volRange');
    if (r && Math.abs(parseFloat(r.value) - S.volume) > 0.001) r.value = String(S.volume);
  }

  let panel = null;
  function buildPanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'audioPanel';
    panel.className = 'hidden';
    panel.innerHTML =
      '<div class="ap-row"><span>볼륨</span><input id="volRange" type="range" min="0" max="100" step="1" aria-label="볼륨"></div>' +
      '<div class="ap-row ap-btns"><button type="button" id="apMute">음소거</button><button type="button" id="apClose">닫기</button></div>' +
      '<p class="ap-note">BGM · 효과음 On/Off</p>';
    document.body.appendChild(panel);
    panel.querySelector('#volRange').addEventListener('input', (e) => {
      setVolume(parseInt(e.target.value, 10) / 100);
      if (S.muted) setMuted(false);
      sfx('hover');
    });
    panel.querySelector('#apMute').addEventListener('click', () => { toggleMute(); sfx('click'); });
    panel.querySelector('#apClose').addEventListener('click', () => closePanel());
    return panel;
  }
  function openPanel(anchor) {
    buildPanel();
    panel.classList.remove('hidden');
    const r = anchor.getBoundingClientRect();
    const w = 216;
    let left = Math.min(window.innerWidth - w - 10, Math.max(10, r.right - w));
    panel.style.left = left + 'px';
    panel.style.top = Math.min(window.innerHeight - 140, r.bottom + 8) + 'px';
    panel.querySelector('#volRange').value = String(S.volume);
    panel.querySelector('#apMute').textContent = S.muted ? '음소거 해제' : '음소거';
    sfx('click');
  }
  function closePanel() { if (panel) panel.classList.add('hidden'); }

  function mount() {
    document.querySelectorAll('[data-audio-toggle]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        unlock();
        openPanel(b);
      });
      b.addEventListener('dblclick', (e) => { e.preventDefault(); toggleMute(); });
    });
    document.addEventListener('pointerdown', (e) => {
      if (panel && !panel.classList.contains('hidden') && !panel.contains(e.target) && !e.target.closest('[data-audio-toggle]')) closePanel();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panel && !panel.classList.contains('hidden')) closePanel();
      if (e.key.toLowerCase() === 'm' && !e.target.closest('input,textarea')) toggleMute();
    });
    syncUI();
  }

  /* 첫 사용자 제스처 → 오디오 잠금 해제 */
  function firstGesture() {
    unlock();
    if (S.current) playTrack(S.current);
    window.removeEventListener('pointerdown', firstGesture, true);
    window.removeEventListener('keydown', firstGesture, true);
  }
  window.addEventListener('pointerdown', firstGesture, true);
  window.addEventListener('keydown', firstGesture, true);

  root.OGAudio = {
    unlock, sfx, music, mount, syncUI,
    toggleMute, setMuted, setVolume,
    get muted() { return S.muted; },
    get volume() { return S.volume; },
    get state() {
      return {
        unlocked: S.unlocked, muted: S.muted, volume: S.volume, track: S.current,
        playing: !!(S.el && !S.el.paused), time: S.el ? Math.round(S.el.currentTime * 10) / 10 : 0,
        src: S.el ? S.el.dataset.track : null, ctx: S.ctx ? S.ctx.state : null,
        sfxCount: S.sfxCount || 0
      };
    },
    openPanel, closePanel
  };
})(window);
