// きせかえ屋さんと、どんぐりの貯金
// ・遊んで取ったどんぐりは、ステージを出るとき（クリア・ステージ選びへ・タイトルへ・はじめから）に貯金に入る（bankAcorns）
//   ステージに置いてあるどんぐりは、前に貯金したことがあるもの（2回目から）は 5こで 1こ ぶん。敵が落とすどんぐりは毎回 1こ ぶん
// ・タイトルの「きせかえ」で、貯金のどんぐりを使って ころんの見た目を買い、着がえる
// ・身につけている物は 60_models.js の drawPlayer から drawDressItems で描く。体の色・マフラーの柄は体のメッシュを作り直す
// セーブ（koron-save。90_game.js の Save.data）に足す項目：
//   acorns: 貯金のどんぐり, acornFrac: 2回目からのどんぐりのはした（0〜4）,
//   stages[id].ac: 貯金したことがある どんぐりの番号（Level.acorns の並び。敵のどんぐりはのぞく）,
//   dress: { own: [買った物の id], wear: { hat, scarf, body, back, trail }, gift: [お知らせずみの とくべつな物の id] }
// どれも無い古いセーブは、読むときに初めの値で補う

// ---------------- 売り物 ----------------
// slot：つける場所。price：どんぐりの数。special：条件を満たすと無料でもらえる（seeds＝種を全部 / boss＝ボスをたおす）
// ic：一覧の小さな絵の色。look：体の色・マフラーの柄（buildKoron へ渡す）。trail：足あとの粒
const DRESS_SLOTS = [
  { id: 'hat', name: 'ぼうし' },
  { id: 'scarf', name: 'マフラー' },
  { id: 'body', name: 'からだ' },
  { id: 'back', name: 'せなか' },
  { id: 'trail', name: 'あしあと' },
];
const DRESS_ITEMS = [
  { id: 'hat0', slot: 'hat', name: 'なし', price: 0, desc: 'ぼうしを かぶらない', ic: ['#ffa64a'] },
  { id: 'straw', slot: 'hat', name: 'むぎわらぼうし', price: 40, desc: 'つばの広い ぼうし。リボンは あかいろ', ic: ['#f0cc78', '#e0464e'] },
  { id: 'acorncap', slot: 'hat', name: 'どんぐりぼうし', price: 45, desc: 'どんぐりの ぼうしみたいな、あみ目もよう', ic: ['#7a5230', '#b88a58'] },
  { id: 'hood', slot: 'hat', name: 'ねこみみフード', price: 60, desc: 'ねこの耳は ころんの耳と いっしょに動く', ic: ['#c9cde8', '#ff9fb0'] },
  { id: 'sprout', slot: 'hat', name: 'ひかりのふたば', price: 0, special: 'seeds', desc: 'ひかりの種を ぜんぶ集めた しるし', ic: ['#62bf5c', '#9cfff0'] },
  { id: 'crown', slot: 'hat', name: 'ほしのおうかん', price: 0, special: 'boss', desc: 'ほしぞらの空島の ボスを たおした しるし', ic: ['#ffd25a', '#ff5577'] },

  { id: 'scarf0', slot: 'scarf', name: 'いつものマフラー', price: 0, desc: 'みどりの しましま', ic: ['#23b3a4', '#f3eedb'] },
  { id: 'ichigo', slot: 'scarf', name: 'いちごミルク', price: 25, desc: 'あかと ミルク色の ななめじま', ic: ['#e8475e', '#fff2ea'], look: { scarf: [hex(0xe8475e), hex(0xfff2ea), hex(0xb0303f)], pat: 'diag' } },
  { id: 'yozora', slot: 'scarf', name: 'よぞらの水玉', price: 35, desc: 'こんいろに 星いろの 水玉', ic: ['#2b3a7a', '#ffe37a'], look: { scarf: [hex(0x2b3a7a), hex(0xffe37a), hex(0x1c2656)], pat: 'dot' } },
  { id: 'ohisama', slot: 'scarf', name: 'おひさまチェック', price: 35, desc: 'だいだいと きいろの チェック', ic: ['#f08a24', '#ffe48a'], look: { scarf: [hex(0xf08a24), hex(0xffe48a), hex(0xc06a14)], pat: 'check' } },

  { id: 'body0', slot: 'body', name: 'いつものオレンジ', price: 0, desc: 'ころんの もとの色', ic: ['#ffa64a'] },
  { id: 'milk', slot: 'body', name: 'ミルク', price: 30, desc: 'ふんわり しろい からだ', ic: ['#fff1df'], look: { body: [hex(0xfff1df), hex(0xe2cfb8), hex(0xffffff), hex(0xd9bfa0)] } },
  { id: 'cocoa', slot: 'body', name: 'ココア', price: 30, desc: 'こんがり ちゃいろの からだ', ic: ['#a86f45'], look: { body: [hex(0xa86f45), hex(0x7a4c2e), hex(0xc99467), hex(0x6a4128)] } },
  { id: 'sakura', slot: 'body', name: 'さくら', price: 40, desc: 'はるいろの ピンクの からだ', ic: ['#ff9fbb'], look: { body: [hex(0xff9fbb), hex(0xe57898), hex(0xffc6d6), hex(0xd96a8a)] } },

  { id: 'back0', slot: 'back', name: 'なし', price: 0, desc: 'せなかに なにも つけない', ic: ['#ffa64a'] },
  { id: 'pack', slot: 'back', name: 'ちいさなリュック', price: 30, desc: 'ぼうけんの おやつ入れ', ic: ['#d9a441', '#8a5a2b'] },
  { id: 'cape', slot: 'back', name: 'ぼうけんマント', price: 45, desc: '走ると ひらひら なびく', ic: ['#c8364a', '#ffd25a'] },
  { id: 'balloon', slot: 'back', name: 'ふうせん', price: 40, desc: 'ふわふわ ついてくる', ic: ['#ff6b8a', '#ffffff'] },

  { id: 'trail0', slot: 'trail', name: 'つちぼこり', price: 0, desc: 'いつもの 足あと', ic: ['#f4ead6'] },
  { id: 'stardust', slot: 'trail', name: 'ほしくず', price: 20, desc: '足もとに 光る星が ちらばる', ic: ['#ffe680', '#bfe3ff'], trail: { cols: [[1, 0.9, 0.45], [1, 0.97, 0.7], [0.75, 0.9, 1]], glow: true, star: true, grav: -0.6 } },
  { id: 'petal', slot: 'trail', name: 'はなびら', price: 20, desc: 'ピンクの はなびらが まう', ic: ['#ffb8cc', '#ffffff'], trail: { cols: [[1, 0.66, 0.78], [1, 0.82, 0.88], [1, 0.95, 0.97]], glow: true, star: false, grav: 1.2 } },
];
const DRESS_BY_ID = {};
for (const it of DRESS_ITEMS) DRESS_BY_ID[it.id] = it;
const dressSlotItems = (slot) => DRESS_ITEMS.filter((it) => it.slot === slot);
const dressBase = (slot) => DRESS_ITEMS.find((it) => it.slot === slot && !it.price && !it.special);

