// カメラ：カートの後ろ上から。ドリフトで少し横へ回り込み、ジャンプにはゆっくり追いつき、壁や地面にめり込まない
const Cam = {
  eye: [0, 8, -12], target: [0, 0, 0], fov: 1.1,
  yaw: 0, y: 0, snapNext: true, shake: 0,
  mode: 'follow', // follow | orbit | intro
  orbitA: 0,
};
const _cg = { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null };
const _cl = { d: 0, u: 0 };
function camFollow(k, dt, p) {
  // p: 補った位置 [x, y, z, yaw]
  const [kx, ky, kz] = p;
  let want = k.yaw + (k.drift ? k.drift * 0.24 : 0);
  if (k.spinT > 0) want = Cam.yaw; // スピン中はカメラは回らない
  if (k.spd < -1) want = k.yaw;    // バック中も前を向いたまま
  if (Cam.snapNext) { Cam.yaw = want; Cam.y = ky; }
  Cam.yaw += angDiff(Cam.yaw, want) * Math.min(1, dt * (k.drift ? 4.5 : 6.5));
  // 高さはゆっくり追う（ジャンプで画面がゆれすぎない）。下がるときは少し速く
  const dy = ky - Cam.y;
  Cam.y += dy * Math.min(1, dt * (dy < 0 ? 7 : 4));
  if (Math.abs(ky - Cam.y) > 6) Cam.y = ky - Math.sign(ky - Cam.y) * 6;
  const sp = Math.abs(k.spd);
  const dist = 5.6 + clamp(sp / 26, 0, 1) * 1.0 - (k.boostT > 0 ? 0.3 : 0);
  const h = 2.35 + clamp(sp / 26, 0, 1) * 0.25;
  const fx = Math.sin(Cam.yaw), fz = Math.cos(Cam.yaw);
  let ex = kx - fx * dist, ez = kz - fz * dist, ey = Cam.y + h;
  // 壁の外へ出ない
  const i = Track.nearest(ex, ez, ey);
  if (i >= 0) {
    const l = Track.local(ex, ez, i, _cl);
    for (const sd of [-1, 1]) {
      const wd = sd < 0 ? Track.wl[i] : Track.wr[i];
      if (wd < 0.3) continue;
      const lim = Track.w[i] + wd - 0.4;
      if (l.d * sd > lim) { const push = l.d * sd - lim; ex += Track.tz[i] * sd * push; ez += -Track.tx[i] * sd * push; }
    }
  }
  // 地面にめり込まない
  const g = Track.ground(ex, ez, ey, _cg);
  if (g && ey < g.y + 0.9) ey = g.y + 0.9;
  // 塔などの中に入らない
  for (const c of Track.colliders) {
    const dx = ex - c.x, dz = ez - c.z, rr = c.r + 0.5;
    if (dx * dx + dz * dz < rr * rr) { const d = Math.hypot(dx, dz) || 1; ex = c.x + dx / d * rr; ez = c.z + dz / d * rr; }
  }
  const s = Cam.shake > 0 ? Cam.shake : 0;
  Cam.shake = Math.max(0, Cam.shake - dt * 2);
  Cam.eye[0] = ex + (Math.random() - 0.5) * s * 0.3; Cam.eye[1] = ey + (Math.random() - 0.5) * s * 0.3; Cam.eye[2] = ez;
  const tf = 2.6;
  Cam.target[0] = kx + Math.sin(k.yaw) * tf * 0.5 + fx * tf * 0.5;
  Cam.target[1] = Math.max(ky, Cam.y - 0.5) + 1.0;
  Cam.target[2] = kz + Math.cos(k.yaw) * tf * 0.5 + fz * tf * 0.5;
  // 速いほど少し広く
  const wantFov = 1.08 + clamp(sp / 30, 0, 1) * 0.1 + (k.boostT > 0 ? 0.1 : 0);
  Cam.fov += (wantFov - Cam.fov) * Math.min(1, dt * 4);
  Cam.snapNext = false;
}
// タイトル：コースの上をゆっくり回る
function camOrbit(dt, cx, cy, cz, r, h) {
  Cam.orbitA += dt * 0.06;
  Cam.eye[0] = cx + Math.cos(Cam.orbitA) * r; Cam.eye[1] = cy + h; Cam.eye[2] = cz + Math.sin(Cam.orbitA) * r;
  Cam.target[0] = cx; Cam.target[1] = cy; Cam.target[2] = cz;
  Cam.fov = 0.9;
  Cam.snapNext = true;
}
// 横から見る（キャラ選び・表彰台）
function camLook(ex, ey, ez, tx, ty, tz, fov) {
  Cam.eye[0] = ex; Cam.eye[1] = ey; Cam.eye[2] = ez;
  Cam.target[0] = tx; Cam.target[1] = ty; Cam.target[2] = tz;
  Cam.fov = fov || 0.8;
  Cam.snapNext = true;
}

