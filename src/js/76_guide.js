// はじめて遊ぶ人への案内（ステージ1の最初に、操作を1つずつ教える）と、つまずき対策のヒント
//
// 案内：移動 → ジャンプ → 3段ジャンプ → しゃがむ → ヒップドロップ → カメラ の順。
//   できたら「できた！」を出して次へ。スキップできる（タッチ：札をタップ／キー：Enter／ポーズの項目）。
//   1回終えたら（スキップしても）保存して、二度と出さない（タイトルの「きろくを けす」で また出る）。
//   操作のしかたの文は、タッチ・キーボード・ゲームパッドで変える。
// つまずき：同じ場所で何度も落ちたら、近くの看板のヒントを自動で出す。

const GUIDE_KEY = 'koron-guide';

// 入力のしかた（文の出しわけ）
function guideMode() {
  if (Input.touchMode) return 'touch';
  if (Input.padOn) return 'pad';
  return 'key';
}

// 案内の段。text: {touch, key, pad}、done(dt): できたら true
const GUIDE_STEPS = [
  {
    id: 'move',
    text: { touch: '画面の左を なぞって 歩こう', key: 'WASD か 矢印キーで 歩こう', pad: '左スティックで 歩こう' },
    done: (g) => g.walk > 5,
  },
  {
    id: 'jump',
    text: { touch: '「ジャンプ」ボタンで ジャンプ！', key: 'スペースで ジャンプ！', pad: 'A ボタンで ジャンプ！' },
    done: () => P.state === 'air' && P.jumpN >= 1 && P.vy > 0,
  },
  {
    id: 'triple',
    text: { touch: '走りながら 着地のたびに ジャンプ → 3だんジャンプ！', key: '走りながら 着地のたびに スペース → 3だんジャンプ！', pad: '走りながら 着地のたびに A → 3だんジャンプ！' },
    done: () => P.jumpN === 3 && P.state === 'air',
  },
  {
    id: 'crouch',
    text: { touch: '「しゃがむ」ボタンで しゃがもう', key: 'Shift で しゃがもう', pad: 'L・ZL・ZR で しゃがもう' },
    done: (g) => g.crouchT > 0.25,
  },
  {
    id: 'pound',
    text: { touch: 'ジャンプして 空中で「しゃがむ」→ ヒップドロップ', key: 'ジャンプして 空中で Shift → ヒップドロップ', pad: 'ジャンプして 空中で しゃがむ → ヒップドロップ' },
    done: () => P.state === 'pound',
  },
  {
    id: 'camera',
    text: { touch: '画面の右を なぞると カメラが まわるよ', key: 'マウスで ドラッグ か Q・E で カメラを まわそう', pad: '右スティックで カメラを まわそう' },
    done: (g) => g.camTurn > 0.9,
  },
];

