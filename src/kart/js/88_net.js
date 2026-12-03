// ともだちと たいせん（オンライン対戦）
//
// つなぎ方：WebRTC の DataChannel でスマホどうしを直接つなぐ（サーバーなし。STUN だけ使う。TURN はない）
//   ホストが「あいことば」（offer の SDP を短くしたもの）を作る → 相手が貼りつけて「へんじ」（answer）を作る → ホストが貼りつける
//   ICE の候補を集め終わってから SDP をまとめるので、やりとりは この 1 往復だけ
//   3〜4人のときは ホストが まんなか（スター型）。ゲストは ホストとだけつながり、ほかの人の入力は ホストが中継する
//
// 同期：入力だけを送りあう。どの端末も 同じ種・同じ入力・同じ順番で Race.fixedStep を進めるので 同じ動きになる
//   - 自分の入力は DELAY フレームあとに使う（相手に届くまでの時間かせぎ）
//   - 相手の入力がまだ届いていないフレームは「さいごに届いた入力のまま」と予測して進める
//   - 届いた入力が予測とちがったら、そのフレームのスナップショット（Race.save）まで巻き戻して 計算しなおす（ロールバック）
//   - 予測が MAXPRED フレームをこえたら、届くまで待つ（止まる）
//   - 時間あわせ：相手より進みすぎているほうが 少しだけゆっくり進む
// ずれの検出：HASH_EVERY フレームごとに「入力がそろって確定した状態」のハッシュを ホストへ送る。
//   ちがったら ホストが その時点の状態をまるごと送り、ゲストは それを読みこんで いまのフレームまで計算しなおす（再同期）
// 切断：ホストが「この人は フレーム F から CPU」と決めて みんなに送る（どの端末でも同じフレームで CPU に代わる）

const NET_ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const NET_MAX = 4;          // 人の数の上限

// ---------------- あいことば（SDP を短くする）----------------
// SDP から つなぐのに要る所だけ取り出して バイト列にし、base64url にする。受け取ったら SDP を組み立てなおす
// 取り出す物：ICE の ufrag / pwd、DTLS の fingerprint、setup（役わり）、mid、候補（種類・アドレス・ポート）
const NetCode = {
  SETUPS: ['actpass', 'active', 'passive'],
  TYPES: ['host', 'srflx', 'prflx', 'relay'],
  parse(sdp) {
    const o = { setup: 'actpass', mid: '0', ufrag: '', pwd: '', algo: 'sha-256', fp: [], cands: [] };
    for (const raw of sdp.split(/\r?\n/)) {
      const l = raw.trim();
      if (l.startsWith('a=ice-ufrag:')) o.ufrag = l.slice(12);
      else if (l.startsWith('a=ice-pwd:')) o.pwd = l.slice(10);
      else if (l.startsWith('a=fingerprint:')) {
        const sp = l.slice(14).split(' ');
        o.algo = sp[0].toLowerCase();
        o.fp = sp[1].split(':').map((h) => parseInt(h, 16));
      } else if (l.startsWith('a=setup:')) o.setup = l.slice(8);
      else if (l.startsWith('a=mid:')) o.mid = l.slice(6);
      else if (l.startsWith('a=candidate:')) {
        const f = l.slice(12).split(' ');
        if (f[1] !== '1' || (f[2] || '').toLowerCase() !== 'udp') continue;
        const type = this.TYPES.indexOf(f[7]);
        if (type < 0) continue;
        if (o.cands.some((c) => c.addr === f[4] && c.port === +f[5])) continue;
        o.cands.push({ type, addr: f[4], port: +f[5] });
      }
    }
    // 多すぎる候補はけずる（host 3 つ・ほか 4 つまで）
    const hosts = o.cands.filter((c) => c.type === 0).slice(0, 3);
    o.cands = hosts.concat(o.cands.filter((c) => c.type !== 0).slice(0, 4));
    return o;
  },
  encode(sdp, kind) {
    const o = this.parse(sdp);
    const b = [1, Math.max(0, this.SETUPS.indexOf(o.setup))];
    const str = (s) => { b.push(s.length); for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 255); };
    str(o.mid); str(o.ufrag); str(o.pwd); str(o.algo);
    b.push(o.fp.length); for (const x of o.fp) b.push(x);
    b.push(o.cands.length);
    for (const c of o.cands) {
      b.push(c.type);
      let m;
      if ((m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(c.addr))) b.push(4, +m[1], +m[2], +m[3], +m[4]);
      else if ((m = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i.exec(c.addr))) {
        b.push(1);
        const hx = m.slice(1).join('');
        for (let i = 0; i < 32; i += 2) b.push(parseInt(hx.slice(i, i + 2), 16));
      } else if (c.addr.includes(':') && this.v6bytes(c.addr)) { b.push(6); for (const x of this.v6bytes(c.addr)) b.push(x); }
      else { b.push(0); str(c.addr); }
      b.push(c.port >> 8, c.port & 255);
    }
    let bin = '';
    for (const x of b) bin += String.fromCharCode(x);
    return 'SK' + kind + '.' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  // 文の中から あいことばを見つけて読む。kind: 'o'（ホストから）| 'a'（へんじ）
  decode(text) {
    const m = /SK([oa])\.([A-Za-z0-9_-]{20,})/.exec(text || '');
    if (!m) return null;
    try {
      const bin = atob(m[2].replace(/-/g, '+').replace(/_/g, '/'));
      const b = []; for (let i = 0; i < bin.length; i++) b.push(bin.charCodeAt(i));
      let p = 0;
      const u8 = () => { if (p >= b.length) throw new Error('short'); return b[p++]; };
      const str = () => { const n = u8(); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u8()); return s; };
      if (u8() !== 1) return null;
      const o = { kind: m[1], setup: this.SETUPS[u8()] || 'actpass' };
      o.mid = str(); o.ufrag = str(); o.pwd = str(); o.algo = str();
      const nf = u8(); o.fp = []; for (let i = 0; i < nf; i++) o.fp.push(u8());
      const nc = u8(); o.cands = [];
      for (let i = 0; i < nc; i++) {
        const type = u8(), ak = u8();
        let addr;
        if (ak === 4) addr = [u8(), u8(), u8(), u8()].join('.');
        else if (ak === 1) {
          let hx = ''; for (let j = 0; j < 16; j++) hx += u8().toString(16).padStart(2, '0');
          addr = hx.slice(0, 8) + '-' + hx.slice(8, 12) + '-' + hx.slice(12, 16) + '-' + hx.slice(16, 20) + '-' + hx.slice(20) + '.local';
        } else if (ak === 6) { const g = []; for (let j = 0; j < 8; j++) g.push(((u8() << 8) | u8()).toString(16)); addr = g.join(':'); }
        else addr = str();
        const port = (u8() << 8) | u8();
        o.cands.push({ type, addr, port });
      }
      if (!o.ufrag || !o.pwd || !o.fp.length) return null;
      return o;
    } catch (e) { return null; }
  },
  v6bytes(a) {
    const parts = a.split('::');
    if (parts.length > 2) return null;
    const hd = parts[0] ? parts[0].split(':') : [], tl = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
    const fill = parts.length === 2 ? 8 - hd.length - tl.length : 0;
    if (fill < 0) return null;
    const g = hd.concat(new Array(fill).fill('0'), tl);
    if (g.length !== 8 || g.some((x) => !/^[0-9a-f]{1,4}$/i.test(x))) return null;
    const out = [];
    for (const x of g) { const v = parseInt(x, 16); out.push(v >> 8, v & 255); }
    return out;
  },
  // 読んだ物から SDP（DataChannel だけの最小のもの）を組み立てる
  sdp(o) {
    const fp = o.fp.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(':');
    const L = [
      'v=0', 'o=- ' + (1000000 + Math.floor(Math.random() * 8999999)) + ' 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
      'a=group:BUNDLE ' + o.mid, 'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
      'a=ice-ufrag:' + o.ufrag, 'a=ice-pwd:' + o.pwd, 'a=ice-options:trickle',
      'a=fingerprint:' + o.algo + ' ' + fp, 'a=setup:' + o.setup, 'a=mid:' + o.mid,
      'a=sctp-port:5000', 'a=max-message-size:262144',
    ];
    o.cands.forEach((c, i) => {
      const pr = [2122260223, 1686052607, 1845501695, 41885439][c.type] - i;
      L.push('a=candidate:' + (i + 1) + ' 1 udp ' + pr + ' ' + c.addr + ' ' + c.port + ' typ ' + this.TYPES[c.type] + (c.type ? ' raddr 0.0.0.0 rport 0' : '') + ' generation 0');
    });
    L.push('a=end-of-candidates');
    return L.join('\r\n') + '\r\n';
  },
};

