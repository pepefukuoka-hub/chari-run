// カートの物理（自分・CPU・いつかリモートの人も、すべて同じ kartStep で動く）
//
// しくみ（オンライン対戦を足しやすいように）：
//   - カート1台の入力は KartInput（makeKartInput）：steer -1〜1（+ が右）, accel 0〜1, brake, drift, item（すべて「押している」状態）
//     「押した瞬間」はカートが前回の入力とくらべて自分で決める（k.prevDrift / k.prevItem）。入力を送るだけで同じ動きになる
//   - 入力の出どころは k.ctrl（コントローラー）。{ kind, fill(k, dt) } で k.inp を毎ステップうめる
//       localController()：この端末の Input から / cpuController()（65_ai.js）：CPU / remoteController(buf)：通信で届いた入力
//   - 物理は固定の時間刻み（Race.STEP = 1/60 秒）で進める（80_race.js の Race.fixedStep）
//   - 乱数が要る所は Race.rng（種つき）だけを使う
const KART = {
  G: 32,            // 重力
  R: 1.0,           // ぶつかりの半径
  HOP: 4.6,         // ジャンプ（ドリフト開始）の上向きの速さ
  DRIFT1: 0.85,     // 火花が青になるまで（秒）
  DRIFT2: 2.0,      // 火花がオレンジになるまで
  TURBO1: 0.55, TURBO2: 1.15, // ミニターボの長さ
};
// 速さの段階（難しさ）。名前はオリジナル
const CLASSES = [
  { id: 0, name: 'そよかぜ', sub: 'ゆっくり', top: 19.5, cpu: 0.92, cpuCorner: 0.9 },
  { id: 1, name: 'はやて', sub: 'ふつう', top: 23, cpu: 0.965, cpuCorner: 0.97 },
  { id: 2, name: 'あらし', sub: 'はやい', top: 26.5, cpu: 1.0, cpuCorner: 1.03 },
];
// 重さ：軽い（加速・曲がりやすさ ◎、最高速・押し合い △）／ふつう／重い（その逆）
// ひとり走りのタイムの差が 1% くらいに収まるようにしてある（軽い人は 当てられたあとの立ちなおりが はやい）
const WEIGHT = [
  { name: 'かるい', acc: 1.18, top: 0.997, hand: 1.1, mass: 1.0 },
  { name: 'ふつう', acc: 1.0, top: 1.0, hand: 1.0, mass: 1.35 },
  { name: 'おもい', acc: 0.85, top: 1.004, hand: 0.92, mass: 1.75 },
];
const SURF_MUL = [1, 0.97, 0.56, 0.5, 1, 1, 1]; // 道・縁石・草・砂・加速板・ジャンプ台・氷
// 氷の上：横すべりが残りやすく（ix/iz のへり方がゆっくり）、加速が弱い
const ICE = { keep: 0.62, decay: 1.3, acc: 0.7 };

function makeKartInput() { return { steer: 0, accel: 0, brake: false, drift: false, item: false }; }
function copyKartInput(a, b) { b.steer = a.steer; b.accel = a.accel; b.brake = a.brake; b.drift = a.drift; b.item = a.item; return b; }

// この端末の操作で動かす。押してすぐ離した（1 フレームより短い）ときも 1 ステップは押したことにする
function localController() {
  return {
    kind: 'local', latchD: false, latchI: false,
    // フレームごと（90_game.js）に呼ぶ：押した瞬間を覚えておく
    poll() { if (Input.driftP) this.latchD = true; if (Input.itemP) this.latchI = true; },
    fill(k) {
      const I = k.inp;
      I.steer = Input.steer; I.accel = Input.accel; I.brake = Input.brake;
      I.drift = Input.drift || this.latchD;
      I.item = Input.item || this.latchI;
      this.latchD = this.latchI = false;
    },
  };
}
// 通信で届いた入力で動かす（次のラウンド用の口だけ）。buf.get(step) が KartInput を返す
function remoteController(buf) {
  return { kind: 'remote', fill(k) { const r = buf && buf.get ? buf.get(Race.stepN) : null; if (r) copyKartInput(r, k.inp); } };
}