// ---------------- セーブの項目 ----------------
// Save.data にきせかえ・貯金の項目をそろえる（古いセーブ・こわれた値は初めの値に）
let dressChecked = null;
function dressData() {
  const d = Save.data;
  if (dressChecked === d) return d;
  if (!(Number(d.acorns) >= 0)) d.acorns = 0;
  d.acorns = Math.floor(Number(d.acorns));
  if (!(Number(d.acornFrac) >= 0 && Number(d.acornFrac) < 5)) d.acornFrac = 0;
  d.acornFrac = Math.floor(Number(d.acornFrac));
  if (!d.dress || typeof d.dress !== 'object') d.dress = {};
  const w = d.dress;
  if (!Array.isArray(w.own)) w.own = [];
  w.own = w.own.filter((id) => DRESS_BY_ID[id]);
  if (!w.wear || typeof w.wear !== 'object') w.wear = {};
  if (!Array.isArray(w.gift)) w.gift = [];
  dressChecked = d;
  return d;
}
// とくべつな物の条件
function dressCond(c) {
  if (c === 'seeds') return STAGES.every((st) => st && Save.count(st.id) >= (st.seedTotal || 1));
  if (c === 'boss') return STAGES.some((st) => st && st.ending && Save.has(st.id, st.ending.seed));
  return false;
}
function dressOwned(it) {
  if (!it.price && !it.special) return true;
  if (it.special) return dressCond(it.special);
  return dressData().dress.own.includes(it.id);
}
// いま着ている物（id）。持っていない・知らない物は もとにもどす
function dressWorn(slot) {
  const id = dressData().dress.wear[slot];
  const it = DRESS_BY_ID[id];
  return it && it.slot === slot && dressOwned(it) ? it : dressBase(slot);
}

// ---------------- どんぐりの貯金 ----------------
// いまのステージで取ったどんぐりを貯金に入れる。何度呼んでもよい（入れたどんぐりには印をつける）
function bankAcorns() {
  if (typeof Level === 'undefined' || !Level.acorns || !Level.stage) return 0;
  const d = dressData();
  const sv = Save.st(Level.stageId);
  if (!Array.isArray(sv.ac)) sv.ac = [];
  const had = new Set(sv.ac);
  let fresh = 0, again = 0, bonus = 0;
  Level.acorns.forEach((a, i) => {
    if (!a.got || a.banked) return;
    a.banked = true;
    if (a.bonus) bonus++;
    else if (had.has(i)) again++;
    else { fresh++; had.add(i); sv.ac.push(i); }
  });
  const n = fresh + again + bonus;
  if (!n) return 0;
  const frac = d.acornFrac + again;
  const gain = fresh + bonus + Math.floor(frac / 5);
  d.acornFrac = frac % 5;
  d.acorns += gain;
  Dress.lastGain = { gain, fresh, again, bonus };
  Save.write();
  Dress.note('どんぐり ' + n + ' こ → ちょきん +' + gain + '（ぜんぶで ' + d.acorns + ' こ）');
  dressCheckGifts();
  return gain;
}
// とくべつな物をもらったら、1回だけ知らせる
function dressCheckGifts() {
  const w = dressData().dress;
  let changed = false;
  for (const it of DRESS_ITEMS) {
    if (!it.special || w.gift.includes(it.id) || !dressCond(it.special)) continue;
    w.gift.push(it.id);
    changed = true;
    Dress.note('とくべつな きせかえ「' + it.name + '」を もらった！', 6);
  }
  if (changed) Save.write();
}

// ---------------- きせかえの状態 ----------------
const Dress = {
  tab: 0,            // えらんでいる種類（DRESS_SLOTS の番号）
  sel: 0,            // えらんでいる物（その種類の中の番号）
  confirm: null,     // 買うかどうか聞いている物
  confirmSel: 0,     // 0: かう / 1: やめる
  pose: 0,           // 見本のポーズ（DRESS_POSES）
  yaw: 0, hopT: 0,
  stage: [0, 0, 0],  // 見本の舞台の位置
  pv: { cx: 0, cy: 0, h: 300 }, // 見本を映す画面の場所（drawDress が決める）
  msg: '', msgT: 0,
  notes: [],         // 画面の上に出すお知らせ
  lastGain: null,
  meshes: {},        // 体のメッシュ（色と柄の組み合わせごと）
  meshKey: '',
  cur: { hat: '', back: '', ear: null, hideTails: false },
  cape: { a: 0, w: 0 }, balloon: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, on: false },
  // 見本で試しに着ている物（きせかえ画面だけ）
  tryOn(slot) {
    if (Game.state !== 'dress' || DRESS_SLOTS[this.tab].id !== slot) return null;
    return dressSlotItems(slot)[this.sel] || null;
  },
  item(slot) { return this.tryOn(slot) || dressWorn(slot); },
  note(msg, dur = 4.5) {
    this.notes.push({ msg, t: 0, dur });
    if (this.notes.length > 3) this.notes.shift();
  },
  // drawPlayer のはじめに呼ぶ：体のメッシュをそろえ、身につけている物を返す
  prepare() {
    const b = this.item('body'), s = this.item('scarf');
    const key = b.id + '|' + s.id;
    if (key !== this.meshKey) {
      if (!this.meshes['body0|scarf0']) this.meshes['body0|scarf0'] = { body: Models.body, ear: Models.ear, tail: Models.tail, foot: Models.foot, hand: Models.hand, scarfTail: Models.scarfTail };
      let set = this.meshes[key];
      if (!set) {
        set = buildKoron({ body: b.look && b.look.body, scarf: s.look && s.look.scarf, pat: s.look && s.look.pat });
        for (const k in set) set[k].name = k;
        this.meshes[key] = set;
      }
      Object.assign(Models, set);
      this.meshKey = key;
    }
    const c = this.cur;
    c.hat = this.item('hat').id;
    c.back = this.item('back').id;
    const M = dressModels();
    c.ear = c.hat === 'hood' ? M.hoodEar : null;
    c.hideTails = c.back === 'cape';
    return c;
  },
  // 足あとの粒（Fx.dust から）
  trail() {
    const it = this.item('trail');
    return it.trail || null;
  },
};
setTimeout(() => { if (window.KORON) { window.KORON.Dress = Dress; window.KORON.bankAcorns = bankAcorns; window.KORON.DRESS_ITEMS = DRESS_ITEMS; window.KORON.openDress = openDress; } }, 0);

