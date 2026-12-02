// キャラクター 8人（ころんの空島アドベンチャーのなかまと、新しい2人）
// 性能は 重さ（50_kart.js の WEIGHT）が もと。そこへ キャラごとの少しの ちがい（st）と「とくいわざ」（sp）を足す
//   st: { acc 加速, top 最高速, hand 曲がり, mass 重さ, off オフロード（草・砂で おそくなる分を何倍にするか。小さいほど強い）} はすべて 倍率
//   sp: とくいわざの名前（50_kart.js・70_items.js で使う）
// build(g, X)：運転する人の形を g に足す。X(m) はキャラの足もと基準の行列を、カートの席に置く行列に直す
//   キャラの基準：足もとが原点、前が +z、背の高さ 1.4 くらい（scale で調整）
const CHARS = [
  { name: 'ころん', weight: 1, main: hex(0xff8a3a), acc: hex(0x23b3a4), ui: '#ff9a4a', desc: 'まるくて げんきな 空島の子', scale: 0.72, build: buildKoronDriver,
    st: { acc: 1, top: 1, hand: 1.02, mass: 1, off: 1 }, sp: 'spark', spName: 'ひばな名人', spDesc: 'ドリフトの火花が はやく たまる' },
  { name: 'もこもこ', weight: 1, main: hex(0x9c7fe0), acc: hex(0xff9ec4), ui: '#a486e6', desc: 'ふわふわ むらさき。じつは のんびりや', scale: 0.66, build: buildMokoDriver,
    st: { acc: 1.03, top: 0.997, hand: 1, mass: 1.05, off: 0.95 }, sp: 'fluffy', spName: 'ふわふわクッション', spDesc: '当てられても すぐに 立ちなおる' },
  { name: 'ぴょんまる', weight: 0, main: hex(0x5fcf6f), acc: hex(0xffd166), ui: '#6fcf7f', desc: 'はねるのが だいすき。かるくて すばしこい', scale: 0.85, build: buildPyonDriver,
    st: { acc: 1.02, top: 1.003, hand: 1, mass: 1, off: 1 }, sp: 'trick', spName: 'ぴょんぴょんトリック', spDesc: 'ジャンプ台のトリックで 長く ダッシュ' },
  { name: 'トゲコロ', weight: 2, main: hex(0x5a5e7a), acc: hex(0xfff3c4), ui: '#6c7090', desc: 'トゲトゲで おもたい。ぶつかりに つよい', scale: 0.7, build: buildTogeDriver,
    st: { acc: 1, top: 0.995, hand: 1, mass: 1, off: 1 }, sp: 'spiky', spName: 'トゲトゲよろい', spDesc: 'ぷにぷにトラップを トゲで わって すすむ' },
  { name: 'ゆきだるん', weight: 2, main: hex(0x9fd8ff), acc: hex(0x2f7fc4), ui: '#8fd3ff', desc: '雪の島から来た。さむいのは へっちゃら', scale: 0.5, build: buildSnowDriver,
    st: { acc: 1.04, top: 0.998, hand: 1.03, mass: 1, off: 1 }, sp: 'ice', spName: 'こおりの足', spDesc: '氷の上でも すべらず ぐんぐん 進む' },
  { name: 'ホーロック', weight: 2, main: hex(0x4d4f96), acc: hex(0xd8b25e), ui: '#5d5fae', desc: 'ねじまきフクロウ。ボスの ほこり', scale: 0.33, build: buildOwlDriver,
    st: { acc: 0.97, top: 1.004, hand: 0.98, mass: 1.25, off: 1 }, sp: 'heavy', spName: 'どっしりボディ', spDesc: 'とても おもくて 押し負けない。ぶつかっても おそくならない' },
  { name: 'わたぐも', weight: 0, main: hex(0x7fc4f0), acc: hex(0xffb3c8), ui: '#7fc4f0', desc: 'くもの ひつじ。風にのって ふわっと走る', scale: 0.74, build: buildCloudSheepDriver,
    st: { acc: 1, top: 1.005, hand: 0.98, mass: 1, off: 1 }, sp: 'float', spName: 'ふんわりジャンプ', spDesc: '空中で ふわっと 長く うかぶ' },
  { name: 'てんとん', weight: 1, main: hex(0xe8463c), acc: hex(0x2a2a38), ui: '#ff6b5e', desc: 'ななつぼしの てんとう虫。まがるのが じょうず', scale: 0.78, build: buildLadybugDriver,
    st: { acc: 1, top: 1.003, hand: 1.06, mass: 1, off: 0.6 }, sp: 'grip', spName: 'はっぱの上も へっちゃら', spDesc: '草や 砂の上でも おそくなりにくい' },
];
// 重さ × キャラのちがい = 走りの性能（カートを作るとき1回だけ。物理は k.wt を読む）
function kartStats(ch) {
  const w = WEIGHT[ch.weight], s = ch.st;
  return { name: w.name, acc: w.acc * s.acc, top: w.top * s.top, hand: w.hand * s.hand, mass: w.mass * s.mass, off: s.off, sp: ch.sp };
}

