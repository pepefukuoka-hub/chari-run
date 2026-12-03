// ゲーム全体の進行（タイトル → キャラ選び → 難しさ → コース → スタート → レース → 結果）・画面の文字・メインループ
const hud = hudCanvas.getContext('2d');

// ---------------- セーブ（kart-save）----------------
// { v:1, courses: { [id]: { taTotal, taLap, gp: { [cls]: 一番よい順位 } } }, last: { char, cls } }
const Save = {
  KEY: 'kart-save',
  data: { v: 1, courses: {}, last: { char: 0, cls: 1 } },
  load() {
    let d = null;
    try { d = JSON.parse(store.getItem(this.KEY) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object' || !d.courses) d = { v: 1, courses: {}, last: { char: 0, cls: 1 } };
    if (!d.last) d.last = { char: 0, cls: 1 };
    this.data = d;
  },
  write() { try { store.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { /* 保存できなくても遊べる */ } },
  course(id) {
    const c = this.data.courses;
    if (!c[id]) c[id] = { taTotal: 0, taLap: 0, gp: {} };
    if (!c[id].gp) c[id].gp = {};
    return c[id];
  },
};
Save.load();

const Game = {
  state: 'title',   // title | settings | chars | class | course | intro | race | pause | results | cupEnd | net（通信対戦のへや。88_net.js の HTML 画面）| bRule / bArena（バトルのルール・アリーナ選び。89_battle_ui.js）
  time: 0, stT: 0,
  mode: 'gp',       // gp | ta | net | battle
  char: Save.data.last.char || 0,
  cls: Save.data.last.cls ?? 1,
  course: 0,
  courseSel: 0,     // コース選びのカーソル（COURSE_LIST の番号。グランプリでは最後が「カップ」）
  cup: null,        // カップ（4 レースの合計ポイント）：{ idx, list, pts: キャラごとの合計, gain: 前のレースの点, scored }
  sel: 0,           // メニューの選択
  msg: [],          // 画面のまん中に出す文字 {text, t, col}
  newRecord: null,
  demoT: 0, demoK: 0,
  fps: 60, cpuMs: 0,
};
function setState(s) {
  Game.state = s; Game.stT = 0; Game.sel = 0; menuRects.length = 0;
  if (s === 'title' || s === 'chars' || s === 'course') BgmTrack.stop(); // 曲ファイルはレースの間だけ
}
function showMsg(text, dur = 1.6, col = '#fff') { Game.msg.push({ text, t: 0, dur, col }); }

// ---------------- タイトルの背景：CPU だけのレース ----------------
function startDemo() {
  Ghost.stop(); Confetti.clear();
  const chars = [0, 1, 2, 3, 4, 5, 6, 7];
  if (COURSES[Game.course] && COURSES[Game.course].arena) Game.course = COURSE_LIST[0]; // バトルのアリーナでは レースのデモをしない
  Race.setup({ mode: 'demo', cls: 1, course: Game.course, chars, seed: 12345 + Math.floor(Math.random() * 1000) });
  Race.startNow();
  Game.demoT = 0; Game.demoK = 0;
  Music.setStyle({ bpm: 132, key: -2 });
}
// ほんとうのレースを始める
function startRace() {
  if (Game.mode === 'battle') { startBattle(); return; } // バトル（89_battle_ui.js）
  Save.data.last.char = Game.char; Save.data.last.cls = Game.cls; Save.write();
  if (Game.cup) Game.course = Game.cup.list[Game.cup.idx];
  const chars = [Game.char];
  for (let c = 0; c < CHARS.length; c++) if (c !== Game.char) chars.push(c);
  Race.setup({ mode: Game.mode, cls: Game.mode === 'ta' ? 2 : Game.cls, course: Game.course, chars, playerIndex: 0 });
  Game.newRecord = null; Game.ghostSaved = false;
  Ghost.start(Game.course);
  Confetti.clear(); Skids.clear();
  resetRaceHud();
  setState('intro');
  Music.setStyle({ bpm: 150, key: 0 });
  if (COURSE_BGM[Game.course]) BgmTrack.play(COURSE_BGM[Game.course]); else BgmTrack.stop();
}

// ---------------- メニュー ----------------
const menuRects = [];
const onOff = (b) => (b ? 'ON' : 'OFF');
const MENUS = {
  title: [
    { id: 'gp', label: () => 'グランプリ' },
    { id: 'ta', label: () => 'タイムアタック' },
    { id: 'net', label: () => 'ともだちと たいせん' },
    { id: 'battle', label: () => 'バトル' },
    { id: 'settings', label: () => 'せってい' },
  ],
  settings: [
    { id: 'bgm', label: () => 'BGM：' + onOff(Sound.bgmOn) },
    { id: 'sfx', label: () => 'こうかおん：' + onOff(Sound.sfxOn) },
    { id: 'auto', label: () => 'じどうアクセル（スマホ）：' + onOff(Input.autoAccel) },
    { id: 'quality', label: () => 'がしつ：' + Perf.label() },
    { id: 'back', label: () => 'もどる' },
  ],
  pause: [
    { id: 'resume', label: () => 'つづける' },
    { id: 'retry', label: () => 'さいしょから' },
    { id: 'quit', label: () => 'タイトルへ' },
  ],
  // 通信対戦：レースは止められないので「つづける」と「ぬける」だけ
  netPause: [
    { id: 'resume', label: () => 'つづける' },
    { id: 'quit', label: () => 'たいせんを やめる' },
  ],
  netResultsHost: [
    { id: 'again', label: () => 'もういちど' },
    { id: 'lobby', label: () => 'へやへ もどる' },
    { id: 'quit', label: () => 'やめる' },
  ],
  netResultsGuest: [
    { id: 'lobby', label: () => 'へやへ もどる' },
    { id: 'quit', label: () => 'やめる' },
  ],
  netResultsAlone: [
    { id: 'quit', label: () => 'タイトルへ' },
  ],
  results: [
    { id: 'retry', label: () => 'もういちど' },
    { id: 'chars', label: () => 'キャラをえらぶ' },
    { id: 'title', label: () => 'タイトルへ' },
  ],
  cupResults: [
    { id: 'cupnext', label: () => (Game.cup && Game.cup.idx < Game.cup.list.length - 1 ? 'つぎのレースへ' : 'カップのけっかへ') },
    { id: 'title', label: () => 'タイトルへ' },
  ],
  cupEnd: [
    { id: 'cupagain', label: () => 'もういちど カップ' },
    { id: 'title', label: () => 'タイトルへ' },
  ],
};

// ---------------- コース選びとカップ ----------------
// コースの並び（COURSES の id）。グランプリでは この下に「カップ」が 1 行つく
const COURSE_LIST = [0, 1, 2, 3];
const CUP = { name: 'そらの カップ', list: [0, 1, 2, 3], pts: [10, 8, 6, 5, 4, 3, 2, 1] };
function courseRows() { return Game.mode === 'gp' ? COURSE_LIST.length + 1 : COURSE_LIST.length; }
function isCupRow(r) { return Game.mode === 'gp' && r === COURSE_LIST.length; }
function startCup() {
  Game.cup = { idx: 0, list: CUP.list.slice(), pts: CHARS.map(() => 0), gain: CHARS.map(() => 0), scored: -1 };
  startRace();
}
// レースが終わったら カップの点を足す（1 レースに 1 回だけ）
function scoreCup() {
  const c = Game.cup;
  if (!c || c.scored === c.idx) return;
  c.scored = c.idx;
  c.gain = CHARS.map(() => 0);
  for (const k of Race.karts) { const p = CUP.pts[k.rank - 1] || 0; c.pts[k.charId] += p; c.gain[k.charId] = p; }
  if (c.idx === c.list.length - 1) {
    const r = cupStanding().indexOf(Game.char) + 1;
    if (!Save.data.cup) Save.data.cup = {};
    const b = Save.data.cup[Game.cls];
    if (!b || r < b) { Save.data.cup[Game.cls] = r; Save.write(); }
  }
}
// カップの順位（キャラの番号の並び。点が同じなら 最後のレースの順位が上の方）
function cupStanding() {
  const c = Game.cup, last = {};
  for (const k of Race.karts) last[k.charId] = k.rank;
  return Race.karts.map((k) => k.charId).sort((a, b) => (c.pts[b] - c.pts[a]) || ((last[a] || 9) - (last[b] || 9)));
}
// 上下・決定・タップ。決めた項目の id を返す
function menuInput(items) {
  const n = items.length;
  if (Input.upP) { Game.sel = (Game.sel + n - 1) % n; Sound.play('cursor'); }
  if (Input.downP) { Game.sel = (Game.sel + 1) % n; Sound.play('cursor'); }
  if (Input.tapP) {
    for (const r of menuRects) {
      if (Input.tapX >= r.x && Input.tapX <= r.x + r.w && Input.tapY >= r.y && Input.tapY <= r.y + r.h) { Game.sel = r.i; Sound.play('select'); return items[r.i].id; }
    }
  }
  if (Input.okP) { Sound.play('select'); return items[Game.sel].id; }
  return null;
}

// ---------------- 進行 ----------------
function update(dt) {
  Game.time += dt; Game.stT += dt;
  Input.playing = Game.state === 'race' || Game.state === 'intro';
  for (const m of Game.msg) m.t += dt;
  Game.msg = Game.msg.filter((m) => m.t < m.dur);
  const S = Game.state;
  if (S === 'title') {
    const id = menuInput(MENUS.title);
    if (id === 'gp' || id === 'ta') { Game.mode = id; setState('chars'); Game.sel = Game.char; }
    else if (id === 'net') { setState('net'); NetUI.show('home'); }
    else if (id === 'battle') openBattleMenu();
    else if (id === 'settings') setState('settings');
  } else if (S === 'settings') {
    const id = menuInput(MENUS.settings);
    if (id === 'bgm') Sound.setBgm(!Sound.bgmOn);
    else if (id === 'sfx') Sound.setSfx(!Sound.sfxOn);
    else if (id === 'auto') setAutoAccel(!Input.autoAccel);
    else if (id === 'quality') Perf.cycle();
    else if (id === 'back' || Input.backP) { setState('title'); Game.sel = 4; }
  } else if (S === 'chars') updateChars();
  else if (S === 'bRule' || S === 'bArena') updateBattleSel(S, dt);
  else if (S === 'class') {
    const n = CLASSES.length;
    if (Input.upP || Input.leftP) { Game.cls = (Game.cls + n - 1) % n; Sound.play('cursor'); }
    if (Input.downP || Input.rightP) { Game.cls = (Game.cls + 1) % n; Sound.play('cursor'); }
    let ok = Input.okP;
    if (Input.tapP) for (const r of menuRects) if (hitRect(r)) { if (Game.cls === r.i) ok = true; else { Game.cls = r.i; Sound.play('cursor'); } }
    if (ok) { Sound.play('select'); setState('course'); }
    if (Input.backP) { setState('chars'); Game.sel = Game.char; }
  } else if (S === 'course') {
    const n = courseRows();
    let c = Math.min(Game.courseSel, n - 1);
    if (Input.upP) c = (c + n - 1) % n;
    if (Input.downP) c = (c + 1) % n;
    let ok = Input.okP;
    if (Input.tapP) for (const r of menuRects) if (r.i >= 0 && hitRect(r)) { if (r.i === c) ok = true; else c = r.i; }
    if (c !== Game.courseSel) { Game.courseSel = c; Game.selT = 0; Sound.play('cursor'); }
    // カーソルが止まったら、そのコースを うしろに出す（作りなおしは少し重いので すぐにはしない）
    Game.selT = (Game.selT || 0) + dt;
    const want = isCupRow(c) ? CUP.list[0] : COURSE_LIST[c];
    if (Game.selT > 0.35 && Course.id !== want) { Game.course = want; startDemo(); }
    if (ok) {
      Sound.play('select');
      if (isCupRow(c)) startCup();
      else { Game.cup = null; Game.course = COURSE_LIST[c]; startRace(); }
    }
    if (Input.backP) { setState(Game.mode === 'gp' ? 'class' : 'chars'); Game.sel = Game.char; }
  } else if (S === 'intro') {
    // 通信対戦：まわりこみも レースの時間（cdT）で決まる。とばせない
    if (Race.net) { if (Race.state !== 'countdown' || Race.cdT <= 3) setState('race'); return; }
    // コース紹介（カメラがコースを飛ぶ。55_camera.js）。タップ・決定で とばせる
    if ((Input.okP || Input.tapP || Input.driftP) && Game.stT > 0.3) Game.stT = 99;
    if (Game.stT > introLen()) { setState('race'); Race.startCountdown(); }
  } else if (S === 'race') {
    if (Input.pauseP) { setState('pause'); Sound.play('pause'); return; }
    for (const e of Race.events) {
      if (e.kind === 'lap') showMsg('ラップ ' + Race.player.lap + ' / ' + Race.laps, 1.6);
      if (e.kind === 'final') showMsg('ファイナルラップ！', 2.2, '#ffd166');
      if (e.kind === 'lap' || e.kind === 'final' || e.kind === 'goal') lapDone();
      if (e.kind === 'goal') {
        showMsg('ゴール！', 3, '#ffd166');
        if (!Race.net) saveRecords();
        // 紙ふぶき：自分の まえの上から（速いほど 先に。走りながら くぐる）
        const P = Race.player;
        if (P) { const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), d = 8 + Math.max(0, P.spd) * 0.6; Confetti.burst(P.x + fx * d, P.y + 4, P.z + fz * d, 100, 4); }
      }
      if (Race.mode === 'battle') battleEvent(e);
    }
    Race.events.length = 0;
    if (Race.state === 'race' && Race.raceT < 0.05 && Race.player && Race.player.startDash === 1) { showMsg('スタートダッシュ！', 1.4, '#8fd3ff'); Race.player.startDash = 2; }
    if (Race.state === 'done' && !Game.doneAt) Game.doneAt = Game.time;
    if (Race.state === 'done' && Game.time - Game.doneAt > 1.5) { Game.doneAt = 0; setState('results'); }
  } else if (S === 'pause' && Race.net) {
    // 通信対戦のポーズ：うしろでレースは進みつづける
    const id = menuInput(MENUS.netPause);
    if (id === 'resume' || Input.pauseP) setState('race');
    else if (id === 'quit') { Net.leave(); goTitle(); }
  } else if (S === 'pause') {
    const id = menuInput(MENUS.pause);
    if (id === 'resume' || Input.pauseP) setState('race');
    else if (id === 'retry') startRace();
    else if (id === 'quit') goTitle();
  } else if (S === 'results' && Race.net) {
    if (Game.stT < 0.8) return;
    const id = menuInput(netResultsMenu());
    if (id === 'again') { if (Net.players.length >= 2) Net.hostStart(); else { Net.broadcast({ t: 'tolobby' }); goNetLobby(); } }
    else if (id === 'lobby') { if (Net.role === 'host') Net.broadcast({ t: 'tolobby' }); goNetLobby(); }
    else if (id === 'quit') { Net.leave(); goTitle(); }
  } else if (S === 'results') {
    if (Game.cup) scoreCup();
    if (Game.stT < 0.8) return;
    const id = menuInput(Game.cup ? MENUS.cupResults : MENUS.results);
    if (id === 'retry') startRace();
    else if (id === 'chars') { setState('chars'); Game.sel = Game.char; if (Game.mode === 'battle') startBattleDemo(); else startDemo(); }
    else if (id === 'title') goTitle();
    else if (id === 'cupnext') {
      if (Game.cup.idx < Game.cup.list.length - 1) { Game.cup.idx++; startRace(); } else setState('cupEnd');
    }
  } else if (S === 'cupEnd') {
    if (Game.stT < 0.8) return;
    const id = menuInput(MENUS.cupEnd);
    if (id === 'cupagain') startCup();
    else if (id === 'title') goTitle();
  }
}
function netResultsMenu() { return !Net.role ? MENUS.netResultsAlone : Net.role === 'host' ? MENUS.netResultsHost : MENUS.netResultsGuest; }
function hitRect(r) { return Input.tapX >= r.x && Input.tapX <= r.x + r.w && Input.tapY >= r.y && Input.tapY <= r.y + r.h; }
function goTitle() { Game.cup = null; setState('title'); startDemo(); }

function updateChars() {
  const n = CHARS.length, cols = 4;
  let c = Game.char;
  if (Input.leftP) c = (c + n - 1) % n;
  if (Input.rightP) c = (c + 1) % n;
  if (Input.upP || Input.downP) c = (c + cols) % n;
  let ok = Input.okP;
  if (Input.tapP) for (const r of menuRects) if (hitRect(r)) { if (r.i === c) ok = true; else c = r.i; }
  if (c !== Game.char) { Game.char = c; Sound.play('cursor'); }
  if (ok) { Sound.play('select'); if (Game.mode === 'battle') startBattle(); else setState(Game.mode === 'gp' ? 'class' : 'course'); }
  if (Input.backP) {
    if (Game.mode === 'battle') { setState('bArena'); Game.sel = BattleUI.arena; return; }
    setState('title'); Game.sel = Game.mode === 'ta' ? 1 : 0;
  }
}

// 記録：タイムアタックのベスト、グランプリのいちばんよい順位
function saveRecords() {
  const P = Race.player;
  if (!P) return;
  const sc = Save.course(Game.course);
  if (Race.mode === 'ta') {
    const total = P.finishT, lap = Math.min(...P.lapTimes);
    const rec = [];
    // 自己ベストを更新したら、その走りをゴーストとして保存する（87_ghost.js）。
    // ゴーストが まだないとき（この機能より前の記録だけあるとき）は、ベストより遅くても 保存しておく
    const gh = Save.data.ghost && Save.data.ghost[Game.course];
    if (!sc.taTotal || total < sc.taTotal || !gh || total < gh.t) Game.ghostSaved = Ghost.store(Game.course, total);
    if (!sc.taTotal || total < sc.taTotal) { sc.taTotal = total; rec.push('total'); }
    if (!sc.taLap || lap < sc.taLap) { sc.taLap = lap; rec.push('lap'); }
    Game.newRecord = rec.length ? rec : null;
  } else {
    const b = sc.gp[Race.cls.id];
    if (!b || P.rank < b) { sc.gp[Race.cls.id] = P.rank; Game.newRecord = ['rank']; }
    // クラスごとのベストラップ（ラップの差の表示に使う）
    if (!sc.lap) sc.lap = {};
    const lap = Math.min(...P.lapTimes);
    if (!sc.lap[Race.cls.id] || lap < sc.lap[Race.cls.id]) sc.lap[Race.cls.id] = lap;
  }
  Save.write();
}

// ---------------- カメラ ----------------
function updateCamera(dt) {
  const S = Game.state;
  const K = Race.mode === 'battle' ? battleViewKart() : Race.player;
  if (S === 'chars' || S === 'class' || S === 'course') {
    // キャラ選び：スタートの近くの台の上で、えらんだカートがくるくる回る
    const p = previewPos();
    const a = 0.6;
    camLook(p[0] + Math.sin(p[3] + a) * 5.2, p[1] + 1.9, p[2] + Math.cos(p[3] + a) * 5.2, p[0], p[1] + 0.7, p[2], 0.75);
    return;
  }
  if (S === 'intro' && K && !Race.net) { camIntro(Game.stT, K); return; }
  const pod = podiumChars();
  if (pod) { const r = resultsLayout(hudW || window.innerWidth, hudH || window.innerHeight).pod; camPodium(podiumPos(), r, hudW || window.innerWidth, hudH || window.innerHeight, Game.time); return; }
  if (S === 'intro' && K) {
    // 通信対戦のスタート前：カートのまわりを回りこんで うしろへ（時間は レースの時計で決まる）
    const u = smooth(clamp(Game.stT / 2.4, 0, 1));
    const p = kartPos(K);
    const ang = p[3] + Math.PI * (1 - u) * 1.2 + Math.PI * 0.0;
    const dist = lerp(14, 5.6, u), h = lerp(6, 2.4, u);
    camLook(p[0] - Math.sin(ang) * dist, p[1] + h, p[2] - Math.cos(ang) * dist, p[0], p[1] + 0.9, p[2], lerp(0.9, 1.08, u));
    Cam.yaw = p[3]; Cam.y = p[1];
    Cam.snapNext = false;
    return;
  }
  if (K && (S === 'race' || S === 'pause' || S === 'results' || S === 'cupEnd')) { if (S !== 'pause' || Race.net) camFollow(K, dt, kartPos(K)); return; }
  // タイトル：先頭あたりのカートを順に追う
  Game.demoT += dt;
  if (Game.demoT > 9) { Game.demoT = 0; Game.demoK = (Game.demoK + 3) % Race.karts.length; Cam.snapNext = true; }
  const k = Race.karts[Game.demoK];
  if (k) camFollow(k, dt, kartPos(k));
}
function previewPos() {
  const i = Track.wrap(Math.round(-60 / Track.step));
  const p = Track.pointAt(i, 0);
  return [p[0] - Track.tz[i] * 0, p[1], p[2], Track.yaw[i]];
}

// ---------------- 描画 ----------------
function drawWorld() {
  const t = Game.time;
  Course.draw(t);
  drawItems(t);
  const S = Game.state;
  if (S === 'chars' || S === 'class' || S === 'course') {
    // 台の上のカート
    const p = previewPos();
    const ch = CHARS[Game.char];
    const m = Tt(p[0], p[1] + 0.25, p[2], 1, 1, 1, t * 0.8);
    drawMesh(ch.kart, m);
    drawMesh(ch.driver, Mt(m));
    for (const [x, r, z] of KART_WHEELS) { const w = Mt(m); M4.translate(w, x, r, z); M4.scale(w, r, r, r); drawMesh(Models.wheel, w); }
    drawMesh(Models.turntable, Tt(p[0], p[1] - 0.05, p[2], 1, 1, 1, t * 0.8));
    return;
  }
  for (const k of Race.karts) {
    // カメラがとても近いときは描かない（めりこみ防止）
    drawKart(k, t);
    drawRescue(k, t);
  }
  if (Race.mode === 'battle') drawBattleWorld(t);
  // 結果：表彰台（上位 3 人）
  const pod = podiumChars();
  if (pod) drawPodium(pod, t, Game.stT);
  Confetti.draw();
}
// 表彰台に のせるキャラ（1い, 2い, 3い）。結果画面（タイムアタックのぞく）とカップの最終けっかのときだけ
function podiumChars() {
  const S = Game.state;
  if (S === 'results' && Race.mode !== 'ta' && Race.player) return Race.karts.slice().sort((a, b) => a.rank - b.rank).slice(0, 3).map((k) => k.charId);
  if (S === 'cupEnd' && Game.cup) return cupStanding().slice(0, 3);
  return null;
}
function render() {
  if (!R.ok) return;
  beginFrame(Cam.eye, Cam.target, Cam.fov);
  drawWorld();
  setBlend(true);
  const S = Game.state, t = Game.time;
  if (!(S === 'chars' || S === 'class' || S === 'course')) {
    Skids.draw();
    drawDashGlow(t);
    for (const k of Race.karts) drawKartFx(k, t);
    // ゴースト（半透明なので ここで描く）
    if (Ghost.cur) { drawGhostKart(Ghost.cur, t); flushDraws(); }
  }
  drawItemGlows(t);
  if (Race.mode === 'battle') drawBattleGlows(t);
  Fx.draw();
  setBlend(false);
}

// ---------------- 画面の文字・ボタン ----------------
let hudW = 0, hudH = 0, hudDpr = 1;
function resizeHud() {
  hudDpr = Math.min(window.devicePixelRatio || 1, 2, (Perf.q && Perf.q.hud) || 2);
  const w = window.innerWidth, h = window.innerHeight;
  const cw = Math.floor(w * hudDpr), ch = Math.floor(h * hudDpr);
  if (w !== hudW || h !== hudH || hudCanvas.width !== cw || hudCanvas.height !== ch) {
    hudW = w; hudH = h;
    hudCanvas.width = cw; hudCanvas.height = ch;
    layoutTouch(w, h);
    miniMap.cv = null;
  }
}
window.addEventListener('orientationchange', () => { hudW = 0; });
const FONT_FAMILY = '"Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","BIZ UDPGothic","Noto Sans JP",sans-serif';
const fontCache = new Map();
function setFont(size) {
  const k = Math.round(size * 2);
  let f = fontCache.get(k);
  if (!f) { f = 'bold ' + k / 2 + 'px ' + FONT_FAMILY; fontCache.set(k, f); }
  hud.font = f;
}
function txt(s, x, y, size, color = '#fff', align = 'left', stroke = 'rgba(40,50,90,.9)') {
  setFont(size);
  hud.textAlign = align;
  if (stroke) { hud.lineWidth = Math.max(3, size * 0.24); hud.strokeStyle = stroke; hud.strokeText(s, x, y); }
  hud.fillStyle = color;
  hud.fillText(s, x, y);
}
function txtFit(s, x, y, size, maxW, color, align, stroke) {
  setFont(size);
  const w = hud.measureText(s).width;
  if (w > maxW) size = Math.max(9, size * maxW / w);
  txt(s, x, y, size, color, align, stroke);
}
function rrect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  hud.beginPath();
  hud.moveTo(x + r, y);
  hud.arcTo(x + w, y, x + w, y + h, r); hud.arcTo(x + w, y + h, x, y + h, r);
  hud.arcTo(x, y + h, x, y, r); hud.arcTo(x, y, x + w, y, r);
  hud.closePath();
}
function panel(x, y, w, h, r, fill = 'rgba(30,50,100,.45)', stroke = 'rgba(255,255,255,.6)') {
  rrect(x, y, w, h, r);
  hud.fillStyle = fill; hud.fill();
  if (stroke) { hud.lineWidth = 2; hud.strokeStyle = stroke; hud.stroke(); }
}
function fmtTime(t) {
  if (!(t > 0)) return '-:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}
const RANK_SUF = ['', 'い', 'い', 'い', 'い', 'い', 'い', 'い', 'い'];

function drawMenu(items, cx, top, w, fs) {
  const h = fs * 2.1;
  menuRects.length = 0;
  items.forEach((it, i) => {
    const y = top + i * (h + 8), x = cx - w / 2;
    const on = i === Game.sel;
    panel(x, y, w, h, h / 2, on ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', on ? '#fff' : 'rgba(255,255,255,.5)');
    txtFit(it.label(), cx, y + h / 2 + 1, fs, w - 20, on ? '#22305a' : '#fff', 'center', on ? null : undefined);
    menuRects.push({ x, y, w, h, i });
  });
}

// アイテムの絵（HUD）
function drawItemIcon(type, cx, cy, s) {
  hud.save();
  hud.translate(cx, cy);
  hud.lineWidth = Math.max(2, s * 0.08);
  hud.strokeStyle = '#22305a';
  if (type === 'dash3') {
    // どんぐり みっつ：小さいどんぐりを 3つ
    for (const [x, y] of [[-0.2, 0.14], [0.2, 0.14], [0, -0.16]]) { hud.save(); hud.translate(x * s, y * s); drawItemIcon('dash', 0, 0, s * 0.55); hud.restore(); }
  } else if (type === 'triple') {
    // みつごだま：しましまの玉 3つ が わになって回る
    hud.strokeStyle = 'rgba(255,255,255,.7)'; hud.lineWidth = s * 0.04;
    hud.beginPath(); hud.arc(0, 0, s * 0.27, 0, TAU); hud.stroke();
    hud.strokeStyle = '#22305a'; hud.lineWidth = Math.max(2, s * 0.06);
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + i * TAU / 3, x = Math.cos(a) * s * 0.25, y = Math.sin(a) * s * 0.25;
      hud.fillStyle = '#f2f8ff'; hud.beginPath(); hud.arc(x, y, s * 0.16, 0, TAU); hud.fill(); hud.stroke();
      hud.fillStyle = '#6fb8ff'; hud.fillRect(x - s * 0.15, y - s * 0.04, s * 0.3, s * 0.08);
    }
  } else if (type === 'candy') {
    // もくもく わたあめ：ピンクの もこもこ
    hud.fillStyle = '#ffb3d9';
    hud.beginPath();
    for (const [x, y, r] of [[-0.18, 0.06, 0.2], [0.18, 0.06, 0.2], [0, -0.12, 0.22], [0, 0.14, 0.2]]) { hud.moveTo(x * s + r * s, y * s); hud.arc(x * s, y * s, r * s, 0, TAU); }
    hud.fill();
    hud.fillStyle = '#fff0f8'; hud.beginPath(); hud.arc(-s * 0.08, -s * 0.16, s * 0.09, 0, TAU); hud.fill();
    hud.fillStyle = '#22305a'; for (const sx of [-1, 1]) { hud.beginPath(); hud.ellipse(sx * s * 0.1, s * 0.04, s * 0.035, s * 0.06, 0, 0, TAU); hud.fill(); }
  } else if (type === 'rain') {
    // ざあざあぐも：雨ぐもと 雨つぶ
    hud.strokeStyle = '#4f8fe0'; hud.lineWidth = s * 0.06; hud.lineCap = 'round';
    for (const x of [-0.2, 0, 0.2]) { hud.beginPath(); hud.moveTo(x * s, s * 0.14); hud.lineTo(x * s - s * 0.06, s * 0.36); hud.stroke(); }
    hud.fillStyle = '#7f8fb8'; hud.strokeStyle = '#22305a'; hud.lineWidth = Math.max(2, s * 0.06);
    hud.beginPath();
    hud.arc(-s * 0.2, -s * 0.02, s * 0.17, Math.PI * 0.5, Math.PI * 1.5);
    hud.arc(-s * 0.02, -s * 0.16, s * 0.2, Math.PI, Math.PI * 1.95);
    hud.arc(s * 0.2, -s * 0.02, s * 0.17, Math.PI * 1.5, Math.PI * 0.5);
    hud.closePath(); hud.fill(); hud.stroke();
    hud.strokeStyle = '#22305a'; hud.lineWidth = s * 0.035;
    for (const sx of [-1, 1]) { hud.beginPath(); hud.arc(sx * s * 0.09, -s * 0.06, s * 0.05, 0.2, Math.PI - 0.2); hud.stroke(); }
  } else if (type === 'warp') {
    // そよかぜの はね：白みどりの はね
    hud.rotate(-0.6);
    hud.fillStyle = '#e8fff6';
    hud.beginPath(); hud.moveTo(0, -s * 0.42); hud.quadraticCurveTo(s * 0.26, -s * 0.05, 0, s * 0.36); hud.quadraticCurveTo(-s * 0.26, -s * 0.05, 0, -s * 0.42); hud.fill(); hud.stroke();
    hud.strokeStyle = '#5fc4a0'; hud.lineWidth = s * 0.04;
    hud.beginPath(); hud.moveTo(0, -s * 0.36); hud.lineTo(0, s * 0.42); hud.stroke();
    for (let i = 0; i < 4; i++) { const y = -s * 0.22 + i * s * 0.12; hud.beginPath(); hud.moveTo(0, y + s * 0.06); hud.lineTo(-s * 0.13, y); hud.moveTo(0, y + s * 0.06); hud.lineTo(s * 0.13, y); hud.stroke(); }
  } else if (type === 'dash') {
    hud.fillStyle = '#c98a3e'; hud.beginPath(); hud.ellipse(0, s * 0.12, s * 0.3, s * 0.36, 0, 0, TAU); hud.fill(); hud.stroke();
    hud.fillStyle = '#7a5230'; hud.beginPath(); hud.ellipse(0, -s * 0.14, s * 0.36, s * 0.2, 0, Math.PI, TAU); hud.closePath(); hud.fill(); hud.stroke();
    hud.fillStyle = '#ffd166'; hud.beginPath(); hud.moveTo(s * 0.42, -s * 0.05); hud.lineTo(s * 0.58, s * 0.1); hud.lineTo(s * 0.42, s * 0.25); hud.fill();
  } else if (type === 'ball') {
    hud.fillStyle = '#fff1f5'; hud.beginPath(); hud.arc(0, 0, s * 0.38, 0, TAU); hud.fill(); hud.stroke();
    hud.strokeStyle = '#ff7fa8'; hud.lineWidth = s * 0.12;
    hud.beginPath(); hud.arc(0, 0, s * 0.22, -0.5, 2.2); hud.stroke();
    hud.beginPath(); hud.arc(0, 0, s * 0.22, 2.6, 5.4); hud.stroke();
  } else if (type === 'trap') {
    hud.fillStyle = '#6fe0a0'; hud.beginPath(); hud.ellipse(0, s * 0.08, s * 0.42, s * 0.3, 0, 0, TAU); hud.fill(); hud.stroke();
    hud.fillStyle = '#22305a'; for (const sx of [-1, 1]) { hud.beginPath(); hud.ellipse(sx * s * 0.12, 0, s * 0.04, s * 0.07, 0, 0, TAU); hud.fill(); }
  } else if (type === 'star') {
    hud.fillStyle = '#ffd84a'; hud.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.18 : s * 0.42; hud.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    hud.closePath(); hud.fill(); hud.stroke();
  } else if (type === 'barrier') {
    const g = hud.createRadialGradient(-s * 0.1, -s * 0.1, s * 0.05, 0, 0, s * 0.42);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#8fd3ff');
    hud.fillStyle = g; hud.beginPath(); hud.arc(0, 0, s * 0.4, 0, TAU); hud.fill(); hud.stroke();
    hud.fillStyle = '#ffd84a'; hud.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.08 : s * 0.2; hud.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    hud.fill();
  }
  hud.restore();
}

// ミニマップ（コースの形は一度だけ描いておく）
const miniMap = {
  cv: null, size: 0, sc: 1, ox: 0, oy: 0,
  build(size) {
    const cv = document.createElement('canvas');
    const d = hudDpr;
    cv.width = cv.height = Math.ceil(size * d);
    const c = cv.getContext('2d');
    c.scale(d, d);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < Track.N; i++) { const X = -Track.px[i], Y = -Track.pz[i]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    const pad = 8, sc = (size - pad * 2) / Math.max(x1 - x0, y1 - y0);
    this.sc = sc; this.ox = pad - x0 * sc + ((size - pad * 2) - (x1 - x0) * sc) / 2; this.oy = pad - y0 * sc + ((size - pad * 2) - (y1 - y0) * sc) / 2;
    const path = () => { c.beginPath(); for (let i = 0; i <= Track.N; i += 2) { const j = i % Track.N; const [x, y] = this.map(Track.px[j], Track.pz[j]); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); } c.closePath(); };
    c.lineJoin = 'round';
    path(); c.strokeStyle = 'rgba(30,40,80,.7)'; c.lineWidth = 9; c.stroke();
    path(); c.strokeStyle = '#f4f1ea'; c.lineWidth = 5; c.stroke();
    // スタートの線
    const [sx, sy] = this.map(Track.px[0], Track.pz[0]);
    c.fillStyle = '#2a2a38'; c.fillRect(sx - 5, sy - 1.5, 10, 3);
    this.cv = cv; this.size = size; this.course = Course.id;
  },
  // ワールド → 地図（北が上。x は反対向き）
  map(x, z) { return [-x * this.sc + this.ox, -z * this.sc + this.oy]; },
};

function drawHud() {
  resizeHud();
  const W = hudW, H = hudH;
  hud.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
  hud.clearRect(0, 0, W, H);
  hud.textBaseline = 'middle'; hud.lineJoin = 'round';
  const small = H < 500 || W < 700;
  const fs = small ? 16 : 20;
  const S = Game.state;
  if (!R.ok) { txt('WebGL2 が使えないため 遊べません', W / 2, H / 2, 20, '#fff', 'center'); return; }
  if (S === 'title' || S === 'settings') drawTitle(W, H, fs, small);
  else if (S === 'chars') drawChars(W, H, fs, small);
  else if (S === 'class') drawClass(W, H, fs, small);
  else if (S === 'course') drawCourseSel(W, H, fs, small);
  else if (S === 'bRule' || S === 'bArena') drawBattleSel(W, H, fs, small);
  else if (S === 'intro') {
    const k = clamp(Game.stT * 3, 0, 1);
    hud.globalAlpha = k;
    panel(W / 2 - 170, H * 0.18, 340, 64, 20, 'rgba(255,255,255,.9)', '#ffd166');
    txt(Course.def.name, W / 2, H * 0.18 + 24, fs * 1.2, '#22305a', 'center', null);
    txt(Race.mode === 'battle' ? battleIntroText() : Race.mode === 'ta' ? 'タイムアタック' : (Game.cup ? CUP.name + ' ' + (Game.cup.idx + 1) + '/' + Game.cup.list.length + '　' : '') + Race.cls.name + 'クラス　' + Race.laps + 'しゅう', W / 2, H * 0.18 + 48, fs * 0.75, '#55628a', 'center', null);
    if (!Race.net && Game.stT > 0.6 && Game.stT < introLen() - 1.2) txt(Input.touchMode || Input.hasTouch ? 'タップで とばす' : 'Enter で とばす', W / 2, H * 0.18 + 76, fs * 0.6, '#fff', 'center');
    hud.globalAlpha = 1;
    // コースを飛んでいる間は 走るための表示を出さない（まわりこみから 出す）
    const hk = Race.net ? 1 : clamp((Game.stT - INTRO.wide - INTRO.fly) * 3, 0, 1);
    if (hk > 0) { hud.globalAlpha = hk; (Race.mode === 'battle' ? drawBattleHud : drawRaceHud)(W, H, fs, small, true); hud.globalAlpha = 1; }
  } else if (S === 'race' || S === 'pause') {
    (Race.mode === 'battle' ? drawBattleHud : drawRaceHud)(W, H, fs, small, false);
    if (S === 'pause') {
      hud.fillStyle = 'rgba(20,30,60,.45)'; hud.fillRect(0, 0, W, H);
      txt('ポーズ', W / 2, H * 0.22, fs * 1.6, '#fff', 'center');
      drawMenu(MENUS.pause, W / 2, H * 0.32, Math.min(300, W * 0.6), fs);
    }
  } else if (S === 'results') (Race.mode === 'battle' ? drawBattleResults : drawResults)(W, H, fs, small);
  else if (S === 'cupEnd') drawCupEnd(W, H, fs, small);
  // S === 'net' のときは HTML の画面（88_net.js）が上にかぶさるので、ここでは描かない
}

function drawTitle(W, H, fs, small) {
  const S = Input.safe;
  // ロゴ
  const ly = S.t + (small ? 46 : 80);
  const sz = clamp(W * 0.065, 30, 64);
  txt('ころんの', W / 2, ly - sz * 0.55, sz * 0.45, '#ffd166', 'center');
  txt('そらカート', W / 2, ly + sz * 0.25, sz, '#fff', 'center', '#22305a');
  if (Game.state === 'title') {
    drawMenu(MENUS.title, W / 2, ly + sz * 0.25 + sz * 0.75 + (small ? 6 : 20), Math.min(320, W * 0.5), fs);
    const tip = Input.hasTouch && Input.touchMode !== false ? '' : '←→ ハンドル　X/スペース アクセル　C ブレーキ　Z/Shift ジャンプ・ドリフト　Enter/E アイテム';
    if (!small || !Input.hasTouch) txtFit(tip, W / 2, H - S.b - 16, small ? 11 : 13, W - 40, '#fff', 'center');
  } else {
    txt('せってい', W / 2, ly + sz * 0.9 + 10, fs * 1.1, '#fff', 'center');
    drawMenu(MENUS.settings, W / 2, ly + sz * 0.9 + 30, Math.min(420, W * 0.7), fs * 0.9);
  }
}

function weightBars(c, x, y, w, fs) {
  const wt = kartStats(c);
  const rows = [['はやさ', (wt.top - 0.965) / 0.065], ['かそく', (wt.acc - 0.8) / 0.4], ['まがり', (wt.hand - 0.85) / 0.3], ['おもさ', (wt.mass - 0.8) / 1.5], ['オフロード', (1.1 - wt.off) / 0.55]];
  rows.forEach(([name, v], i) => {
    const yy = y + i * (fs * 1.2);
    txt(name, x, yy, fs * 0.8, '#fff', 'left');
    const bx = x + fs * 4.4, bw = w - fs * 4.4;
    rrect(bx, yy - fs * 0.3, bw, fs * 0.6, fs * 0.3); hud.fillStyle = 'rgba(0,0,0,.3)'; hud.fill();
    rrect(bx, yy - fs * 0.3, bw * clamp(0.15 + v * 0.85, 0.1, 1), fs * 0.6, fs * 0.3); hud.fillStyle = '#ffd166'; hud.fill();
  });
}

function drawChars(W, H, fs, small) {
  const S = Input.safe;
  txt(Game.mode === 'ta' ? 'タイムアタック：キャラをえらぶ' : Game.mode === 'battle' ? 'バトル：キャラをえらぶ' : 'キャラをえらぶ', W / 2, S.t + 24, fs * 1.1, '#fff', 'center');
  const c = CHARS[Game.char];
  // 右の説明
  const pw = Math.min(280, W * 0.32), px = W - S.r - pw - 12, py = S.t + 48;
  const bfs = small ? 11 : 15;
  panel(px, py, pw, small ? 162 : 212, 16);
  txt(c.name, px + 14, py + 22, fs * 1.2, c.ui, 'left');
  txt(WEIGHT[c.weight].name, px + pw - 14, py + 22, fs * 0.8, '#fff', 'right');
  txtFit(c.desc, px + 14, py + (small ? 42 : 48), fs * 0.72, pw - 28, '#fff', 'left');
  // とくいわざ
  const sy = py + (small ? 60 : 74);
  txtFit('★ ' + c.spName, px + 14, sy, fs * 0.78, pw - 28, '#ffd166', 'left');
  txtFit(c.spDesc, px + 14, sy + (small ? 15 : 20), fs * 0.66, pw - 28, '#fff', 'left');
  weightBars(c, px + 14, sy + (small ? 36 : 50), pw - 28, bfs);
  // 下のカード（4 x 2）
  const cols = 4, cw = Math.min(150, (W - S.l - S.r - 40) / cols - 8), chh = small ? 40 : 54;
  const x0 = W / 2 - (cols * (cw + 8) - 8) / 2, y0 = H - S.b - (chh + 8) * 2 - 12;
  menuRects.length = 0;
  CHARS.forEach((ch, i) => {
    const x = x0 + (i % cols) * (cw + 8), y = y0 + Math.floor(i / cols) * (chh + 8);
    const on = i === Game.char;
    panel(x, y, cw, chh, 12, on ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', on ? '#fff' : 'rgba(255,255,255,.4)');
    hud.fillStyle = ch.ui; hud.beginPath(); hud.arc(x + 16, y + chh / 2, small ? 8 : 11, 0, TAU); hud.fill();
    hud.lineWidth = 2; hud.strokeStyle = '#fff'; hud.stroke();
    txtFit(ch.name, x + 30, y + chh / 2, fs * 0.85, cw - 36, on ? '#22305a' : '#fff', 'left', on ? null : undefined);
    menuRects.push({ x, y, w: cw, h: chh, i });
  });
  txt(Input.touchMode ? 'もういちど タップで けってい' : '←→↑↓ でえらぶ　Enter / X でけってい　Esc でもどる', W / 2, y0 - 16, fs * 0.7, '#fff', 'center');
  backBtn(W, H);
}
function backBtn() {
  const S = Input.safe;
  const r = { x: S.l + 10, y: S.t + 8, w: 84, h: 34, i: -1, back: true };
  panel(r.x, r.y, r.w, r.h, 17, 'rgba(30,50,100,.55)');
  txt('← もどる', r.x + r.w / 2, r.y + r.h / 2 + 1, 14, '#fff', 'center');
  if (Input.tapP && hitRect(r)) Input.backP = true;
}

function drawClass(W, H, fs, small) {
  const S = Input.safe;
  txt('むずかしさ', W / 2, S.t + 24, fs * 1.1, '#fff', 'center');
  const bw = Math.min(380, W * 0.6), bh = small ? 46 : 60;
  menuRects.length = 0;
  const sc = Save.course(Game.course);
  CLASSES.forEach((c, i) => {
    const y = H * 0.32 + i * (bh + 10), x = W / 2 - bw / 2;
    const on = i === Game.cls;
    panel(x, y, bw, bh, 16, on ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', on ? '#fff' : 'rgba(255,255,255,.4)');
    txt(c.name + 'クラス', x + 18, y + bh / 2, fs * 1.05, on ? '#22305a' : '#fff', 'left', on ? null : undefined);
    txt(c.sub, x + bw - 18, y + bh / 2 - (sc.gp[c.id] ? 8 : 0), fs * 0.75, on ? '#55628a' : '#dde', 'right', null);
    if (sc.gp[c.id]) txt('さいこう ' + sc.gp[c.id] + 'い', x + bw - 18, y + bh / 2 + 11, fs * 0.65, on ? '#b0662a' : '#ffd166', 'right', null);
    menuRects.push({ x, y, w: bw, h: bh, i });
  });
  backBtn(W, H);
}
function drawCourseSel(W, H, fs, small) {
  const S = Input.safe;
  txt('コースをえらぶ', W / 2, S.t + 24, fs * 1.1, '#fff', 'center');
  const n = courseRows(), cur = Math.min(Game.courseSel, n - 1);
  const top = S.t + (small ? 46 : 60), bh = Math.min(small ? 44 : 58, (H - S.b - top - 10) / n - 6);
  const lw = Math.min(360, (W - S.l - S.r) * 0.46), lx = Math.max(S.l + 12, W / 2 - lw - 10);
  menuRects.length = 0;
  for (let r = 0; r < n; r++) {
    const y = top + r * (bh + 6), on = r === cur, cup = isCupRow(r);
    panel(lx, y, lw, bh, 14, on ? 'rgba(255,209,102,.95)' : cup ? 'rgba(120,60,140,.6)' : 'rgba(30,50,100,.55)', on ? '#fff' : 'rgba(255,255,255,.4)');
    const name = cup ? '★ ' + CUP.name + '（4コース）' : COURSES[COURSE_LIST[r]].name;
    txtFit(name, lx + 14, y + bh / 2 + 1, fs * 0.95, lw - 24, on ? '#22305a' : '#fff', 'left', on ? null : undefined);
    menuRects.push({ x: lx, y, w: lw, h: bh, i: r });
  }
  // 右：説明と コースの形
  const px = lx + lw + 14, pw = Math.min(300, W - S.r - px - 12), py = top, ph = Math.min(n * (bh + 6) - 6, small ? 250 : 320);
  if (pw > 120) {
    panel(px, py, pw, ph, 16);
    const cup = isCupRow(cur);
    const def = COURSES[cup ? CUP.list[0] : COURSE_LIST[cur]];
    let ty = py + 20;
    if (cup) {
      txtFit('4コースの合計ポイントで きそう', px + 12, ty, fs * 0.72, pw - 24, '#fff', 'left'); ty += fs * 1.1;
      txtFit('1い 10てん・2い 8てん・3い 6てん…', px + 12, ty, fs * 0.65, pw - 24, '#e8f0ff', 'left'); ty += fs * 1.0;
      const b = Save.data.cup && Save.data.cup[Game.cls];
      if (b) { txt('さいこう ' + b + 'い（' + CLASSES[Game.cls].name + '）', px + 12, ty, fs * 0.65, '#ffd166', 'left'); ty += fs * 1.0; }
      CUP.list.forEach((id, k) => { txtFit((k + 1) + '. ' + COURSES[id].name, px + 12, ty, fs * 0.65, pw - 24, '#fff', 'left'); ty += fs * 0.95; });
    } else {
      txtFit(def.short || '', px + 12, ty, fs * 0.68, pw - 24, '#fff', 'left'); ty += fs * 1.1;
      const sc = Save.course(def.id);
      const rec = Game.mode === 'ta' ? 'ベスト ' + fmtTime(sc.taTotal) + '　ラップ ' + fmtTime(sc.taLap) : (sc.gp[Game.cls] ? 'さいこう ' + sc.gp[Game.cls] + 'い' : '');
      if (rec) { txtFit(rec, px + 12, ty, fs * 0.65, pw - 24, '#ffd166', 'left'); ty += fs * 1.0; }
      // 制御点をつないだ形（北が上）
      const ms = Math.min(pw - 24, py + ph - ty - 10);
      if (ms > 40) drawCourseShape(def, px + pw / 2 - ms / 2, ty, ms);
    }
  }
  txt(Input.touchMode ? 'もういちど タップで けってい' : '↑↓ でえらぶ　Enter / X でけってい', W / 2, H - S.b - 14, fs * 0.65, '#fff', 'center');
  backBtn(W, H);
}
// コースの形の小さな絵（制御点をなめらかにつなぐ。北が上）
function drawCourseShape(def, x, y, size) {
  const P = def.pts.map((p) => [-p[0], -p[2]]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [a, b] of P) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  const sc = (size - 12) / Math.max(x1 - x0, y1 - y0), ox = x + 6 + ((size - 12) - (x1 - x0) * sc) / 2, oy = y + 6 + ((size - 12) - (y1 - y0) * sc) / 2;
  const m = (p) => [ox + (p[0] - x0) * sc, oy + (p[1] - y0) * sc];
  hud.beginPath();
  const n = P.length;
  for (let i = 0; i <= n; i++) {
    const a = m(P[i % n]), b = m(P[(i + 1) % n]);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (i === 0) hud.moveTo(mid[0], mid[1]); else hud.quadraticCurveTo(a[0], a[1], mid[0], mid[1]);
  }
  hud.lineJoin = 'round';
  hud.strokeStyle = 'rgba(30,40,80,.8)'; hud.lineWidth = 7; hud.stroke();
  hud.strokeStyle = '#f4f1ea'; hud.lineWidth = 3.5; hud.stroke();
  const s0 = m(P[0]);
  hud.fillStyle = '#ffd166'; hud.beginPath(); hud.arc(s0[0], s0[1], 4.5, 0, TAU); hud.fill();
}

// カップの最終けっか（表は左、表彰台は右。結果画面と同じ並べ方）
function drawCupEnd(W, H, fs, small) {
  hud.fillStyle = 'rgba(20,30,60,.35)'; hud.fillRect(0, 0, W, H);
  const Lo = resultsLayout(W, H, fs, small);
  const { x0, pw, rh, y0 } = Lo;
  txtFit(CUP.name + '　けっか', x0 + pw / 2, y0 - 20, fs * 1.3, pw, '#ffd166', 'center');
  const order = cupStanding(), c = Game.cup;
  order.forEach((ch, i) => {
    if (Game.stT < i * 0.1) return;
    const y = y0 + i * rh, me = ch === Game.char;
    hud.globalAlpha = clamp((Game.stT - i * 0.1) * 5, 0, 1);
    panel(x0, y, pw, rh - 3, 10, me ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', me ? '#fff' : 'rgba(255,255,255,.3)');
    const col = me ? '#22305a' : '#fff', st = me ? null : undefined, fz = Math.min(fs * 0.85, rh * 0.5);
    txt((i + 1) + 'い', x0 + 12, y + rh / 2 - 1, Math.min(fs * 0.9, rh * 0.55), col, 'left', st);
    hud.fillStyle = CHARS[ch].ui; hud.beginPath(); hud.arc(x0 + 62, y + rh / 2 - 1, rh * 0.25, 0, TAU); hud.fill();
    txt(CHARS[ch].name, x0 + 78, y + rh / 2 - 1, fz, col, 'left', st);
    txt(c.pts[ch] + 'てん', x0 + pw - 12, y + rh / 2 - 1, fz, col, 'right', st);
    hud.globalAlpha = 1;
  });
  const r = order.indexOf(Game.char) + 1;
  txtFit(r === 1 ? 'カップ ゆうしょう！' : r <= 3 ? r + 'い！ ひょうしょうだい！' : r + 'い　つぎは ゆうしょう！', Lo.mx, Lo.msgY, fs * 1.0, Lo.cw, '#fff', 'center');
  drawPodiumLabels(order.slice(0, 3), order.slice(0, 3).map((ch) => c.pts[ch] + 'てん'), fs);
  drawMenu(MENUS.cupEnd, Lo.mx, Lo.menuY, Lo.menuW, fs * 0.85);
}

// ---- レース中の HUD の小さな動き（順位が変わったときの数字・ラップの差）----
const RHud = { rank: 0, rankPrev: 0, rankT: -9, lapD: null, lapDT: -9, lapRef: 0, gap: null, gapT: 0 };
function resetRaceHud() {
  RHud.rank = 0; RHud.rankT = -9; RHud.lapD = null; RHud.lapDT = -9; RHud.gap = null; RHud.gapT = 0;
  // くらべる自己ベストのラップ：タイムアタックは保存のベストラップ、グランプリは そのクラスのベストラップ
  const sc = Save.course(Game.course);
  RHud.lapRef = Race.mode === 'ta' ? sc.taLap || 0 : (sc.lap && sc.lap[Race.cls.id]) || 0;
}
// 1 周おわるたびに：自己ベストとの差を出す（このレースの中で速くなったら、それとも くらべる）
function lapDone() {
  const P = Race.player;
  if (!P || !P.lapTimes.length) return;
  const lt = P.lapTimes[P.lapTimes.length - 1];
  if (RHud.lapRef > 0) { RHud.lapD = lt - RHud.lapRef; RHud.lapDT = Game.time; }
  if (!RHud.lapRef || lt < RHud.lapRef) RHud.lapRef = lt;
}
const fmtDelta = (d) => (d < 0 ? '-' : '+') + Math.abs(d).toFixed(2);
// タッチの操作ボタンを出しているか（drawTouchUI と同じ決め方）
function touchUIOn() { return Input.touchMode || (Input.hasTouch && !Input.padOn && Input.keys.size === 0); }

function drawRaceHud(W, H, fs, small, intro) {
  const S = Input.safe;
  const P = Race.player;
  if (!P) return;
  const pad = small ? 8 : 14;
  const L = S.l + pad, T0 = S.t + pad;
  const touch = touchUIOn();
  const pb = Input.btns.pause;
  // アイテム枠
  const ib = small ? 56 : 72;
  panel(L, T0, ib, ib, 14, 'rgba(255,255,255,.35)', '#fff');
  if (P.roll > 0) {
    const k = ITEM_KEYS[Math.floor(Game.time * 14) % ITEM_KEYS.length];
    drawItemIcon(k, L + ib / 2, T0 + ib / 2, ib * 0.9);
    if (Math.floor(Game.time * 14) !== Game.lastRollTick) { Game.lastRollTick = Math.floor(Game.time * 14); Sound.play('roll'); }
  } else if (P.item) {
    drawItemIcon(P.item, L + ib / 2, T0 + ib / 2, ib * 0.9);
    if (P.itemN > 1) txt('×' + P.itemN, L + ib - 4, T0 + ib - 8, fs * 0.8, '#fff', 'right');
  }
  // ラップとタイム
  const tx = L + ib + 12;
  txt('ラップ', tx, T0 + 12, fs * 0.7, '#fff', 'left');
  txt(Math.min(P.lap, Race.laps) + '/' + Race.laps, tx + fs * 2.6, T0 + 14, fs * 1.3, '#fff', 'left');
  const timeY = T0 + 14 + fs * 1.4;
  txt(fmtTime(Race.state === 'countdown' || Race.state === 'ready' ? 0 : P.finished ? P.finishT : Race.raceT), tx, timeY, fs * 0.95, '#fff', 'left');
  setFont(fs * 0.95);
  const timeW = hud.measureText('0:00.00').width;
  // ラップの差（自己ベストとの差）：周がおわってから 4 秒。速ければ みどり、遅ければ あか
  const ld = Game.time - RHud.lapDT;
  if (RHud.lapD !== null && ld < 4) {
    const a = clamp(Math.min(ld * 5, (4 - ld) * 2), 0, 1), pop = 1 + Math.max(0, 0.3 - ld) * 1.2;
    hud.globalAlpha = a;
    txt(fmtDelta(RHud.lapD), tx + timeW + 8, timeY, fs * 0.85 * pop, RHud.lapD <= 0 ? '#8ee06a' : '#ff8a7a', 'left');
    hud.globalAlpha = 1;
  } else if (Race.mode === 'ta' && Ghost.play && Race.state === 'race' && !P.finished) {
    // タイムアタック：ゴーストとの差（0.5 秒ごとに はかる）
    if (Game.time - RHud.gapT > 0.5) { RHud.gapT = Game.time; RHud.gap = Ghost.gapAt(P); }
    if (RHud.gap !== null) txt('ゴースト ' + fmtDelta(RHud.gap), tx + timeW + 8, timeY, fs * 0.7, RHud.gap <= 0 ? '#b8f5a0' : '#ffc2b8', 'left');
  }
  // ラップごと（小さく）
  if (!small) P.lapTimes.forEach((lt, i) => txt((i + 1) + ': ' + fmtTime(lt), tx, T0 + 14 + fs * 2.6 + i * fs * 0.95, fs * 0.65, '#e8f0ff', 'left'));
  // 右上：ポーズボタン（タッチのとき）の左に順位、その下にミニマップ
  // ポーズボタンの はし（安全領域の内がわ）。タッチでないときはボタンがないので 画面のはしまで使える
  const right = touch && pb ? pb.x - pb.r - 8 : W - S.r - pad;
  let topY = T0;
  if (Race.mode !== 'ta') {
    const rs = small ? 46 : 64;
    // 順位が変わったら：数字が ぽんと大きくなり、上がったら みどり・下がったら あかく光る
    if (RHud.rank !== P.rank) { if (RHud.rank && Race.state === 'race') { RHud.rankPrev = RHud.rank; RHud.rankT = Game.time; } RHud.rank = P.rank; }
    const at = Game.time - RHud.rankT;
    const base = P.rank === 1 ? '#ffd166' : P.rank <= 3 ? '#fff' : '#cfe0ff';
    let col = base, sc = 1;
    if (at < 0.9) {
      sc = 1 + 0.35 * Math.exp(-at * 7) * Math.cos(at * 18);
      if (at < 0.6) col = P.rank < RHud.rankPrev ? '#8ee06a' : '#ff8a7a';
    }
    // 数字と「い」の はばを はかって、右はしを right にそろえる
    setFont(rs); const nw = hud.measureText(String(P.rank)).width;
    setFont(rs * 0.4); const sw = hud.measureText('い').width;
    const sx = right - sw - rs * 0.12, cy = T0 + rs * 0.5;
    hud.save();
    hud.translate(sx - nw / 2, cy); hud.scale(sc, sc);
    txt(String(P.rank), 0, 0, rs, col, 'center', '#22305a');
    hud.restore();
    txt('い', sx + 2, cy + rs * 0.2, rs * 0.4, col, 'left', '#22305a');
    // 上がった・下がったの 小さな矢印
    if (at < 1.2 && RHud.rankPrev) {
      hud.globalAlpha = clamp((1.2 - at) * 3, 0, 1);
      const up = P.rank < RHud.rankPrev;
      txt(up ? '▲' : '▼', sx - nw - 10, cy - (up ? at * 10 : -at * 10), rs * 0.32, up ? '#8ee06a' : '#ff8a7a', 'right', '#22305a');
      hud.globalAlpha = 1;
    }
    topY = T0 + rs + 2;
  }
  if (touch && pb) topY = Math.max(topY, pb.y + pb.r + 6);
  // ミニマップ：右の操作ボタン（アイテムなど）に かからない大きさ・場所に置く。右に入らなければ 左（アイテム枠の下）へ
  let ms = small ? 112 : 160;
  let mx = W - S.r - pad - ms, my = topY;
  if (touch) {
    let btnTop = H;
    for (const k in Input.btns) { const b = Input.btns[k]; if (!b.small && b.x > W * 0.5) btnTop = Math.min(btnTop, b.y - b.r); }
    const room = btnTop - 8 - my;
    if (room < ms) {
      if (room >= 96) ms = Math.floor(room);
      else {
        // 左がわ：アイテム枠（とラップの表）の下から、スティックの上まで
        const ly = T0 + ib + (small ? 14 : 14 + P.lapTimes.length * fs * 0.95);
        const stickTop = Input.stickHome.y - Input.stickR - 24;
        ms = Math.floor(clamp(stickTop - ly, 70, ms));
        mx = L; my = ly;
      }
    }
  }
  if (!miniMap.cv || miniMap.size !== ms || miniMap.course !== Course.id) miniMap.build(ms);
  hud.globalAlpha = 0.9;
  hud.drawImage(miniMap.cv, mx, my, ms, ms);
  hud.globalAlpha = 1;
  // ゴースト（タイムアタック）：うすい白の点
  if (Ghost.cur) {
    const [x, y] = miniMap.map(Ghost.cur.x, Ghost.cur.z);
    hud.globalAlpha = 0.75; hud.fillStyle = '#e8f4ff'; hud.beginPath(); hud.arc(mx + x, my + y, small ? 3.5 : 4.5, 0, TAU); hud.fill();
    hud.lineWidth = 1.5; hud.strokeStyle = '#5a7ab0'; hud.stroke(); hud.globalAlpha = 1;
  }
  for (const k of Race.karts) {
    if (k === P) continue;
    const [x, y] = miniMap.map(k.x, k.z);
    hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(mx + x, my + y, small ? 3.5 : 4.5, 0, TAU); hud.fill();
    hud.lineWidth = 1.5; hud.strokeStyle = '#22305a'; hud.stroke();
  }
  {
    const [x, y] = miniMap.map(P.x, P.z);
    // 自分は 向きのある三角
    const a = -P.yaw; // 地図の上が北（+z）。x は反対向き
    hud.save(); hud.translate(mx + x, my + y); hud.rotate(a);
    hud.fillStyle = '#ffd166'; hud.strokeStyle = '#22305a'; hud.lineWidth = 2;
    hud.beginPath(); hud.moveTo(0, -8); hud.lineTo(6, 6); hud.lineTo(-6, 6); hud.closePath(); hud.fill(); hud.stroke();
    hud.restore();
  }
  // カウントダウン
  if (Race.state === 'countdown') {
    const c = Math.ceil(Race.cdT);
    const f = Race.cdT - Math.floor(Race.cdT);
    const sz = (small ? 80 : 120) * (0.8 + f * 0.4);
    if (c <= 3 && c >= 1) txt(String(c), W / 2, H * 0.36, sz, ['#ff8a7a', '#ffd166', '#8ee06a'][3 - c] || '#fff', 'center', '#22305a');
    if (Race.cdT > 2.0 && Game.time % 1 < 0.7) txt('「2」がきえるころに アクセルで スタートダッシュ！', W / 2, H * 0.52, fs * 0.75, '#fff', 'center');
  } else if (Race.state === 'race' && Race.raceT < 1.0) {
    txt('スタート！', W / 2, H * 0.36, (small ? 56 : 84) * (1 + (1 - Race.raceT) * 0.2), '#ffd166', 'center', '#22305a');
  }
  // できごと
  let my2 = H * 0.3;
  for (const m of Game.msg) {
    const a = clamp(Math.min(m.t * 6, (m.dur - m.t) * 3), 0, 1);
    hud.globalAlpha = a;
    txt(m.text, W / 2, my2, fs * 2, m.col, 'center', '#22305a');
    hud.globalAlpha = 1;
    my2 += fs * 2.4;
  }
  // 通信対戦：相手の名前・つうしんの ようす
  if (Race.net) { drawNameTags(W, H); drawNetStatus(W, H, fs); }
  // 逆走
  if (P.wrongT > 1.0 && !P.finished) {
    if (Math.floor(Game.time * 3) % 2 === 0) {
      panel(W / 2 - 120, H * 0.42 - 24, 240, 48, 24, 'rgba(255,90,90,.85)', '#fff');
      txt('ぎゃくそう！', W / 2, H * 0.42, fs * 1.4, '#fff', 'center', null);
    }
    if (!Game.wrongBeep || Game.time - Game.wrongBeep > 1.5) { Game.wrongBeep = Game.time; Sound.play('wrong'); }
  }
  // ゴール後
  if (P.finished && Race.mode !== 'ta' && Game.time % 1 < 0.75) txt(P.rank + 'い で ゴール！', W / 2, H * 0.62, fs * 1.3, '#fff', 'center');
  // タッチの操作ボタン
  if (Input.touchMode || (Input.hasTouch && !Input.padOn && Input.keys.size === 0)) drawTouchUI(intro);
}

function drawTouchUI() {
  for (const k in Input.btns) {
    const b = Input.btns[k];
    hud.globalAlpha = b.down ? 0.85 : 0.5;
    hud.beginPath(); hud.arc(b.x, b.y, b.r, 0, TAU);
    hud.fillStyle = b.small ? 'rgba(30,50,100,.6)' : b.col; hud.fill();
    hud.lineWidth = 3; hud.strokeStyle = '#fff'; hud.stroke();
    hud.globalAlpha = 1;
    txt(b.label, b.x, b.y + 1, b.small ? 14 : Math.max(11, b.r * 0.32), b.small ? '#fff' : '#22305a', 'center', b.small ? undefined : null);
  }
  // スティック
  const st = Input.stick;
  const ox = st ? st.ox : Input.stickHome.x, oy = st ? st.oy : Input.stickHome.y;
  hud.globalAlpha = st ? 0.7 : 0.4;
  hud.beginPath(); hud.arc(ox, oy, Input.stickR, 0, TAU); hud.fillStyle = 'rgba(30,50,100,.4)'; hud.fill();
  hud.lineWidth = 3; hud.strokeStyle = '#fff'; hud.stroke();
  const kx = st ? clamp(st.x - st.ox, -Input.stickR, Input.stickR) : 0, ky = st ? clamp(st.y - st.oy, -Input.stickR, Input.stickR) : 0;
  hud.beginPath(); hud.arc(ox + kx, oy + ky, Input.stickR * 0.45, 0, TAU); hud.fillStyle = '#fff'; hud.fill();
  hud.globalAlpha = 1;
  if (!st) txt('◀ ハンドル ▶', ox, oy - Input.stickR - 12, 12, '#fff', 'center');
}

function drawResults(W, H, fs, small) {
  const S = Input.safe;
  const P = Race.player;
  hud.fillStyle = 'rgba(20,30,60,.35)'; hud.fillRect(0, 0, W, H);
  if (Race.mode === 'ta') {
    const pw = Math.min(520, W - S.l - S.r - 24);
    txt('タイムアタック けっか', W / 2, S.t + 28, fs * 1.3, '#ffd166', 'center');
    const y = S.t + 64;
    panel(W / 2 - pw / 2, y, pw, small ? 166 : 216, 18);
    txt('タイム　' + fmtTime(P.finishT), W / 2, y + 30, fs * 1.4, '#fff', 'center');
    P.lapTimes.forEach((t, i) => txt('ラップ' + (i + 1) + '　' + fmtTime(t), W / 2, y + 62 + i * fs * 1.2, fs * 0.85, '#e8f0ff', 'center'));
    const sc = Save.course(Game.course);
    txt('ベスト ' + fmtTime(sc.taTotal) + '　ベストラップ ' + fmtTime(sc.taLap), W / 2, y + (small ? 130 : 176), fs * 0.75, '#ffd166', 'center');
    if (Game.newRecord && Game.time % 1 < 0.7) txt('しんきろく！', W / 2 + pw / 2 - 10, y - 4, fs * 1.1, '#ff8a7a', 'right');
    if (Game.ghostSaved) txtFit('ゴーストを ほぞんしたよ（つぎから いっしょに はしる）', W / 2, y + (small ? 150 : 198), fs * 0.62, pw - 20, '#cfe6ff', 'center');
    drawMenu(MENUS.results, W / 2, y + (small ? 176 : 232), Math.min(300, W * 0.5), fs * 0.9);
    return;
  }
  const Lo = resultsLayout(W, H, fs, small);
  const { x0, pw, rh, y0 } = Lo;
  txt('けっか', x0 + pw / 2, y0 - 20, fs * 1.3, '#ffd166', 'center');
  const arr = Race.karts.slice().sort((a, b) => a.rank - b.rank);
  arr.forEach((k, i) => {
    const y = y0 + i * rh;
    const me = k === P;
    const show = Game.stT > i * 0.08;
    if (!show) return;
    // 1 行ずつ 右から すべりこむ
    const sl = (1 - smooth(clamp((Game.stT - i * 0.08) / 0.25, 0, 1))) * 40;
    hud.globalAlpha = clamp((Game.stT - i * 0.08) * 5, 0, 1);
    const xx = x0 + sl;
    panel(xx, y, pw, rh - 3, 10, me ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', me ? '#fff' : 'rgba(255,255,255,.3)');
    const c = me ? '#22305a' : '#fff', st = me ? null : undefined, fz = Math.min(fs * 0.85, rh * 0.5);
    txt(k.rank + 'い', xx + 12, y + rh / 2 - 1, Math.min(fs * 0.9, rh * 0.55), c, 'left', st);
    hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(xx + 62, y + rh / 2 - 1, rh * 0.25, 0, TAU); hud.fill();
    txtFit((Race.net && k.human >= 0 ? (k.human + 1) + 'P ' : '') + k.ch.name, xx + 78, y + rh / 2 - 1, fz, pw - 78 - fs * (Game.cup ? 9.4 : 4.8), c, 'left', st);
    txt(k.estimated ? '--:--.--' : fmtTime(k.finishT), xx + pw - 12 - (Game.cup ? fs * 4.6 : 0), y + rh / 2 - 1, fz, c, 'right', st);
    if (Game.cup) txt('+' + Game.cup.gain[k.charId] + '　' + Game.cup.pts[k.charId], xx + pw - 12, y + rh / 2 - 1, fz * 0.95, me ? '#b0662a' : '#ffd166', 'right', st);
    hud.globalAlpha = 1;
  });
  const mx = Lo.mx;
  const msg = P.rank === 1 ? 'やったね！ 1い！' : P.rank <= 3 ? P.rank + 'い！ ひょうしょうだい！' : 'つぎは もっと上へ！';
  txtFit(msg, mx, Lo.msgY, fs * 1.0, Lo.cw, '#fff', 'center');
  if (Game.newRecord && Game.time % 1 < 0.7) txt('じこベスト！', mx, Lo.msgY + fs * 1.3, fs * 0.9, '#ff8a7a', 'center');
  if (Game.cup) txtFit(CUP.name + ' ' + (Game.cup.idx + 1) + '/' + Game.cup.list.length + '　ごうけい ' + Game.cup.pts[Game.char] + 'てん', mx, Lo.msgY - fs * 1.3, fs * 0.7, Lo.cw, '#ffd166', 'center');
  drawPodiumLabels(podiumChars(), arr.slice(0, 3).map((k) => (k.estimated ? '' : fmtTime(k.finishT))), fs);
  drawMenu(Race.net ? netResultsMenu() : Game.cup ? MENUS.cupResults : MENUS.results, mx, Lo.menuY, Lo.menuW, fs * 0.85);
}

// 結果画面の並べ方：順位の表・表彰台（3D。カメラがここへ映す）・ひとこと・メニュー
//   横長：左に表、右の列に ひとこと（上）・表彰台（まん中）・メニュー（下）
//   縦長：上に表（小さめ）、下に 表彰台・ひとこと・メニュー
function resultsLayout(W, H, fs, small) {
  const S = Input.safe;
  fs = fs || ((H < 500 || W < 700) ? 16 : 20);
  small = small ?? (H < 500 || W < 700);
  const n = Game.state === 'cupEnd' ? MENUS.cupEnd.length : Race.net ? netResultsMenu().length : Game.cup ? MENUS.cupResults.length : MENUS.results.length;
  const mh = fs * 0.85 * 2.1, menuH = n * (mh + 8) - 8;
  const o = {};
  if (H > W * 1.1) {
    // 縦長
    o.pw = W - S.l - S.r - 24; o.x0 = S.l + 12;
    o.y0 = S.t + 48; o.rh = clamp((H - S.t - S.b) * 0.36 / 8, 24, 34);
    o.mx = W / 2; o.cw = W - 40; o.menuW = Math.min(300, W * 0.7);
    o.menuY = H - S.b - 12 - menuH;
    const top = o.y0 + o.rh * 8 + 8;
    o.msgY = o.menuY - fs * (Game.newRecord && Game.state === 'results' ? 2.8 : 1.4);
    o.pod = { x: S.l + 10, y: top, w: W - S.l - S.r - 20, h: Math.max(80, o.msgY - fs - top) };
  } else {
    const cw = Math.min(280, W * 0.34);
    o.pw = Math.min(520, W - S.l - S.r - 32 - cw - 16);
    o.x0 = S.l + 16 + Math.max(0, (W - S.l - S.r - 32 - o.pw - cw - 16) / 2);
    o.y0 = S.t + 44; o.rh = small ? (H - S.t - S.b - 56) / 8 : 34;
    o.mx = o.x0 + o.pw + 16 + cw / 2; o.cw = cw; o.menuW = Math.min(240, cw - 10);
    o.menuY = H - S.b - 12 - menuH;
    o.msgY = S.t + (Game.cup || Game.state === 'cupEnd' ? 46 : 30);
    const top = o.msgY + fs * 1.6;
    o.pod = { x: o.mx - cw / 2, y: top, w: cw, h: Math.max(80, o.menuY - 8 - top) };
  }
  return o;
}
// 表彰台の 3 人の上に 順位と名前（3D の位置を画面へ）
function drawPodiumLabels(chars, sub, fs) {
  if (!chars || !R.ok) return;
  chars.forEach((cid, r) => {
    const t0 = 0.3 + (2 - r) * 0.35 + 0.4;
    if (Game.stT < t0 || cid === undefined) return;
    const s = podiumSpot(r);
    const q = project([s[0], s[1] + 2.3, s[2]]);
    if (!q) return;
    hud.globalAlpha = clamp((Game.stT - t0) * 4, 0, 1);
    const ch = CHARS[cid], me = cid === Game.char;
    txt((r + 1) + 'い', q[0], q[1] - fs * 0.9, fs * (r === 0 ? 1.15 : 0.95), ['#ffd166', '#e8eefc', '#f0b27a'][r], 'center', '#22305a');
    txt(ch.name, q[0], q[1] + fs * 0.25, fs * 0.72, me ? '#ffd166' : '#fff', 'center', '#22305a');
    if (sub && sub[r]) txt(sub[r], q[0], q[1] + fs * 1.15, fs * 0.6, '#e8f0ff', 'center', '#22305a');
    hud.globalAlpha = 1;
  });
}

// ---------------- メインループ ----------------
let lastT = performance.now();
const debug = { manual: false };
function frame(now) {
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.1) dt = 0.1;
  Game.fps = lerp(Game.fps, 1 / Math.max(dt, 1e-3), 0.05);
  const t0 = performance.now();
  if (!debug.manual) stepFrame(dt);
  Music.update();
  const t1 = performance.now();
  render();
  const t2 = performance.now();
  drawHud();
  clearPressed();
  Game.cpuMs = lerp(Game.cpuMs, (t1 - t0) + (performance.now() - t2), 0.05);
  requestAnimationFrame(frame);
}
function stepFrame(dt) {
  pollInput();
  const netRace = Race.net && NetSim.on;
  if (netRace) NetSim.local.poll();
  else if (Race.player && Race.player.ctrl.poll) Race.player.ctrl.poll();
  update(dt);
  const S = Game.state;
  const run = S === 'title' || S === 'settings' || S === 'race' || S === 'results' || S === 'cupEnd' || S === 'chars' || S === 'class' || S === 'course' || S === 'net' || S === 'bRule' || S === 'bArena';
  // 通信対戦は 88_net.js の NetSim.tick が進める（入力のやりとり・巻き戻し・時間あわせ）。ポーズ中も止めない
  if (netRace) { if (S === 'intro' || S === 'race' || S === 'pause' || S === 'results') NetSim.tick(dt); }
  else if (run && Race.state !== 'idle') Race.update(dt);
  // タイトルの背景のレースは、終わったらやり直す
  if ((S === 'title' || S === 'settings' || S === 'chars' || S === 'class' || S === 'course' || S === 'net') && Race.mode === 'demo' && Race.raceT > 200) startDemo();
  if (S !== 'pause' || netRace) {
    Fx.update(dt);
    Confetti.update(dt);
    Skids.update(dt);
    for (const k of Race.karts) kartVisual(k, dt);
    // 表彰台の紙ふぶき：結果が出てから 少しずつ
    const pod = podiumChars();
    if (pod && Game.stT < 5 && Math.floor((Game.stT - dt) * 1.6) !== Math.floor(Game.stT * 1.6)) {
      const pp = podiumPos();
      Confetti.burst(pp[0] + (Math.random() - 0.5) * 4, pp[1] + 6, pp[2] + (Math.random() - 0.5) * 2, 30, 3);
    }
  }
  Ghost.update();
  updateCamera(dt);
  const P = Race.player;
  const active = !!P && (S === 'race' || S === 'intro') && !P.rescue;
  Engine.update(active, P ? clamp(Math.abs(P.spd) / Race.cls.top, 0, 1.4) : 0, P && P.boostT > 0, P && P.drift ? 1 + P.driftLv : 0, P && !P.grounded);
}

function boot() {
  try {
    initGL();
    if (R.ok) { buildModels(); }
  } catch (e) {
    R.ok = false;
    console.error(e);
  }
  readSafeArea();
  Course.build(0);
  startDemo();
  window.KART = {
    Game, Race, Track, Course, Cam, Input, R, Perf, Sound, Music, BgmTrack, Engine, CHARS, CLASSES, Save, Items, debug,
    Net, NetSim, NetCode, NetUI, Ghost, Confetti, Skids, Battle, Arena, BattleUI, ARENA_LIST,
    simulate, startRace, startDemo, goTitle, setState, startCup, COURSES, COURSE_LIST, setupAI,
    renderOnly() { render(); drawHud(); }, kartPos, menuRects, makeKartInput, localController, cpuController, remoteController,
    // 入力を入れたまま 時間を進める（debug.manual = true のとき）
    step(sec) { const n = Math.round(sec / (1 / 60)); for (let i = 0; i < n; i++) stepFrame(1 / 60); render(); drawHud(); clearPressed(); },
  };
  requestAnimationFrame(frame);
}
function buildModels() {
  buildKartModels();
  buildCharModels();
}
boot();
