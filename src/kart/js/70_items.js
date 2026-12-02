// アイテム：くじ箱（アイテムボックス）・5種類のアイテム・飛んでいく物
// くじの中身と当たり判定は Race.rng（種つきの乱数）だけを使う（同じ種なら、どの端末でも同じ結果になる）
const ITEM_DEFS = {
  dash: { name: 'ダッシュどんぐり', short: 'ダッシュ', col: '#c98a3e' },
  ball: { name: 'ころころ玉', short: 'ころころ', col: '#ff7fa8' },
  trap: { name: 'ぷにぷにトラップ', short: 'ぷにぷに', col: '#3fbf7f' },
  star: { name: 'ねらいぼし', short: 'ねらいぼし', col: '#ffd84a' },
  barrier: { name: 'ほしのバリア', short: 'バリア', col: '#8fd3ff' },
};
const ITEM_KEYS = ['dash', 'ball', 'trap', 'star', 'barrier'];
const ROLL_T = 1.1;      // くじが回る時間
const BOX_BACK = 2.2;    // 取られた箱がもどるまで

// 順位に応じた出やすさ（r: 0 = 1位、1 = 最下位）
function itemOdds(r, first) {
  return {
    dash: 0.12 + 0.38 * r,
    ball: 0.32 - 0.1 * r,
    trap: 0.36 - 0.3 * r,
    star: first ? 0 : 0.06 + 0.22 * r,
    barrier: 0.04 + 0.16 * r,
  };
}
function drawItem(k) {
  const n = Race.karts.length;
  const r = n > 1 ? (k.rank - 1) / (n - 1) : 0;
  const o = itemOdds(r, k.rank === 1);
  let sum = 0;
  for (const key of ITEM_KEYS) sum += o[key];
  let x = Race.rng() * sum;
  for (const key of ITEM_KEYS) { x -= o[key]; if (x <= 0) return key; }
  return 'dash';
}

