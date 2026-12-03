// レースの進行：カートの用意・カウントダウン・周回・順位・ゴール
// 固定の時間刻み（STEP = 1/60 秒）で進める。1 ステップの順番：
//   1) 各カートの ctrl.fill で入力をうめる → 2) kartStep（物理）→ 3) カートどうし → 4) アイテム → 5) 周回と順位
// 外から合図する口：Race.setup(opts) で用意 → Race.startCountdown() でカウントダウン開始（通信対戦では両方が同じ時刻に呼ぶ）
const Race = {
  STEP: 1 / 60,
  mode: 'gp',            // gp（CPU とレース）| ta（タイムアタック：ひとり）| demo（タイトルの背景）| battle（アリーナでバトル。82_battle.js）
  cls: CLASSES[1],
  laps: 3,
  karts: [], player: null,
  state: 'idle',         // idle | ready（スタート前）| countdown | race | finish（自分はゴールした）| done
  cdT: 0,                // GO までの のこり秒
  raceT: 0,              // GO からの秒
  stepN: 0,              // 何ステップ目か（通信の入力あわせに使う）
  acc: 0,                // 時間のたまり（固定刻み用）
  alpha: 0,              // 描くときの補い（0〜1）
  seed: 1, rng: makeStateRng(1),
  net: false,            // 通信対戦中（88_net.js）。true のとき、ゴール・おしまいの決め方を「どの端末でも同じ」にする
  replaying: false,      // 巻き戻して計算しなおし中（音・粒・できごとを出さない）
  finishOrder: [],
  events: [],            // 画面に出すできごと（ラップ・ファイナルラップ など）。90_game.js が読む
  doneT: 0,

  // opts: { mode, cls, course, chars: [自分のキャラ, ...CPU], seed, playerIndex, rule（バトルのルール 0/1） }
  // 通信対戦：opts.net = { humans: 人の数 H, me: 自分の番号 }。chars の 0〜H-1 が人（netController で動く）、のこりが CPU
  setup(opts) {
    this.mode = opts.mode || 'gp';
    this.cls = CLASSES[opts.cls ?? 1];
    this.seed = opts.seed ?? ((Date.now() & 0xffffff) | 1);
    this.rng = makeStateRng(this.seed);
    this.net = !!opts.net;
    this.replaying = false;
    if (Course.id !== (opts.course ?? 0)) Course.build(opts.course ?? 0);
    this.laps = Course.def.laps || 3;
    this.karts = [];
    this.finishOrder = [];
    this.events = [];
    Items.reset();
    const chars = opts.chars;
    const pIdx = opts.playerIndex ?? (this.mode === 'demo' ? -1 : 0);
    // スタートの並び：2列でずらす。自分は うしろのほう（gp は 6 番手）
    const order = [];
    const n = this.mode === 'ta' ? 1 : chars.length;
    for (let c = 0; c < n; c++) order.push(c);
    const H = opts.net ? opts.net.humans : 0;
    if (H) {
      // 人は まとめて 5 番手あたりから（CPU がいないときは 先頭から）。だれがどこかは 種で決める（どの端末でも同じ）
      const hs = [];
      for (let h = 0; h < H; h++) hs.splice(Math.floor(this.rng() * (hs.length + 1)), 0, h);
      const base = n > H ? Math.min(4, n - H) : 0;
      order.length = 0;
      for (let c = H; c < n; c++) order.push(c);
      order.splice(base, 0, ...hs);
    } else {
      const pSlot = this.mode === 'gp' ? Math.min(5, n - 1) : 0;
      if (pIdx >= 0) { order.splice(order.indexOf(pIdx), 1); order.splice(pSlot, 0, pIdx); }
    }
    for (let slot = 0; slot < n; slot++) {
      const c = order[slot];
      const human = c < H;
      const isP = H ? c === opts.net.me : c === pIdx;
      const ctrl = human ? netController(c) : isP ? localController() : cpuController(1);
      const k = makeKart(slot, chars[c], ctrl);
      k.human = human ? c : -1;
      if (!isP && !human) setupAI(k, this.rng, this.cls);
      if (isP) this.player = k;
      if (this.mode === 'battle') { Battle.place(k, slot, n); this.karts.push(k); continue; }
      const back = 7 + slot * 4.2, side = (slot % 2 ? 1 : -1) * 2.6;
      const i = Track.wrap(-Math.round(back / Track.step));
      const p = Track.pointAt(i, side);
      k.x = p[0]; k.y = p[1]; k.z = p[2]; k.yaw = Track.yaw[i];
      k.ti = i; k.prog = -back; k.safeI = i;
      k.ox = k.x; k.oy = k.y; k.oz = k.z; k.oyaw = k.yaw;
      k.rank = slot + 1;
      this.karts.push(k);
    }
    if (pIdx < 0 && !H) this.player = null;
    if (this.mode === 'ta' && this.player) { this.player.item = 'dash'; this.player.itemN = 3; }
    if (this.mode === 'battle') Battle.init(opts);
    this.state = 'ready';
    this.cdT = 3; this.raceT = 0; this.stepN = 0; this.acc = 0; this.doneT = 0;
    Cam.snapNext = true;
  },
  startCountdown() { if (this.state === 'ready') { this.state = 'countdown'; this.cdT = 3.0; this.lastCd = 4; } },
  // デモ（タイトルの背景）はすぐ走らせる
  startNow() { this.state = 'race'; this.cdT = 0; },

  update(dt) {
    if (this.state === 'idle') return;
    this.acc += Math.min(dt, 0.25);
    let n = 0;
    while (this.acc >= this.STEP && n < 12) {
      this.fixedStep(this.STEP);
      this.acc -= this.STEP; n++;
    }
    if (n >= 12) this.acc = 0;
    this.alpha = this.acc / this.STEP;
  },

  fixedStep(dt) {
    this.stepN++;
    for (const k of this.karts) { k.ox = k.x; k.oy = k.y; k.oz = k.z; k.oyaw = k.yaw; }
    if (this.state === 'countdown') {
      this.cdT -= dt;
      const c = Math.ceil(this.cdT);
      if (c !== this.lastCd && c > 0 && c <= 3) { this.lastCd = c; Sound.play('cd'); }
      for (const k of this.karts) {
        k.ctrl.fill(k, dt);
        // スタートダッシュ：アクセルを踏みはじめた時刻を覚える
        if (k.inp.accel > 0) { if (k.accelHeldT < 0) k.accelHeldT = this.cdT; } else k.accelHeldT = -1;
        k.prevDrift = k.inp.drift; k.prevItem = k.inp.item;
      }
      if (this.cdT <= 0) {
        this.state = 'race'; this.raceT = 0;
        Sound.play('go');
        for (const k of this.karts) {
          if (k.accelHeldT < 0) continue;
          if (k.accelHeldT <= 1.05 && k.accelHeldT >= 0.2) { k.boostT = 1.0; k.boostK = 1; k.spd = 8; k.startDash = 1; if (k === this.player) Sound.play('turbo', 1.2); }
          else if (k.accelHeldT > 1.7) { k.stallT = 0.9; k.startDash = -1; }
        }
      }
      return;
    }
    // バトル：周回のかわりに ルールで進める（82_battle.js）
    if (this.mode === 'battle') { Battle.step(dt); return; }
    if (this.state === 'race' || this.state === 'finish') this.raceT += dt;
    for (const k of this.karts) k.ctrl.fill(k, dt);
    for (const k of this.karts) kartStep(k, dt);
    kartsCollide(this.karts);
    for (const k of this.karts) if (!k.rescue) Items.boxes(k);
    Items.update(dt);
    for (const k of this.karts) this.progress(k, dt);
    this.ranking();
    if (!this.player && this.state === 'race' && this.karts.every((k) => k.finished)) this.state = 'done';
    if (this.net) {
      // 通信対戦：人（CPU に代わった人はのぞく）がみんなゴールしたら、CPU を 8 秒まって おしまい
      if (this.state === 'race' && this.karts.every((k) => k.human < 0 || k.dropped || k.finished)) {
        this.doneT += dt;
        if (this.karts.every((k) => k.finished) || this.doneT > 8) this.finishAll();
      }
      return;
    }
    if (this.state === 'finish' || this.state === 'done') {
      this.doneT += dt;
      // みんなゴールしたか、12 秒たったら おしまい
      const all = this.karts.every((k) => k.finished);
      if (this.state === 'finish' && (all || this.doneT > 12)) this.finishAll();
    }
  },

  progress(k, dt) {
    const prev = k.ti;
    k.ti = Track.nearestNear(k.x, k.z, k.ti, 25, 230);
    let ds = k.ti - prev;
    const N = Track.N;
    if (ds > N / 2) ds -= N;
    if (ds < -N / 2) ds += N;
    if (Math.abs(ds) < 240) k.prog += ds * Track.step;
    // 逆走：進む向きが道と反対
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    const dot = fx * Track.tx[k.ti] + fz * Track.tz[k.ti];
    if (dot < -0.35 && Math.abs(k.spd) > 3 && !k.spinT && !k.rescue) k.wrongT += dt; else k.wrongT = Math.max(0, k.wrongT - dt * 2);
    // 周回
    if (!k.finished && k.prog >= k.lap * Track.L) {
      const t = this.raceT;
      k.lapTimes.push(t - k.lapStart);
      k.lapStart = t;
      if (k.lap >= this.laps) {
        k.finished = true; k.finishT = t;
        this.finishOrder.push(k);
        // 通信対戦：ゴールした人は どの端末でも同じフレームで CPU に代わる
        if (this.net && k.human >= 0 && k.ctrl.kind !== 'cpu') { k.ctrl = cpuController(1); setupAI(k, this.rng, this.cls); k.ai.speedK = 0.95; }
        if (k === this.player) this.playerFinished();
      } else {
        k.lap++;
        if (k === this.player && !this.replaying) {
          if (k.lap === this.laps) { this.events.push({ kind: 'final', t: 0 }); Sound.play('final'); Music.setStyle({ bpm: 168, key: 1 }); }
          else { this.events.push({ kind: 'lap', t: 0 }); Sound.play('lap'); }
        }
      }
    }
  },
  ranking() {
    const arr = this.karts.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishT - b.finishT;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.prog - a.prog;
    });
    arr.forEach((k, i) => { k.rank = i + 1; });
    // 追い上げ：自分との差で CPU の速さを少しだけ変える
    // 通信対戦では「まだ走っている人のうち いちばん前の人」とくらべる（どの端末でも同じになるように）
    let P = this.player;
    if (this.net) {
      P = null;
      for (const k of this.karts) if (k.human >= 0 && !k.dropped && !k.finished && (!P || k.prog > P.prog)) P = k;
    }
    for (const k of this.karts) {
      if (!k.ai) continue;
      if (!P || P.finished) { k.ai.rubber = 1; continue; }
      const gap = k.prog - P.prog;
      k.ai.rubber = gap > 0 ? 1 - clamp(gap / 260, 0, 1) * 0.06 : 1 + clamp(-gap / 220, 0, 1) * 0.07;
    }
  },
  playerFinished() {
    const P = this.player;
    if (this.net) {
      if (this.replaying) return;
      this.events.push({ kind: 'goal', t: 0 });
      Sound.play(P.rank <= 3 ? 'goal' : 'lose');
      Music.setStyle({ bpm: 120, key: 0 });
      return;
    }
    this.state = 'finish';
    this.doneT = 0;
    // ゴールしたら CPU が運転を代わる
    P.ctrl = cpuController(1);
    setupAI(P, this.rng, this.cls);
    P.ai.speedK = 0.95;
    this.events.push({ kind: 'goal', t: 0 });
    Sound.play(P.rank <= 3 || this.mode === 'ta' ? 'goal' : 'lose');
    Music.setStyle({ bpm: 120, key: 0 });
  },
  // まだゴールしていないカートは、いまの進みぐあいから 着く時間を見つもる
  finishAll() {
    const rest = this.karts.filter((k) => !k.finished).sort((a, b) => b.prog - a.prog);
    for (const k of rest) {
      const left = this.laps * Track.L - k.prog;
      k.finishT = this.raceT + left / Math.max(10, this.cls.top * 0.85);
      k.finished = true; k.estimated = true;
      this.finishOrder.push(k);
    }
    this.ranking();
    this.state = 'done';
  },
};