const Guide = {
  active: false,
  step: 0,
  t: 0,          // いまの段になってからの時間
  okT: 0,        // 「できた！」を出している残り時間
  endT: 0,       // さいごの「じゅんび OK！」の残り時間
  walk: 0, crouchT: 0, camTurn: 0,
  lastX: 0, lastZ: 0, lastYaw: 0,
  box: { x: 0, y: 0, w: 0, h: 0, on: false }, // 画面の上の札の範囲（メッセージをこの下へずらす）
  seen() { return store.getItem(GUIDE_KEY) === '1'; },
  // ステージ1を はじめたときに呼ぶ
  start(stageId) {
    this.active = stageId === 0 && !this.seen();
    this.step = 0; this.t = 0; this.okT = 0; this.endT = 0;
    this.resetCount();
  },
  resetCount() {
    this.walk = 0; this.crouchT = 0; this.camTurn = 0;
    this.lastX = P.x; this.lastZ = P.z; this.lastYaw = Cam.yaw;
  },
  finish() {
    this.active = false; this.endT = 0; this.okT = 0;
    try { store.setItem(GUIDE_KEY, '1'); } catch (e) { /* 保存できなくても遊べる */ }
  },
  skip() {
    if (!this.active) return;
    Sound.play('cursor');
    this.finish();
    Game.toast('あんないを とばしました（ポーズの「そうさ説明」で いつでも見られる）', 3);
  },
  // 案内の札を出しているか
  visible() { return this.active && Game.state === 'play' && !Game.help; },
  update(dt) {
    if (!this.active || Game.state !== 'play') return;
    if (Input.enterP || Input.hotP === 'guideSkip') { this.skip(); return; }
    if (this.endT > 0) {
      this.endT -= dt;
      if (this.endT <= 0) this.finish();
      return;
    }
    if (this.okT > 0) {
      this.okT -= dt;
      if (this.okT <= 0) { this.step++; this.t = 0; this.resetCount(); if (this.step >= GUIDE_STEPS.length) this.endT = 2.6; }
      return;
    }
    this.t += dt;
    // 数える：歩いた長さ・しゃがんだ時間・手で回したカメラの角度
    const dx = P.x - this.lastX, dz = P.z - this.lastZ;
    if (P.grounded && inp.m > 0) this.walk += Math.min(1, Math.hypot(dx, dz));
    this.lastX = P.x; this.lastZ = P.z;
    this.crouchT = P.crouching ? this.crouchT + dt : 0;
    if (Cam.manualT === 0) this.camTurn += Math.abs(angDiff(this.lastYaw, Cam.yaw)) + Math.abs(Input.camDY) * 0.004;
    this.lastYaw = Cam.yaw;
    const st = GUIDE_STEPS[this.step];
    if (st && st.done(this)) {
      this.okT = 0.8;
      Sound.play('acorn');
    }
  },
  // 札の文（ちがう文になったときだけ 画面を描き直すので、そのまま key にも使う）
  label() {
    if (this.endT > 0) return 'じゅんび OK！ ひかりの種を さがそう';
    const st = GUIDE_STEPS[Math.min(this.step, GUIDE_STEPS.length - 1)];
    return st.text[guideMode()] || st.text.key;
  },
  // 札の置き場所を決める（top: 種の表示の下）。Input.hot にスキップの札を入れる
  layout(W, H, top, fs) {
    const b = this.box;
    Input.hot.length = 0;
    if (!this.visible()) { b.on = false; return b; }
    const touch = Input.touchMode;
    const msg = this.label();
    const f = fs;
    const head = this.endT > 0 ? '' : (this.step + 1) + ' / ' + GUIDE_STEPS.length;
    const skipTxt = this.endT > 0 ? '' : touch ? 'スキップ' : (guideMode() === 'pad' ? 'ポーズで スキップ' : 'Enter：スキップ');
    const mw = measure(msg, f);
    const hw = head ? measure(head, f * 0.75) + 14 : 0;
    const sw = skipTxt ? measure(skipTxt, f * 0.72) + 22 : 0;
    const maxW = Math.min(W - 24, 620);
    b.w = Math.min(maxW, mw + hw + sw + 34);
    b.h = f + 18;
    b.x = W / 2 - b.w / 2; b.y = top;
    b.on = true;
    b.head = head; b.msg = msg; b.skip = skipTxt; b.hw = hw; b.sw = sw; b.f = f;
    if (touch && skipTxt) Input.hot.push({ id: 'guideSkip', x: b.x + b.w - sw - 6, y: b.y + 3, w: sw, h: b.h - 6 });
    return b;
  },
  key() {
    const b = this.box;
    return b.on ? (b.msg + ',' + b.skip + ',' + b.x + ',' + b.y + ',' + b.w + ',' + (this.okT > 0 ? 'ok' : '') + ',' + this.step) : '';
  },
  draw() {
    const b = this.box;
    if (!b.on) return;
    const ok = this.okT > 0 || this.endT > 0;
    panel(b.x, b.y, b.w, b.h, b.h / 2, ok ? 'rgba(220,255,225,.94)' : 'rgba(255,252,236,.93)', ok ? '#5ccf7a' : '#ffd166');
    const cy = b.y + b.h / 2 + 1;
    let x = b.x + 14;
    if (b.head) { txt(b.head, x, cy, b.f * 0.75, '#ff9f1c', 'left', null); x += b.hw; }
    const msgW = b.x + b.w - (b.sw ? b.sw + 12 : 14) - x;
    txtFit(this.okT > 0 ? 'できた！' : b.msg, x + msgW / 2, cy, b.f, msgW, ok ? '#1f7a3a' : '#2c3e70', 'center', null);
    if (b.sw) {
      const sx = b.x + b.w - b.sw - 6, sy = b.y + 4, sh = b.h - 8;
      if (Input.touchMode) panel(sx, sy, b.sw, sh, sh / 2, 'rgba(44,62,112,.14)', 'rgba(44,62,112,.35)');
      txt(b.skip, sx + b.sw / 2, cy, b.f * 0.72, '#5b6b94', 'center', null);
    }
  },
};

// ---------------- つまずき対策 ----------------
// 同じ場所（落ちる前に立っていた所）で 3回 落ちたら、近くの看板のヒントを出す
const Stumble = {
  falls: [],
  reset() { this.falls.length = 0; },
  onFall(x, y, z) {
    const now = Game.playTime;
    this.falls.push({ x, y, z, t: now });
    // 3分より前のものは忘れる
    while (this.falls.length && now - this.falls[0].t > 180) this.falls.shift();
    let n = 0;
    for (const f of this.falls) if (Math.hypot(f.x - x, f.z - z) < 9 && Math.abs(f.y - y) < 5) n++;
    if (n < 3) return false;
    // 近くの看板（高さも近いもの）
    let best = null, bd = 32;
    for (const sg of Level.signs) {
      const d = Math.hypot(sg.x - x, sg.z - z) + Math.abs(sg.y - y) * 2;
      if (d < bd) { bd = d; best = sg; }
    }
    if (best) {
      Game.toast('ヒント：' + best.lines[0], 6);
      if (best.lines[1]) Game.toast(best.lines[1], 6);
    } else {
      Game.toast('ヒント：カメラを まわして 足場の かげを 見ながら 跳ぼう', 6);
    }
    // 出したら数えなおす（また3回落ちたら もう一度出す）
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      if (Math.hypot(f.x - x, f.z - z) < 9 && Math.abs(f.y - y) < 5) this.falls.splice(i, 1);
    }
    return true;
  },
};
