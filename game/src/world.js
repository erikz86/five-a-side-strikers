// Aturan dan state pertandingan, tanpa gambar dan tanpa browser: dua tim berisi lima
// pemain (satu kiper + empat lapangan), bola dengan fisika bergulir dan meninggi,
// operan, tembakan, tekel, gol, kickoff ulang, jam 90 detik, dan full-time.
// step() maju satu langkah tetap dan mengembalikan kejadian sebagai bit flag, supaya
// pemanggil bisa bereaksi (bunyi, banner, layar) tanpa world tahu soal layar atau suara.
import { BALL, GOAL, MATCH_SECONDS, GOAL_PAUSE, PITCH, PLAYER, STEP, TEAMS } from './config.js';

export const EVENT_GOAL_BLUE = 1;
export const EVENT_GOAL_RED = 2;
export const EVENT_OVER = 4;
export const EVENT_SAVE = 8;
export const EVENT_SHOT = 16;
export const EVENT_PASS = 32;
export const EVENT_STEAL = 64;

/** Formasi kickoff: kiper + dua bek + dua penyerang, per tim (x relatif ke gawang sendiri). */
const SPOTS = [
  { x: 0.05, y: 0.5, role: 'keeper' },
  { x: 0.22, y: 0.22, role: 'defender' },
  { x: 0.22, y: 0.78, role: 'defender' },
  { x: 0.45, y: 0.3, role: 'forward' },
  { x: 0.45, y: 0.7, role: 'forward' },
];

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  let rng = random;
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < 5; index += 1) {
      players.push({
        id: team * 5 + index,
        team,
        number: index + 1,
        role: SPOTS[index].role,
        x: 0, y: 0, vx: 0, vy: 0,
        faceX: team === 0 ? 1 : -1, faceY: 0,
        stamina: PLAYER.staminaMax,
        sprinting: false,
        shield: 0,
      });
    }
  }
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, passTarget: null };
  const state = {
    players,
    ball,
    scoreBlue: 0,
    scoreRed: 0,
    clock: MATCH_SECONDS,
    phase: 'play',
    goalTimer: 0,
    lastGoal: null,
    elapsed: 0,
    celebrate: 0,
  };

  function centreY() {
    return PITCH.y + PITCH.height / 2;
  }

  function placeKickoff(kickTeam) {
    for (const player of players) {
      const spot = SPOTS[player.id % 5];
      const attack = TEAMS[player.team === 0 ? 'blue' : 'red'].attack;
      // x diukur dari gawang sendiri ke arah gawang lawan.
      const fromOwn = spot.x * PITCH.width;
      player.x = attack === 1 ? PITCH.x + fromOwn : PITCH.x + PITCH.width - fromOwn;
      player.y = PITCH.y + spot.y * PITCH.height;
      player.vx = 0;
      player.vy = 0;
      player.faceX = attack;
      player.faceY = 0;
      player.shield = 0;
    }
    ball.x = PITCH.x + PITCH.width / 2;
    ball.y = centreY();
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    // Tim yang kebobolan (atau biru di awal) memulai dari tengah.
    ball.owner = players[kickTeam * 5 + 3];
    ball.owner.x = ball.x - TEAMS[kickTeam === 0 ? 'blue' : 'red'].attack * 24;
    ball.owner.y = ball.y;
    ball.passTarget = null;
  }

  function reset(nextRandom) {
    if (nextRandom) rng = nextRandom;
    state.scoreBlue = 0;
    state.scoreRed = 0;
    state.clock = MATCH_SECONDS;
    state.phase = 'play';
    state.goalTimer = 0;
    state.lastGoal = null;
    state.elapsed = 0;
    state.celebrate = 0;
    placeKickoff(0);
  }

  /** Tembakan: bola melesat ke gawang lawan dan meninggi (vz) — visual "shot meninggi". */
  function shoot(player) {
    if (ball.owner !== player) return false;
    const target = TEAMS[player.team === 0 ? 'blue' : 'red'].attack === 1
      ? PITCH.x + PITCH.width
      : PITCH.x;
    const aimY = centreY() + (rng() - 0.5) * GOAL.mouth * 0.8;
    const dx = target - ball.x;
    const dy = aimY - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / len) * BALL.shootSpeed;
    ball.vy = (dy / len) * BALL.shootSpeed;
    ball.vz = 150 + rng() * 70;
    ball.owner = null;
    ball.passTarget = null;
    return true;
  }

  /** Operan: bola mengalir ke rekan setim yang dituju. */
  function pass(player, target) {
    if (ball.owner !== player || !target || target === player) return false;
    const dx = target.x - ball.x;
    const dy = target.y - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = Math.min(BALL.passSpeed, 240 + len * 0.9);
    ball.vx = (dx / len) * speed;
    ball.vy = (dy / len) * speed;
    ball.vz = 0;
    ball.owner = null;
    ball.passTarget = target;
    return true;
  }

  function goalFor(team) {
    if (team === 0) state.scoreBlue += 1;
    else state.scoreRed += 1;
    state.lastGoal = team;
    state.phase = 'goal';
    state.goalTimer = GOAL_PAUSE;
    state.celebrate = 1;
    ball.owner = null;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
  }

  function movePlayer(player, mx, my, sprint, dt) {
    const len = Math.hypot(mx, my);
    const nx = len > 0 ? mx / len : 0;
    const ny = len > 0 ? my / len : 0;
    const wantSprint = sprint && player.stamina > 1 && len > 0;
    const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    player.vx = nx * speed;
    player.vy = ny * speed;
    player.sprinting = wantSprint;
    if (wantSprint) player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
    player.x = clamp(player.x + player.vx * dt, PITCH.x - GOAL.depth, PITCH.x + PITCH.width + GOAL.depth);
    player.y = clamp(player.y + player.vy * dt, PITCH.y, PITCH.y + PITCH.height);
    if (len > 0) {
      player.faceX = nx;
      player.faceY = ny;
    }
    if (player.shield > 0) player.shield -= dt;
  }

  function glueBallToOwner() {
    const owner = ball.owner;
    if (!owner) return;
    ball.x = owner.x + owner.faceX * (PLAYER.radius + BALL.radius + 3);
    ball.y = owner.y + owner.faceY * (PLAYER.radius + BALL.radius + 3);
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
  }

  /**
   * Satu langkah tetap. `moves` berisi satu {x, y, sprint} per pemain (indeks = id pemain),
   * `acts` berisi aksi pemilik bola {shoot, passTarget} untuk pemain yang dikendalikan.
   * Dengan `harmless` (latar layar judul) bola bergulir tapi tidak ada gol dan jam diam.
   */
  function step(dt, moves, acts, harmless) {
    let events = 0;
    if (state.phase === 'over') return events;
    state.elapsed += dt;

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      state.celebrate = Math.max(0, state.celebrate - dt / 3);
      if (state.goalTimer <= 0) {
        placeKickoff(state.lastGoal === 0 ? 1 : 0);
        state.phase = 'play';
      }
      return events;
    }

    if (!harmless) {
      state.clock -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        state.phase = 'over';
        return EVENT_OVER;
      }
    }

    for (const player of players) {
      const move = moves[player.id] || { x: 0, y: 0, sprint: false };
      movePlayer(player, move.x, move.y, move.sprint, dt);
    }

    // Aksi pemilik bola: tembak atau oper (hanya satu per langkah).
    if (acts && ball.owner) {
      if (acts.shoot && shoot(ball.owner)) events |= EVENT_SHOT;
      else if (acts.passTarget && pass(ball.owner, acts.passTarget)) events |= EVENT_PASS;
    }

    // Tekel: lawan yang menempel penguasa bola bisa merebutnya, tapi tidak instan —
    // peluang per detik memberi pembawa bola waktu mengoper atau menembak.
    if (ball.owner && ball.owner.shield <= 0) {
      for (const player of players) {
        if (player.team === ball.owner.team) continue;
        if (distance(player.x, player.y, ball.owner.x, ball.owner.y) < PLAYER.tackleReach
          && rng() < dt * 2.4) {
          ball.owner = player;
          player.shield = PLAYER.stealShield;
          ball.passTarget = null;
          events |= EVENT_STEAL;
          break;
        }
      }
    }

    // Bola bebas: bergulir, gesekan, naik-turun, lalu pantul atau gol.
    if (!ball.owner) {
      const damp = Math.exp(-BALL.rollFriction * dt);
      ball.vx *= damp;
      ball.vy *= damp;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.z > 0 || ball.vz !== 0) {
        ball.vz -= BALL.gravity * dt;
        ball.z += ball.vz * dt;
        if (ball.z <= 0) {
          ball.z = 0;
          ball.vz = 0;
        }
      }
      const inMouth = ball.y > centreY() - GOAL.mouth / 2 && ball.y < centreY() + GOAL.mouth / 2;
      const lowEnough = ball.z < GOAL.barHeight;
      if (!harmless && ball.x < PITCH.x && inMouth && lowEnough) {
        goalFor(1);
        return events | EVENT_GOAL_RED;
      }
      if (!harmless && ball.x > PITCH.x + PITCH.width && inMouth && lowEnough) {
        goalFor(0);
        return events | EVENT_GOAL_BLUE;
      }
      // Pantul dinding: sisi kiri/kanan hanya di luar mulut gawang, atas/bawah selalu.
      if (ball.x < PITCH.x && !(inMouth && lowEnough)) {
        ball.x = PITCH.x;
        ball.vx = Math.abs(ball.vx) * 0.6;
      } else if (ball.x > PITCH.x + PITCH.width && !(inMouth && lowEnough)) {
        ball.x = PITCH.x + PITCH.width;
        ball.vx = -Math.abs(ball.vx) * 0.6;
      }
      if (ball.y < PITCH.y) {
        ball.y = PITCH.y;
        ball.vy = Math.abs(ball.vy) * 0.6;
      } else if (ball.y > PITCH.y + PITCH.height) {
        ball.y = PITCH.y + PITCH.height;
        ball.vy = -Math.abs(ball.vy) * 0.6;
      }
      // Bola keluar lewat mulut gawang tapi di atas mistar: pantulkan kembali.
      if (ball.x < PITCH.x - GOAL.depth || ball.x > PITCH.x + PITCH.width + GOAL.depth) {
        ball.x = clamp(ball.x, PITCH.x - GOAL.depth, PITCH.x + PITCH.width + GOAL.depth);
        ball.vx = -ball.vx * 0.5;
      }

      // Tangkap atau tepis: rekan yang dituju operan lebih mudah menangkap; kiper
      // menepis bola keras ke arah gawangnya, pemain lapangan menangkap bola pelan.
      const speed = Math.hypot(ball.vx, ball.vy);
      for (const player of players) {
        const reach = player === ball.passTarget
          ? 26
          : player.role === 'keeper' ? BALL.keeperReach : 18;
        if (distance(player.x, player.y, ball.x, ball.y) > reach) continue;
        const ownGoalX = player.team === 0 ? PITCH.x : PITCH.x + PITCH.width;
        const ballToGoal = player.team === 0 ? ball.x < ownGoalX + 240 : ball.x > ownGoalX - 240;
        const incoming = player.team === 0 ? ball.vx < -80 : ball.vx > 80;
        if (player.role === 'keeper' && ballToGoal && incoming && speed > BALL.catchSpeed && rng() < 0.75) {
          // Tepisan kiper: bola memantul menjauh dari gawang.
          ball.vx = (player.team === 0 ? 1 : -1) * (220 + rng() * 140);
          ball.vy = (rng() - 0.5) * 420;
          ball.vz = 60 + rng() * 60;
          ball.passTarget = null;
          events |= EVENT_SAVE;
          break;
        }
        if (speed < BALL.catchSpeed || player === ball.passTarget) {
          ball.owner = player;
          ball.passTarget = null;
          glueBallToOwner();
          break;
        }
      }
    }

    glueBallToOwner();
    return events;
  }

  reset();
  return { state, reset, step, shoot, pass };
}
