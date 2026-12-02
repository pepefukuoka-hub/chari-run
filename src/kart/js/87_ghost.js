// タイムアタックのゴースト：自己ベストの走りを記録して保存し、半透明のカートとして いっしょに走らせる（コースごと）
//
// 記録：レースが始まってから 4 ステップ（1/15 秒）ごとに、自分のカートの位置と向きを 1 つ書く。
//   1 つ = Int16 × 5（x, y, z を 1/20 m 単位・向きを 1/2000 ラジアン単位・しるし）= 10 バイト
//   しるし：1〜2 ビット目 ドリフトの向き（0 なし / 1 左 / 2 右）、3 ビット目 地面にいる
//   3 分の走りで 2700 個 = 27KB。base64 にして kart-save の ghost[コース番号] に入れる（4 コースで 150KB ほど）
//   座標が ±1600 m をこえるコースや、10 分より長い走りは 保存しない
// 再生：Race.raceT（描くときは Race.alpha で補う）の時刻の位置を、前後の 2 つから まぜて出す
// 物理には さわらない（ぶつからない・順位に入らない）。記録は Race.fixedStep のあとで行う（ここでつつむ。80_race.js は変えない）
const GHOST_EVERY = 4;           // 何ステップごとに記録するか
const GHOST_MAX = 15 * 60 * 10;  // 記録の上限（10 分）
const Ghost = {
  rec: null,       // 記録中の Int16Array（GHOST_MAX × 5）
  recN: 0,
  play: null,      // 再生する { d: Int16Array, n, t, ch }
  cur: null,       // いまのゴーストの位置（描く用）
  // タイムアタックを始めるとき（90_game.js の startRace）
  start(courseId) {
    this.rec = Race.mode === 'ta' && !Race.net ? (this.rec || new Int16Array(GHOST_MAX * 5)) : null;
    this.recN = 0;
    this.play = Race.mode === 'ta' ? this.load(courseId) : null;
    this.cur = null;
  },
  stop() { this.rec = null; this.play = null; this.cur = null; },
  // 1 ステップごと（Race.fixedStep のあと）
  onStep() {
    const P = Race.player;
    if (!this.rec || !P || Race.mode !== 'ta' || Race.replaying) return;
    if (Race.state !== 'race' && Race.state !== 'finish') return;
    if (P.finished && this.recN > 0 && this.finN !== undefined) return;
    const n = Math.round(Race.raceT / Race.STEP);
    if (n % GHOST_EVERY !== 0) return;
    const idx = n / GHOST_EVERY;
    if (idx !== this.recN || idx >= GHOST_MAX) return;
    const d = this.rec, o = idx * 5;
    const q = (v) => clamp(Math.round(v * 20), -32767, 32767);
    d[o] = q(P.x); d[o + 1] = q(P.y); d[o + 2] = q(P.z);
    d[o + 3] = Math.round(angDiff(0, P.yaw) * 2000);
    d[o + 4] = (P.drift < 0 ? 1 : P.drift > 0 ? 2 : 0) | (P.grounded ? 4 : 0);
    this.recN++;
    // ゴールした所までで おしまい（ゴールの ステップの位置まで入れる）
    if (P.finished) this.finN = this.recN;
  },
  // ゴールして自己ベストを更新したとき（90_game.js の saveRecords）
  store(courseId, total) {
    const n = this.finN || this.recN;
    this.finN = undefined;
    if (!this.rec || n < 2) return false;
    const d = this.rec.subarray(0, n * 5);
    // 座標が はみ出した（そのまま入らない）ときは保存しない
    for (let i = 0; i < d.length; i++) if (d[i] === 32767 || d[i] === -32767) return false;
    const u8 = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
    let bin = '';
    for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    if (!Save.data.ghost) Save.data.ghost = {};
    Save.data.ghost[courseId] = { v: 1, t: total, ch: Race.player.charId, every: GHOST_EVERY, n, d: btoa(bin) };
    return true;
  },
  load(courseId) {
    const g = Save.data.ghost && Save.data.ghost[courseId];
    if (!g || g.v !== 1 || typeof g.d !== 'string') return null;
    try {
      const bin = atob(g.d);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const d = new Int16Array(u8.buffer, 0, Math.floor(u8.length / 2));
      const n = Math.min(g.n, Math.floor(d.length / 5));
      if (n < 2) return null;
      return { d, n, t: g.t, ch: g.ch | 0, dt: (g.every || GHOST_EVERY) * Race.STEP };
    } catch (e) { return null; }
  },
  // 時刻 t（GO からの秒）のゴーストの位置（フレームごと）
  update() {
    const G = this.play;
    this.cur = null;
    if (!G || Race.mode !== 'ta' || Race.state === 'idle') return;
    // 描くカートと同じ時刻（1 ステップ前と今の間）にそろえる
    const t = Race.state === 'ready' || Race.state === 'countdown' ? 0 : Math.max(0, Race.raceT - Race.STEP * (1 - Race.alpha));
    const f = t / G.dt;
    let i = Math.floor(f), u = f - i;
    let a = 0.45;
    if (i >= G.n - 1) { i = G.n - 2; u = 1; a = 0.45 * clamp(1 - (t - G.t) / 1.5, 0, 1); } // ゴールのあとは うすく消える
    if (a <= 0.01) return;
    const d = G.d, o = i * 5, o2 = o + 5;
    const y0 = d[o + 3] / 2000, y1 = d[o2 + 3] / 2000;
    const fl = d[o2 + 4], dr = (fl & 3) === 1 ? -1 : (fl & 3) === 2 ? 1 : 0;
    const vis = (this.vis || 0) + ((dr ? -dr * 0.42 : 0) - (this.vis || 0)) * 0.15;
    this.vis = vis;
    const dx = (d[o2] - d[o]) / 20, dz = (d[o2 + 2] - d[o + 2]) / 20;
    this.cur = {
      x: lerp(d[o], d[o2], u) / 20, y: lerp(d[o + 1], d[o2 + 1], u) / 20, z: lerp(d[o + 2], d[o2 + 2], u) / 20,
      yaw: y0 + angDiff(y0, y1) * u, vis, roll: dr ? -dr * 0.1 : 0,
      spd: Math.hypot(dx, dz) / G.dt, ch: G.ch, a,
    };
  },
  // 自分とゴーストの差（秒）：自分がいる場所を ゴーストが通った時刻 と くらべる（+ はゴーストより遅い）
  // 同じ周の近くだけ（コースの長さ方向の近い点をさがす）
  gapAt(P) {
    const G = this.play;
    if (!G || !P) return null;
    const t = Race.raceT, d = G.d;
    let best = -1, bd = 25 * 25;
    const i0 = Math.max(0, Math.floor(t / G.dt) - 75), i1 = Math.min(G.n - 1, Math.floor(t / G.dt) + 75);
    for (let i = i0; i <= i1; i++) {
      const dx = d[i * 5] / 20 - P.x, dz = d[i * 5 + 2] / 20 - P.z, dy = d[i * 5 + 1] / 20 - P.y;
      const q = dx * dx + dz * dz + dy * dy * 4;
      if (q < bd) { bd = q; best = i; }
    }
    return best < 0 ? null : t - best * G.dt;
  },
};
// Race.fixedStep のあとに 記録する
{
  const fs = Race.fixedStep;
  Race.fixedStep = function (dt) { fs.call(this, dt); if (Ghost.rec) Ghost.onStep(); };
}
