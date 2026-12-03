// バトル用のアリーナ（周回のない、閉じた広場）のしくみ
//
// アリーナは「床の部品」を ならべて作る（2.5D：ある場所の高さは いちばん高い部品の高さ。部品のない所は雲海へ落ちる）
//   { k: 'sec', x, z, r0, r1, a0, a1, y }        円・輪・おうぎ形（a0〜a1 はラジアン。atan2(dz, dx) の向き。書かないと 一周）
//   { k: 'rect', x, z, hw, hd, y }               四角（hw: x の半分のはば、hd: z の半分のはば）
//   { k: 'ramp', x, z, hw, hd, y0, y1, dir }     坂（dir: 'x+' | 'x-' | 'z+' | 'z-' の向きへ y0 から y1 まで のぼる）
//   rect / ramp は rot（ラジアン）で 回せる（ローカルの z 軸が ワールドの (-sin rot, cos rot) を向く）
//   どれにも： ice: 1（凍った床）、dash: 1（加速板）、c: 色の組（'a' 床 / 'b' 高台 / 'c' 橋・小島）、b: 横の壁の下の高さ
// 高い部品のふち（下と 0.9 m より差がある所）には、下から のぼれない「見えない かべ」（当たる物）を自動で置く。上からは落ちられる
//
// コースのしくみ（40_track.js / 42_course.js）を そのまま使うため、つぎのように つなぐ：
//   - Track の中心線は「安全な輪」（def.loop の円）。雲海に落ちたカートは ふうせんどりが この輪の上へ もどす
//   - Track.ground / Track.terH は アリーナのときだけ 部品から高さを出す（下のラッパー）
//   - 道路のメッシュは作らず、島の地面のかわりに 部品のメッシュを作る
// 定義（46_arena1〜3.js）は defineArena({...}) で登録する。id は 10 から（レースのコースとは別の一覧 ARENA_LIST）
const ARENA_LIST = [];
const ARENA_PAL = {
  floorA: 0xf3e6c8, floorB: 0xe8d4ae, platA: 0xa8dcf0, platB: 0x8cc8e6, bridgeA: 0xd8b68a, bridgeB: 0xc9a274,
  rampA: 0xffd166, rampB: 0xff8a5a, side: 0xd2b48c, sideDk: 0xa88462, rim: 0xfff8ea,
  rock: 0xb08a66, rockDk: 0x7d6150, ice: 0xd2f0ff, iceB: 0xbfe4f8, dashA: 0xff9a3a, dashB: 0xffd166,
  fence: 0xfff4e0, fenceDk: 0x4fa8e6, stand: 0xffffff,
};

function defineArena(def) {
  def.arena = true;
  def.laps = 0;
  def.noPillars = true;
  for (const p of def.pieces) arenaPrep(p);
  // 安全な輪（中心線）：高さは 部品から
  const L = def.loop, n = 20, pts = [];
  for (let k = 0; k < n; k++) {
    const a = k * TAU / n, x = L.x + Math.cos(a) * L.r, z = L.z + Math.sin(a) * L.r;
    const y = arenaHeightIn(def.pieces, x, z);
    pts.push([x, y === null ? 0 : y, z, k === 0 ? { w: 6, bk: 0, wl: 0, wr: 0, m: 0 } : undefined]);
  }
  def.pts = pts;
  ARENA_LIST.push(def.id);
  return defineCourse(def);
}

// 部品の下ごしらえ（坂の向き・面の向き）
function arenaPrep(p) {
  if (p.k === 'sec') {
    p.r0 = p.r0 || 0;
    if (p.a0 === undefined) { p.a0 = 0; p.a1 = TAU; }
    p.full = p.a1 - p.a0 >= TAU - 1e-6;
    p.n = [0, 1, 0];
  } else {
    p.rc = Math.cos(p.rot || 0); p.rs = Math.sin(p.rot || 0);
    if (p.k === 'ramp') {
      p.ax = p.dir[0]; p.s = p.dir[1] === '+' ? 1 : -1;
      const len = (p.ax === 'x' ? p.hw : p.hd) * 2, g = (p.y1 - p.y0) / len * p.s;
      const lx = p.ax === 'x' ? -g : 0, lz = p.ax === 'z' ? -g : 0, l = Math.hypot(lx, 1, lz);
      p.n = [(lx * p.rc - lz * p.rs) / l, 1 / l, (lx * p.rs + lz * p.rc) / l];
    } else p.n = [0, 1, 0];
  }
  if (p.y === undefined) p.y = Math.max(p.y0, p.y1);
}

