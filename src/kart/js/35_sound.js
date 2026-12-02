// 効果音（WebAudio で合成。外部ファイルは使わない）
// 音の流れ：効果音バス／BGMバス → まとめ（master）→ コンプレッサー → スピーカー
const Sound = {
  ctx: null,
  master: null, sfxBus: null, bgmBus: null, echo: null,
  noiseBuf: null,
  sfxOn: store.getItem('kart-sfx') !== '0' && true,
  bgmOn: store.getItem('kart-bgm') !== '0',
  duck: 1,           // BGM を一時的に小さくする倍率
  lastAcornT: 0, acornChain: 0,
  get muted() { return !this.sfxOn && !this.bgmOn; },

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(comp);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxOn ? 0.55 : 0; this.sfxBus.connect(this.master);
    this.bgmBus = ctx.createGain(); this.bgmBus.gain.value = this.bgmOn ? 0.2 : 0; this.bgmBus.connect(this.master);
    // きらきら音用の短いこだま
    const d = ctx.createDelay(0.5); d.delayTime.value = 0.13;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    this.echo = ctx.createGain(); this.echo.gain.value = 0.5;
    this.echo.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.sfxBus);
    // ノイズは一度だけ作って使い回す
    const n = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, n, n);
    const ch = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    if (typeof Music !== 'undefined') Music.start();
    Engine.init();
  },
  setSfx(on) {
    this.sfxOn = on;
    store.setItem('kart-sfx', on ? '1' : '0');
        if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
  },
  setBgm(on) {
    this.bgmOn = on;
    store.setItem('kart-bgm', on ? '1' : '0');
    this.applyBgmGain();
  },
  setDuck(k) {
    if (Math.abs(k - this.duck) < 1e-3) return;
    this.duck = k;
    this.applyBgmGain();
  },
  applyBgmGain() {
    if (this.bgmBus) this.bgmBus.gain.setTargetAtTime(this.bgmOn ? 0.2 * this.duck : 0, this.ctx.currentTime, 0.08);
  },
  // 旧来の切りかえ（全部まとめて）
  setMute(m) { this.setSfx(!m); this.setBgm(!m); },

  // 音を1つ鳴らす：周波数を f0→f1 に変化。o: {type, vol, delay, attack, dest, q(フィルタ), lp}
  tone(f0, f1, dur, type = 'square', vol = 0.2, delay = 0, o) {
    if (!this.ctx || !this.sfxOn) return;
    this.voice(f0, f1, dur, type, vol, delay, o || null, this.sfxBus);
  },
  voice(f0, f1, dur, type, vol, delay, o, bus, when) {
    const ctx = this.ctx;
    const t = (when !== undefined ? when : ctx.currentTime) + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur * (o && o.slide ? o.slide : 1));
    if (o && o.detune) osc.detune.value = o.detune;
    const atk = o && o.attack ? o.attack : 0.006;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = osc;
    if (o && o.lp) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 0.7;
      osc.connect(f); last = f;
    }
    last.connect(g); g.connect(bus);
    if (o && o.echo) g.connect(this.echo);
    osc.start(t); osc.stop(t + dur + 0.03);
  },
  // ノイズ：フィルタの周波数を f0→f1 に動かす（ザッ・シュッ・ドン）
  noise(dur, vol = 0.2, f0 = 800, f1 = f0, type = 'lowpass', delay = 0, q = 0.8) {
    if (!this.ctx || !this.sfxOn) return;
    this.noiseTo(dur, vol, f0, f1, type, delay, q, this.sfxBus, this.ctx.currentTime);
  },
  noiseTo(dur, vol, f0, f1, type, delay, q, bus, when) {
    const ctx = this.ctx;
    const t = when + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },

  play(name, k = 1) {
    if (!this.ctx || !this.sfxOn) return;
    switch (name) {
      case 'hop': this.tone(260, 480, 0.1, 'triangle', 0.16, 0, { slide: 0.6 }); break;
      case 'land': this.tone(140, 60, 0.1, 'sine', 0.18 * k); this.noise(0.07, 0.08 * k, 900, 300); break;
      case 'spark1': this.tone(1400, 1800, 0.08, 'square', 0.03, 0, { lp: 4000 }); break;
      case 'spark2': this.tone(1800, 2400, 0.1, 'square', 0.035, 0, { lp: 5000 }); this.tone(2400, 2400, 0.08, 'sine', 0.05, 0.05); break;
      case 'turbo': // ミニターボ：ぶおっ
        this.noise(0.45 * k, 0.2, 400, 2600, 'bandpass', 0, 1.2);
        this.tone(180, 420, 0.4 * k, 'sawtooth', 0.06, 0, { lp: 1400, slide: 0.5 });
        break;
      case 'dash': // 加速アイテム・加速板
        this.noise(0.7, 0.22, 300, 3000, 'bandpass', 0, 1);
        this.tone(220, 660, 0.5, 'sawtooth', 0.07, 0, { lp: 1800, slide: 0.6 });
        break;
      case 'wall': this.tone(160, 70, 0.12, 'square', 0.1 * k, 0, { lp: 900 }); this.noise(0.1, 0.18 * k, 1400, 300); break;
      case 'bump': this.tone(300, 120, 0.1, 'triangle', 0.18 * k); this.noise(0.08, 0.12 * k, 2200, 600); break;
      case 'spin': // 当てられて くるくる
        this.tone(900, 200, 0.6, 'triangle', 0.14, 0, { slide: 1 });
        [0, 0.12, 0.24].forEach((d) => this.tone(700, 500, 0.1, 'square', 0.03, d, { lp: 2000 }));
        break;
      case 'itembox': this.tone(880, 1320, 0.08, 'square', 0.05, 0, { lp: 3000 }); this.tone(1320, 1760, 0.12, 'triangle', 0.1, 0.06); break;
      case 'roll': this.tone(1200 + Math.random() * 600, 1200, 0.03, 'square', 0.025, 0, { lp: 3000 }); break;
      case 'itemget': [988, 1319, 1760].forEach((f, i) => this.tone(f, f, 0.14, 'triangle', 0.12, i * 0.05, { echo: true })); break;
      case 'throw': this.noise(0.18, 0.12, 900, 2800, 'bandpass', 0, 1.4); this.tone(500, 300, 0.12, 'triangle', 0.1); break;
      case 'trap': this.tone(300, 160, 0.2, 'sine', 0.2); this.tone(600, 200, 0.15, 'triangle', 0.06, 0.03); break;
      case 'star': [1568, 2093, 2637].forEach((f, i) => this.tone(f, f * 1.02, 0.16, 'sine', 0.1, i * 0.04, { echo: true })); break;
      case 'barrier': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.2, 'triangle', 0.1, i * 0.04, { echo: true })); break;
      case 'triple': [659, 880, 1175].forEach((f, i) => this.tone(f, f * 1.5, 0.12, 'triangle', 0.1, i * 0.07, { slide: 0.5 })); break; // みつごだま：くるくる回りだす
      case 'block': this.tone(1200, 600, 0.08, 'square', 0.06, 0, { lp: 2600 }); this.noise(0.12, 0.16, 3000, 900); break; // 持った物で ふせいだ
      case 'pop': this.tone(500, 1400, 0.07, 'sine', 0.2); this.noise(0.06, 0.12, 2500, 1200); break; // トゲで わった
      case 'candy': this.noise(0.35, 0.16, 1200, 400, 'lowpass'); [880, 740, 988].forEach((f, i) => this.tone(f, f * 0.8, 0.14, 'sine', 0.08, 0.05 + i * 0.06)); break; // もふっ
      case 'rain': // ゴロゴロ…ざあざあ
        this.noise(0.9, 0.22, 220, 90, 'lowpass', 0, 1.5);
        this.noise(1.4, 0.08, 5000, 3000, 'highpass', 0.15, 0.7);
        this.tone(90, 55, 0.7, 'sawtooth', 0.05, 0.05, { lp: 300 });
        break;
      case 'warp': [784, 1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, f * 1.03, 0.18, 'sine', 0.07, i * 0.035, { echo: true })); this.noise(0.5, 0.1, 600, 4000, 'bandpass', 0, 1.5); break; // ふわっ
      case 'hit': this.noise(0.15, 0.25, 2500, 500); this.tone(400, 100, 0.2, 'square', 0.07, 0, { lp: 1600 }); break;
      case 'cd': this.tone(660, 660, 0.22, 'square', 0.09, 0, { lp: 2400 }); this.tone(660, 660, 0.25, 'sine', 0.12); break;
      case 'go': this.tone(1320, 1320, 0.6, 'square', 0.09, 0, { lp: 3000 }); this.tone(1320, 1320, 0.7, 'sine', 0.14); break;
      case 'lap': [784, 988, 1175].forEach((f, i) => this.tone(f, f, 0.16, 'triangle', 0.13, i * 0.08, { echo: true })); break;
      case 'final': [784, 784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.18, 'square', 0.06, i * 0.1, { lp: 3000, echo: true })); break;
      case 'wrong': this.tone(330, 300, 0.25, 'square', 0.06, 0, { lp: 1200 }); this.tone(330, 300, 0.25, 'square', 0.06, 0.3, { lp: 1200 }); break;
      case 'fall': this.tone(900, 120, 0.9, 'triangle', 0.14); break;
      case 'goal':
        [523, 659, 784, 1047, 0, 988, 1047, 1319].forEach((f, i) => {
          if (!f) return;
          this.tone(f, f, i === 7 ? 1.0 : 0.26, 'triangle', 0.15, i * 0.12, { echo: true });
          this.tone(f / 2, f / 2, i === 7 ? 1.0 : 0.22, 'square', 0.03, i * 0.12, { lp: 1200 });
        });
        break;
      case 'lose': [523, 494, 440, 392].forEach((f, i) => this.tone(f, f * 0.98, 0.3, 'triangle', 0.12, i * 0.2)); break;
      case 'select': this.tone(880, 880, 0.06, 'square', 0.05, 0, { lp: 3000 }); this.tone(1320, 1320, 0.12, 'triangle', 0.1, 0.05); break;
      case 'cursor': this.tone(660, 660, 0.05, 'triangle', 0.1); break;
      case 'pause': this.tone(988, 988, 0.08, 'square', 0.04, 0, { lp: 2500 }); this.tone(659, 659, 0.12, 'square', 0.04, 0.08, { lp: 2500 }); break;
    }
  },
};

