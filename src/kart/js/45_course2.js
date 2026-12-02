// コース2「こおりの ゆうやけライン」：夕やけの雪原の空島
// 北の高台（スタート）→ 東の長い下り坂のつづら折り（ヘアピン2つ）→ 南の凍った湖（すべる）→ 西の長い上り坂 → 高台へ
// 道の上に雪だるま（よける）。ヘアピン2つめの内がわの雪原は、加速どんぐりで抜けるとショートカット
{
  const M = mapPt;
  defineCourse(mapDefs({
    id: 1,
    name: 'こおりの ゆうやけライン',
    short: 'ゆうやけの雪原。凍った湖はつるつる！',
    laps: 3,
    seed: 23,
    terCell: 3,
    baseY: 3,
    pts: [
      M(-10, 20, 100, { w: 8, bk: 1, wl: 0, wr: 0, m: 30 }),  // 0 スタート（高台を東へ）
      M(40, 20, 104),
      M(90, 19.5, 102, { w: 7.5 }),                          // 雪だるまの並ぶ直線
      M(135, 18, 88),
      M(160, 16, 60, { w: 7 }),                              // 下り坂のはじまり
      M(166, 14, 25),
      M(158, 12, -6, { w: 7.5 }),                            // ヘアピン1（右）
      M(137, 11, -20),
      M(117, 10, -6),
      M(112, 9, 25, { w: 7 }),
      M(102, 8, 52, { w: 7.5 }),                             // ヘアピン2（左）
      M(80, 7, 60),
      M(62, 6, 42),
      M(58, 4.5, 5, { w: 7.5 }),                             // 下りの直線（ジャンプ台）
      M(62, 2.2, -32),
      M(55, 0.4, -64, { ice: 1, w: 8.5, m: 34 }),            // 凍った湖（すべる）
      M(32, 0, -86),
      M(0, 0, -92),
      M(-30, 0.3, -80, { ice: 0, w: 8 }),
      M(-60, 3, -60, { w: 7.5 }),                            // 西の上り坂
      M(-76, 7, -25, { m: 4, wl: 0, wr: 1.2 }),              // がけの上（右は雲海。さくあり）
      M(-76, 11, 15),
      M(-68, 15, 50, { m: 26, wr: 0 }),
      M(-50, 18, 82, { w: 8 }),
      M(-30, 19.6, 97),
    ],
    blobs: [
      { X: 40, Y: 70, r: 70, h: 14 },        // 北の高台
      { X: 135, Y: 60, r: 50, h: 9 },
      { X: 140, Y: 20, r: 40, h: 6 },        // ヘアピン1 のあたり
      { X: 86, Y: 22, r: 34, h: 4 },         // ヘアピン2 の内がわ（ショートカットの雪原）
      { X: 22, Y: -72, r: 46, flat: -0.15, ice: true }, // 凍った湖
      { X: -40, Y: 20, r: 40, h: 8 },
      { X: 10, Y: 20, r: 40, h: 6 },
      { X: -20, Y: -40, r: 30, h: 1 },
      { X: -50, Y: -8, r: 24, h: 5 },
      { X: 22, Y: -8, r: 26, h: 3 },
    ],
    ramps: [{ at: 13.35, len: 7, h: 1.3, kick: 5.5 }],
    dashes: [{ at: 4.3, len: 5, d: 0, hw: 2 }, { at: 9.3, len: 5, d: 0, hw: 2 }, { at: 19.4, len: 5, d: 2.5, hw: 1.8 }, { at: 21.2, len: 5, d: -2.5, hw: 1.8 }],
    boxes: [
      { at: 1.4, d: [-5, -2.5, 0, 2.5, 5] },
      { at: 7.8, d: [-4.5, -1.5, 1.5, 4.5] },
      { at: 14.4, d: [-5, -2.5, 0, 2.5, 5] },
      { at: 20.5, d: [-4.5, -1.5, 1.5, 4.5] },
    ],
    // 雪だるま（道の上。左右にずらして置き、すりぬけて走る）
    colliders: [
      { at: 2.25, d: -3.2, r: 1.1, h: 2.6, kind: 'snowman' },
      { at: 2.6, d: 3.0, r: 1.1, h: 2.6, kind: 'snowman' },
      { at: 2.95, d: -2.4, r: 1.1, h: 2.6, kind: 'snowman' },
      { at: 16.5, d: 3.5, r: 1.1, h: 2.6, kind: 'snowman' },
      { at: 17.3, d: -3.8, r: 1.1, h: 2.6, kind: 'snowman' },
      { at: 22.3, d: 2.8, r: 1.1, h: 2.6, kind: 'snowman' },
    ],
    pal: {
      roadA: 0x9a92ae, roadB: 0xa59dba, kerbA: 0x4f8fd0, kerbB: 0xf6f6ff, cline: 0xfff2c8,
      grass: 0xf4f2fb, grassDk: 0xdcdcee, grassLt: 0xffffff, sand: 0xd9e6f2, ice: 0xbfe6fb, iceRoad: 0xc7e8fa,
      rock: 0x9a8aa6, rockDk: 0x5e5070, bridgeSide: 0xb7a5c8, bridgeUnder: 0x7a6890, pillarLo: 0x6a5c80, pillarHi: 0xb7a5c8,
      wallA: 0xf6f6ff, wallB: 0xe8708a, wallTop: 0xffd6a0,
      cloudLo: 0xf2c6c8, cloudTop: 0xffe6d6, cloudFar: 0xffd2b8,
    },
    // 夕やけ：低い太陽（西）、だいだい色の光、むらさきの空
    env: {
      top: [0.36, 0.33, 0.62], bottom: [0.98, 0.72, 0.62], sun: [1.0, 0.55, 0.3], fogCol: [0.98, 0.72, 0.6], fog: [80, 320],
      light: [0.75, 0.32, 0.2], lightCol: [1.0, 0.74, 0.52], ambLo: [0.55, 0.42, 0.5], ambHi: [0.55, 0.6, 0.95],
    },
  }));

  // ---- 飾り（動かない物は 1 つの Geo にまとめる）----
  COURSES[1].decor = function (g) {
    const K = CourseKit, rng = makeRng(201);
    const snow = hex(0xfbfaff), snowSh = hex(0xd8dcf0), pine = hex(0x2f6a5a), pineDk = hex(0x1f4a44), bark = hex(0x7a5240);
    // もみの木（雪をかぶった三段）
    const fir = (x, z, s) => {
      const y = K.H(x, z) - 0.2;
      g.cyl(T(x, y, z, 0.3 * s, 1.2 * s, 0.3 * s), bark, 6);
      for (let k = 0; k < 3; k++) {
        const r = (1.9 - k * 0.5) * s, yy = y + (1 + k * 1.15) * s;
        g.cyl(T(x, yy, z, r, 1.7 * s, r), (p, n) => (p[1] > 0.55 ? snow : mixc(pineDk, pine, clamp(p[1] * 2, 0, 1))), 7, { top: 0, flat: true });
      }
      Track.colliders.push({ x, z, y, r: 0.5 * s, h: 5 * s });
    };
    // 雪のかたまり（小さな丘）
    const drift = (x, z, s) => g.sphere(T(x, K.H(x, z) - 0.3 * s, z, 1.6 * s, 0.7 * s, 1.3 * s, rng() * 3), (p) => mixc(snowSh, snow, p[1] * 0.5 + 0.5), 8, 5, { flat: true });
    K.scatter(rng, 1100, 6, (x, z) => {
      if (Track.terSurf(x, z) === SURF.ICE) return;
      const r = rng();
      if (r < 0.2 && K.far(x, z, 9)) fir(x, z, 0.9 + rng() * 0.7);
      else if (r < 0.32) drift(x, z, 0.6 + rng() * 0.8);
    });
    // 雪だるま（道の上の当たる物）
    for (const c of Track.colliders) {
      if (c.kind !== 'snowman') continue;
      const { x, z } = c, y = c.y - 0.1, yaw = rng() * TAU;
      g.sphere(T(x, y + 0.9, z, 1.15, 1.0, 1.15), (p) => mixc(snowSh, snow, p[1] * 0.5 + 0.5), 12, 8);
      g.sphere(T(x, y + 2.15, z, 0.78, 0.74, 0.78), (p) => mixc(snowSh, snow, p[1] * 0.5 + 0.5), 12, 8);
      g.cyl(T(x, y + 2.7, z, 0.55, 0.12, 0.55), hex(0x3a3048), 10);
      g.cyl(T(x, y + 2.75, z, 0.38, 0.6, 0.38), hex(0x3a3048), 10);
      g.cyl(T(x, y + 2.82, z, 0.39, 0.12, 0.39), hex(0xe8534a), 10);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      g.cyl(T(x + fx * 0.7, y + 2.15, z + fz * 0.7, 0.1, 0.45, 0.1, yaw, Math.PI / 2), hex(0xff8a3a), 6, { top: 0 });
      for (const sd of [-1, 1]) g.sphere(T(x + fx * 0.62 - fz * sd * 0.25, y + 2.35, z + fz * 0.62 + fx * sd * 0.25, 0.09, 0.09, 0.09), hex(0x2a2a38), 5, 3);
      g.cyl(T(x, y + 1.62, z, 0.82, 0.25, 0.82), hex(0x4f8fd0), 10);
      // 枝のうで
      for (const sd of [-1, 1]) g.cyl(T(x - fz * sd * 0.9, y + 1.5, z + fx * sd * 0.9, 0.06, 1.0, 0.06, yaw, 0, sd * 1.0), bark, 4);
    }
    // ヘアピンの手前の 矢印の看板（外がわ）
    const sign = (at, sd, dir) => {
      const i = Track.idxAt(Track.sAt(at));
      const p = Track.pointAt(i, sd * (Track.w[i] + KERB_W + 1.4));
      const yw = Track.yaw[i] + Math.PI;
      for (const o of [-1.2, 1.2]) g.cyl(T(p[0] + Math.cos(yw) * o, p[1] - 0.2, p[2] - Math.sin(yw) * o, 0.08, 1.4, 0.08), bark, 5);
      g.box(T(p[0], p[1] + 1.5, p[2], 3, 1, 0.12, yw), hex(0xfff2c8));
      // 赤い「く」の字を 3 つ（曲がる向き）。板の両面に見えるよう 少し厚く
      const rx = Math.cos(yw), rz = -Math.sin(yw);
      for (let k = -1; k <= 1; k++) for (const v of [-1, 1]) {
        const o = k * 0.9 + dir * 0.1;
        g.box(T(p[0] + rx * o, p[1] + 1.5 + v * 0.2, p[2] + rz * o, 0.18, 0.5, 0.2, yw, 0, v * dir * 0.6), hex(0xe8534a));
      }
    };
    sign(5.6, 1, -1); sign(6.2, 1, -1); sign(9.7, -1, 1); sign(10.3, -1, 1);
    // 遠くの雪山（夕日にそまる）
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * TAU + rng() * 0.3, r = 300 + rng() * 60;
      const x = Math.cos(a) * r - 20, z = Math.sin(a) * r, h = 60 + rng() * 70, rr = 60 + rng() * 40;
      g.cyl(T(x, -40, z, rr, h + 40, rr * 0.9), (p) => (p[1] > 0.7 ? hex(0xffe8e0) : mixc(hex(0x6a5a90), hex(0xc8a0c0), p[1])), 9, { top: 0, flat: true });
    }
    // 山小屋（高台。えんとつ）
    {
      const X = 60, Y = 75, x = -X, z = Y, y = K.H(x, z) - 0.3;
      g.box(T(x, y + 1.6, z, 7, 3.2, 5, 0.3), hex(0x9a6a48));
      g.box(T(x, y + 4.0, z, 8, 0.4, 6, 0.3, 0, 0), snow);
      g.cyl(T(x, y + 3.2, z, 4.6, 2.4, 3.6, 0.3 + Math.PI / 4), (p, n) => (n[1] > 0.3 ? snow : hex(0x7a4a3a)), 4, { top: 0, flat: true });
      g.box(T(x + 1.8, y + 5, z + 1.2, 0.8, 2.4, 0.8, 0.3), hex(0x8a8090));
      g.box(T(x - 3.5, y + 1.2, z + 1.4, 0.1, 1.2, 1.2, 0.3), hex(0xffd27a));
      Track.colliders.push({ x, z, y, r: 4.5, h: 6 });
    }
    // 湖のまん中の 氷のかけら
    for (let k = 0; k < 14; k++) {
      const a = rng() * TAU, r = rng() * 26, x = -(22 + Math.cos(a) * r), z = -72 + Math.sin(a) * r;
      if (!K.far(x, z, 4)) continue;
      const s = 0.6 + rng() * 1.2;
      g.cyl(T(x, -0.3, z, s, s * (1.5 + rng() * 2), s, rng() * 3), (p) => mixc(hex(0x9fd8f5), hex(0xeaf8ff), p[1]), 5, { top: 0.2, flat: true });
    }
    // ランタンの柱（光る所は decorGlow）
    for (let i = 0; i < Track.N; i += 26) {
      if (Track.mg[i] < 4 || Track.wr[i] > 0.3) continue;
      const sd = (i / 26) % 2 ? 1 : -1;
      const p = Track.pointAt(i, sd * (Track.w[i] + KERB_W + 2));
      const y = K.H(p[0], p[2], p[1]);
      g.cyl(T(p[0], y - 0.1, p[2], 0.07, 1.4, 0.07), hex(0x3a3048), 5);
      g.cyl(T(p[0], y + 1.85, p[2], 0.36, 0.25, 0.36), hex(0x3a3048), 6, { top: 0 });
    }
    K.startGate(g, hex(0x4f8fd0), hex(0x3a3048), hex(0xf6f6ff));
  };
  // 光る物：道ばたの ランタン
  COURSES[1].decorGlow = function (g) {
    for (let i = 0; i < Track.N; i += 26) {
      if (Track.mg[i] < 4 || Track.wr[i] > 0.3) continue;
      const sd = (i / 26) % 2 ? 1 : -1;
      const p = Track.pointAt(i, sd * (Track.w[i] + KERB_W + 2));
      const y = CourseKit.H(p[0], p[2], p[1]);
      g.box(T(p[0], y + 1.6, p[2], 0.42, 0.55, 0.42, Track.yaw[i]), hex(0xffc070));
    }
  };
}