// ICE の候補を集め終わるのを待つ（STUN に届かないときも ms で あきらめて、いまある候補で進む）
function netGather(pc, ms) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') { res(); return; }
    const done = () => { clearTimeout(tm); pc.removeEventListener('icegatheringstatechange', chk); pc.removeEventListener('icecandidate', cand); res(); };
    const chk = () => { if (pc.iceGatheringState === 'complete') done(); };
    const cand = (e) => { if (!e.candidate) done(); };
    const tm = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', chk);
    pc.addEventListener('icecandidate', cand);
  });
}

// ---------------- 入力をちいさな数にする ----------------
// steer: -64〜64（7 ビット + 64）, accel: 0〜15, brake / drift / item: 1 ビットずつ
const NET_NEUTRAL = 64;
function packInput(I) {
  return (Math.round(clamp(I.steer, -1, 1) * 64) + 64) | (Math.round(clamp(I.accel, 0, 1) * 15) << 8) |
    (I.brake ? 1 << 12 : 0) | (I.drift ? 1 << 13 : 0) | (I.item ? 1 << 14 : 0);
}
function unpackInput(v, I) {
  I.steer = ((v & 255) - 64) / 64; I.accel = ((v >> 8) & 15) / 15;
  I.brake = !!(v & (1 << 12)); I.drift = !!(v & (1 << 13)); I.item = !!(v & (1 << 14));
  return I;
}

// 通信の人 h の入力で動かす。切断したフレームからは CPU に代わる（どの端末でも同じフレーム）
function netController(h) {
  return {
    kind: 'net', h,
    fill(k, dt) {
      const f = Race.stepN;
      if (f >= NetSim.dropAt[h]) {
        k.ctrl = cpuController(1); k.dropped = true;
        setupAI(k, Race.rng, Race.cls);
        k.ctrl.fill(k, dt);
        return;
      }
      unpackInput(NetSim.inputFor(h, f), k.inp);
    },
  };
}

