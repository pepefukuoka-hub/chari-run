// コース1「そよかぜサーキット」：草原の空島。風車の丘・塔・雲海の上の橋・Uの字カーブ（草地を抜けるとショートカット）
// 制御点は「地図の向き」（X 右、Y 上＝北）で書き、M() でワールド座標（x = -X, z = Y）に直す
// （ワールドでは 北を向いたとき 右が -x なので。こうするとミニマップと見た目の左右がそろう）
{
  const M = (X, y, Y, o) => [-X, y, Y, o];
  defineCourse({
    id: 0,
    name: 'そよかぜサーキット',
    laps: 3,
    seed: 11,
    terCell: 3,
    baseY: -0.6,
    pts: [
      M(0, 0, -10, { w: 8, bk: 1, wl: 0, wr: 0, m: 30 }),   // 0 スタート
      M(0, 0, 40),
      M(12, 0.6, 80, { w: 7.5 }),
      M(45, 3, 100),
      M(90, 6, 104),                                       // 丘をのぼる
      M(124, 7, 92),
      M(140, 6.4, 64),                                     // 丘の上（風車）
      M(128, 4.4, 38, { w: 7 }),                           // S字
      M(142, 2.6, 12),
      M(172, 2.4, -2, { m: 26 }),
      M(206, 3.2, 2, { m: 0, wl: 1.2, wr: 1.2, w: 7 }),    // 雲海の上の橋（壁あり）
      M(240, 4, -18),
      M(250, 4, -58, { m: 0 }),
      M(236, 3.2, -94, { m: 3, wl: 0, wr: 0, w: 7.5 }),    // 島のはしのカーブ（外は雲海。壁なし）
      M(204, 2, -116, { m: 18 }),
      M(166, 1.2, -116, { m: 30, w: 8 }),                  // ジャンプ台のある直線
      M(132, 0.6, -120, { w: 7.5 }),                       // Uの字の入口（ショートカットの草地）
      M(116, 0.2, -146),
      M(92, 0, -166),                                      // Uの字の底（塔）
      M(68, 0.2, -150),
      M(60, 0.6, -122),                                    // Uの字の出口
      M(40, 0.6, -100),
      M(12, 0.3, -90, { w: 8 }),
      M(0, 0, -62),
    ],
    // 地面を足す場所（地図の向き。h は もり上がり）
    blobs: [
      { X: 96, Y: 64, r: 34, h: 5 },     // 風車の丘
      { X: 95, Y: -118, r: 40, h: 0 },   // Uの字の中とショートカットの草地
      { X: 60, Y: 0, r: 60, h: 1 },      // まん中の草原
      { X: 175, Y: -60, r: 34, h: 1.5 }, // 橋の内がわ
      { X: 215, Y: -80, r: 18, h: 0.5 },
      { X: 100, Y: -62, r: 34, h: 0.8 },  // 南の草原（穴をふさぐ）
      { X: 40, Y: -60, r: 30, h: 0.5 },
      { X: 138, Y: -32, r: 30, h: 0.6 },
    ],
    ramps: [{ at: 14.55, len: 7, h: 1.2, kick: 5.5 }],
    dashes: [{ at: 11.0, len: 5, d: 0, hw: 2 }, { at: 11.2, len: 5, d: 0, hw: 2 }, { at: 19.6, len: 5, d: -3.5, hw: 1.8 }],
    boxes: [
      { at: 2.6, d: [-5, -2.5, 0, 2.5, 5] },
      { at: 9.3, d: [-4.5, -1.5, 1.5, 4.5] },
      { at: 15.6, d: [-5, -2.5, 0, 2.5, 5] },
      { at: 21.3, d: [-5, -2.5, 0, 2.5, 5] },
    ],
    // 空の色など
    env: {
      top: [0.27, 0.55, 0.93], bottom: [0.92, 0.95, 0.99], sun: [1.0, 0.86, 0.62], fogCol: [0.8, 0.89, 0.97], fog: [90, 340],
    },
  });
}

// 地図の向きの座標を、定義のあとでワールドに直す（blobs と 飾りの位置）
for (const c of COURSES) if (c && c.blobs) for (const b of c.blobs) if (b.X !== undefined) { b.x = -b.X; b.z = b.Y; }