// ---------------- 身につける物の形 ----------------
let dressM = null;
function dressModels() {
  if (dressM) return dressM;
  const M = {};
  const straw = hex(0xf0cc78), strawDk = hex(0xc99c4a), ribbon = hex(0xe0464e);
  const gold = hex(0xffcf4a), goldDk = hex(0xd49a24);
  // むぎわらぼうし（頭のてっぺんが原点）。編み目は少しずつ色をゆらす
  {
    const g = new Geo();
    const weave = (p) => {
      const u = Math.atan2(p[2], p[0]), r = Math.hypot(p[0], p[2]);
      return mixc(straw, strawDk, ((Math.floor(u * 9) + Math.floor(r * 6 + p[1] * 6)) % 2) * 0.28);
    };
    g.cyl(T(0, 0, 0, 0.68, 0.035, 0.68), weave, 30);
    g.torus(T(0, 0.018, 0), strawDk, 0.68, 0.022, 30, 5);
    g.cyl(T(0, 0.03, 0, 0.37, 0.25, 0.37), weave, 22, { top: 0.86, caps: false });
    g.sphere(T(0, 0.27, 0, 0.32, 0.08, 0.32), weave, 22, 6);
    g.cyl(T(0, 0.035, 0, 0.375, 0.085, 0.375), ribbon, 22, { top: 0.97, caps: false });
    for (const sx of [-1, 1]) g.sphere(T(0.3 + sx * 0.07, 0.08, -0.22, 0.08, 0.05, 0.03, 0.9 + sx * 0.4), ribbon, 8, 6);
    M.straw = g.mesh();
  }
  // どんぐりぼうし（あみ目もようのかさと、じく）
  {
    const g = new Geo();
    const cap = (p, n) => {
      const u = Math.atan2(p[2], p[0]);
      const k = (Math.floor(u * 2.6 + p[1] * 6) + Math.floor(u * 2.6 - p[1] * 6)) % 2 === 0;
      return n[1] < -0.2 ? shade(COL.acornCap, 0.75) : k ? COL.acornCapLt : COL.acornCap;
    };
    g.sphere(T(0, 0, 0, 0.52, 0.32, 0.5), cap, 24, 14);
    g.torus(T(0, 0, 0, 1, 1, 0.96), shade(COL.acornCap, 0.8), 0.5, 0.05, 26, 6);
    g.cyl(T(0, 0.28, 0, 0.05, 0.2, 0.05, 0, 0, -0.3), COL.acornCap, 7);
    M.acorncap = g.mesh();
  }
  // ねこみみフード（体の座標で作る。顔のまわりはあける）と、ねこの耳（耳の根もとが原点）
  {
    const hood = hex(0xc9cde8), hoodDk = hex(0x9fa5cc), pink = hex(0xff9fb0);
    const g = new Geo();
    g.sphere(T(0, 0.8, -0.1, 0.665, 0.625, 0.55), (p) => mixc(hoodDk, hood, clamp(p[1] * 0.6 + 0.6, 0, 1)), 26, 16);
    g.torus(T(0, 0.79, 0.3, 1, 0.95, 1, 0, Math.PI / 2 - 0.12), hex(0xf4f5ff), 0.5, 0.065, 30, 8);
    M.hood = g.mesh();
    const e = new Geo();
    e.cyl(T(0, -0.02, 0, 0.2, 0.48, 0.1), (p) => mixc(hoodDk, hood, p[1]), 10, { top: 0.08 });
    e.cyl(T(0, 0.06, 0.06, 0.12, 0.34, 0.05), pink, 8, { top: 0.05 });
    M.hoodEar = e.mesh();
  }
  // ひかりのふたば（くき・葉っぱ2まい）と、光る小さな結晶
  {
    const g = new Geo();
    g.cyl(T(0, 0, 0, 0.032, 0.24, 0.032), COL.leafDk, 6);
    for (const sx of [-1, 1]) {
      g.sphere(T(sx * 0.15, 0.25, 0, 0.16, 0.045, 0.085, 0, 0, sx * -0.45), (p) => mixc(COL.leafDk, COL.leaf, clamp(p[1] + 0.6, 0, 1)), 12, 6);
    }
    M.sprout = g.mesh();
    const c = new Geo();
    c.cyl(T(0, 0, 0, 0.07, 0.08, 0.07), COL.seed, 6, { bottom: 0, flat: true, caps: false });
    c.cyl(T(0, 0.08, 0, 0.07, 0.14, 0.07), COL.seedLt, 6, { top: 0, flat: true, caps: false });
    M.sproutGem = c.mesh();
  }
  // ほしのおうかん（金の輪に5つのとがり。中は赤いビロード）
  {
    const g = new Geo();
    g.cyl(T(0, 0, 0, 0.27, 0.13, 0.27), (p, n) => (n[1] > 0.5 || n[1] < -0.5 ? goldDk : mixc(goldDk, gold, clamp(p[1] + 0.3, 0, 1))), 20, { caps: false });
    g.torus(T(0, 0.005, 0), goldDk, 0.272, 0.022, 22, 5);
    g.sphere(T(0, 0.05, 0, 0.255, 0.13, 0.255), hex(0xb02a4a), 16, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.PI / 2;
      const x = Math.cos(a) * 0.25, z = Math.sin(a) * 0.25;
      g.cyl(T(x, 0.12, z, 0.075, 0.15, 0.075), gold, 8, { top: 0.1 });
      g.sphere(T(x, 0.28, z, 0.035, 0.035, 0.035), hex(0xfff3c4), 6, 4);
    }
    M.crown = g.mesh();
    const j = new Geo();
    j.sphere(T(0, 0.065, 0.27, 0.05, 0.05, 0.025), hex(0xff5577), 8, 6);
    for (const sx of [-1, 1]) j.sphere(T(Math.sin(sx * 0.9) * 0.27, 0.065, Math.cos(sx * 0.9) * 0.27, 0.035, 0.035, 0.02, sx * 0.9), hex(0x6fc8ff), 8, 6);
    M.crownGem = j.mesh();
  }
  // ちいさなリュック（体の座標）
  {
    const g = new Geo();
    const bag = hex(0xd9a441), bagDk = hex(0xa8732a), strap = hex(0x8a5a2b);
    g.sphere(T(0, 0.74, -0.6, 0.3, 0.29, 0.17), (p) => mixc(bagDk, bag, clamp(p[1] * 0.5 + 0.6, 0, 1)), 18, 12);
    g.sphere(T(0, 0.87, -0.64, 0.31, 0.13, 0.16), strap, 16, 8);
    g.sphere(T(0, 0.6, -0.74, 0.17, 0.11, 0.06), bagDk, 12, 8);
    g.box(T(0, 0.8, -0.79, 0.07, 0.07, 0.03), hex(0xfff3c4));
    for (const sx of [-1, 1]) g.arc(T(sx * 0.28, 0.66, -0.02, 1, 1, 1, Math.PI / 2), strap, 0.55, 0.032, 0.35, 1.45, 10, 5);
    M.pack = g.mesh();
  }
  // マント（上端が原点、下へ垂れる1だん。表は赤、うらは金色）と、すその金のふち
  {
    const red = hex(0xc8364a), redDk = hex(0x96243a), lin = hex(0xffd98a);
    const col = (hem) => (p, n) => (n[2] > 0.5 ? lin : hem && p[1] < -0.3 ? gold : mixc(redDk, red, p[1] + 0.6));
    M.capeSeg = new Geo().box(T(0, -0.5, 0, 1, 1, 0.045), col(false)).mesh();
    M.capeHem = new Geo().box(T(0, -0.5, 0, 1, 1, 0.045), col(true)).mesh();
    M.clasp = new Geo().sphere(T(0, 0, 0, 0.06, 0.06, 0.04), gold, 8, 6).mesh();
  }
  // ふうせん（中心が原点）とひも
  {
    const g = new Geo();
    const bc = hex(0xff6b8a), bcDk = hex(0xd8405f);
    g.sphere(T(0, 0, 0, 0.3, 0.35, 0.3), (p) => mixc(bcDk, bc, clamp(p[1] * 0.4 + p[0] * -0.3 + 0.6, 0, 1)), 18, 12);
    g.sphere(T(-0.1, 0.13, 0.22, 0.06, 0.09, 0.03, 0, 0, 0.4), [1, 1, 1], 8, 6);
    g.cyl(T(0, -0.39, 0, 0.05, 0.06, 0.05), bcDk, 6, { top: 0.4 });
    M.balloon = g.mesh();
    M.string = new Geo().cyl(T(), hex(0xf6f0e6), 5).mesh();
  }
  // 見本の舞台（上の面が原点）
  {
    const g = new Geo();
    const top = (p, n) => {
      if (n[1] < 0.5) return hex(0xf4a3bf);
      const r = Math.hypot(p[0], p[2]), u = Math.atan2(p[2], p[0]);
      return r > 0.86 ? hex(0xffe9b0) : Math.floor(u * 8 / Math.PI + 16) % 2 ? hex(0xfff6e6) : hex(0xffeedd);
    };
    g.cyl(T(0, -0.32, 0, 1.45, 0.32, 1.45), top, 40);
    g.torus(T(0, -0.02, 0), gold, 1.45, 0.06, 40, 6);
    g.cyl(T(0, -0.62, 0, 1.7, 0.3, 1.7), { top: hex(0xc9c2f0), side: hex(0xa79ee0), bottom: hex(0x8a80c8) }, 40);
    g.torus(T(0, -0.33, 0), hex(0xfff3c4), 1.7, 0.05, 40, 6);
    M.stage = g.mesh();
  }
  for (const k in M) M[k].name = 'dress:' + k;
  dressM = M;
  return M;
}