// 部品 p の (x, z) での高さ（外なら null）
function arenaPieceH(p, x, z) {
  const dx = x - p.x, dz = z - p.z;
  if (p.k === 'sec') {
    const r2 = dx * dx + dz * dz;
    if (r2 > p.r1 * p.r1 || r2 < p.r0 * p.r0) return null;
    if (!p.full) {
      let a = Math.atan2(dz, dx) - p.a0;
      a -= Math.floor(a / TAU) * TAU;
      if (a > p.a1 - p.a0) return null;
    }
    return p.y;
  }
  // ローカルの座標へ（回してあるとき）
  const lx = dx * p.rc + dz * p.rs, lz = -dx * p.rs + dz * p.rc;
  if (lx > p.hw || lx < -p.hw || lz > p.hd || lz < -p.hd) return null;
  if (p.k === 'rect') return p.y;
  const u = p.ax === 'x' ? lx / p.hw : lz / p.hd; // -1〜1
  return p.y0 + (p.y1 - p.y0) * (u * p.s + 1) / 2;
}
// いちばん高い部品（なければ null）。結果は 使いまわしの入れ物 _atop に入る
const _atop = { y: 0, p: null };
function arenaTopIn(P, x, z) {
  let best = -Infinity, bp = null;
  for (let i = 0; i < P.length; i++) {
    const h = arenaPieceH(P[i], x, z);
    if (h !== null && h > best) { best = h; bp = P[i]; }
  }
  if (!bp) return null;
  _atop.y = best; _atop.p = bp;
  return _atop;
}
function arenaHeightIn(P, x, z) { const t = arenaTopIn(P, x, z); return t ? t.y : null; }
function arenaTop(x, z) { return arenaTopIn(Track.def.pieces, x, z); }
function arenaH(x, z) { return arenaHeightIn(Track.def.pieces, x, z); }

// 地面の問い合わせ（Track.ground と同じ形で返す）
function arenaGround(x, z, out) {
  const t = arenaTop(x, z);
  if (!t) return null;
  const p = t.p;
  out.y = t.y;
  out.surf = p.dash ? SURF.DASH : p.ice ? SURF.ICE : SURF.ROAD;
  out.ramp = null; out.onRoad = true; out.d = 0;
  let i = Track.nearest(x, z, null, 3);
  if (i < 0) i = Track.nearestBrute(x, z);
  out.i = i;
  out.nx = p.n[0]; out.ny = p.n[1]; out.nz = p.n[2];
  return out;
}

// 部品のふちを step m おきにたどる：fn(x, z, 外向きの nx, nz, ふちの長さ方向の点の番号)
function arenaPerim(p, step, fn) {
  if (p.k === 'sec') {
    const arc = (r, sgn) => {
      const n = Math.max(2, Math.ceil((p.a1 - p.a0) * r / step));
      for (let k = 0; k <= n; k++) { const a = p.a0 + (p.a1 - p.a0) * k / n, c = Math.cos(a), s = Math.sin(a); fn(p.x + c * r, p.z + s * r, c * sgn, s * sgn, k); }
    };
    arc(p.r1, 1);
    if (p.r0 > 0.5) arc(p.r0, -1);
    if (!p.full) {
      for (const [a, sgn] of [[p.a0, -1], [p.a1, 1]]) {
        const c = Math.cos(a), s = Math.sin(a), nx = -s * sgn, nz = c * sgn;
        const n = Math.max(1, Math.ceil((p.r1 - p.r0) / step));
        for (let k = 0; k <= n; k++) { const r = p.r0 + (p.r1 - p.r0) * k / n; fn(p.x + c * r, p.z + s * r, nx, nz, k); }
      }
    }
    return;
  }
  // ローカルで 4 つの辺をたどり、ワールドへ回す
  const c = p.rc, s = p.rs;
  const side = (x0, z0, x1, z1, nx, nz) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step));
    const wnx = nx * c - nz * s, wnz = nx * s + nz * c;
    for (let k = 0; k <= n; k++) {
      const lx = lerp(x0, x1, k / n), lz = lerp(z0, z1, k / n);
      fn(p.x + lx * c - lz * s, p.z + lx * s + lz * c, wnx, wnz, k);
    }
  };
  const x0 = -p.hw, x1 = p.hw, z0 = -p.hd, z1 = p.hd;
  side(x0, z0, x1, z0, 0, -1); side(x0, z1, x1, z1, 0, 1); side(x0, z0, x0, z1, -1, 0); side(x1, z0, x1, z1, 1, 0);
}

