// 入力（キーボード・タッチ・マウス・ゲームパッド）→ Input にまとめる
// レース中のカートは Input を直接読まず、localController()（50_kart.js）が KartInput に写してから物理に渡す
// 「押した瞬間」のフラグ（〜P）は 1 フレームだけ立ち、clearPressed() で消える
//
// キーボード：
//   ハンドル ← → / A D　　アクセル X / スペース / ↑ / W　　ブレーキ・バック C / ↓ / S
//   ジャンプ・ドリフト Z / Shift　　アイテム Enter / E / V　　ポーズ Esc / P
// ゲームパッド（標準配置）：
//   左スティック・十字 ハンドル　A アクセル　B ブレーキ　R / ZR ドリフト　L / ZL / X アイテム　スタート ポーズ
const hudCanvas = document.getElementById('hud');
const safeEl = document.getElementById('safe');

const Input = {
  steer: 0,              // -1〜1（+ が右）
  accel: 0,              // 0〜1
  brake: false,
  drift: false, driftP: false,
  item: false, itemP: false,
  my: 0,                 // スティックの上下（メニュー用）
  pauseP: false, anyP: false,
  upP: false, downP: false, leftP: false, rightP: false, okP: false, backP: false,
  tapP: false, tapX: 0, tapY: 0,
  touchMode: false,
  hasTouch: ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0,
  padOn: false,
  keys: new Set(),
  stick: null,           // {id, ox, oy, x, y}
  stickR: 60,
  stickHome: { x: 90, y: 300 },
  btns: {},              // name -> {x,y,r,label,id,down}
  pad: { accel: false, brake: false, drift: false, item: false },
  safe: { l: 0, r: 0, t: 0, b: 0 },
  // スマホ：アクセルを自動で踏む（設定）。はじめはタッチ端末なら ON
  autoAccel: (() => { const v = store.getItem('kart-autoaccel'); return v === null ? true : v === '1'; })(),
  playing: false,        // レース中（タッチをボタン・スティックとして扱う）。90_game.js が毎フレーム入れる
};
function setAutoAccel(on) {
  Input.autoAccel = on;
  try { store.setItem('kart-autoaccel', on ? '1' : '0'); } catch (e) { /* 保存できなくても遊べる */ }
  layoutTouch(window.innerWidth, window.innerHeight);
}

const KEYMAP = {
  accel: ['KeyX', 'Space', 'ArrowUp', 'KeyW'],
  brake: ['KeyC', 'ArrowDown', 'KeyS'],
  drift: ['KeyZ', 'ShiftLeft', 'ShiftRight'],
  item: ['Enter', 'KeyE', 'KeyV'],
};
const isKey = (list, code) => list.indexOf(code) >= 0;
const anyKey = (list) => { for (let i = 0; i < list.length; i++) if (Input.keys.has(list[i])) return true; return false; };

window.addEventListener('keydown', (e) => {
  const c = e.code;
  if (c === 'Space' || c.startsWith('Arrow') || c === 'Tab') e.preventDefault();
  if (e.repeat) return;
  Input.keys.add(c);
  Input.touchMode = false;
  if (isKey(KEYMAP.drift, c)) Input.driftP = true;
  if (isKey(KEYMAP.item, c)) Input.itemP = true;
  if (c === 'Escape' || c === 'KeyP') Input.pauseP = true;
  if (c === 'Escape' || c === 'Backspace') Input.backP = true;
  if (c === 'ArrowUp' || c === 'KeyW') Input.upP = true;
  if (c === 'ArrowDown' || c === 'KeyS') Input.downP = true;
  if (c === 'ArrowLeft' || c === 'KeyA') Input.leftP = true;
  if (c === 'ArrowRight' || c === 'KeyD') Input.rightP = true;
  if (c === 'Enter' || c === 'Space' || c === 'KeyZ' || c === 'KeyX') Input.okP = true;
  if (c === 'Enter' || c === 'Space' || c === 'KeyX' || c === 'KeyZ') Input.anyP = true;
  Sound.unlock();
});
window.addEventListener('keyup', (e) => Input.keys.delete(e.code));
window.addEventListener('blur', () => {
  Input.keys.clear();
  releaseAllTouches();
  if (Input.playing) Input.pauseP = true; // よそ見したらポーズ
});

function readSafeArea() {
  if (!safeEl) return;
  const cs = getComputedStyle(safeEl);
  Input.safe.t = parseFloat(cs.paddingTop) || 0;
  Input.safe.r = parseFloat(cs.paddingRight) || 0;
  Input.safe.b = parseFloat(cs.paddingBottom) || 0;
  Input.safe.l = parseFloat(cs.paddingLeft) || 0;
}

