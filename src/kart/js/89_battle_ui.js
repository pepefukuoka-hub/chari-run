// バトルの画面：ルール選び・アリーナ選び・HUD・けっか・3D の ふうせん と ほしのかけら
// 90_game.js からは ここの関数を呼ぶだけ（バトル専用の描画は ここにまとめる）
// 進み方：タイトル →「バトル」→ ルール（とCPUのつよさ）→ アリーナ → キャラ → スタート
const BattleUI = {
  rule: 0, arena: 0, rows: 3, sel: 0, selT: 0,
  // セーブ（kart-save の battle：{ 'アリーナid-ルール': { win, play } }）
  rec(id, rule) {
    if (!Save.data.battle) Save.data.battle = {};
    const key = id + '-' + rule;
    if (!Save.data.battle[key]) Save.data.battle[key] = { win: 0, play: 0 };
    return Save.data.battle[key];
  },
};
// タイトルで「バトル」を えらんだとき（前回の えらびを 読む）
function openBattleMenu() {
  const L = Save.data.last || {};
  BattleUI.rule = L.bRule === 1 ? 1 : 0;
  BattleUI.arena = clamp(L.bArena | 0, 0, ARENA_LIST.length - 1);
  Game.mode = 'battle';
  setState('bRule'); Game.sel = BattleUI.rule;
  BattleUI.selT = 0;
  startBattleDemo();
}

// ---------------- はじめる ----------------
function startBattle() {
  Save.data.last.char = Game.char; Save.data.last.cls = Game.cls;
  Save.data.last.bRule = BattleUI.rule; Save.data.last.bArena = BattleUI.arena; Save.write();
  Game.cup = null;
  Game.course = ARENA_LIST[BattleUI.arena];
  const chars = [Game.char];
  for (let c = 0; c < CHARS.length; c++) if (c !== Game.char) chars.push(c);
  Race.setup({ mode: 'battle', rule: BattleUI.rule, cls: Game.cls, course: Game.course, chars, playerIndex: 0 });
  Game.newRecord = null; Game.bSaved = false;
  setState('intro');
  Music.setStyle({ bpm: 156, key: 2 });
  BgmTrack.stop();
}
// うしろで CPU だけのバトル（ルール・アリーナ選びの背景）
function startBattleDemo() {
  const chars = [0, 1, 2, 3, 4, 5, 6, 7];
  Game.course = ARENA_LIST[BattleUI.arena];
  Race.setup({ mode: 'battle', rule: 1, cls: 1, course: Game.course, chars, playerIndex: -1, seed: 4321 + Math.floor(Math.random() * 1000) });
  Race.startNow();
  Game.demoT = 0; Game.demoK = 0;
  Music.setStyle({ bpm: 132, key: -2 });
}
function battleIntroText() {
  return BATTLE_RULES[Battle.rule].name + '　' + Race.cls.name + (Race.net ? '' : '　CPU 7人');
}
// カメラで追うカート：自分が脱落したら、のこっている いちばん上の人
function battleViewKart() {
  const P = Race.player;
  if (!P || !P.bOut) return P;
  let best = null;
  for (const k of Race.karts) if (!k.bOut && (!best || k.rank < best.rank)) best = k;
  return best || P;
}