// カートの席の位置（キャラの足もとを ここへ）
const SEAT = [0, 0.64, -0.2];
function buildCharModels() {
  for (const c of CHARS) {
    const g = new Geo(0.02);
    const B = T(SEAT[0], SEAT[1], SEAT[2], c.scale, c.scale, c.scale);
    const X = (m) => M4.mul(B, m);
    c.build(g, X, c);
    c.driver = g.mesh();
    c.kart = buildKartBody(c.main, c.acc);
    c.driver.name = 'driver:' + c.name; c.kart.name = 'kart:' + c.name;
  }
  // ハンドルをにぎる手（手のあるキャラ用。カートの座標）
  Models.hand = new Geo().sphere(T(0, 0, 0, 0.11, 0.11, 0.11), WHITE, 10, 6).mesh();
}

// 目（白目なし。黒目にハイライト2つ）
function eyeGeo(g, m) {
  g.sphere(M4.mul(m, T(0, 0, 0, 0.088, 0.13, 0.052)), (p) => mixc(COL.eye, COL.eyeLo, clamp(-p[1] * 1.4 - 0.2, 0, 1)), 12, 8);
  g.sphere(M4.mul(m, T(0.026, 0.05, 0.042, 0.034, 0.038, 0.02)), COL.white, 6, 4);
  g.sphere(M4.mul(m, T(-0.028, -0.045, 0.045, 0.016, 0.016, 0.01)), COL.white, 5, 3);
}

