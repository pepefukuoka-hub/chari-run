// バトル（Race.mode === 'battle'）：アリーナで アイテムを ぶつけあう。ルールは 2 つ
//   0「ふうせん まもり」：みんな ふうせん 3 こ。当てられる・雲海に落ちると 1 こ われる。0 こで おうえん席へ。のこった 1 人の勝ち
//                         （時間ぎれのときは ふうせんが多い人の勝ち）
//   1「ほしのかけら あつめ」：空から ふってくる かけらを 拾う。当てられると 半分（5 こまで）が とび散る（落ちると なくなる）。時間ぎれで 多い人の勝ち
// 状態はすべて Race と各カートの ただの値（k.bal / k.kira / k.bOut …）と Battle の値にある。
// Race.save / Race.load（80_race.js）が Battle.save / Battle.load も呼ぶので、通信対戦の巻き戻しでも そろう
// 乱数は Race.rng だけ。音・粒・画面の できごとは Race.replaying 中は出さない
const BATTLE_RULES = [
  { id: 'fusen', name: 'ふうせん まもり', short: 'ふうせん 3こ。ぜんぶ われたら おうえん席へ。さいごまで のこれ！', time: 150, bal: 3 },
  { id: 'kira', name: 'ほしのかけら あつめ', short: 'ふってくる かけらを あつめよう。当てられると とび散るよ', time: 120 },
];
const KIRA = { field: 12, max: 26, every: 1.1, grab: 2.6 };

