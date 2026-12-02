// コースの仕組み：中心線のスプライン（制御点の配列）から、道路・縁石・壁・コース外の地面を自動で作る
// コースの定義（45_course*.js）は defineCourse({...}) で登録する。制御点 pts の1つ1つ：
//   [x, y, z, opt]  opt（省略可。次の点までなめらかに変わる）：
//     w:  道のはばの半分（m。ふつう 7）
//     bk: バンク（傾き）の強さ（1 で カーブに合わせて自動。0 で平ら）
//     wl / wr: 左 / 右の壁（道のふちから何 m 外か。0 で壁なし）
//     m:  道のふちから何 m まで地面（島）があるか（0 で地面なし＝橋。落ちると雲海）
//     ice: 1 で 凍った道（すべる。50_kart.js）。gr: 重力の倍率（1 がふつう。0.4 などで ふわふわ）
// ほかに（すべて省略可）：
//   blobs の { flat: 高さ, ice: true }：その円の中の地面を平らにして、凍った湖にする
//   colliders：コースの定義にのせる当たる物（雪だるまなど）{ X, Y（地図の向き）か at と d, r, h, kind }。道の上の物は CPU がよける
//   movers：動く当たる物（回る歯車）{ at, d, R, n, spd, tooth }。Track.movers（updateMovers で歯の位置を出す）
//   spins：回る床 { at, d, R, spd }。上に乗ったカートを回す
// 進む向きに見て、右が +d（横のずれ）。x-z 平面で前が (sin yaw, cos yaw) のとき、右は (-cos yaw, sin yaw)
const SURF = { ROAD: 0, KERB: 1, GRASS: 2, SAND: 3, DASH: 4, RAMP: 5, ICE: 6 };
const SURF_NAME = ['road', 'kerb', 'grass', 'sand', 'dash', 'ramp', 'ice'];
const KERB_W = 1.1;            // 縁石のはば
const COURSES = [];
function defineCourse(def) { COURSES[def.id] = def; return def; }

