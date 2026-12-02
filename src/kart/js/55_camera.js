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
