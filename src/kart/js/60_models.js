// モデル（カート・アイテム・運び役）と粒子。キャラクター（運転する人）は 62_chars.js
// 色はシェーダーで線形化→トーンマップされるので、少し落ち着いた色で決めている
const COL = {
  body: hex(0xffa64a), bodyDk: hex(0xe47f2c), bodyLt: hex(0xffc477), belly: hex(0xfff0d4),
  scarf: hex(0x23b3a4), scarfDk: hex(0x168a80), scarfLt: hex(0xf3eedb),
  eye: hex(0x2a1c18), eyeLo: hex(0x5b3a2c), white: [1, 1, 1], cheek: hex(0xff8a95),
  foot: hex(0xd8752a), hand: hex(0xfff1d6), mouth: hex(0x7a2a2a), tongue: hex(0xff7d8a),
  grass: hex(0x86cf62), grassDk: hex(0x5fab4b), dirt: hex(0xbd8a5e), dirtDk: hex(0x8c6446),
  stone: hex(0xc4bfcc), stoneDk: hex(0x928ca3), wood: hex(0xc99059), woodDk: hex(0x97663f),
  ice: hex(0xc4ecff), lava: hex(0xff6a2a),
  acorn: hex(0xc98a3e), acornDk: hex(0x9a6129), acornCap: hex(0x7a5230), acornCapLt: hex(0x9b7048),
  seed: hex(0x9cfff0), seedDk: hex(0x3fcfc0), seedLt: hex(0xf0fffb), seedCore: hex(0xfff7a8),
  leaf: hex(0x62bf5c), leafDk: hex(0x3f9a4c), trunk: hex(0x9a6a42),
  flowerR: hex(0xff7593), flowerY: hex(0xffe066), flowerW: hex(0xffffff),
  enemy: hex(0xa486e6), enemyDk: hex(0x6c52b0), enemyLt: hex(0xd4c2ff),
  spike: hex(0x4e5068), spikeDk: hex(0x34364a), spikeTip: hex(0xfff3c4),
  heart: hex(0xff4f6d), heartLt: hex(0xff8ea0), cloud: hex(0xffffff), water: hex(0x5cc8ff),
};

const Models = {};

// 球面上にほぼ均等に点を並べる（フィボナッチ球）
function fibPoints(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), ph = i * 2.39996;
    out.push([Math.cos(ph) * r, y, Math.sin(ph) * r]);
  }
  return out;
}
// 向き dir に y 軸を合わせる行列（位置 p）
function alignY(p, dir, sx, sy, sz) {
  const y = v3.norm(dir);
  const a = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = v3.norm(v3.cross(a, y));
  const z = v3.cross(x, y);
  const m = new Float32Array(16);
  m[0] = x[0] * sx; m[1] = x[1] * sx; m[2] = x[2] * sx;
  m[4] = y[0] * sy; m[5] = y[1] * sy; m[6] = y[2] * sy;
  m[8] = z[0] * sz; m[9] = z[1] * sz; m[10] = z[2] * sz;
  m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1;
  return m;
}