const Track = {
  def: null,
  N: 0, L: 0, step: 1,
  // 中心線（1 m おき）
  px: null, py: null, pz: null, tx: null, tz: null, slope: null, w: null, wl: null, wr: null, mg: null, curv: null, yaw: null,
  line: null,          // CPU の走る線（横のずれ）
  ramps: [], dashes: [], boxes: [], colliders: [],
  ice: null, grav: null,  // 凍った道（0/1）、重力の倍率（制御点の ice / gr から）
  movers: [], spins: [], obst: [], moverT: -1,
  grid: null, gcell: 12, gx0: 0, gz0: 0, gnx: 0, gnz: 0,
  ter: null,           // 地面（島）の高さの格子
  minY: 0,
  checkpoints: [],

  build(def) {
    this.def = def;
    const P = def.pts;
    const n = P.length;
    const opt = (i, k, dflt) => {
      for (let j = 0; j < n; j++) {
        const o = P[(i - j + n) % n][3];
        if (o && o[k] !== undefined) return o[k];
      }
      return dflt;
    };
    // 各制御点の設定を決める（書いていない項目は 前の点を引きつぐ）
    const cp = P.map((p, i) => ({ x: p[0], y: p[1], z: p[2], w: opt(i, 'w', 7), bk: opt(i, 'bk', 1), wl: opt(i, 'wl', 0), wr: opt(i, 'wr', 0), m: opt(i, 'm', 26), ice: opt(i, 'ice', 0), gr: opt(i, 'gr', 1) }));
    // Catmull-Rom で細かくたどり、長さをはかる
    const cr = (a, b, c, d, t) => {
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    };
    const SUB = 40;
    const dense = [];
    for (let i = 0; i < n; i++) {
      const a = cp[(i - 1 + n) % n], b = cp[i], c = cp[(i + 1) % n], d = cp[(i + 2) % n];
      for (let k = 0; k < SUB; k++) {
        const t = k / SUB;
        const s = smooth(t);
        dense.push({
          x: cr(a.x, b.x, c.x, d.x, t), y: cr(a.y, b.y, c.y, d.y, t), z: cr(a.z, b.z, c.z, d.z, t),
          w: lerp(b.w, c.w, s), bk: lerp(b.bk, c.bk, s), wl: lerp(b.wl, c.wl, s), wr: lerp(b.wr, c.wr, s), m: lerp(b.m, c.m, s),
          ice: b.ice, gr: lerp(b.gr, c.gr, s),
        });
      }
    }
    this.cpDense = SUB;
    const acc = [0];
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      acc.push(acc[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    }
    const total = acc[dense.length];
    const N = Math.round(total / this.step);
    this.N = N; this.L = total;
    const F = (k) => new Float32Array(N);
    const px = this.px = F(), py = this.py = F(), pz = this.pz = F();
    const w = this.w = F(), wl = this.wl = F(), wr = this.wr = F(), mg = this.mg = F(), bk = F();
    const ice = this.ice = new Uint8Array(N), grav = this.grav = F();
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = (i / N) * total;
      while (acc[j + 1] < s) j++;
      const a = dense[j], b = dense[(j + 1) % dense.length];
      const t = (s - acc[j]) / (acc[j + 1] - acc[j] || 1);
      px[i] = lerp(a.x, b.x, t); py[i] = lerp(a.y, b.y, t); pz[i] = lerp(a.z, b.z, t);
      w[i] = lerp(a.w, b.w, t); wl[i] = lerp(a.wl, b.wl, t); wr[i] = lerp(a.wr, b.wr, t); mg[i] = lerp(a.m, b.m, t); bk[i] = lerp(a.bk, b.bk, t);
      ice[i] = a.ice ? 1 : 0; grav[i] = lerp(a.gr, b.gr, t);
    }
    this.step = total / N;
    this.acc = acc;
    // 向き・曲がり具合・バンク
    const tx = this.tx = F(), tz = this.tz = F(), yaw = this.yaw = F(), curv = this.curv = F(), slope = this.slope = F(), grade = this.grade = F();
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      const dx = px[b] - px[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
      yaw[i] = Math.atan2(tx[i], tz[i]);
      grade[i] = (py[b] - py[a]) / (2 * this.step);
    }
    for (let i = 0; i < N; i++) {
      // まわり 6 m の向きの変わり方から曲がり具合（左に曲がると +）
      const a = (i - 3 + N) % N, b = (i + 3) % N;
      curv[i] = angDiff(yaw[a], yaw[b]) / (6 * this.step);
    }
    // バンク：曲がり具合をならしてから、外側が高くなるように
    const sm = this.smoothArr(curv, 10);
    for (let i = 0; i < N; i++) slope[i] = clamp(sm[i] * 5.5, -0.2, 0.2) * bk[i];
    this.minY = Infinity;
    for (let i = 0; i < N; i++) this.minY = Math.min(this.minY, py[i]);
    this.buildGrid();
    this.buildLine();
    // 目印（周回の確認用）：4 つの区間
    this.checkpoints = [0, 0.25, 0.5, 0.75].map((f) => Math.floor(f * N));
    // 加速板・ジャンプ台・アイテムボックス・当たる物（コースの定義から、長さ s で置く）
    this.ramps = (def.ramps || []).map((r) => ({ i: this.idxAt(this.sOf(r)), len: r.len || 7, h: r.h || 1.3, kick: r.kick || 5, d0: r.d0 ?? -99, d1: r.d1 ?? 99 }));
    this.dashes = (def.dashes || []).map((r) => ({ i: this.idxAt(this.sOf(r)), len: r.len || 5, d: r.d || 0, hw: r.hw || 1.8 }));
    this.boxes = [];
    for (const row of def.boxes || []) {
      const i = this.idxAt(this.sOf(row));
      for (const d of row.d) {
        const p = this.pointAt(i, d);
        this.boxes.push({ x: p[0], y: p[1] + 1.1, z: p[2], i, t: 0, gone: 0, spin: this.boxes.length });
      }
    }
    this.buildExtras(def);
    this.buildTerrain();
  },
  // 当たる物・動く物・回る床（コースの定義から）。道の上の物は CPU の走る線をずらしてよける
  buildExtras(def) {
    const posOf = (c) => {
      if (c.at !== undefined || c.s !== undefined) { const i = this.idxAt(this.sOf(c)); const p = this.pointAt(i, c.d || 0); return [p[0], p[1], p[2], i]; }
      const x = c.X !== undefined ? -c.X : c.x, z = c.Y !== undefined ? c.Y : c.z;
      const i = this.nearest(x, z, c.y ?? null, 4);
      return [x, c.y ?? (i >= 0 ? this.py[i] : 0), z, i];
    };
    this.colliders = (def.colliders || []).map((c) => {
      const [x, y, z, i] = posOf(c);
      return { x, y, z, r: c.r || 1, h: c.h || 2, kind: c.kind || '', i };
    });
    this.obst = this.colliders.filter((c) => c.i >= 0 && Math.abs(this.local(c.x, c.z, c.i, this._l).d) < this.w[c.i] + KERB_W + c.r);
    this.movers = (def.movers || []).map((m) => {
      const [x, y, z, i] = posOf(m);
      const n = m.n || 6;
      return { x, y, z, i, R: m.R || 6, n, spd: m.spd || 1, tooth: m.tooth || 1.1, ph: m.ph || 0, a: 0, teeth: Array.from({ length: n }, () => ({ x, z })) };
    });
    // 歯車の まん中（歯のない所）も当たる
    for (const m of this.movers) this.colliders.push({ x: m.x, y: m.y - 1, z: m.z, r: m.R - 0.9, h: 4, kind: 'gearBody', i: m.i });
    this.spins = (def.spins || []).map((m) => { const [x, y, z, i] = posOf(m); return { x, y, z, i, R: m.R || 7, spd: m.spd || 0.6 }; });
    this.moverT = -1;
    this.updateMovers(0);
    // 凍った道では カーブの手前で早めにゆるめる
    for (let i = 0; i < this.N; i++) if (this.ice[i]) this.vmax[i] *= 0.82;
    // 道の上の当たる物：CPU の走る線を 物の反対がわへ寄せる
    // 回る歯車は、歯がとどく いちばん内がわを 当たる物として あつかう
    const avoid = this.obst.map((c) => ({ i: c.i, d: this.local(c.x, c.z, c.i, this._l).d, r: c.r }));
    for (const m of this.movers) {
      const d0 = this.local(m.x, m.z, m.i, this._l).d;
      avoid.push({ i: m.i, d: d0 - Math.sign(d0) * m.R, r: m.tooth + 0.4 });
    }
    this.applyAvoid(avoid);
    this.colN = this.colliders.length;
  },
  // 飾り（decor）があとから足した当たる物の仕上げ。高さ y を書いていない物は、その場所の地面の高さを入れる
  // （書いていないと 50_kart.js で高さの判定ができず、当たらなかった）。道の上・道のすぐそばの物は CPU がよける
  // 飾りは Course.build で Track.build のあとに足されるので、最初に当たり判定をするときに 1 回だけ呼ぶ（colN でおぼえる）
  fixColliders() {
    if (this.colN === this.colliders.length) return;
    const add = [];
    for (let n = this.colN || 0; n < this.colliders.length; n++) {
      const c = this.colliders[n];
      if (c.i === undefined) c.i = this.nearest(c.x, c.z, c.y ?? null, 4);
      if (c.y === undefined) {
        const h = this.terH(c.x, c.z);
        c.y = h !== null ? h : c.i >= 0 ? this.py[c.i] : 0;
      }
      if (c.i < 0) continue;
      const d = this.local(c.x, c.z, c.i, this._l).d;
      // 道（縁石まで）に かかる物だけ（buildExtras の obst と同じ決め方。高さが道とちがう物＝下の島の物は のぞく）
      if (Math.abs(d) < this.w[c.i] + KERB_W + c.r && Math.abs(c.y - this.py[c.i]) < 6) {
        this.obst.push(c);
        add.push({ i: c.i, d, r: c.r });
      }
    }
    this.applyAvoid(add);
    this.colN = this.colliders.length;
  },
  // CPU の走る線を、当たる物の反対がわへ寄せる（avoid：{ i, d, r } の列）
  applyAvoid(avoid) {
    if (avoid.length) {
      const N = this.N, push = new Float32Array(N), wt = new Float32Array(N);
      for (const c of avoid) {
        const d0 = c.d;
        const side = d0 > 0 ? -1 : 1;
        const want = clamp((d0 + side * (c.r + 2.6)) / this.w[c.i], -0.85, 0.85);
        for (let k = -26; k <= 14; k++) {
          const j = this.wrap(c.i + Math.round(k / this.step));
          const f = k < 0 ? smooth(1 - (-k) / 26) : smooth(1 - k / 14);
          if (f > wt[j]) { wt[j] = f; push[j] = want; }
        }
      }
      for (let i = 0; i < N; i++) this.line[i] = lerp(this.line[i], push[i], wt[i]);
    }
  },
  // 動く物の位置を、時間 t（秒）から決める（同じ t なら いつも同じ位置）
  updateMovers(t) {
    if (t === this.moverT) return;
    this.moverT = t;
    for (const m of this.movers) {
      m.a = m.ph + t * m.spd;
      for (let k = 0; k < m.n; k++) {
        const a = m.a + k * TAU / m.n;
        m.teeth[k].x = m.x + Math.cos(a) * m.R; m.teeth[k].z = m.z + Math.sin(a) * m.R;
      }
    }
  },
  // 制御点の番号（小数で間も）→ 長さ s
  sAt(at) {
    const k = at * this.cpDense, j = Math.floor(k), f = k - j;
    const a = this.acc, n = a.length - 1;
    return lerp(a[((j % n) + n) % n], a[(((j + 1) % n) + n) % n] || this.L, f);
  },
  sOf(r) { return r.at !== undefined ? this.sAt(r.at) : r.s; },
  idxAt(s) { return ((Math.round(s / this.step) % this.N) + this.N) % this.N; },
  wrap(i) { const N = this.N; return ((i % N) + N) % N; },
  // ならした配列（前後 k 点の平均、輪になっている）
  smoothArr(a, k) {
    const N = a.length, out = new Float32Array(N);
    let sum = 0;
    for (let j = -k; j <= k; j++) sum += a[(j + N) % N];
    for (let i = 0; i < N; i++) {
      out[i] = sum / (2 * k + 1);
      sum += a[(i + k + 1) % N] - a[(i - k + N) % N];
    }
    return out;
  },
  // 中心線の i 番目から横に d ずれた点（道の面の高さ）
  pointAt(i, d) {
    i = this.wrap(i);
    return [this.px[i] - this.tz[i] * d, this.py[i] + d * this.slope[i], this.pz[i] + this.tx[i] * d];
  },

  // ---- 近い点を早く見つけるための格子 ----
  buildGrid() {
    const N = this.N, c = this.gcell;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < N; i++) { x0 = Math.min(x0, this.px[i]); x1 = Math.max(x1, this.px[i]); z0 = Math.min(z0, this.pz[i]); z1 = Math.max(z1, this.pz[i]); }
    this.gx0 = x0 - c * 2; this.gz0 = z0 - c * 2;
    this.gnx = Math.ceil((x1 - x0) / c) + 5; this.gnz = Math.ceil((z1 - z0) / c) + 5;
    const g = this.grid = Array.from({ length: this.gnx * this.gnz }, () => []);
    for (let i = 0; i < N; i++) {
      const gx = Math.floor((this.px[i] - this.gx0) / c), gz = Math.floor((this.pz[i] - this.gz0) / c);
      g[gz * this.gnx + gx].push(i);
    }
  },
  // (x, z) にいちばん近い中心線の点（高さ yRef に近いものを優先）。遠すぎるときは -1
  nearest(x, z, yRef = null, rad = 2) {
    const c = this.gcell;
    const gx = Math.floor((x - this.gx0) / c), gz = Math.floor((z - this.gz0) / c);
    let best = -1, bd = Infinity;
    for (let zz = gz - rad; zz <= gz + rad; zz++) {
      if (zz < 0 || zz >= this.gnz) continue;
      for (let xx = gx - rad; xx <= gx + rad; xx++) {
        if (xx < 0 || xx >= this.gnx) continue;
        const L = this.grid[zz * this.gnx + xx];
        for (let k = 0; k < L.length; k++) {
          const i = L[k];
          const dx = this.px[i] - x, dz = this.pz[i] - z;
          let d = dx * dx + dz * dz;
          if (yRef !== null) { const dy = this.py[i] - yRef; if (dy > 6 || dy < -12) d += 400 + dy * dy; }
          if (d < bd) { bd = d; best = i; }
        }
      }
    }
    return best;
  },
  // 前回の点 hint のまわり（後ろ back、前 fwd）でいちばん近い点。周回の進みぐあいを数えるのに使う
  nearestNear(x, z, hint, back = 20, fwd = 60) {
    let best = hint, bd = Infinity;
    for (let k = -back; k <= fwd; k++) {
      const i = this.wrap(hint + k);
      const dx = this.px[i] - x, dz = this.pz[i] - z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  },
  // 点 i から見た (x, z) の横のずれ d と、前後のずれ u
  local(x, z, i, out) {
    const dx = x - this.px[i], dz = z - this.pz[i];
    out.d = -dx * this.tz[i] + dz * this.tx[i];
    out.u = dx * this.tx[i] + dz * this.tz[i];
    return out;
  },

  // ---- 地面の問い合わせ ----
  // 戻り値 out（null なら下に何もない＝雲海）：y 高さ, surf 種類, i 近い点, d 横のずれ, nx/ny/nz 面の向き, onRoad
  _l: { d: 0, u: 0 },
  ground(x, z, yRef, out) {
    const i = this.nearest(x, z, yRef);
    out.i = i;
    if (i >= 0) {
      const l = this.local(x, z, i, this._l);
      const d = l.d;
      const ad = Math.abs(d), w = this.w[i];
      out.d = d;
      if (ad <= w + KERB_W && Math.abs(l.u) < this.step * 2.5) {
        // 道路：前後の点の間で高さを補う
        const j = this.wrap(i + (l.u >= 0 ? 1 : -1));
        const f = Math.min(1, Math.abs(l.u) / this.step);
        const y0 = this.py[i] + d * this.slope[i], y1 = this.py[j] + d * this.slope[j];
        let y = lerp(y0, y1, f);
        let surf = ad > w ? SURF.KERB : this.ice[i] ? SURF.ICE : SURF.ROAD;
        // ジャンプ台
        for (const r of this.ramps) {
          let k = this.wrap(i - r.i);
          if (k < r.len && d >= r.d0 && d <= r.d1) { const u = (k + (l.u >= 0 ? f : -f)) / r.len; if (u >= 0 && u <= 1) { y += r.h * u; surf = SURF.RAMP; out.ramp = r; } }
        }
        // 加速板
        for (const r of this.dashes) {
          const k = this.wrap(i - r.i);
          if (k < r.len && Math.abs(d - r.d) < r.hw) surf = SURF.DASH;
        }
        out.y = y; out.surf = surf; out.onRoad = true;
        // 面の向き：バンクの傾きと上り下り
        const s = this.slope[i], gr = this.grade[i];
        let nx = this.tz[i] * s - this.tx[i] * gr, ny = 1, nz = -this.tx[i] * s - this.tz[i] * gr;
        const nl = Math.hypot(nx, ny, nz);
        out.nx = nx / nl; out.ny = ny / nl; out.nz = nz / nl;
        return out;
      }
    }
    out.onRoad = false;
    const T0 = this.ter;
    const h = this.terH(x, z);
    if (h === null) return null;
    out.y = h;
    out.surf = this.terSurf(x, z);
    const e = 0.8;
    const hx = (this.terH(x + e, z) ?? h) - (this.terH(x - e, z) ?? h);
    const hz = (this.terH(x, z + e) ?? h) - (this.terH(x, z - e) ?? h);
    const nl = Math.hypot(hx, 2 * e, hz);
    out.nx = -hx / nl; out.ny = 2 * e / nl; out.nz = -hz / nl;
    void T0;
    return out;
  },

  // ---- 島の地面（高さの格子）----
  buildTerrain() {
    const def = this.def;
    const cell = def.terCell || 3;
    const N = this.N;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < N; i++) {
      const m = this.mg[i] + this.w[i] + 4;
      x0 = Math.min(x0, this.px[i] - m); x1 = Math.max(x1, this.px[i] + m);
      z0 = Math.min(z0, this.pz[i] - m); z1 = Math.max(z1, this.pz[i] + m);
    }
    for (const b of def.blobs || []) { x0 = Math.min(x0, b.x - b.r); x1 = Math.max(x1, b.x + b.r); z0 = Math.min(z0, b.z - b.r); z1 = Math.max(z1, b.z + b.r); }
    x0 = Math.floor(x0 / cell) * cell - cell; z0 = Math.floor(z0 / cell) * cell - cell;
    const nx = Math.ceil((x1 - x0) / cell) + 3, nz = Math.ceil((z1 - z0) / cell) + 3;
    const h = new Float32Array(nx * nz), land = new Uint8Array(nx * nz), sand = new Uint8Array(nx * nz), iceT = new Uint8Array(nx * nz);
    const rng = makeRng(def.seed || 1);
    const ph = [rng() * 10, rng() * 10, rng() * 10];
    const base = (x, z) => {
      let y = def.baseY || 0;
      y += Math.sin(x * 0.045 + ph[0]) * Math.sin(z * 0.05 + ph[1]) * 1.2 + Math.sin((x + z) * 0.11 + ph[2]) * 0.35;
      for (const b of def.blobs || []) {
        const d = Math.hypot(x - b.x, z - b.z) / b.r;
        if (d < 1 && b.h) y += b.h * smooth(1 - d);
      }
      return y;
    };
    // 島のふちのゆらぎ
    const edgeN = (x, z) => Math.sin(x * 0.13 + ph[1]) * 2.2 + Math.sin(z * 0.17 + ph[0]) * 2.2 + Math.sin((x - z) * 0.07) * 3;
    const L = this._l;
    for (let gz = 0; gz < nz; gz++) {
      for (let gx = 0; gx < nx; gx++) {
        const x = x0 + gx * cell, z = z0 + gz * cell, k = gz * nx + gx;
        let i = this.nearest(x, z, null, 4);
        if (i < 0) i = this.nearestBrute(x, z);
        this.local(x, z, i, L);
        const ad = Math.hypot(x - this.px[i], z - this.pz[i]);
        const lat = Math.abs(L.d), w = this.w[i];
        let isLand = this.mg[i] > 0.5 && lat < w + this.mg[i] + edgeN(x, z) * (this.mg[i] > 8 ? 1 : 0.2);
        for (const b of def.blobs || []) if (Math.hypot(x - b.x, z - b.z) < b.r + edgeN(x, z)) isLand = true;
        // 橋のまわりは 地面をあけておく（道の真下に地面があると 落ちないので）
        if (this.mg[i] <= 0.5 && lat < w + 6) isLand = false;
        land[k] = isLand ? 1 : 0;
        const dc = clamp(L.d, -(w + KERB_W), w + KERB_W);
        const edgeH = this.py[i] + dc * this.slope[i] - 0.12;
        const t = smooth(clamp((lat - w - KERB_W) / 20, 0, 1));
        h[k] = lerp(edgeH, base(x, z), ad > 60 ? 1 : t);
        void ad;
        // 平らな所（凍った湖など）：まわりから なめらかに その高さへ
        for (const b of def.blobs || []) {
          if (b.flat === undefined) continue;
          const q = Math.hypot(x - b.x, z - b.z) / b.r;
          if (q < 1.15 && lat > w + KERB_W) {
            const f = smooth(clamp((1.15 - q) / 0.3, 0, 1)) * clamp((lat - w - KERB_W) / 3, 0, 1);
            h[k] = lerp(h[k], b.flat, f);
            if (b.ice && q < 1) iceT[k] = 1;
          }
        }
      }
    }
    // 砂：島のふちの近く
    for (let gz = 1; gz < nz - 1; gz++) for (let gx = 1; gx < nx - 1; gx++) {
      const k = gz * nx + gx;
      if (!land[k]) continue;
      let edge = false;
      for (let a = -2; a <= 2 && !edge; a++) for (let b = -2; b <= 2; b++) { const q = (gz + a) * nx + gx + b; if (q >= 0 && q < land.length && !land[q]) { edge = true; break; } }
      sand[k] = edge && !iceT[k] ? 1 : 0;
    }
    this.ter = { x0, z0, cell, nx, nz, h, land, sand, ice: iceT };
  },
  nearestBrute(x, z) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.N; i += 2) { const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  },
  // 地面の高さ（島の外なら null）
  terH(x, z) {
    const T0 = this.ter;
    const fx = (x - T0.x0) / T0.cell, fz = (z - T0.z0) / T0.cell;
    const gx = Math.floor(fx), gz = Math.floor(fz);
    if (gx < 0 || gz < 0 || gx >= T0.nx - 1 || gz >= T0.nz - 1) return null;
    const k = gz * T0.nx + gx;
    const L = T0.land;
    if (!L[k] || !L[k + 1] || !L[k + T0.nx] || !L[k + T0.nx + 1]) return null;
    const u = fx - gx, v = fz - gz, H = T0.h;
    // メッシュと同じ三角形で補う（左下と右上をむすぶ対角線）
    if (u + v <= 1) return H[k] + (H[k + 1] - H[k]) * u + (H[k + T0.nx] - H[k]) * v;
    return H[k + T0.nx + 1] + (H[k + T0.nx] - H[k + T0.nx + 1]) * (1 - u) + (H[k + 1] - H[k + T0.nx + 1]) * (1 - v);
  },
  terSurf(x, z) {
    const T0 = this.ter;
    const gx = Math.round((x - T0.x0) / T0.cell), gz = Math.round((z - T0.z0) / T0.cell);
    const k = gz * T0.nx + gx;
    return T0.ice[k] ? SURF.ICE : T0.sand[k] ? SURF.SAND : SURF.GRASS;
  },

  // ---- CPU の走る線：カーブの内側をなめらかに通る（-1〜1 を道のはばにかける）----
  buildLine() {
    const N = this.N;
    // 先の曲がり具合（前 25 m の平均）で、内側へ寄る
    const ahead = new Float32Array(N);
    const sm = this.smoothArr(this.curv, 14);
    for (let i = 0; i < N; i++) ahead[i] = sm[(i + 8) % N];
    const line = new Float32Array(N);
    // 左に曲がる（curv > 0）ときは左（-d）へ
    for (let i = 0; i < N; i++) line[i] = -clamp(ahead[i] * 18, -0.75, 0.75);
    this.line = this.smoothArr(this.smoothArr(line, 12), 12);
    // 安全な速さ（カーブの手前で減速する目安）。曲がり具合 c で v = sqrt(横加速度 / c)
    this.vmax = new Float32Array(N);
    const smc = this.smoothArr(this.curv, 4);
    for (let i = 0; i < N; i++) this.vmax[i] = Math.min(60, Math.sqrt(29 / Math.max(1e-4, Math.abs(smc[i]))));
  },
};
