// Boot dan satu loop: input dibaca tiap frame, world maju dalam langkah tetap 1/60 dtk
// (beberapa dalam satu frame yang lambat, tidak ada dalam frame yang cepat), dan
// renderer melukis apa yang ada. Pertandingan berpindah antar empat layar: judul,
// main, jeda, dan full-time; gol menampilkan banner di tengah layar main.
//
// ?seed=N menetapkan benih pertandingan. ?shot=start|play|end (dengan &seed=N)
// menggelar adegan itu sebagai pengganti loop, melukisnya dua kali, lalu menyalakan
// window.__shotReady untuk screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL_BLUE, EVENT_GOAL_RED, EVENT_OVER, EVENT_SAVE, EVENT_SHOT } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, createInput } from './input.js';
import { decideMoves, nearestBlueToBall } from './ai.js';
import { sound } from './sound.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** Frame terpanjang yang dikejar loop; jeda lebih panjang (tab tersembunyi) dibuang. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const rng = createRandom(seed);
const world = createWorld(rng);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Penyimpanan bisa mati (jendela privat): skor terbaik lalu hanya seumur kunjungan.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, seed);
  world.state.controlledId = nearestBlueToBall(world.state).id;
  if (scene.score) {
    status.textContent = `FULL TIME BIRU ${scene.score.blue} - ${scene.score.red} MERAH (percobaan ${scene.score.attempt + 1})`;
    window.__shotScore = scene.score;
  } else if (name === 'play') {
    status.textContent = `PLAY BIRU ${world.state.scoreBlue} - ${world.state.scoreRed} MERAH`;
  } else {
    status.textContent = 'KAMPUNG STRIKERS title screen';
  }
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, 1 / 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let controlledId = nearestBlueToBall(world.state).id;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    controlledId = nearestBlueToBall(world.state).id;
    world.state.controlledId = controlledId;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Main. BIRU lawan MERAH, 90 detik.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    sound.whistle(true);
    const total = world.state.scoreBlue + world.state.scoreRed;
    if (total > best) {
      best = total;
      saveBest(best);
    }
    announce(`Full time. BIRU ${world.state.scoreBlue} - ${world.state.scoreRed} MERAH.`);
  }

  function switchControlIfNeeded() {
    // Kendali pindah ke pemain BIRU terdekat dari bola begitu penguasaan berubah.
    const nearest = nearestBlueToBall(world.state);
    if (world.state.ball.owner && world.state.ball.owner.team === 0) {
      controlledId = world.state.ball.owner.id;
    } else if (!world.state.ball.owner) {
      controlledId = nearest.id;
    }
    world.state.controlledId = controlledId;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      sound.unlock();
      startGame();
    } else if (actions & ACTION_RESTART && screen === SCREEN_OVER) {
      sound.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Lanjut main.');
    }
    return actions;
  }

  function stepPlay(actions) {
    const controlled = world.state.players[controlledId];
    const dir = input.direction();
    const decided = decideMoves(world.state, controlledId, rng);
    decided.moves[controlledId] = { x: dir.x, y: dir.y, sprint: input.sprintHeld() };
    let acts = { shoot: false, passTarget: null };
    if (world.state.ball.owner === controlled) {
      if (actions & ACTION_SHOOT) {
        // Tembak searah gerak; bila diam, ke gawang lawan.
        acts.shoot = true;
        if (dir.x === 0 && dir.y === 0) {
          controlled.faceX = controlled.team === 0 ? 1 : -1;
          controlled.faceY = 0;
        }
      } else if (actions & ACTION_PASS) {
        const click = input.takeClick();
        let target = null;
        if (click) {
          // Oper ke rekan yang paling searah dengan titik klik.
          let bestScore = -Infinity;
          for (const mate of world.state.players) {
            if (mate.team !== 0 || mate === controlled) continue;
            const dx = mate.x - controlled.x;
            const dy = mate.y - controlled.y;
            const len = Math.hypot(dx, dy) || 1;
            const cx = click.x - controlled.x;
            const cy = click.y - controlled.y;
            const clen = Math.hypot(cx, cy) || 1;
            const alignment = (dx / len) * (cx / clen) + (dy / len) * (cy / clen);
            const score = alignment * 100 - len * 0.05;
            if (score > bestScore) {
              bestScore = score;
              target = mate;
            }
          }
        } else {
          // Oper keyboard: rekan terdekat searah hadap.
          let bestScore = -Infinity;
          for (const mate of world.state.players) {
            if (mate.team !== 0 || mate === controlled) continue;
            const dx = mate.x - controlled.x;
            const dy = mate.y - controlled.y;
            const len = Math.hypot(dx, dy) || 1;
            const alignment = (dx / len) * controlled.faceX + (dy / len) * controlled.faceY;
            const score = alignment * 100 - len * 0.05;
            if (score > bestScore) {
              bestScore = score;
              target = mate;
            }
          }
        }
        acts.passTarget = target;
      }
    }
    if (decided.acts.shoot) acts.shoot = true;
    if (decided.acts.passTarget) acts.passTarget = decided.acts.passTarget;
    const events = world.step(STEP, decided.moves, acts, false);
    if (events & EVENT_SHOT) sound.kick();
    if (events & EVENT_SAVE) sound.kick();
    if (events & EVENT_GOAL_BLUE || events & EVENT_GOAL_RED) {
      sound.cheer();
      sound.whistle(false);
      announce(`Gol! BIRU ${world.state.scoreBlue} - ${world.state.scoreRed} MERAH.`);
    }
    if (events & EVENT_OVER) endGame();
    else switchControlIfNeeded();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE) {
      // Latar judul: dunia berjalan tanpa gol dan jam diam.
      while (accumulator >= STEP) {
        const decided = decideMoves(world.state, -1, rng);
        world.step(STEP, decided.moves, decided.acts, true);
        accumulator -= STEP;
      }
      world.state.controlledId = nearestBlueToBall(world.state).id;
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        stepPlay(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, 1 / 60);
  }

  // Meninggalkan tab menjeda pertandingan yang berjalan, bukan membiarkan gol tanpa terlihat.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    }
  });

  world.state.controlledId = controlledId;
  announce('Kampung Strikers. Tekan Enter untuk main.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