// ================= カートの車体（オリジナル：まるい おふろおけ型。前に ライトの「目」）=================
// 前が +z、地面が y=0。main: 車体の色, acc: 差し色
const KART_WHEELS = [[0.78, 0.38, 0.82, 1], [-0.78, 0.38, 0.82, 1], [0.8, 0.4, -0.82, 0], [-0.8, 0.4, -0.82, 0]]; // x, 半径, z, 前輪か
function buildKartBody(main, acc) {
  const g = new Geo(0.03);
  const dark = hex(0x3a3d52), cream = hex(0xfff3dc), metal = hex(0xc9ccd8);
  const mainLt = mixc(main, [1, 1, 1], 0.35), mainDk = shade(main, 0.72);
  g.box(T(0, 0.33, 0, 1.25, 0.2, 2.15), dark);                       // 床
  // 車体（おけ）：上は明るく
  g.sphere(T(0, 0.52, 0.02, 0.8, 0.42, 1.2), (p) => (p[1] > 0.55 ? mainLt : mixc(mainDk, main, clamp(p[1] + 0.8, 0, 1))), 20, 12);
  g.sphere(T(0, 0.5, 0.92, 0.62, 0.3, 0.42), (p) => mixc(mainDk, main, clamp(p[1] + 0.6, 0, 1)), 16, 10);   // 鼻
  // くぼみ（座るところ）
  g.sphere(T(0, 0.86, -0.18, 0.55, 0.12, 0.62), dark, 14, 6);
  // ライトの目（白目と黒目、きらり）
  for (const sx of [-1, 1]) {
    g.sphere(T(sx * 0.3, 0.62, 1.2, 0.17, 0.17, 0.1, sx * 0.35), cream, 12, 8);
    g.sphere(T(sx * 0.29, 0.62, 1.27, 0.08, 0.1, 0.05, sx * 0.35), COL.eye, 10, 6);
    g.sphere(T(sx * 0.27, 0.66, 1.3, 0.025, 0.025, 0.015), COL.white, 5, 3);
  }
  // 前のバンパー（にっこり口の形）
  g.arc(T(0, 0.42, 1.28, 1, 1, 1, 0, 0.25), cream, 0.34, 0.07, Math.PI + 0.35, TAU - 0.35, 12, 6);
  g.cyl(T(0.75, 0.3, 1.28, 0.1, 1.5, 0.1, 0, 0, Math.PI / 2), acc, 10);    // 横長のバンパー
  // 横のふくらみ（差し色）
  for (const sx of [-1, 1]) g.sphere(T(sx * 0.74, 0.46, -0.05, 0.2, 0.17, 0.62), acc, 12, 8);
  // せもたれ
  g.sphere(T(0, 0.9, -0.68, 0.42, 0.32, 0.14), (p) => mixc(shade(acc, 0.8), acc, p[1] * 0.5 + 0.5), 14, 8);
  // ハンドル
  g.cyl(T(0, 0.75, 0.62, 0.04, 0.42, 0.04, 0, -0.75), dark, 6);
  g.torus(T(0, 1.06, 0.36, 1, 1, 1, 0, -1.0), dark, 0.2, 0.04, 16, 5);
  // うしろのエンジンと、2本のマフラー
  g.cyl(T(0, 0.45, -1.02, 0.36, 0.5, 0.36, 0, Math.PI / 2), (p, n) => (Math.abs(n[1]) > 0.5 ? dark : metal), 12);
  for (const sx of [-1, 1]) g.cyl(T(sx * 0.3, 0.42, -1.18, 0.09, 0.4, 0.09, 0, -Math.PI / 2 - 0.15), metal, 8);
  // 羽根（つばさ）：葉っぱの形
  for (const sx of [-1, 1]) g.cyl(T(sx * 0.5, 0.62, -1.12, 0.04, 0.3, 0.04), dark, 5);
  g.sphere(T(0, 0.93, -1.18, 0.8, 0.05, 0.24), (p) => (Math.abs(p[0]) < 0.08 ? shade(acc, 0.8) : acc), 16, 6, { flat: true });
  // 車輪のおおい
  for (const [x, , z] of KART_WHEELS) g.sphere(T(x * 0.96, 0.66, z, 0.3, 0.12, 0.42), main, 10, 6);
  return g.mesh();
}
function buildWheel() {
  const g = new Geo();
  const tire = hex(0x2c2d3a), tire2 = hex(0x3b3d4e), hub = hex(0xf2efe6);
  const tread = (p) => (Math.floor((Math.atan2(p[2], p[0]) / TAU + 1) * 12) % 2 ? tire : tire2);
  g.cyl(T(0.17, 0, 0, 1, 0.34, 1, 0, 0, Math.PI / 2), tread, 16, { flat: true });
  for (const sx of [-1, 1]) {
    g.cyl(T(sx * 0.175, 0, 0, 0.5, 0.02, 0.5, 0, 0, -sx * Math.PI / 2), hub, 12);
    g.sphere(T(sx * 0.19, 0, 0, 0.14, 0.06, 0.14, 0, 0, Math.PI / 2), hex(0xffd166), 8, 4);
  }
  return g.mesh();
}