// ---------------- 巻き戻しつきの 進め方 ----------------
const NetSim = {
  DELAY: 2,          // 自分の入力を使うまでのフレーム数
  MAXPRED: 20,       // 予測で先へ進んでよいフレーム数（こえたら待つ）
  RING: 96,          // スナップショットを とっておく数
  HASH_EVERY: 120,   // ハッシュを送る間かく（フレーム）
  on: false, H: 0, me: 0,
  inp: [], last: [], used: [], dropAt: [],
  snaps: [], snapF: [],
  rollTo: Infinity,
  acc: 0, stallT: 0, rollbacks: 0, rolledFrames: 0, maxRoll: 0, resyncs: 0,
  nextHash: 0, hashes: new Map(), // ホスト：フレーム → { h, s }
  guestHash: [],                   // ホスト：まだくらべていない ゲストのハッシュ {peer, f, h}
  outBuf: [], outF: 0, hashLog: [],
  local: localController(),
  tmpInp: makeKartInput(),

  init(H, me) {
    this.on = true; this.H = H; this.me = me;
    this.inp = []; this.last = []; this.used = []; this.dropAt = [];
    for (let h = 0; h < H; h++) {
      const a = [];
      for (let f = 0; f <= this.DELAY; f++) a[f] = NET_NEUTRAL;
      this.inp.push(a); this.last.push(this.DELAY); this.used.push(new Int32Array(this.RING).fill(-1)); this.dropAt.push(Infinity);
    }
    this.snaps = new Array(this.RING); this.snapF = new Int32Array(this.RING).fill(-1);
    this.rollTo = Infinity; this.acc = 0; this.stallT = 0;
    this.rollbacks = 0; this.rolledFrames = 0; this.maxRoll = 0; this.resyncs = 0;
    this.nextHash = this.HASH_EVERY; this.hashes = new Map(); this.guestHash = [];
    this.outBuf = []; this.outF = 0;
    this.hashLog = [];
  },
  // フレーム f の人 h の入力（まだなら予測）。使った値は覚えておく（あとで届いた本物とくらべる）
  inputFor(h, f) {
    let v = this.inp[h][f];
    if (v === undefined) v = this.inp[h][this.last[h]];
    this.used[h][f % this.RING] = v;
    return v;
  },
  // 本物の入力が届いた
  receive(h, f0, list) {
    if (h === this.me || h >= this.H) return;
    const a = this.inp[h];
    for (let i = 0; i < list.length; i++) {
      const f = f0 + i;
      if (f <= this.last[h] || f >= this.dropAt[h]) continue;
      if (f !== this.last[h] + 1) break; // 順番どおりに届くはず
      a[f] = list[i];
      this.last[h] = f;
      if (f <= Race.stepN && this.used[h][f % this.RING] !== list[i]) this.rollTo = Math.min(this.rollTo, f);
    }
  },
  drop(h, f) {
    if (this.dropAt[h] <= f) return;
    this.dropAt[h] = f;
    if (f <= Race.stepN) this.rollTo = Math.min(this.rollTo, f);
  },
  // すべての人の入力がそろっている いちばん新しいフレーム
  confirmed() {
    let c = Infinity;
    for (let h = 0; h < this.H; h++) if (this.dropAt[h] === Infinity || this.last[h] < this.dropAt[h] - 1) c = Math.min(c, this.last[h]);
    return c;
  },
  step() {
    const f = Race.stepN + 1;
    const r = f % this.RING;
    this.snaps[r] = Race.save(); this.snapF[r] = f;
    Race.fixedStep(Race.STEP);
  },
  // 巻き戻して いまのフレームまで計算しなおす
  rollback(f, state) {
    const target = Race.stepN;
    if (state) Race.load(state);
    else {
      const r = f % this.RING;
      if (this.snapF[r] !== f) { console.warn('net: スナップショットがない', f); Net.requestSync(); return; }
      Race.load(this.snaps[r]);
    }
    Race.replaying = true;
    let n = 0;
    while (Race.stepN < target) { this.step(); n++; }
    Race.replaying = false;
    this.rollbacks++; this.rolledFrames += n; this.maxRoll = Math.max(this.maxRoll, n);
  },
  tick(dt) {
    if (!this.on) return;
    if (this.rollTo <= Race.stepN) { const f = this.rollTo; this.rollTo = Infinity; this.rollback(f); }
    this.rollTo = Infinity;
    // 時間あわせ：相手より進みすぎていたら 少しゆっくり、おくれていたら 少しいそぐ
    const adv = Net.advantage();
    let k = 1;
    if (adv > 1.5) k = 1 - Math.min(0.4, (adv - 1) * 0.06);
    else if (adv < -3) k = 1 + Math.min(1, -adv * 0.05);
    this.acc += Math.min(dt, 0.25) * k;
    let n = 0, stalled = false;
    while (this.acc >= Race.STEP && n < 10) {
      const f = Race.stepN + 1;
      // 相手の入力がたりなすぎるときは待つ
      if (Race.state !== 'done' && f - this.confirmed() > this.MAXPRED) { stalled = true; break; }
      // 自分の入力：DELAY フレームあとに使う
      const lf = f + this.DELAY;
      if (lf > this.last[this.me]) {
        this.local.fill({ inp: this.tmpInp });
        const v = packInput(this.tmpInp);
        this.inp[this.me][lf] = v; this.last[this.me] = lf;
        if (!this.outBuf.length) this.outF = lf;
        this.outBuf.push(v);
      }
      this.step();
      this.acc -= Race.STEP; n++;
    }
    if (stalled) { this.stallT += dt; this.acc = Math.min(this.acc, Race.STEP); } else this.stallT = 0;
    if (n >= 10) this.acc = 0;
    Race.alpha = clamp(this.acc / Race.STEP, 0, 1);
    if (this.outBuf.length) { Net.sendInputs(this.me, this.outF, this.outBuf); this.outBuf = []; }
    this.checkHash();
  },
  // 確定したフレームのハッシュをとる（ホストは自分の分を覚え、ゲストはホストへ送る）
  checkHash() {
    const H = this.nextHash;
    if (Race.stepN < H || this.confirmed() < H || Race.state === 'done') return;
    let s;
    if (Race.stepN === H) s = Race.save();
    else { const r = (H + 1) % this.RING; if (this.snapF[r] !== H + 1) { this.nextHash += this.HASH_EVERY; return; } s = this.snaps[r]; }
    const h = Race.hashOf(s);
    this.nextHash += this.HASH_EVERY;
    // 確かめ用の記録（window.KART.NetSim.hashLog）
    this.hashLog.push({ f: H, h, karts: s.karts.map((k) => [k.x, k.z, k.lap, k.rank]) });
    if (this.hashLog.length > 300) this.hashLog.shift();
    Net.onHash(H, h, s);
  },
};