// ---------------- ルール・アリーナ選び ----------------
function updateBattleSel(S, dt) {
  const U = BattleUI;
  if (S === 'bRule') {
    let r = Game.sel;
    if (Input.upP) r = (r + 2) % 3;
    if (Input.downP) r = (r + 1) % 3;
    if (r !== Game.sel) { Game.sel = r; Sound.play('cursor'); }
    let ok = Input.okP;
    if (Game.sel === 2 && (Input.leftP || Input.rightP)) { Game.cls = (Game.cls + (Input.leftP ? 2 : 1)) % 3; Sound.play('cursor'); }
    if (Input.tapP) for (const m of menuRects) if (hitRect(m)) {
      if (m.cls !== undefined) { Game.cls = m.cls; Game.sel = 2; Sound.play('cursor'); }
      else if (m.i === Game.sel) ok = true;
      else { Game.sel = m.i; Sound.play('cursor'); }
    }
    if (Game.sel < 2) U.rule = Game.sel;
    if (ok) {
      Sound.play('select');
      if (Game.sel === 2) Game.cls = (Game.cls + 1) % 3;
      else { setState('bArena'); Game.sel = U.arena; }
    }
    if (Input.backP) { setState('title'); Game.sel = 3; startDemo(); }
  } else if (S === 'bArena') {
    const n = ARENA_LIST.length;
    let c = U.arena;
    if (Input.upP) c = (c + n - 1) % n;
    if (Input.downP) c = (c + 1) % n;
    let ok = Input.okP;
    if (Input.tapP) for (const m of menuRects) if (m.i >= 0 && hitRect(m)) { if (m.i === c) ok = true; else c = m.i; }
    if (c !== U.arena) { U.arena = c; U.selT = 0; Sound.play('cursor'); }
    U.selT += dt;
    if (U.selT > 0.35 && Course.id !== ARENA_LIST[U.arena]) startBattleDemo();
    if (ok) { Sound.play('select'); setState('chars'); Game.sel = Game.char; }
    if (Input.backP) { setState('bRule'); Game.sel = U.rule; }
  }
  // うしろのバトルが おわったら やりなおす
  if (Race.mode === 'battle' && !Race.player && Race.state === 'done') startBattleDemo();
}
function drawBattleSel(W, H, fs, small) {
  const S = Input.safe, U = BattleUI;
  hud.fillStyle = 'rgba(20,30,60,.25)'; hud.fillRect(0, 0, W, H);
  menuRects.length = 0;
  if (Game.state === 'bRule') {
    txt('バトル：ルールをえらぶ', W / 2, S.t + 24, fs * 1.1, '#fff', 'center');
    const bw = Math.min(520, W * 0.7), bh = small ? 62 : 80, x = W / 2 - bw / 2;
    BATTLE_RULES.forEach((r, i) => {
      const y = S.t + (small ? 48 : 64) + i * (bh + 8), on = i === Game.sel;
      panel(x, y, bw, bh, 16, on ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.6)', on ? '#fff' : 'rgba(255,255,255,.4)');
      // ルールの絵
      if (i === 0) drawBalloonIcon(x + 30, y + bh / 2, bh * 0.36, '#ff7593');
      else drawFragIcon(x + 30, y + bh / 2, bh * 0.36);
      txt(r.name, x + 60, y + bh * 0.32, fs * 1.05, on ? '#22305a' : '#fff', 'left', on ? null : undefined);
      txtFit(r.short, x + 60, y + bh * 0.7, fs * 0.68, bw - 72, on ? '#55628a' : '#e8f0ff', 'left', null);
      menuRects.push({ x, y, w: bw, h: bh, i });
    });
    // CPU のつよさ
    const y = S.t + (small ? 48 : 64) + 2 * (bh + 8), on = Game.sel === 2;
    panel(x, y, bw, small ? 40 : 48, 14, on ? 'rgba(255,209,102,.35)' : 'rgba(30,50,100,.5)', on ? '#fff' : 'rgba(255,255,255,.3)');
    txt('CPUの つよさ', x + 14, y + (small ? 20 : 24), fs * 0.8, '#fff', 'left');
    const cw = (bw - 150) / 3;
    CLASSES.forEach((c, i) => {
      const bx = x + 140 + i * cw, by = y + 5, bh2 = (small ? 40 : 48) - 10, sel = Game.cls === i;
      panel(bx, by, cw - 6, bh2, bh2 / 2, sel ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', sel ? '#fff' : 'rgba(255,255,255,.4)');
      txt(c.name, bx + (cw - 6) / 2, by + bh2 / 2 + 1, fs * 0.75, sel ? '#22305a' : '#fff', 'center', sel ? null : undefined);
      menuRects.push({ x: bx, y: by, w: cw - 6, h: bh2, i: 2, cls: i });
    });
    txt(Input.touchMode ? 'もういちど タップで けってい' : '↑↓ でえらぶ　←→ つよさ　Enter でけってい　Esc でもどる', W / 2, H - S.b - 14, fs * 0.65, '#fff', 'center');
  } else {
    txt('バトル：アリーナをえらぶ', W / 2, S.t + 24, fs * 1.1, '#fff', 'center');
    const n = ARENA_LIST.length, top = S.t + (small ? 46 : 60), bh = small ? 44 : 56;
    const lw = Math.min(320, (W - S.l - S.r) * 0.42), lx = Math.max(S.l + 12, W / 2 - lw - 10);
    for (let r = 0; r < n; r++) {
      const y = top + r * (bh + 6), on = r === U.arena;
      panel(lx, y, lw, bh, 14, on ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', on ? '#fff' : 'rgba(255,255,255,.4)');
      txtFit(COURSES[ARENA_LIST[r]].name, lx + 14, y + bh / 2 + 1, fs * 0.95, lw - 24, on ? '#22305a' : '#fff', 'left', on ? null : undefined);
      menuRects.push({ x: lx, y, w: lw, h: bh, i: r });
    }
    const px = lx + lw + 14, pw = Math.min(300, W - S.r - px - 12), py = top, ph = Math.min(H - S.b - top - 30, small ? 270 : 330);
    if (pw > 120) {
      const def = COURSES[ARENA_LIST[U.arena]];
      panel(px, py, pw, ph, 16);
      txtFit(def.short, px + 12, py + 20, fs * 0.66, pw - 24, '#fff', 'left');
      const rec = BattleUI.rec(def.id, U.rule);
      txtFit(BATTLE_RULES[U.rule].name + '　かち ' + rec.win + ' / ' + rec.play + ' かい', px + 12, py + 20 + fs * 1.1, fs * 0.62, pw - 24, '#ffd166', 'left');
      const ms = Math.min(pw - 24, ph - fs * 2.6 - 12);
      if (ms > 40) drawArenaMap(def, px + pw / 2 - ms / 2, py + fs * 2.4 + 6, ms, false);
    }
    txt(Input.touchMode ? 'もういちど タップで けってい' : '↑↓ でえらぶ　Enter / X でけってい', W / 2, H - S.b - 14, fs * 0.65, '#fff', 'center');
  }
  backBtn(W, H);
}

// アリーナの形（上から。北が上で、ミニマップと同じ向き）。karts = true で カートの点も
function drawArenaMap(def, x, y, size, karts, alpha = 1) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of def.pieces) {
    const r = p.k === 'sec' ? p.r1 : Math.hypot(p.hw, p.hd);
    x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); z0 = Math.min(z0, p.z - r); z1 = Math.max(z1, p.z + r);
  }
  const sc = (size - 8) / Math.max(x1 - x0, z1 - z0);
  const cx = x + size / 2, cy = y + size / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const M = (wx, wz) => [cx - (wx - mx) * sc, cy - (wz - mz) * sc];
  hud.save();
  hud.globalAlpha = alpha;
  const lo = Track.def === def ? Track.minY : 0, hi = def.hiY ?? 3;
  for (const p of def.pieces) {
    const h = p.k === 'ramp' ? (p.y0 + p.y1) / 2 : p.y;
    const t = clamp((h - lo) / Math.max(1, hi - lo), 0, 1);
    hud.fillStyle = p.dash ? '#ffb347' : p.ice ? '#cfeeff' : p.k === 'ramp' ? '#ffd166' : `rgb(${(200 + 40 * t) | 0},${(210 + 30 * t) | 0},${(235 + 15 * t) | 0})`;
    hud.beginPath();
    if (p.k === 'sec') {
      const [px, py] = M(p.x, p.z);
      if (p.full) { hud.arc(px, py, p.r1 * sc, 0, TAU); if (p.r0 > 0.5) hud.arc(px, py, p.r0 * sc, TAU, 0, true); }
      else { hud.arc(px, py, p.r1 * sc, p.a0 + Math.PI, p.a1 + Math.PI); hud.arc(px, py, p.r0 * sc, p.a1 + Math.PI, p.a0 + Math.PI, true); hud.closePath(); }
    } else {
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => {
        const lx = a * p.hw, lz = b * p.hd;
        const [px, py] = M(p.x + lx * p.rc - lz * p.rs, p.z + lx * p.rs + lz * p.rc);
        if (i === 0) hud.moveTo(px, py); else hud.lineTo(px, py);
      });
      hud.closePath();
    }
    hud.fill('evenodd');
    hud.lineWidth = 1; hud.strokeStyle = 'rgba(40,50,90,.5)'; hud.stroke();
  }
  if (karts && Track.def === def) {
    // くじ箱
    for (const b of Track.boxes) { if (b.gone > 0) continue; const [px, py] = M(b.x, b.z); hud.fillStyle = '#ffd166'; hud.fillRect(px - 1.5, py - 1.5, 3, 3); }
    if (Battle.rule === 1) for (const f of Battle.frags) { const [px, py] = M(f.x, f.z); hud.fillStyle = '#b98cff'; hud.fillRect(px - 1.5, py - 1.5, 3, 3); }
    const P = Race.player;
    for (const k of Race.karts) {
      if (k.bOut || k === P) continue;
      const [px, py] = M(k.x, k.z);
      hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(px, py, 3.5, 0, TAU); hud.fill();
      hud.lineWidth = 1.5; hud.strokeStyle = '#22305a'; hud.stroke();
    }
    if (P && !P.bOut) {
      const [px, py] = M(P.x, P.z);
      hud.translate(px, py); hud.rotate(-P.yaw);
      hud.fillStyle = '#ffd166'; hud.strokeStyle = '#22305a'; hud.lineWidth = 2;
      hud.beginPath(); hud.moveTo(0, -7); hud.lineTo(5, 5); hud.lineTo(-5, 5); hud.closePath(); hud.fill(); hud.stroke();
    }
  }
  hud.restore();
}

