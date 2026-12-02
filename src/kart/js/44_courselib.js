// コース2〜4 で使う小道具：地図の向きの座標、飾りづくり（スタートの門・歯車の形・星空 など）
// 制御点・飾りの位置は「地図の向き」（X 右、Y 上＝北）で書き、ワールドでは x = -X, z = Y になる（45_course1.js と同じ）
const mapPt = (X, y, Y, o) => [-X, y, Y, o];
// blobs / colliders の地図の向きの座標を、ワールドに直す
function mapDefs(def) {
  for (const b of def.blobs || []) if (b.X !== undefined) { b.x = -b.X; b.z = b.Y; }
  return def;
}

const CourseKit = {
  // 地面の高さ（島の外は y0）
  H(x, z, y0 = 0) { const h = Track.terH(x, z); return h === null ? y0 : h; },
  // 道から m より遠いか
  far(x, z, m) {
    const i = Track.nearest(x, z, null, 3);
    if (i < 0) return true;
    return Math.hypot(x - Track.px[i], z - Track.pz[i]) > Track.w[i] + m;
  },
  // 地面のまわり 3 m も地面か（がけのふちに物を置かない）
  solid(x, z) {
    for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) if (Track.terH(x + a, z + b) === null) return false;
    return true;
  },
  // 島の上のでたらめな点を n 回えらんで fn(x, z) を呼ぶ（道から m 以上はなれた所だけ）
  scatter(rng, n, m, fn) {
    const T1 = Track.ter;
    for (let k = 0; k < n; k++) {
      const x = T1.x0 + rng() * T1.nx * T1.cell, z = T1.z0 + rng() * T1.nz * T1.cell;
      if (!this.solid(x, z) || !this.far(x, z, m)) continue;
      fn(x, z);
    }
  },
  // スタートの門とチェックの帯（色はコースごと）
  startGate(g, colA, colB, post) {
    const i = 0, w = Track.w[0] + 2.2;
    const a = Track.pointAt(i, -w), b = Track.pointAt(i, w);
    for (const p of [a, b]) g.cyl(T(p[0], p[1] - 0.2, p[2], 0.5, 7, 0.5), post, 10);
    const yw = Track.yaw[0];
    const c = [(a[0] + b[0]) / 2, a[1] + 6.8, (a[2] + b[2]) / 2];
    g.box(T(c[0], c[1], c[2], w * 2 + 1, 1.4, 0.6, yw), (p, n) => (n[1] > 0.5 || n[1] < -0.5 ? colA : (Math.floor((p[0] + 0.5) * 16) + Math.floor((p[1] + 0.5) * 2)) % 2 ? COL.white : colB));
    const hw = Track.w[0];
    for (let k = 0; k < 16; k++) for (let r = 0; r < 2; r++) {
      const d = -hw + (k + 0.5) * (hw * 2 / 16);
      const p = Track.pointAt(i + r - 1, d);
      g.box(T(p[0], p[1] + 0.035, p[2], hw * 2 / 16, 0.02, 1, yw), (k + r) % 2 ? COL.white : colB);
    }
    Track.colliders.push({ x: a[0], z: a[2], y: a[1], r: 0.6, h: 7 }, { x: b[0], z: b[2], y: b[1], r: 0.6, h: 7 });
  },
  // 歯車の形（XZ 平面、中心が原点、厚み th）。歯の数 n、半径 R
  gear(g, R, n, th, col, colDk, toothR = 0.9) {
    g.cyl(T(0, 0, 0, R, th, R), (p, nn) => (nn[1] > 0.5 ? col : colDk), Math.max(12, n * 2));
    g.cyl(T(0, th, 0, R * 0.35, 0.15, R * 0.35), colDk, 12);
    for (let k = 0; k < n; k++) {
      const a = k * TAU / n;
      g.box(T(Math.cos(a) * (R + toothR * 0.4), th / 2, Math.sin(a) * (R + toothR * 0.4), toothR * 2, th, toothR * 1.5, -a), { top: col, side: colDk });
    }
    // 穴（見た目だけ）
    for (let k = 0; k < 5; k++) {
      const a = k * TAU / 5 + 0.3;
      g.cyl(T(Math.cos(a) * R * 0.62, th + 0.01, Math.sin(a) * R * 0.62, R * 0.16, 0.02, R * 0.16), colDk, 8);
    }
  },
  // 星空（光る小さな点。遠くの大きな球の上にまく）
  stars(g, rng, n, cx, cz, rad, col) {
    for (let k = 0; k < n; k++) {
      const a = rng() * TAU, e = 0.08 + rng() * 1.2;
      const x = cx + Math.cos(a) * Math.cos(e) * rad, z = cz + Math.sin(a) * Math.cos(e) * rad, y = Math.sin(e) * rad * 0.8 - 20;
      const s = 0.8 + rng() * 1.6;
      const c = mixc(col, COL.white, rng());
      g.sphere(T(x, y, z, s, s, s), c, 4, 2, { flat: true });
    }
  },
};