// ================= くじ箱（アイテムボックス）：リボンと星のついた プレゼント箱 =================
function buildItemBox() {
  const g = new Geo();
  const cols = [hex(0xff8a7a), hex(0x8fd3ff), hex(0x9ee07a), hex(0xffd166)];
  g.box(T(0, 0, 0, 1.1, 1.1, 1.1), (p, n) => {
    const k = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[2]) > 0.5 ? 1 : n[1] > 0 ? 2 : 3;
    return cols[k];
  });
  const rib = hex(0xfff6e0);
  g.box(T(0, 0, 0, 1.14, 1.14, 0.24), rib);
  g.box(T(0, 0, 0, 0.24, 1.14, 1.14), rib);
  for (const sx of [-1, 1]) g.sphere(T(sx * 0.2, 0.66, 0, 0.22, 0.12, 0.12, 0, 0, sx * 0.5), rib, 8, 5);
  g.sphere(T(0, 0.64, 0, 0.1, 0.1, 0.1), hex(0xffd166), 6, 4);
  return g.mesh();
}
// 星（ねらいぼし・飾り）：5 本のとがり
function buildStar(col, thick = 0.35) {
  const g = new Geo();
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    const m = T(0, 0, 0, 1, 1, 1, 0, 0, a);
    M4.scale(m, 0.32, 0.85, thick);
    g.cyl(m, (p) => mixc(col, [1, 1, 1], clamp(0.4 - p[1] * 0.4, 0, 1)), 4, { top: 0, flat: true });
  }
  g.sphere(T(0, 0, 0, 0.42, 0.42, thick * 0.9), col, 10, 6);
  for (const sx of [-1, 1]) g.sphere(T(sx * 0.13, 0.06, thick * 0.85, 0.05, 0.08, 0.03), COL.eye, 6, 4);
  return g.mesh();
}