const Items = {
  list: [],          // 飛んでいる物・置いた物 {type, x, y, z, yaw, spd, vy, ti, life, owner, target}
  reset() { this.list.length = 0; for (const b of Track.boxes) b.gone = 0; },

  // くじ箱にふれたか
  boxes(k) {
    if (Race.mode === 'ta') return;
    for (const b of Track.boxes) {
      if (b.gone > 0) continue;
      const dx = b.x - k.x, dy = b.y - 1 - k.y, dz = b.z - k.z;
      if (dx * dx + dz * dz < 2.6 * 2.6 && Math.abs(dy) < 2) {
        b.gone = BOX_BACK;
        if (!k.item && !k.roll) { k.roll = ROLL_T; k.rollItem = drawItem(k); }
        if (k === Race.player) Sound.play('itembox');
        Fx.burst(b.x, b.y, b.z, [1, 0.85, 0.5], 10, 5);
      }
    }
  },

  update(dt) {
    for (const b of Track.boxes) { if (b.gone > 0) b.gone -= dt; b.t += dt; }
    for (const k of Race.karts) {
      if (k.roll > 0) {
        k.roll -= dt;
        if (k.roll <= 0) { k.roll = 0; k.item = k.rollItem; k.itemN = 1; if (k === Race.player) Sound.play('itemget'); }
      }
    }
    const L = this.list;
    for (let n = L.length - 1; n >= 0; n--) {
      const it = L[n];
      it.life -= dt;
      it.age = (it.age || 0) + dt;
      if (it.type === 'ball') this.moveBall(it, dt);
      else if (it.type === 'star') this.moveStar(it, dt);
      else if (it.type === 'trap') this.settle(it, dt);
      // カートに当たる
      if (!it.dead) {
        for (const k of Race.karts) {
          if (k.rescue) continue;
          if (k === it.owner && it.age < 0.6) continue;
          if (it.type === 'star' && it.target && k !== it.target && it.age < 4) continue; // ねらった相手だけ
          const dx = k.x - it.x, dy = k.y + 0.5 - it.y, dz = k.z - it.z;
          const rr = it.type === 'trap' ? 1.5 : 1.45;
          if (dx * dx + dz * dz < rr * rr && Math.abs(dy) < 1.8) {
            if (k.starT > 0) { it.dead = true; Fx.burst(it.x, it.y, it.z, [1, 1, 1], 8, 4); break; }
            const hit = spinOut(k, it.type === 'star' ? 1.4 : 1.1, it.owner);
            if (it.type === 'star' && hit) { k.vy = 6; k.grounded = false; }
            it.dead = true;
            Fx.burst(it.x, it.y, it.z, it.type === 'trap' ? [0.5, 1, 0.7] : [1, 0.8, 0.5], 12, 5);
            break;
          }
        }
      }
      // 玉とわなが ぶつかったら 両方消える
      if (!it.dead && it.type !== 'trap') {
        for (const o of L) {
          if (o === it || o.dead || o.type !== 'trap') continue;
          if ((o.x - it.x) ** 2 + (o.z - it.z) ** 2 < 2.2) { it.dead = o.dead = true; Fx.burst(o.x, o.y + 0.4, o.z, [0.5, 1, 0.7], 10, 4); }
        }
      }
      if (it.life <= 0 || it.dead) L.splice(n, 1);
    }
  },
  // 地面にそって転がる。壁で はね返る。がけから落ちたら消える
  _g: { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null },
  _l: { d: 0, u: 0 },
  moveBall(it, dt) {
    const fx = Math.sin(it.yaw), fz = Math.cos(it.yaw);
    it.x += fx * it.spd * dt; it.z += fz * it.spd * dt;
    it.roll = (it.roll || 0) + it.spd * dt / 0.55;
    this.ground(it, dt, 0.55);
    // 壁：中心線から見て はみ出したら 向きを折り返す
    const i = Track.nearest(it.x, it.z, it.y);
    if (i >= 0) {
      const l = Track.local(it.x, it.z, i, this._l);
      for (const sd of [-1, 1]) {
        const wd = sd < 0 ? Track.wl[i] : Track.wr[i];
        if (wd < 0.3) continue;
        const lim = Track.w[i] + wd - 0.5;
        if (l.d * sd > lim) {
          const nx = Track.tz[i] * sd, nz = -Track.tx[i] * sd;
          it.x += nx * (l.d * sd - lim); it.z += nz * (l.d * sd - lim);
          const vn = fx * nx + fz * nz;
          if (vn < 0) it.yaw = Math.atan2(fx - 2 * vn * nx, fz - 2 * vn * nz);
        }
      }
    }
    for (const c of Track.colliders) {
      const dx = it.x - c.x, dz = it.z - c.z, rr = c.r + 0.5;
      if (dx * dx + dz * dz < rr * rr) {
        const d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d, vn = fx * nx + fz * nz;
        if (vn < 0) it.yaw = Math.atan2(fx - 2 * vn * nx, fz - 2 * vn * nz);
        it.x = c.x + nx * rr; it.z = c.z + nz * rr;
      }
    }
  },
  ground(it, dt, r) {
    const g = Track.ground(it.x, it.z, it.y, this._g);
    it.vy = (it.vy || 0) - KART.G * dt;
    it.y += it.vy * dt;
    if (g && it.y < g.y + r && it.y > g.y - 2) { it.y = g.y + r; it.vy = 0; }
    if (it.y < Track.minY - 10) it.dead = true;
  },
  settle(it, dt) { if (!it.fixed) { this.ground(it, dt, 0); if (it.vy === 0) it.fixed = true; } },
  // ねらいぼし：中心線にそって前へ飛び、相手が近くなったら まっすぐ向かう
  moveStar(it, dt) {
    const T0 = it.target;
    if (!T0 || T0.rescue || T0.finished) { this.moveBall(it, dt); return; }
    const dx = T0.x - it.x, dz = T0.z - it.z, d = Math.hypot(dx, dz);
    let tx, tz, ty;
    if (d < 14) { tx = T0.x; tz = T0.z; ty = T0.y + 0.8; }
    else {
      it.ti = Track.nearestNear(it.x, it.z, it.ti, 10, 40);
      const p = Track.pointAt(it.ti + 8, 0);
      tx = p[0]; tz = p[2]; ty = p[1] + 1.6;
    }
    const want = Math.atan2(tx - it.x, tz - it.z);
    it.yaw += clamp(angDiff(it.yaw, want), -6 * dt, 6 * dt);
    it.x += Math.sin(it.yaw) * it.spd * dt; it.z += Math.cos(it.yaw) * it.spd * dt;
    it.y += (ty - it.y) * Math.min(1, dt * 5);
    it.spin = (it.spin || 0) + dt * 10;
  },
};