// ---------------- 通信（つなぐ・送る・受ける）----------------
const Net = {
  role: null,          // 'host' | 'guest' | null
  myId: 0,
  peers: [],           // {id, pc, dc, open, rtt, lastRx, cf, cfAt}
  players: [],         // へやの人 [{id, char}]
  cfg: { course: 0, cls: 1, cpu: true, mode: 'race', rule: 0, arena: ARENA_LIST[0] }, // mode: race | battle（82_battle.js）
  racing: false, raceNo: 0, ids: [], startMsg: null,
  invite: null,        // ホストがまねき中の 接続
  testDelay: 0, testJitter: 0, // テスト用：送るのを わざと遅らせる（ミリ秒）
  log: [],
  timer: 0,

  // ---- つなぐ ----
  newPeer(id) {
    const pc = new RTCPeerConnection({ iceServers: NET_ICE });
    const peer = { id, pc, dc: null, open: false, rtt: 0, lastRx: 0, cf: 0, cfAt: 0, sendAt: 0, closed: false };
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.lost(peer);
    });
    return peer;
  },
  wire(peer, dc) {
    peer.dc = dc;
    dc.onopen = () => { peer.open = true; peer.lastRx = performance.now(); this.opened(peer); };
    dc.onclose = () => this.lost(peer);
    dc.onmessage = (e) => { peer.lastRx = performance.now(); let m; try { m = JSON.parse(e.data); } catch (er) { return; } this.onMsg(peer, m); };
  },
  // ホスト：へやを作る
  host() {
    this.leave(true);
    this.role = 'host'; this.myId = 0;
    this.players = [{ id: 0, char: Game.char }];
    this.startTimer();
  },
  // ホスト：あいことばを作る
  async makeInvite() {
    if (this.invite && !this.invite.open) { try { this.invite.pc.close(); } catch (e) { /* なにもしない */ } }
    let id = 1;
    while (this.peers.some((p) => p.id === id) || this.players.some((p) => p.id === id)) id++;
    const peer = this.newPeer(id);
    this.invite = peer;
    this.wire(peer, peer.pc.createDataChannel('kart', { ordered: true }));
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    await netGather(peer.pc, 5000);
    return NetCode.encode(peer.pc.localDescription.sdp, 'o');
  },
  // ホスト：へんじを貼りつけた
  async acceptAnswer(text) {
    const o = NetCode.decode(text);
    if (!o || o.kind !== 'a') throw new Error('へんじの コードではありません');
    const peer = this.invite;
    if (!peer) throw new Error('さきに あいことばを つくってね');
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: NetCode.sdp(o) });
    this.peers.push(peer);
  },
  // ゲスト：あいことばを貼りつけて へんじを作る
  async join(text) {
    const o = NetCode.decode(text);
    if (!o || o.kind !== 'o') throw new Error('あいことばの コードではありません');
    this.leave(true);
    this.role = 'guest'; this.myId = -1;
    const peer = this.newPeer(0);
    peer.pc.addEventListener('datachannel', (e) => this.wire(peer, e.channel));
    this.peers.push(peer);
    await peer.pc.setRemoteDescription({ type: 'offer', sdp: NetCode.sdp(o) });
    await peer.pc.setLocalDescription(await peer.pc.createAnswer());
    await netGather(peer.pc, 5000);
    this.startTimer();
    return NetCode.encode(peer.pc.localDescription.sdp, 'a');
  },
  opened(peer) {
    if (this.role === 'host') {
      if (this.invite === peer) this.invite = null;
      if (this.players.length >= NET_MAX || this.racing) { this.send(peer, { t: 'full' }); setTimeout(() => peer.pc.close(), 500); return; }
      this.players.push({ id: peer.id, char: (peer.id * 3) % CHARS.length });
      this.send(peer, { t: 'welcome', id: peer.id });
      this.sendLobby();
      Sound.play('select');
      NetUI.onConnected();
    } else this.send(peer, { t: 'hello', char: Game.char });
  },
  // 切れた
  lost(peer) {
    if (peer.closed) return;
    peer.closed = true; peer.open = false;
    try { peer.pc.close(); } catch (e) { /* なにもしない */ }
    this.peers = this.peers.filter((p) => p !== peer);
    if (!this.role) return;
    if (this.role === 'host') {
      const pl = this.players.find((p) => p.id === peer.id);
      if (!pl) return;
      this.players = this.players.filter((p) => p !== pl);
      if (this.racing && NetSim.on) {
        const h = this.ids.indexOf(peer.id);
        if (h >= 0 && NetSim.dropAt[h] === Infinity) {
          const f = NetSim.last[h] + 1;
          NetSim.drop(h, f);
          this.broadcast({ t: 'drop', r: this.raceNo, h, f });
          this.notice(CHARS[pl.char].name + '（' + (h + 1) + 'P）との つうしんが きれました。CPU が かわりに はしります');
        }
      } else this.notice('ともだちが へやから でました');
      this.sendLobby();
      NetUI.refresh();
    } else {
      // ホストがいなくなった：ほかの人は みんな CPU に代わる
      if (this.racing && NetSim.on) {
        for (let h = 0; h < NetSim.H; h++) if (h !== NetSim.me) NetSim.drop(h, NetSim.last[h] + 1);
        this.notice('ホストとの つうしんが きれました。CPU が かわりに はしります');
      } else {
        this.notice('ホストとの つうしんが きれました');
        if (Game.state === 'net') NetUI.show('home');
      }
      this.role = null;
    }
  },
  // ぜんぶ切る（quiet: メッセージを出さない）
  leave(quiet) {
    const ps = this.peers.slice();
    if (this.invite) ps.push(this.invite);
    for (const p of ps) { p.closed = true; try { if (p.dc && p.dc.readyState === 'open') p.dc.send(JSON.stringify({ t: 'bye' })); } catch (e) { /* なにもしない */ } try { p.pc.close(); } catch (e) { /* なにもしない */ } }
    this.peers = []; this.invite = null; this.role = null; this.players = []; this.racing = false;
    NetSim.on = false;
    if (!quiet) Race.net = false;
  },
  notice(text) { showMsg(text, 3.5, '#ffd166'); NetUI.status(text); this.log.push(text); },

  // ---- 送る ----
  send(peer, m) {
    if (!peer.dc || peer.dc.readyState !== 'open') return;
    const s = JSON.stringify(m);
    if (this.testDelay || this.testJitter) {
      // テスト用：遅らせる（順番はくずさない。タイマーは順番どおりに来ないことがあるので、列にためて 古い順に送る）
      const now = performance.now();
      peer.sendAt = Math.max(peer.sendAt, now + this.testDelay + Math.random() * this.testJitter);
      (peer.sendQ || (peer.sendQ = [])).push([peer.sendAt, s]);
      setTimeout(() => {
        const Q = peer.sendQ, t = performance.now();
        while (Q.length && Q[0][0] <= t + 1) { const m = Q.shift()[1]; try { if (peer.dc.readyState === 'open') peer.dc.send(m); } catch (e) { /* なにもしない */ } }
      }, peer.sendAt - now);
    } else peer.dc.send(s);
  },
  broadcast(m, except) { for (const p of this.peers) if (p !== except && p.open) this.send(p, m); },
  sendInputs(h, f, list) {
    const m = { t: 'i', r: this.raceNo, h, f, d: list, cf: Race.stepN };
    this.broadcast(m);
  },
  sendLobby() { if (this.role === 'host') this.broadcast({ t: 'lobby', players: this.players, cfg: this.cfg }); },
  // 自分が 相手よりどれだけ先に進んでいるか（フレーム）。いちばん大きいもの
  advantage() {
    let adv = -Infinity;
    const now = performance.now();
    for (const p of this.peers) {
      if (!p.open || !p.cfAt) continue;
      const est = p.cf + ((now - p.cfAt) + p.rtt / 2) / 1000 * 60;
      adv = Math.max(adv, Race.stepN - est);
    }
    return adv === -Infinity ? 0 : adv;
  },
  startTimer() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      const now = performance.now();
      for (const p of this.peers.slice()) {
        if (!p.open) continue;
        this.send(p, { t: 'p', s: now });
        if (now - p.lastRx > 6000) this.lost(p); // 6 秒 なにも届かない：切れたことにする
      }
      if (!this.role) clearInterval(this.timer);
    }, 500);
  },

  // ---- 受ける ----
  onMsg(peer, m) {
    switch (m.t) {
      case 'p': this.send(peer, { t: 'q', s: m.s }); break;
      case 'q': { const r = performance.now() - m.s; peer.rtt = peer.rtt ? lerp(peer.rtt, r, 0.2) : r; break; }
      case 'bye': this.lost(peer); break;
      case 'full': this.notice('へやが いっぱいです'); this.leave(true); NetUI.show('home'); break;
      // ゲスト
      case 'welcome': this.myId = m.id; NetUI.show('lobby'); Sound.play('select'); break;
      case 'lobby': {
        this.players = m.players; this.cfg = m.cfg;
        const me = this.players.find((p) => p.id === this.myId);
        if (me) Game.char = me.char;
        if (Game.state === 'net') NetUI.refresh();
        break;
      }
      case 'start': this.begin(m); break;
      case 'tolobby': if (this.role === 'guest') goNetLobby(); break;
      case 'drop':
        if (m.r === this.raceNo && NetSim.on) {
          NetSim.drop(m.h, m.f);
          this.notice(CHARS[this.startMsg.chars[m.h]].name + '（' + (m.h + 1) + 'P）との つうしんが きれました。CPU が かわりに はしります');
        }
        break;
      case 'sync': if (m.r === this.raceNo && NetSim.on) { NetSim.resyncs++; NetSim.rollback(m.s.stepN + 1, m.s); } break;
      // ホスト
      case 'hello': {
        // 入ってきた人のキャラ：ほかの人と同じなら、空いているキャラにする（あとで えらびなおせる）
        const pl = this.players.find((p) => p.id === peer.id);
        if (pl) {
          let c = m.char;
          const used = (x) => this.players.some((p) => p !== pl && p.char === x);
          for (let i = 0; i < CHARS.length && used(c); i++) c = (m.char + i + 1) % CHARS.length;
          pl.char = c;
          this.sendLobby(); NetUI.refresh();
        }
        break;
      }
      case 'char': { const pl = this.players.find((p) => p.id === peer.id); if (pl) { pl.char = m.c; this.sendLobby(); NetUI.refresh(); } break; }
      case 'h': if (m.r === this.raceNo) this.compareHash(peer, m.f, m.h); break;
      // みんな：入力
      case 'i':
        if (m.r !== this.raceNo || !NetSim.on) break;
        // 時間あわせ用：その相手自身の入力のときだけ、相手のいまのフレームを覚える
        if (!m.relay) { peer.cf = m.cf; peer.cfAt = performance.now(); }
        NetSim.receive(m.h, m.f, m.d);
        if (this.role === 'host') { m.relay = 1; this.broadcast(m, peer); } // ほかのゲストへ中継
        break;
    }
  },

  // ---- ハッシュ ----
  onHash(f, h, s) {
    if (this.role === 'host') {
      this.hashes.set(f, { h, s: JSON.parse(JSON.stringify(s)) });
      for (const k of this.hashes.keys()) if (k < f - NetSim.HASH_EVERY * 5) this.hashes.delete(k);
      const pend = NetSim.guestHash; NetSim.guestHash = [];
      for (const g of pend) this.compareHash(g.peer, g.f, g.h);
    } else if (this.role === 'guest') {
      for (const p of this.peers) this.send(p, { t: 'h', r: this.raceNo, f, h });
    }
    this.lastHash = { f, h };
  },
  hashes: new Map(),
  compareHash(peer, f, h) {
    const mine = this.hashes.get(f);
    if (!mine) { if (NetSim.nextHash <= f) NetSim.guestHash.push({ peer, f, h }); return; }
    if (mine.h !== h) {
      // ずれた：ホストの状態を送りなおす
      NetSim.resyncs++;
      this.send(peer, { t: 'sync', r: this.raceNo, s: mine.s });
      this.log.push('resync f=' + f + ' peer=' + peer.id);
    }
  },
  requestSync() { /* スナップショットが足りないとき：次のハッシュで ずれが見つかり 送りなおされる */ },

  // ---- レースを始める ----
  hostStart() {
    if (this.role !== 'host') return;
    const humans = this.players.slice().sort((a, b) => a.id - b.id);
    const m = {
      t: 'start', r: this.raceNo + 1, seed: (Math.floor(Math.random() * 0x7fffffff) | 1),
      course: this.cfg.course, cls: this.cfg.cls, cpu: this.cfg.cpu, mode: this.cfg.mode, rule: this.cfg.rule, arena: this.cfg.arena,
      ids: humans.map((p) => p.id), chars: humans.map((p) => p.char),
    };
    this.broadcast(m);
    this.begin(m);
  },
  begin(m) {
    const me = m.ids.indexOf(this.myId);
    if (me < 0) return;
    this.raceNo = m.r; this.ids = m.ids; this.startMsg = m; this.racing = true;
    this.hashes = new Map();
    for (const p of this.peers) { p.cf = 0; p.cfAt = 0; }
    const H = m.ids.length;
    const chars = m.chars.slice();
    if (m.cpu) for (let c = 0; chars.length < CHARS.length && c < CHARS.length; c++) if (!m.chars.includes(c)) chars.push(c);
    Game.mode = 'net';
    Game.char = m.chars[me];
    NetSim.init(H, me);
    const bt = m.mode === 'battle', course = bt ? m.arena : m.course;
    Race.setup({ mode: bt ? 'battle' : 'gp', rule: m.rule, cls: m.cls, course, chars, seed: m.seed, net: { humans: H, me } });
    // カウントダウンは すぐ始める（はじめの 2.6 秒は カメラの まわりこみ。どの端末でも同じフレーム数）
    Race.state = 'countdown'; Race.cdT = 3 + NET_INTRO; Race.lastCd = 4;
    Game.course = course; Game.cls = m.cls;
    Game.newRecord = null;
    NetUI.hide();
    setState('intro');
    Music.setStyle({ bpm: 150, key: 0 });
    if (COURSE_BGM[course]) BgmTrack.play(COURSE_BGM[course]); else BgmTrack.stop(); // コースの曲
  },
  // 頭の上に出す名前
  nameOf(k) {
    const n = (k.human + 1) + 'P ' + k.ch.name;
    return k.dropped ? n + '（CPU）' : n;
  },
};
const NET_INTRO = 2.6;

