// アイテム：くじ箱（アイテムボックス）・10種類のアイテム・飛んでいく物
// くじの中身と当たり判定は Race.rng（種つきの乱数）だけを使う（同じ種なら、どの端末でも同じ結果になる）
// 通信対戦の巻き戻し（Race.save / load）に入るのは「カートの値（数・文字）」と Items.list だけ。
//   そのため、アイテムの状態は かならず どちらかに持つ（Items.list の中身は 数・文字と owner / target だけ）
const ITEM_DEFS = {
  dash: { name: 'ダッシュどんぐり', short: 'ダッシュ', col: '#c98a3e' },
  dash3: { name: 'どんぐり みっつ', short: 'どんぐり×3', col: '#b57a34' },
  ball: { name: 'ころころ玉', short: 'ころころ', col: '#ff7fa8' },
  triple: { name: 'みつごだま', short: 'みつごだま', col: '#6fb8ff' },
  trap: { name: 'ぷにぷにトラップ', short: 'ぷにぷに', col: '#3fbf7f' },
  candy: { name: 'もくもく わたあめ', short: 'わたあめ', col: '#ffb3d9' },
  star: { name: 'ねらいぼし', short: 'ねらいぼし', col: '#ffd84a' },
  barrier: { name: 'ほしのバリア', short: 'バリア', col: '#8fd3ff' },
  rain: { name: 'ざあざあぐも', short: 'ざあざあ', col: '#7f8fb8' },
  warp: { name: 'そよかぜの はね', short: 'はね', col: '#bff0e0' },
};
// この順番は通信対戦のハッシュにも使う（ならびを変えるときは 両方の端末で同じ版に）
const ITEM_KEYS = ['dash', 'dash3', 'ball', 'triple', 'trap', 'candy', 'star', 'barrier', 'rain', 'warp'];
// 押しっぱなしで うしろに持てるアイテム
const ITEM_HOLD = { ball: 1, trap: 1, candy: 1 };
// いくつ使えるか
const ITEM_COUNT = { dash3: 3, triple: 3 };
const ROLL_T = 1.1;      // くじが回る時間
const BOX_BACK = 2.2;    // 取られた箱がもどるまで
const RAIN_T = 4.0;      // ざあざあぐもの雨の長さ
const CANDY_T = 4.5;     // わたあめが 前を ふさぐ長さ
const WARP_D = 52;       // そよかぜのはねで進む道のり（中心線にそって）
const ORBIT_R = 1.9;     // みつごだまが回る半径

// 順位に応じた出やすさ（r: 0 = 1位、1 = 最下位）。上位は守り・わな、下位は追い上げ用が出やすい
function itemOdds(r, first) {
  const mid = 1 - Math.abs(r - 0.5) * 2; // まん中の順位ほど 1
  return {
    dash: 0.1 + 0.2 * r,
    dash3: Math.max(0, 0.24 * r - 0.06),
    ball: 0.3 - 0.14 * r,
    triple: 0.05 + 0.09 * mid,
    trap: 0.34 - 0.3 * r,
    candy: 0.05 + 0.07 * mid,
    star: first ? 0 : 0.05 + 0.14 * r,
    barrier: 0.03 + 0.1 * r,
    rain: first || r < 0.45 ? 0 : (r - 0.45) * 0.26,
    warp: Math.max(0, (r - 0.35) * 0.2),
  };
}
function drawItem(k) {
  const n = Race.karts.length;
  const r = n > 1 ? (k.rank - 1) / (n - 1) : 0;
  const o = itemOdds(r, k.rank === 1);
  let sum = 0;
  for (const key of ITEM_KEYS) sum += o[key];
  let x = Race.rng() * sum;
  for (const key of ITEM_KEYS) { if (o[key] <= 0) continue; x -= o[key]; if (x <= 0) return key; }
  return 'dash';
}
// 物を使い切ったら 手ばなす
function itemSpent(k) {
  k.itemN--;
  if (k.itemN <= 0) { k.item = null; k.itemN = 0; k.holdT = 0; k.orbitOn = 0; }
}
// うしろに持っていた物を落とす（当てられた・落ちた）：トラップはその場に残る。ほかは なくなる
function dropHeld(k) {
  if (!k.item) return;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  if (k.item === 'trap') Items.list.push({ type: 'trap', x: k.x - fx * 1.8, y: k.y + 0.3, z: k.z - fz * 1.8, yaw: k.yaw, spd: 0, vy: 0, life: 45, owner: k, age: 0 });
  else Fx.burst(k.x - fx * 1.6, k.y + 0.5, k.z - fz * 1.6, [1, 0.8, 0.9], 8, 3);
  itemSpent(k);
}
// みつごだまを ぜんぶ消す（落ちたとき）
function clearOrbit(k) {
  for (const it of Items.list) if (it.type === 'orbit' && it.owner === k) it.dead = true;
  if (k.item === 'triple') { k.item = null; k.itemN = 0; }
  k.orbitOn = 0;
}
// まわりの玉が1つ なくなった
function orbitLost(k) {
  if (!k || k.item !== 'triple') return;
  itemSpent(k);
}
// 物が うしろから来たか（持っている物で ふせげる）
function fromBehind(k, it) {
  return (it.x - k.x) * Math.sin(k.yaw) + (it.z - k.z) * Math.cos(k.yaw) < 0.3;
}
// 飛んでくる物（玉・星・わたあめ）か
const ITEM_SHOT = { ball: 1, star: 1, candy: 1 };

