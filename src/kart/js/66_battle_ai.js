// バトルの CPU：走る線がないので、アリーナに「道しるべ」（ノード）を はりめぐらせて、そこを たどって動く
//   - 道しるべ：床の上に 5.5 m おきの点と、坂・橋の上の点。となりどうしで「まっすぐ行ける」（落ちない・のぼれない段差がない）なら つなぐ
//   - どこからどこへでも 次に行く点（next）を 先に計算しておく（Floyd–Warshall）
//   - CPU は 0.2 秒ごとに「何をするか」を決める：くじ箱を取りに行く／相手を追う／逃げる／ほしのかけらを拾う
//   - 決めたら、まっすぐ行けるなら そのまま、行けないなら 道しるべを たどる。前に がけがあれば ブレーキ
// 乱数は Race.rng だけ（どの端末でも同じ動きになる）
const NAV_STEP = 5.5;

// a → b に まっすぐ行けるか（a からの段差：のぼりは 0.85 m まで、おりるのは よい。両がわ 1 m も 床があること）
function arenaLOS(ax, az, bx, bz, side = 1.0) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
  if (L < 0.01) return true;
  const n = Math.ceil(L / 0.8), rx = -dz / L * side, rz = dx / L * side;
  let prev = arenaH(ax, az);
  if (prev === null) return false;
  for (let k = 1; k <= n; k++) {
    const t = k / n, x = ax + dx * t, z = az + dz * t;
    const h = arenaH(x, z);
    if (h === null || h - prev > 0.85) return false;
    if (side > 0) {
      const h1 = arenaH(x + rx, z + rz), h2 = arenaH(x - rx, z - rz);
      if (h1 === null || h2 === null || h1 - h > 0.85 || h2 - h > 0.85) return false;
    }
    // 柱・さく・かべ（高さが重なる物）
    if (arenaColAt(x, z, h, 1.1)) return false;
    prev = h;
  }
  return true;
}

// 向き yaw に まっすぐ len m 進むと 雲海に出るか。出るなら そこまでの きょり、出ないなら -1
// さく・かべ（当たる物）に先に当たるなら 落ちないので -1
function arenaVoidAhead(x, z, yaw, len) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), F = Arena.guards;
  for (let d = 1.2; d <= len; d += 1.2) {
    const px = x + fx * d, pz = z + fz * d;
    for (let i = 0; i < F.length; i++) { const c = F[i], ex = px - c.x, ez = pz - c.z; if (ex * ex + ez * ez < (c.r + 0.6) * (c.r + 0.6)) return -1; }
    if (arenaH(px, pz) === null) return d;
  }
  return -1;
}

// 当たる物を 4 m の格子に入れておく（近くだけ しらべる）
function buildArenaColGrid() {
  const G = new Map();
  for (const c of Track.colliders) {
    const r = c.r + 1.2;
    for (let gx = Math.floor((c.x - r) / 4); gx <= Math.floor((c.x + r) / 4); gx++)
      for (let gz = Math.floor((c.z - r) / 4); gz <= Math.floor((c.z + r) / 4); gz++) {
        const key = gx * 1000 + gz;
        if (!G.has(key)) G.set(key, []);
        G.get(key).push(c);
      }
  }
  Arena.cgrid = G;
}
// (x, z, 高さ h) が 当たる物から m 以内か
function arenaColAt(x, z, h, m) {
  const L = Arena.cgrid.get(Math.floor(x / 4) * 1000 + Math.floor(z / 4));
  if (!L) return false;
  for (let i = 0; i < L.length; i++) {
    const c = L[i], ex = x - c.x, ez = z - c.z, rr = c.r + m;
    if (ex * ex + ez * ez < rr * rr && h > c.y - 2 && h < c.y + c.h) return true;
  }
  return false;
}

// まわり 2.5 m に 床がある（がけのふちではない）
function arenaSafeSpot(x, z) {
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8; if (arenaH(x + Math.cos(a) * 2.5, z + Math.sin(a) * 2.5) === null) return false; }
  return true;
}

