// アリーナ1「くもの まるひろば」：まるい広場。まん中に 4 本の坂でのぼる高台、まわりに少し高い だんだん、
// 外がわの輪には 4 つの切れこみ（落ちると雲海）。外のふちは さくで かこってある
{
  const Q = Math.PI / 4, HQ = Math.PI / 2;
  const pieces = [
    { k: 'sec', x: 0, z: 0, r1: 24, y: 0 },                                         // 内がわの床
    { k: 'sec', x: 0, z: 0, r1: 8, y: 2.6, c: 'b', b: -1 },                          // まん中の高台
    // 高台へ のぼる坂（東西南北）
    { k: 'ramp', x: 11.75, z: 0, hw: 4.25, hd: 2.6, y0: 0, y1: 2.6, dir: 'x-' },
    { k: 'ramp', x: -11.75, z: 0, hw: 4.25, hd: 2.6, y0: 0, y1: 2.6, dir: 'x+' },
    { k: 'ramp', x: 0, z: 11.75, hw: 2.6, hd: 4.25, y0: 0, y1: 2.6, dir: 'z-' },
    { k: 'ramp', x: 0, z: -11.75, hw: 2.6, hd: 4.25, y0: 0, y1: 2.6, dir: 'z+' },
  ];
  // 坂と坂の間の 少し高い だんだん（のりこえられる段差）
  for (let k = 0; k < 4; k++) pieces.push({ k: 'sec', x: 0, z: 0, r0: 13, r1: 19.5, a0: Q + k * HQ - 0.32, a1: Q + k * HQ + 0.32, y: 0.7, c: 'b', b: -0.6 });
  // 外がわの輪（切れこみを 4 つ あける）
  for (let k = 0; k < 4; k++) pieces.push({ k: 'sec', x: 0, z: 0, r0: 23.5, r1: 40, a0: Q + k * HQ + 0.085, a1: Q + (k + 1) * HQ - 0.085, y: 0 });
  // 加速板（外がわの輪の上）
  for (let k = 0; k < 4; k++) pieces.push({ k: 'sec', x: 0, z: 0, r0: 33, r1: 36, a0: k * HQ - 0.12, a1: k * HQ + 0.12, y: 0, dash: 1 });
  const boxAt = [];
  for (let k = 0; k < 4; k++) boxAt.push([Math.cos(Q + k * HQ) * 4, Math.sin(Q + k * HQ) * 4]);
  for (let k = 0; k < 4; k++) for (const s of [-0.32, 0.32]) boxAt.push([Math.cos(k * HQ + s) * 29, Math.sin(k * HQ + s) * 29]);
  for (let k = 0; k < 4; k++) boxAt.push([Math.cos(Q + k * HQ) * 16.5, Math.sin(Q + k * HQ) * 16.5]);
  const fences = [];
  for (let k = 0; k < 4; k++) fences.push({ x: 0, z: 0, r: 39.4, a0: Q + k * HQ + 0.11, a1: Q + (k + 1) * HQ - 0.11 });
  defineArena({
    id: 10,
    name: 'くもの まるひろば',
    short: 'まるい広場。まん中の高台と、外の切れこみに 気をつけて',
    seed: 101,
    base: 0,
    pieces, boxAt, fences,
    loop: { x: 0, z: 0, r: 21.5 },
    spawn: { x: 0, z: 0, r: 30, a0: Math.PI / 8 },
    stand: { x: 0, z: -52, y: 9, yaw: 0 },
    props: [],
    pal: { cloudLo: 0xdde8f5, cloudTop: 0xffffff, cloudFar: 0xe8f0fa },
  });
  COURSES[10].decor = function (g) {
    const rng = makeRng(1010);
    // まわりの 小さな浮き島
    for (let k = 0; k < 9; k++) {
      const a = k * TAU / 9 + rng() * 0.3, r = 58 + rng() * 22;
      ArenaKit.isle(g, rng, Math.cos(a) * r, -4 + rng() * 10, Math.sin(a) * r, 4 + rng() * 4);
    }
    // さくの旗
    const cols = [hex(0xff7593), hex(0xffd166), hex(0x6fcf7f), hex(0x8fd3ff)];
    for (let k = 0; k < 4; k++) for (const s of [-0.5, 0, 0.5]) {
      const a = k * HQ + s;
      ArenaKit.flag(g, Math.cos(a) * 41.2, -0.5, Math.sin(a) * 41.2, cols[(k + (s > 0 ? 1 : 0)) % 4], 6);
    }
    // 高台の まんなかの 星の印
    g.cyl(T(0, 2.62, 0, 3, 0.03, 3), hex(0xfff8ea), 20);
    g.cyl(T(0, 2.64, 0, 2.2, 0.03, 2.2), hex(0xffd166), 5);
  };
}
