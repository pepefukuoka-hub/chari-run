// アリーナ3「ほしふる こおりじま」：夜空の 星の形の島。まん中の 凍った広場から 5 本の橋が のび、
// 先に まるい島。北の島だけ 高い（坂の橋で のぼる）。島と島の間の一部は 細い輪の道で つながる。
// さくは まん中の広場のまわり（橋の入口は あいている）だけ
{
  const ARM = 30, arms = [];
  for (let k = 0; k < 5; k++) arms.push(Math.PI / 2 + k * TAU / 5);
  const pieces = [
    { k: 'sec', x: 0, z: 0, r1: 15, y: 0 },                          // まん中の広場
    { k: 'sec', x: 0, z: 0, r1: 7, y: 0.02, ice: 1, b: -1 },         // まん中の 凍った池
  ];
  arms.forEach((a, k) => {
    const cx = Math.cos(a) * ARM, cz = Math.sin(a) * ARM, high = k === 0;
    pieces.push({ k: 'sec', x: cx, z: cz, r1: 9, y: high ? 2.4 : 0, c: high ? 'b' : 'a', b: high ? -1 : undefined });
    // 橋（まん中 → 島）。ローカルの z が 外向き
    const rot = a - Math.PI / 2, mid = 17.5;
    if (high) pieces.push({ k: 'ramp', x: Math.cos(a) * mid, z: Math.sin(a) * mid, hw: 3, hd: 6.5, y0: 0, y1: 2.4, dir: 'z+', rot });
    else pieces.push({ k: 'rect', x: Math.cos(a) * mid, z: Math.sin(a) * mid, hw: 3, hd: 6.5, y: 0, c: 'c', rot });
    // 2 本の橋に 加速板
    if (k === 2 || k === 3) pieces.push({ k: 'rect', x: Math.cos(a) * mid, z: Math.sin(a) * mid, hw: 1.4, hd: 1.6, y: 0.03, dash: 1, rot, b: -0.5 });
    // 島の外がわの 凍った所
    if (!high) pieces.push({ k: 'sec', x: cx + Math.cos(a) * 3.5, z: cz + Math.sin(a) * 3.5, r1: 3.6, y: 0.02, ice: 1, b: -0.5 });
  });
  // 島と島をつなぐ 細い輪の道（北の高い島の両どなりは つながない）
  for (let k = 1; k < 4; k++) pieces.push({ k: 'sec', x: 0, z: 0, r0: 28, r1: 32, a0: arms[k], a1: arms[k + 1], y: 0, c: 'c' });
  const boxAt = [[0, 9.5], [-8.2, -4.8], [8.2, -4.8]];
  arms.forEach((a) => {
    const cx = Math.cos(a) * ARM, cz = Math.sin(a) * ARM, t = a + Math.PI / 2;
    boxAt.push([cx + Math.cos(t) * 4, cz + Math.sin(t) * 4], [cx - Math.cos(t) * 4, cz - Math.sin(t) * 4]);
  });
  // 輪の道の まんなかにも
  for (let k = 1; k < 4; k++) { const a = (arms[k] + arms[k + 1]) / 2; boxAt.push([Math.cos(a) * 30, Math.sin(a) * 30]); }
  // 島の上の 水晶の柱（当たる）
  const props = [];
  arms.forEach((a, k) => {
    if (k === 0) return;
    props.push({ x: Math.cos(a) * ARM, z: Math.sin(a) * ARM, r: 1.1, h: 3.5, kind: 'crystal' });
  });
  defineArena({
    id: 12,
    name: 'ほしふる こおりじま',
    short: '夜の 星の島。凍った床は すべるよ',
    seed: 121,
    base: 0,
    pieces, boxAt, props,
    fences: arms.map((a, k) => ({ x: 0, z: 0, r: 14.5, a0: a + 0.36, a1: (k < 4 ? arms[k + 1] : arms[0] + TAU) - 0.36 })),
    loop: { x: 0, z: 0, r: 9.8 },
    spawn: { x: 0, z: 0, r: 10, a0: Math.PI / 8 },
    stand: { x: 0, z: -48, y: 8, yaw: 0 },
    apal: {
      floorA: 0x4a4c8a, floorB: 0x55589a, platA: 0x7a6cff, platB: 0x6a5ce6, bridgeA: 0x3a3c70, bridgeB: 0x44478a,
      side: 0x34325a, sideDk: 0x22224a, rim: 0x9fe8ff, rock: 0x5c5a7a, rockDk: 0x34325a, ice: 0xcfeeff, iceB: 0xb4e0f8,
      dashA: 0x5ef0ff, dashB: 0xfff6b0, rampA: 0xffe08a, rampB: 0x8a7cff,
    },
    pal: { cloudLo: 0x3a3c78, cloudTop: 0x6a6cae, cloudFar: 0x4a4c8a },
    env: {
      top: [0.03, 0.04, 0.14], bottom: [0.2, 0.18, 0.42], sun: [0.55, 0.6, 0.9], fogCol: [0.12, 0.12, 0.3], fog: [70, 330],
      light: [-0.35, 0.8, -0.45], lightCol: [0.55, 0.62, 0.95], ambLo: [0.32, 0.26, 0.5], ambHi: [0.35, 0.42, 0.85],
    },
  });
  COURSES[12].decor = function (g) {
    const rng = makeRng(1210);
    const rock = hex(0x6a688c), rockDk = hex(0x45436a);
    for (let k = 0; k < 8; k++) {
      const a = k * TAU / 8 + 0.4 + rng() * 0.3, r = 60 + rng() * 25;
      ArenaKit.isle(g, rng, Math.cos(a) * r, -8 + rng() * 14, Math.sin(a) * r, 3 + rng() * 4, { top: hex(0x8c8aa8), side: rock, dk: rockDk, tree: false });
    }
  };
  COURSES[12].decorGlow = function (g) {
    const rng = makeRng(1211);
    CourseKit.stars(g, rng, 380, 0, 0, 280, hex(0xbcd4ff));
    g.sphere(T(-150, 110, 200, 30, 30, 30), (p) => mixc(hex(0xfff2c0), hex(0xfffbe8), p[1] * 0.5 + 0.5), 20, 12);
    // 水晶の柱（光る）
    for (const o of Track.colliders) {
      if (o.kind !== 'crystal') continue;
      const c = [hex(0x7fe6ff), hex(0xb98cff), hex(0xff9ce0)][Math.floor(rng() * 3)];
      for (let k = 0; k < 4; k++) {
        const s = 0.35 + rng() * 0.4, h = 1.8 + rng() * 1.8;
        g.cyl(T(o.x + (rng() - 0.5) * 1.2, o.y - 0.2, o.z + (rng() - 0.5) * 1.2, s, h, s, rng() * 3, (rng() - 0.5) * 0.4), (p) => mixc(c, COL.white, p[1] * 0.6), 6, { top: 0, flat: true });
      }
    }
    // 橋のふちの 光る点
    for (const a of [Math.PI / 2, Math.PI / 2 + TAU / 5, Math.PI / 2 + 2 * TAU / 5, Math.PI / 2 + 3 * TAU / 5, Math.PI / 2 + 4 * TAU / 5]) {
      const t = a + Math.PI / 2;
      for (let r = 15.5; r <= 23; r += 2.5) for (const s of [-3.1, 3.1]) {
        const x = Math.cos(a) * r + Math.cos(t) * s, z = Math.sin(a) * r + Math.sin(t) * s;
        const y = (Track.terH(x - Math.cos(t) * s * 0.05, z - Math.sin(t) * s * 0.05) ?? 0) + 0.12;
        g.sphere(T(x, y, z, 0.16, 0.16, 0.16), hex(0x9fe8ff), 5, 3);
      }
    }
  };
}