// ---- ころん（60_models.js の buildKoron と同じ形を、運転のすがたに）----
function buildKoronDriver(g, X) {
  const C = COL;
  const head = (p) => (p[1] > 0.55 ? mixc(C.body, C.bodyLt, (p[1] - 0.55) * 1.6) : mixc(C.bodyDk, C.body, clamp(p[1] * 0.7 + 0.75, 0, 1)));
  g.sphere(X(T(0, 0.7, 0, 0.6, 0.6, 0.56)), head, 24, 16);
  const lower = (p) => {
    const base = mixc(C.bodyDk, C.body, clamp(p[1] * 0.5 + 0.6, 0, 1));
    const k = smooth(clamp((p[2] - 0.25) / 0.3, 0, 1)) * smooth(clamp((0.85 - Math.abs(p[1] + 0.05)) / 0.25, 0, 1));
    return mixc(base, C.belly, k);
  };
  g.sphere(X(T(0, 0.42, 0, 0.57, 0.4, 0.53)), lower, 20, 12);
  g.sphere(X(T(0, 0.66, 0.44, 0.22, 0.14, 0.12)), C.belly, 14, 8);
  g.sphere(X(T(0, 0.725, 0.555, 0.05, 0.035, 0.035)), C.eye, 8, 5);
  for (const sx of [-1, 1]) g.sphere(X(T(sx * 0.35, 0.7, 0.425, 0.095, 0.058, 0.035, sx * 0.72)), C.cheek, 10, 6);
  const scarfLt = mixc(C.scarf, C.scarfLt, 0.75);
  g.torus(X(T(0, 0.5, 0, 1, 1, 0.97, 0, -0.06)), (p) => (Math.floor(((Math.atan2(p[2], p[0]) / TAU + 1) % 1) * 10) % 2 ? C.scarf : scarfLt), 0.565, 0.1, 30, 8);
  g.sphere(X(T(0.2, 0.49, -0.56, 0.11, 0.1, 0.09, 0.4)), C.scarf, 8, 6);
  // マフラーのしっぽ（うしろへ なびく）
  for (const sx of [-1, 1]) g.cyl(X(T(0.2 + sx * 0.06, 0.47, -0.6, 0.08, 0.5, 0.028, 0.25 + sx * 0.2, 1.25)), (p) => (p[1] > 0.75 ? C.scarfLt : C.scarf), 8);
  g.arc(X(T(0, 1.36, 0.02, 1, 1, 1, Math.PI / 2)), C.bodyLt, 0.075, 0.026, -0.9, Math.PI * 0.95, 8, 5);
  for (const sx of [-1, 1]) {
    const e = X(T(sx * 0.3, 1.1, -0.04, 1, 1, 1, 0, -0.1, sx * -0.42));
    g.sphere(M4.mul(e, T(0, 0.13, 0, 0.17, 0.165, 0.08)), (p) => mixc(C.body, C.bodyLt, p[1] * 0.5 + 0.3), 12, 8);
    g.sphere(M4.mul(e, T(0, 0.13, 0.04, 0.1, 0.1, 0.05)), C.cheek, 10, 6);
    eyeGeo(g, X(T(sx * 0.2, 0.86, 0.474, 1, 1, 1, sx * 0.36)));
  }
  for (const sx of [-1, 1]) g.arc(X(T(sx * 0.034, 0.675, 0.565, 1, 1, 1, 0, -0.3)), C.eye, 0.034, 0.011, Math.PI + 0.15, TAU - 0.1, 6, 4);
  // ハンドルをにぎる手
  for (const sx of [-1, 1]) g.sphere(X(T(sx * 0.3, 0.68, 0.78, 0.13, 0.13, 0.13)), C.belly, 10, 6);
}

// ---- もこもこ（ふわふわの紫）----
function buildMokoDriver(g, X) {
  const fur = (p) => mixc(COL.enemyDk, COL.enemy, clamp(p[1] * 0.5 + 0.55, 0, 1));
  g.sphere(X(T(0, 0.56, 0, 0.6, 0.52, 0.6)), fur, 16, 10);
  for (const q of fibPoints(26)) {
    if (q[1] < -0.35) continue;
    if (q[2] > 0.45 && Math.abs(q[0]) < 0.62 && q[1] < 0.55) continue;
    const s = 0.2 + (q[1] + 1) * 0.04, lt = clamp(q[1] * 0.5 + 0.5, 0, 1);
    g.sphere(X(T(q[0] * 0.58, 0.56 + q[1] * 0.5, q[2] * 0.58, s, s * 0.9, s)), (pp) => mixc(COL.enemyDk, mixc(COL.enemy, COL.enemyLt, lt * 0.45), clamp(pp[1] * 0.5 + 0.5 + lt * 0.3, 0, 1)), 8, 6);
  }
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.2, 0.66, 0.5, 0.13, 0.15, 0.08, sx * 0.3)), COL.white, 10, 6);
    g.sphere(X(T(sx * 0.17, 0.63, 0.57, 0.06, 0.08, 0.04, sx * 0.3)), COL.eye, 8, 5);
    g.sphere(X(T(sx * 0.155, 0.66, 0.6, 0.02, 0.022, 0.01)), COL.white, 5, 3);
    g.sphere(X(T(sx * 0.36, 0.5, 0.48, 0.08, 0.05, 0.03, sx * 0.6)), hex(0xff9ec4), 6, 4);
  }
  g.arc(X(T(0, 0.48, 0.585, 1, 1, 1, 0, -0.2)), COL.eye, 0.07, 0.014, Math.PI + 0.3, TAU - 0.3, 8, 4); // にっこり
}