function makeKart(id, charId, ctrl) {
  const ch = CHARS[charId];
  return {
    id, charId, ch, wt: kartStats(ch), ctrl, inp: makeKartInput(),
    prevDrift: false, prevItem: false,
    x: 0, y: 0, z: 0, yaw: 0, spd: 0, vy: 0, ix: 0, iz: 0,
    grounded: true, airT: 0, gnd: { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: true, ramp: null },
    surf: 0, onRamp: null, trick: 0,
    st: 0,                 // ハンドルの切れ具合（なめらかにしたもの）
    hop: false, hopDir: 0, // ジャンプ中に決めたドリフトの向き
    drift: 0, driftT: 0, driftLv: 0,
    boostT: 0, boostK: 1, spinT: 0, spinA: 0, starT: 0, stallT: 0, squash: 1,
    item: null, itemN: 0, roll: 0, rollItem: null, hitCool: 0,
    holdT: 0,              // アイテムを うしろに持っている時間（0 = 持っていない）
    orbitOn: 0,            // みつごだまを まわりに出している
    rainT: 0, candyT: 0, warpT: 0, // ざあざあぐもで おそい／わたあめが ついている（見た目は本人だけ）／そよかぜのはねで とんだ直後
    // 周回
    ti: 0, prog: 0, lap: 1, lapStart: 0, lapTimes: [], finished: false, finishT: 0, rank: 1, wrongT: 0, safeI: 0,
    rescue: null, stuckT: 0,
    accelHeldT: -1,        // カウントダウン中にアクセルを踏みはじめた時刻（スタートダッシュ）
    // 見た目（物理には使わない）
    ox: 0, oy: 0, oz: 0, oyaw: 0, // 1 ステップ前（描くときに補う）
    pitch: 0, roll3: 0, visYaw: 0, wheelA: 0, sparkT: 0, ai: null,
  };
}

// 前へ (sin yaw, cos yaw)、右へ (-cos yaw, sin yaw)
const _g = { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null };
const _l2 = { d: 0, u: 0 };

function kartTop(k) { return Race.cls.top * k.wt.top * (k.ctrl.kind === 'cpu' ? k.ai.speedK : 1) * (k.rainT > 0 ? RAIN_SLOW : 1); }
const RAIN_SLOW = 0.8; // ざあざあぐもの雨の中の 最高速の倍率