// Race.replaying 中（巻き戻しの計算しなおし）は 音・粒を出さない
{
  const sp = Sound.play;
  Sound.play = function (...a) { if (!Race.replaying) return sp.apply(this, a); };
  for (const name of ['burst', 'hitStars', 'dust', 'spark', 'flame', 'sparkle', 'ring']) {
    const f = Fx[name];
    if (typeof f === 'function') Fx[name] = function (...a) { if (!Race.replaying) return f.apply(this, a); };
  }
}

// ---------------- 画面（コードのやりとり・へや）----------------
// 文字を打つ欄が要るので、ここだけ HTML で作る（キャンバスの上にかぶせる）
// 入力欄（textarea）の背景は わざと少しだけ透かす（.98）。まっ白（不透明）でスクロールする欄だと、ブラウザが
// 「うしろは見えない」と考えて 3D のキャンバスの一部を描かなくなり、その場所がずれて 欄の下に濃い青の四角が出ていた
const NetUI = {
  el: null, screen: '', busy: false, statusText: '',
  css: `
#net{position:fixed;inset:0;z-index:5;display:none;color:#fff;overflow:auto;-webkit-overflow-scrolling:touch;
background:linear-gradient(180deg,rgba(40,70,140,.62),rgba(30,50,110,.82));
padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
font-family:"Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","BIZ UDPGothic","Noto Sans JP",sans-serif;font-weight:bold;
-webkit-user-select:none;user-select:none;touch-action:manipulation}
#net *{box-sizing:border-box}
#net .top{display:flex;align-items:center;gap:8px;margin-bottom:6px}
#net h2{flex:1;margin:0;font-size:21px;text-align:center;text-shadow:0 2px 0 #22305a,0 0 6px #22305a}
#net .cols{display:flex;gap:10px;align-items:stretch}
#net .col{flex:1;min-width:0;background:rgba(30,50,100,.6);border:2px solid rgba(255,255,255,.6);border-radius:16px;padding:8px 10px}
#net .step{font-size:16px;margin:0 0 6px;line-height:1.3}
#net .num{display:inline-block;background:#ffd166;color:#22305a;border-radius:50%;width:24px;height:24px;text-align:center;line-height:24px;margin-right:6px}
#net textarea{display:block;width:100%;height:78px;font:16px/1.2 ui-monospace,Menlo,monospace;border-radius:10px;border:2px solid #fff;padding:5px 7px;resize:none;color:#22305a;background:rgba(255,255,255,.98);word-break:break-all;-webkit-user-select:text;user-select:text}
#net textarea[readonly]{background:rgba(255,248,224,.98)}
#net button{font:inherit;font-size:16px;border:2px solid #fff;border-radius:22px;padding:6px 14px;min-height:42px;margin:6px 6px 0 0;background:rgba(30,50,100,.75);color:#fff;cursor:pointer}
#net button.main,#net button.on{background:#ffd166;color:#22305a}
#net button:disabled{opacity:.4}
#net button.big{display:block;width:100%;min-height:56px;font-size:19px;margin:10px 0 0}
#net .msg{min-height:20px;font-size:14px;color:#ffe9a8;margin-top:6px;line-height:1.3}
#net .note{font-size:13px;color:#dfe8ff;font-weight:normal;margin-top:8px;line-height:1.4}
#net .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
#net .grid button{margin:0;min-height:38px;padding:4px 4px;font-size:14px;border-radius:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#net .dot{display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid #fff;margin-right:4px;vertical-align:-1px}
#net .pl{display:inline-block;background:rgba(255,255,255,.15);border-radius:12px;padding:3px 9px;margin:0 5px 5px 0;font-size:14px}
#net .row{display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;margin-bottom:2px}
#net .row .lab{width:5.2em;font-size:14px}
#net .row button{min-height:36px;padding:3px 11px;margin:3px 4px 3px 0;font-size:15px}
#net .home{max-width:520px;margin:8px auto 0}
`,
  build() {
    if (this.el) return;
    const st = document.createElement('style'); st.textContent = this.css; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'net'; document.body.appendChild(el);
    // ゲームのキー操作に流さない（入力欄で文字を打てるように）
    el.addEventListener('keydown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b && !b.disabled) this.act(b.dataset.a, b.dataset.v, b); });
    el.addEventListener('input', (e) => { if (e.target.id === 'net-in') this.inputChanged(); });
    this.el = el;
  },
  show(screen) {
    this.build();
    this.screen = screen; this.statusText = '';
    this.el.style.display = 'block';
    this.render();
  },
  hide() { if (this.el) this.el.style.display = 'none'; this.screen = ''; },
  status(t) { this.statusText = t; const m = this.el && this.el.querySelector('#net-msg'); if (m) m.textContent = t; },
  refresh() { if (this.screen === 'lobby') this.render(); else if (this.screen === 'host') this.renderHostCount(); },
  renderHostCount() { const c = this.el.querySelector('#net-count'); if (c) c.textContent = 'へやの人：' + Net.players.length + '人'; },
  esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); },
  render() {
    const E = this.esc;
    let h = '';
    const top = (title, back) => `<div class="top"><button data-a="${back}">← もどる</button><h2>${title}</h2><div style="width:92px"></div></div>`;
    if (this.screen === 'home') {
      h = top('ともだちと たいせん', 'title') + `<div class="home">
<button class="big main" data-a="host">へやを つくる（ホスト）</button>
<button class="big" data-a="joinScreen">へやに はいる</button>
<div class="note">2〜4人で あそべます。ホストが「あいことば」を LINE などで おくり、あいては「へんじ」を おくりかえします。<br>おなじ Wi-Fi だと つながりやすいです。</div>
<div class="msg" id="net-msg">${E(this.statusText)}</div></div>`;
    } else if (this.screen === 'host') {
      h = top('へやを つくる', 'hostBack') + `<div class="cols">
<div class="col"><div class="step"><span class="num">1</span>この あいことばを ともだちに おくる</div>
<textarea id="net-out" readonly placeholder="つくっています…"></textarea>
<button class="main" data-a="copy">コピー</button><button data-a="share">LINEなどで おくる</button></div>
<div class="col"><div class="step"><span class="num">2</span>ともだちの「へんじ」を はりつけて つなぐ</div>
<textarea id="net-in" placeholder="ここに はりつけ"></textarea>
<button data-a="paste">はりつけ</button><button class="main" data-a="accept" id="net-go" disabled>つなぐ</button></div></div>
<div class="msg" id="net-msg">${E(this.statusText)}</div><div class="note" id="net-count">へやの人：${Net.players.length}人</div>`;
    } else if (this.screen === 'join') {
      h = top('へやに はいる', 'joinBack') + `<div class="cols">
<div class="col"><div class="step"><span class="num">1</span>ともだちの あいことばを はりつける</div>
<textarea id="net-in" placeholder="ここに はりつけ"></textarea>
<button data-a="paste">はりつけ</button><button class="main" data-a="answer" id="net-go" disabled>へんじを つくる</button></div>
<div class="col"><div class="step"><span class="num">2</span>この「へんじ」を ともだちに おくりかえす</div>
<textarea id="net-out" readonly placeholder="1 が おわると ここに でます"></textarea>
<button class="main" data-a="copy" disabled id="net-copy">コピー</button><button data-a="share" disabled id="net-share">LINEなどで おくる</button></div></div>
<div class="msg" id="net-msg">${E(this.statusText)}</div>`;
    } else if (this.screen === 'lobby') {
      const host = Net.role === 'host';
      const me = Net.players.find((p) => p.id === Net.myId);
      const myChar = me ? me.char : Game.char;
      let pls = '';
      for (const p of Net.players.slice().sort((a, b) => a.id - b.id)) {
        const c = CHARS[p.char];
        pls += `<span class="pl"><span class="dot" style="background:${c.ui}"></span>${E(c.name)}${p.id === 0 ? '（ホスト）' : ''}${p.id === Net.myId ? ' ← あなた' : ''}</span>`;
      }
      let grid = '';
      CHARS.forEach((c, i) => { grid += `<button data-a="char" data-v="${i}" class="${i === myChar ? 'on' : ''}"><span class="dot" style="background:${c.ui}"></span>${E(c.name)}</button>`; });
      const cfg = Net.cfg;
      const dis = host ? '' : 'disabled';
      const bt = cfg.mode === 'battle';
      let courses = '';
      COURSES.forEach((c, i) => { if (c && !c.arena) courses += `<button data-a="course" data-v="${i}" class="${cfg.course === i ? 'on' : ''}" ${dis}>${E(c.name)}</button>`; });
      // バトル：アリーナとルール
      let arenas = '', rules = '';
      ARENA_LIST.forEach((i) => { arenas += `<button data-a="arena" data-v="${i}" class="${cfg.arena === i ? 'on' : ''}" ${dis}>${E(COURSES[i].name)}</button>`; });
      BATTLE_RULES.forEach((r, i) => { rules += `<button data-a="rule" data-v="${i}" class="${cfg.rule === i ? 'on' : ''}" ${dis}>${E(r.name)}</button>`; });
      const modes = `<button data-a="mode" data-v="race" class="${bt ? '' : 'on'}" ${dis}>レース</button><button data-a="mode" data-v="battle" class="${bt ? 'on' : ''}" ${dis}>バトル</button>`;
      let cls = '';
      CLASSES.forEach((c, i) => { cls += `<button data-a="cls" data-v="${i}" class="${cfg.cls === i ? 'on' : ''}" ${dis}>${E(c.name)}</button>`; });
      const cpu = `<button data-a="cpu" data-v="1" class="${cfg.cpu ? 'on' : ''}" ${dis}>あり</button><button data-a="cpu" data-v="0" class="${cfg.cpu ? '' : 'on'}" ${dis}>なし</button>`;
      h = top('へや（' + Net.players.length + '人）', 'leave') + `<div class="cols">
<div class="col"><div style="margin-bottom:4px">${pls}</div><div class="step" style="margin-bottom:4px">キャラを えらぶ</div><div class="grid">${grid}</div></div>
<div class="col"><div class="row"><span class="lab">あそびかた</span>${modes}</div>
${bt ? `<div class="row"><span class="lab">ルール</span>${rules}</div><div class="row"><span class="lab">アリーナ</span>${arenas}</div>` : `<div class="row"><span class="lab">コース</span>${courses}</div>`}
<div class="row"><span class="lab">むずかしさ</span>${cls}</div>
<div class="row"><span class="lab">CPU</span>${cpu}</div>
${host ? `<button class="main" data-a="start" ${Net.players.length < 2 ? 'disabled' : ''}>スタート！</button>${Net.players.length < NET_MAX ? '<button data-a="invite">もうひとり まねく</button>' : ''}`
    : '<div class="msg">ホストが スタートするのを まっています…</div>'}
</div></div><div class="msg" id="net-msg">${E(this.statusText)}</div>`;
    }
    this.el.innerHTML = h;
    if (this.screen === 'host') this.makeCode();
  },
  inputChanged() {
    const t = this.el.querySelector('#net-in').value;
    const o = NetCode.decode(t);
    const want = this.screen === 'host' ? 'a' : 'o';
    const go = this.el.querySelector('#net-go');
    if (go) go.disabled = !(o && o.kind === want) || this.busy;
    if (t.trim() && !o) this.status('コードが よめません。さいごまで コピーできているか たしかめてね');
    else if (o && o.kind !== want) this.status(want === 'a' ? 'それは あいことばです。ともだちから とどいた「へんじ」を はりつけてね' : 'それは へんじの コードです。ホストの「あいことば」を はりつけてね');
    else this.status('');
  },
  async makeCode() {
    const out = this.el.querySelector('#net-out');
    this.status('あいことばを つくっています…');
    try {
      const code = await Net.makeInvite();
      if (this.screen !== 'host') return;
      out.value = code;
      this.status('つくれました。1 → 2 の じゅんに すすめてね');
    } catch (e) { this.status('つくれませんでした：' + e.message); }
  },
  shareText(code) { return 'ころんの そらカートで あそぼう！ この コードを はりつけてね\n' + code; },
  async act(a, v, btn) {
    Sound.play('select');
    const out = this.el.querySelector('#net-out'), inp = this.el.querySelector('#net-in');
    switch (a) {
      case 'title': Net.leave(); this.hide(); goTitle(); break;
      case 'host': Net.host(); this.show('host'); break;
      case 'joinScreen': this.show('join'); break;
      case 'joinBack': Net.leave(); this.show('home'); break;
      case 'hostBack':
        if (Net.invite) { try { Net.invite.pc.close(); } catch (e) { /* なにもしない */ } Net.invite = null; }
        if (Net.players.length <= 1) { Net.leave(); this.show('home'); } else this.show('lobby');
        break;
      case 'leave': Net.leave(); this.show('home'); break;
      case 'invite': this.show('host'); break;
      case 'copy': {
        if (!out.value) break;
        try { await navigator.clipboard.writeText(out.value); this.status('コピーしました。LINE などに はりつけて おくってね'); }
        catch (e) {
          out.focus(); out.select(); out.setSelectionRange(0, out.value.length);
          let ok = false;
          try { ok = document.execCommand('copy'); } catch (er) { ok = false; }
          this.status(ok ? 'コピーしました' : 'コードを えらびました。「コピー」を おしてね');
        }
        break;
      }
      case 'share': {
        if (!out.value) break;
        if (navigator.share) {
          try { await navigator.share({ text: this.shareText(out.value) }); this.status('おくれたら、つぎへ すすんでね'); }
          catch (e) { if (e && e.name !== 'AbortError') this.act('copy'); }
        } else this.act('copy');
        break;
      }
      case 'paste': {
        try {
          const t = await navigator.clipboard.readText();
          inp.value = t; this.inputChanged();
        } catch (e) { inp.focus(); this.status('ここを ながおしして「ペースト」してね'); }
        break;
      }
      case 'accept': {
        this.busy = true; btn.disabled = true;
        try {
          await Net.acceptAnswer(inp.value);
          this.status('つないでいます…');
          setTimeout(() => { if (this.screen === 'host' && Net.peers.some((p) => !p.open && !p.closed)) this.status('まだ つながりません… ちがう Wi-Fi どうしだと つながらないことがあります'); }, 8000);
        } catch (e) { this.status('つなげませんでした：' + e.message); btn.disabled = false; }
        this.busy = false;
        break;
      }
      case 'answer': {
        this.busy = true; btn.disabled = true;
        this.status('へんじを つくっています…');
        try {
          const code = await Net.join(inp.value);
          out.value = code;
          this.el.querySelector('#net-copy').disabled = false; this.el.querySelector('#net-share').disabled = false;
          this.status('この へんじを おくりかえしてね。ホストが はりつけると つながります');
        } catch (e) { this.status('つくれませんでした：' + e.message); btn.disabled = false; }
        this.busy = false;
        break;
      }
      case 'char': {
        const c = +v;
        Game.char = c;
        const me = Net.players.find((p) => p.id === Net.myId);
        if (me) me.char = c;
        if (Net.role === 'host') Net.sendLobby(); else for (const p of Net.peers) Net.send(p, { t: 'char', c });
        this.render();
        break;
      }
      case 'course': Net.cfg.course = +v; Net.sendLobby(); this.render(); break;
      case 'mode': Net.cfg.mode = v; Net.sendLobby(); this.render(); break;
      case 'rule': Net.cfg.rule = +v; Net.sendLobby(); this.render(); break;
      case 'arena': Net.cfg.arena = +v; Net.sendLobby(); this.render(); break;
      case 'cls': Net.cfg.cls = +v; Net.sendLobby(); this.render(); break;
      case 'cpu': Net.cfg.cpu = v === '1'; Net.sendLobby(); this.render(); break;
      case 'start': if (Net.players.length >= 2) Net.hostStart(); break;
    }
  },
  onConnected() {
    if (this.screen === 'host') this.show('lobby');
    else this.refresh();
  },
};

