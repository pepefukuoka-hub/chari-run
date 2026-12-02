// カートを描く・見た目の動き（物理には影響しない。Math.random を使ってよいのはここと粒子だけ）
// 見た目だけの値（トリックの回転・ばね・タイヤ跡など）は、カートの物（k）には入れず KV（WeakMap）に置く。
//   → 通信対戦の Race.save/load（80_race.js）のスナップショットに入らず、巻き戻しでも消えたり二重になったりしない
// 演出の「きっかけ」（着地・ミニターボ・トリック・加速板・スピン）は、物理のステップではなく 毎フレームの kartVisual で
// 「前のフレームとくらべて変わったか」で見つける。巻き戻しの計算しなおし中（Race.replaying）には呼ばれない。
// 念のため、同じ種類の演出は少しの間（cool）くり返さない
const SPARK_COL = [[1, 1, 0.92], [0.45, 0.75, 1], [1, 0.62, 0.2]];
const BOOST_COL = { 1: [0.45, 0.75, 1], 2: [1, 0.55, 0.18], dash: [1, 0.82, 0.3], trick: [0.6, 1, 0.75], item: [1, 0.7, 0.3] };
const _vp = [0, 0, 0, 0];
// 描く位置（1 ステップ前と今を Race.alpha で補う）
function kartPos(k, out = _vp) {
  const a = Race.alpha;
  out[0] = lerp(k.ox, k.x, a); out[1] = lerp(k.oy, k.y, a); out[2] = lerp(k.oz, k.z, a);
  out[3] = k.oyaw + angDiff(k.oyaw, k.yaw) * a;
  return out;
}

// カートごとの 見た目だけの状態
const KV = new WeakMap();
function kvis(k) {
  let v = KV.get(k);
  if (!v) {
    v = {
      wasG: true, air: 0,                 // 前のフレームで地面にいたか・空にいる時間
      trickT: -1, trickDir: 1, trickA: 0, // トリック（くるっと回る）
      rollV: 0, pitchV: 0,                // 傾きの ばね（ゆれ）
      boost0: 0, lv0: 0, burstT: 0, boostCol: BOOST_COL.item, // 加速の始まり
      cool: {},                           // 演出ごとの くり返し止め
      skidD: 0, sx: 0, sz: 0,             // タイヤ跡の間かく
      spin0: false,
    };
    KV.set(k, v);
  }
  return v;
}
function vcool(v, name, t) {
  const c = v.cool[name] || 0;
  if (Game.time < c) return false;
  v.cool[name] = Game.time + t;
  return true;
}

// ---------- タイヤ跡（地面に うすく残る。古いものから上書きする輪のバッファ）----------
const Skids = {
  max: 640, n: 0, head: 0, now: 0,
  x: new Float32Array(640), y: new Float32Array(640), z: new Float32Array(640), t: new Float32Array(640), a: new Float32Array(640),
  life: 2.6,
  add(x, y, z, a) {
    const cap = Math.max(120, Math.round(this.max * Perf.q.fx));
    const i = this.head;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.t[i] = this.now; this.a[i] = a;
    this.head = (i + 1) % cap;
    this.n = Math.min(this.n + 1, cap);
  },
  update(dt) { this.now += dt; },
  clear() { this.n = 0; this.head = 0; },
  draw() {
    if (R.pass === 'shadow') return;
    for (let i = 0; i < this.n; i++) {
      const age = this.now - this.t[i];
      if (age > this.life || age < 0) continue;
      const f = 1 - age / this.life;
      Sprites.add(this.x[i], this.y[i] + 0.03, this.z[i], 0.24, 3, 0.16, 0.15, 0.2, this.a[i] * f * f);
    }
  },
};

