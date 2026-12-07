// Menggambar saja: state world + layar saat ini masuk, piksel keluar. Lapangan logis
// 1280x720 diskalakan pas ke jendela dan dipusatkan. Tribun titik-titik di sekeliling
// lapangan melompat saat gol; tembakan yang meninggi digambar membesar dengan
// bayangan yang mengecil. Teks angka dibuat ulang hanya bila angkanya berubah.
import { BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLORS = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
const CONFETTI_COLORS = ['#fbbf24', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'];

function cachedText(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const clockLabel = cachedText('');
  const scoreLabel = cachedText('');
  const confetti = [];
  let confettiSpawned = false;

  // Tribun: titik-titik penonton di sekeliling lapangan, posisi tetap dari indeks.
  const crowd = [];
  let seed = 1234567;
  function nextCrowdRandom() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  }
  for (let side = 0; side < 4; side += 1) {
    const count = side < 2 ? 46 : 22;
    for (let i = 0; i < count; i += 1) {
      const t = (i + 0.5) / count;
      let x;
      let y;
      if (side === 0) {
        x = PITCH.x + t * PITCH.width;
        y = PITCH.y - 22 - nextCrowdRandom() * 26;
      } else if (side === 1) {
        x = PITCH.x + t * PITCH.width;
        y = PITCH.y + PITCH.height + 22 + nextCrowdRandom() * 26;
      } else if (side === 2) {
        x = PITCH.x - 22 - nextCrowdRandom() * 26;
        y = PITCH.y + t * PITCH.height;
      } else {
        x = PITCH.x + PITCH.width + 22 + nextCrowdRandom() * 26;
        y = PITCH.y + t * PITCH.height;
      }
      crowd.push({
        x, y,
        color: CROWD_COLORS[Math.floor(nextCrowdRandom() * CROWD_COLORS.length)],
        phase: nextCrowdRandom() * Math.PI * 2,
      });
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || '400'}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || '400'} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawPitch(state) {
    // Garis-garis potong rumput.
    for (let stripe = 0; stripe < 10; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      context.fillRect(PITCH.x, PITCH.y + (stripe * PITCH.height) / 10, PITCH.width, PITCH.height / 10 + 1);
    }
    // Tribun melompat saat perayaan gol.
    const jump = state.celebrate > 0 ? state.celebrate * 9 : 0;
    for (const fan of crowd) {
      const lift = jump > 0 ? Math.abs(Math.sin(fan.phase + state.elapsed * 9)) * jump : 0;
      context.fillStyle = fan.color;
      context.beginPath();
      context.arc(fan.x, fan.y - lift, 4.5, 0, Math.PI * 2);
      context.fill();
    }
    // Garis lapangan.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Kotak penalti + kotak gawang, kiri dan kanan.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(x0, PITCH.y + 120, dir * 150, PITCH.height - 240);
      context.strokeRect(x0, PITCH.y + 200, dir * 60, PITCH.height - 400);
      context.beginPath();
      context.arc(x0 + dir * 150, PITCH.y + PITCH.height / 2, 60, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
    }
    // Busur sudut.
    for (const cx of [PITCH.x, PITCH.x + PITCH.width]) {
      for (const cy of [PITCH.y, PITCH.y + PITCH.height]) {
        context.beginPath();
        context.arc(cx, cy, 18, 0, Math.PI * 2);
        context.stroke();
      }
    }
    drawGoal(0);
    drawGoal(1);
  }

  function drawGoal(side) {
    const cy = PITCH.y + PITCH.height / 2;
    const top = cy - GOAL.mouth / 2;
    const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
    const x1 = side === 0 ? PITCH.x : PITCH.x + PITCH.width + GOAL.depth;
    context.fillStyle = 'rgba(255, 255, 255, 0.16)';
    context.fillRect(Math.min(x0, x1), top, GOAL.depth, GOAL.mouth);
    // Jaring: garis-garis silang tipis.
    context.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    context.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      context.beginPath();
      context.moveTo(Math.min(x0, x1), top + (i * GOAL.mouth) / 5);
      context.lineTo(Math.max(x0, x1), top + (i * GOAL.mouth) / 5);
      context.stroke();
    }
    for (let i = 1; i < 3; i += 1) {
      context.beginPath();
      context.moveTo(Math.min(x0, x1) + (i * GOAL.depth) / 3, top);
      context.lineTo(Math.min(x0, x1) + (i * GOAL.depth) / 3, top + GOAL.mouth);
      context.stroke();
    }
    // Tiang + mistar.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x0, top);
    context.lineTo(x1, top);
    context.lineTo(x1, top + GOAL.mouth);
    context.lineTo(x0, top + GOAL.mouth);
    context.stroke();
  }

  function drawPlayers(state, controlledId) {
    for (const player of state.players) {
      const team = TEAMS[player.team === 0 ? 'blue' : 'red'];
      // Bayangan.
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(player.x + 2, player.y + PLAYER.radius - 2, PLAYER.radius, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
      context.fill();
      // Ring penanda pemain yang dikendalikan.
      if (player.id === controlledId) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.ellipse(player.x, player.y + PLAYER.radius + 3, PLAYER.radius + 6, 7, 0, 0, Math.PI * 2);
        context.stroke();
      }
      // Badan + nomor punggung.
      context.fillStyle = team.shirt;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2.5;
      context.stroke();
      text(String(player.number), player.x, player.y + 5, 13, '#ffffff', 'center', '700');
      // Bar stamina di atas pemain yang dikendalikan.
      if (player.id === controlledId) {
        const w = 40;
        const h = 5;
        context.fillStyle = 'rgba(0, 0, 0, 0.55)';
        context.fillRect(player.x - w / 2, player.y - PLAYER.radius - 14, w, h);
        context.fillStyle = player.stamina > 30 ? '#4ade80' : '#f87171';
        context.fillRect(player.x - w / 2, player.y - PLAYER.radius - 14, (w * player.stamina) / 100, h);
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // Bayangan mengecil saat bola meninggi; bola membesar saat naik.
    const heightScale = 1 + ball.z / 260;
    const shadowScale = Math.max(0.4, 1 - ball.z / 320);
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x, ball.y + BALL.radius, BALL.radius * shadowScale, BALL.radius * 0.45 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    const by = ball.y - ball.z;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * heightScale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#0f172a';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#0f172a';
    context.beginPath();
    context.arc(ball.x, by, 2.2 * heightScale, 0, Math.PI * 2);
    context.fill();
  }

  function drawScoreboard(state) {
    const boardW = 560;
    const boardH = 64;
    const x = (FIELD.width - boardW) / 2;
    const y = 14;
    context.fillStyle = PALETTE.board;
    roundRect(x, y, boardW, boardH, 12);
    context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = 2;
    context.stroke();
    const score = `${state.scoreBlue} - ${state.scoreRed}`;
    text(`BIRU  ${score}  MERAH`, FIELD.width / 2 - 52, y + 42, 30, PALETTE.text, 'center', '800');
    text(clockLabel(formatClock(state.clock)), FIELD.width / 2 + 218, y + 42, 30, PALETTE.gold, 'center', '800');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const lineH = 34;
    const height = 150 + lines.length * lineH + 74;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = accent || 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = 2;
    context.stroke();
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 122 + i * lineH, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 23, PALETTE.gold, 'center', '700');
  }

  function spawnConfetti() {
    confetti.length = 0;
    for (let i = 0; i < 90; i += 1) {
      confetti.push({
        x: FIELD.width / 2 + (Math.random() - 0.5) * 700,
        y: 200 + Math.random() * 120,
        vx: (Math.random() - 0.5) * 120,
        vy: 60 + Math.random() * 140,
        size: 5 + Math.random() * 6,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        spin: Math.random() * Math.PI * 2,
      });
    }
    confettiSpawned = true;
  }

  function drawConfetti(dt) {
    if (confetti.length === 0) return;
    for (const piece of confetti) {
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.spin += dt * 6;
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.spin);
      context.fillStyle = piece.color;
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
  }

  function drawGoalBanner(state) {
    const scorer = state.lastGoal === 0 ? 'BIRU' : 'MERAH';
    if (!confettiSpawned) spawnConfetti();
    text('GOOOL!', FIELD.width / 2, 330, 92, PALETTE.gold, 'center', '900');
    text(`Gol untuk ${scorer}!  Skor ${state.scoreBlue} - ${state.scoreRed}`, FIELD.width / 2, 380, 30, PALETTE.text, 'center', '700');
  }

  /** Gambar satu frame: lapangan, pemain, bola, papan skor, lalu panel layar. */
  function draw(state, screen, dt) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawPitch(state);
    drawPlayers(state, screen === SCREEN_PLAY || screen === SCREEN_PAUSED ? state.controlledId : -1);
    drawBall(state);
    drawScoreboard(state);
    if (screen === SCREEN_PLAY) {
      if (state.phase === 'goal') {
        drawConfetti(dt);
        drawGoalBanner(state);
      }
    } else if (screen === SCREEN_TITLE) {
      confettiSpawned = false;
      drawPanel('KAMPUNG STRIKERS', [
        'Sepak bola kampung 5 lawan 5 — BIRU (kamu) vs MERAH.',
        'Oper, sprint, tembak, dan cetak gol sebelum 90 detik habis.',
        'WASD / Panah gerak  •  SPASI tembak  •  X / klik oper',
        'SHIFT sprint  •  P jeda  •  R main lagi sesudah full-time',
      ], 'Tekan ENTER untuk main', '#fbbf24');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('JEDA', ['Pertandingan berhenti. Tarik napas dulu.'], 'Tekan P untuk lanjut', '#38bdf8');
    } else if (screen === SCREEN_OVER) {
      confettiSpawned = false;
      const winner = state.scoreBlue > state.scoreRed ? 'BIRU MENANG!' : state.scoreRed > state.scoreBlue ? 'MERAH MENANG!' : 'SERI!';
      drawPanel('FULL TIME', [
        `Skor akhir:  BIRU ${state.scoreBlue} - ${state.scoreRed} MERAH`,
        winner,
        `Pertandingan ${MATCH_SECONDS} detik selesai.`,
      ], 'Tekan R untuk main lagi', '#4ade80');
    }
  }

  /** Ubah koordinat piksel layar menjadi koordinat logis lapangan 1280x720. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const offsetX = (rect.width - FIELD.width * scale) / 2;
    const offsetY = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical };
}