function kartStep(k, dt) {
  if (k.rescue) { rescueStep(k, dt); return; }
  const inp = k.inp, wt = k.wt;
  const driftPress = inp.drift && !k.prevDrift;
  const itemPress = inp.item && !k.prevItem;
  k.prevDrift = inp.drift; k.prevItem = inp.item;
  k.hitCool = Math.max(0, k.hitCool - dt);
  if (k.boostT > 0) k.boostT -= dt;
  if (k.starT > 0) k.starT -= dt;
  if (k.stallT > 0) k.stallT -= dt;
  if (k.rainT > 0) k.rainT -= dt;
  if (k.candyT > 0) k.candyT -= dt;
  if (k.warpT > 0) k.warpT -= dt;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  const spin = k.spinT > 0;
  if (spin) { k.spinT -= dt; k.spinA += dt * 14 * Math.min(1, k.spinT + 0.3); }
  else k.spinA = 0;

  // ---- アイテム ----
  // ころころ玉・ぷにぷにトラップ・わたあめは、押しっぱなしで うしろに持てる（うしろから来た物を ふせぐ）。はなすと使う
  if (!spin) {
    if (itemPress && k.item && !k.roll) {
      if (ITEM_HOLD[k.item] && !k.holdT) k.holdT = dt;
      else if (!k.holdT) useItem(k);
    }
    if (k.holdT > 0 && !itemPress) {
      if (!k.item || !ITEM_HOLD[k.item]) k.holdT = 0;
      else if (inp.item) k.holdT += dt;
      else { k.holdT = 0; useItem(k); }
    }
  }

  // ---- 速さ ----
  const top = kartTop(k) * (k.ctrl.kind === 'cpu' ? k.ai.rubber : 1);
  const surfK = k.boostT > 0 && k.surf >= 2 && k.surf <= 3 ? 0.95 : 1 - (1 - SURF_MUL[k.surf]) * wt.off;
  let target = top * (k.grounded ? surfK : 1);
  if (k.starT > 0) target *= 1.1;
  if (k.boostT > 0) target = Math.max(target, top * 1.36 * k.boostK);
  const canDrive = !spin && k.stallT <= 0 && Race.state === 'race' || (Race.state === 'finish' && !spin);
  const onIce = k.grounded && k.surf === SURF.ICE;
  const iceK = wt.sp === 'ice' ? 0.35 : 1; // ゆきだるん：氷で すべりにくい
  const offK = k.surf >= 2 && k.surf !== SURF.ICE; // 草・砂など（氷は のぞく）
  if (canDrive && k.grounded) {
    if (inp.brake && !(inp.accel > 0 && k.drift)) {
      if (k.spd > 0.5) k.spd -= 34 * dt;
      else k.spd = Math.max(k.spd - 14 * dt, -7.5);
    } else if (inp.accel > 0 || k.boostT > 0) {
      const a = inp.accel > 0 ? inp.accel : 1;
      if (k.spd < 0) k.spd += 30 * dt;
      if (k.spd < target) {
        const f = clamp(k.spd / target, 0, 1);
        k.spd = Math.min(target, k.spd + (k.boostT > 0 ? 70 : 24 * wt.acc * Math.pow(1 - f, 0.6) + 1.5) * a * dt * (onIce && wt.sp !== 'ice' ? ICE.acc : 1));
      } else k.spd = approach(k.spd, target, (offK ? 26 : 9) * dt);
    } else {
      k.spd = approach(k.spd, 0, (offK ? 14 : onIce ? 3 : 6) * dt);
      if (k.spd > target) k.spd = approach(k.spd, target, 20 * dt);
    }
  } else if (k.grounded) {
    k.spd = approach(k.spd, 0, (spin ? 26 : 10) * dt);
  }
  // 坂：下りで速く、上りで遅く
  if (k.grounded) k.spd += (k.gnd.nx * fx + k.gnd.nz * fz) * 9 * dt;

  // ---- ハンドル ----
  const steerIn = canDrive || Race.state === 'finish' ? inp.steer : 0;
  k.st = approach(k.st, steerIn, (Math.abs(steerIn) < Math.abs(k.st) ? 10 : 6.5) * dt);
  const sp = Math.abs(k.spd);
  let yawRate = 0;
  if (k.drift) {
    // ドリフト中：曲がる向きは決まっていて、ハンドルで強さだけ変わる（内へ切ると きつく、外へ切ると ゆるく）
    const into = clamp(k.st * k.drift, -1, 1);
    yawRate = k.drift * (1.3 + 0.8 * into) * wt.hand;
    k.driftT += dt * (0.75 + 0.6 * Math.max(0, into)) * (k.grounded ? 1 : 0.3) * (wt.sp === 'spark' ? 1.22 : 1); // ころん：火花が はやい
    const lv = k.driftT > KART.DRIFT2 ? 2 : k.driftT > KART.DRIFT1 ? 1 : 0;
    if (lv > k.driftLv) { k.driftLv = lv; if (k === Race.player) Sound.play(lv === 2 ? 'spark2' : 'spark1'); }
    // 離したらミニターボ。遅くなりすぎ・当てられたら おしまい
    if (!inp.drift || sp < 7 || spin || k.spd < 0) endDrift(k, !inp.drift && !spin);
  } else {
    const h = (2.05 * clamp(sp / 7, 0, 1) - 0.55 * clamp((sp - 12) / 18, 0, 1)) * wt.hand;
    yawRate = k.st * h * Math.sign(k.spd || 1);
    if (!k.grounded) yawRate *= 0.45;
  }
  const yaw0 = k.yaw;
  if (!spin) k.yaw -= yawRate * dt; // 右へ切る（steer > 0）と yaw が減る（右へ曲がる）
  k.yaw = angDiff(0, k.yaw);
  // 氷：向きを変えても、前の向きの勢いが横すべりとして残る
  if (onIce && !spin) {
    const keep = ICE.keep * iceK * k.spd;
    k.ix += (Math.sin(yaw0) - Math.sin(k.yaw)) * keep;
    k.iz += (Math.cos(yaw0) - Math.cos(k.yaw)) * keep;
  }

  // ---- ジャンプ・ドリフト開始 ----
  if (driftPress && k.grounded && !spin && Race.state !== 'countdown') {
    k.vy = KART.HOP; k.grounded = false; k.hop = true; k.hopDir = 0; k.airT = 0;
    if (k === Race.player) Sound.play('hop');
  }
  if (k.hop && !k.grounded && Math.abs(inp.steer) > 0.25 && !k.hopDir) k.hopDir = Math.sign(inp.steer);
  // ジャンプ台で跳んだ空中でドリフトボタン → 着地でちょっと加速（トリック）
  if (driftPress && !k.grounded && k.onRamp === 'air' && !k.trick) { k.trick = 1; k.squash = 0.8; }

  // ---- 進む ----
  const nfx = Math.sin(k.yaw), nfz = Math.cos(k.yaw);
  let slip = 0;
  if (k.drift) slip = -k.drift * Math.min(sp, 20) * 0.07; // ドリフト中は外へ少しすべる（右ドリフトなら左へ）
  const rx = -nfz, rz = nfx;
  k.x += (nfx * k.spd + rx * slip + k.ix) * dt;
  k.z += (nfz * k.spd + rz * slip + k.iz) * dt;
  const dec = Math.exp(-(onIce ? ICE.decay / iceK : k.grounded ? 4 : 0.6) * dt);
  k.ix *= dec; k.iz *= dec;

  // ---- 地面 ----
  const g = Track.ground(k.x, k.z, k.y, _g);
  const gy = g ? g.y : -Infinity;
  const wasRamp = k.onRamp;
  if (k.grounded) {
    const snap = 0.2 + sp * dt * 0.3;
    if (g && gy > k.y - snap && gy < k.y + 1.2) {
      k.vy = clamp((gy - k.y) / dt, -12, 14);
      k.y = gy;
      saveGround(k, g);
      k.onRamp = g.surf === SURF.RAMP ? g.ramp : null;
      if (wasRamp && wasRamp !== 'air' && !k.onRamp) launchRamp(k, wasRamp); // 坂の終わりで飛び出す
    } else if (g && gy >= k.y + 1.2) {
      // 急な段差（がけを上がろうとした）：壁としてはね返す
      k.x -= (nfx * k.spd + k.ix) * dt; k.z -= (nfz * k.spd + k.iz) * dt;
      k.spd *= -0.3;
    } else {
      k.grounded = false; k.airT = 0;
      if (wasRamp && wasRamp !== 'air') launchRamp(k, wasRamp);
    }
  } else {
    k.airT += dt;
    // わたぐも：落ちるときは ふんわり（上がるときは ふつう）
    k.vy -= KART.G * dt * Track.grav[k.ti] * (wt.sp === 'float' && k.vy < 0 ? 0.72 : 1);
    k.y += k.vy * dt;
    if (g && k.y <= gy && k.y > gy - 2.5) {
      // 着地
      const hard = clamp(-k.vy / 14, 0, 1);
      k.y = gy; k.vy = 0; k.grounded = true;
      saveGround(k, g);
      k.squash = 1 - 0.25 * hard;
      if (k === Race.player && k.airT > 0.25) Sound.play('land', 0.4 + hard * 0.6);
      if (k.hop) {
        k.hop = false;
        const dir = k.hopDir || (Math.abs(inp.steer) > 0.25 ? Math.sign(inp.steer) : 0);
        if (inp.drift && dir && sp > 8 && !spin) { k.drift = dir; k.driftT = 0; k.driftLv = 0; }
      }
      if (k.onRamp === 'air') {
        if (k.trick) { k.boostT = Math.max(k.boostT, wt.sp === 'trick' ? 1.15 : 0.6); k.boostK = wt.sp === 'trick' ? 1 : 0.9; if (k === Race.player) Sound.play('turbo', 0.6); }
        k.onRamp = null; k.trick = 0;
      }
      k.airT = 0;
    }
  }
  // 雲海に落ちた
  if (!k.grounded && k.y < Track.minY - 9) startRescue(k);

  // ---- 壁・飾り ----
  wallCollide(k);
  // 回る床：乗っているあいだ、いっしょに回される
  if (k.grounded) for (const s of Track.spins) {
    const dx = k.x - s.x, dz = k.z - s.z;
    if (dx * dx + dz * dz < s.R * s.R && Math.abs(k.y - s.y) < 2) {
      const a = s.spd * dt, c = Math.cos(a), sn = Math.sin(a);
      k.x = s.x + dx * c - dz * sn; k.z = s.z + dx * sn + dz * c;
      k.yaw = angDiff(0, k.yaw - a * 0.5);
    }
  }
  // 加速板
  if (k.grounded && k.surf === SURF.DASH && k.boostT < 0.7) { k.boostT = 0.9; k.boostK = 1; if (k === Race.player) Sound.play('dash'); }
  if (k.squash < 1) k.squash = Math.min(1, k.squash + dt * 2.5);
}

