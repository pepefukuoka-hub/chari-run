// CPU：コースの走る線（Track.line：カーブの内側を通る線）＋ひとりずつちがう左右のゆらぎ を追いかける
// カーブの手前で減速し、長いカーブではドリフト、アイテムも使う。順位に応じて少し速さを補う（追い上げ。やりすぎない）
// CPU も「入力」（KartInput）を作って、自分と同じ kartStep に渡す
function cpuController(skill) {
  return { kind: 'cpu', skill, fill(k, dt) { aiFill(k, dt); } };
}
function setupAI(k, rng, cls) {
  k.ai = {
    speedK: cls.cpu * (0.985 + rng() * 0.03),
    corner: cls.cpuCorner * (0.95 + rng() * 0.08),
    rubber: 1,
    lineK: 0.75 + rng() * 0.35,
    wobA: 0.8 + rng() * 1.6, wobF: 0.008 + rng() * 0.01, wobP: rng() * TAU,
    itemWait: 0, driftOK: rng() < 0.85, stuckT: 0, revT: 0, side: 0, sideT: 0,
    startSkill: rng(),
  };
}
const _al = { d: 0, u: 0 };
function aiFill(k, dt) {
  const A = k.ai, I = k.inp, N = Track.N, st = Track.step;
  if (Race.state === 'countdown') {
    I.item = false;
    // スタートダッシュ：うまい CPU は「2」が消えるころに踏む
    const left = Race.cdT;
    I.accel = (A.startSkill < 0.5 && left < 0.9) || (A.startSkill >= 0.5 && left < 0.4) ? 1 : 0;
    I.steer = 0; I.brake = false; I.drift = false;
    return;
  }
  Track.fixColliders(); // 飾りの当たる物も よける線にする（40_track.js）
  const i = k.ti;
  const sp = Math.max(0, k.spd);
  // 先の点をねらう（速いほど遠く）
  const look = Math.round(clamp(4 + sp * 0.4 - Math.abs(Track.curv[Track.wrap(i + 6)]) * 120, 4, 15) / st);
  const j = Track.wrap(i + look);
  const wob = Math.sin(k.prog * A.wobF + A.wobP) * A.wobA;
  // わたあめで 前が見えにくい：ふらふらする
  const blind = k.candyT > 0 ? Math.sin(k.prog * 0.12 + A.wobP) * 2.4 : 0;
  let off = Track.line[j] * Track.w[j] * A.lineK + wob + blind;
  // 前のカートをよける
  if (A.sideT > 0) A.sideT -= dt; else A.side = 0;
  Track.local(k.x, k.z, i, _al);
  const myD = _al.d;
  for (const o of Race.karts) {
    if (o === k || o.rescue) continue;
    const dp = o.prog - k.prog;
    if (dp > 0 && dp < 9) {
      Track.local(o.x, o.z, i, _al);
      if (Math.abs(_al.d - myD) < 2.2) { A.side = _al.d > myD ? -1 : 1; A.sideT = 0.6; }
    }
  }
  // わな（ぷにぷにトラップ）をよける
  for (const it of Items.list) {
    if (it.type !== 'trap') continue;
    const dx = it.x - k.x, dz = it.z - k.z;
    if (dx * dx + dz * dz > 400) continue;
    const ahead = dx * Math.sin(k.yaw) + dz * Math.cos(k.yaw);
    if (ahead > 0 && ahead < 16) { Track.local(it.x, it.z, i, _al); if (Math.abs(_al.d - myD) < 2.4) { A.side = _al.d > myD ? -1 : 1; A.sideT = 0.5; } }
  }
  // 道の上の当たる物（雪だるまなど）と、回る歯車の歯をよける（走る線もずらしてあるので、ここは近くなってからの念押し）
  if (Track.obst.length || Track.movers.length) {
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    const avoidAt = (x, z, r) => {
      const dx = x - k.x, dz = z - k.z;
      if (dx * dx + dz * dz > 324) return;
      const ahead = dx * fx + dz * fz;
      if (ahead < 0 || ahead > 14) return;
      Track.local(x, z, i, _al);
      if (Math.abs(_al.d - myD) < r + 1.4) { A.side = _al.d > myD ? -1 : 1; A.sideT = 0.4; }
    };
    for (const c of Track.obst) avoidAt(c.x, c.z, c.r);
    for (const m of Track.movers) {
      const dx = m.x - k.x, dz = m.z - k.z;
      if (dx * dx + dz * dz > 900) continue;
      for (const t of m.teeth) avoidAt(t.x, t.z, m.tooth);
    }
  }
  off += A.side * 3;
  const lim = Track.w[j] - 1.6;
  off = clamp(off, -lim, lim);
  const p = Track.pointAt(j, off);
  const want = Math.atan2(p[0] - k.x, p[2] - k.z);
  const ang = angDiff(k.yaw, want); // + なら左にある
  // ねらう向きの変わり方（左へ = yaw が増える）。kartStep の曲がり方から逆算してハンドルを決める
  const wd = ang * 3.2 + Track.curv[j] * sp * 0.6;
  const hand = k.wt.hand;
  let steer;
  if (k.drift) {
    // ドリフトの曲がり方：yawRate = drift × (1.3 + 0.8 × into) × hand、yaw は -yawRate で変わる
    const into = (-wd / (k.drift * hand) - 1.3) / 0.8;
    steer = clamp(into, -1, 1) * k.drift;
    A.driftBad = into < -1.3 || into > 1.6 ? (A.driftBad || 0) + dt : 0;
  } else {
    const h = Math.max(0.3, (2.05 * clamp(sp / 7, 0, 1) - 0.55 * clamp((sp - 12) / 18, 0, 1)) * hand);
    steer = clamp(-wd / h, -1, 1);
  }

  // ---- 速さ：この先で いちばんきびしいカーブに合わせる ----
  const far = Math.round((sp * 1.3 + 8) / st);
  let vlim = 99;
  for (let q = 2; q < far; q += 2) {
    const v = Track.vmax[Track.wrap(i + q)] * A.corner * (k.drift ? 1.18 : 1) + q * st * 0.35;
    if (v < vlim) vlim = v;
  }
  let accel = 1, brake = false;
  if (sp > vlim + 1) accel = 0;
  if (sp > vlim + 2.5) brake = true;
  // 草地では 加速どんぐりを使ってショートカット…はしないで、道へ戻る
  // ---- ドリフト：ゆるく長いカーブで ----
  let cAhead = 0;
  for (let q = 4; q < 26; q += 3) cAhead += Track.curv[Track.wrap(i + Math.round(q / st))];
  cAhead /= 8;
  const turnDir = cAhead > 0 ? -1 : 1; // 左カーブ（curv > 0）は 左（steer < 0）
  let drift = false;
  if (k.drift) {
    drift = Math.abs(cAhead) > 0.012 && k.drift === turnDir && k.driftT < 3.2 && (A.driftBad || 0) < 0.25;
    if (k.driftLv >= 2 && Math.abs(cAhead) < 0.02) drift = false;
  } else if (A.driftOK && k.grounded && sp > 13 && Math.abs(cAhead) > 0.03 && Math.abs(ang) < 0.5 && Race.raceT > 2) {
    drift = true;
    steer = turnDir;
  } else if (k.hop) { drift = true; steer = turnDir; }
  // ---- 動けない（壁にはまった）：少しバック ----
  if (Race.state === 'race' && Race.raceT > 3 && sp < 2 && !k.spinT && k.grounded) A.stuckT += dt; else A.stuckT = Math.max(0, A.stuckT - dt);
  if (A.stuckT > 1.2) { A.revT = 0.9; A.stuckT = 0; }
  if (A.revT > 0) {
    A.revT -= dt;
    accel = 0; brake = true; steer = -steer; drift = false;
  }
  // ずっと動けないときは 運び役にたのむ
  if (k.spd < 1 && Race.raceT > 3) { A.stuck2 = (A.stuck2 || 0) + dt; if (A.stuck2 > 7) { A.stuck2 = 0; startRescue(k); } } else A.stuck2 = 0;

  I.steer = steer; I.accel = accel; I.brake = brake; I.drift = drift;
  // ---- アイテム ----
  aiItem(k, A, I, dt);
}

