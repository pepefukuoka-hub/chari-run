// コースごとの「曲ファイル」の BGM（持ち主が用意した曲を、ビルドのときに埋めこんで使う）
// ・曲は src/kart/assets/ に置く。build.mjs が ASSETS['ファイル名'] に base64 で入れる
// ・3分ほどの曲を全部メモリに広げると重い（約60MB）ので、<audio> で少しずつ読みながら鳴らす
// ・音量は効果音と同じ BGM の通り道（Sound.bgmBus）を通すので、ポーズ中に小さくなる・BGM の ON/OFF が効く
// ・曲を鳴らしている間は、合成の BGM（36_music.js）は止まる
const COURSE_BGM = { 0: 'course1.mp3' }; // コース番号 → 曲ファイル

const BgmTrack = {
  el: null, name: '', node: null, urls: {},
  url(name) {
    if (this.urls[name]) return this.urls[name];
    if (typeof ASSETS === 'undefined' || !ASSETS[name]) return null;
    const bin = atob(ASSETS[name]);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    this.urls[name] = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
    return this.urls[name];
  },
  play(name) {
    const u = this.url(name);
    if (!u) { this.stop(); return; }
    if (!this.el) {
      this.el = new Audio();
      this.el.loop = true;
      this.el.preload = 'auto';
      this.el.setAttribute('playsinline', '');
    }
    // BGM の通り道につなぐ（1回だけ。つなげない環境では音量を直接変える）
    if (!this.node && Sound.ctx && Sound.bgmBus) {
      try { this.node = Sound.ctx.createMediaElementSource(this.el); this.node.connect(Sound.bgmBus); } catch (e) { this.node = null; }
    }
    if (this.name !== name) { this.el.src = u; this.name = name; }
    this.el.currentTime = 0;
    this.setFast(false);
    this.sync();
  },
  stop() {
    if (this.el) this.el.pause();
    this.name = '';
  },
  get on() { return !!this.name; },
  // ファイナルラップで少し速く（音の高さは変えない）
  setFast(f) {
    if (!this.el) return;
    this.el.preservesPitch = true; this.el.webkitPreservesPitch = true;
    this.el.playbackRate = f ? 1.07 : 1;
  },
  // BGM の ON/OFF・音量に合わせる（毎フレーム呼んでも軽い）
  sync() {
    const el = this.el;
    if (!el || !this.name) return;
    if (!this.node) el.volume = Sound.bgmOn ? 0.45 : 0; // 通り道につなげなかったとき
    const want = Sound.bgmOn && (!Sound.ctx || Sound.ctx.state === 'running');
    if (want && el.paused) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
    else if (!want && !el.paused) el.pause();
  },
};