// ---- アリーナを作り終えたら：くじ箱・かべ・さく・落ちる高さ・道しるべ ----
const Arena = {
  nav: null,       // CPU の道しるべ（66_battle_ai.js）
  fences: [],      // さく（見た目用の点）
  stand: null,     // 脱落したカートの おうえん席
  finish(def) {
    const P = def.pieces;
    // 落ちる高さ：いちばん低い床から
    let lo = Infinity, hi = -Infinity;
    for (const p of P) { lo = Math.min(lo, p.k === 'ramp' ? Math.min(p.y0, p.y1) : p.y); hi = Math.max(hi, p.y); }
    Track.minY = lo;
    def.hiY = hi;
    // くじ箱
    Track.boxes = [];
    for (const [x, z] of def.boxAt || []) {
      const y = arenaHeightIn(P, x, z) ?? 0;
      Track.boxes.push({ x, y: y + 1.1, z, i: Track.nearestBrute(x, z), t: 0, gone: 0, spin: Track.boxes.length });
    }
    // 高い部品のふち：下から のぼれない かべ（当たる物）
    const C = Track.colliders;
    for (const p of P) {
      arenaPerim(p, 1.15, (x, z, nx, nz) => {
        const top = arenaPieceH(p, x - nx * 0.05, z - nz * 0.05);
        if (top === null) return;
        const qx = x + nx * 1.0, qz = z + nz * 1.0;
        const lower = arenaHeightIn(P, qx, qz);
        if (lower === null || top - lower < 0.9) return;
        // 同じ所に もう かべがあれば 足さない
        for (let i = C.length - 1; i >= 0 && i > C.length - 40; i--) if (C[i].kind === 'wall' && (C[i].x - qx) ** 2 + (C[i].z - qz) ** 2 < 0.36) return;
        C.push({ x: qx, z: qz, y: lower, r: 0.95, h: top - lower - 0.25, kind: 'wall', i: -1 });
      });
    }
    // さく（弧 {x, z, r, a0, a1} か 線 {x0, z0, x1, z1}）：くいを 1.3 m おきに
    this.fences = [];
    for (const f of def.fences || []) {
      const pts = [];
      if (f.r !== undefined) {
        const n = Math.max(2, Math.ceil((f.a1 - f.a0) * f.r / 1.3));
        for (let k = 0; k <= n; k++) { const a = f.a0 + (f.a1 - f.a0) * k / n; pts.push([f.x + Math.cos(a) * f.r, f.z + Math.sin(a) * f.r]); }
      } else {
        const n = Math.max(1, Math.ceil(Math.hypot(f.x1 - f.x0, f.z1 - f.z0) / 1.3));
        for (let k = 0; k <= n; k++) pts.push([lerp(f.x0, f.x1, k / n), lerp(f.z0, f.z1, k / n)]);
      }
      const ys = pts.map(([x, z]) => arenaHeightIn(P, x, z) ?? 0);
      pts.forEach(([x, z], k) => C.push({ x, z, y: ys[k], r: 0.45, h: 1.6, kind: 'fence', i: -1 }));
      this.fences.push({ pts, ys });
    }
    // 床の上の 当たる物（木・柱など）{ x, z, r, h, kind }
    for (const o of def.props || []) {
      const y = arenaHeightIn(P, o.x, o.z) ?? 0;
      C.push({ x: o.x, z: o.z, y, r: o.r || 1, h: o.h || 3, kind: o.kind || 'prop', i: -1 });
    }
    // おうえん席（脱落したカートを ならべる雲）
    const s = def.stand;
    this.stand = s ? { x: s.x, y: s.y, z: s.z, yaw: s.yaw } : { x: 0, y: hi + 8, z: 0, yaw: 0 };
    buildArenaNav(def);
  },
  // 何番目の席か → [x, y, z, yaw]
  standPos(slot) {
    const s = this.stand, rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw);
    const d = (slot - 3.5) * 3.2;
    return [s.x + rx * d, s.y, s.z + rz * d, s.yaw];
  },
  // スタートの位置：def.spawn の円の上に ならび、まん中を向く
  spawnPos(slot, n) {
    const S = Track.def.spawn;
    const a = (S.a0 || 0) + slot * TAU / Math.max(n, 2);
    const x = S.x + Math.cos(a) * S.r, z = S.z + Math.sin(a) * S.r;
    const y = arenaH(x, z) ?? 0;
    return [x, y, z, Math.atan2(S.x - x, S.z - z)];
  },
};