// a から b へのびる細い円柱の行列（描画用。使い回しの置き場に作る）
function dressLine(a, b, r) {
  const m = Tt();
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  const y = [dx / len, dy / len, dz / len];
  const ax = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let x = [ax[1] * y[2] - ax[2] * y[1], ax[2] * y[0] - ax[0] * y[2], ax[0] * y[1] - ax[1] * y[0]];
  const xl = Math.hypot(x[0], x[1], x[2]) || 1;
  x = [x[0] / xl, x[1] / xl, x[2] / xl];
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  m[0] = x[0] * r; m[1] = x[1] * r; m[2] = x[2] * r;
  m[4] = dx; m[5] = dy; m[6] = dz;
  m[8] = z[0] * r; m[9] = z[1] * r; m[10] = z[2] * r;
  m[12] = a[0]; m[13] = a[1]; m[14] = a[2];
  return m;
}
const dressTmp = { a: [0, 0, 0], b: [0, 0, 0] };

// drawPlayer から：身につけている物を描く。m は体の行列（つぶれる前）、body はつぶれ・伸びを入れた行列
// 影の段階（shadowPass）では dt = 0 で、マント・ふうせんの動きは進めない
function drawDressItems(look, m, body, hsp, air, run, dt, shadowPass) {
  const M = dressModels();
  const t = Game.time;
  const D = Dress;
  // ---- ぼうし（頭について、ポーズやつぶれに合わせて動く）----
  const h = look.hat;
  if (h === 'straw') {
    const k = Mt(body); M4.translate(k, 0, 1.16, -0.01); M4.rotX(k, -0.16); M4.rotZ(k, 0.06);
    drawMesh(M.straw, k);
  } else if (h === 'acorncap') {
    const k = Mt(body); M4.translate(k, 0, 1.06, -0.01); M4.rotX(k, -0.08);
    drawMesh(M.acorncap, k);
  } else if (h === 'hood') {
    drawMesh(M.hood, Mt(body));
  } else if (h === 'sprout') {
    const k = Mt(body); M4.translate(k, 0, 1.27, 0.03);
    M4.rotZ(k, Math.sin(t * 2.3) * 0.12 + (run ? Math.sin(t * 9) * 0.1 : 0));
    M4.rotX(k, -0.12 - (run ? 0.25 * run : 0));
    drawMesh(M.sprout, k);
    M4.translate(k, 0, 0.24, 0);
    M4.rotY(k, t * 1.5);
    drawMesh(M.sproutGem, k, WHITE, 0.45);
  } else if (h === 'crown') {
    const k = Mt(body); M4.translate(k, 0.05, 1.24, 0.0); M4.rotZ(k, -0.17); M4.rotX(k, -0.06);
    drawMesh(M.crown, k);
    drawMesh(M.crownGem, k, WHITE, 0.3);
  }
  // ---- せなか ----
  const b = look.back;
  const wind = clamp(hsp / PL.RUN, 0, 1) + (air ? clamp(Math.abs(P.vy) / 20, 0, 0.7) : 0);
  if (b === 'pack') {
    drawMesh(M.pack, Mt(body));
  } else if (b === 'cape') {
    // マント：4だんをつないで、走る速さ・落ちる速さでなびかせる（ゆれは本番の描画のときだけ進める）
    const C = D.cape;
    if (!shadowPass) { C.a += dt * (4 + wind * 9); C.w = lerp(C.w, wind, 1 - Math.exp(-dt * 6)); }
    const w = C.w;
    const s = Mt(body);
    M4.translate(s, 0, 0.63, -0.47);
    M4.rotX(s, 0.34 + w * 0.75 + Math.sin(C.a) * 0.04 * (0.4 + w));
    const L = 0.155;
    for (let i = 0; i < 4; i++) {
      const d = Mt(s);
      M4.scale(d, 0.6 + i * 0.07, L, 1);
      drawMesh(i === 3 ? M.capeHem : M.capeSeg, d);
      M4.translate(s, 0, -L, 0);
      M4.rotX(s, 0.06 + w * 0.22 + Math.sin(C.a - i * 1.1) * (0.05 + w * 0.2));
    }
    for (const sx of [-1, 1]) {
      const k = Mt(body); M4.translate(k, sx * 0.31, 0.62, -0.45);
      drawMesh(M.clasp, k);
    }
  } else if (b === 'balloon') {
    // ふうせん：せなかの点から上へ。動いた向きと反対へおくれてついてくる（世界の座標で、いつも上向き）
    const a = dressTmp.a;
    const ax = 0.22, ay = 0.85, az = -0.42;
    a[0] = body[0] * ax + body[4] * ay + body[8] * az + body[12];
    a[1] = body[1] * ax + body[5] * ay + body[9] * az + body[13];
    a[2] = body[2] * ax + body[6] * ay + body[10] * az + body[14];
    const B = D.balloon;
    const tx = a[0] - P.vx * 0.05 + Math.sin(t * 1.3) * 0.12, ty = a[1] + 1.35, tz = a[2] - P.vz * 0.05 + Math.cos(t * 1.1) * 0.1;
    if (!shadowPass) {
      if (!B.on || Math.hypot(B.x - tx, B.y - ty, B.z - tz) > 5) { B.x = tx; B.y = ty; B.z = tz; B.vx = B.vy = B.vz = 0; B.on = true; }
      // ばねでおいかける
      const k = 40, damp = 5;
      B.vx += ((tx - B.x) * k - B.vx * damp) * dt; B.vy += ((ty - B.y) * k - B.vy * damp) * dt; B.vz += ((tz - B.z) * k - B.vz * damp) * dt;
      B.x += B.vx * dt; B.y += B.vy * dt; B.z += B.vz * dt;
      // ひもがのびすぎないように
      const dx = B.x - a[0], dy = B.y - a[1], dz = B.z - a[2], dl = Math.hypot(dx, dy, dz);
      if (dl > 1.6) { const q = 1.6 / dl; B.x = a[0] + dx * q; B.y = a[1] + dy * q; B.z = a[2] + dz * q; }
    }
    const tiltX = clamp((B.z - a[2]) * -0.5, -0.5, 0.5), tiltZ = clamp((B.x - a[0]) * 0.5, -0.5, 0.5);
    drawMesh(M.balloon, Tt(B.x, B.y, B.z, 1, 1, 1, 0, -tiltX, -tiltZ));
    const e = dressTmp.b;
    e[0] = B.x + Math.sin(tiltZ) * 0.42; e[1] = B.y - 0.42; e[2] = B.z - Math.sin(tiltX) * 0.42;
    drawMesh(M.string, dressLine(a, e, 0.012));
  }
  // ---- きせかえ画面の舞台 ----
  if (Game.state === 'dress') drawMesh(M.stage, Tt(D.stage[0], D.stage[1], D.stage[2]));
}