// ---- スナップショット（通信対戦の巻き戻し・再同期に使う）----
// 物理に関わる状態だけを、カートの番号（Race.karts の添字 = k.id）で表した ただのデータにする（JSON にしてそのまま送れる）
// 見た目だけの値（傾き・車輪の回転・火花の間隔）と、変わらない物（キャラ・重さ）は入れない
const KART_SNAP_SKIP = new Set(['ch', 'wt', 'pitch', 'roll3', 'visYaw', 'wheelA', 'sparkT']);
// 種つき乱数（makeRng と同じ計算）。いまの状態 f.s を読み書きできる
function makeStateRng(seed) {
  const f = () => {
    f.s = (f.s + 0x6d2b79f5) >>> 0;
    let t = f.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.s = seed >>> 0;
  return f;
}
function snapKart(k) {
  const o = {};
  for (const key in k) {
    if (KART_SNAP_SKIP.has(key)) continue;
    const v = k[key];
    if (key === 'ctrl') o.ctrl = v.kind === 'net' ? v.h : v.kind === 'local' ? -2 : -1;
    else if (key === 'onRamp') o.onRamp = v === null || v === 'air' ? v : Track.ramps.indexOf(v);
    else if (v && typeof v === 'object') o[key] = Array.isArray(v) ? v.slice() : Object.assign({}, v);
    else o[key] = v;
  }
  return o;
}
function loadKart(k, o) {
  for (const key of Object.keys(k)) if (!KART_SNAP_SKIP.has(key) && !(key in o)) delete k[key];
  for (const key in o) {
    const v = o[key];
    if (key === 'ctrl') {
      if (v >= 0) k.ctrl = k.ctrl.kind === 'net' && k.ctrl.h === v ? k.ctrl : netController(v);
      else if (v === -2) k.ctrl = k.ctrl.kind === 'local' ? k.ctrl : localController();
      else k.ctrl = k.ctrl.kind === 'cpu' ? k.ctrl : cpuController(1);
    } else if (key === 'onRamp') k.onRamp = v === null || v === 'air' ? v : Track.ramps[v];
    else if (v && typeof v === 'object') k[key] = Array.isArray(v) ? v.slice() : Object.assign({}, v);
    else k[key] = v;
  }
}
Object.assign(Race, {
  // いまの状態をまるごと保存（Race の進み・乱数・全カート・飛んでいる物・くじ箱）
  save() {
    const K = this.karts;
    return {
      stepN: this.stepN, state: this.state, cdT: this.cdT, lastCd: this.lastCd, raceT: this.raceT, doneT: this.doneT,
      rng: this.rng.s,
      finish: this.finishOrder.map((k) => k.id),
      karts: K.map(snapKart),
      items: Items.list.map((it) => Object.assign({}, it, { owner: it.owner ? it.owner.id : -1, target: it.target ? it.target.id : -1 })),
      boxes: Track.boxes.map((b) => [b.gone, b.t]),
      battle: this.mode === 'battle' ? Battle.save() : null,
    };
  },
  // 保存した状態にもどす（カートの物は 作りなおさず 中身だけ入れかえる。描くための前の位置もそろう）
  load(s) {
    const K = this.karts;
    this.stepN = s.stepN; this.state = s.state; this.cdT = s.cdT; this.lastCd = s.lastCd; this.raceT = s.raceT; this.doneT = s.doneT;
    this.rng.s = s.rng >>> 0;
    this.finishOrder = s.finish.map((i) => K[i]);
    s.karts.forEach((o, i) => loadKart(K[i], o));
    Items.list.length = 0;
    for (const o of s.items) Items.list.push(Object.assign({}, o, { owner: K[o.owner] || null, target: o.target >= 0 ? K[o.target] : null }));
    s.boxes.forEach((b, i) => { if (Track.boxes[i]) { Track.boxes[i].gone = b[0]; Track.boxes[i].t = b[1]; } });
    if (s.battle) Battle.load(s.battle);
  },
  // 状態のハッシュ（ずれの検出用。小数はビットのまま混ぜる）
  hashOf(s) {
    let h = 0x811c9dc5 ^ s.stepN;
    const mix = (v) => { _hf[0] = v; h = Math.imul(h ^ _hu[0], 16777619); h = Math.imul(h ^ _hu[1], 16777619); };
    mix(s.rng); mix(s.raceT); mix(s.cdT);
    for (const k of s.karts) {
      mix(k.x); mix(k.y); mix(k.z); mix(k.yaw); mix(k.spd); mix(k.vy); mix(k.ix); mix(k.iz); mix(k.prog); mix(k.lap);
      mix(k.spinT); mix(k.boostT); mix(k.driftT); mix(ITEM_KEYS.indexOf(k.item)); mix(k.roll); mix(k.rank); mix(k.ctrl);
    }
    mix(s.items.length);
    for (const it of s.items) { mix(it.x); mix(it.y); mix(it.z); mix(it.life); }
    for (const b of s.boxes) mix(b[0]);
    // バトル：ふうせん・かけら・脱落と、とび散った かけら
    if (s.battle) {
      for (const k of s.karts) { mix(k.bal); mix(k.kira); mix(k.bOut); }
      Battle.hashVals(s.battle, mix);
    }
    return h >>> 0;
  },
});
const _hf = new Float64Array(1), _hu = new Uint32Array(_hf.buffer);

// デバッグ・自動テスト用：CPU だけで速く走らせる（画面は描かない）
function simulate(seconds) {
  const n = Math.round(seconds / Race.STEP);
  for (let i = 0; i < n; i++) {
    Race.fixedStep(Race.STEP);
    if (Race.state === 'done') break;
  }
}