// フレームごと：傾き・車輪・粒子・演出のきっかけ
function kartVisual(k, dt) {
  if (dt <= 0) return;
  const v = kvis(k);
  const G = k.gnd;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  let wantP = 0, wantR = 0;
  if (k.grounded) {
    wantP = Math.atan2(G.nx * fx + G.nz * fz, G.ny);
    wantR = Math.atan2(G.nx * -fz + G.nz * fx, G.ny);
  } else wantP = clamp(-k.vy * 0.02, -0.25, 0.3);
  // ドリフト中は外がわへ傾く（しっかり）。ふつうはハンドルの向きの外へ少し
  if (k.drift) wantR += -k.drift * (0.12 + 0.04 * k.driftLv);
  else wantR += -k.st * clamp(Math.abs(k.spd) / 20, 0, 1) * 0.06;
  // ばね：少し行きすぎてから もどる（カートの ゆれ）
  const ddt = Math.min(dt, 1 / 30);
  v.rollV += ((wantR - k.roll3) * 160 - v.rollV * 15) * ddt;
  k.roll3 += v.rollV * ddt;
  v.pitchV += ((wantP - k.pitch) * 120 - v.pitchV * 16) * ddt;
  k.pitch += v.pitchV * ddt;
  const wantVis = k.drift ? -k.drift * (0.42 + 0.06 * k.driftLv) : 0;
  k.visYaw += (wantVis - k.visYaw) * Math.min(1, dt * 8);
  k.wheelA += k.spd * dt / 0.38;
  if (k.rescue) { v.wasG = true; v.air = 0; v.trickT = -1; v.trickA = 0; v.boost0 = 0; return; }
  const fxK = Perf.q.fx;
  const rx = -fz, rz = fx;

  // ---- 着地：土ぼこり（高い所からなら 輪も）。ゆれも少し ----
  if (!k.grounded) v.air += dt;
  if (k.grounded && !v.wasG) {
    if (v.air > 0.3 && vcool(v, 'land', 0.25)) {
      const n = Math.round(clamp(v.air * 7, 3, 9));
      for (const sd of [-1, 1]) Fx.dust(k.x - fx * 0.8 + rx * sd * 0.8, k.y, k.z - fz * 0.8 + rz * sd * 0.8, n);
      if (v.air > 0.65) Fx.ring(k.x, k.y, k.z);
      v.pitchV -= clamp(v.air, 0, 1.2) * 2.5;
    }
    v.air = 0;
  }
  v.wasG = k.grounded;

  // ---- トリック：ジャンプ台の空中でボタン → くるっと 1 回転（横まわり）----
  if (k.trick && !k.grounded && v.trickT < 0 && vcool(v, 'trick', 0.6)) {
    v.trickT = 0;
    v.trickDir = k.st > 0.2 ? -1 : k.st < -0.2 ? 1 : (k.id % 2 ? 1 : -1);
    Fx.burst(k.x, k.y + 1.0, k.z, [0.7, 1, 0.8], 8, 4);
  }
  if (v.trickT >= 0) {
    v.trickT += dt * (k.grounded ? 2.5 : 1);
    const u = clamp(v.trickT / 0.5, 0, 1);
    v.trickA = v.trickDir * TAU * (1 - Math.pow(1 - u, 3));
    if (u >= 1) { v.trickT = -1; v.trickA = 0; }
  }

  // ---- 加速の始まり（ミニターボ・加速板・トリック・どんぐり）：色をきめて、ぱっと光る ----
  if (k.boostT > v.boost0 + 0.05 && vcool(v, 'boost', 0.15)) {
    const src = v.lv0 > 0 && !k.drift ? v.lv0 : k.surf === SURF.DASH ? 'dash' : (k.boostK === 0.9 ? 'trick' : 'item');
    v.boostCol = BOOST_COL[src];
    v.burstT = 0.35;
    const bx = k.x - fx * 1.4, bz = k.z - fz * 1.4;
    Fx.add({ flash: true, x: bx, y: k.y + 0.5, z: bz, life: 0.2, max: 0.2, size: src === 2 ? 1.4 : 1.0, col: v.boostCol });
    Fx.add({ ring: true, air: true, x: bx, y: k.y + 0.5, z: bz, life: 0.3, max: 0.3, size: 0.3, col: v.boostCol });
    if (src === 'dash') {
      // 加速板：地面に光の輪と、横へ流れる光のすじ
      Fx.add({ ring: true, x: k.x, y: k.y, z: k.z, life: 0.4, max: 0.4, size: 0.8, col: [1, 0.85, 0.4] });
      for (let i = 0; i < Fx.scaleN(8); i++) {
        const sd = i % 2 ? 1 : -1, s = 6 + Math.random() * 5;
        Fx.add({ x: k.x + rx * sd * (0.9 + Math.random() * 0.4), y: k.y + 0.2 + Math.random() * 0.6, z: k.z + rz * sd * (0.9 + Math.random() * 0.4), vx: -fx * s, vy: 0, vz: -fz * s, life: 0.3, max: 0.3, size: 0.1, col: [1, 0.9, 0.5], grav: 0, alpha: 1, emit: 1, drag: 0 });
      }
    }
  }
  v.boost0 = Math.max(0, k.boostT);
  v.lv0 = k.drift ? k.driftLv : 0;
  if (v.burstT > 0) v.burstT -= dt;

  // ---- スピン：けむり ----
  if (k.spinT > 0 && Math.random() < dt * 14 * fxK) Fx.dust(k.x, k.y + 0.3, k.z, 1);

  // ---- ドリフト：火花・タイヤ跡 ----
  if (k.drift && k.grounded) {
    k.sparkT += dt * 40 * fxK;
    const c = SPARK_COL[k.driftLv];
    while (k.sparkT > 1) {
      k.sparkT -= 1;
      for (const sd of [-1, 1]) {
        const px = k.x - fx * 0.9 + rx * sd * 0.8, pz = k.z - fz * 0.9 + rz * sd * 0.8;
        if (k.driftLv > 0) Fx.spark(px, k.y + 0.15, pz, c, -fx * 3 + rx * k.drift * 2, -fz * 3 + rz * k.drift * 2);
        else if (Math.random() < 0.3) Fx.dust(px, k.y, pz, 1);
      }
    }
  }
  // タイヤ跡：ドリフト中と、速いときの急ブレーキで、うしろの車輪の下に点を置いていく（0.3 m ごと）
  const skid = k.grounded && k.surf !== SURF.GRASS && k.surf !== SURF.SAND && (k.drift || (k.inp.brake && k.spd > 8) || Math.abs(k.ix) + Math.abs(k.iz) > 4);
  if (skid) {
    v.skidD += Math.hypot(k.x - v.sx, k.z - v.sz);
    if (v.skidD > 0.3) {
      v.skidD = 0;
      const yaw = k.yaw + k.visYaw, wx = Math.sin(yaw), wz = Math.cos(yaw);
      for (const sd of [-1, 1]) Skids.add(k.x - wx * 0.82 - wz * sd * 0.8, k.y, k.z - wz * 0.82 + wx * sd * 0.8, k.drift ? 0.42 : 0.3);
    }
  } else v.skidD = 0.3;
  v.sx = k.x; v.sz = k.z;

  // ---- 加速のほのお（色は 加速の始まりで決めた色）----
  if (k.boostT > 0 && Math.random() < (0.9 + (v.burstT > 0 ? 1 : 0)) * fxK) {
    for (const sd of [-1, 1]) Fx.flame(k.x - fx * 1.4 + rx * sd * 0.3, k.y + 0.45, k.z - fz * 1.4 + rz * sd * 0.3, -fx * 5, -fz * 5, v.boostCol);
  }
  if (k.grounded && (k.surf === SURF.GRASS || k.surf === SURF.SAND) && Math.abs(k.spd) > 5 && Math.random() < dt * 20 * fxK) {
    Fx.dust(k.x - fx * 1.0 + rx * (Math.random() - 0.5) * 1.6, k.y, k.z - fz * 1.0 + rz * (Math.random() - 0.5) * 1.6, 1);
  }
}