// ---- 飾り（そよかぜサーキット）----
// g：動かない飾りを足す Geo。当たる物は Track.colliders に足す。動く物（風車の羽根）は Course.dyn に入れる
COURSES[0].decor = function (g, T0) {
  const rng = makeRng(77);
  const col = Track.colliders;
  const mapP = (X, Y) => [-X, Y];
  const H = (x, z) => { const h = Track.terH(x, z); return h === null ? 0 : h; };
  const farFromRoad = (x, z, m) => {
    const i = Track.nearest(x, z, null, 3);
    if (i < 0) return true;
    return Math.hypot(x - Track.px[i], z - Track.pz[i]) > Track.w[i] + m;
  };
  // 木（丸いこんもり）
  const tree = (x, z, s) => {
    const y = H(x, z);
    g.cyl(T(x, y - 0.2, z, 0.35 * s, 2.2 * s, 0.35 * s), COL.trunk, 7);
    const lc = (p) => mixc(COL.leafDk, COL.leaf, clamp(p[1] * 0.6 + 0.5, 0, 1));
    g.sphere(T(x, y + 2.6 * s, z, 1.6 * s, 1.4 * s, 1.6 * s), lc, 10, 7, { flat: true });
    g.sphere(T(x + 0.7 * s, y + 3.4 * s, z + 0.2 * s, 1.0 * s, 0.9 * s, 1.0 * s), lc, 8, 6, { flat: true });
    col.push({ x, z, r: 0.6 * s, h: 4 * s });
  };
  // 花
  const flowers = (x, z) => {
    const y = H(x, z) + 0.05;
    const c = [COL.flowerR, COL.flowerY, COL.flowerW][Math.floor(rng() * 3)];
    for (let k = 0; k < 5; k++) {
      const a = rng() * TAU, r = rng() * 1.5;
      g.sphere(T(x + Math.cos(a) * r, y + 0.15, z + Math.sin(a) * r, 0.16, 0.1, 0.16), c, 5, 3, { flat: true });
    }
  };
  for (let n = 0; n < 900; n++) {
    const T1 = Track.ter;
    const x = T1.x0 + rng() * T1.nx * T1.cell, z = T1.z0 + rng() * T1.nz * T1.cell;
    if (Track.terH(x, z) === null || Track.terH(x + 3, z) === null || Track.terH(x - 3, z) === null || Track.terH(x, z + 3) === null || Track.terH(x, z - 3) === null) continue;
    if (!farFromRoad(x, z, 6)) continue;
    if (rng() < 0.16 && farFromRoad(x, z, 9)) tree(x, z, 0.8 + rng() * 0.6);
    else if (rng() < 0.5) flowers(x, z);
  }
  // 風車（丘の上）
  {
    const [x, z] = mapP(96, 66);
    const y = H(x, z) - 0.3;
    const st = (p, n) => (n[1] > 0.5 ? hex(0xd8604a) : mixc(hex(0xe9dcc6), hex(0xfff6e6), clamp(p[1], 0, 1)));
    g.cyl(T(x, y, z, 3.2, 11, 3.2), st, 12, { top: 0.62 });
    g.cyl(T(x, y + 11, z, 2.4, 2.6, 2.4), hex(0xd8604a), 12, { top: 0 });
    g.box(T(x - 2.0, y + 1.6, z, 0.2, 3.0, 1.8), hex(0x8c6446)); // とびら（西むき）
    col.push({ x, z, r: 3.3, h: 14 });
    Course.dyn.push({ kind: 'mill', x: x - 0.0, y: y + 9.2, z: z - 3.3, yaw: Math.PI });
  }
  // 小さい風車（遠くの島がわ）
  for (const [X, Y, ry] of [[40, 40, 0.5], [30, -40, 2.4], [175, -55, 1.2]]) {
    const [x, z] = mapP(X, Y);
    const y = H(x, z) - 0.2;
    g.cyl(T(x, y, z, 1.4, 6, 1.4), (p, n) => (n[1] > 0.5 ? hex(0x4f8fd0) : hex(0xf3ead8)), 10, { top: 0.7 });
    g.cyl(T(x, y + 6, z, 1.2, 1.4, 1.2), hex(0x4f8fd0), 10, { top: 0 });
    col.push({ x, z, r: 1.5, h: 8 });
    Course.dyn.push({ kind: 'mill', x: x + Math.sin(ry) * 1.6, y: y + 5, z: z + Math.cos(ry) * 1.6, yaw: ry, s: 0.5 });
  }
  // 塔（Uの字の中・スタートの近く）
  const tower = (X, Y, hgt, cap) => {
    const [x, z] = mapP(X, Y);
    const y = H(x, z) - 0.3;
    const stc = (p, n) => (n[1] > 0.5 ? COL.stone : Math.floor(p[1] * 8) % 2 ? COL.stone : shade(COL.stone, 0.92));
    g.cyl(T(x, y, z, 2.6, hgt, 2.6), stc, 12, { flat: true });
    for (let k = 0; k < 10; k++) { const a = k * TAU / 10; g.box(T(x + Math.cos(a) * 2.5, y + hgt + 0.4, z + Math.sin(a) * 2.5, 0.9, 0.8, 0.9, -a), COL.stone); }
    g.cyl(T(x, y + hgt + 0.8, z, 2.0, 3, 2.0), cap, 12, { top: 0 });
    g.cyl(T(x, y + hgt + 3.8, z, 0.06, 2, 0.06), COL.white, 4);
    g.box(T(x + 0.6, y + hgt + 5.3, z, 1.2, 0.6, 0.05), COL.flowerR);
    col.push({ x, z, r: 2.7, h: hgt + 4 });
  };
  tower(92, -128, 14, hex(0x3fa3c4));
  tower(-24, 20, 10, hex(0xd8604a));
  tower(160, 40, 9, hex(0xd8a03a));
  // スタートのゲート（アーチ）と、チェックの帯
  {
    const i = 0, w = Track.w[0] + 2.2;
    const a = Track.pointAt(i, -w), b = Track.pointAt(i, w);
    for (const p of [a, b]) g.cyl(T(p[0], p[1] - 0.2, p[2], 0.5, 7, 0.5), hex(0xf3ead8), 10);
    const yw = Track.yaw[0];
    const c = [(a[0] + b[0]) / 2, a[1] + 6.8, (a[2] + b[2]) / 2];
    g.box(T(c[0], c[1], c[2], w * 2 + 1, 1.4, 0.6, yw), (p, n) => (n[1] > 0.5 || n[1] < -0.5 ? hex(0xd8604a) : (Math.floor((p[0] + 0.5) * 16) + Math.floor((p[1] + 0.5) * 2)) % 2 ? COL.white : hex(0x2a2a38)));
    // 地面のチェック（道の上に薄い板）
    const hw = Track.w[0];
    for (let k = 0; k < 16; k++) for (let r = 0; r < 2; r++) {
      const d = -hw + (k + 0.5) * (hw * 2 / 16);
      const p = Track.pointAt(i + r - 1, d);
      g.box(T(p[0], p[1] + 0.035, p[2], hw * 2 / 16, 0.02, 1, yw), (k + r) % 2 ? COL.white : hex(0x2a2a38));
    }
    col.push({ x: a[0], z: a[2], r: 0.6, h: 7 }, { x: b[0], z: b[2], r: 0.6, h: 7 });
  }
  // 小さな旗（道ばた）
  for (let k = 0; k < 26; k++) {
    const i = Math.floor(rng() * Track.N);
    if (Track.mg[i] < 4) continue;
    const sd = rng() < 0.5 ? -1 : 1;
    const p = Track.pointAt(i, sd * (Track.w[i] + KERB_W + 2.5));
    const y = H(p[0], p[2]);
    g.cyl(T(p[0], y - 0.1, p[2], 0.07, 3.2, 0.07), COL.white, 5);
    g.box(T(p[0], y + 2.7, p[2] + 0.5, 0.05, 0.7, 1.0, Track.yaw[i]), [COL.flowerR, hex(0x4fa8e6), COL.flowerY][k % 3]);
  }
  void T0;
};