// ---------------- きせかえ画面 ----------------
const DRESS_POSES = ['たつ', 'はしる', 'ジャンプ', 'ばんざい'];
const dressRects = [];
let dressRectN = 0;
function dressRect(x, y, w, h, act, i) {
  let r = dressRects[dressRectN];
  if (!r) r = dressRects[dressRectN] = { x: 0, y: 0, w: 0, h: 0, act: '', i: 0 };
  r.x = x; r.y = y; r.w = w; r.h = h; r.act = act; r.i = i;
  dressRectN++;
}
function dressHit() {
  if (!Input.tapP) return null;
  // あとに足したもの（上に重なっているもの）から調べる
  for (let i = dressRectN - 1; i >= 0; i--) {
    const r = dressRects[i];
    if (Input.tapX >= r.x && Input.tapX <= r.x + r.w && Input.tapY >= r.y && Input.tapY <= r.y + r.h) return r;
  }
  return null;
}

// タイトルから開く
function openDress() {
  dressData();
  dressCheckGifts();
  Game.state = 'dress'; Game.stT = 0; Game.help = false;
  const D = Dress;
  D.tab = 0; D.confirm = null; D.msg = ''; D.msgT = 0;
  D.sel = dressSlotItems(DRESS_SLOTS[0].id).indexOf(dressWorn(DRESS_SLOTS[0].id));
  // 舞台は スタート地点の上空に置く（下にステージが見える）
  const s = Level.start || { x: 0, y: 0, z: 0 };
  D.stage[0] = s.x; D.stage[1] = s.y + 70; D.stage[2] = s.z;
  D.yaw = 0.5; D.hopT = 0;
  playerReset(D.stage[0], D.stage[1], D.stage[2], D.yaw);
  P.hp = P.maxHp;
  D.balloon.on = false;
  Fx.list.length = 0;
  Cam.override = Cam.override || { eye: Cam.eye, target: Cam.target };
}
function closeDress() {
  Dress.confirm = null;
  Fx.list.length = 0;
  goTitle();
  Game.menuSel = Math.max(0, MENUS.title.findIndex((m) => m.id === 'dress'));
}
// 見本のポーズを P に入れる（updatePlayer は使わない）
function dressPose(dt) {
  const D = Dress;
  D.yaw += dt * 0.75;
  Object.assign(P, {
    inv: 0, flip: 0, sideFlip: false, dive: false, longJump: false, kickT: 0, skidT: 0, slideT: 0, poundT: 0,
    wall: null, wallSlide: false, crouching: false, punchN: 0, coyote: 0, squash: 1, jumpN: 1, groundS: null,
  });
  P.yaw = D.yaw;
  P.x = D.stage[0]; P.z = D.stage[2]; P.y = D.stage[1];
  P.vx = P.vz = P.vy = 0; P.speed = 0;
  P.grounded = true; P.state = 'ground'; P.stateT += dt;
  if (D.pose === 1) {
    P.speed = PL.RUN * 0.9;
    P.vx = Math.sin(P.yaw) * P.speed; P.vz = Math.cos(P.yaw) * P.speed;
    P.anim += dt * (2 + P.speed * 1.5);
    // 足あとの粒（舞台の上で足ぶみしているので、うしろへ流す）
    if (Math.random() < dt * 14) Fx.dust(P.x - Math.sin(P.yaw) * 0.4, P.y, P.z - Math.cos(P.yaw) * 0.4, 1);
  } else if (D.pose === 2) {
    D.hopT += dt;
    const T0 = 1.0, u = (D.hopT % T0) / T0;
    P.grounded = false; P.state = 'air'; P.airT = 0.3;
    P.y += 4 * u * (1 - u) * 1.3;
    P.vy = (1 - 2 * u) * 10;
    if (u < dt / T0 * 1.5 && Math.random() < 0.8) Fx.dust(P.x, D.stage[1], P.z, 2);
  } else if (D.pose === 3) {
    P.state = 'win';
    P.anim += dt * 5;
  }
}
// カメラ：見本（drawDress が決めた画面の場所 pv）に ころんが ちょうど入るように
function dressCamera() {
  const D = Dress;
  const W = hudW || window.innerWidth, H = hudH || window.innerHeight;
  const th = Math.tan(Cam.fov / 2), asp = W / H;
  const sx = D.stage[0], sy = D.stage[1] + 0.85, sz = D.stage[2];
  // 見本の高さ（ジャンプ・ふうせんまで入る 4.0）を pv.h に合わせる
  const dist = clamp((4.0 * H) / (Math.max(80, D.pv.h) * 2 * th), 3, 40);
  const el = 0.2;
  const ce = Math.cos(el), se = Math.sin(el);
  Cam.eye[0] = sx; Cam.eye[1] = sy + se * dist; Cam.eye[2] = sz + ce * dist;
  const nx = (D.pv.cx / W) * 2 - 1, ny = 1 - (D.pv.cy / H) * 2;
  const ox = nx * th * asp * dist, oy = ny * th * dist;
  // 右 = (1,0,0)、上 = (0, cos, -sin)
  Cam.target[0] = sx - ox; Cam.target[1] = sy - oy * ce; Cam.target[2] = sz + oy * se;
}