// ---------------- HUD の絵 ----------------
function drawBalloonIcon(x, y, s, col, empty) {
  hud.save();
  hud.lineWidth = Math.max(1.5, s * 0.1);
  hud.strokeStyle = empty ? 'rgba(255,255,255,.5)' : '#22305a';
  hud.beginPath(); hud.moveTo(x, y + s * 0.5); hud.quadraticCurveTo(x - s * 0.15, y + s * 0.8, x, y + s * 1.0); hud.stroke();
  hud.beginPath(); hud.ellipse(x, y, s * 0.4, s * 0.5, 0, 0, TAU);
  hud.fillStyle = empty ? 'rgba(30,50,100,.35)' : col; hud.fill(); hud.stroke();
  if (!empty) { hud.fillStyle = 'rgba(255,255,255,.7)'; hud.beginPath(); hud.ellipse(x - s * 0.14, y - s * 0.2, s * 0.08, s * 0.14, -0.4, 0, TAU); hud.fill(); }
  hud.restore();
}
function drawFragIcon(x, y, s) {
  hud.save();
  hud.translate(x, y);
  hud.lineWidth = Math.max(1.5, s * 0.08); hud.strokeStyle = '#22305a';
  const g = hud.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
  g.addColorStop(0, '#fff6b0'); g.addColorStop(0.5, '#b98cff'); g.addColorStop(1, '#7fe6ff');
  hud.fillStyle = g;
  hud.beginPath(); hud.moveTo(0, -s * 0.55); hud.lineTo(s * 0.38, -s * 0.1); hud.lineTo(0, s * 0.55); hud.lineTo(-s * 0.38, -s * 0.1); hud.closePath();
  hud.fill(); hud.stroke();
  hud.beginPath(); hud.moveTo(-s * 0.38, -s * 0.1); hud.lineTo(s * 0.38, -s * 0.1); hud.stroke();
  hud.restore();
}
const fmtClock = (t) => { const s = Math.ceil(Math.max(0, t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function drawBattleHud(W, H, fs, small, intro) {
  const S = Input.safe, P = Race.player;
  if (!P) return;
  const pad = small ? 8 : 14, L = S.l + pad, T0 = S.t + pad, B = Battle;
  // アイテム枠
  const ib = small ? 56 : 72;
  if (!P.bOut) {
    panel(L, T0, ib, ib, 14, 'rgba(255,255,255,.35)', '#fff');
    if (P.roll > 0) {
      const k = ITEM_KEYS[Math.floor(Game.time * 14) % ITEM_KEYS.length];
      drawItemIcon(k, L + ib / 2, T0 + ib / 2, ib * 0.9);
      if (Math.floor(Game.time * 14) !== Game.lastRollTick) { Game.lastRollTick = Math.floor(Game.time * 14); Sound.play('roll'); }
    } else if (P.item) {
      drawItemIcon(P.item, L + ib / 2, T0 + ib / 2, ib * 0.9);
      if (P.itemN > 1) txt('×' + P.itemN, L + ib - 4, T0 + ib - 8, fs * 0.8, '#fff', 'right');
    }
  }
  // 自分の ふうせん／かけら
  const sx = L + ib + 14;
  if (B.rule === 0) {
    const s = small ? 22 : 28;
    for (let i = 0; i < BATTLE_RULES[0].bal; i++) drawBalloonIcon(sx + s * 0.5 + i * s * 1.0, T0 + s * 0.7, s, P.ch.ui, i >= P.bal);
  } else {
    drawFragIcon(sx + 14, T0 + 20, small ? 30 : 38);
    txt('×' + P.kira, sx + 34, T0 + 22, fs * 1.4, '#fff', 'left');
  }
  // 時間と のこり人数
  const tl = B.timeLeft, warn = tl < 10.5 && !B.over, ty = T0 + (Race.net ? 24 : 16); // 通信のときは上に「つうしん」の文字
  txt(fmtClock(tl), W / 2, ty, fs * (warn ? 1.6 : 1.3), warn && Game.time % 0.5 < 0.25 ? '#ff8a7a' : '#fff', 'center');
  if (B.rule === 0) {
    const alive = Race.karts.filter((k) => !k.bOut).length;
    txt('のこり ' + alive + '人', W / 2, ty + fs * 1.4, fs * 0.8, '#ffd166', 'center');
  } else {
    txt(P.bPlace + 'い', W / 2, ty + fs * 1.4, fs * 0.9, P.bPlace === 1 ? '#ffd166' : '#fff', 'center');
  }
  // ミニマップ
  const ms = small ? 104 : 150;
  const mx = W - S.r - pad - ms - (Input.touchMode ? 0 : 0), my = T0 + (small ? 42 : 54);
  rrect(mx - 4, my - 4, ms + 8, ms + 8, 12); hud.fillStyle = 'rgba(30,50,100,.35)'; hud.fill();
  drawArenaMap(Track.def, mx, my, ms, true, 0.95);
  // みんなの ようす（左。順位の順）
  const rows = Race.karts.slice().sort((a, b) => a.rank - b.rank);
  const rh = small ? 14 : 17, ry = T0 + ib + 10, rw = small ? 120 : 150;
  panel(L - 4, ry - 4, rw, rows.length * rh + 8, 8, 'rgba(30,50,100,.35)', null);
  rows.forEach((k, i) => {
    const y = ry + i * rh + rh / 2, me = k === P;
    hud.globalAlpha = k.bOut ? 0.45 : 1;
    hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(L + 6, y, rh * 0.3, 0, TAU); hud.fill();
    txtFit((Race.net && k.human >= 0 ? (k.human + 1) + 'P ' : '') + k.ch.name, L + 16, y + 1, rh * 0.72, rw - 58, me ? '#ffd166' : '#fff', 'left');
    if (B.rule === 0) {
      if (k.bOut) txt('アウト', L + rw - 10, y + 1, rh * 0.7, '#ccd', 'right');
      else for (let b = 0; b < k.bal; b++) { hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(L + rw - 12 - b * (rh * 0.75), y, rh * 0.3, 0, TAU); hud.fill(); hud.lineWidth = 1; hud.strokeStyle = '#fff'; hud.stroke(); }
    } else txt(String(k.kira), L + rw - 12, y + 1, rh * 0.8, me ? '#ffd166' : '#fff', 'right');
    hud.globalAlpha = 1;
  });
  // カウントダウン
  if (Race.state === 'countdown') {
    const c = Math.ceil(Race.cdT), f = Race.cdT - Math.floor(Race.cdT);
    const sz = (small ? 80 : 120) * (0.8 + f * 0.4);
    if (c <= 3 && c >= 1) txt(String(c), W / 2, H * 0.36, sz, ['#ff8a7a', '#ffd166', '#8ee06a'][3 - c] || '#fff', 'center', '#22305a');
    if (Race.cdT > 1.0) txt(B.rule === 0 ? 'ふうせんを まもりながら、アイテムを当てよう！' : 'ほしのかけらを たくさん あつめよう！', W / 2, H * 0.52, fs * 0.8, '#fff', 'center');
  } else if (Race.state === 'race' && Race.raceT < 1.0) {
    txt('バトル スタート！', W / 2, H * 0.36, (small ? 48 : 72) * (1 + (1 - Race.raceT) * 0.2), '#ffd166', 'center', '#22305a');
  }
  // できごと
  let my2 = H * 0.3;
  for (const m of Game.msg) {
    const a = clamp(Math.min(m.t * 6, (m.dur - m.t) * 3), 0, 1);
    hud.globalAlpha = a;
    txt(m.text, W / 2, my2, fs * 1.7, m.col, 'center', '#22305a');
    hud.globalAlpha = 1;
    my2 += fs * 2.1;
  }
  // 脱落して 見ているとき・決着
  if (B.over) {
    const w = B.winner >= 0 ? Race.karts[B.winner] : null;
    const t = w ? (w === P ? 'やったね！ かち！' : w.ch.name + ' の かち！') : 'ひきわけ！';
    txt('そこまで！', W / 2, H * 0.5, fs * 2.2, '#ffd166', 'center', '#22305a');
    txt(t, W / 2, H * 0.5 + fs * 2.4, fs * 1.3, '#fff', 'center');
  } else if (P.bOut) {
    const v = battleViewKart();
    txt('おうえん中…', W / 2, H * 0.62, fs * 1.3, '#fff', 'center');
    if (v && v !== P) txt(v.ch.name + ' を見ています', W / 2, H * 0.62 + fs * 1.4, fs * 0.8, '#e8f0ff', 'center');
  }
  if (Race.net) { drawNameTags(W, H); drawNetStatus(W, H, fs); }
  if (!P.bOut && (Input.touchMode || (Input.hasTouch && !Input.padOn && Input.keys.size === 0))) drawTouchUI(intro);
  else if (P.bOut && (Input.touchMode || Input.hasTouch)) {
    // ポーズのボタンだけ
    const b = Input.btns.pause;
    if (b) { hud.globalAlpha = 0.6; hud.beginPath(); hud.arc(b.x, b.y, b.r, 0, TAU); hud.fillStyle = 'rgba(30,50,100,.6)'; hud.fill(); hud.lineWidth = 3; hud.strokeStyle = '#fff'; hud.stroke(); hud.globalAlpha = 1; txt(b.label, b.x, b.y + 1, 14, '#fff', 'center'); }
  }
}

// できごと（90_game.js の 'race' の中から 1 つずつ）
function battleEvent(e) {
  const P = Race.player, k = Race.karts[e.k];
  if (e.kind === 'bpop' && k === P) showMsg(e.n > 0 ? 'ふうせんが われた！ のこり ' + e.n : 'ふうせんが ぜんぶ われた…', 1.6, '#ff8a7a');
  else if (e.kind === 'bout' && k !== P && k) showMsg(k.ch.name + ' アウト！', 1.4, '#cfe0ff');
  else if (e.kind === 'bout' && k === P) { showMsg('おうえん席へ…', 2, '#cfe0ff'); }
  else if (e.kind === 'bdrop' && k === P) showMsg('かけらを ' + e.n + 'こ おとした！', 1.5, '#ff8a7a');
  else if (e.kind === 'bend') {
    Sound.play(e.k === (P ? P.id : -9) ? 'goal' : 'lose');
    Music.setStyle({ bpm: 120, key: 0 });
    if (!Race.net && !Game.bSaved && P) {
      Game.bSaved = true;
      const r = BattleUI.rec(Course.id, Battle.rule);
      r.play++;
      if (e.k === P.id) r.win++;
      Save.write();
    }
  }
}

// ---------------- けっか ----------------
function drawBattleResults(W, H, fs, small) {
  const P = Race.player, B = Battle;
  hud.fillStyle = 'rgba(20,30,60,.35)'; hud.fillRect(0, 0, W, H);
  // 並べ方は レースの結果と同じ（90_game.js の resultsLayout。表彰台も同じ場所に映る）
  const Lo = resultsLayout(W, H, fs, small);
  const { x0, pw, rh, y0 } = Lo;
  txtFit('バトルの けっか（' + BATTLE_RULES[B.rule].name + '）', x0 + pw / 2, y0 - 20, fs * 1.2, pw, '#ffd166', 'center');
  const arr = Race.karts.slice().sort((a, b) => a.rank - b.rank);
  const score = (k) => (B.rule === 0 ? (k.bOut ? fmtClock(k.bOutT) + ' で アウト' : 'ふうせん ' + k.bal + 'こ') : 'かけら ' + k.kira + 'こ');
  arr.forEach((k, i) => {
    if (Game.stT < i * 0.08) return;
    const sl = (1 - smooth(clamp((Game.stT - i * 0.08) / 0.25, 0, 1))) * 40;
    hud.globalAlpha = clamp((Game.stT - i * 0.08) * 5, 0, 1);
    const y = y0 + i * rh, me = k === P, xx = x0 + sl;
    panel(xx, y, pw, rh - 3, 10, me ? 'rgba(255,209,102,.95)' : 'rgba(30,50,100,.55)', me ? '#fff' : 'rgba(255,255,255,.3)');
    const c = me ? '#22305a' : '#fff', st = me ? null : undefined, fz = Math.min(fs * 0.85, rh * 0.5);
    txt(k.bPlace + 'い', xx + 12, y + rh / 2 - 1, Math.min(fs * 0.9, rh * 0.55), c, 'left', st);
    hud.fillStyle = k.ch.ui; hud.beginPath(); hud.arc(xx + 62, y + rh / 2 - 1, rh * 0.25, 0, TAU); hud.fill();
    txtFit((Race.net && k.human >= 0 ? (k.human + 1) + 'P ' : '') + k.ch.name, xx + 78, y + rh / 2 - 1, fz, pw - 78 - fs * 6.4, c, 'left', st);
    txt(score(k), xx + pw - 12, y + rh / 2 - 1, fz * 0.95, c, 'right', st);
    hud.globalAlpha = 1;
  });
  const msg = P.bPlace === 1 ? (B.winner === P.id ? 'やったね！ かち！' : 'ひきわけ！') : P.bPlace <= 3 ? P.bPlace + 'い！ おしい！' : 'つぎは かとう！';
  txtFit(msg, Lo.mx, Lo.msgY, fs * 1.0, Lo.cw, '#fff', 'center');
  drawPodiumLabels(podiumChars(), arr.slice(0, 3).map(score), fs);
  drawMenu(Race.net ? netResultsMenu() : MENUS.results, Lo.mx, Lo.menuY, Lo.menuW, fs * 0.85);
}

// ---------------- 3D：ふうせん と ほしのかけら ----------------
const BattleModels = { balloon: null, string: null, frag: null };
function buildBattleModels() {
  if (BattleModels.balloon || !R.ok) return;
  {
    const g = new Geo();
    g.sphere(T(0, 0.62, 0, 0.5, 0.62, 0.5), (p) => mixc([0.82, 0.82, 0.82], [1, 1, 1], clamp(p[1] * 0.5 + 0.5, 0, 1)), 12, 8);
    g.sphere(T(-0.17, 0.85, 0.36, 0.09, 0.14, 0.05), [1.6, 1.6, 1.6], 5, 3); // てかり（色をかけても 白っぽく）
    g.cyl(T(0, -0.02, 0, 0.09, 0.1, 0.09), [0.8, 0.8, 0.8], 6, { top: 0.3 });
    BattleModels.balloon = g.mesh();
  }
  BattleModels.string = new Geo().cyl(T(0, 0, 0, 0.025, 1, 0.025), [0.95, 0.95, 0.9], 4).mesh();
  {
    const g = new Geo();
    const c = (p) => mixc(hex(0x7fe6ff), hex(0xfff6b0), clamp(p[1] * 0.8 + 0.5, 0, 1));
    g.sphere(T(0, 0, 0, 0.42, 0.62, 0.42), c, 4, 2, { flat: true });
    g.sphere(T(0, 0, 0, 0.3, 0.3, 0.3, 0.4), hex(0xb98cff), 4, 2, { flat: true });
    BattleModels.frag = g.mesh();
  }
}
const _btint = [1, 1, 1];
function drawBattleWorld(t) {
  if (Race.mode !== 'battle') return;
  buildBattleModels();
  const B = Battle;
  if (B.rule === 0) {
    const view = battleViewKart();
    for (const k of Race.karts) {
      if (k.bOut || k.bal <= 0) continue;
      // 当たった直後は 点める（カートと同じ）
      if (k.hitCool > 0 && k.spinT <= 0 && Math.floor(t * 16) % 2 === 0 && R.pass !== 'shadow') continue;
      const p = kartPos(k);
      const fx = Math.sin(p[3]), fz = Math.cos(p[3]), rx = -fz, rz = fx;
      const c = hexToRgb(k.ch.ui);
      _btint[0] = c[0] * 1.1; _btint[1] = c[1] * 1.1; _btint[2] = c[2] * 1.1;
      // カメラが追っているカートは、まうしろの見通しを ふさがないよう 小さく 左右へ広げる
      const mine = k === view && (Game.state === 'race' || Game.state === 'pause');
      const sc = mine ? 0.55 : 1, spread = mine ? 1.05 : 0.75, back = mine ? 0.5 : 1.05, hy = mine ? 1.45 : 2.0;
      for (let i = 0; i < k.bal; i++) {
        let side = (i - (k.bal - 1) / 2) * spread;
        if (mine && k.bal === 1) side = 0.9;
        const bob = Math.sin(t * 2.4 + i * 1.7 + k.id) * 0.1;
        const bx = p[0] - fx * back + rx * side, bz = p[2] - fz * back + rz * side, by = p[1] + hy + bob + Math.abs(side) * -0.15;
        drawMesh(BattleModels.balloon, Tt(bx, by, bz, sc, sc, sc, t * 0.5 + i, Math.sin(t * 1.7 + i) * 0.12, side * 0.2), _btint);
        // ひも（カートのうしろから ふうせんの下へ）
        const ax = p[0] - fx * 0.75, ay = p[1] + 0.75, az = p[2] - fz * 0.75;
        drawMesh(BattleModels.string, alignY([ax, ay, az], [bx - ax, by - ay, bz - az], 1, Math.hypot(bx - ax, by - ay, bz - az), 1));
      }
    }
  } else {
    for (const f of B.frags) {
      const s = f.t < 0.3 ? f.t / 0.3 : 1;
      drawMesh(BattleModels.frag, Tt(f.x, f.y + Math.sin(t * 3 + f.x) * 0.12, f.z, s, s, s, t * 2 + f.z), WHITE, 0.35);
    }
  }
}
function drawBattleGlows(t) {
  if (Race.mode !== 'battle' || Battle.rule !== 1) return;
  for (const f of Battle.frags) {
    Sprites.add(f.x, f.y, f.z, 1.5, 1, 0.75, 0.6, 1, 0.45);
    if (f.vy === 0) drawShadow(f.x, f.y - 0.6, f.z, 0.5, 0.25);
  }
}