// ---- ぴょんまる（はねる みどり）----
function buildPyonDriver(g, X) {
  const body = hex(0x6fcf7f), bodyDk = hex(0x3f9a5a);
  g.sphere(X(T(0, 0.5, 0, 0.5, 0.46, 0.5)), (p) => (p[2] > 0.55 && p[1] < 0.1 ? hex(0xeafbe0) : mixc(bodyDk, body, clamp(p[1] + 0.7, 0, 1))), 14, 10, { flat: true });
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.2, 0.7, 0.4, 0.15, 0.17, 0.1)), COL.white, 10, 6);
    g.sphere(X(T(sx * 0.2, 0.68, 0.48, 0.07, 0.09, 0.05)), COL.eye, 8, 5);
  }
  g.arc(X(T(0, 0.47, 0.5, 1, 1, 1, 0, -0.1)), COL.eye, 0.09, 0.018, Math.PI + 0.4, TAU - 0.4, 8, 4);
  g.cyl(X(T(0, 0.92, 0, 0.04, 0.25, 0.04)), bodyDk, 5);
  g.sphere(X(T(0.15, 1.15, 0, 0.2, 0.05, 0.1, 0, 0, 0.4)), COL.leaf, 8, 4);
  g.sphere(X(T(-0.15, 1.15, 0, 0.2, 0.05, 0.1, 0, 0, -0.4)), COL.leaf, 8, 4);
}

// ---- トゲコロ（トゲ玉。運転するので目をつけた）----
function buildTogeDriver(g, X) {
  g.sphere(X(T(0, 0.66, 0, 0.66, 0.66, 0.66)), (p) => mixc(COL.spikeDk, COL.spike, p[1] * 0.4 + 0.6), 16, 12);
  for (const q of fibPoints(26)) {
    if (q[2] > 0.55 && Math.abs(q[1]) < 0.55) continue; // 顔はあける
    const m = alignY([q[0] * 0.55, 0.66 + q[1] * 0.55, q[2] * 0.55], q, 0.17, 0.5, 0.17);
    g.cyl(X(m), (p) => (p[1] > 0.62 ? COL.spikeTip : mixc(COL.spike, hex(0x8a8ca8), p[1])), 6, { top: 0, caps: false });
  }
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.2, 0.78, 0.56, 0.14, 0.16, 0.08, sx * 0.3)), COL.white, 10, 6);
    g.sphere(X(T(sx * 0.18, 0.76, 0.63, 0.06, 0.09, 0.04, sx * 0.3)), COL.eye, 8, 5);
    g.box(X(T(sx * 0.22, 0.97, 0.6, 0.2, 0.05, 0.05, sx * 0.3, 0, sx * -0.35)), COL.spikeDk);
  }
  g.arc(X(T(0, 0.55, 0.64, 1, 1, 1, 0, -0.2)), COL.spikeTip, 0.09, 0.02, Math.PI + 0.35, TAU - 0.35, 8, 4);
}

// ---- ゆきだるん（雪玉2段・青い毛糸のぼうし）----
function buildSnowDriver(g, X) {
  const snow = (p) => mixc(hex(0xdfe6f6), hex(0xffffff), clamp(p[1] * 0.6 + 0.6, 0, 1));
  g.sphere(X(T(0, 0.62, 0, 0.68, 0.62, 0.68)), snow, 14, 9);
  g.sphere(X(T(0, 1.5, 0, 0.47, 0.44, 0.47)), snow, 14, 9);
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.17, 1.6, 0.39, 0.07, 0.09, 0.05)), COL.eye, 8, 5);
    g.sphere(X(T(sx * 0.3, 1.43, 0.32, 0.08, 0.05, 0.03)), hex(0xffa0b0), 6, 4);
    // えだの手：ハンドルのほうへ
    g.cyl(X(T(sx * 0.5, 1.0, 0.1, 0.05, 0.75, 0.05, 0, 1.1, sx * -0.4)), hex(0x6b4a33), 5);
  }
  g.arc(X(T(0, 1.42, 0.44, 1, 1, 1, 0, 0)), COL.eye, 0.08, 0.016, Math.PI + 0.4, TAU - 0.4, 8, 4);
  g.cyl(X(T(0, 1.52, 0.42, 0.06, 0.2, 0.06, 0, Math.PI / 2)), hex(0x9d8cd8), 6, { top: 0 });
  g.cyl(X(T(0, 1.78, 0, 0.42, 0.36, 0.42)), (p) => (p[1] < 0.3 ? hex(0x2f7fc4) : hex(0x4fa8e6)), 12, { top: 0.55 });
  g.sphere(X(T(0, 2.2, 0, 0.14, 0.14, 0.14)), COL.white, 8, 6);
  // マフラー
  g.torus(X(T(0, 1.15, 0, 1, 1, 1)), hex(0xff8a7a), 0.48, 0.08, 18, 6);
}

