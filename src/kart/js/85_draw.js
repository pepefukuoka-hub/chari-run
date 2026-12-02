// カートを描く・見た目の動き（物理には影響しない。Math.random を使ってよいのはここと粒子だけ）
const SPARK_COL = [[1, 1, 0.92], [0.45, 0.75, 1], [1, 0.62, 0.2]];
const BOOST_COL = [1, 0.7, 0.3];
const _vp = [0, 0, 0, 0];
// 描く位置（1 ステップ前と今を Race.alpha で補う）
function kartPos(k, out = _vp) {
  const a = Race.alpha;
  out[0] = lerp(k.ox, k.x, a); out[1] = lerp(k.oy, k.y, a); out[2] = lerp(k.oz, k.z, a);
  out[3] = k.oyaw + angDiff(k.oyaw, k.yaw) * a;
  return out;
}
// フレームごと：傾き・車輪・粒子
function kartVisual(k, dt) {
  const G = k.gnd;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  let wantP = 0, wantR = 0;
  if (k.grounded) {
    wantP = Math.atan2(G.nx * fx + G.nz * fz, G.ny);
    wantR = Math.atan2(G.nx * -fz + G.nz * fx, G.ny);
  } else wantP = clamp(-k.vy * 0.02, -0.25, 0.3);
  // ドリフト中は外がわへ少し傾く
  if (k.drift) wantR += -k.drift * 0.08;
  else wantR += -k.st * clamp(Math.abs(k.spd) / 20, 0, 1) * 0.05;
  k.pitch += (wantP - k.pitch) * Math.min(1, dt * 10);
  k.roll3 += (wantR - k.roll3) * Math.min(1, dt * 10);
  const wantVis = k.drift ? -k.drift * 0.42 : 0;
  k.visYaw += (wantVis - k.visYaw) * Math.min(1, dt * 8);
  k.wheelA += k.spd * dt / 0.38;
  if (k.rescue) return;
  // 粒子（画質が低いときは減らす）
  const fxK = Perf.q.fx;
  const rx = -fz, rz = fx;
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
  if (k.boostT > 0 && Math.random() < 0.9 * fxK) {
    for (const sd of [-1, 1]) Fx.flame(k.x - fx * 1.4 + rx * sd * 0.3, k.y + 0.45, k.z - fz * 1.4 + rz * sd * 0.3, -fx * 5, -fz * 5, k.boostK < 1 ? [0.45, 0.75, 1] : BOOST_COL);
  }
  if (k.grounded && (k.surf === SURF.GRASS || k.surf === SURF.SAND) && Math.abs(k.spd) > 5 && Math.random() < dt * 20 * fxK) {
    Fx.dust(k.x - fx * 1.0 + rx * (Math.random() - 0.5) * 1.6, k.y, k.z - fz * 1.0 + rz * (Math.random() - 0.5) * 1.6, 1);
  }
}

const KART_TINT_SPIN = [1, 0.85, 0.85];
function drawKart(k, t) {
  const p = kartPos(k);
  const ch = k.ch;
  const shadowPass = R.pass === 'shadow';
  // バリアで光る・当たった直後は点める
  if (k.hitCool > 0 && k.spinT <= 0 && Math.floor(t * 16) % 2 === 0 && !shadowPass) return;
  const yaw = p[3] + k.visYaw + (k.spinT > 0 ? k.spinA : 0);
  const sq = k.squash;
  const m = Tt(p[0], p[1], p[2]);
  M4.rotY(m, yaw);
  if (k.pitch) M4.rotX(m, k.pitch);
  if (k.roll3) M4.rotZ(m, k.roll3);
  const bob = k.grounded ? Math.sin(t * 30 + k.id) * 0.012 * clamp(Math.abs(k.spd) / 10, 0, 1) : 0;
  const body = Mt(m);
  M4.translate(body, 0, bob, 0);
  M4.scale(body, 1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  drawMesh(ch.kart, body, k.spinT > 0 ? KART_TINT_SPIN : WHITE);
  // 運転する人：曲がる向きへ少し体を傾ける
  const d = Mt(body);
  M4.translate(d, 0, 0.6, -0.2);
  M4.rotZ(d, k.st * 0.12 + (k.drift ? k.drift * 0.1 : 0));
  M4.translate(d, 0, -0.6, 0.2);
  drawMesh(ch.driver, d);
  // 車輪
  for (const [x, r, z, front] of KART_WHEELS) {
    const w = Mt(m);
    M4.translate(w, x, r, z);
    if (front) M4.rotY(w, -k.st * 0.45);
    M4.rotX(w, k.wheelA);
    M4.scale(w, r, r, r);
    drawMesh(Models.wheel, w);
  }
}

// 運び役（ふうせんどり）
function drawRescue(k, t) {
  const r = k.rescue;
  if (!r || r.t < 0.9) return;
  const p = kartPos(k);
  const sw = Math.sin(t * 3) * 0.08;
  drawMesh(Models.bird, Tt(p[0], p[1] + 1.4, p[2], 1, 1, 1, p[3], 0, sw));
}

// 半透明の物（バリアの泡など）
function drawKartFx(k, t) {
  const p = kartPos(k);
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
  // ドリフトの火花の光
  if (k.drift && k.driftLv > 0 && k.grounded) {
    const c = SPARK_COL[k.driftLv];
    const fx = Math.sin(p[3]), fz = Math.cos(p[3]);
    for (const sd of [-1, 1]) Sprites.add(p[0] - fx * 0.9 - fz * sd * 0.8, p[1] + 0.25, p[2] - fz * 0.9 + fx * sd * 0.8, 0.9 + Math.random() * 0.3, 1, c[0], c[1], c[2], 0.7);
  }
  // 運んでいる途中の風船の光
  if (k.boostT > 0) {
    const fx = Math.sin(p[3]), fz = Math.cos(p[3]);
    Sprites.add(p[0] - fx * 1.5, p[1] + 0.5, p[2] - fz * 1.5, 1.2, 1, 1, 0.7, 0.35, 0.5);
  }
}