// ---- タッチ用ボタン配置（CSSピクセル）----
// 右手の親指：いちばん下の角に「ドリフト」（自動アクセルでないときは「アクセル」が角、ドリフトはその左）。
// アイテムはその上。左手の親指：左下の浮動スティック（左右でハンドル、下へ倒すとブレーキ）
function layoutTouch(w, h) {
  readSafeArea();
  const S = Input.safe;
  const s = Math.min(w, h);
  const land = w > h;
  const r = clamp(s * (land ? 0.12 : 0.1), 34, 62);
  const mg = land ? Math.max(6, r * 0.12) : Math.max(14, r * 0.35);
  const right = w - S.r - mg, bottom = h - S.b - mg;
  const big = r * 1.28;
  const cx = right - big, cy = bottom - big;
  const old = Input.btns;
  const B = {};
  if (Input.autoAccel) {
    B.drift = { x: cx, y: cy, r: big, label: 'ドリフト', col: '#ffd166' };
    B.brake = { x: cx - big - r * 0.9 - 8, y: cy + big * 0.28, r: r * 0.85, label: 'ブレーキ', col: '#8fd3ff' };
  } else {
    B.accel = { x: cx, y: cy, r: big, label: 'アクセル', col: '#8ee06a' };
    B.drift = { x: cx - big - r - 8, y: cy + big * 0.2, r: r, label: 'ドリフト', col: '#ffd166' };
  }
  B.item = { x: cx - big * 0.25, y: cy - big - r * 0.95 - 8, r: r * 0.95, label: 'アイテム', col: '#ff8a7a' };
  B.pause = { x: w - S.r - 34, y: S.t + 30, r: 22, label: 'Ⅱ', small: true };
  for (const k in B) {
    B[k].id = old[k] ? old[k].id : null;
    B[k].down = old[k] ? old[k].down : false;
  }
  Input.btns = B;
  Input.stickR = clamp(s * 0.15, 46, 80);
  Input.stickHome.x = S.l + Input.stickR + (land ? 18 : 34);
  Input.stickHome.y = h - S.b - Input.stickR - (land ? 14 : 30);
}

function hitBtn(x, y) {
  let best = null, bd = 1e9;
  for (const k in Input.btns) {
    const b = Input.btns[k];
    const d = Math.hypot(x - b.x, y - b.y);
    const reach = b.small ? b.r + 14 : b.r * 1.2;
    if (d < reach && d / reach < bd) { bd = d / reach; best = k; }
  }
  return best;
}
function pressBtn(name, down) {
  if (name === 'accel') Input.pad.accel = down;
  if (name === 'brake') Input.pad.brake = down;
  if (name === 'drift') { if (down) Input.driftP = true; Input.pad.drift = down; }
  if (name === 'item') { if (down) Input.itemP = true; Input.pad.item = down; }
  if (name === 'pause' && down) Input.pauseP = true;
}
function releaseAllTouches() {
  Input.stick = null;
  for (const k in Input.btns) {
    const b = Input.btns[k];
    if (b.down) pressBtn(k, false);
    b.id = null; b.down = false;
  }
}
function setTap(x, y) { Input.tapP = true; Input.tapX = x; Input.tapY = y; }

hudCanvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  Input.touchMode = true;
  Sound.unlock();
  const w = window.innerWidth;
  for (const t of e.changedTouches) {
    const x = t.clientX, y = t.clientY;
    if (!Input.playing) { setTap(x, y); Input.anyP = true; continue; }
    const b = hitBtn(x, y);
    if (b && Input.btns[b].id === null) {
      Input.btns[b].id = t.identifier;
      Input.btns[b].down = true;
      pressBtn(b, true);
    } else if (x < w * 0.5 && !Input.stick) {
      Input.stick = { id: t.identifier, ox: x, oy: y, x, y };
    }
  }
}, { passive: false });
hudCanvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const x = t.clientX, y = t.clientY;
    if (Input.stick && t.identifier === Input.stick.id) { Input.stick.x = x; Input.stick.y = y; continue; }
    // ボタンからボタンへ指をすべらせる（ドリフト⇔アクセルなど）
    let owns = null;
    for (const k in Input.btns) if (Input.btns[k].id === t.identifier) owns = k;
    if (!owns) continue;
    const over = hitBtn(x, y);
    if (over && over !== owns && !Input.btns[over].small && Input.btns[over].id === null) {
      const ob = Input.btns[owns];
      ob.id = null; ob.down = false; pressBtn(owns, false);
      Input.btns[over].id = t.identifier; Input.btns[over].down = true; pressBtn(over, true);
    }
  }
}, { passive: false });
function touchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (Input.stick && t.identifier === Input.stick.id) Input.stick = null;
    for (const k in Input.btns) {
      const b = Input.btns[k];
      if (b.id === t.identifier) { b.id = null; b.down = false; pressBtn(k, false); }
    }
  }
}
hudCanvas.addEventListener('touchend', touchEnd, { passive: false });
hudCanvas.addEventListener('touchcancel', touchEnd, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

hudCanvas.addEventListener('mousedown', (e) => {
  if (Input.touchMode && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
  Sound.unlock();
  setTap(e.clientX, e.clientY);
  Input.anyP = true;
});
hudCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

const padPrev = {}, padNow = {};
let stickMenuY = 0, stickMenuX = 0;

function pollInput() {
  const k = Input.keys;
  let x = 0, y = 0;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
  let accel = anyKey(KEYMAP.accel) || Input.pad.accel ? 1 : 0;
  let brake = anyKey(KEYMAP.brake) || Input.pad.brake;
  let drift = anyKey(KEYMAP.drift) || Input.pad.drift;
  let item = anyKey(KEYMAP.item) || Input.pad.item;

  if (Input.stick) {
    const maxR = Input.stickR;
    let dx = Input.stick.x - Input.stick.ox, dy = Input.stick.y - Input.stick.oy;
    let d = Math.hypot(dx, dy);
    if (d > maxR) {
      Input.stick.ox += (dx / d) * (d - maxR);
      Input.stick.oy += (dy / d) * (d - maxR);
      dx = Input.stick.x - Input.stick.ox; dy = Input.stick.y - Input.stick.oy;
      d = maxR;
    }
    // ハンドルは横の倒し具合だけで決める（遊び 10%、70% で目いっぱい）
    const dead = maxR * 0.1;
    x = clamp((Math.abs(dx) - dead) / (maxR * 0.7 - dead), 0, 1) * Math.sign(dx);
    y = -dy / maxR;
    if (dy > maxR * 0.55) brake = true; // 下へ大きく倒すとブレーキ・バック
  }
  // タッチで遊んでいて自動アクセルなら、ブレーキ中以外はいつも踏む
  if (Input.touchMode && Input.autoAccel && !brake) accel = 1;

  const gps = navigator.getGamepads ? navigator.getGamepads() : null;
  if (gps) {
    for (let i = 0; i < gps.length; i++) {
      const gp = gps[i];
      if (!gp || !gp.connected) continue;
      Input.padOn = true;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.abs(ax) > 0.15) { x = Math.sign(ax) * Math.min(1, (Math.abs(ax) - 0.15) / 0.7); Input.touchMode = false; }
      const b = (n) => !!(gp.buttons[n] && gp.buttons[n].pressed);
      const bv = (n) => (gp.buttons[n] ? gp.buttons[n].value || (gp.buttons[n].pressed ? 1 : 0) : 0);
      padNow.acc = b(0); padNow.brk = b(1); padNow.dr = b(5) || b(7); padNow.it = b(4) || b(6) || b(2);
      padNow.p = b(9); padNow.u = b(12); padNow.d = b(13); padNow.l = b(14); padNow.r = b(15); padNow.back = b(1) || b(8);
      if (padNow.l || padNow.r) x = (padNow.r ? 1 : 0) - (padNow.l ? 1 : 0);
      if (padNow.acc) accel = Math.max(accel, bv(0) || 1);
      if (padNow.brk) brake = true;
      if (padNow.dr) drift = true;
      if (padNow.it) item = true;
      if (padNow.dr && !padPrev.dr) Input.driftP = true;
      if (padNow.it && !padPrev.it) Input.itemP = true;
      if (padNow.acc && !padPrev.acc) { Input.okP = true; Input.anyP = true; }
      if (padNow.back && !padPrev.back) Input.backP = true;
      if (padNow.p && !padPrev.p) { Input.pauseP = true; Input.anyP = true; }
      if (padNow.u && !padPrev.u) Input.upP = true;
      if (padNow.d && !padPrev.d) Input.downP = true;
      if (padNow.l && !padPrev.l) Input.leftP = true;
      if (padNow.r && !padPrev.r) Input.rightP = true;
      const sy = ay > 0.6 ? 1 : ay < -0.6 ? -1 : 0, sx = ax > 0.6 ? 1 : ax < -0.6 ? -1 : 0;
      if (sy && sy !== stickMenuY) { if (sy > 0) Input.downP = true; else Input.upP = true; }
      if (sx && sx !== stickMenuX) { if (sx > 0) Input.rightP = true; else Input.leftP = true; }
      stickMenuY = sy; stickMenuX = sx;
      for (const key in padNow) padPrev[key] = padNow[key];
      break;
    }
  }
  Input.steer = clamp(x, -1, 1);
  Input.my = y;
  Input.accel = accel;
  Input.brake = brake;
  Input.drift = drift;
  Input.item = item;
}

function clearPressed() {
  Input.driftP = Input.itemP = Input.pauseP = Input.anyP = false;
  Input.upP = Input.downP = Input.leftP = Input.rightP = Input.okP = Input.backP = false;
  Input.tapP = false;
}