function buildArenaNav(def) {
  Arena.guards = Track.colliders.filter((c) => c.kind === 'fence');
  buildArenaColGrid();
  const P = def.pieces;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of P) {
    const r = p.k === 'sec' ? p.r1 : Math.hypot(p.hw, p.hd);
    x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); z0 = Math.min(z0, p.z - r); z1 = Math.max(z1, p.z + r);
  }
  const X = [], Z = [];
  // 床のまわり 2 m が 同じ高さ（ふちから はなれた所）だけ
  const solid = (x, z) => {
    const h = arenaH(x, z);
    if (h === null) return false;
    for (let k = 0; k < 8; k++) {
      const a = k * TAU / 8, q = arenaH(x + Math.cos(a) * 2.2, z + Math.sin(a) * 2.2);
      if (q === null || Math.abs(q - h) > 0.6) return false;
    }
    for (const c of Track.colliders) if (c.kind !== 'wall' && (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 1.6) ** 2) return false;
    return true;
  };
  const add = (x, z) => {
    const h = arenaH(x, z);
    if (h === null || arenaColAt(x, z, h, 1.5)) return; // かべ・柱の すぐそばには 置かない
    for (let i = 0; i < X.length; i++) if ((X[i] - x) ** 2 + (Z[i] - z) ** 2 < 4) return;
    X.push(x); Z.push(z);
  };
  for (let z = Math.floor(z0 / NAV_STEP) * NAV_STEP; z <= z1; z += NAV_STEP) {
    for (let x = Math.floor(x0 / NAV_STEP) * NAV_STEP; x <= x1; x += NAV_STEP) if (solid(x, z)) add(x, z);
  }
  // 坂・細い橋：まん中の線の上に 点を足す（格子の点が のりにくいので）
  for (const p of P) {
    if (p.k === 'sec' || p.dash || p.ice) continue;
    const longZ = p.k === 'ramp' ? p.ax === 'z' : p.hd >= p.hw;
    const half = longZ ? p.hd : p.hw;
    if (p.k === 'rect' && Math.min(p.hw, p.hd) > 4) continue;
    for (let u = -half - 2.5; u <= half + 2.6; u += 2.5) {
      const lx = longZ ? 0 : u, lz = longZ ? u : 0;
      const x = p.x + lx * p.rc - lz * p.rs, z = p.z + lx * p.rs + lz * p.rc;
      if (arenaH(x, z) !== null) add(x, z);
    }
  }
  const n = X.length;
  const Y = X.map((x, i) => arenaH(x, Z[i]));
  // つなぐ（向きつき：おりるだけの所もある）
  const INF = 1e9;
  const dist = new Float32Array(n * n).fill(INF), next = new Int16Array(n * n).fill(-1);
  for (let i = 0; i < n; i++) {
    dist[i * n + i] = 0; next[i * n + i] = i;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = Math.hypot(X[j] - X[i], Z[j] - Z[i]);
      if (d > NAV_STEP * 1.6) continue;
      if (arenaLOS(X[i], Z[i], X[j], Z[j])) { dist[i * n + j] = d + Math.max(0, Y[j] - Y[i]) * 0.5; next[i * n + j] = j; }
    }
  }
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const dik = dist[i * n + k];
      if (dik >= INF) continue;
      for (let j = 0; j < n; j++) {
        const v = dik + dist[k * n + j];
        if (v < dist[i * n + j]) { dist[i * n + j] = v; next[i * n + j] = next[i * n + k]; }
      }
    }
  }
  Arena.nav = { n, X, Z, Y, dist, next };
}
// (x, z) から まっすぐ行ける いちばん近い道しるべ（なければ ただ いちばん近いもの）
function navNearest(x, z, from = true) {
  const N = Arena.nav;
  let best = -1, bd = Infinity, best2 = -1, bd2 = Infinity;
  for (let i = 0; i < N.n; i++) {
    const d = (N.X[i] - x) ** 2 + (N.Z[i] - z) ** 2;
    if (d < bd2) { bd2 = d; best2 = i; }
  }
  // 近い順に 6 つまで 見て、まっすぐ行けるものを
  const cand = [];
  for (let i = 0; i < N.n; i++) { const d = (N.X[i] - x) ** 2 + (N.Z[i] - z) ** 2; if (d < 400) cand.push(i); }
  cand.sort((a, b) => ((N.X[a] - x) ** 2 + (N.Z[a] - z) ** 2) - ((N.X[b] - x) ** 2 + (N.Z[b] - z) ** 2) || a - b);
  for (let k = 0; k < cand.length && k < 6; k++) {
    const i = cand[k];
    const ok = from ? arenaLOS(x, z, N.X[i], N.Z[i], 0.6) : arenaLOS(N.X[i], N.Z[i], x, z, 0.6);
    if (ok) { const d = (N.X[i] - x) ** 2 + (N.Z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } break; }
  }
  return best >= 0 ? best : best2;
}

// CPU の強さ（Race.cls.id：0 そよかぜ / 1 はやて / 2 あらし）
const BAI_SKILL = [
  { aim: 0.24, plan: 18, wait: 1.4, flee: 0.3, range: 22 },
  { aim: 0.15, plan: 12, wait: 0.8, flee: 0.6, range: 28 },
  { aim: 0.09, plan: 8, wait: 0.4, flee: 0.85, range: 34 },
];