// ---------- スタート前のコース紹介（グランプリ・タイムアタック）----------
// 1) 高い所から コース全体を見る → 2) コースの上を スタートへ向かって飛ぶ → 3) 自分のカートへ まわりこんで うしろへ
const INTRO = { wide: 1.6, fly: 3.4, swoop: 2.2 };
function introLen() { return INTRO.wide + INTRO.fly + INTRO.swoop; }
const _ib = { id: -1, cx: 0, cy: 0, cz: 0, ext: 100 };
function introBounds() {
  if (_ib.id === Course.id && _ib.N === Track.N) return _ib;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y = 0;
  for (let i = 0; i < Track.N; i++) { x0 = Math.min(x0, Track.px[i]); x1 = Math.max(x1, Track.px[i]); z0 = Math.min(z0, Track.pz[i]); z1 = Math.max(z1, Track.pz[i]); y += Track.py[i]; }
  _ib.id = Course.id; _ib.N = Track.N;
  _ib.cx = (x0 + x1) / 2; _ib.cz = (z0 + z1) / 2; _ib.cy = y / Track.N; _ib.ext = Math.max(x1 - x0, z1 - z0);
  return _ib;
}
const _ie = [0, 0, 0], _it = [0, 0, 0];
// 3) の始まりの形（カートの前・ななめ上）
function introSwoop(u, p) {
  const ang = p[3] + Math.PI * (1 - u) * 1.2;
  const dist = lerp(14, 5.6, u), h = lerp(6, 2.4, u);
  _ie[0] = p[0] - Math.sin(ang) * dist; _ie[1] = p[1] + h; _ie[2] = p[2] - Math.cos(ang) * dist;
  _it[0] = p[0]; _it[1] = p[1] + 0.9; _it[2] = p[2];
  return lerp(0.9, 1.08, u);
}
// 2) コースの上を飛ぶ形：スタートの 0.34 周 手前から、スタートの少し手前まで
function introFly(u) {
  const N = Track.N;
  const i = Track.wrap(Math.round((-0.34 + 0.3 * u) * N));
  const j = Track.wrap(i + Math.round(34 / Track.step));
  const side = (1 - u) * 7;
  _ie[0] = Track.px[i] + Track.tz[i] * side; _ie[1] = Track.py[i] + lerp(16, 7, u); _ie[2] = Track.pz[i] - Track.tx[i] * side;
  _it[0] = Track.px[j]; _it[1] = Track.py[j] + 1; _it[2] = Track.pz[j];
  return 1.0;
}
function camIntro(T, k) {
  const p = kartPos(k);
  let fov;
  if (T < INTRO.wide) {
    // 1) 高い所から ぐるっと
    const b = introBounds(), u = T / INTRO.wide;
    const a = Track.yaw[0] + 2.2 + u * 0.35, r = clamp(b.ext * 0.55, 70, 190);
    _ie[0] = b.cx + Math.sin(a) * r; _ie[1] = b.cy + r * 0.55; _ie[2] = b.cz + Math.cos(a) * r;
    _it[0] = b.cx; _it[1] = b.cy; _it[2] = b.cz;
    fov = 0.95;
  } else if (T < INTRO.wide + INTRO.fly) {
    fov = introFly(smooth((T - INTRO.wide) / INTRO.fly));
  } else {
    // 3) 飛んできた所から カートへ（はじめの 4 割で つなぐ）
    const u = smooth(clamp((T - INTRO.wide - INTRO.fly) / (INTRO.swoop - 0.2), 0, 1));
    introFly(1);
    const ex = _ie[0], ey = _ie[1], ez = _ie[2], tx = _it[0], ty = _it[1], tz = _it[2];
    fov = introSwoop(u, p);
    const w = smooth(clamp(u / 0.4, 0, 1));
    _ie[0] = lerp(ex, _ie[0], w); _ie[1] = lerp(ey, _ie[1], w); _ie[2] = lerp(ez, _ie[2], w);
    _it[0] = lerp(tx, _it[0], w); _it[1] = lerp(ty, _it[1], w); _it[2] = lerp(tz, _it[2], w);
    fov = lerp(1.0, fov, w);
  }
  camLook(_ie[0], _ie[1], _ie[2], _it[0], _it[1], _it[2], fov);
  Cam.yaw = p[3]; Cam.y = p[1];
  Cam.snapNext = false;
}

// ---------- 表彰台を、画面の rect（CSS ピクセル）の中に おさまるように映す ----------
// P: podiumPos()（台のまん中と向き）。台の前（+z がわ）から少し見下ろす
function camPodium(P, rect, W, H, t) {
  const fov = 0.62, ty = Math.tan(fov / 2), tx = ty * (W / H);
  const yaw = P[3] + Math.PI, fx = Math.sin(yaw), fz = Math.cos(yaw);
  // 映したい大きさ：はば 10 m・高さ 5.4 m（台とカート）
  const D = Math.max(5.2 / (tx * (rect.w / W)), 2.7 / (ty * (rect.h / H)), 8);
  const cx = P[0], cy = P[1] + 1.6, cz = P[2];
  // rect のまん中に 台のまん中がくるよう、カメラごと横・たてに ずらす
  const nx = ((rect.x + rect.w / 2) / W) * 2 - 1, ny = 1 - ((rect.y + rect.h / 2) / H) * 2;
  const rxv = -(-fz), rzv = -fx; // カメラの右（台を前から見たとき）
  const sx = -nx * D * tx, sy = -ny * D * ty;
  const sway = Math.sin(t * 0.4) * 0.6;
  const ex = cx + fx * D + rxv * (sx + sway), ey = cy + D * 0.16 + sy, ez = cz + fz * D + rzv * (sx + sway);
  camLook(ex, ey, ez, cx + rxv * sx, cy + sy, cz + rzv * sx, fov);
}