// カートの体を描く（ゴースト・表彰台からも使う）
// m: 置く行列。opt: tint（色）/ alpha（半透明）/ steer（前輪の向き）/ wheelA（車輪の回転）/ lean（運転する人の傾き）
function drawKartModel(ch, m, tint = WHITE, alpha = 1, steer = 0, wheelA = 0, lean = 0, body = null) {
  const em = alpha < 1 ? 0.35 : 0;
  drawMesh(ch.kart, body || m, tint, em, alpha);
  const d = Mt(body || m);
  if (lean) { M4.translate(d, 0, 0.6, -0.2); M4.rotZ(d, lean); M4.translate(d, 0, -0.6, 0.2); }
  drawMesh(ch.driver, d, tint, em, alpha);
  for (const [x, r, z, front] of KART_WHEELS) {
    const w = Mt(m);
    M4.translate(w, x, r, z);
    if (front && steer) M4.rotY(w, -steer * 0.45);
    if (wheelA) M4.rotX(w, wheelA);
    M4.scale(w, r, r, r);
    drawMesh(Models.wheel, w, tint, em, alpha);
  }
}

const KART_TINT_SPIN = [1, 0.85, 0.85];
function drawKart(k, t) {
  const p = kartPos(k);
  const ch = k.ch;
  const shadowPass = R.pass === 'shadow';
  // バリアで光る・当たった直後は点める
  if (k.hitCool > 0 && k.spinT <= 0 && Math.floor(t * 16) % 2 === 0 && !shadowPass) return;
  const v = kvis(k);
  const yaw = p[3] + k.visYaw + (k.spinT > 0 ? k.spinA : 0);
  const sq = k.squash;
  const m = Tt(p[0], p[1], p[2]);
  M4.rotY(m, yaw);
  if (k.pitch) M4.rotX(m, k.pitch);
  if (k.roll3) M4.rotZ(m, k.roll3);
  // トリック：体のまん中（高さ 0.55）を軸に、横へ くるっと
  if (v.trickA) { M4.translate(m, 0, 0.55, 0); M4.rotZ(m, v.trickA); M4.translate(m, 0, -0.55, 0); }
  // 走っているときの細かいゆれ（速いほど）と、止まってアクセルのときのエンジンのふるえ
  const sp = Math.abs(k.spd);
  let bob = 0;
  if (k.grounded) {
    bob = Math.sin(t * 30 + k.id) * 0.014 * clamp(sp / 10, 0, 1) + Math.sin(t * 13.7 + k.id * 2) * 0.008 * clamp(sp / 20, 0, 1);
    if (sp < 1.5 && k.inp.accel > 0) bob += Math.sin(t * 70 + k.id) * 0.01;
  }
  const body = Mt(m);
  M4.translate(body, 0, bob, 0);
  M4.scale(body, 1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  drawKartModel(ch, m, k.spinT > 0 ? KART_TINT_SPIN : WHITE, 1, k.st, k.wheelA, k.st * 0.12 + (k.drift ? k.drift * 0.1 : 0), body);
}

// 運び役（ふうせんどり）
function drawRescue(k, t) {
  const r = k.rescue;
  if (!r || r.t < 0.9) return;
  const p = kartPos(k);
  const sw = Math.sin(t * 3) * 0.08;
  drawMesh(Models.bird, Tt(p[0], p[1] + 1.4, p[2], 1, 1, 1, p[3], 0, sw));
}

// 半透明の物（バリアの泡・光など）
function drawKartFx(k, t) {
  const p = kartPos(k);
  const v = kvis(k);
  if (!k.rescue || k.rescue.t > 0.9) drawShadow(p[0], p[1], p[2], 1.3, 0.35);
  if (k.starT > 0) {
    const blink = k.starT < 1.2 && Math.floor(t * 10) % 2 === 0;
    if (!blink) {
      const h = (t * 0.6) % 1;
      const c = [0.6 + 0.4 * Math.sin(h * TAU), 0.75 + 0.25 * Math.sin(h * TAU + 2), 0.8 + 0.2 * Math.sin(h * TAU + 4)];
      drawMesh(Models.bubble, Tt(p[0], p[1] + 0.85, p[2], 1.7, 1.35, 1.9), c, 0.6, 0.28);
      Sprites.add(p[0], p[1] + 0.9, p[2], 2.6, 1, c[0], c[1], c[2], 0.25);
    }
  }
  const fx = Math.sin(p[3]), fz = Math.cos(p[3]);
  // ドリフトの火花の光（段階が上がるほど大きく）
  if (k.drift && k.driftLv > 0 && k.grounded) {
    const c = SPARK_COL[k.driftLv];
    const s0 = k.driftLv === 2 ? 1.15 : 0.9;
    for (const sd of [-1, 1]) Sprites.add(p[0] - fx * 0.9 - fz * sd * 0.8, p[1] + 0.25, p[2] - fz * 0.9 + fx * sd * 0.8, s0 + Math.random() * 0.3, 1, c[0], c[1], c[2], 0.7);
  }
  // 加速のほのお：2本のマフラーから、うしろへ のびる光（始まりは大きく）
  if (k.boostT > 0) {
    const c = v.boostCol, burst = v.burstT > 0 ? v.burstT / 0.35 : 0;
    const len = 0.7 + Math.min(1, k.boostT) * 0.5 + burst * 0.8;
    for (const sd of [-1, 1]) {
      const bx = p[0] - fx * 1.3 + fz * sd * 0.3, bz = p[2] - fz * 1.3 - fx * sd * 0.3;
      for (let j = 0; j < 3; j++) {
        const d = j * 0.35 * len, s = (0.42 - j * 0.1) * (1 + burst * 0.4) * (0.85 + Math.random() * 0.3);
        Sprites.add(bx - fx * d, p[1] + 0.45, bz - fz * d, s, 1, c[0], c[1], c[2], 0.55 - j * 0.14);
      }
      Sprites.add(bx, p[1] + 0.45, bz, 0.18, 1, 1, 1, 1, 0.6); // まん中の白い芯
    }
  }
  // スピン：頭の上を まわる星
  if (k.spinT > 0) {
    for (let j = 0; j < 3; j++) {
      const a = t * 7 + j * TAU / 3;
      Sprites.add(p[0] + Math.cos(a) * 0.6, p[1] + 1.75 + Math.sin(a * 2) * 0.08, p[2] + Math.sin(a) * 0.6, 0.35, 2, 1, 0.92, 0.45, 0.95, a);
    }
  }
  // トリック中：きらきらの尾
  if (v.trickT >= 0) Sprites.add(p[0], p[1] + 0.6, p[2], 1.4, 1, 0.7, 1, 0.8, 0.35);
}

// ---------- 加速板の光：板の上を 光が前へ流れる ----------
function drawDashGlow(t) {
  if (!Track.dashes.length) return;
  const e = R.cam;
  for (const d of Track.dashes) {
    const c = Track.pointAt(d.i, d.d);
    const dx = c[0] - e[0], dz = c[2] - e[2];
    if (dx * dx + dz * dz > 110 * 110) continue;
    const n = Math.max(2, Math.round(d.len / 2));
    for (let j = 0; j < n; j++) {
      const u = (t * 1.4 + j / n) % 1;
      const p = Track.pointAt(Track.wrap(d.i + Math.round((u * d.len) / Track.step)), d.d);
      Sprites.add(p[0], p[1] + 0.07, p[2], d.hw * 0.95, 5, 1, 0.68, 0.22, 0.6 * Math.sin(u * Math.PI));
    }
  }
}

// ---------- 紙ふぶき（ゴール・表彰台）。小さな板を ひらひら落とす（色ごとに まとめ描き）----------
const CONFETTI_COL = [hex(0xff7593), hex(0xffd166), hex(0x8fd3ff), hex(0x9ee07a), hex(0xd4a6ff)];
const Confetti = {
  list: [], max: 260,
  // (x, y, z) のまわりから n 枚。上へ はじけてから落ちる
  burst(x, y, z, n, spread = 3) {
    const cap = Math.round(this.max * Math.max(0.4, Perf.q.fx));
    n = Math.max(12, Math.round(n * Math.max(0.4, Perf.q.fx)));
    for (let i = 0; i < n && this.list.length < cap; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * spread;
      this.list.push({
        x: x + Math.cos(a) * 0.5, y, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * s, vy: 4 + Math.random() * 5, vz: Math.sin(a) * s,
        rx: Math.random() * TAU, ry: Math.random() * TAU, wr: 4 + Math.random() * 8, ph: Math.random() * TAU, c: i % CONFETTI_COL.length, life: 3.5 + Math.random() * 1.5,
      });
    }
  },
  update(dt) {
    const L = this.list;
    let j = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      L[j++] = p;
      // 落ちる速さは ゆっくり（空気でふわふわ）、横に ゆらゆら
      p.vy = Math.max(p.vy - 9 * dt, -2.2);
      const k = Math.exp(-1.6 * dt); p.vx *= k; p.vz *= k;
      p.ph += dt * 3;
      p.x += (p.vx + Math.sin(p.ph) * 0.8) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(p.ph * 0.8) * 0.8) * dt;
      p.rx += p.wr * dt; p.ry += p.wr * 0.7 * dt;
    }
    L.length = j;
  },
  clear() { this.list.length = 0; },
  draw() {
    if (!this.list.length || R.pass === 'shadow' || !Models.confetti) return;
    for (let c = 0; c < CONFETTI_COL.length; c++) {
      for (const p of this.list) {
        if (p.c !== c) continue;
        drawMesh(Models.confetti, Tt(p.x, p.y, p.z, 1, 1, 1, p.ry, p.rx, 0), CONFETTI_COL[c], 0.45);
      }
    }
  },
};