function battleAiInit(k) {
  const A = k.ai;
  A.bGoal = -1;       // 0 くじ箱 / 1 相手を追う / 2 にげる / 3 かけら / 4 ぶらぶら
  A.bTx = k.x; A.bTz = k.z; A.bTgt = -1; A.bDirect = 1; A.bWp = -1; A.bGn = -1;
  A.bHold = 0; A.bRevT = 0; A.bTurnT = 0; A.bStuckT = 0; A.bNoProg = 0; A.bBanX = 0; A.bBanZ = 0; A.bBanT = 0; A.bWander = Math.floor(Race.rng() * 1000);
}

const _bv = [0, 0];
function battleAiFill(k, dt) {
  const A = k.ai, I = k.inp;
  if (A.bGoal === undefined) battleAiInit(k);
  I.item = false; I.drift = false;
  if (Race.state === 'countdown' || Race.state === 'ready') { I.steer = 0; I.accel = Race.cdT < 0.6 ? 1 : 0; I.brake = false; return; }
  if (Race.state !== 'race') { I.steer = 0; I.accel = 0; I.brake = false; return; }
  const SK = BAI_SKILL[Race.cls.id] || BAI_SKILL[1];
  // ---- 何をするか 決める（ときどき）----
  if ((Race.stepN + k.id * 3) % SK.plan === 0 || A.bGoal < 0) battlePlan(k, SK);
  // ---- 目的地へ：まっすぐ行けるなら そのまま、ダメなら 道しるべ ----
  const N = Arena.nav;
  let tx = A.bTx, tz = A.bTz;
  if (A.bGoal === 1 || A.bGoal === 2) { const T0 = Race.karts[A.bTgt]; if (T0 && A.bGoal === 1) { tx = T0.x; tz = T0.z; } }
  if (!A.bDirect && A.bWp >= 0) {
    // 道しるべに近づいたら 次へ
    if ((N.X[A.bWp] - k.x) ** 2 + (N.Z[A.bWp] - k.z) ** 2 < 3.2 * 3.2) {
      if (A.bWp === A.bGn) A.bDirect = 1;
      else { const nx = N.next[A.bWp * N.n + A.bGn]; A.bWp = nx >= 0 ? nx : A.bGn; }
    }
    if (!A.bDirect) { tx = N.X[A.bWp]; tz = N.Z[A.bWp]; }
  }
  const sp = k.spd;
  const want = Math.atan2(tx - k.x, tz - k.z);
  const ang = angDiff(k.yaw, want);
  const dist = Math.hypot(tx - k.x, tz - k.z);
  let steer = clamp(-ang * 2.4, -1, 1), accel = 1, brake = false;
  // 大きく曲がるときは ゆるめる
  if (Math.abs(ang) > 0.9) { accel = 0.55; if (sp > 14) brake = true; }
  if (dist < 6 && Math.abs(ang) > 0.6 && sp > 9) accel = 0.3;
  // 目的の近くでは ゆっくり（がけのそばの かけら・くじ箱で 落ちないように）
  if (A.bGoal !== 1 && dist < 7 && sp > 11) accel = 0;
  // 近いのに うしろにある：バックで向きを変える（ぐるぐる回りつづけないように）
  if (dist < 8 && Math.abs(ang) > 1.5 && sp < 8 && A.bTurnT <= 0 && A.bRevT <= 0) A.bTurnT = 0.7;
  if (A.bTurnT > 0) { A.bTurnT -= dt; accel = 0; brake = true; steer = clamp(ang * 2.4, -1, 1); }
  // 前に がけ（雲海）があれば止まる（さく・かべの向こうは だいじょうぶ）
  if (k.grounded && sp > 1) {
    const d = arenaVoidAhead(k.x, k.z, k.yaw, 2.2 + sp * sp / 60 + sp * 0.12);
    if (d >= 0) {
      // いちばん安全で、目的地に近い向きへ ハンドルを切る（右へ切ると yaw が へる）
      let best = 0, bs = -Infinity;
      for (const off of [-1, -0.5, 0.5, 1]) {
        const h = k.yaw - off * 0.9, vd = arenaVoidAhead(k.x, k.z, h, 6);
        const sc = (vd < 0 ? 20 : vd) - Math.abs(angDiff(h, want)) * 1.5;
        if (sc > bs) { bs = sc; best = off; }
      }
      steer = best;
      accel = 0;
      // 止まりきれないときは ブレーキ。とても近いときは 止まって 少しさがる（うしろが がけなら さがらない）
      brake = sp > 3 ? d < 2.5 + sp * sp / 50 : d < 2.5 && arenaVoidAhead(k.x, k.z, k.yaw + Math.PI, 3) < 0;
    }
  }
  // ---- 動けない：少しバック ----
  if (Race.raceT > 1.5 && Math.abs(sp) < 1.5 && k.spinT <= 0 && k.grounded && A.bRevT <= 0 && A.bTurnT <= 0) A.bStuckT += dt; else A.bStuckT = Math.max(0, A.bStuckT - dt);
  if (A.bStuckT > 0.9) { A.bRevT = 0.8; A.bStuckT = 0; }
  if (A.bRevT > 0) { A.bRevT -= dt; accel = 0; brake = true; steer = -steer; }
  // バックするとき：うしろが がけなら やめて 前へ
  if (brake && sp < 1 && arenaVoidAhead(k.x, k.z, k.yaw + Math.PI, 2.5 + Math.max(0, -sp) * 0.5) >= 0) {
    A.bRevT = 0; A.bTurnT = 0; brake = false; accel = 0.6;
  }
  // 目的に 近づけない（かべの向こうなど）：しばらく その場所を さける
  if (A.bGoal !== 1 && Math.abs(sp) < 4 && k.spinT <= 0) A.bNoProg += dt; else A.bNoProg = Math.max(0, A.bNoProg - dt * 0.5);
  if (A.bNoProg > 2.5) { A.bNoProg = 0; A.bBanX = A.bTx; A.bBanZ = A.bTz; A.bBanT = 8; A.bGoal = -1; }
  if (A.bBanT > 0) A.bBanT -= dt;
  I.steer = steer; I.accel = accel; I.brake = brake;
  // ---- アイテム ----
  battleAiItem(k, SK, dt);
}