// ---- Track / Course に アリーナを つなぐ（アリーナのときだけ 中身を入れかえる）----
{
  const build0 = Track.build;
  Track.build = function (def) { build0.call(this, def); if (def.arena) Arena.finish(def); };
  const ground0 = Track.ground;
  Track.ground = function (x, z, yRef, out) { return this.def && this.def.arena ? arenaGround(x, z, out) : ground0.call(this, x, z, yRef, out); };
  const terH0 = Track.terH;
  Track.terH = function (x, z) { return this.def && this.def.arena ? arenaH(x, z) : terH0.call(this, x, z); };
  const road0 = Course.buildRoad, ter0 = Course.buildTerrainMesh;
  Course.buildRoad = function () { return this.def.arena ? new Geo() : road0.call(this); };
  Course.buildTerrainMesh = function () { return this.def.arena ? buildArenaMesh(this.def) : ter0.call(this); };
}

// ---- 見た目：床・横の壁・ふち・がけの下の岩・さく・おうえん席 ----
function buildArenaMesh(def) {
  const g = new Geo(0.04);
  const ap = {};
  for (const k in ARENA_PAL) ap[k] = hex(def.apal && def.apal[k] !== undefined ? def.apal[k] : ARENA_PAL[k]);
  const P = def.pieces, UP = [0, 1, 0];
  const base = def.base ?? 0;
  const colOf = (p, i, j) => {
    if (p.dash) return (i + j) % 2 ? ap.dashA : ap.dashB;
    if (p.ice) return (i + j) % 2 ? ap.ice : ap.iceB;
    if (p.k === 'ramp') return i % 2 ? ap.rampA : ap.rampB;
    const c = p.c || 'a';
    if (c === 'b') return (i + j) % 2 ? ap.platA : ap.platB;
    if (c === 'c') return (i + j) % 2 ? ap.bridgeA : ap.bridgeB;
    return (i + j) % 2 ? ap.floorA : ap.floorB;
  };
  const lift = (p) => (p.dash || p.ice ? 0.03 : 0);
  for (const p of P) {
    const dy = lift(p);
    const Y = (x, z) => (arenaPieceH(p, x, z) ?? p.y) + dy;
    // 上の面
    if (p.k === 'sec') {
      const nA = Math.max(3, Math.ceil((p.a1 - p.a0) * p.r1 / 3)), nR = Math.max(1, Math.ceil((p.r1 - p.r0) / 4));
      for (let i = 0; i < nA; i++) for (let j = 0; j < nR; j++) {
        const a0 = p.a0 + (p.a1 - p.a0) * i / nA, a1 = p.a0 + (p.a1 - p.a0) * (i + 1) / nA;
        const r0 = p.r0 + (p.r1 - p.r0) * j / nR, r1 = p.r0 + (p.r1 - p.r0) * (j + 1) / nR;
        const V = (r, a) => [p.x + Math.cos(a) * r, p.y + dy, p.z + Math.sin(a) * r];
        quad(g, V(r0, a0), V(r1, a0), V(r1, a1), V(r0, a1), colOf(p, i, j), UP);
      }
    } else {
      const ramp = p.k === 'ramp';
      const along = ramp && p.ax === 'x';
      const nI = Math.max(1, Math.ceil(p.hw * 2 / (ramp ? (along ? 1.5 : p.hw * 2) : 4)));
      const nJ = Math.max(1, Math.ceil(p.hd * 2 / (ramp ? (!along ? 1.5 : p.hd * 2) : 4)));
      for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++) {
        // ローカルの座標で 区切り、ワールドへ回す
        const x0 = -p.hw + p.hw * 2 * i / nI, x1 = -p.hw + p.hw * 2 * (i + 1) / nI;
        const z0 = -p.hd + p.hd * 2 * j / nJ, z1 = -p.hd + p.hd * 2 * (j + 1) / nJ;
        const e = 1e-3;
        const V = (lx, lz) => {
          const wx = p.x + lx * p.rc - lz * p.rs, wz = p.z + lx * p.rs + lz * p.rc;
          const cx = clamp(lx, -p.hw + e, p.hw - e), cz = clamp(lz, -p.hd + e, p.hd - e);
          return [wx, Y(p.x + cx * p.rc - cz * p.rs, p.z + cx * p.rs + cz * p.rc), wz];
        };
        quad(g, V(x0, z0), V(x1, z0), V(x1, z1), V(x0, z1), colOf(p, along ? i : j, along ? 0 : i), UP);
      }
    }
    // 横の壁（上のふちから p.b まで）と、ふちの白い線、下に何もない所は 岩のすそ
    const bot = p.b ?? Math.min(base, p.k === 'ramp' ? Math.min(p.y0, p.y1) : p.y) - 1.4;
    let prev = null;
    arenaPerim(p, 2.2, (x, z, nx, nz, k) => {
      const cur = [x, z, nx, nz];
      if (k > 0 && prev) {
        const [px, pz] = prev;
        const ya = Y(px - nx * 0.01, pz - nz * 0.01), yb = Y(x - nx * 0.01, z - nz * 0.01);
        const out = [nx, 0, nz];
        quadC(g, [px, ya, pz], [x, yb, z], [x, bot, z], [px, bot, pz], ap.side, ap.side, ap.sideDk, ap.sideDk, out);
        // 外が 雲海か 低い所なら、ふちに白い線
        const mx = (px + x) / 2 + nx * 1.2, mz = (pz + z) / 2 + nz * 1.2;
        const below = arenaHeightIn(P, mx, mz);
        if ((below === null || below < (ya + yb) / 2 - 0.5) && !p.dash && !p.ice) {
          const w = 0.45;
          quad(g, [px - nx * w, ya + 0.02, pz - nz * w], [x - nx * w, yb + 0.02, z - nz * w], [x, yb + 0.02, z], [px, ya + 0.02, pz], ap.rim, UP);
        }
        // 下が 雲海：岩のすそ（内がわへ すぼまる）
        const bx = (px + x) / 2 - nx * 1.5, bz = (pz + z) / 2 - nz * 1.5;
        if (p.skirt !== false && arenaHeightIn(P, bx + nx * 2.4, bz + nz * 2.4) === null) {
          const lay = [[0, 0, ap.rock], [3.5, 1.2, mixc(ap.rock, ap.rockDk, 0.5)], [9, 4, ap.rockDk], [15, 8, shade(ap.rockDk, 0.7)]];
          for (let s = 0; s < lay.length - 1; s++) {
            const [d0, i0, c0] = lay[s], [d1, i1, c1] = lay[s + 1];
            quadC(g, [px - nx * i0, bot - d0, pz - nz * i0], [x - nx * i0, bot - d0, z - nz * i0], [x - nx * i1, bot - d1, z - nz * i1], [px - nx * i1, bot - d1, pz - nz * i1], c0, c0, c1, c1, [nx, -0.3, nz]);
          }
        }
      }
      prev = cur;
    });
  }
  // さく：くい と 2本の横木
  for (const f of Arena.fences) {
    f.pts.forEach(([x, z], k) => {
      const y = f.ys[k];
      if (k % 2 === 0) g.cyl(T(x, y - 0.2, z, 0.16, 1.55, 0.16), ap.fenceDk, 6);
      if (k > 0) {
        const [x0, z0] = f.pts[k - 1], y0 = f.ys[k - 1];
        for (const h of [0.6, 1.15]) {
          const dx = x - x0, dz = z - z0, l = Math.hypot(dx, dz);
          g.box(T((x + x0) / 2, (y + y0) / 2 + h, (z + z0) / 2, 0.12, 0.14, l + 0.05, Math.atan2(dx, dz)), (k + (h > 1 ? 1 : 0)) % 2 ? ap.fence : ap.fenceDk);
        }
      }
    });
  }
  // くじ箱の台（小さな まる台）
  for (const b of Track.boxes) g.cyl(T(b.x, b.y - 1.1, b.z, 1.1, 0.06, 1.1), ap.rim, 14);
  // おうえん席：ふわふわの雲（まんなかに 板）
  {
    const s = Arena.stand;
    for (let k = 0; k < 8; k++) {
      const [x, y, z] = Arena.standPos(k);
      g.cyl(T(x, y - 0.35, z, 1.6, 0.35, 1.6), ap.stand, 12);
      for (let q = 0; q < 3; q++) g.sphere(T(x + Math.cos(q * 2.1 + k) * 1.1, y - 0.7, z + Math.sin(q * 2.1 + k) * 1.1, 1.3, 0.8, 1.3), ap.stand, 8, 5, { flat: true });
    }
    const [x0, y0, z0] = Arena.standPos(-0.6), [x1, , z1] = Arena.standPos(7.6);
    const dx = x1 - x0, dz = z1 - z0;
    g.box(T((x0 + x1) / 2, y0 - 0.5, (z0 + z1) / 2, 2.6, 0.25, Math.hypot(dx, dz), Math.atan2(dx, dz)), ap.bridgeB);
    void s;
  }
  return g;
}

