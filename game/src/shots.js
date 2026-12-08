// Adegan screenshot di balik ?shot=start|play|end. Masing-masing memainkan aturan
// asli maju dari state segar, dikemudikan autopilot sederhana (kejar bola, oper bila
// ditekan, tembak bila dekat gawang), sehingga frame-nya adalah rupa pertandingan
// sungguhan dan benih yang sama selalu memberi frame yang sama.
import { MATCH_SECONDS, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_GOAL_BLUE, EVENT_OVER } from './world.js';
import { decideMoves, nearestBlueToBall } from './ai.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 26;

/**
 * Autopilot pemain BIRU yang dikendalikan: kejar bola bila tidak menguasainya;
 * bila menguasainya, giring ke gawang MERAH dan tembak dalam jangkauan 300,
 * oper ke rekan paling bebas bila lawan menempel.
 */
export function autopilotControl(state, rng) {
  const controlled = nearestBlueToBall(state);
  const ball = state.ball;
  const goalX = 70 + 1140;
  const goalY = 110 + 270;
  let move = { x: 0, y: 0, sprint: false };
  let acts = { shoot: false, passTarget: null };
  if (ball.owner === controlled) {
    const distGoal = Math.hypot(goalX - controlled.x, goalY - controlled.y);
    if (distGoal < 300) {
      acts.shoot = true;
      return { controlled, move, acts };
    }
    let presser = null;
    for (const foe of state.players) {
      if (foe.team === 1 && Math.hypot(foe.x - controlled.x, foe.y - controlled.y) < 30) presser = foe;
    }
    if (presser) {
      let bestMate = null;
      let bestForward = -Infinity;
      for (const mate of state.players) {
        if (mate.team !== 0 || mate === controlled) continue;
        const forward = mate.x - controlled.x;
        if (forward > bestForward) {
          bestForward = forward;
          bestMate = mate;
        }
      }
      if (bestMate) {
        acts.passTarget = bestMate;
        return { controlled, move, acts };
      }
    }
    const len = Math.hypot(goalX - controlled.x, goalY - controlled.y) || 1;
    move = { x: (goalX - controlled.x) / len, y: (goalY - controlled.y) / len, sprint: distGoal > 380 };
    return { controlled, move, acts };
  }
  // Kejar bola (prediksi sedikit ke depan bila bola bergulir).
  const tx = ball.x + (ball.vx || 0) * 0.2;
  const ty = ball.y + (ball.vy || 0) * 0.2;
  const len = Math.hypot(tx - controlled.x, ty - controlled.y) || 1;
  const dist = Math.hypot(tx - controlled.x, ty - controlled.y);
  move = { x: (tx - controlled.x) / len, y: (ty - controlled.y) / len, sprint: dist > 140 };
  return { controlled, move, acts };
}

/** Satu langkah autopilot penuh: kontrol + AI, lalu world.step. */
function autopilotStep(world, rng) {
  const state = world.state;
  const { controlled, move, acts } = autopilotControl(state, rng);
  const decided = decideMoves(state, controlled.id, rng);
  decided.moves[controlled.id] = move;
  const mergedActs = {
    shoot: acts.shoot || decided.acts.shoot,
    passTarget: acts.passTarget || decided.acts.passTarget,
  };
  state.controlledId = controlled.id;
  return world.step(STEP, decided.moves, mergedActs, false);
}

/**
 * Atur `world` ke adegan bernama (start, play, end; nama lain = start) dan
 * kembalikan layar yang digambar di atasnya. Adegan end mengulang dengan benih
 * berbeda sampai skor akhir bukan 0-0 (maks 8 percobaan), supaya layar full-time
 * membuktikan pertandingan bisa berakhir dengan gol.
 */
export function stageShot(name, world, seed) {
  if (name === 'goal') {
    const goal = stageGoalShot(world, seed);
    if (goal) return goal;
    // Fallback: tidak ada gol biru — pakai adegan play biasa.
    world.reset(createRandom(seed));
    const rng = createRandom(seed + 55);
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      if (autopilotStep(world, rng) & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, score: null };
  }
  if (name !== 'play' && name !== 'end') {
    world.reset(createRandom(seed));
    const rng = createRandom(seed + 77);
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      const decided = decideMoves(world.state, -1, rng);
      world.step(STEP, decided.moves, decided.acts, true);
    }
    world.state.controlledId = nearestBlueToBall(world.state).id;
    return { screen: SCREEN_TITLE, score: null };
  }
  if (name === 'play') {
    world.reset(createRandom(seed));
    const rng = createRandom(seed + 55);
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      if (autopilotStep(world, rng) & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, score: null };
  }
  // end: simulasi 90 detik penuh tanpa render — jalan sampai phase 'over'
  // (jeda gol membekukan jam, jadi langkahnya lebih dari 90 detik).
  let attempt = 0;
  let finalScore = null;
  for (attempt = 0; attempt < 8; attempt += 1) {
    const attemptSeed = seed * 100 + attempt * 13 + 7;
    world.reset(createRandom(attemptSeed));
    const rng = createRandom(attemptSeed + 999);
    for (let i = 0; i < 12000; i += 1) {
      if (autopilotStep(world, rng) & EVENT_OVER) break;
      if (world.state.phase === 'over') break;
    }
    finalScore = { blue: world.state.scoreBlue, red: world.state.scoreRed, attempt };
    if (world.state.scoreBlue + world.state.scoreRed > 0) break;
  }
  return { screen: SCREEN_OVER, score: finalScore };
}

/**
 * Adegan 'goal': mainkan autopilot sampai BIRU mencetak gol pertama, lalu
 * BERHENTI di tengah jeda perayaan (phase 'goal', celebrate penuh) supaya
 * banner GOOOL! + confetti + tribun melompat tertangkap di frame. Gol MERAH
 * atau pertandingan habis tanpa gol biru → coba benih berikut (maks 8).
 * Bila tidak ada gol biru sama sekali, jatuh ke adegan play biasa.
 */
export function stageGoalShot(world, seed) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const attemptSeed = seed * 100 + attempt * 13 + 7;
    world.reset(createRandom(attemptSeed));
    const rng = createRandom(attemptSeed + 999);
    for (let i = 0; i < 12000; i += 1) {
      const events = autopilotStep(world, rng);
      if (events & EVENT_GOAL_BLUE) {
        return { screen: SCREEN_PLAY, score: null, goal: { team: 0, attempt, step: i, seed: attemptSeed } };
      }
      if (events & EVENT_OVER) break;
      if (world.state.phase === 'over') break;
      // Gol merah: hentikan percobaan ini, coba benih berikut.
      if (world.state.phase === 'goal') break;
    }
  }
  return null;
}