const Battle = {
  rule: 0,
  timeLeft: 0,
  over: 0,          // 1 = 決着した
  overT: 0,         // 決着してからの秒
  frags: [],        // ほしのかけら { x, y, z, vx, vy, vz, t, own }
  spawnT: 0,
  outN: 0,          // 脱落した人数
  winner: -1,       // 勝った人（ひとりのとき。ひきわけは -2）
  _prevSpin: [],    // ステップの中だけで使う（保存しない）

  get def() { return BATTLE_RULES[this.rule]; },

  // Race.setup から：カートを ならべる
  place(k, slot, n) {
    const [x, y, z, yaw] = Arena.spawnPos(slot, n);
    k.x = x; k.y = y; k.z = z; k.yaw = yaw;
    const i = Track.nearestBrute(x, z);
    k.ti = i; k.safeI = i; k.prog = 0;
    k.ox = k.x; k.oy = k.y; k.oz = k.z; k.oyaw = k.yaw;
    k.rank = slot + 1;
  },
  // Race.setup のさいごに
  init(opts) {
    this.rule = opts.rule === 1 ? 1 : 0;
    this.timeLeft = this.def.time;
    this.over = 0; this.overT = 0; this.outN = 0; this.winner = -1;
    this.frags = []; this.spawnT = 0;
    for (const k of Race.karts) {
      k.bal = this.rule === 0 ? this.def.bal : 0;
      k.kira = 0; k.bOut = 0; k.bOutT = 0; k.bRes = 0; k.bPlace = 0; k.bHitN = 0;
      if (k.ai) battleAiInit(k);
    }
    // かけら：はじめに少し まいておく
    if (this.rule === 1) for (let i = 0; i < 8; i++) this.spawnFrag(true);
    this.ranking();
  },

  // 1 ステップ（Race.fixedStep から。カウントダウンが おわったあと）
  step(dt) {
    const R = Race, K = R.karts;
    if (R.state === 'race') {
      R.raceT += dt;
      this.timeLeft = Math.max(0, this.timeLeft - dt);
    }
    // 入力：脱落した人も 入力だけは読む（通信の入力の あわせのため）。CPU はバトル用の頭で
    for (const k of K) {
      if (k.ctrl.kind === 'cpu') { if (!k.bOut) battleAiFill(k, dt); }
      else k.ctrl.fill(k, dt);
    }
    const act = [];
    for (const k of K) if (!k.bOut) act.push(k);
    const ps = this._prevSpin;
    for (const k of act) ps[k.id] = k.spinT;
    for (const k of act) kartStep(k, dt);
    kartsCollide(act);
    for (const k of act) if (!k.rescue) Items.boxes(k);
    // くじの中身はバトル用の出やすさで 引きなおす（くじ箱にふれた そのステップだけ。roll がちょうど ROLL_T）
    for (const k of act) if (k.roll === ROLL_T) k.rollItem = battleDrawItem(k);
    Items.update(dt);
    // 当てられた（スピンが はじまった）・落ちた
    for (const k of act) {
      if (k.spinT > ps[k.id] + 1e-4) this.onHit(k, false);
      const res = k.rescue ? 1 : 0;
      if (res && !k.bRes) this.onHit(k, true);
      k.bRes = res;
    }
    if (this.rule === 1) this.updateFrags(dt, act);
    this.ranking();
    // 決着
    if (!this.over && R.state === 'race') {
      const alive = act.length;
      if ((this.rule === 0 && alive <= 1) || this.timeLeft <= 0) this.finish();
    }
    if (this.over) {
      this.overT += dt;
      // 3 秒たったら おしまい（90_game.js が けっかへ）
      if (this.overT > 3 && R.state !== 'done') { R.state = 'done'; for (const k of K) k.finished = true; }
    }
  },

  // 当てられた（fall: 雲海に落ちた）
  onHit(k, fall) {
    if (this.over || Race.state !== 'race') return;
    k.bHitN++;
    const me = k === Race.player && !Race.replaying;
    if (this.rule === 0) {
      k.bal = Math.max(0, k.bal - 1);
      if (!Race.replaying) {
        Fx.burst(k.x, k.y + 2.4, k.z, hexToRgb(k.ch.ui), 16, 6);
        if (me) Sound.play('hit');
        Race.events.push({ kind: 'bpop', k: k.id, n: k.bal });
      }
      if (k.bal <= 0) this.eliminate(k);
    } else {
      const lose = Math.min(k.kira, 5, Math.max(1, Math.ceil(k.kira / 2)));
      if (lose <= 0) return;
      k.kira -= lose;
      if (!fall) {
        // まわりに とび散る（すぐには 拾えない）
        const a0 = Race.rng() * TAU;
        for (let i = 0; i < lose; i++) {
          const a = a0 + i * TAU / lose, s = 5 + Race.rng() * 4;
          this.frags.push({ x: k.x, y: k.y + 1.2, z: k.z, vx: Math.cos(a) * s, vy: 7 + Race.rng() * 3, vz: Math.sin(a) * s, t: 0, own: k.id });
        }
      }
      if (!Race.replaying) { if (me) Sound.play('hit'); Race.events.push({ kind: 'bdrop', k: k.id, n: lose }); }
    }
  },
  // 脱落：おうえん席へ
  eliminate(k) {
    k.bOut = 1; k.bOutT = Race.raceT; this.outN++;
    k.rescue = null; k.spd = 0; k.vy = 0; k.ix = k.iz = 0; k.boostT = 0; k.starT = 0; k.spinT = 0; k.drift = 0;
    k.item = null; k.itemN = 0; k.roll = 0;
    const [x, y, z, yaw] = Arena.standPos(this.outN - 1);
    k.x = x; k.y = y; k.z = z; k.yaw = yaw; k.grounded = true;
    k.ox = x; k.oy = y; k.oz = z; k.oyaw = yaw;
    if (!Race.replaying) Race.events.push({ kind: 'bout', k: k.id });
  },
  finish() {
    this.over = 1; this.overT = 0;
    // 勝った人：いちばん上の順位（同じ数が ほかにもいれば ひきわけ）
    const top = Race.karts.filter((k) => k.bPlace === 1);
    this.winner = top.length === 1 ? top[0].id : -2;
    if (!Race.replaying) Race.events.push({ kind: 'bend', k: this.winner });
  },

  // ---- ほしのかけら ----
  spawnFrag(now) {
    const N = Arena.nav;
    if (!N || !N.n) return;
    const i = Math.floor(Race.rng() * N.n);
    const x = N.X[i] + (Race.rng() - 0.5) * 3, z = N.Z[i] + (Race.rng() - 0.5) * 3;
    const y = (arenaH(x, z) ?? N.Y[i]) + (now ? 0.6 : 14);
    this.frags.push({ x, y, z, vx: 0, vy: now ? 0 : -0.5, vz: 0, t: 0, own: -1 });
  },
  updateFrags(dt, act) {
    const F = this.frags;
    if (Race.state === 'race') {
      this.spawnT += dt;
      if (this.spawnT > KIRA.every) {
        this.spawnT = 0;
        if (F.length < KIRA.field) this.spawnFrag(false);
      }
    }
    for (let n = F.length - 1; n >= 0; n--) {
      const f = F[n];
      f.t += dt;
      // 動く（重力・地面ではねる）
      if (f.vy !== 0 || f.vx !== 0 || f.vz !== 0) {
        f.vy -= KART.G * 0.6 * dt;
        if (f.vy < -14) f.vy = -14;
        const nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
        const h = arenaH(nx, nz);
        // 高い段差には 当たって止まる
        if (h !== null && h > f.y - 0.2 + 0.6) { f.vx *= -0.3; f.vz *= -0.3; }
        else { f.x = nx; f.z = nz; }
        f.y += f.vy * dt;
        const g = arenaH(f.x, f.z);
        if (g !== null && f.y <= g + 0.6 && f.y > g - 1.5 && f.vy <= 0) {
          f.y = g + 0.6;
          if (f.vy < -4) { f.vy = -f.vy * 0.35; f.vx *= 0.6; f.vz *= 0.6; }
          else { f.vy = 0; f.vx *= 0.5; f.vz *= 0.5; if (Math.abs(f.vx) + Math.abs(f.vz) < 0.3) f.vx = f.vz = 0; }
        }
        if (f.y < Track.minY - 12) { F.splice(n, 1); continue; }
        // かべ・さく・柱の中に入らない（カートが とれなくなるので 外へ おし出す）
        for (const c of Track.colliders) {
          const ex = f.x - c.x, ez = f.z - c.z, rr = c.r + 0.9;
          if (ex * ex + ez * ez < rr * rr && f.y > c.y - 1 && f.y < c.y + c.h + 0.6) { const d = Math.hypot(ex, ez) || 1; f.x = c.x + ex / d * rr; f.z = c.z + ez / d * rr; }
        }
      } else {
        // 床がなくなっていたら（ありえないが念のため）落とす
        if (arenaH(f.x, f.z) === null) f.vy = -0.01;
      }
      // 拾う
      if (f.t < 0.45 || Race.state !== 'race') continue;
      for (const k of act) {
        if (k.rescue || (f.own === k.id && f.t < 1.2)) continue;
        const dx = k.x - f.x, dz = k.z - f.z, dy = k.y + 0.6 - f.y;
        if (dx * dx + dz * dz < KIRA.grab * KIRA.grab && Math.abs(dy) < 2) {
          k.kira++;
          F.splice(n, 1);
          if (!Race.replaying) {
            if (k === Race.player) Sound.play('itembox', 0.7);
            Fx.burst(f.x, f.y, f.z, [1, 0.9, 0.5], 6, 3);
          }
          break;
        }
      }
    }
    if (F.length > KIRA.max) F.splice(0, F.length - KIRA.max);
  },

  // 順位：ふうせん（脱落した人は あとで脱落したほうが上）／かけらの数。同じ数は 同じ表示順位（bPlace）
  ranking() {
    const K = Race.karts;
    const score = (k) => this.rule === 0 ? (k.bOut ? -1000 + k.bOutT : k.bal * 1000) : k.kira;
    const arr = K.slice().sort((a, b) => (score(b) - score(a)) || (a.id - b.id));
    arr.forEach((k, i) => {
      k.rank = i + 1;
      k.bPlace = i > 0 && score(arr[i - 1]) === score(k) ? arr[i - 1].bPlace : i + 1;
    });
  },

  // ---- 保存（通信対戦の巻き戻し用）----
  save() {
    return {
      rule: this.rule, timeLeft: this.timeLeft, over: this.over, overT: this.overT, spawnT: this.spawnT, outN: this.outN, winner: this.winner,
      frags: this.frags.map((f) => Object.assign({}, f)),
    };
  },
  load(s) {
    this.rule = s.rule; this.timeLeft = s.timeLeft; this.over = s.over; this.overT = s.overT; this.spawnT = s.spawnT; this.outN = s.outN; this.winner = s.winner;
    this.frags = s.frags.map((f) => Object.assign({}, f));
  },
  // ハッシュに まぜる値
  hashVals(s, mix) {
    mix(s.timeLeft); mix(s.outN); mix(s.frags.length);
    for (const f of s.frags) { mix(f.x); mix(f.y); mix(f.z); }
  },
};
// バトルの くじ：ころころ玉が いちばん出やすい。下の順位ほど ねらいぼし・バリアが出やすい（r: 0 = 1位、1 = 最下位）
// 道にそって進む「そよかぜの はね」と、順位で決まる「ざあざあぐも」は バトルでは出さない
const BATTLE_ITEMS = ['dash', 'dash3', 'ball', 'triple', 'trap', 'candy', 'star', 'barrier'];
function battleDrawItem(k) {
  const n = Race.karts.length, r = n > 1 ? (k.rank - 1) / (n - 1) : 0;
  const o = {
    dash: 0.08, dash3: 0.04 * r, ball: 0.34 - 0.08 * r, triple: 0.08 + 0.06 * r, trap: 0.16 - 0.05 * r,
    candy: 0.06, star: k.rank === 1 ? 0 : 0.07 + 0.1 * r, barrier: 0.07 + 0.08 * r,
  };
  let sum = 0;
  for (const key of BATTLE_ITEMS) sum += o[key];
  let x = Race.rng() * sum;
  for (const key of BATTLE_ITEMS) { if (o[key] <= 0) continue; x -= o[key]; if (x <= 0) return key; }
  return 'ball';
}
// '#ff9a4a' → [r, g, b]（0〜1）
function hexToRgb(s) { const v = parseInt(s.slice(1), 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; }