// 自分のまわりの ようす：前（back = false）／うしろ（back = true）の 道のり minD〜maxD に いる人の数
function aiNear(k, minD, maxD, back) {
  let n = 0;
  for (const o of Race.karts) {
    if (o === k || o.rescue) continue;
    const dp = back ? k.prog - o.prog : o.prog - k.prog;
    if (dp > minD && dp < maxD) n++;
  }
  return n;
}
// 自分をねらって飛んでくる物があるか（ねらいぼし・うしろから来る玉・わたあめ）
function aiThreat(k) {
  for (const it of Items.list) {
    if (it.owner === k) continue;
    if (it.type === 'star' && it.target === k) return true;
    if (it.type === 'ball' || it.type === 'candy') {
      const dx = it.x - k.x, dz = it.z - k.z;
      if (dx * dx + dz * dz < 18 * 18 && fromBehind(k, it)) return true;
    }
  }
  return false;
}
function aiItem(k, A, I, dt) {
  // うしろに持っている：守りながら、いいところで はなす
  if (k.holdT > 0) {
    A.holdLeft = (A.holdLeft || 0) - dt;
    let release = A.holdLeft <= 0;
    if (k.item === 'ball' || k.item === 'candy') release = release || aiNear(k, 4, 32, false) > 0;
    if (k.item === 'trap') release = release || (aiNear(k, 3, 9, true) > 0 && A.holdLeft < 3);
    I.item = !release;
    if (release) A.itemWait = 0.5 + Race.rng() * 1.5;
    return;
  }
  I.item = false;
  if (!k.item || k.roll) { A.itemWait = 0.6 + Race.rng() * 2.0; return; }
  // 飛んでくる物には バリアで そなえる
  if (k.item === 'barrier' && aiThreat(k)) { I.item = true; return; }
  A.itemWait -= dt;
  if (A.itemWait > 0 || !aiWantsItem(k)) return;
  I.item = true;
  A.itemWait = 0.8 + Race.rng() * 2.5;
  // 上の順位や うしろに人がいるときは、すぐ使わずに うしろに持って守る
  A.holdLeft = 0;
  if (ITEM_HOLD[k.item] && (k.rank <= 3 || aiNear(k, 2, 20, true) > 0) && Race.rng() < 0.7) A.holdLeft = 3 + Race.rng() * 6;
}

function aiWantsItem(k) {
  switch (k.item) {
    case 'dash': case 'dash3': return (Math.abs(Track.curv[Track.wrap(k.ti + 15)]) < 0.02 || k.surf >= 2) && k.grounded;
    case 'ball': case 'candy':
      // 前の近くに だれかいる（うしろを守るために 持つことも ある。aiItem）
      return aiNear(k, 3, k.item === 'candy' ? 55 : 45, false) > 0 || Race.rng() < 0.01;
    case 'trap': return aiNear(k, 2, 25, true) > 0 || Race.rng() < 0.01;
    case 'triple':
      // まずは まわりに出して守る。投げるのは前に人がいるとき（最後の1つは 守りに のこす）
      if (!k.orbitOn) return true;
      return k.itemN > 1 && aiNear(k, 3, 35, false) > 0;
    case 'star': return k.rank > 1;
    case 'barrier': return Race.rng() < 0.02;
    case 'rain': return k.rank > 1;
    case 'warp':
      // 地面の上で、先が ゆるいところで使う
      if (!k.grounded || k.drift) return false;
      return Math.abs(Track.curv[Track.wrap(k.ti + 4)]) < 0.03;
  }
  return true;
}