// へやへもどる（結果のあと）
function goNetLobby() {
  NetSim.on = false;
  Net.racing = false;
  Race.net = false;
  if (!Net.role) { goTitle(); return; }
  setState('net');
  startDemo();
  NetUI.show('lobby');
}

// レース中：相手の頭の上に名前
function drawNameTags(W, H) {
  const P = Race.player;
  for (const k of Race.karts) {
    if (k === P || k.human < 0) continue;
    const p = kartPos(k);
    if (P && Math.hypot(p[0] - P.x, p[2] - P.z) > 90) continue;
    const s = project([p[0], p[1] + 2.4, p[2]]);
    if (!s || s[0] < -50 || s[0] > W + 50 || s[1] < -20 || s[1] > H + 20) continue;
    const name = Net.nameOf(k);
    setFont(13);
    const w = hud.measureText(name).width + 14;
    panel(s[0] - w / 2, s[1] - 11, w, 22, 11, 'rgba(30,50,100,.7)', k.ch.ui);
    txt(name, s[0], s[1] + 1, 13, '#fff', 'center', null);
  }
}
// レース中：つうしんの ようす（小さく）
function drawNetStatus(W, H, fs) {
  const S = Input.safe;
  let rtt = 0;
  for (const p of Net.peers) rtt = Math.max(rtt, p.rtt);
  const on = Net.peers.some((p) => p.open);
  const t = on ? 'つうしん ' + Math.round(rtt) + 'ms' : 'つうしん なし';
  txt(t, W / 2, S.t + 12, 11, on ? (rtt < 150 ? '#bff5b0' : '#ffd166') : '#ff9a8a', 'center');
  if (NetSim.stallT > 0.4) txt('ともだちを まっています…', W / 2, H * 0.2, fs * 1.1, '#fff', 'center');
}