// 飾りの小道具（アリーナの定義の decor から使う）
const ArenaKit = {
  // 雲海に うかぶ 小さな島（木と岩）
  isle(g, rng, x, y, z, r, opt = {}) {
    const top = opt.top || hex(0x86cf62), side = opt.side || hex(0xb08a66), dk = opt.dk || hex(0x7d6150);
    g.cyl(T(x, y - 0.6, z, r, 0.6, r), (p, n) => (n[1] > 0.5 ? top : side), 14);
    g.cyl(T(x, y - 0.6 - r * 1.2, z, r, r * 1.2, r), (p) => mixc(dk, side, clamp(p[1], 0, 1)), 12, { top: 1, bottom: 0.25 });
    if (opt.tree !== false) this.tree(g, x + (rng() - 0.5) * r * 0.6, y, z + (rng() - 0.5) * r * 0.6, 0.7 + rng() * 0.5, opt.leaf, opt.leafDk);
  },
  tree(g, x, y, z, s, leaf = COL.leaf, leafDk = COL.leafDk) {
    g.cyl(T(x, y - 0.2, z, 0.35 * s, 2.2 * s, 0.35 * s), COL.trunk, 7);
    const lc = (p) => mixc(leafDk, leaf, clamp(p[1] * 0.6 + 0.5, 0, 1));
    g.sphere(T(x, y + 2.6 * s, z, 1.6 * s, 1.4 * s, 1.6 * s), lc, 10, 7, { flat: true });
    g.sphere(T(x + 0.7 * s, y + 3.4 * s, z + 0.2 * s, 1.0 * s, 0.9 * s, 1.0 * s), lc, 8, 6, { flat: true });
  },
  // 旗の柱（てっぺんに 三角の旗）
  flag(g, x, y, z, col, h = 5) {
    g.cyl(T(x, y, z, 0.12, h, 0.12), hex(0xfff4e0), 6);
    g.box(T(x + 0.7, y + h - 0.6, z, 1.4, 0.8, 0.05), col);
    g.sphere(T(x, y + h + 0.1, z, 0.2, 0.2, 0.2), hex(0xffd166), 6, 4);
  },
};