// エンジン音とドリフトのキュルキュル（自分のカートだけ。鳴らしっぱなしで、高さと大きさを毎フレーム変える）
const Engine = {
  on: false, ok: false,
  init() {
    const ctx = Sound.ctx;
    if (!ctx || this.ok) return;
    this.ok = true;
    this.g = ctx.createGain(); this.g.gain.value = 0; this.g.connect(Sound.sfxBus);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 900; this.lp.Q.value = 2;
    this.lp.connect(this.g);
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth'; this.o1.frequency.value = 60;
    this.o2 = ctx.createOscillator(); this.o2.type = 'square'; this.o2.frequency.value = 30;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.o1.connect(this.lp); this.o2.connect(g2); g2.connect(this.lp);
    this.o1.start(); this.o2.start();
    // ドリフト：ノイズを細い帯域で
    const src = ctx.createBufferSource(); src.buffer = Sound.noiseBuf; src.loop = true;
    this.bp = ctx.createBiquadFilter(); this.bp.type = 'bandpass'; this.bp.frequency.value = 2600; this.bp.Q.value = 6;
    this.dg = ctx.createGain(); this.dg.gain.value = 0;
    src.connect(this.bp); this.bp.connect(this.dg); this.dg.connect(Sound.sfxBus);
    src.start();
  },
  // speed01: 0〜1 の速さ, boost: 加速中, drift: 0（なし）/1/2/3（火花の段）
  update(active, speed01, boost, drift, air) {
    if (!this.ok) return;
    const t = Sound.ctx.currentTime;
    const vol = active ? 0.11 : 0;
    const f = 48 + speed01 * 110 + (boost ? 25 : 0) + (air ? 20 : 0);
    this.g.gain.setTargetAtTime(vol, t, 0.08);
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.5 + 3, t, 0.05);
    this.lp.frequency.setTargetAtTime(500 + speed01 * 1600 + (boost ? 800 : 0), t, 0.05);
    this.dg.gain.setTargetAtTime(active && drift ? 0.05 + drift * 0.012 : 0, t, 0.04);
    this.bp.frequency.setTargetAtTime(2200 + drift * 500 + Math.sin(t * 30) * 150, t, 0.02);
  },
};