// ---- ホーロック（ねじまきフクロウ）----
function buildOwlDriver(g, X) {
  const IND = hex(0x4d4f96), INDDK = hex(0x33346e), BRASS = hex(0xd8b25e), ORANGE = hex(0xff9a4a), CREAM = hex(0xf6efd8);
  g.sphere(X(T(0, 1.75, 0, 1.75, 1.75, 1.65)), (p) => (Math.abs(p[1] + 0.48) < 0.06 ? BRASS : mixc(INDDK, IND, clamp(p[1] * 0.6 + 0.6, 0, 1))), 18, 12);
  const fy = 1.22, fr = 0.86;
  g.cyl(X(T(0, fy, 1.24, fr, 0.36, fr, 0, Math.PI / 2)), (p, n) => (Math.abs(n[1]) > 0.5 ? CREAM : BRASS), 18);
  g.torus(X(T(0, fy, 1.6, 1, 1, 1, 0, Math.PI / 2)), BRASS, fr, 0.07, 18, 5);
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.box(X(T(Math.cos(a) * fr * 0.78, fy + Math.sin(a) * fr * 0.78, 1.61, 0.07, i % 3 === 0 ? 0.2 : 0.11, 0.03, 0, 0, a + Math.PI / 2)), INDDK); }
  for (const sx of [-1, 1]) {
    g.cyl(X(T(sx * 0.62, 2.55, 1.18, 0.56, 0.22, 0.56, 0, Math.PI / 2)), CREAM, 14);
    g.torus(X(T(sx * 0.62, 2.55, 1.4, 1, 1, 1, 0, Math.PI / 2)), BRASS, 0.52, 0.09, 14, 5);
    g.sphere(X(T(sx * 0.62, 2.55, 1.42, 0.36, 0.36, 0.12)), (p) => (p[2] > 0.6 && Math.hypot(p[0], p[1]) < 0.35 ? hex(0x2a1c18) : hex(0xffe27a)), 12, 8);
    g.cyl(X(T(sx * 0.95, 3.0, 0.1, 0.34, 0.9, 0.24, 0, 0, -sx * 0.45)), (p) => mixc(INDDK, IND, p[1]), 6, { top: 0, flat: true });
    // つばさ（ハンドルをにぎる）
    g.sphere(X(T(sx * 1.55, 1.9, 0.9, 0.3, 0.9, 0.6, 0, -0.9, sx * 0.3)), (p) => mixc(INDDK, IND, clamp(p[1] * 0.5 + 0.6, 0, 1)), 8, 6, { flat: true });
  }
  g.cyl(X(T(0, 2.15, 1.45, 0.22, 0.5, 0.18, 0, Math.PI / 2)), ORANGE, 8, { top: 0, flat: true });
  g.cyl(X(T(0, 3.38, 0, 0.55, 0.16, 0.55)), BRASS, 12);
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.box(X(T(Math.cos(a) * 0.6, 3.46, Math.sin(a) * 0.6, 0.2, 0.15, 0.2, -a)), hex(0x9c7a36)); }
  // せなかの ねじ
  g.cyl(X(T(0, 2.0, -1.5, 0.13, 0.9, 0.13, 0, -Math.PI / 2)), hex(0x9c7a36), 8);
  for (const sx of [-1, 1]) g.torus(X(T(sx * 0.42, 2.0, -2.5, 1, 1, 1)), BRASS, 0.36, 0.1, 12, 5);
}

