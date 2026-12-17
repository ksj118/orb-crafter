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

  /* ── 구역별 BGM 변주 (음정·템포 미세 조정) — 같은 트랙도 구역마다 다르게 들린다 ── */
  const ZONE_RATE = { wall: 1.0, chapel: 0.96, frost: 0.92, forge: 1.06, venom: 0.94, abyss: 0.98, gold: 1.03, void: 0.9 };
  let zoneNow = 'wall';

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
    fading: null,
    synth: null,
    synthTimer: 0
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

  /* ── 합성 BGM (타이틀·엔딩) — 파일 없이 WebAudio 패드/드론 ── */
  const CHORDS = {
    title: [[130.81, 196.0, 261.63], [146.83, 220.0, 293.66], [110.0, 164.81, 246.94], [123.47, 185.0, 277.18]],
    ending: [[174.61, 261.63, 349.23], [196.0, 293.66, 392.0], [220.0, 329.63, 440.0], [164.81, 246.94, 329.63]],
    map: [[98.0, 146.83, 196.0], [110.0, 164.81, 220.0], [87.31, 130.81, 174.61]],
    defeat: [[110.0, 138.59, 164.81], [98.0, 123.47, 146.83]]
  };
  function padNote(f, dur, peak, type) {
    tone({ type: type || 'sine', f0: f, f1: f * 1.002, dur: dur, peak: peak, a: Math.min(1.4, dur * 0.3), filter: 'lowpass', fc: 1400, q: 0.6 });
    tone({ type: 'triangle', f0: f * 1.005, dur: dur * 0.9, peak: peak * 0.5, a: Math.min(1.2, dur * 0.3), delay: 0.06 });
  }
  function stopSynth() {
    if (S.synthTimer) { clearInterval(S.synthTimer); S.synthTimer = 0; }
    S.synth = null;
  }
  function startSynth(name) {
    if (!ensureCtx()) return;
    stopSynth();
    S.synth = name;
    const chords = CHORDS[name] || CHORDS.title;
    let i = 0;
    const play = () => {
      if (S.synth !== name || S.muted) return;
      const ch = chords[i % chords.length];
      ch.forEach((f, k) => padNote(f, 7.2, 0.028 - k * 0.004, k === 0 ? 'sine' : 'sine'));
      tone({ type: 'sine', f0: ch[0] / 2, dur: 7.4, peak: 0.03, a: 1.6, filter: 'lowpass', fc: 300 });
      if (name === 'ending') [ch[2] * 2, ch[1] * 2.5].forEach((f, j) => tone({ type: 'sine', f0: f, dur: 2.4, peak: 0.022, delay: 1.4 + j * 0.8 }));
      if (name === 'title') tone({ type: 'triangle', f0: ch[2] * 1.5, dur: 1.8, peak: 0.018, delay: 2.2 });
      i++;
    };
    play();
    S.synthTimer = setInterval(play, 7000);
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
    },
    /* ── v6.0 타격·전술·QTE 다층 효과음 ── */
    heavyHit: () => {
      tone({ type: 'sine', f0: 96, f1: 38, dur: 0.34, peak: 0.42 });
      tone({ type: 'sawtooth', f0: 62, f1: 30, dur: 0.3, peak: 0.16, filter: 'lowpass', fc: 260 });
      burst({ fc: 900, fc1: 180, dur: 0.2, peak: 0.26, filter: 'lowpass' });
      burst({ fc: 4200, fc1: 900, dur: 0.1, peak: 0.14, q: 1.4 });
    },
    metalSlash: () => {
      burst({ fc: 5200, fc1: 1200, dur: 0.16, peak: 0.16, q: 2.6 });
      tone({ type: 'sawtooth', f0: 2400, f1: 480, dur: 0.18, peak: 0.08, filter: 'bandpass', fc: 3200, q: 3 });
    },
    shellCrack: () => {
      burst({ fc: 2600, fc1: 420, dur: 0.2, peak: 0.2, q: 1.2 });
      tone({ type: 'square', f0: 720, f1: 120, dur: 0.16, peak: 0.07, filter: 'bandpass', fc: 1600, q: 2 });
    },
    orbShatter: () => {
      burst({ fc: 6800, fc1: 1400, dur: 0.32, peak: 0.16, q: 1.2 });
      [1800, 2400, 3100].forEach((f, i) => tone({ type: 'sine', f0: f, f1: f * 0.6, dur: 0.28, peak: 0.05, delay: i * 0.04 }));
    },
    heatUp: () => { burst({ fc: 600, fc1: 3400, dur: 0.26, peak: 0.1, filter: 'bandpass', q: 1.1 }); tone({ type: 'sawtooth', f0: 180, f1: 420, dur: 0.2, peak: 0.05, filter: 'lowpass', fc: 1200 }); },
    coolDown: () => { burst({ fc: 3200, fc1: 400, dur: 0.34, peak: 0.12, filter: 'lowpass' }); tone({ type: 'sine', f0: 900, f1: 300, dur: 0.3, peak: 0.05 }); },
    reload: () => { tone({ type: 'square', f0: 220, f1: 160, dur: 0.06, peak: 0.1, filter: 'bandpass', fc: 900, q: 2 }); burst({ fc: 1800, fc1: 700, dur: 0.08, peak: 0.12, q: 2, delay: 0.06 }); },
    gunshot: () => { tone({ type: 'sine', f0: 150, f1: 40, dur: 0.18, peak: 0.34 }); burst({ fc: 3200, fc1: 300, dur: 0.14, peak: 0.28, filter: 'lowpass' }); burst({ fc: 7000, fc1: 2000, dur: 0.07, peak: 0.12, q: 1.6 }); },
    bloodGush: () => { tone({ type: 'sine', f0: 320, f1: 90, dur: 0.26, peak: 0.16 }); burst({ fc: 1200, fc1: 260, dur: 0.24, peak: 0.14, filter: 'lowpass' }); },
    counter: () => { tone({ type: 'square', f0: 520, f1: 180, dur: 0.14, peak: 0.14, filter: 'bandpass', fc: 1200, q: 2 }); burst({ fc: 2600, fc1: 600, dur: 0.14, peak: 0.18, q: 1.4 }); },
    awaken: () => {
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.5, peak: 0.06, delay: i * 0.055 }));
      burst({ fc: 7000, fc1: 2600, dur: 0.9, peak: 0.05, q: 0.7, delay: 0.1 });
    },
    forgeHit: () => { tone({ type: 'square', f0: 340, f1: 120, dur: 0.12, peak: 0.16, filter: 'bandpass', fc: 900, q: 3 }); burst({ fc: 4800, fc1: 900, dur: 0.16, peak: 0.14, q: 2.4 }); },
    qteStart: () => { tone({ type: 'sawtooth', f0: 220, f1: 660, dur: 0.22, peak: 0.09, filter: 'bandpass', fc: 1400, q: 2 }); burst({ fc: 900, fc1: 3200, dur: 0.2, peak: 0.08 }); },
    qteSlash: () => { burst({ fc: 4200, fc1: 1400, dur: 0.12, peak: 0.1, q: 2 }); },
    qtePerfect: () => {
      [784, 1046, 1318, 1568].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.4, peak: 0.07, delay: i * 0.05 }));
      burst({ fc: 6800, fc1: 2400, dur: 0.5, peak: 0.07, q: 0.8 });
    },
    qteFail: () => { tone({ type: 'sawtooth', f0: 300, f1: 90, dur: 0.3, peak: 0.12, filter: 'lowpass', fc: 900 }); },
    /* ── v6.1 QTE 손맛 — 베기·빗나감·별자리 완성 ── */
    qteCut: () => {
      burst({ fc: 6400, fc1: 900, dur: 0.14, peak: 0.2, q: 1.8 });
      tone({ type: 'sawtooth', f0: 1900, f1: 320, dur: 0.2, peak: 0.1, filter: 'bandpass', fc: 2800, q: 2.4 });
      tone({ type: 'sine', f0: 124, f1: 44, dur: 0.26, peak: 0.24 });
    },
    qteWhiff: () => {
      burst({ fc: 1100, fc1: 240, dur: 0.18, peak: 0.1, filter: 'lowpass' });
      tone({ type: 'sine', f0: 240, f1: 120, dur: 0.2, peak: 0.09 });
    },
    runeComplete: () => {
      [523, 659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.7, peak: 0.055, delay: i * 0.045 }));
      burst({ fc: 7600, fc1: 2600, dur: 0.9, peak: 0.06, q: 0.6, delay: 0.05 });
    },
    runeStart: () => { [392, 494, 587].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.5, peak: 0.05, delay: i * 0.08 })); },
    aimStart: () => { tone({ type: 'square', f0: 880, f1: 440, dur: 0.1, peak: 0.06, filter: 'bandpass', fc: 1800, q: 3 }); },
    runeNote1: () => tone({ type: 'sine', f0: 523, dur: 0.3, peak: 0.06 }),
    runeNote2: () => tone({ type: 'sine', f0: 587, dur: 0.3, peak: 0.06 }),
    runeNote3: () => tone({ type: 'sine', f0: 659, dur: 0.3, peak: 0.06 }),
    runeNote4: () => tone({ type: 'sine', f0: 784, dur: 0.3, peak: 0.06 }),
    runeNote5: () => tone({ type: 'sine', f0: 880, dur: 0.3, peak: 0.06 }),
    runeNote6: () => tone({ type: 'sine', f0: 1046, dur: 0.34, peak: 0.06 }),
    qteAim1: () => { tone({ type: 'square', f0: 1200, dur: 0.06, peak: 0.07, filter: 'bandpass', fc: 2200, q: 3 }); burst({ fc: 3600, fc1: 1200, dur: 0.08, peak: 0.08, q: 2 }); },
    qteAim2: () => { tone({ type: 'square', f0: 1400, dur: 0.06, peak: 0.07, filter: 'bandpass', fc: 2400, q: 3 }); },
    qteAim3: () => { tone({ type: 'square', f0: 1600, dur: 0.06, peak: 0.07, filter: 'bandpass', fc: 2600, q: 3 }); },
    qteAim4: () => { tone({ type: 'square', f0: 1900, dur: 0.08, peak: 0.08, filter: 'bandpass', fc: 2800, q: 3 }); },
    chain1: () => tone({ type: 'triangle', f0: 392, dur: 0.12, peak: 0.05 }),
    chain2: () => { tone({ type: 'triangle', f0: 494, dur: 0.14, peak: 0.06 }); tone({ type: 'sine', f0: 988, dur: 0.16, peak: 0.03, delay: 0.02 }); },
    chain3: () => { [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.26, peak: 0.06, delay: i * 0.04 })); }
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
    if (!src) { if (S.el && !S.el.paused) fadeTo(S.el, 0, 320, () => { if (S.el) S.el.pause(); }); startSynth(name); return; }
    stopSynth();
    if (!S.el) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('aria-hidden', 'true');
      S.el = el;
    }
    const el = S.el;
    if (el.dataset.track === name && !el.paused) { el.playbackRate = ZONE_RATE[zoneNow] || 1; return; }
    const target = S.muted ? 0 : S.volume * S.musicVol;
    const swap = () => {
      el.src = src;
      el.dataset.track = name;
      el.volume = 0;
      el.playbackRate = ZONE_RATE[zoneNow] || 1;
      const p = el.play();
      if (p && p.catch) p.catch(() => {});
      fadeTo(el, target, fadeMs == null ? 900 : fadeMs);
    };
    if (el.dataset.track && !el.paused && fadeMs !== 0) fadeTo(el, 0, 320, swap);
    else swap();
  }

  /* 구역 테마 → BGM 변주 (템포·음정) */
  function zone(id) {
    zoneNow = id || 'wall';
    if (S.el) S.el.playbackRate = ZONE_RATE[zoneNow] || 1;
  }

  function music(name) {
    S.current = name;
    if (!name) { stopSynth(); if (S.el) fadeTo(S.el, 0, 400, () => { if (S.el) S.el.pause(); }); return; }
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
    unlock, sfx, music, mount, syncUI, zone,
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
