// チェックポイント（旗）：さわると、たおれたときに ここから つづけられる
//   ステージの build の中で cpFlag(x, y, z) と書くと置ける（y は立つ地面の高さ）。
//   たおれて「つづける」を選ぶと、いちばん最後に さわった旗、または最後に取った種の場所から 再開する。
//   旗は さわる前は青白、さわると だいだい色に光る。見た目はこのファイルで作る（60_models.js は使わない）

const CP_OFF = [0.62, 0.72, 0.9], CP_ON = [1, 0.62, 0.2];

// 旗を置く（ステージの build から呼ぶ）。ステージを作り直したら 前の旗は消える
function cpFlag(x, y, z) {
  if (Level._cpWorld !== World.solids) { Level._cpWorld = World.solids; Level.checkpoints = []; }
  Level.checkpoints.push({ x, y, z, on: false, t: Level.checkpoints.length * 1.7, pop: 0 });
}
// 旗のない ステージを作ったときにも、前のステージの旗が残らないようにする
function cpList() {
  if (Level._cpWorld !== World.solids) { Level._cpWorld = World.solids; Level.checkpoints = []; }
  return Level.checkpoints;
}

// 再開する場所（Game.respawn）を覚える。kind: 'flag' | 'seed'
function setRespawn(kind, x, y, z, yaw) {
  Game.respawn = { kind, x, y, z, yaw };
}

function updateCheckpoints(dt) {
  const list = cpList();
  const alive = P.state !== 'dead' && P.state !== 'win';
  for (const c of list) {
    c.t += dt;
    c.pop = Math.max(0, c.pop - dt * 2);
    if (c.on || !alive) continue;
    if (Math.hypot(P.x - c.x, P.z - c.z) < 1.5 && P.y > c.y - 0.5 && P.y < c.y + 2.6) {
      for (const q of list) q.on = false;
      c.on = true; c.pop = 1;
      // 旗の根元（地面の高さ）から、いま向いている向きで再開する
      setRespawn('flag', c.x, c.y, c.z, P.yaw);
      Sound.play('heart');
      Fx.burst(c.x, c.y + 2.3, c.z, [1, 0.75, 0.35], 14, 4);
      Game.toast('はたに タッチ！ たおれても ここから つづけられる', 3);
    }
  }
}

// 見た目（はじめて描くときに作る）
const CPModels = { pole: null, cloth: null };
function buildCheckpointModels() {
  const g = new Geo();
  g.cyl(T(0, 0, 0, 0.42, 0.18, 0.42), (p, n) => (n[1] > 0.5 ? hex(0xcfd6e2) : hex(0x8f9ab0)), 12);  // 台の石
  g.cyl(T(0, 0.18, 0, 0.06, 2.55, 0.06), hex(0xf4f1ea), 8);                                      // さお
  g.sphere(T(0, 2.78, 0, 0.13, 0.13, 0.13), hex(0xffd166), 8, 6);                                // てっぺんの玉
  CPModels.pole = g.mesh();
  CPModels.cloth = new Geo().box(T(0, 0, 0, 1, 1, 1), WHITE).mesh();
}

function drawCheckpoints() {
  const list = cpList();
  if (!list.length) return;
  if (!CPModels.pole) buildCheckpointModels();
  const tint = Level.tint || WHITE;
  // 布は いつも画面の横向きに広げる（真横から見て 線になって見えなくならないように）
  const cr = R.camRight || [1, 0, 0];
  const rl = Math.hypot(cr[0], cr[2]) || 1, rx = cr[0] / rl, rz = cr[2] / rl;
  const ry = Math.atan2(-rz, rx);
  for (const c of list) {
    const s = 1 + c.pop * 0.25;
    drawMesh(CPModels.pole, T(c.x, c.y, c.z, s, s, s), tint);
    // 三角の布：細い帯を 先へいくほど 低くして 波打たせる
    const n = 5, len = 1.05, col = c.on ? CP_ON : CP_OFF;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const wave = Math.sin(c.t * (c.on ? 6 : 3.5) - i * 0.9) * 0.14 * u;
      const d = 0.07 + u * len;
      drawMesh(CPModels.cloth, T(c.x + rx * d - rz * wave, c.y + 2.35 * s, c.z + rz * d + rx * wave, len / n * 1.04, 0.62 * (1 - u * 0.8), 0.04, ry + Math.sin(c.t * 4 - i * 0.9) * 0.25), col, c.on ? 0.35 : 0.05);
    }
    drawShadow(c.x, c.y, c.z, 0.5, 0.25);
  }
}
