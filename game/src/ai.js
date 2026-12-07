// Taktik: keputusan gerak tiap pemain yang tidak dikendalikan manusia — seluruh tim
// MERAH (AI), kiper kedua tim, dan rekan BIRU yang bukan pemain aktif. Satu fungsi
// per peran supaya outline source terbaca: kejar bola, pressing, oper saat ditekan,
// tembak dalam jangkauan, kiper menutup gawang.
import { GOAL, PITCH, PLAYER } from './config.js';

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function toward(fromX, fromY, toX, toY) {
  const len = Math.hypot(toX - fromX, toY - fromY) || 1;
  return { x: (toX - fromX) / len, y: (toY - fromY) / len };
}

function centreY() {
  return PITCH.y + PITCH.height / 2;
}

function ownGoalX(team) {
  return team === 0 ? PITCH.x : PITCH.x + PITCH.width;
}

function enemyGoalX(team) {
  return team === 0 ? PITCH.x + PITCH.width : PITCH.x;
}

/** Titik formasi pemain saat timnya tidak menguasai bola (geser mengikuti bola). */
function homeSpot(player, ball) {
  const attack = player.team === 0 ? 1 : -1;
  const base = (player.id % 5) * 0.16 + 0.12;
  const shift = (ball.x - (PITCH.x + PITCH.width / 2)) / PITCH.width;
  const fx = attack === 1
    ? PITCH.x + (base + shift * 0.18) * PITCH.width
    : PITCH.x + (1 - base - shift * 0.18) * PITCH.width;
  const fy = PITCH.y + (0.2 + (player.id % 5) * 0.15) * PITCH.height
    + (ball.y - centreY()) * 0.12;
  return { x: clamp(fx, PITCH.x + 30, PITCH.x + PITCH.width - 30), y: clamp(fy, PITCH.y + 30, PITCH.y + PITCH.height - 30) };
}

/** Kiper: berdiri di garis gawang mengikuti tinggi bola, maju bila bola dekat. */
function keeperMove(state, player, ball) {
  const lineX = ownGoalX(player.team) + (player.team === 0 ? 26 : -26);
  const near = distance(ball.x, ball.y, ownGoalX(player.team), ball.y) < 260;
  const targetX = near ? lineX + (player.team === 0 ? 34 : -34) : lineX;
  // Kiper tidak sempurna: posisinya bergoyang mengikuti irama, kadang selangkah telat.
  const wobble = Math.sin(state.elapsed * 1.3 + player.id * 2.1) * 34;
  const targetY = clamp(ball.y + wobble, centreY() - GOAL.mouth / 2 + 12, centreY() + GOAL.mouth / 2 - 12);
  const dir = toward(player.x, player.y, targetX, targetY);
  const far = distance(player.x, player.y, targetX, targetY);
  if (far < 6) return { x: 0, y: 0, sprint: false };
  return { x: dir.x, y: dir.y, sprint: false };
}

/** Pembawa bola AI: giring ke gawang lawan, tembak bila dekat, oper bila ditekan. */
function carrierMove(state, player, rng) {
  const goalX = enemyGoalX(player.team);
  const goalDist = distance(player.x, player.y, goalX, centreY());
  if (goalDist < 380) return { x: 0, y: 0, sprint: false, shoot: true };
  // Di sepertiga akhir jangan oper karena ditekan: giring terus sampai jarak tembak.
  const presser = goalDist < 420 ? null : nearestFoe(state, player, 28);
  if (presser) {
    const mate = freestMate(state, player);
    if (mate) return { x: 0, y: 0, sprint: false, passTarget: mate };
  }
  // Giring menyamping bila jalan lurus tertutup lawan.
  const dir = toward(player.x, player.y, goalX, centreY() + (rng() - 0.5) * 120);
  return { x: dir.x, y: dir.y, sprint: goalDist > 380 && player.stamina > 45 };
}

function nearestFoe(state, player, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    const d = distance(player.x, player.y, other.x, other.y);
    if (d < bestDist) {
      bestDist = d;
      best = other;
    }
  }
  return best;
}