// ---------- 表彰台（結果画面）：雲の上の台に、上位 3 人のカートが並ぶ ----------
// 置き場所：スタートの少しうしろの、高い空（まわりに何もない）
function podiumPos() {
  const i = Track.wrap(Math.round(-40 / Track.step));
  const p = Track.pointAt(i, 0);
  return [p[0], p[1] + 34, p[2], Track.yaw[i]];
}
// 台の上の 3 人の位置（前から見て 左から 2い・1い・3い）
const PODIUM_SLOT = [[0, 0, 1.55], [-3.1, 1, 1.05], [3.1, 2, 0.7]]; // [x, 順位-1, 台の高さ]（前から見ると -x が左）
function podiumSpot(rankIdx) {
  const P = podiumPos(), s = PODIUM_SLOT.find((q) => q[1] === rankIdx);
  const yaw = P[3] + Math.PI; // 台の前（カメラがわ）を向く
  const rxv = Math.cos(yaw), rzv = -Math.sin(yaw);
  return [P[0] + rxv * s[0], P[1] + s[2], P[2] + rzv * s[0], yaw];
}
// chars: 上位 3 人のキャラの番号（1い, 2い, 3い）
function drawPodium(chars, t, since) {
  const P = podiumPos();
  drawMesh(Models.podium, Tt(P[0], P[1], P[2], 1, 1, 1, P[3] + Math.PI));
  chars.forEach((cid, r) => {
    if (cid === undefined || cid < 0) return;
    const s = podiumSpot(r);
    // 3い → 2い → 1い の順に 上から落ちてきて のる
    const t0 = 0.3 + (2 - r) * 0.35, u = clamp((since - t0) / 0.45, 0, 1);
    if (u <= 0) return;
    const drop = (1 - u) * (1 - u) * 6;
    const hop = r === 0 && u >= 1 ? Math.abs(Math.sin((since - t0) * 4.5)) * 0.35 : 0;
    // カメラの方を向く（1い は 少し左右に ゆれる）
    const face = Math.atan2(R.cam[0] - s[0], R.cam[2] - s[2]) + (r === 0 ? Math.sin(t * 1.3) * 0.2 : 0);
    const m = Tt(s[0], s[1] + drop + hop, s[2], 0.95, 0.95, 0.95, face);
    drawKartModel(CHARS[cid], m, WHITE, 1, 0, 0, r === 0 ? Math.sin(t * 5) * 0.12 : 0);
  });
}

// ---------- ゴースト（タイムアタックの自己ベスト。87_ghost.js が位置を出す）----------
const GHOST_TINT = [0.75, 0.9, 1.15];
function drawGhostKart(g, t) {
  if (!g || R.pass === 'shadow') return;
  const m = Tt(g.x, g.y, g.z);
  M4.rotY(m, g.yaw + g.vis);
  if (g.roll) M4.rotZ(m, g.roll);
  drawKartModel(CHARS[g.ch] || CHARS[0], m, GHOST_TINT, g.a, 0, t * g.spd / 0.38, 0);
}