// 決定：着る・買う
function dressAct() {
  const D = Dress;
  const slot = DRESS_SLOTS[D.tab].id;
  const it = dressSlotItems(slot)[D.sel];
  if (!it) return;
  const d = dressData();
  if (dressOwned(it)) {
    if (dressWorn(slot) === it) { D.say('「' + it.name + '」を きているよ'); Sound.play('cursor'); return; }
    d.dress.wear[slot] = it.id;
    Save.write();
    Sound.play('select');
    D.say('「' + it.name + '」に きがえた！');
    return;
  }
  if (it.special) {
    Sound.play('hurt');
    D.say(it.special === 'seeds' ? 'ひかりの種を ぜんぶ集めると もらえるよ' : 'ほしぞらの空島の ボスを たおすと もらえるよ');
    return;
  }
  if (d.acorns < it.price) {
    Sound.play('hurt');
    D.say('どんぐりが たりないよ（あと ' + (it.price - d.acorns) + ' こ）');
    return;
  }
  D.confirm = it; D.confirmSel = 0;
  Sound.play('cursor');
}
Dress.say = function (msg) { this.msg = msg; this.msgT = 2.6; };
function dressBuy(it) {
  const d = dressData();
  if (d.acorns < it.price || d.dress.own.includes(it.id)) return;
  d.acorns -= it.price;
  d.dress.own.push(it.id);
  d.dress.wear[it.slot] = it.id;
  Save.write();
  Sound.play('seed');
  Fx.burst(P.x, P.y + 1.2, P.z, [1, 0.9, 0.5], 22, 6);
  Dress.say('「' + it.name + '」を かって きがえた！');
}

function updateDress(dt) {
  const D = Dress;
  D.msgT = Math.max(0, D.msgT - dt);
  updateLevel(dt);
  dressPose(dt);
  dressCamera();
  if (!Cam.override) Cam.override = { eye: Cam.eye, target: Cam.target };
  Fx.update(dt);
  if (Game.stT < 0.25) return;
  const hit = dressHit();
  // 買うかどうかの確認
  if (D.confirm) {
    if (Input.leftP || Input.rightP || Input.upP || Input.downP) { D.confirmSel = 1 - D.confirmSel; Sound.play('cursor'); }
    let pick = null;
    if (hit && hit.act === 'yes') pick = 0;
    else if (hit && hit.act === 'no') pick = 1;
    else if (Input.tapP) pick = 1; // まわりをタップしたらやめる
    if (Input.okP) pick = D.confirmSel;
    if (Input.backP) pick = 1;
    if (pick === 0) dressBuy(D.confirm);
    else if (pick === 1) Sound.play('cursor');
    if (pick !== null) D.confirm = null;
    return;
  }
  const n = DRESS_SLOTS.length;
  const setTab = (i) => {
    D.tab = (i + n) % n;
    const slot = DRESS_SLOTS[D.tab].id;
    D.sel = Math.max(0, dressSlotItems(slot).indexOf(dressWorn(slot)));
    Sound.play('cursor');
  };
  if (Input.backP) { Sound.play('cursor'); closeDress(); return; }
  if (Input.leftP) setTab(D.tab - 1);
  if (Input.rightP) setTab(D.tab + 1);
  const items = dressSlotItems(DRESS_SLOTS[D.tab].id);
  if (Input.upP) { D.sel = (D.sel + items.length - 1) % items.length; Sound.play('cursor'); }
  if (Input.downP) { D.sel = (D.sel + 1) % items.length; Sound.play('cursor'); }
  if (Input.attackP) { D.pose = (D.pose + 1) % DRESS_POSES.length; Sound.play('cursor'); }
  if (Input.okP) dressAct();
  if (hit) {
    if (hit.act === 'back') { Sound.play('select'); closeDress(); return; }
    if (hit.act === 'tab') { if (hit.i !== D.tab) setTab(hit.i); }
    else if (hit.act === 'item') {
      if (hit.i === D.sel) dressAct();
      else { D.sel = hit.i; Sound.play('cursor'); }
    } else if (hit.act === 'act') dressAct();
    else if (hit.act === 'pose') { D.pose = (D.pose + 1) % DRESS_POSES.length; Sound.play('cursor'); }
  }
}