const Items = {
  list: [],          // 飛んでいる物・置いた物 {type, x, y, z, yaw, spd, vy, ti, life, owner, target, a}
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
        if (k.roll <= 0) { k.roll = 0; k.item = k.rollItem; k.itemN = ITEM_COUNT[k.item] || 1; k.orbitOn = 0; if (k === Race.player) Sound.play('itemget'); }
      }
    }
    const L = this.list;
    for (let n = L.length - 1; n >= 0; n--) {
      const it = L[n];
      if (it.dead) continue;
      it.life -= dt;
      it.age = (it.age || 0) + dt;
      if (it.type === 'ball') this.moveBall(it, dt);
      else if (it.type === 'star') this.moveStar(it, dt);
      else if (it.type === 'trap') this.settle(it, dt);
      else if (it.type === 'orbit') this.moveOrbit(it, dt);
      else if (it.type === 'candy') this.moveCandy(it, dt);
      if (it.dead) continue;
      // 飛んでくる物と、わな・まわりの玉が ぶつかったら 両方消える
      if (ITEM_SHOT[it.type]) {
        for (const o of L) {
          if (o === it || o.dead || (o.type !== 'trap' && o.type !== 'orbit')) continue;
          if (o.type === 'orbit' && o.owner === it.owner) continue;
          if ((o.x - it.x) ** 2 + (o.z - it.z) ** 2 < 2.2 && Math.abs(o.y - it.y) < 2) {
            it.dead = o.dead = true;
            if (o.type === 'orbit') orbitLost(o.owner);
            Fx.burst(o.x, o.y + 0.4, o.z, o.type === 'trap' ? [0.5, 1, 0.7] : [0.6, 0.8, 1], 10, 4);
            if (o.owner === Race.player || it.owner === Race.player) Sound.play('block');
            break;
          }
        }
        if (it.dead) continue;
      }
      // カートに当たる
      for (const k of Race.karts) {
        if (k.rescue) continue;
        if (k === it.owner && (it.age < 0.6 || it.type === 'orbit')) continue;
        if (it.type === 'star' && it.target && k !== it.target && it.age < 4) continue; // ねらった相手だけ
        const dx = k.x - it.x, dy = k.y + 0.5 - it.y, dz = k.z - it.z;
        const rr = it.type === 'trap' ? 1.5 : it.type === 'candy' ? 1.7 : 1.45;
        if (dx * dx + dz * dz >= rr * rr || Math.abs(dy) >= 1.8) continue;
        it.dead = true;
        if (it.type === 'orbit') orbitLost(it.owner);
        if (k.starT > 0) { Fx.burst(it.x, it.y, it.z, [1, 1, 1], 8, 4); break; }
        // うしろに持っている物で ふせぐ
        if (k.holdT > 0 && it.type !== 'trap' && fromBehind(k, it)) {
          k.holdT = 0; itemSpent(k);
          Fx.burst(it.x, it.y, it.z, [1, 0.9, 0.6], 12, 4);
          if (k === Race.player || it.owner === Race.player) Sound.play('block');
          break;
        }
        // トゲコロは ぷにぷにトラップを トゲで わる
        if (it.type === 'trap' && k.wt.sp === 'spiky') {
          k.spd *= 0.92;
          Fx.burst(it.x, it.y + 0.4, it.z, [0.5, 1, 0.7], 14, 6);
          if (k === Race.player) Sound.play('pop');
          break;
        }
        if (it.type === 'candy') {
          // わたあめ：くるくる回らないが、前が見えにくくなる（見えにくいのは当たった人の画面だけ）
          if (k.hitCool <= 0) { k.candyT = CANDY_T; k.spd *= 0.82; k.squash = 0.85; if (k.drift) endDrift(k, false); }
          Fx.burst(it.x, it.y, it.z, [1, 0.75, 0.9], 16, 5);
          if (k === Race.player || it.owner === Race.player) Sound.play('candy');
          break;
        }
        const hit = spinOut(k, it.type === 'star' ? 1.4 : 1.1, it.owner);
        if (it.type === 'star' && hit) { k.vy = 6; k.grounded = false; }
        Fx.burst(it.x, it.y, it.z, it.type === 'trap' ? [0.5, 1, 0.7] : it.type === 'orbit' ? [0.6, 0.8, 1] : [1, 0.8, 0.5], 12, 5);
        break;
      }
      if (it.life <= 0 && !it.dead) { it.dead = true; if (it.type === 'orbit') orbitLost(it.owner); }
    }
    for (let n = L.length - 1; n >= 0; n--) if (L[n].dead) L.splice(n, 1);
  },
  // 地面にそって転がる。壁で はね返る。がけから落ちたら消える
  _g: { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null },
  _l: { d: 0, u: 0 },
  moveBall(it, dt) {
    const fx = Math.sin(it.yaw), fz = Math.cos(it.yaw);
    it.x += fx * it.spd * dt; it.z += fz * it.spd * dt;
    it.roll = (it.roll || 0) + it.spd * dt / 0.55;
    this.ground(it, dt, 0.55);
    this.walls(it, fx, fz);
  },
  // 壁：中心線から見て はみ出したら 向きを折り返す。木や塔でも はね返る
  walls(it, fx, fz) {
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
  // みつごだま：持ち主のまわりを回る
  moveOrbit(it, dt) {
    const k = it.owner;
    if (!k || k.rescue || k.item !== 'triple') { it.dead = true; return; }
    it.a += dt * 4.2;
    it.x = k.x + Math.sin(it.a) * ORBIT_R; it.z = k.z + Math.cos(it.a) * ORBIT_R; it.y = k.y + 0.55;
    it.roll = (it.roll || 0) + dt * 9;
  },
  // わたあめ：道の中心線へ少しずつ寄りながら、ふわふわ前へ。壁では はね返る
  moveCandy(it, dt) {
    it.ti = Track.nearestNear(it.x, it.z, it.ti, 10, 40);
    const p = Track.pointAt(it.ti + 10, 0);
    const want = Math.atan2(p[0] - it.x, p[2] - it.z);
    it.yaw += clamp(angDiff(it.yaw, want), -1.4 * dt, 1.4 * dt);
    const fx = Math.sin(it.yaw), fz = Math.cos(it.yaw);
    it.x += fx * it.spd * dt; it.z += fz * it.spd * dt;
    const g = Track.ground(it.x, it.z, it.y, this._g);
    const gy = g ? g.y : it.y - 1.1;
    it.y += (gy + 1.1 - it.y) * Math.min(1, dt * 6);
    this.walls(it, fx, fz);
    it.spin = (it.spin || 0) + dt * 2;
  },
};

