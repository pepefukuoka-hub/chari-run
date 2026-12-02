// コースの見た目：Track（40_track.js）の中心線から、道路・縁石・壁・島の地面・がけ・雲海のメッシュを作って描く
// コースごとの飾りは、定義の decor(g) が足す（45_course*.js）
// 色は定義の pal で変えられる（書かない色は COURSE_PAL のまま＝そよかぜサーキットの色）
// 光る物（夜のコースの道のふち・星など）は decorGlow(g) と pal.glowEdge で足す（emit で描く＝影も光の向きも関係なし）
const COURSE_PAL = {
  roadA: 0x8d90a6, roadB: 0x979ab0, line: 0xf4f1ea, kerbA: 0xe8534a, kerbB: 0xf6f2ea, cline: 0xffe08a,
  bridgeSide: 0xc9b08a, bridgeUnder: 0x9c7a5a, pillarLo: 0x8c7a68, pillarHi: 0xc9b08a,
  wallA: 0xf6f2ea, wallB: 0x4fa8e6, wallTop: 0xffe08a,
  rampA: 0xffd166, rampB: 0xff8a5a, rampSide: 0xd8604a, dashA: 0xff9a3a, dashB: 0xffd166,
  grass: 0x86cf62, grassDk: 0x6cb854, grassLt: 0x9edc72, sand: 0xead9a6, ice: 0xcfeeff, iceRoad: 0xbfe2f4,
  rock: 0xb08a66, rockDk: 0x7d6150, cloudLo: 0xdde8f5, cloudTop: 0xffffff, cloudFar: 0xe8f0fa,
};
const Course = {
  id: -1, def: null,
  road: null, ter: null, decor: null, clouds: null, glow: null,
  dyn: [],              // 動く飾り（風車の羽根・歯車・時計の針など）
  pal: null,
  tris: 0,              // 動かない物の三角形の数（道・地面・飾り・光る物・雲）
  build(id) {
    const def = COURSES[id];
    this.id = id; this.def = def;
    this.dyn = [];
    const pal = this.pal = {};
    for (const k in COURSE_PAL) pal[k] = hex((def.pal && def.pal[k] !== undefined) ? def.pal[k] : COURSE_PAL[k]);
    Track.build(def);
    applyEnv(def.env || {});
    if (!R.ok) return;
    const geos = [];
    const road = this.buildRoad(); geos.push(road);
    this.road = road.chunkMesh(40);
    const tg = this.buildTerrainMesh(); geos.push(tg);
    this.ter = tg.chunkMesh(40);
    const g = new Geo(0.05);
    if (def.decor) def.decor(g, Track);
    this.decor = g.chunkMesh(48); geos.push(g);
    this.glow = null;
    if (def.decorGlow || def.pal && def.pal.glowEdge !== undefined) {
      const gg = new Geo();
      if (def.pal && def.pal.glowEdge !== undefined) this.buildGlowEdge(gg, hex(def.pal.glowEdge));
      if (def.decorGlow) def.decorGlow(gg, Track);
      this.glow = gg.chunkMesh(48); geos.push(gg);
    }
    const cg = this.buildClouds();
    this.clouds = cg.chunkMesh(80); geos.push(cg);
    this.tris = geos.reduce((a, q) => a + q.pos.length / 9, 0);
  },
  // 光る道のふち（縁石の外がわに細い帯）
  buildGlowEdge(g, col) {
    const N = Track.N, UP = [0, 1, 0];
    for (let i = 0; i < N; i += 2) {
      const j = Track.wrap(i + 2);
      for (const sd of [-1, 1]) {
        const a0 = sd * (Track.w[i] + KERB_W + 0.05), a1 = sd * (Track.w[j] + KERB_W + 0.05);
        const b0 = sd * (Track.w[i] + KERB_W + 0.45), b1 = sd * (Track.w[j] + KERB_W + 0.45);
        const P = (k, d) => { const p = Track.pointAt(k, d); p[1] += 0.1; return p; };
        quad(g, P(i, a0), P(j, a1), P(j, b1), P(i, b0), col, UP);
      }
    }
  },

  // ---- 道路 ----
  buildRoad() {
    const g = new Geo();
    const N = Track.N, P = (i, d, dy = 0) => { const p = Track.pointAt(i, d); p[1] += dy; return p; };
    const pal = this.pal;
    const roadA = pal.roadA, roadB = pal.roadB, line = pal.line, kR = pal.kerbA, kW = pal.kerbB, cline = pal.cline;
    const UP = [0, 1, 0];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, w0 = Track.w[i], w1 = Track.w[j];
      // 路面：はばを 6 本の帯に分けて、少し色をゆらす
      const strips = [-1, -0.94, -0.88, -0.45, 0, 0.45, 0.88, 0.94, 1];
      for (let k = 0; k < strips.length - 1; k++) {
        const a = strips[k], b = strips[k + 1];
        const isLine = (a === -0.94 || a === 0.88);
        let c = (Math.floor(i / 3) + k) % 2 ? roadA : roadB;
        if (Track.ice[i]) c = mixc(c, pal.iceRoad, 0.75);
        if (isLine) c = line;
        quad(g, P(i, a * w0), P(j, a * w1), P(j, b * w1), P(i, b * w0), c, UP);
      }
      // まん中の点線（4 m ごと）
      if (Math.floor(i / 2) % 3 === 0) quad(g, P(i, -0.12, 0.012), P(j, -0.12, 0.012), P(j, 0.12, 0.012), P(i, 0.12, 0.012), cline, UP);
      // 縁石（赤と白、外がわが少し高い）
      const kc = Math.floor(i / 2) % 2 ? kR : kW;
      for (const sd of [-1, 1]) {
        const a0 = sd * w0, a1 = sd * w1, b0 = sd * (w0 + KERB_W), b1 = sd * (w1 + KERB_W);
        quad(g, P(i, a0), P(j, a1), P(j, b1, 0.08), P(i, b0, 0.08), kc, UP);
        // 橋：道の厚みと、裏
        if (Track.mg[i] < 0.5) {
          quad(g, P(i, b0, 0.08), P(j, b1, 0.08), P(j, b1, -1.0), P(i, b0, -1.0), pal.bridgeSide, [-Track.tz[i] * sd, 0, Track.tx[i] * sd]);
        }
      }
      if (Track.mg[i] < 0.5) {
        const e0 = w0 + KERB_W, e1 = w1 + KERB_W;
        quad(g, P(i, -e0, -1), P(j, -e1, -1), P(j, e1, -1), P(i, e0, -1), pal.bridgeUnder, [0, -1, 0]);
        // 橋げた（ときどき下へのびる柱）
        if (i % 24 === 0 && !this.def.noPillars) {
          for (const sd of [-0.7, 0.7]) { const p = P(i, sd * w0, -1); g.cyl(T(p[0], p[1] - 14, p[2], 0.6, 14, 0.6), (pp) => mixc(pal.pillarLo, pal.pillarHi, clamp(pp[1], 0, 1)), 8); }
        }
      }
      // 壁（低いさく。白と青の しま）
      for (const sd of [-1, 1]) {
        const wd0 = sd < 0 ? Track.wl[i] : Track.wr[i], wd1 = sd < 0 ? Track.wl[j] : Track.wr[j];
        if (wd0 < 0.3 || wd1 < 0.3) continue;
        const d0 = sd * (w0 + wd0), d1 = sd * (w1 + wd1);
        const col = Math.floor(i / 3) % 2 ? pal.wallA : pal.wallB;
        const hi = 1.1;
        const inN = [Track.tz[i] * sd, 0, -Track.tx[i] * sd];
        quad(g, P(i, d0, -0.3), P(j, d1, -0.3), P(j, d1, hi), P(i, d0, hi), col, inN);
        const o0 = d0 + sd * 0.35, o1 = d1 + sd * 0.35;
        quad(g, P(i, o0, -0.3), P(j, o1, -0.3), P(j, o1, hi), P(i, o0, hi), shade(col, 0.85), [-inN[0], 0, -inN[2]]);
        quad(g, P(i, d0, hi), P(j, d1, hi), P(j, o1, hi), P(i, o0, hi), pal.wallTop, UP);
      }
    }
    // ジャンプ台（黄色と赤の しまの坂）
    for (const r of Track.ramps) {
      for (let k = 0; k < r.len; k++) {
        const i = Track.wrap(r.i + k), j = Track.wrap(i + 1);
        const h0 = r.h * k / r.len, h1 = r.h * (k + 1) / r.len;
        const w = Math.min(Track.w[i] + 0.5, r.d1) , w0 = Math.max(-Track.w[i] - 0.5, r.d0);
        const c = k % 2 ? pal.rampA : pal.rampB;
        quad(g, P(i, w0, h0 + 0.03), P(j, w0, h1 + 0.03), P(j, w, h1 + 0.03), P(i, w, h0 + 0.03), c, UP);
        for (const d of [w0, w]) quad(g, P(i, d, 0), P(j, d, 0), P(j, d, h1 + 0.03), P(i, d, h0 + 0.03), pal.rampSide, [-Track.tz[i] * Math.sign(d), 0, Track.tx[i] * Math.sign(d)]);
      }
      const i = Track.wrap(r.i + r.len);
      quad(g, P(i, -Track.w[i] - 0.5, 0), P(i, Track.w[i] + 0.5, 0), P(i, Track.w[i] + 0.5, r.h + 0.03), P(i, -Track.w[i] - 0.5, r.h + 0.03), pal.rampSide, [Track.tx[i], 0, Track.tz[i]]);
    }
    // 加速板（矢印の形）
    for (const r of Track.dashes) {
      for (let k = 0; k < r.len; k++) {
        const i = Track.wrap(r.i + k), j = Track.wrap(i + 1);
        quad(g, P(i, r.d - r.hw, 0.02), P(j, r.d - r.hw, 0.02), P(j, r.d + r.hw, 0.02), P(i, r.d + r.hw, 0.02), k % 2 ? pal.dashA : pal.dashB, UP);
      }
    }
    return g;
  },

  // ---- 島の地面とがけ ----
  buildTerrainMesh() {
    const g = new Geo();
    const T0 = Track.ter, nx = T0.nx, nz = T0.nz, H = T0.h, Ld = T0.land, c = T0.cell;
    const pal = this.pal;
    const grass = pal.grass, grassDk = pal.grassDk, grassLt = pal.grassLt, sand = pal.sand;
    const vcol = (gx, gz) => {
      const k = gz * nx + gx, x = T0.x0 + gx * c, z = T0.z0 + gz * c;
      const n = Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.19 + Math.sin(x * 0.11) * 2);
      let col = n > 0 ? mixc(grass, grassLt, n * 0.8) : mixc(grass, grassDk, -n * 0.9);
      if (T0.sand[k]) col = mixc(col, sand, 0.85);
      if (T0.ice[k]) col = mixc(pal.ice, grassLt, 0.15 + 0.15 * n);
      return col;
    };
    const nrm = (gx, gz) => {
      const k = gz * nx + gx;
      const l = H[gx > 0 ? k - 1 : k], r = H[gx < nx - 1 ? k + 1 : k], d = H[gz > 0 ? k - nx : k], u = H[gz < nz - 1 ? k + nx : k];
      return v3.norm([l - r, 2 * c, d - u]);
    };
    const P = g.pos, Nn = g.nor, C = g.col;
    const vert = (gx, gz) => {
      const k = gz * nx + gx;
      P.push(T0.x0 + gx * c, H[k], T0.z0 + gz * c);
      const n = nrm(gx, gz); Nn.push(n[0], n[1], n[2]);
      const col = vcol(gx, gz); C.push(col[0], col[1], col[2]);
    };
    const cellLand = (gx, gz) => gx >= 0 && gz >= 0 && gx < nx - 1 && gz < nz - 1 && Ld[gz * nx + gx] && Ld[gz * nx + gx + 1] && Ld[(gz + 1) * nx + gx] && Ld[(gz + 1) * nx + gx + 1];
    for (let gz = 0; gz < nz - 1; gz++) {
      for (let gx = 0; gx < nx - 1; gx++) {
        if (!cellLand(gx, gz)) continue;
        // 上から見て反時計回り（+y 向き）。対角線は (gx+1,gz)-(gx,gz+1)
        vert(gx, gz); vert(gx, gz + 1); vert(gx + 1, gz);
        vert(gx + 1, gz + 1); vert(gx + 1, gz); vert(gx, gz + 1);
      }
    }
    // がけ：となりのマスが島でない辺から、下へ
    const rock = pal.rock, rockDk = pal.rockDk;
    const cliff = (ax, az, bx, bz, out) => {
      const ka = az * nx + ax, kb = bz * nx + bx;
      const pa = [T0.x0 + ax * c, H[ka], T0.z0 + az * c], pb = [T0.x0 + bx * c, H[kb], T0.z0 + bz * c];
      const lay = [[0, 0, rock], [3, 0.6, mixc(rock, rockDk, 0.5)], [9, 2.6, rockDk], [16, 6, shade(rockDk, 0.7)]];
      for (let s = 0; s < lay.length - 1; s++) {
        const [d0, in0, c0] = lay[s], [d1, in1, c1] = lay[s + 1];
        const a0 = [pa[0] - out[0] * in0, (s ? -d0 : pa[1]) + (s ? Math.min(pa[1], 0) : 0), pa[2] - out[2] * in0];
        const b0 = [pb[0] - out[0] * in0, (s ? -d0 : pb[1]) + (s ? Math.min(pb[1], 0) : 0), pb[2] - out[2] * in0];
        const a1 = [pa[0] - out[0] * in1, -d1 + Math.min(pa[1], 0), pa[2] - out[2] * in1];
        const b1 = [pb[0] - out[0] * in1, -d1 + Math.min(pb[1], 0), pb[2] - out[2] * in1];
        quadC(g, a0, b0, b1, a1, c0, c0, c1, c1, out);
      }
    };
    for (let gz = 0; gz < nz - 1; gz++) {
      for (let gx = 0; gx < nx - 1; gx++) {
        if (!cellLand(gx, gz)) continue;
        if (!cellLand(gx - 1, gz)) cliff(gx, gz, gx, gz + 1, [-1, 0, 0]);
        if (!cellLand(gx + 1, gz)) cliff(gx + 1, gz, gx + 1, gz + 1, [1, 0, 0]);
        if (!cellLand(gx, gz - 1)) cliff(gx, gz, gx + 1, gz, [0, 0, -1]);
        if (!cellLand(gx, gz + 1)) cliff(gx, gz + 1, gx + 1, gz + 1, [0, 0, 1]);
      }
    }
    return g;
  },

  // ---- 雲海と遠くの雲 ----
  buildClouds() {
    const cg = new Geo(0.04);
    const crng = makeRng(7);
    const T0 = Track.ter;
    const cx = T0.x0 + T0.nx * T0.cell / 2, cz = T0.z0 + T0.nz * T0.cell / 2;
    const lo = this.pal.cloudLo, top = this.pal.cloudTop, far = this.pal.cloudFar;
    for (let i = 0; i < 150; i++) {
      const a = crng() * TAU, r = 20 + Math.sqrt(crng()) * 260;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const y = -26 - crng() * 6;
      const s = 10 + crng() * 14;
      cg.sphere(T(x, y, z, s, s * 0.3, s * 0.8, crng() * 3), (p) => mixc(lo, top, p[1] * 0.5 + 0.5), 10, 6, { flat: true });
    }
    for (let i = 0; i < 22; i++) {
      const a = crng() * TAU, r = 230 + crng() * 60;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = 10 + crng() * 40;
      for (let k = 0; k < 3; k++) {
        const s = 6 + crng() * 7;
        cg.sphere(T(x + (k - 1) * s * 0.9, y + crng() * 2, z, s, s * 0.6, s * 0.7), (p) => mixc(far, top, p[1] * 0.5 + 0.5), 10, 6, { flat: true });
      }
    }
    return cg;
  },

  draw(t) {
    const I = M4.ident();
    drawMesh(this.ter, I);
    drawMesh(this.road, I);
    drawMesh(this.decor, I);
    for (const d of this.dyn) {
      if (d.kind === 'mill') {
        const s = d.s || 1;
        drawMesh(Models.millBlades, Tt(d.x, d.y, d.z, s, s, s, d.yaw, 0, t * (d.s ? 1.4 : 0.8)));
      } else if (d.kind === 'mover') {
        // 当たる歯車：物理と同じ時間で回す
        const m = d.m, a = m.ph + Race.stepN * Race.STEP * m.spd;
        drawMesh(d.mesh, Tt(m.x, m.y, m.z, 1, 1, 1, -a));
      } else if (d.kind === 'spinFloor') {
        const m = d.m, a = Race.stepN * Race.STEP * m.spd;
        drawMesh(d.mesh, Tt(m.x, m.y, m.z, 1, 1, 1, -a));
      } else if (d.kind === 'spin') {
        // 見た目だけ回る物（ax: 'y' | 'z'。yaw で向きを決める）
        const a = t * d.spd + (d.ph || 0);
        drawMesh(d.mesh, d.ax === 'z' ? Tt(d.x, d.y, d.z, 1, 1, 1, d.yaw || 0, 0, a) : Tt(d.x, d.y, d.z, 1, 1, 1, a), WHITE, d.emit || 0);
      } else if (d.kind === 'bob') {
        drawMesh(d.mesh, Tt(d.x, d.y + Math.sin(t * d.spd + d.ph) * d.amp, d.z, 1, 1, 1, t * 0.2 + d.ph), WHITE, d.emit || 0);
      }
    }
    if (this.glow && R.pass !== 'shadow') drawMesh(this.glow, I, WHITE, 0.9);
    if (R.pass !== 'shadow') drawMesh(this.clouds, I);
  },
};