// 物の小さな絵（色の丸と、種類ごとの印）
function drawDressIcon(it, x, y, r) {
  const c = it.ic || ['#fff'];
  hud.save();
  hud.translate(x, y);
  hud.beginPath(); hud.arc(0, 0, r, 0, TAU);
  hud.fillStyle = c[0]; hud.fill();
  hud.lineWidth = 2; hud.strokeStyle = 'rgba(40,50,90,.55)'; hud.stroke();
  hud.fillStyle = c[1] || 'rgba(255,255,255,.6)';
  hud.beginPath();
  const s = it.slot;
  if (s === 'scarf' && c[1]) {
    // しま
    hud.save(); hud.beginPath(); hud.arc(0, 0, r - 1, 0, TAU); hud.clip();
    for (let i = -3; i <= 3; i += 2) hud.fillRect(i * r * 0.32 - r * 0.16, -r, r * 0.32, r * 2);
    hud.restore();
  } else if (s === 'hat' && c[1]) {
    hud.ellipse(0, r * 0.25, r * 0.75, r * 0.22, 0, 0, TAU); hud.fill();
  } else if (s === 'back' && c[1]) {
    hud.arc(0, 0, r * 0.42, 0, TAU); hud.fill();
  } else if (s === 'trail' && c[1]) {
    for (let i = 0; i < 3; i++) { hud.moveTo(-r * 0.45 + i * r * 0.45 + r * 0.16, -r * 0.1 + (i % 2) * r * 0.3); hud.arc(-r * 0.45 + i * r * 0.45, -r * 0.1 + (i % 2) * r * 0.3, r * 0.16, 0, TAU); }
    hud.fill();
  } else if (s === 'body') {
    hud.fillStyle = 'rgba(255,255,255,.55)';
    hud.ellipse(-r * 0.3, -r * 0.3, r * 0.25, r * 0.16, -0.6, 0, TAU); hud.fill();
  }
  if (!it.price && !it.special && (s === 'hat' || s === 'back')) {
    // 「なし」は ななめ線
    hud.strokeStyle = 'rgba(40,50,90,.6)'; hud.lineWidth = 2.5;
    hud.beginPath(); hud.moveTo(-r * 0.55, r * 0.55); hud.lineTo(r * 0.55, -r * 0.55); hud.stroke();
  }
  hud.restore();
}

function drawDress(W, H, fs, small) {
  const D = Dress;
  const d = dressData();
  const S = Input.safe;
  dressRectN = 0;
  const land = W >= H;
  const tiny = H < 430 || W < 430;
  // ---- 配置：横長は 左に見本・右に一覧、縦長は 上に見本・下に一覧 ----
  let px, py, pw, ph; // 一覧のパネル
  if (land) {
    pw = Math.min(W * 0.56, 600);
    px = W - S.r - 10 - pw; py = S.t + 10; ph = H - S.t - S.b - 20;
    D.pv.cx = (S.l + px) / 2; D.pv.cy = (S.t + H - S.b) / 2 + (tiny ? 4 : 10); D.pv.h = H - S.t - S.b - (tiny ? 110 : 150);
  } else {
    pw = Math.min(W - S.l - S.r - 20, 560);
    px = (W - pw) / 2; ph = Math.min(H * 0.55, tiny ? 296 : 356); py = H - S.b - 10 - ph; // 一覧は3だんぶんの高さ
    D.pv.cx = W / 2; D.pv.cy = (S.t + 56 + py - 44) / 2; D.pv.h = py - 44 - S.t - 56;
  }
  // うしろを少し暗くして、一覧を読みやすく
  const g = hud.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(20,30,70,.05)');
  g.addColorStop(1, 'rgba(20,30,70,.3)');
  hud.fillStyle = g; hud.fillRect(0, 0, W, H);

  // ---- 見出し：もどる・タイトル・どんぐり ----
  const bh = tiny ? 34 : 40;
  const bx = S.l + 10, by = S.t + 10;
  panel(bx, by, tiny ? 84 : 96, bh, bh / 2, 'rgba(255,255,255,.9)', 'rgba(40,50,90,.35)');
  txt('◀ もどる', bx + (tiny ? 42 : 48), by + bh / 2 + 1, tiny ? 14 : 16, '#2c3e70', 'center', null);
  dressRect(bx, by, tiny ? 84 : 96, bh, 'back', 0);
  const hx = bx + (tiny ? 96 : 110);
  const headR = land ? px - 10 : W - S.r - 10;
  txt('きせかえ', hx, by + bh / 2, tiny ? 20 : 26, '#ffd166', 'left');
  // どんぐりの貯金
  const acs = '× ' + d.acorns;
  const aw = measure(acs, fs) + 50;
  const ax = Math.max(hx + measure('きせかえ', tiny ? 20 : 26) + 10, headR - aw);
  panel(ax, by, aw, bh, bh / 2);
  drawAcornIcon(ax + 20, by + bh / 2, tiny ? 20 : 24);
  txt(acs, ax + 36, by + bh / 2 + 1, fs, '#fff');
  // ---- 見本の下：ポーズの切りかえ・メッセージ ----
  const poseW = tiny ? 128 : 150, poseH = tiny ? 32 : 38;
  const poseX = D.pv.cx - poseW / 2;
  const poseY = land ? H - S.b - 10 - poseH : py - poseH - 6;
  panel(poseX, poseY, poseW, poseH, poseH / 2, 'rgba(255,255,255,.85)', 'rgba(40,50,90,.35)');
  txtFit('ポーズ：' + DRESS_POSES[D.pose], D.pv.cx, poseY + poseH / 2 + 1, tiny ? 13 : 15, poseW - 16, '#2c3e70', 'center', null);
  dressRect(poseX, poseY, poseW, poseH, 'pose', 0);
  if (D.msgT > 0) {
    hud.globalAlpha = Math.min(1, D.msgT * 3);
    const mw = Math.min(measure(D.msg, fs * 0.85) + 30, land ? px - S.l - 16 : W - 20);
    const my = poseY - (tiny ? 24 : 30);
    panel(D.pv.cx - mw / 2, my - 15, mw, 30, 15, 'rgba(255,255,255,.92)', null);
    txtFit(D.msg, D.pv.cx, my + 1, fs * 0.85, mw - 20, '#2c3e70', 'center', null);
    hud.globalAlpha = 1;
  }

  // ---- 一覧のパネル ----
  panel(px, py, pw, ph, 16, 'rgba(255,252,240,.94)', '#ffd166');
  // 種類のタブ
  const n = DRESS_SLOTS.length;
  const tabH = tiny ? 32 : 38, tabGap = 4;
  const tw = (pw - 16 - tabGap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = px + 8 + i * (tw + tabGap), y = py + 8;
    const on = i === D.tab;
    rrect(x, y, tw, tabH, 10);
    hud.fillStyle = on ? '#ffd166' : 'rgba(40,50,90,.1)'; hud.fill();
    txtFit(DRESS_SLOTS[i].name, x + tw / 2, y + tabH / 2 + 1, tiny ? 13 : 15, tw - 6, on ? '#5a3300' : '#4a5a88', 'center', null);
    dressRect(x, y, tw, tabH, 'tab', i);
  }
  // 物の一覧（2れつ）
  const slot = DRESS_SLOTS[D.tab].id;
  const items = dressSlotItems(slot);
  const worn = dressWorn(slot);
  const footH = tiny ? 64 : 84;
  const gy0 = py + 8 + tabH + 8, gy1 = py + ph - footH;
  const cols = 2, rows = Math.ceil(items.length / cols);
  const cg = 6;
  const cw = (pw - 16 - cg * (cols - 1)) / cols;
  const ch = Math.min((gy1 - gy0 - cg * (rows - 1)) / rows, tiny ? 52 : 64);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const x = px + 8 + (i % cols) * (cw + cg), y = gy0 + Math.floor(i / cols) * (ch + cg);
    const sel = i === D.sel, own = dressOwned(it), wearing = worn === it;
    rrect(x, y, cw, ch, 12);
    hud.fillStyle = sel ? 'rgba(255,209,102,.95)' : own ? 'rgba(255,255,255,.95)' : 'rgba(225,228,240,.95)'; hud.fill();
    hud.lineWidth = sel ? 3 : 1.5; hud.strokeStyle = sel ? '#e08a00' : 'rgba(40,50,90,.25)'; hud.stroke();
    const ir = Math.min(ch * 0.32, 16);
    drawDressIcon(it, x + 8 + ir, y + ch / 2, ir);
    const tx = x + 16 + ir * 2, tmax = cw - (tx - x) - 6;
    const nameY = y + ch * 0.36, subY = y + ch * 0.72;
    txtFit(it.name, tx, nameY, tiny ? 13 : 15, tmax, own ? '#2c3e70' : '#5a6488', 'left', null);
    let sub, sc;
    if (wearing) { sub = '★ きている'; sc = '#1f9e8f'; }
    else if (own) { sub = 'もっている'; sc = '#6a7aa0'; }
    else if (it.special) { sub = 'とくべつ（' + (it.special === 'seeds' ? '種を ぜんぶ' : 'ボスを たおす') + '）'; sc = '#b0508a'; }
    else { sub = 'どんぐり ' + it.price; sc = d.acorns >= it.price ? '#7a5230' : '#c05050'; }
    txtFit(sub, tx, subY, tiny ? 11 : 13, tmax, sc, 'left', null);
    dressRect(x, y, cw, ch, 'item', i);
  }
  // せつめいと、決定ボタン
  const it = items[D.sel];
  if (it) {
    const fy = py + ph - footH;
    txtFit(it.name + '：' + it.desc, px + 14, fy + (tiny ? 13 : 18), tiny ? 12 : 14, pw - 28, '#4a5a88', 'left', null);
    let label, ok = true;
    if (worn === it) { label = 'きている'; ok = false; }
    else if (dressOwned(it)) label = 'きる';
    else if (it.special) { label = 'まだ もらえない'; ok = false; }
    else if (d.acorns >= it.price) label = 'かう（どんぐり ' + it.price + '）';
    else { label = 'どんぐりが たりない'; ok = false; }
    const abW = Math.min(pw - 28, 300), abH = tiny ? 36 : 44;
    const abX = px + pw / 2 - abW / 2, abY = py + ph - abH - (tiny ? 6 : 10);
    panel(abX, abY, abW, abH, abH / 2, ok ? '#ffd166' : 'rgba(200,205,220,.9)', ok ? '#fff' : 'rgba(40,50,90,.25)');
    txtFit(label, px + pw / 2, abY + abH / 2 + 1, tiny ? 15 : 18, abW - 20, ok ? '#5a3300' : '#6a7090', 'center', null);
    dressRect(abX, abY, abW, abH, 'act', 0);
  }
  // 操作のヒント（キーボード・パッド）
  if (!Input.touchMode && !tiny && land) {
    txtFit('←→ しゅるい　↑↓ えらぶ　Enter きる・かう　J ポーズ　Esc もどる', D.pv.cx, by + bh + 18, 12, px - S.l - 20, 'rgba(255,255,255,.95)', 'center');
  }
  // ---- 買うかどうかの確認 ----
  if (D.confirm) {
    const c = D.confirm;
    hud.fillStyle = 'rgba(20,30,60,.55)'; hud.fillRect(0, 0, W, H);
    const cw2 = Math.min(W - 30, 400), ch2 = tiny ? 170 : 200;
    const cx = (W - cw2) / 2, cy = (H - ch2) / 2;
    panel(cx, cy, cw2, ch2, 18, 'rgba(255,252,240,.98)', '#ffd166');
    drawDressIcon(c, cx + 34, cy + 36, 18);
    txtFit('「' + c.name + '」を かう？', cx + 60, cy + 36, fs + 1, cw2 - 74, '#2c3e70', 'left', null);
    txtFit('どんぐり ' + c.price + ' こ（のこり ' + (d.acorns - c.price) + ' こ）', W / 2, cy + (tiny ? 72 : 82), fs * 0.85, cw2 - 30, '#7a5230', 'center', null);
    const bw2 = (cw2 - 50) / 2, bh2 = tiny ? 40 : 48, byy = cy + ch2 - bh2 - 16;
    for (let i = 0; i < 2; i++) {
      const x = cx + 20 + i * (bw2 + 10);
      const on = D.confirmSel === i;
      panel(x, byy, bw2, bh2, bh2 / 2, on ? '#ffd166' : 'rgba(255,255,255,.95)', on ? '#e08a00' : 'rgba(40,50,90,.35)');
      txt(i ? 'やめる' : 'かう', x + bw2 / 2, byy + bh2 / 2 + 1, fs, on ? '#5a3300' : '#2c3e70', 'center', null);
      dressRect(x, byy, bw2, bh2, i ? 'no' : 'yes', 0);
    }
  }
  void small;
}