/** Rekan dengan ruang paling lega ke arah gawang lawan (untuk operan). */
function freestMate(state, player) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== player.team || mate === player) continue;
    const forward = (mate.x - player.x) * (player.team === 0 ? 1 : -1);
    const foeNear = nearestFoe(state, mate, 90);
    const score = forward - (foeNear ? 120 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Satu pemain AI (bukan kiper, bukan pembawa bola): kejar, pressing, atau jaga posisi. */
function fieldMove(state, player, controlledId, rng) {
  const ball = state.ball;
  if (player.id === controlledId) return null;
  if (ball.owner === player) return carrierMove(state, player, rng);
  if (ball.owner && ball.owner.team === player.team) {
    // Tim menguasai bola: buka ruang ke depan.
    const spot = homeSpot(player, ball);
    const ahead = { x: spot.x + (player.team === 0 ? 60 : -60), y: spot.y };
    const dir = toward(player.x, player.y, ahead.x, ahead.y);
    const far = distance(player.x, player.y, ahead.x, ahead.y);
    return far < 10 ? { x: 0, y: 0, sprint: false } : { x: dir.x, y: dir.y, sprint: false };
  }
  // Bola lepas atau milik lawan: yang terdekat mengejar, yang lain pressing/potong jalur.
  const mates = state.players.filter((p) => p.team === player.team && p.role !== 'keeper' && p.id !== controlledId);
  let chaser = null;
  let best = Infinity;
  for (const mate of mates) {
    const d = distance(mate.x, mate.y, ball.x, ball.y);
    if (d < best) {
      best = d;
      chaser = mate;
    }
  }
  if (chaser === player) {
    const predictX = ball.x + (ball.vx || 0) * 0.25;
    const predictY = ball.y + (ball.vy || 0) * 0.25;
    const dir = toward(player.x, player.y, predictX, predictY);
    return { x: dir.x, y: dir.y, sprint: best > 130 && player.stamina > 35 };
  }
  if (ball.owner) {
    // Potong jalur operan: di antara pembawa bola dan rekan terdekatnya.
    const mate = freestMate(state, ball.owner);
    const targetX = mate ? (ball.owner.x + mate.x) / 2 : ball.owner.x;
    const targetY = mate ? (ball.owner.y + mate.y) / 2 : ball.owner.y;
    const dir = toward(player.x, player.y, targetX, targetY);
    const far = distance(player.x, player.y, targetX, targetY);
    return far < 12 ? { x: 0, y: 0, sprint: false } : { x: dir.x, y: dir.y, sprint: false };
  }
  const spot = homeSpot(player, ball);
  const dir = toward(player.x, player.y, spot.x, spot.y);
  const far = distance(player.x, player.y, spot.x, spot.y);
  return far < 10 ? { x: 0, y: 0, sprint: false } : { x: dir.x, y: dir.y, sprint: false };
}

/**
 * Keputusan gerak + aksi untuk semua pemain kecuali `controlledId` (pemain manusia).
 * Mengembalikan array sepanjang 10 pemain: {x, y, sprint} plus, bila ada, shoot/passTarget.
 * `rng` dipakai pembawa bola AI supaya giringnya tidak selalu lurus.
 */
export function decideMoves(state, controlledId, rng) {
  const moves = [];
  const acts = { shoot: false, passTarget: null };
  for (const player of state.players) {
    if (player.id === controlledId) {
      moves[player.id] = { x: 0, y: 0, sprint: false };
      continue;
    }
    // Kiper yang menguasai bola langsung mengoper keluar, bukan menggiring naik.
    if (state.ball.owner === player && player.role === 'keeper') {
      const mate = freestMate(state, player);
      if (mate) acts.passTarget = mate;
      moves[player.id] = { x: 0, y: 0, sprint: false };
      continue;
    }
    let move;
    if (player.role === 'keeper') move = keeperMove(state, player, state.ball);
    else if (state.ball.owner === player) {
      move = carrierMove(state, player, rng);
      if (move.shoot) acts.shoot = true;
      if (move.passTarget) acts.passTarget = move.passTarget;
    } else move = fieldMove(state, player, controlledId, rng);
    moves[player.id] = { x: move.x, y: move.y, sprint: move.sprint };
  }
  return { moves, acts };
}

/** Pemain BIRU terdekat dari bola — yang dikendalikan manusia. */
export function nearestBlueToBall(state) {
  let best = state.players[0];
  let bestDist = Infinity;
  for (const player of state.players) {
    if (player.team !== 0) continue;
    const d = distance(player.x, player.y, state.ball.x, state.ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  return best;
}