// ---- わたぐも（新しいキャラ：くもの ひつじ）----
function buildCloudSheepDriver(g, X) {
  const wool = (p) => mixc(hex(0xe6eef8), hex(0xffffff), clamp(p[1] * 0.5 + 0.6, 0, 1));
  g.sphere(X(T(0, 0.55, -0.05, 0.55, 0.45, 0.5)), wool, 14, 9);
  for (const q of fibPoints(18)) {
    if (q[1] < -0.3) continue;
    g.sphere(X(T(q[0] * 0.5, 0.6 + q[1] * 0.38, -0.05 + q[2] * 0.45, 0.24, 0.22, 0.24)), wool, 8, 6, { flat: true });
  }
  // 顔（こげ茶）
  const face = hex(0x6a4a3c);
  g.sphere(X(T(0, 0.78, 0.38, 0.3, 0.28, 0.22)), face, 12, 8);
  g.sphere(X(T(0, 1.02, 0.3, 0.3, 0.14, 0.2)), wool, 10, 6, { flat: true }); // おでこの毛
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.11, 0.82, 0.57, 0.07, 0.08, 0.04)), COL.white, 8, 5);
    g.sphere(X(T(sx * 0.11, 0.81, 0.6, 0.035, 0.05, 0.02)), COL.eye, 6, 4);
    g.sphere(X(T(sx * 0.2, 0.7, 0.52, 0.06, 0.035, 0.02)), hex(0xffb3c8), 6, 4);
    // くるんとした角
    g.torus(X(T(sx * 0.34, 0.95, 0.22, 1, 1, 1, 0, 0, Math.PI / 2)), hex(0xffe08a), 0.1, 0.035, 10, 5);
    // 耳
    g.sphere(X(T(sx * 0.36, 0.82, 0.3, 0.14, 0.06, 0.08, sx * 0.3, 0, sx * -0.4)), face, 8, 5);
  }
  g.arc(X(T(0, 0.7, 0.59, 1, 1, 1)), COL.white, 0.05, 0.012, Math.PI + 0.4, TAU - 0.4, 6, 3);
}

// ---- てんとん（新しいキャラ：てんとう虫）----
function buildLadybugDriver(g, X) {
  const red = hex(0xe8463c), redLt = hex(0xff7a66), blk = hex(0x2a2a38);
  // 背中（赤い はね に 黒い てん）
  const dots = [[0.3, 0.5, -0.2], [-0.3, 0.5, -0.2], [0.42, 0.25, 0.1], [-0.42, 0.25, 0.1], [0, 0.6, -0.45], [0.25, 0.2, -0.55], [-0.25, 0.2, -0.55]];
  g.sphere(X(T(0, 0.45, -0.05, 0.55, 0.5, 0.6)), (p) => {
    if (Math.abs(p[0]) < 0.04 && p[2] < 0.5) return blk;
    for (const d of dots) if ((p[0] - d[0] / 0.55) ** 2 + (p[1] - d[1] / 0.5) ** 2 + (p[2] - d[2] / 0.6) ** 2 < 0.07) return blk;
    return mixc(red, redLt, clamp(p[1] * 0.5, 0, 1));
  }, 18, 12);
  // 頭
  g.sphere(X(T(0, 0.78, 0.42, 0.34, 0.3, 0.3)), blk, 14, 9);
  for (const sx of [-1, 1]) {
    g.sphere(X(T(sx * 0.14, 0.84, 0.66, 0.1, 0.12, 0.06)), COL.white, 10, 6);
    g.sphere(X(T(sx * 0.13, 0.83, 0.71, 0.05, 0.07, 0.03)), COL.eye, 8, 5);
    g.sphere(X(T(sx * 0.12, 0.86, 0.73, 0.018, 0.018, 0.01)), COL.white, 4, 3);
    g.sphere(X(T(sx * 0.25, 0.72, 0.62, 0.06, 0.035, 0.02)), hex(0xff9aa8), 6, 4);
    // しょっかく
    g.cyl(X(T(sx * 0.12, 1.02, 0.45, 0.025, 0.4, 0.025, 0, -0.4, sx * -0.45)), blk, 4);
    g.sphere(X(T(sx * 0.29, 1.36, 0.6, 0.07, 0.07, 0.07)), hex(0xffd166), 6, 4);
  }
  g.arc(X(T(0, 0.72, 0.71, 1, 1, 1)), COL.white, 0.06, 0.014, Math.PI + 0.4, TAU - 0.4, 6, 3);
}
