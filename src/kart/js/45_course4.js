// コース4「ねじまき タワーサーキット」：ボスの時計塔のまわりを、らせんで登って下る（いちばん難しい）
// スタート → 塔のまわりの内がわのらせん（左回りに 1 周半のぼる）→ 頂上の「回る歯車の床」→
// 外がわのらせん（左回りに 1 周とすこし下る。外のふちで歯車が回る）→ 西の島のヘアピン（内がわを抜けるとショートカット）→ スタート
// 道はせまい（はば 5）。らせんは上下に重なるので、高さの差を 14 m 以上あける
{
  const M = mapPt;
  const RI = 40, RO = 66;          // 内がわ・外がわのらせんの半径
  const TOP = 24;                  // 頂上の高さ
  const deg = Math.PI / 180;
  const ring = (R, a, y, o) => M(Math.cos(a * deg) * R, y, Math.sin(a * deg) * R, o);
  const pts = [
    M(-96, 0, -40, { w: 6.5, bk: 1, wl: 0, wr: 0, m: 0 }),  // 0 スタート（東南東へ。外のらせんの下をくぐる）
    M(-62, 0, -40),
  ];
  // 内がわのらせん：θ = -120° から 左回りに 540°、高さ 0 → TOP（30° ごと）
  for (let a = -120, k = 0; a <= 420; a += 30, k++) {
    const o = k === 0 ? { w: 5, wl: 1, wr: 1, bk: 0.6 } : undefined;
    pts.push(ring(RI, a, TOP * (a + 120) / 540, o));
  }
  // 頂上：回る歯車の床をこえて、外がわへ（右・左の S 字）
  pts.push(M(10, TOP, 56, { w: 6.5, bk: 0, wl: 0, wr: 0 }));
  // 外がわのらせん：θ = 116° から 左回りに 384°、高さ TOP → 0.5
  const A0 = 116, A1 = 500;
  for (let a = A0; a <= A1; a += 28) {
    const y = TOP - (TOP - 0.5) * (a - A0) / (A1 - A0);
    // 外がわの さく：下に別の道がある所（はじめと終わりの 50°）だけ。ほかは外は雲海
    const stacked = a < A0 + 60 || a > A1 - 70;
    pts.push(ring(RO, a, y, { w: 5.5, wl: 1, wr: stacked ? 1 : 0 }));
  }
  // 西の島のヘアピン → スタート
  pts.push(M(-78, 0.2, 24, { w: 6.5, wl: 0, wr: 0, m: 0 }));
  pts.push(M(-108, 0, 20, { m: 22 }));
  pts.push(M(-140, 0, 8));
  pts.push(M(-156, 0, -16));
  pts.push(M(-142, 0, -40));
  pts.push(M(-118, 0, -46, { m: 0 }));

  defineCourse(mapDefs({
    id: 3,
    name: 'ねじまき タワーサーキット',
    short: '時計塔のらせん。せまい道と回る歯車！',
    laps: 3,
    seed: 41,
    terCell: 3,
    baseY: -0.5,
    pts,
    blobs: [
      { X: 0, Y: 0, r: 26, h: 0 },          // 塔の足もとの庭
      { X: -126, Y: -14, r: 30, h: 0.3 },    // 西の島（ヘアピンの内がわ＝ショートカット）
    ],
    ramps: [],
    dashes: [{ at: 1.0, len: 5, d: 0, hw: 1.8 }, { at: 9.6, len: 5, d: 0, hw: 1.8 }, { at: 22.4, len: 5, d: -1.5, hw: 1.6 }, { at: 31.2, len: 5, d: 0, hw: 1.8 }],
    boxes: [
      { at: 4.5, d: [-3, 0, 3] },
      { at: 15.5, d: [-3, 0, 3] },
      { at: 26.5, d: [-3, 0, 3] },
      { at: 35.4, d: [-4, -1.3, 1.3, 4] },
    ],
    // 回る歯車（外のらせんの外がわ。歯が道のはしを横切る）
    movers: [
      { at: 24.5, d: 8.2, R: 5, n: 8, spd: 0.9, tooth: 1.0 },
      { at: 28.5, d: 8.2, R: 5, n: 8, spd: -0.9, tooth: 1.0, ph: 0.3 },
    ],
    // 頂上の回る床
    spins: [{ at: 20.9, d: 0, R: 8.5, spd: 0.4 }],
    noPillars: true,
    pal: {
      roadA: 0x7a6a62, roadB: 0x857469, line: 0xf0d9a0, kerbA: 0xc9a040, kerbB: 0x3a3048, cline: 0xffd27a,
      bridgeSide: 0x8a6a4a, bridgeUnder: 0x4a3a40,
      wallA: 0xd8b060, wallB: 0x6a4a6a, wallTop: 0xffe0a0,
      rampA: 0xffd166, rampB: 0xc9603a, rampSide: 0x8a4030, dashA: 0xff8a3a, dashB: 0xffe08a,
      grass: 0x9a8c86, grassDk: 0x7e706c, grassLt: 0xb0a39a, sand: 0xc2a888,
      rock: 0x8a7468, rockDk: 0x4e3e48, cloudLo: 0x8a6a8a, cloudTop: 0xd8a8b0, cloudFar: 0xb8889a,
    },
    // あらしの前の夕ぐれ：むらさきと だいだい
    env: {
      top: [0.22, 0.16, 0.36], bottom: [0.85, 0.5, 0.45], sun: [1.0, 0.5, 0.25], fogCol: [0.7, 0.45, 0.5], fog: [70, 300],
      light: [0.5, 0.45, -0.6], lightCol: [1.0, 0.78, 0.6], ambLo: [0.45, 0.32, 0.38], ambHi: [0.5, 0.48, 0.8],
    },
  }));

  // ---- 飾り ----
  const brass = hex(0xd8a84a), brassDk = hex(0x8a6230), stone = hex(0x9a8a8e), stoneDk = hex(0x6a5a66), roof = hex(0x4a3060);
  // XZ 平面で作った形を、たてに起こす（X 軸のまわりに 90°。前が +Z）
  const upright = (geo) => {
    const P = geo.pos, N = geo.nor;
    for (let k = 0; k < P.length; k += 3) { const y = P[k + 1], z = P[k + 2]; P[k + 1] = -z; P[k + 2] = y; }
    for (let k = 0; k < N.length; k += 3) { const y = N[k + 1], z = N[k + 2]; N[k + 1] = -z; N[k + 2] = y; }
    return geo;
  };
  COURSES[3].decor = function (g) {
    const K = CourseKit, rng = makeRng(401);
    // 時計塔（八角形。帯と窓）
    const TR = 13, TH = 64;
    g.cyl(T(0, -30, 0, TR, TH + 30, TR), (p, n) => (n[1] > 0.5 ? stoneDk : Math.floor(p[1] * 40) % 6 === 0 ? stoneDk : mixc(stoneDk, stone, clamp(0.4 + p[1], 0, 1))), 8, { flat: true });
    g.cyl(T(0, TH, 0, TR + 1.5, 2, TR + 1.5), brass, 8, { flat: true });
    g.cyl(T(0, TH + 2, 0, TR + 1, 20, TR + 1), roof, 8, { top: 0, flat: true });
    g.cyl(T(0, TH + 21, 0, 0.3, 6, 0.3), brass, 6);
    g.sphere(T(0, TH + 27.5, 0, 1.2, 1.2, 1.2), brass, 8, 6);
    Track.colliders.push({ x: 0, z: 0, y: -10, r: TR + 0.5, h: 100 });
    // 時計の文字盤（4 面）
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 8, fx = Math.sin(a), fz = Math.cos(a), r = TR * Math.cos(Math.PI / 8) + 0.2;
      g.disc(T(fx * r, 50, fz * r, 8, 1, 8, a, Math.PI / 2), (p) => (Math.hypot(p[0], p[2]) > 0.9 ? brass : hex(0xfff4dc)), 28);
      for (let h = 0; h < 12; h++) {
        const b = h * TAU / 12, rx = Math.cos(b) * 6.6, ry = Math.sin(b) * 6.6;
        g.box(T(fx * (r + 0.1) + Math.cos(a) * rx, 50 + ry, fz * (r + 0.1) - Math.sin(a) * rx, 0.5, 0.5, 0.2, a, 0, b), hex(0x3a3048));
      }
    }
    // 塔に付いた大きな歯車（ゆっくり回る）と、文字盤の針
    const gearV = (R, n, col, dk) => { const gg = new Geo(); CourseKit.gear(gg, R, n, 0.8, col, dk, R * 0.18); return upright(gg).mesh(); };
    const gearA = gearV(5, 10, brass, brassDk), gearB = gearV(3.4, 8, hex(0xc0a070), brassDk);
    const handH = new Geo().box(T(0, 1.9, 0.35, 0.55, 3.8, 0.2), hex(0x3a3048)).mesh();
    const handM = new Geo().box(T(0, 2.8, 0.45, 0.35, 5.6, 0.2), hex(0x3a3048)).mesh();
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 8, fx = Math.sin(a), fz = Math.cos(a), r = TR * Math.cos(Math.PI / 8) + 0.25;
      Course.dyn.push({ kind: 'spin', ax: 'z', mesh: handH, x: fx * r, y: 50, z: fz * r, yaw: a, spd: -0.05 });
      Course.dyn.push({ kind: 'spin', ax: 'z', mesh: handM, x: fx * r, y: 50, z: fz * r, yaw: a, spd: -0.6 });
      const b = a + Math.PI / 4, gx = Math.sin(b), gz = Math.cos(b);
      Course.dyn.push({ kind: 'spin', ax: 'z', mesh: gearA, x: gx * (TR + 0.2), y: 34, z: gz * (TR + 0.2), yaw: b, spd: 0.3 * (k % 2 ? 1 : -1) });
      Course.dyn.push({ kind: 'spin', ax: 'z', mesh: gearB, x: gx * (TR + 0.2) + gz * 7.6, y: 38.5, z: gz * (TR + 0.2) - gx * 7.6, yaw: b, spd: -0.45 * (k % 2 ? 1 : -1), ph: 0.2 });
    }
    // 内がわのらせんを支える はり（塔から道の下へ）
    for (let i = 0; i < Track.N; i += 16) {
      const p = Track.pointAt(i, 0), r = Math.hypot(p[0], p[2]);
      if (r > 48 || p[1] < 2) continue;
      const a = Math.atan2(p[0], p[2]), len = r - TR + 3;
      g.box(T(Math.sin(a) * (TR + len / 2 - 1), p[1] - 1.6, Math.cos(a) * (TR + len / 2 - 1), 1.0, 1.2, len, a), { top: brassDk, side: brass });
    }
    // 外がわのらせん・橋の柱：真下に道がない所だけ
    for (let i = 0; i < Track.N; i += 26) {
      if (Track.mg[i] > 0.5) continue;
      const p = Track.pointAt(i, 0);
      let clear = true;
      for (let j = 0; j < Track.N; j += 3) {
        if (Track.py[j] > p[1] - 4) continue;
        if (Math.hypot(Track.px[j] - p[0], Track.pz[j] - p[2]) < Track.w[j] + 4) { clear = false; break; }
      }
      if (!clear) continue;
      g.cyl(T(p[0], p[1] - 40, p[2], 0.8, 39, 0.8), (q) => mixc(stoneDk, brassDk, clamp(q[1], 0, 1)), 8);
    }
    // 回る歯車（当たる）と、頂上の回る床
    for (const m of Track.movers) {
      const gg = new Geo();
      CourseKit.gear(gg, m.R - 0.4, m.n, 1.0, brass, brassDk, m.tooth);
      Course.dyn.push({ kind: 'mover', m, mesh: (() => { const q = new Geo(); for (let k = 0; k < gg.pos.length; k += 3) { q.pos.push(gg.pos[k], gg.pos[k + 1] - 0.35, gg.pos[k + 2]); } q.nor = gg.nor; q.col = gg.col; return q.mesh(); })() });
      g.cyl(T(m.x, m.y - 6, m.z, 0.6, 5.6, 0.6), brassDk, 8);
    }
    for (const s of Track.spins) {
      const gg = new Geo();
      gg.cyl(T(0, -0.6, 0, s.R, 0.66, s.R), (p, n) => (n[1] > 0.5 ? (Math.floor((Math.atan2(p[2], p[0]) / TAU + 1) * 16) % 2 ? hex(0xb08a50) : hex(0x9a7444)) : brassDk), 32);
      gg.cyl(T(0, 0.06, 0, 1.6, 0.02, 1.6), brassDk, 12);
      Course.dyn.push({ kind: 'spinFloor', m: s, mesh: gg.mesh() });
    }
    // 西の島の 小さな家
    for (let k = 0; k < 7; k++) {
      const a = rng() * TAU, r = rng() * 8, x = 140 + Math.cos(a) * r, z = -14 + Math.sin(a) * r * 1.6; // ショートカットの通り道（東がわ）はあける
      if (!K.solid(x, z) || !K.far(x, z, 6)) continue;
      const y = K.H(x, z) - 0.2, s = 1 + rng() * 0.5, yw = rng() * TAU;
      g.box(T(x, y + 1.4 * s, z, 3 * s, 2.8 * s, 3 * s, yw), hex(0xe8d8c0));
      g.cyl(T(x, y + 2.8 * s, z, 2.6 * s, 2.6 * s, 2.6 * s, yw + Math.PI / 4), roof, 4, { top: 0, flat: true });
      Track.colliders.push({ x, z, y, r: 2.2 * s, h: 5 * s });
    }
    // 遠くの空に浮かぶ歯車（ゆっくり回る）
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + 0.4, r = 170 + rng() * 60;
      Course.dyn.push({ kind: 'spin', ax: 'z', mesh: k % 2 ? gearA : gearB, x: Math.cos(a) * r, y: 10 + rng() * 40, z: Math.sin(a) * r, yaw: a + Math.PI / 2, spd: 0.15 * (k % 2 ? 1 : -1) });
    }
    K.startGate(g, brass, hex(0x3a3048), stone);
  };
  // 光る物：塔の窓・さくの上のランプ
  COURSES[3].decorGlow = function (g) {
    for (let y = 6; y < 60; y += 11) for (let k = 0; k < 8; k++) {
      if ((k + y) % 3 === 0) continue;
      const a = k * TAU / 8, r = 13 * Math.cos(Math.PI / 8) + 0.05;
      g.box(T(Math.sin(a) * r, y, Math.cos(a) * r, 1.2, 2.2, 0.15, a), hex(0xffd27a));
    }
    for (let i = 0; i < Track.N; i += 20) {
      for (const sd of [-1, 1]) {
        const wd = sd < 0 ? Track.wl[i] : Track.wr[i];
        if (wd < 0.3) continue;
        const p = Track.pointAt(i, sd * (Track.w[i] + wd + 0.18));
        g.sphere(T(p[0], p[1] + 1.45, p[2], 0.3, 0.3, 0.3), hex(0xffc060), 6, 4);
      }
    }
  };
}