// 画面の上に出すお知らせ（貯金・とくべつな物）。遊んでいる間・エンディングでは出さずに待つ
let dressNoteLast = 0, dressGiftLooked = false;
function drawDressNote(W, H) {
  const now = performance.now() / 1000;
  const dt = clamp(now - dressNoteLast, 0, 0.1);
  dressNoteLast = now;
  const st = Game.state;
  if (!dressGiftLooked && st === 'title' && R.ok) { dressGiftLooked = true; dressCheckGifts(); }
  const L = Dress.notes;
  if (!L.length || st === 'play' || st === 'ending' || st === 'seed' || Game.help) return;
  if (st === 'clear' && Game.stT < 0.8) return;
  const S = Input.safe;
  const fsz = Math.min(W, H) < 500 ? 13 : 16;
  // きせかえ画面では見出しの下に、ほかは画面のいちばん上に出す
  let y = S.t + (st === 'dress' ? 56 : 8);
  for (let i = 0; i < L.length; i++) {
    const nt = L[i];
    nt.t += dt;
    const a = clamp(Math.min(nt.t * 4, (nt.dur - nt.t) * 2), 0, 1);
    hud.globalAlpha = a;
    const w = Math.min(measure(nt.msg, fsz) + 32, W - 20);
    panel(W / 2 - w / 2, y, w, fsz + 12, (fsz + 12) / 2, 'rgba(255,248,225,.95)', '#ffd166');
    txtFit(nt.msg, W / 2, y + (fsz + 12) / 2 + 1, fsz, w - 20, '#7a5230', 'center', null);
    y += fsz + 16;
  }
  hud.globalAlpha = 1;
  for (let i = L.length - 1; i >= 0; i--) if (L[i].t >= L[i].dur) L.splice(i, 1);
}