function saveGround(k, g) {
  const G = k.gnd;
  G.y = g.y; G.nx = g.nx; G.ny = g.ny; G.nz = g.nz; G.surf = g.surf; G.i = g.i; G.d = g.d; G.onRoad = g.onRoad;
  k.surf = g.surf;
  if (g.onRoad && Math.abs(g.d) < Track.w[g.i] - 1 && k.spinT <= 0) k.safeI = g.i;
}
function launchRamp(k, r) {
  k.grounded = false; k.airT = 0;
  k.vy = Math.max(k.vy, 0) + r.kick * clamp(Math.abs(k.spd) / 18, 0.4, 1.2);
  k.onRamp = 'air'; k.trick = 0;
}
function endDrift(k, turbo) {
  if (turbo && k.driftLv > 0) {
    k.boostT = Math.max(k.boostT, k.driftLv === 2 ? KART.TURBO2 : KART.TURBO1);
    k.boostK = k.driftLv === 2 ? 1 : 0.92;
    if (k === Race.player) Sound.play('turbo', k.driftLv === 2 ? 1.3 : 0.8);
  }
  k.drift = 0; k.driftT = 0; k.driftLv = 0;
}

// 壁（道のふちの さく）と、飾り（木・塔）の当たり：ぶつかる向きの速さを はね返し、少し遅くなる
function wallCollide(k) {
  const i = k.grounded ? k.gnd.i : Track.nearest(k.x, k.z, k.y);
  if (i < 0) return;
  const l = Track.local(k.x, k.z, i, _l2);
  const w = Track.w[i];
  for (const sd of [-1, 1]) {
    const wd = sd < 0 ? Track.wl[i] : Track.wr[i];
    if (wd < 0.3) continue;
    const lim = w + wd - 0.85;
    if (l.d * sd > lim && l.d * sd < lim + 4) {
      // 内向き（道の中心へ）の向き
      const nx = Track.tz[i] * sd, nz = -Track.tx[i] * sd;
      const push = l.d * sd - lim;
      k.x += nx * push; k.z += nz * push;
      bounce(k, nx, nz, 0.45);
    }
  }
  // 飾りがあとから足した当たる物に 高さ（c.y）を入れる（最初の 1 回だけ。40_track.js）
  Track.fixColliders();
  for (const c of Track.colliders) {
    const dx = k.x - c.x, dz = k.z - c.z;
    const rr = c.r + 0.85;
    // その物の高さのまわりだけ当たる（ジャンプで上を とびこえられる・下の島の物には当たらない）
    if (dx * dx + dz * dz < rr * rr && k.y > c.y - 2 && k.y < c.y + c.h) {
      const d = Math.hypot(dx, dz) || 1;
      const nx = dx / d, nz = dz / d;
      k.x = c.x + nx * rr; k.z = c.z + nz * rr;
      bounce(k, nx, nz, 0.5);
    }
  }
  // 回る歯車の歯：歯の動きの分も はじかれる
  if (Track.movers.length) {
    Track.updateMovers(Race.stepN * Race.STEP);
    for (const m of Track.movers) {
      if (Math.abs(k.y - m.y) > 3) continue;
      const ddx = k.x - m.x, ddz = k.z - m.z, reach = m.R + m.tooth + 1;
      if (ddx * ddx + ddz * ddz > reach * reach) continue;
      for (const t of m.teeth) {
        const dx = k.x - t.x, dz = k.z - t.z, rr = m.tooth + 0.85;
        if (dx * dx + dz * dz >= rr * rr) continue;
        const d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
        k.x = t.x + nx * rr; k.z = t.z + nz * rr;
        bounce(k, nx, nz, 0.5);
        // 歯の速さで押される
        const vx = -(t.z - m.z) * m.spd, vz = (t.x - m.x) * m.spd;
        const vn = vx * nx + vz * nz;
        if (vn > 0) { k.ix += nx * vn * 1.2; k.iz += nz * vn * 1.2; }
      }
    }
  }
}
function bounce(k, nx, nz, e) {
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  let vx = fx * k.spd + k.ix, vz = fz * k.spd + k.iz;
  const vn = vx * nx + vz * nz;
  if (vn >= 0) return;
  vx -= (1 + e) * vn * nx; vz -= (1 + e) * vn * nz;
  const along = vx * fx + vz * fz;
  k.spd = along * (vn < -5 ? 0.82 : 0.96);
  k.ix = vx - fx * along; k.iz = vz - fz * along;
  if (vn < -6) {
    if (k.drift) endDrift(k, false);
    if (k === Race.player) Sound.play('wall', clamp(-vn / 15, 0.3, 1));
    k.squash = 0.88;
  }
}

