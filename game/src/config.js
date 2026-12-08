// Kampung Strikers — semua angka tuning dan warna di satu tempat.
// Lapangan logis tetap 1280x720; renderer menyesuaikan skala ke jendela,
// jadi tidak ada aturan di bawah yang bergantung pada ukuran layar.
export const FIELD = { width: 1280, height: 720 };

/** Lapangan tempat bola bergulir (sisanya tribun + papan skor). */
export const PITCH = { x: 70, y: 110, width: 1140, height: 540 };

/** Gawang: mulut setinggi ini di tengah sisi kiri/kanan, sedalam ini ke luar garis. */
export const GOAL = { mouth: 170, depth: 26, barHeight: 30 };

/** Langkah simulasi tetap, dalam detik: 60 update per detik apa pun laju layarnya. */
export const STEP = 1 / 60;

/** Satu pertandingan: 90 detik, jam menghitung mundur dari 01:30. */
export const MATCH_SECONDS = 90;

/** Jeda perayaan gol sebelum kickoff ulang. */
export const GOAL_PAUSE = 2.2;

export const PLAYER = {
  radius: 13,
  walkSpeed: 255,
  sprintSpeed: 385,
  staminaMax: 100,
  staminaDrain: 34,
  staminaRegen: 15,
  /** Jarak terdekat lawan bisa merebut bola dari penguasa bola. */
  tackleReach: 17,
  /** Setelah direbut, pemilik baru kebal direbut selama ini (detik). */
  stealShield: 0.6,
};

export const BALL = {
  radius: 8,
  /** Gesekan: kecepatan bola dikali faktor ini tiap detik saat bergulir bebas. */
  rollFriction: 0.55,
  /** Gravitasi untuk bola yang sedang meninggi (tembakan). */
  gravity: 900,
  shootSpeed: 580,
  passSpeed: 400,
  /** Bola bebas yang melambat sampai di bawah ini bisa ditangkap pemain lapangan. */
  catchSpeed: 330,
  /** Kiper menangkap/menepis bola dalam radius ini. */
  keeperReach: 30,
};

export const TEAMS = {
  blue: { name: 'BIRU', shirt: '#2563eb', trim: '#ffffff', attack: 1, label: 'BIRU' },
  red: { name: 'MERAH', shirt: '#dc2626', trim: '#111111', attack: -1, label: 'MERAH' },
};

export const PALETTE = {
  backdrop: '#0d1a10',
  stripeA: '#2f9e44',
  stripeB: '#27913a',
  line: '#f8fafc',
  crowdA: '#f1f5f9',
  crowdB: '#fbbf24',
  crowdC: '#38bdf8',
  crowdD: '#f472b6',
  ball: '#ffffff',
  shadow: 'rgba(0, 0, 0, 0.35)',
  panel: 'rgba(10, 25, 14, 0.92)',
  text: '#f8fafc',
  muted: '#cbd5e1',
  gold: '#fbbf24',
  board: '#0f172a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Kunci simpanan skor terbaik antar kunjungan (browser ini saja). */
export const BEST_KEY = 'kampung-strikers.best';