function buildKartModels() {
  Models.wheel = buildWheel();
  Models.itemBox = buildItemBox();
  // ダッシュどんぐり（ころんの世界のどんぐり）
  {
    const g = new Geo();
    const nut = (p) => mixc(COL.acornDk, COL.acorn, clamp(p[1] * 0.6 + 0.6, 0, 1));
    g.sphere(T(0, -0.02, 0, 0.26, 0.31, 0.26), nut, 14, 10);
    g.cyl(T(0, -0.36, 0, 0.06, 0.08, 0.06), COL.acornDk, 6, { top: 0.2, bottom: 1 });
    const cap = (p, n) => {
      const u = Math.atan2(p[2], p[0]);
      const k = (Math.floor(u * 2.6 + p[1] * 6) + Math.floor(u * 2.6 - p[1] * 6)) % 2 === 0;
      return n[1] < -0.2 ? shade(COL.acornCap, 0.75) : k ? COL.acornCapLt : COL.acornCap;
    };
    g.sphere(T(0, 0.15, 0, 0.3, 0.17, 0.3), cap, 14, 8, { flat: true });
    g.cyl(T(0, 0.28, 0, 0.035, 0.13, 0.035, 0, 0, 0.25), COL.acornCap, 6);
    Models.acorn = g.mesh();
  }
  // ころころ玉：ピンクと白の うずまき
  Models.ball = new Geo().sphere(T(0, 0, 0, 0.55, 0.55, 0.55), (p) => (Math.floor((Math.atan2(p[2], p[0]) + p[1] * 2.5) / (TAU / 6) + 12) % 2 ? hex(0xff7fa8) : hex(0xfff1f5)), 16, 10).mesh();
  // ぷにぷにトラップ：みどりのゼリー（目つき）
  {
    const g = new Geo();
    g.sphere(T(0, 0.3, 0, 0.75, 0.45, 0.75), (p) => mixc(hex(0x3fbf7f), hex(0xb8ffd8), clamp(p[1] * 0.8 + 0.3, 0, 1)), 16, 9);
    g.sphere(T(-0.25, 0.6, 0.35, 0.12, 0.08, 0.06), COL.white, 6, 4);
    for (const sx of [-1, 1]) g.sphere(T(sx * 0.2, 0.42, 0.66, 0.07, 0.1, 0.04), COL.eye, 8, 5);
    g.arc(T(0, 0.3, 0.7, 1, 1, 1, 0, 0), COL.eye, 0.08, 0.018, Math.PI + 0.4, TAU - 0.4, 8, 4);
    Models.trap = g.mesh();
  }
  Models.star = buildStar(hex(0xffd84a));
  // みつごだま：水色と白の しましま玉（小さな目つき）
  {
    const g = new Geo();
    g.sphere(T(0, 0, 0, 0.55, 0.55, 0.55), (p) => (Math.floor(p[1] * 3.2 + 8) % 2 ? hex(0x6fb8ff) : hex(0xf2f8ff)), 16, 10);
    for (const sx of [-1, 1]) g.sphere(T(sx * 0.16, 0.08, 0.5, 0.06, 0.09, 0.04), COL.eye, 6, 4);
    Models.ball3 = g.mesh();
  }
  // もくもく わたあめ：ピンクと白の ふわふわ雲
  {
    const g = new Geo();
    const fluff = (p) => mixc(hex(0xff9ccc), hex(0xfff0f8), clamp(p[1] * 0.6 + 0.5, 0, 1));
    g.sphere(T(0, 0, 0, 0.7, 0.55, 0.7), fluff, 12, 8);
    for (const q of fibPoints(10)) g.sphere(T(q[0] * 0.55, q[1] * 0.4, q[2] * 0.55, 0.34, 0.3, 0.34), fluff, 8, 6);
    for (const sx of [-1, 1]) g.sphere(T(sx * 0.2, 0.08, 0.72, 0.06, 0.09, 0.04), COL.eye, 6, 4);
    g.arc(T(0, -0.08, 0.74, 1, 1, 1), COL.eye, 0.07, 0.016, Math.PI + 0.4, TAU - 0.4, 8, 4);
    Models.candy = g.mesh();
  }
  // ざあざあぐも：灰色がかった青い雨ぐも（ねむそうな目）
  {
    const g = new Geo();
    const cl = (p) => mixc(hex(0x5d6a8e), hex(0xb6c2dc), clamp(p[1] * 0.6 + 0.5, 0, 1));
    g.sphere(T(0, 0, 0, 1.15, 0.6, 0.85), cl, 14, 8);
    for (const [x, y, z, r] of [[-0.75, 0.15, 0, 0.6], [0.75, 0.1, 0.05, 0.55], [-0.2, 0.45, 0, 0.62], [0.35, 0.4, -0.1, 0.5]]) g.sphere(T(x, y, z, r, r * 0.9, r), cl, 10, 7);
    for (const sx of [-1, 1]) g.arc(T(sx * 0.3, 0.05, 0.84, 1, 1, 1), COL.eye, 0.1, 0.022, Math.PI + 0.5, TAU - 0.5, 8, 4);
    g.sphere(T(0, -0.18, 0.82, 0.08, 0.05, 0.03), COL.eye, 6, 4);
    Models.rainCloud = g.mesh();
  }
  // キャラ選びの台（白と黄色の まる台）
  Models.turntable = new Geo().cyl(T(0, -0.1, 0, 2.4, 0.4, 2.4), (p, n) => (n[1] > 0.5 ? (Math.floor((Math.atan2(p[2], p[0]) / TAU + 1) * 12) % 2 ? hex(0xfff3dc) : hex(0xffd166)) : hex(0xd8a03a)), 36).mesh();
  Models.bubble = new Geo().sphere(T(0, 0, 0, 1, 1, 1), WHITE, 18, 12).mesh();
  // ふうせんどり（運び役）：赤い風船につかまった、まるい青い鳥
  {
    const g = new Geo();
    g.sphere(T(0, 3.4, 0, 0.9, 1.05, 0.9), (p) => mixc(hex(0xd8404a), hex(0xff8a7a), clamp(p[1] * 0.5 + 0.5, 0, 1)), 16, 10);
    g.sphere(T(-0.3, 3.85, 0.62, 0.15, 0.22, 0.08), COL.white, 6, 4);
    g.cyl(T(0, 2.3, 0, 0.12, 0.12, 0.12, 0, 0, 0), hex(0xd8404a), 6, { top: 0.4 });
    g.cyl(T(0, 1.15, 0, 0.02, 1.2, 0.02), COL.white, 4);
    // 鳥
    const blue = hex(0x5fb4ec), blueLt = hex(0xbfe6ff);
    g.sphere(T(0, 0.75, 0, 0.5, 0.48, 0.48), (p) => (p[2] > 0.3 && p[1] < 0.1 ? blueLt : blue), 14, 10);
    g.cyl(T(0, 0.75, 0.42, 0.12, 0.22, 0.1, 0, Math.PI / 2), hex(0xffb347), 6, { top: 0 });
    for (const sx of [-1, 1]) {
      g.sphere(T(sx * 0.17, 0.92, 0.38, 0.08, 0.1, 0.05), COL.eye, 8, 5);
      g.sphere(T(sx * 0.52, 0.8, -0.05, 0.12, 0.3, 0.32, 0, 0, sx * -0.6), blue, 8, 5); // つばさ
    }
    g.sphere(T(0, 1.2, 0, 0.14, 0.12, 0.14), blue, 6, 4); // 手（ひもを持つ）
    // ぶらさげる ひも（下のカートへ）
    for (const sx of [-1, 1]) g.cyl(alignY([0, 0.3, 0], [sx * 0.7, -1.4, 0.2], 0.02, 1.6, 0.02), hex(0xc99059), 4);
    Models.bird = g.mesh();
  }
  // 風車の羽根
  {
    const gg = new Geo();
    gg.cyl(T(0, 0, 0, 0.35, 0.4, 0.35, 0, Math.PI / 2), COL.woodDk, 10);
    for (let i = 0; i < 4; i++) {
      const m = T(0, 0, 0.25, 1, 1, 1, 0, 0, (i * Math.PI) / 2);
      const arm = M4.copy(m); M4.translate(arm, 0, 2.0, 0); M4.scale(arm, 0.12, 4, 0.08);
      gg.box(arm, COL.woodDk);
      const sail = M4.copy(m); M4.translate(sail, 0.38, 2.4, 0.02); M4.scale(sail, 0.7, 3, 0.04);
      gg.box(sail, hex(0xfaf3e6));
    }
    Models.millBlades = gg.mesh();
  }
  // 紙ふぶきの 1 枚（白。色は描くときに tint でつける）
  Models.confetti = new Geo().box(T(0, 0, 0, 0.2, 0.012, 0.13), WHITE).mesh();
  Models.podium = buildPodium();
  for (const k in Models) if (Models[k] && Models[k].count) Models[k].name = k;
}
// 表彰台：雲の上に 3 つの台（まん中が 1い。前が +z、前から見て左（-x）が 2い・右（+x）が 3い）。台の前に 金・銀・銅の帯
function buildPodium() {
  const g = new Geo(0.04);
  const cream = hex(0xfff3dc), side = hex(0xe8d8bc);
  const bands = [hex(0xffd166), hex(0xd6dbe8), hex(0xe0a070)];
  for (const [x, r, h] of [[0, 0, 1.55], [-3.1, 1, 1.05], [3.1, 2, 0.7]]) {
    g.box(T(x, h / 2, 0, 2.9, h, 2.8), (p, n) => (n[1] > 0.5 ? cream : side));
    g.box(T(x, h * 0.55, 1.41, 2.5, Math.min(0.42, h * 0.4), 0.04), bands[r]);
    // 帯の上の ほし（1い だけ 3 つ、2い 2 つ、3い 1 つ）
    for (let k = 0; k < 3 - r; k++) g.sphere(T(x + (k - (2 - r) / 2) * 0.45, h * 0.55, 1.45, 0.13, 0.13, 0.05), hex(0xfff8e0), 8, 4);
  }
  // 雲の土台
  const cl = (p) => mixc(hex(0xdde8f5), COL.white, clamp(p[1] * 0.5 + 0.5, 0, 1));
  for (const [x, z, s] of [[0, 0, 4.2], [-3.6, 0.4, 3], [3.6, -0.2, 3.2], [-1.5, -1.8, 3], [1.8, 1.6, 2.6], [5.5, 1, 2], [-5.6, -1, 2.1]]) {
    g.sphere(T(x, -0.55, z, s, s * 0.36, s * 0.8), cl, 12, 7, { flat: true });
  }
  return g.mesh();
}

