// アリーナ2「にじいろ だんだんじま」：四角い だんだんの島。まん中は くぼんだ広場（坂で おりる）、
// 東西に 高い見はらし台（坂で のぼる）、北には 見はらし台どうしを つなぐ 橋（さくなし）。
// 南の床には 2 つの 穴（落ちると雲海）
{
  const pieces = [
    { k: 'rect', x: 0, z: 0, hw: 12, hd: 9, y: -2.2, b: -3.8 },                       // まん中の くぼみ
    { k: 'ramp', x: -8, z: 0, hw: 4, hd: 2.6, y0: -2.2, y1: 0, dir: 'x-' },             // くぼみの坂（西）
    { k: 'ramp', x: 8, z: 0, hw: 4, hd: 2.6, y0: -2.2, y1: 0, dir: 'x+' },              // くぼみの坂（東）
    { k: 'rect', x: 0, z: 15.5, hw: 26, hd: 6.5, y: 0 },                                // 北の床
    { k: 'rect', x: 0, z: -11, hw: 26, hd: 2, y: 0 },                                  // 南の床（くぼみぞいの帯）
    { k: 'rect', x: -22, z: -17.5, hw: 4, hd: 4.5, y: 0 },                              // 南の床（すきまで 3 つに）
    { k: 'rect', x: 0, z: -17.5, hw: 14, hd: 4.5, y: 0 },
    { k: 'rect', x: 22, z: -17.5, hw: 4, hd: 4.5, y: 0 },
    { k: 'rect', x: -19, z: 0, hw: 7, hd: 9, y: 0 },                                    // 西の床
    { k: 'rect', x: 19, z: 0, hw: 7, hd: 9, y: 0 },                                     // 東の床
    { k: 'rect', x: -33, z: 0, hw: 7, hd: 30, y: 3.2, c: 'b', b: -1 },                 // 西の見はらし台
    { k: 'rect', x: 33, z: 0, hw: 7, hd: 30, y: 3.2, c: 'b', b: -1 },                  // 東の見はらし台
    { k: 'ramp', x: -21.5, z: 0, hw: 4.5, hd: 2.6, y0: 0, y1: 3.2, dir: 'x-' },        // 見はらし台への坂
    { k: 'ramp', x: 21.5, z: 0, hw: 4.5, hd: 2.6, y0: 0, y1: 3.2, dir: 'x+' },
    { k: 'rect', x: 0, z: 27, hw: 26.2, hd: 2.6, y: 3.2, c: 'c', b: 1.8 },             // 北の橋
    { k: 'rect', x: 0, z: 27, hw: 3, hd: 1.6, y: 3.23, dash: 1, b: 2.4 },              // 橋の加速板
    { k: 'rect', x: -33, z: -22, hw: 1.6, hd: 3, y: 3.23, dash: 1, b: 2.4 },           // 見はらし台の加速板
    { k: 'rect', x: 33, z: 22, hw: 1.6, hd: 3, y: 3.23, dash: 1, b: 2.4 },
  ];
  const boxAt = [
    [-3, -3], [3, -3], [-3, 3], [3, 3],
    [-33, -10], [-33, 10], [33, -10], [33, 10],
    [-10, 27], [10, 27],
    [0, 15.5], [0, -15.5], [-19, 6.5], [19, -6.5], [-22, -16], [22, -16],
  ];
  const fences = [
    { x0: -39.4, z0: -29.4, x1: -39.4, z1: 29.4 }, { x0: 39.4, z0: -29.4, x1: 39.4, z1: 29.4 },
    { x0: -39.4, z0: -29.4, x1: -26.6, z1: -29.4 }, { x0: 26.6, z0: -29.4, x1: 39.4, z1: -29.4 },
    { x0: -12, z0: -21.4, x1: 12, z1: -21.4 },
  ];
  defineArena({
    id: 11,
    name: 'にじいろ だんだんじま',
    short: 'くぼみ・見はらし台・橋。高い所から ねらおう',
    seed: 111,
    base: 0,
    pieces, boxAt, fences,
    loop: { x: 0, z: 0, r: 16 },
    spawn: { x: 0, z: 0, r: 16, a0: Math.PI / 8 },
    stand: { x: 0, z: -40, y: 10, yaw: 0 },
    apal: { floorA: 0xfbe3e8, floorB: 0xf3d0db, platA: 0xc8e8b0, platB: 0xb0dc98, bridgeA: 0xe8c890, bridgeB: 0xd8b070, side: 0xe0b8c8, sideDk: 0xb48ca0 },
    pal: { cloudLo: 0xf5e0ea, cloudTop: 0xffffff, cloudFar: 0xf8eaf2 },
    env: {
      top: [0.42, 0.62, 0.95], bottom: [0.98, 0.86, 0.9], fogCol: [0.96, 0.88, 0.94], fog: [90, 340],
    },
  });
  COURSES[11].decor = function (g) {
    const rng = makeRng(1110);
    for (let k = 0; k < 10; k++) {
      const a = k * TAU / 10 + rng() * 0.3, r = 62 + rng() * 22;
      ArenaKit.isle(g, rng, Math.cos(a) * r, -6 + rng() * 12, Math.sin(a) * r, 4 + rng() * 5, { leaf: hex(0xffb3c8), leafDk: hex(0xe67fa0) });
    }
    // にじの アーチ（北の空の遠く。見た目だけ）
    const rainbow = [0xff7593, 0xffb347, 0xffe066, 0x8ee06a, 0x6fc3ff, 0xb98cff].map(hex);
    rainbow.forEach((c, i) => g.arc(T(0, -14, 95, 1, 1, 1), c, 70 - i * 2.2, 1.1, 0.08, Math.PI - 0.08, 40, 5));
    // 見はらし台の旗
    for (const sx of [-1, 1]) for (const z of [-26, -8, 8, 26]) ArenaKit.flag(g, sx * 39.8, 3.0, z, rainbow[(z / 6 + 6 + sx) % 6 | 0], 5);
  };
}