// アイテムを使う（kartStep から。押した瞬間・持っていた物をはなした瞬間）
const _wg = { y: 0, nx: 0, ny: 1, nz: 0, surf: 0, i: 0, d: 0, onRoad: false, ramp: null };
const _wl = { d: 0, u: 0 };
function useItem(k) {
  if (!k.item || k.roll) return;
  const type = k.item;
  const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
  const me = k === Race.player;
  switch (type) {
    case 'dash': case 'dash3':
      k.boostT = Math.max(k.boostT, 1.35); k.boostK = 1;
      k.spd = Math.max(k.spd, kartTop(k) * 1.15);
      if (me) Sound.play('dash');
      break;
    case 'ball':
      Items.list.push({ type: 'ball', x: k.x + fx * 2.2, y: k.y + 0.6, z: k.z + fz * 2.2, yaw: k.yaw, spd: Math.max(k.spd + 14, 34), vy: 0, life: 7, owner: k, age: 0 });
      if (me) Sound.play('throw');
      break;
    case 'trap':
      Items.list.push({ type: 'trap', x: k.x - fx * 2.4, y: k.y + 0.3, z: k.z - fz * 2.4, yaw: k.yaw, spd: 0, vy: 0, life: 45, owner: k, age: 0 });
      if (me) Sound.play('trap');
      break;
    case 'triple': {
      if (!k.orbitOn) {
        // 1回目：3つの玉が まわりを回りはじめる（うしろや横から来た物を ふせぐ）
        k.orbitOn = 1;
        for (let n = 0; n < 3; n++) Items.list.push({ type: 'orbit', x: k.x, y: k.y + 0.55, z: k.z, yaw: 0, spd: 0, vy: 0, a: k.yaw + n * TAU / 3, life: 40, owner: k, age: 0 });
        if (me) Sound.play('triple');
        return;
      }
      // 2回目から：いちばん前にある玉を 前へ投げる
      let best = null, bd = -Infinity;
      for (const it of Items.list) {
        if (it.type !== 'orbit' || it.owner !== k || it.dead) continue;
        const d = (it.x - k.x) * fx + (it.z - k.z) * fz;
        if (d > bd) { bd = d; best = it; }
      }
      if (best) {
        best.type = 'ball'; best.x = k.x + fx * 2.2; best.z = k.z + fz * 2.2; best.y = k.y + 0.6;
        best.yaw = k.yaw; best.spd = Math.max(k.spd + 14, 34); best.vy = 0; best.life = 7; best.age = 0; best.roll = 0;
        if (me) Sound.play('throw');
      }
      break;
    }
    case 'candy':
      Items.list.push({ type: 'candy', x: k.x + fx * 2.4, y: k.y + 1.1, z: k.z + fz * 2.4, yaw: k.yaw, spd: Math.max(k.spd + 9, 30), vy: 0, life: 6, owner: k, age: 0, ti: k.ti });
      if (me) Sound.play('throw');
      break;
    case 'star': {
      // 1つ前の順位の相手をねらう（いなければ まっすぐ）
      let target = null;
      for (const o of Race.karts) if (o.rank === k.rank - 1) target = o;
      Items.list.push({ type: 'star', x: k.x + fx * 2, y: k.y + 1.4, z: k.z + fz * 2, yaw: k.yaw, spd: Math.max(k.spd + 12, 38), vy: 0, life: 9, owner: k, target, ti: k.ti, age: 0 });
      if (me) Sound.play('star');
      break;
    }
    case 'barrier':
      k.starT = 6;
      if (me) Sound.play('barrier');
      break;
    case 'rain': {
      // 自分より前の みんなの上に 雨ぐも：しばらく おそくなる（バリア中・ゴールした人は へっちゃら）
      let hitMe = false;
      for (const o of Race.karts) {
        if (o === k || o.rank >= k.rank || o.finished || o.rescue || o.starT > 0) continue;
        o.rainT = RAIN_T;
        o.spd *= 0.9;
        if (o.drift) endDrift(o, false);
        if (o === Race.player) hitMe = true;
      }
      if (me || hitMe) Sound.play('rain');
      break;
    }
    case 'warp': {
      // 少し先の道（中心線）へ ふわっと とぶ。着く所に道がなければ 近くする
      const D = Math.round(WARP_D / Track.step);
      let j = -1;
      for (let s = D; s >= D * 0.4; s -= 2) {
        const c = Track.wrap(k.ti + s);
        const g = Track.ground(Track.px[c], Track.pz[c], Track.py[c] + 1, _wg);
        if (g && g.onRoad && Math.abs(g.y - Track.py[c]) < 1.5) { j = c; break; }
      }
      if (j < 0) { k.boostT = Math.max(k.boostT, 1.0); k.boostK = 1; break; }
      Fx.burst(k.x, k.y + 0.8, k.z, [0.75, 1, 0.9], 16, 6);
      Track.local(k.x, k.z, k.ti, _wl);
      const lim = Math.max(0, Track.w[j] - 2);
      const p = Track.pointAt(j, clamp(_wl.d, -lim, lim));
      if (k.drift) endDrift(k, false);
      k.x = p[0]; k.z = p[2]; k.y = p[1] + 0.9; k.yaw = Track.yaw[j];
      k.ox = k.x; k.oy = k.y; k.oz = k.z; k.oyaw = k.yaw;
      k.grounded = false; k.vy = 1.5; k.airT = 0; k.hop = false; k.onRamp = null; k.ix = k.iz = 0;
      k.spd = Math.max(k.spd, kartTop(k) * 0.95);
      k.warpT = 1.0; k.safeI = j;
      Fx.burst(k.x, k.y + 0.8, k.z, [0.75, 1, 0.9], 16, 6);
      if (me) { Sound.play('warp'); Cam.snapNext = true; }
      break;
    }
  }
  itemSpent(k);
}