// 4 点の面（向き want に合わせて表を決める）
function quad(g, a, b, c, d, col, want) { quadC(g, a, b, c, d, col, col, col, col, want); }
function quadC(g, a, b, c, d, ca, cb, cc, cd, want) {
  const n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(d, a)));
  let nn = n;
  if (want && v3.dot(n, want) < 0) { [b, d] = [d, b]; [cb, cd] = [cd, cb]; nn = [-n[0], -n[1], -n[2]]; }
  const P = g.pos, N = g.nor, C = g.col;
  for (const [p, k] of [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]]) {
    P.push(p[0], p[1], p[2]); N.push(nn[0], nn[1], nn[2]); C.push(k[0], k[1], k[2]);
  }
}

// 空の色・光（コースごと）。書いていない項目は はじめの値にもどす（コースを変えても前の色が残らない）
let ENV0 = null;
function applyEnv(e) {
  if (!ENV0) ENV0 = { top: R.sky.top, bottom: R.sky.bottom, sun: R.sky.sun, fogCol: R.fogCol, fog: R.fog, light: R.light, lightCol: R.lightCol, ambLo: R.ambLo, ambHi: R.ambHi };
  R.sky.top = e.top || ENV0.top;
  R.sky.bottom = e.bottom || ENV0.bottom;
  R.sky.sun = e.sun || ENV0.sun;
  R.fogCol = e.fogCol || ENV0.fogCol;
  R.fog = e.fog || ENV0.fog;
  R.light = e.light ? v3.norm(e.light) : ENV0.light;
  R.lightCol = e.lightCol || ENV0.lightCol;
  R.ambLo = e.ambLo || ENV0.ambLo;
  R.ambHi = e.ambHi || ENV0.ambHi;
}