// カートどうしのぶつかり：重いほうが押し勝つ。バリア中はぶつかった相手がスピン
function kartsCollide(list) {
  const R2 = KART.R * 2;
  for (let a = 0; a < list.length; a++) {
    const A = list[a];
    if (A.rescue) continue;
    for (let b = a + 1; b < list.length; b++) {
      const B = list[b];
      if (B.rescue) continue;
      const dx = B.x - A.x, dz = B.z - A.z;
      if (Math.abs(dx) > R2 || Math.abs(dz) > R2 || Math.abs(B.y - A.y) > 1.6) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 >= R2 * R2) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d;
      const ma = A.wt.mass * (A.starT > 0 ? 4 : 1), mb = B.wt.mass * (B.starT > 0 ? 4 : 1);
      const over = R2 - d, ka = mb / (ma + mb), kb = ma / (ma + mb);
      A.x -= nx * over * ka; A.z -= nz * over * ka;
      B.x += nx * over * kb; B.z += nz * over * kb;
      // 速さの交換（ぶつかる向きだけ）
      const avx = Math.sin(A.yaw) * A.spd + A.ix, avz = Math.cos(A.yaw) * A.spd + A.iz;
      const bvx = Math.sin(B.yaw) * B.spd + B.ix, bvz = Math.cos(B.yaw) * B.spd + B.iz;
      const rel = (bvx - avx) * nx + (bvz - avz) * nz;
      if (rel < 0) {
        const j = -(1 + 0.6) * rel / (1 / ma + 1 / mb);
        const ja = j / ma, jb = j / mb;
        A.ix -= nx * ja; A.iz -= nz * ja;
        B.ix += nx * jb; B.iz += nz * jb;
        if (A.wt.sp !== 'heavy') A.spd *= 0.985;
        if (B.wt.sp !== 'heavy') B.spd *= 0.985;
        if (-rel > 3 && (A === Race.player || B === Race.player)) Sound.play('bump', clamp(-rel / 12, 0.3, 1));
        A.squash = B.squash = 0.92;
      }
      if (A.starT > 0 && B.starT <= 0) spinOut(B, 1.0, A);
      if (B.starT > 0 && A.starT <= 0) spinOut(A, 1.0, B);
    }
  }
}

