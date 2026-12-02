// コース3「ほしぞら ムーンロード」：夜空にうかぶ光る道
// スタートの島 → 雲海の上の橋 → 左回りのループ（のぼりながら一回り）→ さっき通った橋の上を立体交差 →
// 西の「ふわふわ区間」（重力が弱く、ジャンプ台で長く飛ぶ）→ 壁のない橋（落ちると雲海）→ 月の岩の島（ショートカット）
{
  const M = mapPt;
  defineCourse(mapDefs({
    id: 2,
    name: 'ほしぞら ムーンロード',
    short: '光る道の夜空。ふわふわ区間で大ジャンプ！',
    laps: 3,
    seed: 37,
    terCell: 3,
    baseY: -0.6,
    pts: [
      M(-60, 0, 0, { w: 8, bk: 1, wl: 0, wr: 0, m: 26 }),   // 0 スタート（東へ）
      M(-20, 0, 0, { m: 14 }),
      M(20, 0.2, 0, { m: 0, w: 7.5, wl: 1.2, wr: 1.2 }),     // 立体交差の下
      M(60, 1, 2),
      M(92, 3, 20, { wl: 0 }),                               // ループ（左回り。外がわに さく）
      M(102, 5, 48),
      M(88, 7.5, 74),
      M(60, 9.5, 84),
      M(34, 11.5, 70),
      M(22, 13, 40, { wl: 1.2 }),
      M(20, 14.5, 0),                                        // 立体交差の上
      M(23, 13.5, -38, { wl: 0, wr: 0, w: 7.5 }),            // 壁のない橋
      M(8, 11.5, -72),
      M(-28, 9.5, -88, { gr: 0.45, w: 8 }),                  // ふわふわ区間（重力が弱い）
      M(-75, 7.5, -94),
      M(-122, 5.5, -92, { gr: 1, w: 7.5, m: 3 }),
      M(-180, 4, -90, { m: 9 }),                             // 月の岩の島（外は雲海）
      M(-200, 2.6, -46, { m: 20 }),
      M(-174, 1, -4),
      M(-112, 0.2, 2, { w: 8, m: 26 }),
    ],
    blobs: [
      { X: -70, Y: 10, r: 50, h: 0.5 },     // スタートの島
      { X: -158, Y: -56, r: 40, h: 0.8 },   // 月の岩の島（カーブの内がわを抜けるとショートカット）
    ],
    ramps: [{ at: 13.25, len: 7, h: 1.2, kick: 4.6 }, { at: 14.25, len: 7, h: 1.2, kick: 4.6 }],
    dashes: [{ at: 1.2, len: 5, d: 0, hw: 2 }, { at: 3.4, len: 5, d: 2.4, hw: 1.8 }, { at: 10.4, len: 5, d: 0, hw: 2 }, { at: 18.6, len: 5, d: -2.5, hw: 1.8 }],
    boxes: [
      { at: 2.3, d: [-4.5, -1.5, 1.5, 4.5] },
      { at: 7.5, d: [-4.5, -1.5, 1.5, 4.5] },
      { at: 12.4, d: [-4.5, -1.5, 1.5, 4.5] },
      { at: 17.2, d: [-5, -2.5, 0, 2.5, 5] },
    ],
    noPillars: true,
    pal: {
      roadA: 0x2c2f5a, roadB: 0x33366a, line: 0x9fe8ff, kerbA: 0x6a5acd, kerbB: 0xd8e6ff, cline: 0xffe9a0,
      bridgeSide: 0x3a3c70, bridgeUnder: 0x1e2048,
      wallA: 0xcfe0ff, wallB: 0x7a6cff, wallTop: 0xfff2a8,
      rampA: 0xffe08a, rampB: 0x8a7cff, rampSide: 0x5a4cc0, dashA: 0x5ef0ff, dashB: 0xfff6b0,
      grass: 0x8c8aa8, grassDk: 0x6e6c8c, grassLt: 0xa8a6c2, sand: 0xb4b0cc,
      rock: 0x5c5a7a, rockDk: 0x34325a, cloudLo: 0x3a3c78, cloudTop: 0x6a6cae, cloudFar: 0x4a4c8a,
      glowEdge: 0x7fe6ff,
    },
    // 夜：月あかり（青白く、弱め）。空は こん色、下の雲海は むらさき
    env: {
      top: [0.03, 0.04, 0.14], bottom: [0.2, 0.18, 0.42], sun: [0.55, 0.6, 0.9], fogCol: [0.12, 0.12, 0.3], fog: [70, 330],
      light: [-0.35, 0.8, -0.45], lightCol: [0.55, 0.62, 0.95], ambLo: [0.32, 0.26, 0.5], ambHi: [0.35, 0.42, 0.85],
    },
  }));

  // ---- 飾り ----
  COURSES[2].decor = function (g) {
    const K = CourseKit, rng = makeRng(301);
    const rock = hex(0x6a688c), rockDk = hex(0x45436a);
    // 月の岩（島の上）
    K.scatter(rng, 500, 6, (x, z) => {
      if (rng() < 0.25) {
        const s = 0.6 + rng() * 1.4, y = K.H(x, z);
        g.sphere(T(x, y - 0.3 * s, z, 1.3 * s, 0.8 * s, 1.1 * s, rng() * 3), (p) => mixc(rockDk, rock, p[1] * 0.5 + 0.5), 7, 4, { flat: true });
        if (s > 1.2 && K.far(x, z, 9)) Track.colliders.push({ x, z, y, r: 1.1 * s, h: 1.5 * s });
      }
    });
    // ループの下の 支え（細い柱が雲海へ）
    for (let i = 0; i < Track.N; i += 30) {
      if (Track.mg[i] > 0.5 || Track.py[i] < 2) continue;
      const p = Track.pointAt(i, 0);
      // 真下に別の道がある所には立てない
      let clear = true;
      for (let j = 0; j < Track.N; j += 3) if (Track.py[j] < p[1] - 4 && Math.hypot(Track.px[j] - p[0], Track.pz[j] - p[2]) < Track.w[j] + 4) { clear = false; break; }
      if (!clear) continue;
      g.cyl(T(p[0], p[1] - 34, p[2], 0.7, 33, 0.7), (q) => mixc(hex(0x1e2048), hex(0x4a4c8a), clamp(q[1], 0, 1)), 8);
    }
    // 浮かぶ岩（動く飾り。遠くの空に）
    for (let k = 0; k < 10; k++) {
      const gg = new Geo(0.05);
      const s = 3 + rng() * 5;
      gg.sphere(T(0, 0, 0, s, s * 0.6, s), (p) => mixc(rockDk, rock, p[1] * 0.5 + 0.5), 8, 5, { flat: true });
      gg.cyl(T(0, -s * 1.5, 0, s * 0.8, s * 1.1, s * 0.8), rockDk, 7, { bottom: 0.05, flat: true });
      const a = rng() * TAU, r = 150 + rng() * 80;
      Course.dyn.push({ kind: 'bob', mesh: gg.mesh(), x: 30 + Math.cos(a) * r, y: -5 + rng() * 30, z: -30 + Math.sin(a) * r, spd: 0.4 + rng() * 0.4, ph: rng() * TAU, amp: 1.5 });
    }
    K.startGate(g, hex(0x7a6cff), hex(0x22243e), hex(0xcfe0ff));
  };
  // 光る物：星・月・水晶・ふわふわ区間の光の輪
  COURSES[2].decorGlow = function (g) {
    const K = CourseKit, rng = makeRng(302);
    K.stars(g, rng, 420, 0, -20, 290, hex(0xbcd4ff));
    // 月（大きく、北東の空）
    g.sphere(T(-170, 120, 220, 34, 34, 34), (p) => mixc(hex(0xfff2c0), hex(0xfffbe8), p[1] * 0.5 + 0.5), 20, 12);
    // 水晶（島の上）
    K.scatter(rng, 260, 7, (x, z) => {
      if (rng() > 0.3) return;
      const y = K.H(x, z), c = [hex(0x7fe6ff), hex(0xb98cff), hex(0xff9ce0)][Math.floor(rng() * 3)];
      for (let k = 0; k < 3; k++) {
        const s = 0.35 + rng() * 0.45, h = 1.2 + rng() * 2.4;
        g.cyl(T(x + (rng() - 0.5) * 1.4, y - 0.2, z + (rng() - 0.5) * 1.4, s, h, s, rng() * 3, (rng() - 0.5) * 0.5), (p) => mixc(c, COL.white, p[1] * 0.6), 6, { top: 0, flat: true });
      }
    });
    // ふわふわ区間：道をくぐる光の輪
    for (let i = 0; i < Track.N; i += 22) {
      if (Track.grav[i] > 0.7) continue;
      const p = Track.pointAt(i, 0);
      g.torus(T(p[0], p[1], p[2], 1, 1, 1, Track.yaw[i], Math.PI / 2), hex(0xffe9a0), Track.w[i] + 2.4, 0.22, 28, 5);
    }
  };
}