// 目的を決める
function battlePlan(k, SK) {
  const A = k.ai, B = Battle;
  const K = Race.karts;
  const banned = (x, z) => A.bBanT > 0 && (x - A.bBanX) ** 2 + (z - A.bBanZ) ** 2 < 9;
  // いちばん近い相手（まだ のこっている人）
  let near = null, nd = Infinity;
  for (const o of K) {
    if (o === k || o.bOut || o.rescue) continue;
    const d = Math.hypot(o.x - k.x, o.z - k.z) + (Math.abs(o.y - k.y) > 2 ? 12 : 0);
    if (d < nd) { nd = d; near = o; }
  }
  const has = k.item && !k.roll;
  const atk = has && (k.item === 'ball' || k.item === 'star' || k.item === 'triple' || k.item === 'candy');
  let goal = 4, tx = k.x, tz = k.z, tgt = -1;
  // にげる：ふうせん のこり 1 こで、近くに アイテムを持った相手
  let threat = null;
  if (B.rule === 0 && k.bal <= 1 && !atk) {
    for (const o of K) {
      if (o === k || o.bOut || !o.item || o.roll) continue;
      const d = Math.hypot(o.x - k.x, o.z - k.z);
      if (d < 18 && (o.item === 'ball' || o.item === 'star' || o.item === 'triple')) { threat = o; break; }
    }
  }
  if (threat && Race.rng() < SK.flee) {
    goal = 2; tgt = threat.id;
    // 相手から はなれる向きで、いちばん遠い道しるべ（近いものから）
    const N = Arena.nav;
    let best = -1, bs = -Infinity;
    for (let i = 0; i < N.n; i++) {
      const dm = Math.hypot(N.X[i] - k.x, N.Z[i] - k.z);
      if (dm > 22) continue;
      const s = Math.hypot(N.X[i] - threat.x, N.Z[i] - threat.z) - dm * 0.4;
      if (s > bs) { bs = s; best = i; }
    }
    if (best >= 0) { tx = N.X[best]; tz = N.Z[best]; }
  } else if (has && near && (atk ? nd < SK.range + 25 : k.item !== 'dash' && k.item !== 'dash3')) {
    // 玉・ねらいぼしは 追いかけて当てる。わな・バリアも 近くへ（わなは うしろに置く、バリアは ぶつかる）
    goal = 1; tgt = near.id; tx = near.x; tz = near.z;
  } else {
    // くじ箱（アイテムがないとき）と、ほしのかけら
    let bd = Infinity;
    if (!k.item && !k.roll) {
      for (const b of Track.boxes) {
        if (b.gone > 0.3 || banned(b.x, b.z)) continue;
        const d = Math.hypot(b.x - k.x, b.z - k.z) + Math.abs(b.y - 1.1 - k.y) * 3;
        if (d < bd) { bd = d; tx = b.x; tz = b.z; goal = 0; }
      }
    }
    if (B.rule === 1) {
      for (const f of B.frags) {
        if (f.vy > 0.5 || f.own === k.id && f.t < 1.2 || banned(f.x, f.z) || !arenaSafeSpot(f.x, f.z)) continue;
        const d = Math.hypot(f.x - k.x, f.z - k.z) * 0.75;
        if (d < bd) { bd = d; tx = f.x; tz = f.z; goal = 3; }
      }
    }
    if (goal === 4) {
      if (near && (has || Race.rng() < 0.5)) { goal = 1; tgt = near.id; tx = near.x; tz = near.z; }
      else {
        // ぶらぶら：道しるべを 順に
        const N = Arena.nav;
        A.bWander = (A.bWander + 7) % N.n;
        tx = N.X[A.bWander]; tz = N.Z[A.bWander];
      }
    }
  }
  A.bGoal = goal; A.bTx = tx; A.bTz = tz; A.bTgt = tgt;
  // 道を決める
  if (arenaLOS(k.x, k.z, tx, tz, 0.9)) { A.bDirect = 1; A.bWp = -1; }
  else {
    A.bDirect = 0;
    const a = navNearest(k.x, k.z, true), b = navNearest(tx, tz, false);
    A.bGn = b;
    A.bWp = a;
    // いまの点に もう着いているなら 次へ
    const N = Arena.nav;
    if (a >= 0 && b >= 0 && (N.X[a] - k.x) ** 2 + (N.Z[a] - k.z) ** 2 < 9) { const nx = N.next[a * N.n + b]; if (nx >= 0) A.bWp = nx; }
    if (a < 0 || b < 0) A.bDirect = 1;
  }
}