// 当てられてスピン（バリア中は平気）
function spinOut(k, dur, by) {
  if (k.starT > 0 || k.spinT > 0 || k.rescue || k.hitCool > 0) return false;
  if (k.wt.sp === 'fluffy') dur *= 0.6; // もこもこ：すぐ立ちなおる
  k.spinT = dur; k.hitCool = dur + 0.6;
  // うしろに持っていた物は 落とす
  if (k.holdT > 0) { k.holdT = 0; dropHeld(k); }
  if (k.drift) endDrift(k, false);
  k.boostT = 0;
  k.spd *= 0.55;
  if (k === Race.player || by === Race.player) Sound.play('spin');
  k.squash = 0.8;
  Fx.hitStars(k.x, k.y + 1.2, k.z);
  return true;
}

// ---- 雲海に落ちたら「ふうせんどり」が拾ってコースにもどす ----
function startRescue(k) {
  k.rescue = { t: 0, i: Track.wrap(k.safeI - 4) };
  if (k.drift) endDrift(k, false);
  k.spd = 0; k.boostT = 0; k.ix = k.iz = 0;
  if (k.holdT > 0) { k.holdT = 0; dropHeld(k); }
  if (k.orbitOn) clearOrbit(k);
  if (k === Race.player) Sound.play('fall');
}
function rescueStep(k, dt) {
  const r = k.rescue;
  r.t += dt;
  if (r.t < 0.9) { k.vy -= KART.G * dt * 0.5; k.y += k.vy * dt; return; }
  // 拾ったあとは、道のまん中の上につり下げて、ゆっくり下ろす
  const i = r.i;
  // 近くに止まっているカートと重ならないよう、少し横へ
  let d = 0;
  for (const o of Race.karts) if (o !== k && !o.rescue && Math.hypot(o.x - Track.px[i], o.z - Track.pz[i]) < 2.5) d = 2.6;
  const p = Track.pointAt(i, d);
  k.x = p[0]; k.z = p[2]; k.yaw = Track.yaw[i];
  const u = clamp((r.t - 0.9) / 1.1, 0, 1);
  k.y = p[1] + 4.5 * (1 - smooth(u)) + 0.3;
  k.ox = k.x; k.oz = k.z; k.oyaw = k.yaw;
  if (r.t > 2.1) {
    k.rescue = null; k.grounded = false; k.vy = 0; k.airT = 0; k.hitCool = 1.2;
  }
}