// ---- 描く ----
const BOX_GHOST = [1, 1, 1];
function inMenu() { return Game.state === 'chars' || Game.state === 'class' || Game.state === 'course'; }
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
    else if (it.type === 'orbit') {
      // 持ち主の描く位置（補ったもの）に合わせる
      const k = it.owner, p = k ? kartPos(k) : null;
      const x = p ? p[0] + Math.sin(it.a) * ORBIT_R : it.x, z = p ? p[2] + Math.cos(it.a) * ORBIT_R : it.z, y = p ? p[1] + 0.55 + Math.sin(t * 5 + it.a) * 0.12 : it.y;
      drawMesh(Models.ball3, Tt(x, y, z, 0.8, 0.8, 0.8, it.a, it.roll || 0));
    } else if (it.type === 'candy') {
      const w = 1 + Math.sin(t * 5 + it.x) * 0.08;
      drawMesh(Models.candy, Tt(it.x, it.y + Math.sin(t * 4) * 0.15, it.z, w, 2 - w, w, it.spin || 0));
    }
  }
  // カートについている物：うしろに持っている物・雨ぐも・わたあめ
  if (inMenu()) return;
  for (const k of Race.karts) {
    if (k.rescue && k.rescue.t < 0.9) continue;
    const p = kartPos(k);
    const fx = Math.sin(p[3]), fz = Math.cos(p[3]);
    if (k.holdT > 0 && k.item) {
      const sw = Math.sin(t * 9 + k.id) * 0.12;
      const x = p[0] - fx * 1.75, z = p[2] - fz * 1.75;
      if (k.item === 'ball') drawMesh(Models.ball, Tt(x, p[1] + 0.6 + sw * 0.5, z, 0.85, 0.85, 0.85, p[3], t * 3));
      else if (k.item === 'trap') drawMesh(Models.trap, Tt(x, p[1] + 0.15, z, 0.75, 0.75 + sw * 0.3, 0.75, p[3]));
      else if (k.item === 'candy') drawMesh(Models.candy, Tt(x, p[1] + 0.8 + sw * 0.5, z, 0.7, 0.7, 0.7, t));
    }
    if (k.rainT > 0) {
      const s = Math.min(1, k.rainT * 2, (RAIN_T - k.rainT) * 4 + 0.3);
      drawMesh(Models.rainCloud, Tt(p[0], p[1] + 3.1 + Math.sin(t * 3 + k.id) * 0.12, p[2], s, s, s, p[3]));
    }
    if (k.candyT > 0) {
      const s = Math.min(1, k.candyT);
      drawMesh(Models.candy, Tt(p[0] - fx * 0.2, p[1] + 1.45, p[2] - fz * 0.2, 0.75 * s, 0.5 * s, 0.75 * s, t * 0.5));
    }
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
    else if (it.type === 'orbit') continue;
    else if (it.type === 'candy') { Sprites.add(it.x, it.y, it.z, 2.2, 1, 1, 0.7, 0.85, 0.3); drawShadow(it.x, it.y, it.z, 0.8, 0.25); }
    else drawShadow(it.x, it.y, it.z, it.type === 'trap' ? 0.8 : 0.5, 0.3);
  }
  // 加速板の光
  for (const r of Track.dashes) {
    const k = (t * 2) % 1;
    const p = Track.pointAt(r.i + Math.floor(k * r.len), r.d);
    Sprites.add(p[0], p[1] + 0.08, p[2], r.hw * 1.2, 5, 1, 0.8, 0.3, 0.55 * (1 - k));
  }
  if (inMenu()) return;
  for (const k of Race.karts) {
    const p = kartPos(k);
    // 雨つぶ（見た目だけなので Math.random でよい）
    if (k.rainT > 0) {
      for (let n = 0; n < 6; n++) {
        const u = (t * 2.2 + n / 6 + k.id * 0.37) % 1;
        const a = n * 2.4 + k.id;
        Sprites.add(p[0] + Math.cos(a) * 0.9, p[1] + 2.7 - u * 2.6, p[2] + Math.sin(a) * 0.9, 0.13, 0, 0.55, 0.7, 1, 0.85 * (1 - u));
      }
      if (Math.random() < 0.02) Sprites.add(p[0], p[1] + 3.0, p[2], 3.5, 1, 0.9, 0.95, 1, 0.5); // ぴかっ
    }
    // そよかぜのはね：とんだあとの きらきら
    if (k.warpT > 0) { Fx.sparkle(p[0], p[1] + 0.8, p[2], [0.75, 1, 0.9]); Sprites.add(p[0], p[1] + 0.8, p[2], 3 * k.warpT, 1, 0.7, 1, 0.9, 0.4 * k.warpT); }
    // うしろに持っている物の光
    if (k.holdT > 0 && k.item) {
      const fx = Math.sin(p[3]), fz = Math.cos(p[3]);
      Sprites.add(p[0] - fx * 1.75, p[1] + 0.6, p[2] - fz * 1.75, 1.3, 1, 1, 0.95, 0.7, 0.25);
    }
  }
  drawCandyScreen(t);
}
// わたあめが当たった人の画面だけ：カメラのすぐ前に ふわふわを かさねる（物理には関係ない）
const _cf = [0, 0, 0], _cr = [0, 0, 0], _cu = [0, 0, 0];
const CANDY_BLOBS = [[-0.55, 0.12, 0.62], [0.5, -0.05, 0.7], [0.05, 0.3, 0.5], [-0.25, -0.28, 0.55], [0.7, 0.32, 0.45], [-0.8, -0.2, 0.5], [0.3, -0.35, 0.5]];
function drawCandyScreen(t) {
  const P = Race.player;
  if (!P || !(P.candyT > 0) || P.finished) return;
  const E = Cam.eye, Tg = Cam.target;
  _cf[0] = Tg[0] - E[0]; _cf[1] = Tg[1] - E[1]; _cf[2] = Tg[2] - E[2];
  const fl = Math.hypot(_cf[0], _cf[1], _cf[2]) || 1;
  _cf[0] /= fl; _cf[1] /= fl; _cf[2] /= fl;
  // 右 = 前 × 上、上 = 右 × 前
  _cr[0] = -_cf[2]; _cr[1] = 0; _cr[2] = _cf[0];
  const rl = Math.hypot(_cr[0], _cr[2]) || 1; _cr[0] /= rl; _cr[2] /= rl;
  _cu[0] = _cr[1] * _cf[2] - _cr[2] * _cf[1]; _cu[1] = _cr[2] * _cf[0] - _cr[0] * _cf[2]; _cu[2] = _cr[0] * _cf[1] - _cr[1] * _cf[0];
  // はじめに ぱっと広がり、おわりに うすくなる
  const a = Math.min(1, P.candyT / 1.2) * Math.min(1, (CANDY_T - P.candyT) * 6);
  const D = 1.2;
  CANDY_BLOBS.forEach(([x, y, s], n) => {
    const wx = x + Math.sin(t * 1.3 + n) * 0.04, wy = y + Math.cos(t * 1.1 + n * 2) * 0.04;
    const px = E[0] + _cf[0] * D + _cr[0] * wx + _cu[0] * wy, py = E[1] + _cf[1] * D + _cr[1] * wx + _cu[1] * wy, pz = E[2] + _cf[2] * D + _cr[2] * wx + _cu[2] * wy;
    Sprites.add(px, py, pz, s, 0, 1, 0.78 + (n % 3) * 0.06, 0.9, 0.78 * a);
  });
}