// 丸い影を地面に落とす（着地位置の目安）
const _sg = { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null };
function drawShadow(x, y, z, r, a = 0.32) {
  if (R.pass === 'shadow') return;
  const g = Track.ground(x, z, y + 0.3, _sg);
  if (!g) return;
  const h = y - g.y;
  if (h < -1) return;
  const k = clamp(1 - h / 14, 0.25, 1);
  Sprites.add(x, g.y + 0.04, z, r * 1.25 * (0.6 + 0.4 * k), 3, 0.12, 0.1, 0.2, a * k * 0.8);
}

// ---------- 粒子 ----------
const DUST_COL = [0.96, 0.92, 0.84]; // 土ぼこりの色
// 種類：ふつうの粒（土ぼこり）／光る粒（emit）／星（star）／輪（ring）／閃光（flash）
const Fx = {
  list: [],
  // 上限は画質しだい（Perf.fxMax）。画質が低いときは、出す数も減らす（scaleN）
  add(o) { if (this.list.length < Perf.fxMax) this.list.push(o); },
  scaleN(n) { return Perf.q.fx >= 1 ? n : Math.max(1, Math.round(n * Perf.q.fx)); },
  dust(x, y, z, n) {
    n = this.scaleN(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * 2;
      const o = { x: x + Math.cos(a) * 0.3, y: y + 0.12, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * s, vy: 0.8 + Math.random() * 1.4, vz: Math.sin(a) * s, life: 0.55, max: 0.55, size: 0.2 + Math.random() * 0.14, col: DUST_COL, grav: -1.5, alpha: 0.55, drag: 3 };
      this.add(o);
    }
  },
  skid(x, y, z) { if (Math.random() < 0.5) this.dust(x, y, z, 1); },
  burst(x, y, z, col, n, sp) {
    const n0 = n;
    n = this.scaleN(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, b = Math.random() * Math.PI - Math.PI / 2, s = sp * (0.5 + Math.random() * 0.7);
      this.add({ x, y, z, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s + 2, vz: Math.sin(a) * Math.cos(b) * s, life: 0.6, max: 0.6, size: 0.12 + Math.random() * 0.1, col, grav: 10, alpha: 1, emit: 1, star: i % 3 === 0, drag: 1.5, rot: Math.random() * TAU });
    }
    // はじける瞬間の光
    this.add({ flash: true, x, y, z, life: 0.22, max: 0.22, size: 0.5 + sp * 0.12, col: mixc(col, [1, 1, 1], 0.5) });
    if (n0 >= 10) this.add({ ring: true, air: true, x, y, z, life: 0.35, max: 0.35, size: 0.3, col: mixc(col, [1, 1, 1], 0.4) });
  },
  sparkle(x, y, z, col) {
    this.add({ x: x + (Math.random() - 0.5), y: y + (Math.random() - 0.5), z: z + (Math.random() - 0.5), vx: 0, vy: 0.8, vz: 0, life: 0.7, max: 0.7, size: 0.1, col, grav: 0, alpha: 1, emit: 1, star: true, rot: Math.random() * TAU });
  },
  ring(x, y, z) { this.add({ ring: true, x, y, z, life: 0.45, max: 0.45, size: 0.5, col: [1, 0.97, 0.9] }); },
  update(dt) {
    // 消えた粒は、配列を作り直さずに詰めて取りのぞく
    const L = this.list;
    let j = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      L[j++] = p;
      if (p.ring || p.flash) continue;
      p.vy -= p.grav * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    L.length = j;
  },
  draw() {
    for (const p of this.list) {
      const k = p.life / p.max;
      const c = p.col;
      if (p.ring) {
        const r = p.size + (1 - k) * (p.air ? 1.8 : 3.5);
        Sprites.add(p.x, p.y + 0.06, p.z, r, 4, c[0], c[1], c[2], k * 0.9);
        if (p.air) Sprites.add(p.x, p.y, p.z, r * 0.8, 1, c[0], c[1], c[2], k * 0.25);
      } else if (p.flash) {
        Sprites.add(p.x, p.y, p.z, p.size * (1.2 + (1 - k) * 1.5), 1, c[0], c[1], c[2], k * 0.6);
      } else if (p.emit) {
        const s = p.size * (0.5 + 0.5 * k);
        const a = p.alpha * Math.min(1, k * 2.5);
        if (p.star) Sprites.add(p.x, p.y, p.z, s * 3.6, 2, c[0], c[1], c[2], a, (p.rot || 0) + (1 - k) * 2);
        else Sprites.add(p.x, p.y, p.z, s * 2.4, 1, c[0], c[1], c[2], a);
      } else {
        // 土ぼこり：ふくらみながら消える
        const s = p.size * (0.7 + (1 - k) * 1.1);
        Sprites.add(p.x, p.y, p.z, s * 1.5, 0, c[0], c[1], c[2], p.alpha * Math.min(1, k * 1.8) * 0.85);
      }
    }
    Sprites.flush();
  },
  // 当てられたときの星
  hitStars(x, y, z) {
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      this.add({ x, y, z, vx: Math.cos(a) * 4, vy: 3 + Math.random() * 2, vz: Math.sin(a) * 4, life: 0.7, max: 0.7, size: 0.16, col: [1, 0.9, 0.4], grav: 9, alpha: 1, emit: 1, star: true, drag: 1, rot: Math.random() * TAU });
    }
    this.add({ flash: true, x, y, z, life: 0.25, max: 0.25, size: 1.2, col: [1, 1, 0.8] });
  },
  // ドリフトの火花（色つき）
  spark(x, y, z, col, vx, vz) {
    this.add({ x, y, z, vx: vx + (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2.5, vz: vz + (Math.random() - 0.5) * 3, life: 0.28, max: 0.28, size: 0.09 + Math.random() * 0.05, col, grav: 12, alpha: 1, emit: 1, star: Math.random() < 0.4, drag: 2, rot: Math.random() * TAU });
  },
  // 加速のほのお
  flame(x, y, z, vx, vz, col) {
    this.add({ x, y, z, vx, vy: 0.6, vz, life: 0.18, max: 0.18, size: 0.2 + Math.random() * 0.1, col, grav: -2, alpha: 0.9, emit: 1, drag: 3 });
  },
};