// アイテムを使う（kartStep から。押した瞬間）
function useItem(k) {
  if (!k.item || k.roll) return;
  const type = k.item;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  const me = k === Race.player;
  switch (type) {
    case 'dash':
      k.boostT = Math.max(k.boostT, 1.35); k.boostK = 1;
      k.spd = Math.max(k.spd, kartTop(k) * 1.15);
      if (me) Sound.play('dash');
      break;
    case 'ball':
      Items.list.push({ type: 'ball', x: k.x + fx * 2.2, y: k.y + 0.6, z: k.z + fz * 2.2, yaw: k.yaw, spd: Math.max(k.spd + 14, 34), vy: 0, life: 7, owner: k });
      if (me) Sound.play('throw');
      break;
    case 'trap':
      Items.list.push({ type: 'trap', x: k.x - fx * 2.4, y: k.y + 0.3, z: k.z - fz * 2.4, yaw: k.yaw, spd: 0, vy: 0, life: 45, owner: k });
      if (me) Sound.play('trap');
      break;
    case 'star': {
      // 1つ前の順位の相手をねらう（いなければ まっすぐ）
      let target = null;
      for (const o of Race.karts) if (o.rank === k.rank - 1) target = o;
      Items.list.push({ type: 'star', x: k.x + fx * 2, y: k.y + 1.4, z: k.z + fz * 2, yaw: k.yaw, spd: Math.max(k.spd + 12, 38), vy: 0, life: 9, owner: k, target, ti: k.ti });
      if (me) Sound.play('star');
      break;
    }
    case 'barrier':
      k.starT = 6;
      if (me) Sound.play('barrier');
      break;
  }
  k.itemN--;
  if (k.itemN <= 0) { k.item = null; k.itemN = 0; }
}

// ---- 描く ----
const BOX_GHOST = [1, 1, 1];
function drawItems(t) {
  for (const b of Track.boxes) {
    if (b.gone > 0) {
      if (b.gone < 0.5) { const s = 1 - b.gone / 0.5; drawMesh(Models.itemBox, Tt(b.x, b.y + Math.sin(b.t * 2 + b.spin) * 0.15, b.z, s, s, s, b.t * 1.5 + b.spin)); }
      continue;
    }
    drawMesh(Models.itemBox, Tt(b.x, b.y + Math.sin(b.t * 2 + b.spin) * 0.15, b.z, 1, 1, 1, b.t * 1.5 + b.spin, 0.25, 0.2));
  }
  for (const it of Items.list) {
    if (it.type === 'ball') drawMesh(Models.ball, Tt(it.x, it.y, it.z, 1, 1, 1, it.yaw, it.roll || 0));
    else if (it.type === 'trap') { const w = 1 + Math.sin(t * 6 + it.x) * 0.06; drawMesh(Models.trap, Tt(it.x, it.y, it.z, w, 2 - w, w, it.yaw)); }
    else if (it.type === 'star') drawMesh(Models.star, Tt(it.x, it.y, it.z, 1, 1, 1, it.spin || 0), WHITE, 0.6);
  }
}
function drawItemGlows(t) {
  for (const b of Track.boxes) {
    if (b.gone > 0) continue;
    Sprites.add(b.x, b.y, b.z, 1.9, 1, 1, 0.92, 0.7, 0.22);
    Sprites.add(b.x, b.y + 0.2, b.z, 1.4, 2, 1, 1, 0.9, 0.3, t + b.spin);
  }
  for (const it of Items.list) {
    if (it.type === 'star') { Sprites.add(it.x, it.y, it.z, 2.4, 1, 1, 0.9, 0.4, 0.5); Fx.sparkle(it.x, it.y, it.z, [1, 0.9, 0.4]); }
    else drawShadow(it.x, it.y, it.z, it.type === 'trap' ? 0.8 : 0.5, 0.3);
  }
  // 加速板の光
  for (const r of Track.dashes) {
    const k = (t * 2) % 1;
    const p = Track.pointAt(r.i + Math.floor(k * r.len), r.d);
    Sprites.add(p[0], p[1] + 0.08, p[2], r.hw * 1.2, 5, 1, 0.8, 0.3, 0.55 * (1 - k));
  }
}