// アイテムを使うか
function battleAiItem(k, SK, dt) {
  const A = k.ai, I = k.inp;
  if (!k.item || k.roll) { A.bHold = 0; return; }
  A.bHold += dt;
  if (A.bHold < SK.wait) return;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  let use = false;
  // 前・うしろの いちばん ねらいやすい相手
  let front = null, fd = Infinity, back = null, bd = Infinity;
  for (const o of Race.karts) {
    if (o === k || o.bOut || o.rescue || Math.abs(o.y - k.y) > 2.2) continue;
    const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz);
    const a = Math.abs(angDiff(k.yaw, Math.atan2(dx, dz)));
    if (a < SK.aim + 2.0 / Math.max(d, 4) && d < SK.range && d < fd) { fd = d; front = o; }
    if (dx * fx + dz * fz < 0 && d < 13 && d < bd) { bd = d; back = o; }
  }
  const clear = (d) => arenaLOS(k.x, k.z, k.x + fx * d, k.z + fz * d, 0);
  switch (k.item) {
    // 前の相手に まっすぐ投げる。長く持っていたら だいたいの向きでも
    case 'ball': use = (!!front && arenaLOS(k.x, k.z, front.x, front.z, 0)) || (A.bHold > 6 && clear(14) && Race.rng() < 0.05); break;
    case 'candy': use = !!front; break;
    // みつごだま：1回目は まわりに回す（守り）。2回目からは 前の相手へ投げる
    case 'triple': use = !k.orbitOn || (!!front && arenaLOS(k.x, k.z, front.x, front.z, 0)); break;
    case 'star': use = k.rank > 1 ? true : !!front; break;
    case 'trap': use = !!back || A.bHold > 5; break;
    case 'dash': case 'dash3': use = Math.abs(angDiff(k.yaw, Math.atan2(A.bTx - k.x, A.bTz - k.z))) < 0.3 && arenaLOS(k.x, k.z, k.x + fx * 20, k.z + fz * 20, 1.2) && (A.bGoal !== 0 || A.bHold > 3); break;
    case 'barrier': {
      // 相手が近い（ぶつかって スピンさせる）・飛んでくる物がある
      let danger = A.bHold > 8;
      for (const o of Race.karts) if (o !== k && !o.bOut && !o.rescue && Math.hypot(o.x - k.x, o.z - k.z) < 10 && Math.abs(o.y - k.y) < 2) danger = true;
      for (const it of Items.list) if (it.owner !== k && it.type !== 'trap' && Math.hypot(it.x - k.x, it.z - k.z) < 12) danger = true;
      use = danger;
      break;
    }
    default: use = A.bHold > 3; // ほかの物（バトルでは出ないはず）は 少し待って使う
  }
  if (use) { I.item = true; A.bHold = 0; }
}
