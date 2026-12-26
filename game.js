'use strict';

/* ==========================================================================
   Неоновая гонка дронов
   Один файл логики: Canvas 2D + собственная мини-3D-проекция, без библиотек.
   ========================================================================== */

const TAU = Math.PI * 2;
const WORLD_UP = { x: 0, y: 1, z: 0 };
const NEAR = 0.55;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const addScaled = (a, b, s) => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const vlen = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => { const l = vlen(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const lerpV = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const dirFromYawPitch = (yaw, pitch) => {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
};

const COLORS = {
  bg: '#05020e',
  ink: '#edfaff',
  cyan: '#35f0ff',
  magenta: '#ff2e97',
  gold: '#ffd166',
  violet: '#8d5bff',
  lime: '#98ff7a',
  fog: '#100623',
  orange: '#ff8a3d',
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgbCache = {};
function hexToRgb(hex) {
  if (rgbCache[hex]) return rgbCache[hex];
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache[hex] = out;
  return out;
}
function rgba(hex, alpha = 1) {
  const c = hexToRgb(hex);
  return `rgba(${c[0]},${c[1]},${c[2]},${clamp(alpha, 0, 1).toFixed(3)})`;
}
function mixHex(a, b, t) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  const k = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(ca[0], cb[0], k))},${Math.round(lerp(ca[1], cb[1], k))},${Math.round(lerp(ca[2], cb[2], k))})`;
}

/* ==========================================================================
   КОНФИГУРАЦИЯ: ТРАССЫ, СОПЕРНИКИ, ПРОКАЧКА
   ========================================================================== */

const MAPS = [
  {
    id: 'kyoto', name: 'НЕОН-ГОРОД', tag: 'БАЛАНС', accent: '#35f0ff',
    desc: 'Городская классика: широкие дуги, длинная финишная прямая и плотные кварталы. Здесь всё решает универсальная езда — и KITE чувствует себя как дома.',
    worldDesc: 'Ночной мегаполис: небоскрёбы в центре, тихие дворы и парки на окраинах. Ядра спрятаны на улицах, крышах и в небе — исследуй город в свободном полёте.',
    difficulty: 1, laps: 2, gates: 9, gateRadius: 14, aiScale: 1.0, seed: 20261219, cityCount: 150, cityClear: 62,
    rivals: { vex: 0.962, nova: 0.955, kite: 1.032 },
    cp: [V(0, 26, 0), V(76, 30, 78), V(158, 36, 188), V(126, 29, 312), V(4, 21, 364), V(-120, 27, 304), V(-194, 34, 182), V(-150, 29, 68), V(-72, 24, -12)],
    theme: {
      sky: ['#03010b', '#0e0628', '#281044', '#4a1756'],
      nebula: ['rgba(141,91,255,0.16)', 'rgba(255,46,151,0.11)'],
      starAlpha: 1,
      sunDir: V(0.52, 0.15, 0.84),
      sun: ['#fff2b0', '#ffb14a', '#ff2e97'],
      halo: ['rgba(255,70,150,0.36)', 'rgba(255,46,151,0.16)', 'rgba(255,46,151,0)'],
      sunCut: 'rgba(20,8,44,0.82)',
      ground: '#070314', grid: '#35f0ff', gridExtent: 820, guide: '#35f0ff', gate: '#35f0ff',
      fog: '#080316', bodyHi: '#241452',
      bodies: ['#161038', '#1d0f3b', '#101b3e', '#25113e', '#121334', '#1a1447'],
      accents: ['#35f0ff', '#ff2e97', '#8d5bff', '#35f0ff', '#ff2e97', '#ffd166'],
      beacon: '#ffd166', fx: ['#ff2e97', '#35f0ff'],
    },
  },
  {
    id: 'orbita', name: 'ГИПЕРЛУП', tag: 'СКОРОСТЬ', accent: '#ffd166',
    desc: 'Солнечная орбита над облаками: длинные прямые и широкие виражи. Здесь правит бал VEX — король максимальной скорости.',
    worldDesc: 'Город под золотым солнцем: широкие проспекты, стеклянные башни и парки. Часть ядер ждёт на крышах высоток, часть парит над проспектами.',
    difficulty: 2, laps: 2, gates: 9, gateRadius: 16.5, aiScale: 1.0, seed: 7741, cityCount: 160, cityClear: 60,
    rivals: { vex: 1.03, nova: 0.995, kite: 1.0 },
    cp: [V(-240, 24, 30), V(0, 28, -30), V(230, 32, 10), V(310, 30, 150), V(230, 26, 310), V(20, 22, 360), V(-200, 26, 300), V(-320, 30, 170)],
    theme: {
      sky: ['#020512', '#071b3a', '#1a416b', '#e8845a'],
      nebula: ['rgba(53,240,255,0.12)', 'rgba(255,170,90,0.16)'],
      starAlpha: 0.55,
      sunDir: V(-0.42, 0.12, 0.9),
      sun: ['#fff9d9', '#ffc857', '#ff5e5b'],
      halo: ['rgba(255,170,80,0.34)', 'rgba(255,120,90,0.15)', 'rgba(255,120,90,0)'],
      sunCut: 'rgba(10,25,58,0.84)',
      ground: '#04101f', grid: '#49d6ff', gridExtent: 980, guide: '#49d6ff', gate: '#6fe9ff',
      fog: '#051225', bodyHi: '#1b4a7a',
      bodies: ['#0d2547', '#112f58', '#0a1c38', '#163a63', '#0f2a4d', '#1a2c5e'],
      accents: ['#ffd166', '#49d6ff', '#ff8a5c', '#9be7ff', '#ffd166', '#b28dff'],
      beacon: '#ffe9a8', fx: ['#ffd166', '#49d6ff'],
    },
  },
  {
    id: 'labirint', name: 'ЛАБИРИНТ', tag: 'ПОВОРОТЫ', accent: '#98ff7a',
    desc: 'Изумрудный технополис: короткие прямые, шпильки и связки поворотов. Тут сильнее всех NOVA — мастер виражей.',
    worldDesc: 'Изумрудные кварталы с плотной застройкой и 14 энергоядрами. Лавируй между домами, садись на крыши и заглядывай в парки-площади.',
    difficulty: 3, laps: 2, gates: 10, gateRadius: 11.5, aiScale: 0.98, seed: 31337, cityCount: 135, cityClear: 52,
    rivals: { vex: 0.96, nova: 1.03, kite: 1.0 },
    cp: [V(-80, 24, 16), V(8, 26, -6), V(96, 28, 24), V(128, 26, 96), V(80, 22, 138), V(8, 24, 102), V(-56, 26, 77), V(-112, 28, 128),
      V(-80, 22, 200), V(16, 24, 216), V(88, 26, 200), V(136, 22, 256), V(72, 20, 304), V(-40, 22, 298), V(-120, 26, 248), V(-152, 28, 152), V(-128, 24, 64)],
    theme: {
      sky: ['#010806', '#031a18', '#092f2b', '#13453a'],
      nebula: ['rgba(152,255,122,0.12)', 'rgba(53,240,255,0.10)'],
      starAlpha: 0.8,
      sunDir: V(0.15, 0.2, 0.97),
      sun: ['#f4ffd0', '#98ff7a', '#19c9a0'],
      halo: ['rgba(126,255,160,0.30)', 'rgba(53,240,255,0.12)', 'rgba(53,240,255,0)'],
      sunCut: 'rgba(4,24,22,0.86)',
      ground: '#03110d', grid: '#7dffb2', gridExtent: 760, guide: '#98ff7a', gate: '#79f7ff',
      fog: '#04170f', bodyHi: '#1a4a36',
      bodies: ['#0e2c22', '#123428', '#0a2420', '#16392c', '#102c2b', '#193a24'],
      accents: ['#98ff7a', '#35f0ff', '#ffd166', '#b6ff6a', '#ff8a3d', '#7dffb2'],
      beacon: '#e8ff9a', fx: ['#98ff7a', '#35f0ff'],
    },
  },
];
const MAP_BY_ID = {};
for (const m of MAPS) MAP_BY_ID[m.id] = m;

// Характеры соперников: top — максималка на прямой, grip — доля скорости, которую
// пилот сохраняет в предельном повороте (1 = не теряет ничего).
const RIVALS = [
  { id: 'vex', name: 'VEX', color: '#ffd166', role: 'СКОРОСТЬ', top: 63.5, grip: 0.62 },
  { id: 'nova', name: 'NOVA', color: '#ff2e97', role: 'ПОВОРОТЫ', top: 57.6, grip: 0.95 },
  { id: 'kite', name: 'KITE', color: '#98ff7a', role: 'УНИВЕРСАЛ', top: 60.5, grip: 0.83 },
];

const UPGRADES = [
  { id: 'engine', name: 'ДВИГАТЕЛЬ', color: '#35f0ff', costs: [140, 220, 330, 470, 640] },
  { id: 'turbo', name: 'ТУРБИНЫ', color: '#ff2e97', costs: [140, 220, 330, 470, 640] },
  { id: 'handling', name: 'УПРАВЛЕНИЕ', color: '#ffd166', costs: [120, 200, 300, 430, 580] },
  { id: 'armor', name: 'КОРПУС', color: '#98ff7a', costs: [110, 180, 270, 390, 530] },
];
const UPGRADE_MAX = 5;
const RACE_REWARDS = [420, 280, 180, 120];
const RECORD_BONUS = 60;
const SAVE_KEY = 'neonRushSave_v1';

// Открытый мир: квадратный город 15×15 кварталов, 14 энергоядер и свободный полёт.
const WORLD = {
  half: 570, blocks: 15, blockSize: 72, plotHalf: 28, ceiling: 170,
  spawn: { x: 0, y: 24, z: 500 }, yaw: Math.PI,
  coreCount: 14, coreReward: 25, allBonus: 250,
};

// Раскладки управления: подписи клавиш и буквенный fallback, если браузер не прислал e.code.
function emptyWorldSave() {
  return {
    kyoto: { cores: [], bonus: false },
    orbita: { cores: [], bonus: false },
    labirint: { cores: [], bonus: false },
  };
}

function loadSave() {
  const base = {
    credits: 300,
    upgrades: { engine: 0, turbo: 0, handling: 0, armor: 0 },
    bestLaps: {},
    map: 'kyoto',
    sound: true,
    layout: 'ru',
    mode: 'race',
    world: emptyWorldSave(),
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        if (Number.isFinite(d.credits) && d.credits >= 0) base.credits = Math.floor(d.credits);
        if (d.upgrades) for (const id in base.upgrades) {
          const v = Number(d.upgrades[id]);
          if (Number.isFinite(v)) base.upgrades[id] = clamp(Math.floor(v), 0, UPGRADE_MAX);
        }
        if (d.bestLaps) for (const m of MAPS) {
          const v = Number(d.bestLaps[m.id]);
          if (Number.isFinite(v) && v > 3) base.bestLaps[m.id] = v;
        }
        if (d.map && MAP_BY_ID[d.map]) base.map = d.map;
        // Звук всегда включён при загрузке
        base.sound = true;
        if (d.layout === 'ru' || d.layout === 'en') base.layout = d.layout;
        if (d.mode === 'race' || d.mode === 'world') base.mode = d.mode;
        if (d.world && typeof d.world === 'object') for (const m of MAPS) {
          const w = d.world[m.id], slot = base.world[m.id];
          if (!w || !Array.isArray(w.cores)) continue;
          const seen = new Set();
          for (const v of w.cores) {
            const n = Number(v);
            if (Number.isInteger(n) && n >= 0 && n < WORLD.coreCount && !seen.has(n)) { seen.add(n); slot.cores.push(n); }
          }
          slot.cores.sort((a, b) => a - b);
          if (seen.size >= WORLD.coreCount || w.bonus) slot.bonus = true;
        }
      }
    } else {
      // Перенос рекорда из старой версии VECTOR RUSH
      const old = parseFloat(localStorage.getItem('vectorRushBestLap'));
      if (Number.isFinite(old) && old > 3) base.bestLaps.kyoto = old;
    }
  } catch (err) { /* localStorage может быть недоступен */ }
  return base;
}

let save = loadSave();
function saveData() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (err) { /* ignore */ }
}

function upLvl(id) { return (save.upgrades && save.upgrades[id]) || 0; }
function upgradeNextCost(def) {
  const lvl = upLvl(def.id);
  return lvl >= UPGRADE_MAX ? null : def.costs[lvl];
}
function playerStats() {
  const e = upLvl('engine'), t = upLvl('turbo'), h = upLvl('handling'), a = upLvl('armor');
  return {
    maxSpeed: 58 + e * 2.2,
    boostSpeed: 86 + t * 3.2,
    boostDrain: 24 * (1 - 0.06 * t),
    turnRate: 1.58 * (1 + 0.055 * h),
    pitchRate: 1.06 * (1 + 0.05 * h),
    crashKeep: 0.42 + 0.05 * a,
    groundKeep: 0.56 + 0.045 * a,
    groundEnergy: Math.max(0, 8 - 1.2 * a),
    crashCooldown: 1.1 - 0.1 * a,
    groundCooldown: 1.5 - 0.1 * a,
  };
}
function upgradeEffectText(def, lvl) {
  switch (def.id) {
    case 'engine': {
      const cur = Math.round((58 + lvl * 2.2) * 3.6);
      if (lvl >= UPGRADE_MAX) return `Макс. ход <b>${cur} км/ч</b> — предел`;
      const next = Math.round((58 + (lvl + 1) * 2.2) * 3.6);
      return `Макс. ход <b>${cur} → ${next} км/ч</b>`;
    }
    case 'turbo': {
      const cur = Math.round((86 + lvl * 3.2) * 3.6);
      const curDrain = Math.round((1 - 0.06 * lvl) * 100);
      if (lvl >= UPGRADE_MAX) return `Форсаж <b>${cur} км/ч</b> · расход <b>−${100 - curDrain}%</b>`;
      const next = Math.round((86 + (lvl + 1) * 3.2) * 3.6);
      const nextDrain = Math.round((1 - 0.06 * (lvl + 1)) * 100);
      return `Форсаж <b>${cur} → ${next} км/ч</b> · расход <b>−${6 * (lvl + 1)}%</b>`;
    }
    case 'handling': {
      if (lvl >= UPGRADE_MAX) return `Поворот <b>+${Math.round(lvl * 5.5)}%</b> · тангаж <b>+${lvl * 5}%</b>`;
      return `Поворот <b>+${Math.round(lvl * 5.5)} → +${Math.round((lvl + 1) * 5.5)}%</b> · тангаж <b>+${(lvl + 1) * 5}%</b>`;
    }
    case 'armor': {
      const cur = Math.round((1 - (0.42 + 0.05 * lvl)) * 100);
      if (lvl >= UPGRADE_MAX) return `Потеря скорости при ударе <b>−${cur}%</b>`;
      const next = Math.round((1 - (0.42 + 0.05 * (lvl + 1))) * 100);
      return `Потеря скорости при ударе <b>−${cur} → −${next}%</b>`;
    }
    default: return '';
  }
}

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const mini = $('minimap');
const mctx = mini.getContext('2d');
const dom = {
  hud: $('hud'), lapValue: $('lapValue'), raceTime: $('raceTime'), lapTime: $('lapTime'),
  hudModeLabel: $('hudModeLabel'), hudTimerLabel: $('hudTimerLabel'), hudPosLabel: $('hudPosLabel'),
  positionValue: $('positionValue'), speedValue: $('speedValue'), speedFill: $('speedFill'),
  gatePanel: $('gatePanel'), gateLabel: $('gateLabel'), gateDistance: $('gateDistance'), gateArrow: $('gateArrow'),
  boostFill: $('boostFill'), boostPct: $('boostPct'),
  simPanel: $('simPanel'), simHorizon: $('simHorizon'), simAlt: $('simAlt'),
  hudMenuBtn: $('hudMenuBtn'), hudFullscreenBtn: $('hudFullscreenBtn'),
  simG: $('simG'), simWind: $('simWind'), simThrust: $('simThrust'),
  message: $('message'), countdown: $('countdown'), wrongway: $('wrongway'),
  overlay: $('overlay'), startScreen: $('startScreen'),
  pauseScreen: $('pauseScreen'), resultScreen: $('resultScreen'),
  bestLapValue: $('bestLapValue'), bestLineLabel: $('bestLineLabel'), soundBtn: $('soundBtn'),
  fullscreenBtn: $('fullscreenBtn'),
  modeSwitch: $('modeSwitch'), modeRaceBtn: $('modeRaceBtn'), modeWorldBtn: $('modeWorldBtn'),
  mapSectionLabel: $('mapSectionLabel'), startBtnLabel: $('startBtnLabel'),
  mapCards: $('mapCards'), mapName: $('mapName'), mapMeta: $('mapMeta'), mapDesc: $('mapDesc'),
  rivalsPanel: $('rivalsPanel'), rivalBoard: $('rivalBoard'),
  worldPanel: $('worldPanel'), worldCoresValue: $('worldCoresValue'), worldProgressFill: $('worldProgressFill'), worldNote: $('worldNote'),
  minimapLabel: $('minimapLabel'),
  creditsValue: $('creditsValue'), upgradeList: $('upgradeList'), controlsGrid: $('controlsGrid'),
  resultRank: $('resultRank'), resultTitle: $('resultTitle'), resultTime: $('resultTime'), resultMapName: $('resultMapName'),
  resultBestLap: $('resultBestLap'), recordBadge: $('recordBadge'), standings: $('standings'),
  resultCredits: $('resultCredits'), resultCreditsNote: $('resultCreditsNote'),
  vignette: $('vignette'), flash: $('flash'),
  touchStick: $('touchStick'), touchBoost: $('touchBoost'), touchBrake: $('touchBrake'),
};
let W = 1280, H = 720, DPR = 1;
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function resize() {
  W = Math.max(320, window.innerWidth);
  H = Math.max(320, window.innerHeight);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

/* ==========================================================================
   ТРАССА
   ========================================================================== */

const TRACK_SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return V(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y), f(p0.z, p1.z, p2.z, p3.z));
}

function buildTrack(cp) {
  const n = cp.length, per = 90;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = cp[(i - 1 + n) % n], p1 = cp[i], p2 = cp[(i + 1) % n], p3 = cp[(i + 2) % n];
    for (let j = 0; j < per; j++) raw.push(catmullRom(p0, p1, p2, p3, j / per));
  }
  const m = raw.length;
  const cum = new Array(m + 1).fill(0);
  for (let i = 0; i < m; i++) cum[i + 1] = cum[i] + dist3(raw[i], raw[(i + 1) % m]);
  const length = cum[m];
  const samples = [];
  let j = 0;
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const d = (i / TRACK_SAMPLES) * length;
    while (j < m - 1 && cum[j + 1] < d) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const t = (d - cum[j]) / seg;
    samples.push(lerpV(raw[j], raw[(j + 1) % m], clamp(t, 0, 1)));
  }
  const clean = samples.map((pos, i) => {
    const tan = norm(sub(samples[(i + 2) % TRACK_SAMPLES], samples[(i - 2 + TRACK_SAMPLES) % TRACK_SAMPLES]));
    const right = norm(cross(WORLD_UP, tan));
    const up = cross(tan, right);
    return { pos, tan, right, up };
  });

  // «Загруженность поворотами» в каждой точке (0 — прямая, 1 — предельный вираж).
  // Считается с упреждением, чтобы соперники сбрасывали скорость заранее.
  const N = TRACK_SAMPLES;
  const rawTurn = new Array(N);
  for (let i = 0; i < N; i++) {
    rawTurn[i] = 1 - clamp(dot(clean[(i - 16 + N) % N].tan, clean[(i + 16) % N].tan), -1, 1);
  }
  const smoothTurn = new Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += rawTurn[(i + k + N) % N];
    smoothTurn[i] = s / 9;
  }
  const tight = new Array(N);
  for (let i = 0; i < N; i++) tight[i] = clamp((smoothTurn[i] - 0.07) / 0.22, 0, 1);
  const load = new Array(N);
  for (let i = 0; i < N; i++) {
    let mx = 0;
    for (let k = 0; k < 34; k++) { const v = tight[(i + k) % N]; if (v > mx) mx = v; }
    load[i] = mx;
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of clean) {
    minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
    minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
  }
  return { samples: clean, length, N, load, bounds: { minX, maxX, minZ, maxZ } };
}

let track = null;
let gates = [];
let buildings = [];
let trackBounds = { minX: 0, maxX: 100, minZ: 0, maxZ: 100 };
let THEME = MAPS[0].theme;
let currentMap = MAPS[0];
let currentMapId = 'kyoto';
let cityMode = 'race';   // какой город сейчас загружен: гоночная трасса или открытый мир
let openWorld = null;    // { cores, parks } для открытого мира
let activeMode = 'race'; // режим текущего заезда/полёта
let menuMode = 'race';   // выбранный в меню режим

function sampleAt(dist) {
  const L = track.length;
  let d = ((dist % L) + L) % L;
  const f = (d / L) * track.N;
  const i0 = Math.floor(f) % track.N;
  const i1 = (i0 + 1) % track.N;
  const t = f - Math.floor(f);
  const a = track.samples[i0], b = track.samples[i1];
  const pos = lerpV(a.pos, b.pos, t);
  const tan = norm(lerpV(a.tan, b.tan, t));
  const right = norm(cross(WORLD_UP, tan));
  const up = cross(tan, right);
  return { pos, tan, right, up };
}

function nearestTrack(pos, hint = -1) {
  let best = 0, bestD = Infinity;
  const S = track.samples;
  if (hint < 0) {
    for (let i = 0; i < S.length; i++) {
      const dx = S[i].pos.x - pos.x, dy = S[i].pos.y - pos.y, dz = S[i].pos.z - pos.z;
      const d = dx * dx + dz * dz + dy * dy * 0.35;
      if (d < bestD) { bestD = d; best = i; }
    }
  } else {
    for (let k = -30; k <= 30; k++) {
      const i = (hint + k + S.length) % S.length;
      const dx = S[i].pos.x - pos.x, dy = S[i].pos.y - pos.y, dz = S[i].pos.z - pos.z;
      const d = dx * dx + dz * dz + dy * dy * 0.35;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (bestD > 80 * 80) return nearestTrack(pos, -1);
  }
  return { index: best, dist: (best / track.N) * track.length, distSq: bestD, frame: S[best] };
}

/* ---------- Загрузка карты: трасса, ворота, город или открытый мир ---------- */
function ensureWorldSave(id) {
  if (!save.world || typeof save.world !== 'object') save.world = emptyWorldSave();
  const slot = save.world[id];
  if (!slot || typeof slot !== 'object') save.world[id] = { cores: [], bonus: false };
  if (!Array.isArray(save.world[id].cores)) save.world[id].cores = [];
  if (typeof save.world[id].bonus !== 'boolean') save.world[id].bonus = false;
  return save.world[id];
}

function loadMap(id, kind = 'race') {
  const def = MAP_BY_ID[id] || MAPS[0];
  currentMap = def;
  currentMapId = def.id;
  THEME = def.theme;
  track = buildTrack(def.cp);
  trackBounds = track.bounds;
  cityMode = kind === 'world' ? 'world' : 'race';

  gates.length = 0;
  if (cityMode === 'race') {
    openWorld = null;
    for (let i = 0; i < def.gates; i++) {
      const dist = (i / def.gates) * track.length;
      const fr = sampleAt(dist);
      gates.push({
        index: i, dist, center: add(fr.pos, V(0, 0, 0)), tan: fr.tan, right: fr.right, up: fr.up,
        radius: i === 0 ? def.gateRadius + 1.2 : def.gateRadius,
        color: i === 0 ? COLORS.magenta : THEME.gate,
        flash: 0, missed: 0,
      });
    }
    buildings = buildCity(def);
  } else {
    openWorld = buildOpenWorld(def);
    buildings = openWorld.buildings;
  }
  save.map = def.id;
  if (save.credits !== undefined) saveData();
}

/* ==========================================================================
   ГОРОД, ЗВЁЗДЫ, ЧАСТИЦЫ
   ========================================================================== */

function trackXZDistance(x, z) {
  let best = Infinity;
  const S = track.samples;
  for (let i = 0; i < S.length; i += 6) {
    const dx = S[i].pos.x - x, dz = S[i].pos.z - z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function buildCity(def) {
  const rng = mulberry32(def.seed);
  const th = def.theme;
  const bounds = track.bounds;
  const cx = (bounds.minX + bounds.maxX) * 0.5, cz = (bounds.minZ + bounds.maxZ) * 0.5;
  const halfX = (bounds.maxX - bounds.minX) * 0.5 + 290;
  const halfZ = (bounds.maxZ - bounds.minZ) * 0.5 + 260;
  const count = def.cityCount || 150;
  const clear = def.cityClear || 62;
  const start = track.samples[0].pos;
  const list = [];
  let guard = 0;
  while (list.length < count && guard++ < 9000) {
    const x = cx - halfX + rng() * halfX * 2;
    const z = cz - halfZ + rng() * halfZ * 2;
    const trk = trackXZDistance(x, z);
    if (trk < clear) continue;
    const w = 10 + rng() * 15, d = 10 + rng() * 15;
    let h = trk < clear + 43 ? 7 + rng() * 12 : 12 + rng() * 38;
    if (trk > clear + 103 && rng() < 0.24) h = 48 + rng() * 48;
    if (Math.hypot(x - start.x, z - start.z) < 85) h = Math.min(h, 22);
    list.push({
      x, z, w, d, h,
      accent: th.accents[Math.floor(rng() * th.accents.length)],
      body: th.bodies[Math.floor(rng() * th.bodies.length)],
      seed: rng() * 100,
      sign: rng() < 0.18,
      beacon: rng() < 0.45,
    });
  }
  return list;
}

/* ---------- Открытый мир: кварталы, парки и энергоядра ---------- */
function buildOpenWorld(def) {
  const rng = mulberry32((def.seed ^ 0x9e3779b9) >>> 0);
  const th = def.theme;
  const clear = def.cityClear || 62;
  const N = WORLD.blocks, B = WORLD.blockSize;
  const edge = -N * B * 0.5;
  const buildingsList = [];
  const parks = [];

  const zoneHeight = (r) => (r < 150 ? 58 + rng() * 48 : r < 310 ? 30 + rng() * 42 : 16 + rng() * 34);
  const addBuilding = (x, z, w, d, h) => {
    // Не выходим за край застройки и не ставим дом на пути патрульных дронов.
    if (Math.abs(x) + w * 0.5 > 532 || Math.abs(z) + d * 0.5 > 532) return;
    if (trackXZDistance(x, z) < clear + Math.max(w, d) * 0.55 + 8) return;
    buildingsList.push({
      x, z, w, d, h,
      accent: th.accents[Math.floor(rng() * th.accents.length)],
      body: th.bodies[Math.floor(rng() * th.bodies.length)],
      seed: rng() * 100,
      sign: rng() < 0.26,
      beacon: h >= 72 || rng() < 0.3,
    });
  };

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const cx = edge + (i + 0.5) * B;
      const cz = edge + (j + 0.5) * B;
      // Стартовая площадь на юге города — свободна от застройки.
      if (Math.hypot(cx, cz - 500) < 112) continue;
      const trk = trackXZDistance(cx, cz);
      if (trk < clear + 16) continue;
      const r = Math.hypot(cx, cz);

      if (rng() < 0.1) { parks.push({ x: cx, z: cz, r: 19, seed: rng() * 10 }); continue; }

      const style = rng();
      if (style < 0.34) {
        // Один небоскрёб; в центре иногда вырастает ориентир.
        const w = 32 + rng() * 16, d = 32 + rng() * 16;
        let h = zoneHeight(r);
        if (r < 175 && rng() < 0.3) h = 104 + rng() * 28;
        addBuilding(cx, cz, w, d, h);
      } else if (style < 0.62) {
        // Два дома вдоль оси X.
        const base = zoneHeight(r), d = 30 + rng() * 22;
        for (const s of [-1, 1]) addBuilding(cx + s * 14.5, cz, 20 + rng() * 6, d, Math.min(130, base * (0.68 + rng() * 0.36)));
      } else if (style < 0.86) {
        // Два дома вдоль оси Z.
        const base = zoneHeight(r), w = 30 + rng() * 22;
        for (const s of [-1, 1]) addBuilding(cx, cz + s * 14.5, w, 20 + rng() * 6, Math.min(130, base * (0.68 + rng() * 0.36)));
      } else {
        // Четыре компактных дома в квартале.
        const base = zoneHeight(r);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          addBuilding(cx + sx * 14.5, cz + sz * 14.5, 20 + rng() * 6, 20 + rng() * 6, Math.min(126, base * (0.55 + rng() * 0.4)));
        }
      }
    }
  }

  const cores = buildCores(def, buildingsList, parks, rng);
  return { buildings: buildingsList, parks, cores };
}

function buildCores(def, buildingsList, parks, rng) {
  const list = [];
  const saved = new Set(ensureWorldSave(def.id).cores || []);
  const lim = WORLD.half - 26;
  const palette = ['#ffd166', '#35f0ff', '#ff2e97'];

  // Если точка попала внутрь дома, поднимаем ядро над крышей.
  const safeLow = (x, z, y) => {
    let yy = y;
    for (let i = 0; i < buildingsList.length; i++) {
      const b = buildingsList[i];
      if (Math.abs(x - b.x) < b.w * 0.5 + 4.5 && Math.abs(z - b.z) < b.d * 0.5 + 4.5) yy = Math.max(yy, b.h + 7.5);
    }
    return { x: clamp(x, -lim, lim), y: Math.min(WORLD.ceiling - 18, yy), z: clamp(z, -lim, lim) };
  };
  const push = (p) => {
    const id = list.length;
    list.push({ id, pos: V(p.x, p.y, p.z), color: palette[id % palette.length], phase: id * 1.37, collected: saved.has(id) });
  };

  // 1) Первые ядра — по пути от стартовой площади в центр города.
  const anchors = [
    [0, 425, 23], [-42, 352, 27], [44, 286, 33], [0, 214, 44],
  ];
  for (const [x, z, y] of anchors) push(safeLow(x, z, y));

  // 2) Остальные 10 — по всему городу: крыши, парки, проспекты и небо.
  let guard = 0;
  while (list.length < WORLD.coreCount && guard++ < 600) {
    const roll = rng();
    let p;
    if (roll < 0.4 && buildingsList.length) {
      const b = buildingsList[Math.floor(rng() * buildingsList.length)];
      p = {
        x: b.x + (rng() - 0.5) * Math.min(12, b.w * 0.25),
        y: b.h + 7 + rng() * 5,
        z: b.z + (rng() - 0.5) * Math.min(12, b.d * 0.25),
      };
    } else if (roll < 0.66 && parks.length) {
      const pk = parks[Math.floor(rng() * parks.length)];
      p = { x: pk.x + (rng() - 0.5) * 12, y: 14 + rng() * 14, z: pk.z + (rng() - 0.5) * 12 };
    } else if (roll < 0.88) {
      const a = rng() * TAU, rad = 110 + rng() * 380;
      p = safeLow(Math.cos(a) * rad, Math.sin(a) * rad, 13 + rng() * 24);
    } else {
      const a = rng() * TAU, rad = 70 + rng() * 320;
      p = safeLow(Math.cos(a) * rad, Math.sin(a) * rad, 62 + rng() * 52);
    }
    let ok = p.y < WORLD.ceiling - 8;
    if (ok) for (let i = 0; i < list.length; i++) {
      if (Math.hypot(list[i].pos.x - p.x, list[i].pos.z - p.z) < 58) { ok = false; break; }
    }
    if (ok) push(p);
  }

  // Страховка: детерминированная спираль, если случайные попытки не добрали ядра.
  let tries = 0;
  while (list.length < WORLD.coreCount && tries++ < 300) {
    const k = list.length, a = k * 2.399963, rad = 150 + ((k * 53) % 300);
    const p = safeLow(Math.cos(a) * rad, Math.sin(a) * rad, 18 + ((k * 17) % 48));
    let ok = true;
    for (let i = 0; i < list.length; i++) {
      if (Math.hypot(list[i].pos.x - p.x, list[i].pos.z - p.z) < 34) { ok = false; break; }
    }
    if (ok) push(p);
  }
  return list;
}

const stars = [];
{
  const rng = mulberry32(4242);
  for (let i = 0; i < 150; i++) {
    const u = rng() * TAU, y = 0.06 + rng() * 0.94, r = Math.sqrt(Math.max(0, 1 - y * y));
    stars.push({ dir: V(Math.cos(u) * r, y, Math.sin(u) * r), phase: rng() * TAU, size: 0.7 + rng() * 1.4 });
  }
}

const particles = [];
function spawnParticles(pos, count, color, speed, life, size, opts = {}) {
  for (let i = 0; i < count; i++) {
    if (particles.length > 360) particles.shift();
    const a = Math.random() * TAU, b = (Math.random() - 0.5) * Math.PI;
    const dir = V(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
    const sp = speed * (0.35 + Math.random() * 0.9);
    particles.push({
      pos: add(pos, V((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)),
      vel: add(mul(dir, sp), opts.bias || V()),
      life: life * (0.65 + Math.random() * 0.6), maxLife: life, size: size * (0.6 + Math.random() * 0.8),
      color, drag: opts.drag ?? 1.4, gravity: opts.gravity ?? 0,
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; p.pos.z += p.vel.z * dt;
    const k = Math.exp(-p.drag * dt);
    p.vel.x *= k; p.vel.y *= k; p.vel.z *= k;
    p.vel.y -= p.gravity * dt;
  }
}

/* ==========================================================================
   ГОНЩИКИ И СОСТОЯНИЕ
   ========================================================================== */

function makeRacer(name, color, isPlayer = false) {
  return {
    name, color, isPlayer,
    pos: V(), startPos: V(), yaw: 0, pitch: 0, roll: 0, steer: 0,
    speed: 0, energy: 100, boosting: 0, braking: 0,
    lap: 1, dist: 0, nextGate: 1, finished: false, finishTime: null,
    trackIndex: 0, trackDist: 0, startDist: 0, prevPos: V(),
    lateral: 0, heightOff: 0, phase: 0, baseSpeed: 54, rotor: 0,
  };
}

const player = makeRacer('ВЫ', COLORS.cyan, true);
player.startDist = 12;
player.baseSpeed = 58;

const AI_GRID = [
  { lateral: -5.5, heightOff: 1.2, phase: 0.4 },
  { lateral: 5.2, heightOff: -1.0, phase: 2.1 },
  { lateral: 0.6, heightOff: 1.8, phase: 4.3 },
];
const ais = RIVALS.map((rv, i) => Object.assign(makeRacer(rv.name, rv.color), {
  rival: rv, startDist: 22 + i * 9, lateral: AI_GRID[i].lateral, heightOff: AI_GRID[i].heightOff, phase: AI_GRID[i].phase, baseSpeed: rv.top,
}));

const game = {
  state: 'menu', time: 0, lastTs: 0, countdown: 0, countShown: -1, goShown: false,
  hudTick: 0, wrongTimer: 0, wrong: false, msgTimer: 0, finishTimer: 0, trauma: 0,
  respawnCooldown: 0, groundCooldown: 0, collisionCooldown: 0, boundaryCooldown: 0, flashTimer: 0, accentPulse: 0, finalStandings: [],
};
const race = {
  laps: 2, lap: 1, nextGate: 1, time: 0, lapStart: 0,
  bestLap: Infinity, bestLapRace: Infinity, totalTime: 0, rank: 1, finished: false,
  gatesPassed: 0, newRecord: false, reward: 0, rewardBase: 0, rewardBonus: 0,
};

function rivalPaceOn(rv, def, trk) {
  const mod = (def.rivals && def.rivals[rv.id]) || 1;
  const scale = def.aiScale || 1;
  const top = rv.top * mod * scale;
  let sum = 0;
  const L = trk.load;
  for (let i = 0; i < L.length; i++) sum += top * (1 - (1 - rv.grip) * L[i]);
  return sum / L.length;
}

function placeAI(ai, dt, idle = false) {
  const fr = sampleAt(ai.dist);
  const lateral = ai.lateral + (idle ? 0 : Math.sin(game.time * 0.55 + ai.phase) * 1.6);
  const bob = Math.sin(game.time * 2.1 + ai.phase) * 0.35;
  ai.pos = addScaled(addScaled(fr.pos, fr.right, lateral), fr.up, ai.heightOff + bob);
  ai.yaw = Math.atan2(fr.tan.x, fr.tan.z);
  ai.pitch = Math.asin(clamp(fr.tan.y, -1, 1));
  ai.roll = idle ? Math.sin(game.time * 1.3 + ai.phase) * 0.05 : Math.sin(game.time * 1.9 + ai.phase) * 0.22;
  ai.prevPos = ai.pos;
}

function snapCamera() {
  const fwd = dirFromYawPitch(player.yaw, player.pitch);
  cam.pos = add(addScaled(player.pos, fwd, -15.5), mul(WORLD_UP, 5.6));
  cam.look = add(addScaled(player.pos, fwd, 11), mul(WORLD_UP, 1.3));
  cam.roll = 0;
  cam.fov = 68;
  cam.dist = 15.5;
  updateCameraBasis();
}

function resetRace() {
  race.laps = currentMap.laps; race.lap = 1; race.nextGate = 1; race.time = 0; race.lapStart = 0;
  race.bestLap = Infinity; race.bestLapRace = Infinity; race.totalTime = 0; race.rank = 1;
  race.finished = false; race.gatesPassed = 0; race.newRecord = false;
  race.reward = 0; race.rewardBase = 0; race.rewardBonus = 0;
  particles.length = 0;
  game.trauma = 0; game.wrongTimer = 0; game.wrong = false; game.msgTimer = 0;
  game.finishTimer = 0; game.goShown = false; game.countShown = -1; game.respawnCooldown = 0; game.groundCooldown = 0; game.collisionCooldown = 0; game.boundaryCooldown = 0;
  gates.forEach((g) => { g.flash = 0; g.missed = 0; });

  const fr = sampleAt(player.startDist);
  player.pos = add(fr.pos, V(0, 0, 0));
  player.prevPos = player.pos;
  player.yaw = Math.atan2(fr.tan.x, fr.tan.z);
  player.pitch = 0; player.roll = 0; player.steer = 0; player.speed = 0; player.energy = 100;
  player.boosting = 0; player.braking = 0; player.lap = 1; player.dist = player.startDist;
  player.nextGate = 1; player.finished = false; player.finishTime = null; player.trackIndex = 0;
  player.trackDist = player.startDist; player.rotor = 0;

  ais.forEach((ai) => {
    ai.dist = ai.startDist; ai.lap = 1; ai.speed = 0; ai.finished = false; ai.finishTime = null;
    ai.trackDist = ai.dist; ai.rotor = 0; ai.boosting = 0;
    placeAI(ai, 0, true);
  });
  snapCamera();
}

/* ---------- Камера ---------- */
const cam = {
  pos: V(0, 40, -30), look: V(0, 26, 10), forward: V(0, 0, 1), right: V(1, 0, 0), up: V(0, 1, 0),
  f: 500, fov: 68, roll: 0, dist: 15.5,
};

function updateCameraBasis() {
  cam.forward = norm(sub(cam.look, cam.pos));
  let right = norm(cross(WORLD_UP, cam.forward));
  let up = cross(cam.forward, right);
  const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
  const r2 = add(mul(right, c), mul(up, s));
  const u2 = sub(mul(up, c), mul(right, s));
  cam.right = r2;
  cam.up = u2;
  cam.f = (H * 0.5) / Math.tan((cam.fov * Math.PI) / 360);
}

/* ==========================================================================
   ПРОЕКЦИЯ И РИСОВАНИЕ 3D
   ========================================================================== */

function toCam(p) {
  const dx = p.x - cam.pos.x, dy = p.y - cam.pos.y, dz = p.z - cam.pos.z;
  return {
    x: dx * cam.right.x + dy * cam.right.y + dz * cam.right.z,
    y: dx * cam.up.x + dy * cam.up.y + dz * cam.up.z,
    z: dx * cam.forward.x + dy * cam.forward.y + dz * cam.forward.z,
  };
}
function screenPoint(c) {
  return { x: W * 0.5 + (c.x * cam.f) / c.z, y: H * 0.5 - (c.y * cam.f) / c.z, z: c.z };
}
function clipLineCam(a, b) {
  if (a.z >= NEAR && b.z >= NEAR) return [a, b];
  if (a.z < NEAR && b.z < NEAR) return null;
  const t = (NEAR - a.z) / (b.z - a.z);
  const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR };
  return a.z < NEAR ? [p, b] : [a, p];
}
function clipPolyNear(poly) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ain = a.z >= NEAR, bin = b.z >= NEAR;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (NEAR - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
    }
  }
  return out;
}

function drawLine3D(a, b, color, widthWorld = 0.2, alpha = 1, glow = 0) {
  const cl = clipLineCam(toCam(a), toCam(b));
  if (!cl) return;
  const p1 = screenPoint(cl[0]), p2 = screenPoint(cl[1]);
  const z = (cl[0].z + cl[1].z) * 0.5;
  const lw = clamp((widthWorld * cam.f) / z, 0.6, 26);
  ctx.lineCap = 'round';
  if (glow > 0) {
    ctx.globalAlpha = alpha * glow;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw * 4.5;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawPoly3D(points, fill, stroke = null, strokeWidth = 0.1) {
  const camPts = points.map(toCam);
  const clipped = clipPolyNear(camPts);
  if (clipped.length < 3) return;
  let avgZ = 0;
  for (let i = 0; i < clipped.length; i++) avgZ += clipped[i].z;
  avgZ /= clipped.length;
  ctx.beginPath();
  for (let i = 0; i < clipped.length; i++) {
    const sp = screenPoint(clipped[i]);
    if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = clamp((strokeWidth * cam.f) / avgZ, 0.5, 12);
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawWorldText(pos, text, color, opts = {}) {
  const c = toCam(pos);
  if (c.z < 2) return;
  const sp = screenPoint(c);
  if (sp.x < -150 || sp.x > W + 150 || sp.y < -100 || sp.y > H + 100) return;
  const size = clamp(((opts.worldSize || 2.4) * cam.f) / c.z, opts.min || 9, opts.max || 34);
  ctx.save();
  ctx.font = `italic 800 ${size}px "Bahnschrift", "Segoe UI", sans-serif`;
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = opts.blur ?? 8;
  ctx.fillText(text, sp.x, sp.y);
  ctx.restore();
}

/* ==========================================================================
   ФОН: НЕБО, ЗЕМЛЯ, ТРАССА, ГОРОД
   ========================================================================== */

function drawSky() {
  const th = THEME;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.sky[0]);
  g.addColorStop(0.42, th.sky[1]);
  g.addColorStop(0.72, th.sky[2]);
  g.addColorStop(1, th.sky[3]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Цветные туманности
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const neb1 = ctx.createRadialGradient(W * 0.18, H * 0.25, 0, W * 0.18, H * 0.25, W * 0.4);
  neb1.addColorStop(0, th.nebula[0]); neb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb1; ctx.fillRect(0, 0, W, H);
  const neb2 = ctx.createRadialGradient(W * 0.82, H * 0.18, 0, W * 0.82, H * 0.18, W * 0.36);
  neb2.addColorStop(0, th.nebula[1]); neb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb2; ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // Звёзды
  const starAlpha = th.starAlpha ?? 1;
  for (let i = 0; i < stars.length; i++) {
    const st = stars[i];
    const cx = dot(st.dir, cam.right), cy = dot(st.dir, cam.up), cz = dot(st.dir, cam.forward);
    if (cz < 0.12) continue;
    const sx = W * 0.5 + (cx / cz) * cam.f;
    const sy = H * 0.5 - (cy / cz) * cam.f;
    if (sx < -5 || sx > W + 5 || sy < -5 || sy > H + 5) continue;
    const tw = (0.45 + 0.4 * Math.sin(game.time * 1.8 + st.phase)) * starAlpha;
    ctx.fillStyle = `rgba(205,235,255,${tw.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(sx, sy, st.size, 0, TAU); ctx.fill();
  }

  // Светило у горизонта
  const sunDir = norm(th.sunDir);
  const sx0 = dot(sunDir, cam.right), sy0 = dot(sunDir, cam.up), cz0 = dot(sunDir, cam.forward);
  if (cz0 > 0.08) {
    const sx = W * 0.5 + (sx0 / cz0) * cam.f;
    const sy = H * 0.5 - (sy0 / cz0) * cam.f;
    const r = Math.max(64, Math.min(W, H) * 0.075);
    ctx.save();
    // Ореол
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r * 4.6);
    halo.addColorStop(0, th.halo[0]);
    halo.addColorStop(0.35, th.halo[1]);
    halo.addColorStop(1, th.halo[2]);
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sx, sy, r * 4.6, 0, TAU); ctx.fill();
    // Диск с полосами
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.clip();
    const sun = ctx.createLinearGradient(0, sy - r, 0, sy + r);
    sun.addColorStop(0, th.sun[0]); sun.addColorStop(0.45, th.sun[1]); sun.addColorStop(1, th.sun[2]);
    ctx.fillStyle = sun; ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    ctx.fillStyle = th.sunCut;
    for (let i = 0; i < 5; i++) {
      const yy = sy + r * (0.06 + i * 0.2);
      ctx.fillRect(sx - r, yy, r * 2, 2 + i * 1.2);
    }
    ctx.restore();
  }
}

function drawGround() {
  const th = THEME;
  const ext = th.gridExtent || 820;
  drawPoly3D([V(-6500, 0, -6500), V(6500, 0, -6500), V(6500, 0, 6500), V(-6500, 0, 6500)], th.ground, null);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const step = ext / 16;
  for (let i = -ext; i <= ext; i += step) {
    const major = Math.abs(i % (step * 4)) < step * 0.51;
    drawLine3D(V(i, 0.08, -ext), V(i, 0.08, ext), th.grid, 0.12, major ? 0.13 : 0.055);
    drawLine3D(V(-ext, 0.08, i), V(ext, 0.08, i), th.grid, 0.12, major ? 0.13 : 0.055);
  }

  if (cityMode === 'world' && openWorld) {
    // Улицы, парки, стартовая площадка и видимая граница открытого мира.
    const B = WORLD.blockSize, N = WORLD.blocks, start = -N * B * 0.5, hb = WORLD.half;
    for (let k = 0; k <= N; k++) {
      const v = start + k * B;
      drawLine3D(V(v, 0.11, -hb), V(v, 0.11, hb), th.guide, 0.16, 0.15);
      drawLine3D(V(-hb, 0.11, v), V(hb, 0.11, v), th.guide, 0.16, 0.15);
    }
    const bc = (th.fx && th.fx[1]) || th.guide;
    drawLine3D(V(-hb, 0.32, -hb), V(hb, 0.32, -hb), bc, 0.42, 0.5, 0.3);
    drawLine3D(V(hb, 0.32, -hb), V(hb, 0.32, hb), bc, 0.42, 0.5, 0.3);
    drawLine3D(V(hb, 0.32, hb), V(-hb, 0.32, hb), bc, 0.42, 0.5, 0.3);
    drawLine3D(V(-hb, 0.32, hb), V(-hb, 0.32, -hb), bc, 0.42, 0.5, 0.3);
    for (let pi = 0; pi < openWorld.parks.length; pi++) {
      const pk = openWorld.parks[pi];
      let prev = null;
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * TAU;
        const p = V(pk.x + Math.cos(a) * pk.r, 0.2, pk.z + Math.sin(a) * pk.r);
        if (prev) drawLine3D(prev, p, th.guide, 0.2, 0.32, 0.2);
        prev = p;
      }
    }
    let prev = null;
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU;
      const p = V(WORLD.spawn.x + Math.cos(a) * 16, 0.24, WORLD.spawn.z + Math.sin(a) * 16);
      if (prev) drawLine3D(prev, p, th.gate, 0.3, 0.58, 0.35);
      prev = p;
    }
  }
  ctx.restore();
}

function drawTrackGuide() {
  const S = track.samples, N = S.length;
  const guide = THEME.guide;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < N; i += 5) {
    const a = add(S[i].pos, V(0, 0.25, 0));
    const b = add(S[(i + 2) % N].pos, V(0, 0.25, 0));
    if (dist3(a, cam.pos) < 22) continue;
    drawLine3D(a, b, guide, 0.2, 0.2);
  }
  for (let i = 10; i < N; i += 36) {
    const f = S[i];
    if (dist3(f.pos, cam.pos) < 52) continue;
    const tip = addScaled(addScaled(f.pos, f.tan, 1.7), f.up, 0.2);
    const l = addScaled(addScaled(f.pos, f.tan, -0.9), f.right, 1.25);
    const r = addScaled(addScaled(f.pos, f.tan, -0.9), f.right, -1.25);
    drawLine3D(l, tip, guide, 0.2, 0.3);
    drawLine3D(r, tip, guide, 0.2, 0.3);
  }
  ctx.restore();
}

const _bPts = [V(), V(), V(), V(), V(), V(), V(), V()];
function drawBuilding(b, camDist) {
  const x = b.x, z = b.z, hw = b.w * 0.5, hd = b.d * 0.5, h = b.h;
  const p0 = V(x - hw, 0, z - hd), p1 = V(x + hw, 0, z - hd);
  const p2 = V(x + hw, 0, z + hd), p3 = V(x - hw, 0, z + hd);
  const t0 = V(x - hw, h, z - hd), t1 = V(x + hw, h, z - hd);
  const t2 = V(x + hw, h, z + hd), t3 = V(x - hw, h, z + hd);
  const th = THEME;
  const fog = clamp((camDist - 150) / 980, 0, 0.84);
  const bodyA = mixHex(b.body, th.fog, fog);
  const bodyB = mixHex(th.bodyHi, th.fog, fog * 0.9 + 0.08);
  const topFill = mixHex(b.accent, th.fog, 0.76 + fog * 0.2);
  const accA = (a) => rgba(b.accent, a * (1 - fog));

  const faces = [
    { pts: [p3, p2, t2, t3], n: V(0, 0, 1), fill: bodyB, key: 'front' },
    { pts: [p2, p1, t1, t2], n: V(1, 0, 0), fill: bodyA, key: 'right' },
    { pts: [p1, p0, t0, t1], n: V(0, 0, -1), fill: bodyA, key: 'back' },
    { pts: [p0, p3, t3, t0], n: V(-1, 0, 0), fill: bodyA, key: 'left' },
  ];
  const visible = [];
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const cx = f.key === 'front' || f.key === 'back' ? x : x + f.n.x * hw;
    const cz = f.key === 'front' || f.key === 'back' ? z + f.n.z * hd : z;
    const vx = cam.pos.x - cx, vy = cam.pos.y - h * 0.5, vz = cam.pos.z - cz;
    if (vx * f.n.x + vy * f.n.y + vz * f.n.z > 0) { visible.push(f); drawPoly3D(f.pts, f.fill, null); }
  }
  const topVisible = cam.pos.y > h;
  if (topVisible) drawPoly3D([t0, t1, t2, t3], topFill, null);

  // Неоновый контур крыши и рёбра
  const rimA = (1 - fog) * 0.92;
  drawLine3D(t0, t1, b.accent, 0.2, rimA, 0.5);
  drawLine3D(t1, t2, b.accent, 0.2, rimA, 0.5);
  drawLine3D(t2, t3, b.accent, 0.2, rimA, 0.5);
  drawLine3D(t3, t0, b.accent, 0.2, rimA, 0.5);
  const vertA = 0.38 * (1 - fog);
  drawLine3D(t0, p0, b.accent, 0.1, vertA);
  drawLine3D(t1, p1, b.accent, 0.1, vertA);
  drawLine3D(t2, p2, b.accent, 0.1, vertA);
  drawLine3D(t3, p3, b.accent, 0.1, vertA);

  // Световые полосы на ближних стенах
  if (camDist < 560 && h > 10) {
    for (let vi = 0; vi < visible.length; vi++) {
      const f = visible[vi];
      const bl = f.pts[0], br = f.pts[1], tr = f.pts[2], tl = f.pts[3];
      const bands = h > 30 ? [0.32, 0.54, 0.76] : [0.42, 0.72];
      for (let k = 0; k < bands.length; k++) {
        const fr = bands[k] + Math.sin(b.seed) * 0.04;
        drawLine3D(lerpV(bl, tl, fr), lerpV(br, tr, fr), b.accent, 0.1, 0.26 * (1 - fog));
      }
    }
  }

  // Голографическая вывеска на фасаде
  if (b.sign && visible.some((f) => f.key === 'front') && camDist < 520) {
    const zf = z + hd + 0.06;
    const y1 = h * 0.55, y2 = h * 0.78, x1 = x - hw * 0.55, x2 = x + hw * 0.55;
    const quad = [V(x1, y1, zf), V(x2, y1, zf), V(x2, y2, zf), V(x1, y2, zf)];
    drawPoly3D(quad, rgba(b.accent, 0.2 * (1 - fog)), rgba(b.accent, 0.8 * (1 - fog)), 0.12);
    const midY = (y1 + y2) * 0.5;
    drawLine3D(V(x1 + 1, midY, zf + 0.05), V(x2 - 1, midY, zf + 0.05), '#ffffff', 0.12, 0.42 * (1 - fog));
  }

  // Маячок на крыше
  if (b.beacon && camDist < 760) {
    const c = toCam(V(x, h + 1.6, z));
    if (c.z > 2) {
      const sp = screenPoint(c);
      const blink = 0.45 + 0.55 * Math.sin(game.time * 2.6 + b.seed);
      const r = clamp((1.1 * cam.f) / c.z, 1.2, 7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(th.beacon, 0.22 * blink * (1 - fog));
      ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba('#fff8e0', 0.9 * (0.45 + blink * 0.55) * (1 - fog));
      ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
}

/* ---------- Ворота ---------- */
function drawGate(g) {
  const live = game.state === 'countdown' || game.state === 'racing' || game.state === 'paused';
  const active = live && race.nextGate === g.index;
  const isFinish = g.index === 0;
  const color = active ? COLORS.gold : (isFinish ? COLORS.magenta : THEME.gate);
  const pulse = active ? 1 + Math.sin(game.time * 4.2) * 0.022 : 1;
  const R = g.radius * pulse;
  const flash = g.flash;

  const ringPts = [];
  const segs = 40;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    ringPts.push(addScaled(addScaled(g.center, g.right, Math.cos(a) * R), g.up, Math.sin(a) * R));
  }

  // Лучи от земли к кольцу
  const beamA = active ? 0.2 : 0.055;
  const sideL = addScaled(g.center, g.right, -R);
  const sideR = addScaled(g.center, g.right, R);
  drawLine3D(V(sideL.x, 0.15, sideL.z), sideL, color, 0.16, beamA);
  drawLine3D(V(sideR.x, 0.15, sideR.z), sideR, color, 0.16, beamA);

  // Полупрозрачный диск и прицел у активных ворот
  if (active || flash > 0.02) {
    drawPoly3D(ringPts, rgba(color, 0.035 + flash * 0.12), null);
  }
  if (active) {
    drawLine3D(addScaled(g.center, g.right, -R * 0.55), addScaled(g.center, g.right, R * 0.55), color, 0.12, 0.26);
    drawLine3D(addScaled(g.center, g.up, -R * 0.55), addScaled(g.center, g.up, R * 0.55), color, 0.12, 0.26);
  }

  // Основное кольцо
  const ringAlpha = active ? 0.98 : (isFinish ? 0.74 : 0.56);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < segs; i++) {
    drawLine3D(ringPts[i], ringPts[(i + 1) % segs], color, active ? 0.42 : 0.32, ringAlpha, active ? 0.42 : 0.16);
  }
  // Белая вспышка при пролёте
  if (flash > 0.02) {
    for (let i = 0; i < segs; i++) {
      drawLine3D(ringPts[i], ringPts[(i + 1) % segs], '#ffffff', 0.55 + flash * 0.4, flash * 0.9, 0.5);
    }
  }
  // Засечки
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + (active ? game.time * 0.35 : 0);
    const dir = add(mul(g.right, Math.cos(a)), mul(g.up, Math.sin(a)));
    const p1 = addScaled(g.center, dir, R + 0.5);
    const p2 = addScaled(g.center, dir, R + (active ? 3.2 : 2.2));
    drawLine3D(p1, p2, color, 0.22, active ? 0.9 : 0.5, 0.25);
  }
  // Вращающаяся дуга у следующих ворот
  if (active) {
    const base = game.time * 1.7;
    const arcPts = [];
    for (let i = 0; i <= 10; i++) {
      const a = base + (i / 10) * 1.15;
      arcPts.push(addScaled(addScaled(g.center, g.right, Math.cos(a) * (R + 1.5)), g.up, Math.sin(a) * (R + 1.5)));
    }
    for (let i = 0; i < 10; i++) drawLine3D(arcPts[i], arcPts[i + 1], '#ffffff', 0.24, 0.92, 0.55);
  }
  ctx.restore();

  // Подпись
  const labelPos = addScaled(g.center, g.up, R + (active ? 6.5 : 4.2));
  if (active) {
    if (game.msgTimer <= 0.1) {
      const name = isFinish ? 'ФИНИШ' : `ВОРОТА ${String(g.index).padStart(2, '0')}`;
      drawWorldText(labelPos, name, COLORS.gold, { worldSize: 3.1, min: 11, max: 28, blur: 12 });
    }
  } else if (isFinish) {
    drawWorldText(labelPos, 'СТАРТ // ФИНИШ', COLORS.magenta, { worldSize: 2.2, min: 9, max: 20, alpha: 0.75, blur: 8 });
  }
}

/* ---------- Энергоядра открытого мира ---------- */
function drawCore(c) {
  const t = game.time;
  const pos = V(c.pos.x, c.pos.y + Math.sin(t * 1.8 + c.phase) * 0.7, c.pos.z);
  const color = c.color;
  const d = dist3(pos, cam.pos);
  const pulse = 1 + Math.sin(t * 2.4 + c.phase) * 0.07;
  const R = 2.8 * pulse;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Вертикальный луч-ориентир, чтобы ядро было видно издалека.
  drawLine3D(V(pos.x, Math.max(0.5, pos.y - 18), pos.z), pos, color, 0.15, 0.24, 0.7);
  // Два прецессирующих кольца вокруг ядра.
  for (let ring = 0; ring < 2; ring++) {
    const tilt = ring === 0 ? 0.42 : 1.05;
    const spin = t * (ring === 0 ? 1.5 : -1.15) + c.phase + ring * 0.9;
    const ca = Math.cos(spin), sa = Math.sin(spin), ct = Math.cos(tilt), st = Math.sin(tilt);
    const u = V(ca, 0, sa);
    const v = V(-sa * ct, st, ca * ct);
    let prev = null;
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * TAU;
      const p = addScaled(addScaled(pos, u, Math.cos(a) * R), v, Math.sin(a) * R);
      if (prev) drawLine3D(prev, p, i % 10 === 0 ? '#ffffff' : color, 0.17, i % 5 === 0 ? 0.92 : 0.5, 0.35);
      prev = p;
    }
  }
  ctx.restore();

  drawGlowPoint(pos, color, 4.6 * pulse, 0.82);
  drawGlowPoint(pos, '#ffffff', 1.65, 0.96);
  if (d < 120) {
    drawWorldText(addScaled(pos, WORLD_UP, 4.6), 'ЭНЕРГОЯДРО', color, {
      worldSize: 1.5, min: 8, max: 13, alpha: clamp(1.25 - d / 120, 0.25, 0.85), blur: 6,
    });
  }
}

function drawGlowPoint(worldPos, color, radiusWorld, alpha = 1) {
  const c = toCam(worldPos);
  if (c.z < 1) return;
  const sp = screenPoint(c);
  if (sp.x < -80 || sp.x > W + 80 || sp.y < -80 || sp.y > H + 80) return;
  const r = clamp((radiusWorld * cam.f) / c.z, 2, 90);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r);
  gr.addColorStop(0, rgba(color, alpha));
  gr.addColorStop(0.28, rgba(color, alpha * 0.55));
  gr.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, TAU); ctx.fill();
  ctx.restore();
}

/* ---------- Дроны ---------- */
const DRONE = {
  scale: 0.76,
  verts: {
    n: V(0, 0.08, 1.85), l: V(-0.78, 0.06, 0.1), r: V(0.78, 0.06, 0.1),
    b: V(0, 0.08, -1.45), top: V(0, 0.64, -0.2), bot: V(0, -0.36, -0.08),
  },
  faces: [
    { ids: ['n', 'l', 'top'], part: 'top' }, { ids: ['n', 'top', 'r'], part: 'top' },
    { ids: ['l', 'b', 'top'], part: 'body' }, { ids: ['r', 'top', 'b'], part: 'body' },
    { ids: ['n', 'bot', 'l'], part: 'dark' }, { ids: ['n', 'r', 'bot'], part: 'dark' },
    { ids: ['l', 'bot', 'b'], part: 'dark' }, { ids: ['r', 'b', 'bot'], part: 'dark' },
  ],
  hubs: [V(-1.55, 0.16, 1.0), V(1.55, 0.16, 1.0), V(-1.55, 0.16, -0.95), V(1.55, 0.16, -0.95)],
  roots: [V(-0.5, 0.04, 0.45), V(0.5, 0.04, 0.45), V(-0.4, 0.04, -0.75), V(0.4, 0.04, -0.75)],
};

function droneBasis(r) {
  const fwd = dirFromYawPitch(r.yaw, r.pitch);
  const right0 = norm(cross(WORLD_UP, fwd));
  const up0 = cross(fwd, right0);
  const c = Math.cos(r.roll), s = Math.sin(r.roll);
  return {
    fwd,
    right: add(mul(right0, c), mul(up0, s)),
    up: sub(mul(up0, c), mul(right0, s)),
  };
}
function dronePoint(r, b, local, scale = DRONE.scale) {
  return add(add(add(r.pos, mul(b.right, local.x * scale)), mul(b.up, local.y * scale)), mul(b.fwd, local.z * scale));
}

function drawDroneShadow(r) {
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    pts.push(V(r.pos.x + Math.cos(a) * 2.1, 0.12, r.pos.z + Math.sin(a) * 2.1));
  }
  const alpha = clamp(0.36 * (1 - r.pos.y / 85), 0.07, 0.36);
  drawPoly3D(pts, rgba('#000000', alpha), null);
}

function drawDrone(r, isPlayer) {
  const b = droneBasis(r);
  const accent = r.color;
  const scale = DRONE.scale;

  // Тени-лучи и винты
  for (let i = 0; i < 4; i++) {
    const hub = DRONE.hubs[i], root = DRONE.roots[i];
    const hw = dronePoint(r, b, hub, scale), rw = dronePoint(r, b, root, scale);
    drawLine3D(rw, hw, '#070a18', 0.2, 0.95);
    drawLine3D(rw, hw, accent, 0.06, 0.6, 0.25);

    const disc = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      disc.push(dronePoint(r, b, add(hub, V(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.92)), scale));
    }
    drawPoly3D(disc, rgba(accent, 0.07), null);
    for (let k = 0; k < 12; k++) {
      drawLine3D(disc[k], disc[(k + 1) % 12], accent, 0.07, 0.48, 0.18);
    }
    // Лопасти: диагонально противоположные винты крутятся в одну сторону,
    // соседние — в другую (i: 0 лев.передний, 1 прав.передний, 2 лев.задний, 3 прав.задний)
    const spin = (i === 1 || i === 2) ? -1 : 1;
    const ang = r.rotor * spin + i * 1.7;
    const d1 = V(Math.cos(ang) * 0.86, 0, Math.sin(ang) * 0.86);
    const d2 = V(-Math.sin(ang) * 0.86, 0, Math.cos(ang) * 0.86);
    drawLine3D(dronePoint(r, b, add(hub, d1), scale), dronePoint(r, b, sub(hub, d1), scale), rgba('#dffbff', 0.65), 0.05, 0.58);
    drawLine3D(dronePoint(r, b, add(hub, d2), scale), dronePoint(r, b, sub(hub, d2), scale), rgba(accent, 0.7), 0.045, 0.4);
  }

  // Корпус: грани сортируются по глубине
  const vw = {};
  for (const key in DRONE.verts) vw[key] = dronePoint(r, b, DRONE.verts[key], scale);
  const faceList = DRONE.faces.map((f) => {
    const pts = f.ids.map((id) => vw[id]);
    let zsum = 0;
    for (const p of pts) zsum += toCam(p).z;
    return { f, pts, depth: zsum / pts.length };
  }).sort((a, c) => c.depth - a.depth);

  const fills = {
    top: mixHex(accent, '#081226', 0.48),
    body: mixHex(accent, '#0e1530', 0.76),
    dark: '#060916',
  };
  for (const item of faceList) {
    drawPoly3D(item.pts, fills[item.f.part], rgba(accent, 0.52), 0.035);
  }

  // Носовой и хвостовой огни
  const nose = dronePoint(r, b, V(0, 0.08, 2.0), scale);
  const tail = dronePoint(r, b, V(0, 0.1, -1.72), scale);
  drawGlowPoint(nose, accent, 0.9, 0.8);
  drawGlowPoint(tail, isPlayer ? COLORS.magenta : accent, 0.8 + (isPlayer ? r.boosting * 2.2 : 0), 0.8);
  if (isPlayer) drawGlowPoint(tail, COLORS.cyan, 0.5 + r.boosting * 1.3, 0.65);

  // Имя соперника
  if (!isPlayer) {
    const c = toCam(addScaled(r.pos, b.up, 2.1));
    if (c.z > 4 && c.z < 420) {
      const s = screenPoint(c);
      ctx.save();
      ctx.font = `700 ${clamp(220 / c.z + 7, 8, 14)}px "Bahnschrift", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(accent, 0.82);
      ctx.shadowColor = accent; ctx.shadowBlur = 6;
      ctx.fillText(r.name, s.x, s.y);
      ctx.restore();
    }
  }
}

function drawParticles() {
  if (!particles.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const c = toCam(p.pos);
    if (c.z < 1) continue;
    const sp = screenPoint(c);
    const r = clamp((p.size * cam.f) / c.z, 0.8, 14);
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = rgba(p.color, a * 0.9);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#ffffff', a * 0.35);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 0.45, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawSpeedFX() {
  if (game.state !== 'racing' || player.boosting < 0.06 || reduceMotion) return;
  const k = clamp(player.boosting, 0, 1);
  const cx = W * 0.5, cy = H * 0.48;
  const maxR = Math.hypot(W, H) * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + Math.sin(i * 13.7) * 0.12;
    const r0 = maxR * (0.55 + 0.22 * ((i * 37 % 11) / 11));
    const r1 = r0 + 60 + 150 * k * (0.5 + ((i * 17) % 7) / 7);
    ctx.strokeStyle = rgba(i % 3 === 0 ? (THEME.fx ? THEME.fx[0] : COLORS.magenta) : (THEME.fx ? THEME.fx[1] : COLORS.cyan), (0.05 + 0.12 * k));
    ctx.lineWidth = 1 + (i % 3) * 0.7;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

function renderScene() {
  updateCameraBasis();
  drawSky();
  drawGround();
  if (cityMode === 'race') drawTrackGuide();

  const items = [];
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const dx = b.x - cam.pos.x, dy = b.h * 0.5 - cam.pos.y, dz = b.z - cam.pos.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 1100) continue;
    items.push({ depth: d, draw: () => drawBuilding(b, d) });
  }
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    g.flash = Math.max(0, g.flash - 0.03);
    const d = dist3(g.center, cam.pos);
    if (d > 1300) continue;
    items.push({ depth: d, draw: () => drawGate(g) });
  }
  if (cityMode === 'world' && openWorld) {
    for (let i = 0; i < openWorld.cores.length; i++) {
      const c = openWorld.cores[i];
      if (c.collected) continue;
      const d = dist3(c.pos, cam.pos);
      if (d > 1100) continue;
      items.push({ depth: d, draw: () => drawCore(c) });
    }
  }
  const racers = [player, ...ais];
  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    const shadowDepth = Math.hypot(r.pos.x - cam.pos.x, cam.pos.z - cam.pos.z) + 1.2;
    items.push({ depth: shadowDepth, draw: () => drawDroneShadow(r) });
    items.push({ depth: dist3(r.pos, cam.pos), draw: () => drawDrone(r, r === player) });
  }
  items.sort((a, b) => b.depth - a.depth);
  for (let i = 0; i < items.length; i++) items[i].draw();

  drawParticles();
  drawSpeedFX();
}

/* ==========================================================================
   ЗВУК
   ========================================================================== */

// Громкость поднята вдвое относительно прежних 0.7; лимитер бережёт уши от клиппинга.
const AUDIO_VOLUME = 1.4;

const audio = {
  ctx: null, enabled: save.sound !== false, master: null, limiter: null, engineGain: null, engineFilter: null, osc1: null, osc2: null,
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? AUDIO_VOLUME : 0;
      try {
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -6;
        this.limiter.knee.value = 12;
        this.limiter.ratio.value = 8;
        this.limiter.attack.value = 0.003;
        this.limiter.release.value = 0.2;
        this.master.connect(this.limiter).connect(this.ctx.destination);
      } catch (limiterErr) {
        this.limiter = null;
        this.master.connect(this.ctx.destination);
      }
      this.startEngine();
    } catch (err) { this.ctx = null; }
  },
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },
  startEngine() {
    if (!this.ctx || this.osc1) return;
    const c = this.ctx;
    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0.0001;
    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 360;
    this.engineFilter.Q.value = 5;
    this.osc1 = c.createOscillator(); this.osc1.type = 'sawtooth'; this.osc1.frequency.value = 48;
    this.osc2 = c.createOscillator(); this.osc2.type = 'triangle'; this.osc2.frequency.value = 72;
    const g2 = c.createGain(); g2.gain.value = 0.45;
    this.osc1.connect(this.engineFilter);
    this.osc2.connect(g2).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.osc1.start(); this.osc2.start();
  },
  setEngine(speedNorm = 0, boost = 0, active = false) {
    if (!this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const n = clamp(speedNorm, 0, 1);
    const target = active ? 0.009 + n * 0.016 + boost * 0.014 : 0.0001;
    this.engineGain.gain.setTargetAtTime(target, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(260 + n * 760 + boost * 1000, t, 0.1);
    this.osc1.frequency.setTargetAtTime(42 + n * 72 + boost * 16, t, 0.1);
    this.osc2.frequency.setTargetAtTime(58 + n * 108 + boost * 24, t, 0.1);
  },
  tone(freq, dur = 0.12, type = 'sine', vol = 0.08, slide = 0, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  },
  noise(dur = 0.32, vol = 0.16) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
  },
  gate(perfect) {
    this.tone(perfect ? 1046 : 880, 0.11, 'sine', 0.075, 250);
    this.tone(perfect ? 1568 : 1318, 0.16, 'triangle', 0.055, 200, 0.055);
    if (perfect) this.tone(2093, 0.2, 'sine', 0.035, 100, 0.1);
  },
  crash() { this.noise(0.38, 0.18); this.tone(82, 0.28, 'sawtooth', 0.08, -40); },
  count(n) { this.tone(n > 0 ? 420 : 520, 0.14, 'square', 0.045, 40); },
  go() { this.tone(660, 0.2, 'square', 0.055, 220); this.tone(990, 0.35, 'sine', 0.06, 200, 0.08); },
  lap() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.055, 80, i * 0.09)); },
  finish() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.06, 40, i * 0.12)); },
  collect(all = false) {
    if (all) {
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.06, 50, i * 0.09));
      return;
    }
    this.tone(880, 0.1, 'sine', 0.075, 240);
    this.tone(1320, 0.16, 'triangle', 0.06, 160, 0.06);
    this.tone(1760, 0.22, 'sine', 0.04, 110, 0.12);
  },
  ui() { this.tone(380, 0.06, 'sine', 0.035, 100); },
  // Клик по кнопке: инициализирует аудио при первом жесте и играет мягкий «стеклянный» отклик
  click() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.ctx || !this.enabled) return;
    this.tone(660, 0.09, 'sine', 0.09, 120);
    this.tone(990, 0.12, 'sine', 0.056, 60, 0.025);
  },
  toggle() {
    this.enabled = !this.enabled;
    save.sound = this.enabled;
    saveData();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? AUDIO_VOLUME : 0, this.ctx.currentTime, 0.03);
    updateSoundUI();
  },
};

/* ==========================================================================
   ИНТЕРФЕЙС
   ========================================================================== */

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.---';
  const ms = Math.floor(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  const r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function showMessage(title, sub = '', tone = '', duration = 1.5) {
  dom.message.innerHTML = `<strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
  dom.message.className = `message show ${tone}`.trim();
  game.msgTimer = duration;
}
function updateMessage(dt) {
  if (game.msgTimer > 0) {
    game.msgTimer -= dt;
    if (game.msgTimer <= 0) dom.message.classList.remove('show');
  }
}
function flashScreen(kind) {
  dom.flash.classList.remove('hit', 'gate');
  void dom.flash.offsetWidth;
  dom.flash.classList.add(kind);
}
function showCountdown(text, go = false) {
  dom.countdown.textContent = text;
  dom.countdown.className = 'countdown';
  void dom.countdown.offsetWidth;
  dom.countdown.className = 'countdown pop' + (go ? ' go' : '');
}

function updateHUD() {
  dom.lapValue.textContent = `${Math.min(race.lap, race.laps)} / ${race.laps}`;
  dom.raceTime.textContent = formatTime(race.time);
  dom.lapTime.textContent = `КРУГ ${formatTime(Math.max(0, race.time - race.lapStart))}`;
  dom.positionValue.textContent = race.rank;

  const stats = playerStats();
  const kmh = Math.round(player.speed * 3.6);
  dom.speedValue.textContent = kmh;
  dom.speedFill.style.transform = `scaleX(${clamp(player.speed / stats.boostSpeed, 0, 1).toFixed(3)})`;
  dom.boostFill.style.transform = `scaleX(${clamp(player.energy / 100, 0, 1).toFixed(3)})`;
  dom.boostPct.textContent = `${Math.round(player.energy)}%`;
  dom.boostFill.parentElement.classList.toggle('low', player.energy < 24);

  const gate = gates[race.nextGate];
  const rel = sub(gate.center, player.pos);
  const d = vlen(rel);
  dom.gateDistance.textContent = `${Math.round(d)} м`;
  const side = dot(rel, cam.right);
  const fwd = dot(rel, cam.forward);
  dom.gateArrow.style.transform = `rotate(${Math.atan2(side, fwd)}rad)`;
  dom.vignette.classList.toggle('boost', player.boosting > 0.22 && game.state === 'racing');

  // Боковая панель телеметрии — только в основном режиме (гонка).
  const showSim = activeMode === 'race' && cityMode === 'race';
  dom.simPanel.classList.toggle('hidden', !showSim);
  dom.simPanel.setAttribute('aria-hidden', showSim ? 'false' : 'true');
  if (showSim) updateSimPanel(stats);
}

function drawSimHorizon() {
  const c = dom.simHorizon;
  if (!c) return;
  const h = c.getContext('2d');
  const w = c.width, hh = c.height;
  h.clearRect(0, 0, w, hh);
  h.save();
  h.translate(w / 2, hh / 2);
  h.rotate(-player.roll);
  h.translate(0, clamp(player.pitch, -0.8, 0.8) * hh * 0.55);

  const sky = h.createLinearGradient(0, -hh, 0, 0);
  sky.addColorStop(0, 'rgba(53,240,255,0.30)');
  sky.addColorStop(1, 'rgba(20,13,56,0.12)');
  h.fillStyle = sky;
  h.fillRect(-w, -hh * 2, w * 2, hh * 2);

  const gnd = h.createLinearGradient(0, 0, 0, hh);
  gnd.addColorStop(0, 'rgba(255,46,151,0.28)');
  gnd.addColorStop(1, 'rgba(5,2,14,0.88)');
  h.fillStyle = gnd;
  h.fillRect(-w, 0, w * 2, hh * 2);

  h.strokeStyle = 'rgba(237,250,255,.82)';
  h.lineWidth = 1.5;
  h.beginPath(); h.moveTo(-w, 0); h.lineTo(w, 0); h.stroke();

  h.strokeStyle = 'rgba(237,250,255,.4)';
  h.lineWidth = 1;
  for (const off of [-36, -18, 18, 36]) {
    const len = Math.abs(off) === 18 ? 12 : 7;
    h.beginPath(); h.moveTo(-len, off); h.lineTo(len, off); h.stroke();
  }
  h.restore();

  h.strokeStyle = COLORS.gold;
  h.lineWidth = 1.6;
  h.beginPath();
  h.moveTo(w / 2 - 15, hh / 2); h.lineTo(w / 2 - 5, hh / 2);
  h.moveTo(w / 2 + 5, hh / 2); h.lineTo(w / 2 + 15, hh / 2);
  h.moveTo(w / 2, hh / 2 - 5); h.lineTo(w / 2, hh / 2 + 5);
  h.stroke();
}

function windAt(t) {
  return 2.4 + Math.sin(t * 0.7) * 1.5 + Math.sin(t * 0.23 + 1.7) * 0.8;
}
function windAngleAt(t) {
  return Math.sin(t * 0.7) * 1.5 + Math.sin(t * 0.23 + 1.7) * 0.8;
}

function updateSimPanel(stats) {
  const alt = Math.max(0, player.pos.y);
  const vs = Math.sin(player.pitch) * player.speed;
  const speedNorm = clamp(player.speed / stats.maxSpeed, 0, 1.4);
  const g = 1 + Math.abs(player.steer) * speedNorm * 0.85 + player.boosting * 0.75 - player.braking * 0.35;
  const wind = windAt(game.time);
  let thrust = player.speed / stats.maxSpeed;
  if (player.boosting > 0.1) thrust = 1;
  else if (player.braking > 0.1) thrust = 0.15;
  thrust = clamp(thrust, 0, 1);

  dom.simAlt.textContent = Math.round(alt);
  dom.simWind.textContent = wind.toFixed(1);
  dom.simThrust.textContent = Math.round(thrust * 100);
  drawSimHorizon();
}

function drawMinimap() {
  const w = mini.width, h = mini.height, pad = 20;
  mctx.clearRect(0, 0, w, h);
  const bounds = track.bounds;
  const dx = bounds.maxX - bounds.minX || 1;
  const dz = bounds.maxZ - bounds.minZ || 1;
  const scale = Math.min((w - pad * 2) / dx, (h - pad * 2) / dz);
  const ox = (w - dx * scale) / 2, oz = (h - dz * scale) / 2;
  const map = (p) => ({ x: ox + (p.x - bounds.minX) * scale, y: oz + (p.z - bounds.minZ) * scale });

  mctx.save();
  mctx.lineJoin = 'round';
  mctx.lineCap = 'round';
  const pts = track.samples.filter((_, i) => i % 8 === 0).map((s) => map(s.pos));
  mctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) mctx.moveTo(pts[i].x, pts[i].y); else mctx.lineTo(pts[i].x, pts[i].y);
  }
  mctx.closePath();
  mctx.strokeStyle = rgba(THEME.guide, 0.16);
  mctx.lineWidth = 7;
  mctx.stroke();
  mctx.strokeStyle = rgba(THEME.guide, 0.55);
  mctx.lineWidth = 1.5;
  mctx.stroke();

  // Ворота
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i], p = map(g.center);
    const active = i === race.nextGate && (game.state === 'racing' || game.state === 'countdown' || game.state === 'paused');
    mctx.beginPath();
    mctx.arc(p.x, p.y, active ? 3.4 + Math.sin(game.time * 5) * 1.1 : 2.2, 0, TAU);
    mctx.fillStyle = active ? COLORS.gold : (i === 0 ? COLORS.magenta : rgba(THEME.gate, 0.6));
    mctx.shadowColor = mctx.fillStyle; mctx.shadowBlur = active ? 10 : 4;
    mctx.fill();
  }
  mctx.shadowBlur = 0;

  // Соперники
  for (const ai of ais) {
    const p = map(ai.pos);
    mctx.beginPath(); mctx.arc(p.x, p.y, 2.7, 0, TAU);
    mctx.fillStyle = ai.color; mctx.fill();
  }

  // Игрок
  const pp = map(player.pos);
  const yaw = player.yaw;
  const ang = Math.atan2(Math.sin(yaw), -Math.cos(yaw));
  mctx.save();
  mctx.translate(pp.x, pp.y);
  mctx.rotate(ang);
  mctx.beginPath();
  mctx.moveTo(0, -7); mctx.lineTo(5, 5); mctx.lineTo(0, 2.5); mctx.lineTo(-5, 5); mctx.closePath();
  mctx.fillStyle = COLORS.ink;
  mctx.shadowColor = COLORS.cyan; mctx.shadowBlur = 10;
  mctx.fill();
  mctx.restore();
  mctx.restore();
}

/* ---------- Экраны ---------- */
function showScreen(name) {
  dom.overlay.classList.remove('hidden');
  dom.startScreen.classList.toggle('hidden', name !== 'start');
  dom.pauseScreen.classList.toggle('hidden', name !== 'pause');
  dom.resultScreen.classList.toggle('hidden', name !== 'result');
}
function hideOverlay() { dom.overlay.classList.add('hidden'); }

function bestLapOn(id) {
  const v = save.bestLaps && save.bestLaps[id];
  return Number.isFinite(v) && v > 3 ? v : Infinity;
}

function updateBestLapUI() {
  const b = bestLapOn(currentMapId);
  dom.bestLapValue.textContent = Number.isFinite(b) ? formatTime(b) : '--:--.---';
}

/* ---------- Меню: карты, соперники, гараж ---------- */
function mapThumbSvg(def) {
  const t = buildTrack(def.cp);
  const b = t.bounds;
  const dx = b.maxX - b.minX || 1, dz = b.maxZ - b.minZ || 1;
  const sc = Math.min(86 / dx, 48 / dz);
  const ox = (100 - dx * sc) / 2, oz = (64 - dz * sc) / 2;
  const pts = [];
  for (let i = 0; i < t.N; i += 20) {
    const p = t.samples[i].pos;
    pts.push(`${(ox + (p.x - b.minX) * sc).toFixed(1)},${(oz + (p.z - b.minZ) * sc).toFixed(1)}`);
  }
  const s0 = t.samples[0].pos;
  const sx = (ox + (s0.x - b.minX) * sc).toFixed(1), sy = (oz + (s0.z - b.minZ) * sc).toFixed(1);
  const ptsStr = pts.join(' ');
  return `<svg viewBox="0 0 100 64" aria-hidden="true"><polygon points="${ptsStr}" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round" opacity=".25"/><polygon points="${ptsStr}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${sx}" cy="${sy}" r="3.4" fill="currentColor"/></svg>`;
}

function buildMapCards() {
  dom.mapCards.innerHTML = MAPS.map((m, i) => `
    <button type="button" class="map-card" role="tab" aria-selected="false" data-map="${m.id}" style="--map-accent:${m.accent}" title="${m.desc}">
      <span class="map-card-num">0${i + 1}</span>
      <span class="map-thumb">${mapThumbSvg(m)}</span>
      <span class="map-card-info">
        <span class="map-card-name">${m.name}</span>
        <span class="map-card-tag">${m.tag}</span>
      </span>
    </button>`).join('');
}

function renderMapBrief() {
  const def = currentMap;
  dom.mapCards.querySelectorAll('.map-card').forEach((btn) => {
    const on = btn.dataset.map === currentMapId;
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  dom.startScreen.style.setProperty('--active', def.accent);
  dom.overlay.style.setProperty('--active', def.accent);
  dom.overlay.style.setProperty('--active-glow', rgba(def.accent, 0.17));
  dom.mapName.textContent = def.name;
  const stars = '★'.repeat(def.difficulty) + '☆'.repeat(Math.max(0, 3 - def.difficulty));
  dom.mapMeta.textContent = `${def.laps} КРУГА · ${def.gates} ВОРОТ · СЛОЖНОСТЬ ${stars}`;
  dom.mapDesc.textContent = def.desc;
  if (dom.minimapLabel) dom.minimapLabel.textContent = def.name;

  const paces = RIVALS.map((rv) => ({ rv, pace: rivalPaceOn(rv, def, track) }));
  const maxPace = Math.max(...paces.map((p) => p.pace));
  paces.sort((a, b) => b.pace - a.pace);
  dom.rivalBoard.innerHTML = paces.map((p, i) => {
    const pct = Math.round((p.pace / maxPace) * 100);
    return `<div class="rival-row${i === 0 ? ' fav' : ''}">
      <span class="rival-dot" style="color:${p.rv.color}"></span>
      <span class="rival-name" style="color:${p.rv.color}">${p.rv.name}</span>
      <span class="rival-role">${i === 0 ? '★ ' : ''}${p.rv.role}</span>
      <span class="rival-bar" style="color:${p.rv.color}"><i style="width:${pct}%;background:${p.rv.color}"></i></span>
      <span class="rival-pct">${pct}%</span>
    </div>`;
  }).join('');
  updateBestLapUI();
}

function renderUpgrades() {
  dom.creditsValue.textContent = save.credits;
  dom.upgradeList.innerHTML = UPGRADES.map((def) => {
    const lvl = upLvl(def.id);
    const cost = upgradeNextCost(def);
    const afford = cost !== null && save.credits >= cost;
    let pips = '';
    for (let i = 0; i < UPGRADE_MAX; i++) pips += `<i class="${i < lvl ? 'on' : ''}"></i>`;
    const btn = cost === null
      ? '<button class="up-btn maxed" type="button" disabled>МАКС</button>'
      : `<button class="up-btn" type="button" data-up="${def.id}" ${afford ? '' : 'disabled'}>${cost} <small>ЗОЛ</small></button>`;
    return `<div class="upgrade" data-up="${def.id}" style="--up-color:${def.color}">
      <div class="upgrade-info">
        <div class="upgrade-head"><b>${def.name}</b><span class="upgrade-lvl">УР. ${lvl} / ${UPGRADE_MAX}</span></div>
        <div class="upgrade-pips">${pips}</div>
        <div class="upgrade-effect">${upgradeEffectText(def, lvl)}</div>
      </div>
      ${btn}
    </div>`;
  }).join('');
}

function selectMap(id) {
  if (game.state !== 'menu' || id === currentMapId) return;
  const def = MAP_BY_ID[id];
  if (!def) return;
  blurUI();
  audio.init(); audio.resume(); audio.ui();
  loadMap(id);
  resetRace();
  snapCamera();
  renderMapBrief();
}

function buyUpgrade(id) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return;
  const lvl = upLvl(id);
  if (lvl >= UPGRADE_MAX) return;
  const cost = def.costs[lvl];
  if (save.credits < cost) {
    audio.init(); audio.resume(); audio.tone(150, 0.14, 'sawtooth', 0.04, -40);
    const cred = dom.creditsValue.parentElement;
    cred.classList.remove('deny'); void cred.offsetWidth; cred.classList.add('deny');
    return;
  }
  save.credits -= cost;
  save.upgrades[id] = lvl + 1;
  saveData();
  blurUI();
  audio.init(); audio.resume();
  audio.tone(520, 0.1, 'triangle', 0.06, 240);
  audio.tone(780, 0.16, 'sine', 0.05, 160, 0.06);
  renderUpgrades();
  dom.creditsValue.classList.remove('bump'); void dom.creditsValue.offsetWidth; dom.creditsValue.classList.add('bump');
}

function buildStandings() {
  const entries = [{
    name: 'ВЫ', color: player.color, isPlayer: true, finished: true,
    time: race.totalTime, progress: race.laps * track.length, speed: player.speed,
  }];
  for (const ai of ais) {
    const rawProgress = (ai.lap - 1) * track.length + ai.dist;
    entries.push({
      name: ai.name, color: ai.color, isPlayer: false, finished: ai.finished,
      time: ai.finishTime, progress: Math.min(rawProgress, race.laps * track.length),
      speed: ai.speed, rawProgress,
    });
  }
  entries.sort((a, b) => {
    if (a.finished && b.finished) return a.time - b.time;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });
  race.rank = entries.findIndex((e) => e.isPlayer) + 1;
  game.finalStandings = entries;
  return entries;
}

function showResults() {
  const entries = buildStandings();
  dom.resultMapName.textContent = currentMap.name;
  dom.resultRank.textContent = race.rank;
  dom.resultTitle.textContent = race.rank === 1 ? 'ЧИСТАЯ ПОБЕДА' : race.rank === 2 ? 'ПОДИУМ ВЗЯТ' : race.rank === 3 ? 'В ТРОЙКЕ' : 'ФИНИШ';
  dom.resultTime.textContent = formatTime(race.totalTime);
  dom.resultBestLap.textContent = formatTime(race.bestLapRace);
  dom.recordBadge.classList.toggle('hidden', !race.newRecord);
  dom.resultCredits.textContent = `+${race.reward} ЗОЛОТА`;
  dom.resultCreditsNote.textContent = (race.rewardBonus ? `РЕКОРД +${race.rewardBonus} · ` : '') + `БАЛАНС ${save.credits}`;
  dom.standings.innerHTML = '';
  entries.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'standing' + (e.isPlayer ? ' you' : '');
    let timeText;
    if (e.finished) timeText = formatTime(e.time);
    else {
      const gap = Math.max(0.1, (race.laps * track.length - e.rawProgress) / Math.max(25, e.speed));
      timeText = `+${gap.toFixed(1)} с`;
    }
    row.innerHTML = `<span class="pos">${i + 1}</span><span class="dot" style="color:${e.color}"></span><span class="name">${e.name}</span><span class="time">${timeText}</span>`;
    dom.standings.appendChild(row);
  });
  showScreen('result');
  dom.hud.classList.add('hidden');
  document.body.classList.remove('racing');
}

/* ==========================================================================
   ИГРОВОЙ ПРОЦЕСС
   ========================================================================== */

const keys = Object.create(null);
const touch = { x: 0, y: 0, boost: false, brake: false, stickId: null };

function dampV(a, b, k, dt) {
  return { x: damp(a.x, b.x, k, dt), y: damp(a.y, b.y, k, dt), z: damp(a.z, b.z, k, dt) };
}

function blurUI() {
  const a = document.activeElement;
  if (a && a !== document.body && typeof a.blur === 'function') a.blur();
}

function startRace() {
  if (game.state === 'countdown' || game.state === 'racing') return;
  // На мобильных при старте гонки включаем полноэкранный режим
  if (matchMedia('(pointer: coarse)').matches && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  blurUI();
  audio.init();
  audio.resume();
  audio.ui();
  resetRace();
  game.state = 'countdown';
  game.countdown = 3.0;
  game.countShown = -1;
  game.goShown = false;
  game.finishTimer = 0;
  race.rank = ais.length + 1;
  hideOverlay();
  dom.hud.classList.remove('hidden');
  dom.resultScreen.classList.add('hidden');
  dom.pauseScreen.classList.add('hidden');
  dom.wrongway.classList.add('hidden');
  dom.message.classList.remove('show');
  dom.countdown.textContent = '';
  document.body.classList.add('racing');
  snapCamera();
  audio.startEngine();
  audio.setEngine(0, 0, true);
}

function showMenu() {
  blurUI();
  // На мобильных выходим из полноэкранного режима при возврате в меню
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  game.state = 'menu';
  game.countdown = 0;
  game.countShown = -1;
  game.goShown = false;
  game.finishTimer = 0;
  game.wrong = false;
  resetRace();
  updateBestLapUI();
  renderMapBrief();
  renderUpgrades();
  showScreen('start');
  dom.hud.classList.add('hidden');
  dom.wrongway.classList.add('hidden');
  dom.countdown.textContent = '';
  dom.message.classList.remove('show');
  document.body.classList.remove('racing');
  audio.setEngine(0, 0, false);
  audio.click();
}

function pauseGame() {
  if (game.state !== 'racing' && game.state !== 'countdown') return;
  blurUI();
  game.pausedFrom = game.state;
  game.state = 'paused';
  showScreen('pause');
  dom.wrongway.classList.add('hidden');
  audio.setEngine(0, 0, false);
  audio.ui();
}

function resumeGame() {
  if (game.state !== 'paused') return;
  blurUI();
  game.state = game.pausedFrom || 'racing';
  hideOverlay();
  dom.pauseScreen.classList.add('hidden');
  dom.hud.classList.remove('hidden');
  document.body.classList.add('racing');
  audio.resume();
  audio.ui();
}

function respawnPlayer() {
  if (game.state !== 'racing' || game.respawnCooldown > 0) return;
  const g = gates[race.nextGate];
  player.pos = addScaled(addScaled(g.center, g.tan, -25), g.up, 0.4);
  player.prevPos = player.pos;
  player.yaw = Math.atan2(g.tan.x, g.tan.z);
  player.pitch = 0;
  player.roll = 0;
  player.speed = 28;
  player.energy = Math.min(100, player.energy + 12);
  player.boosting = 0;
  player.trackIndex = nearestTrack(player.pos, -1).index;
  race.time += 2;
  game.respawnCooldown = 1.4;
  game.trauma = 0.35;
  snapCamera();
  spawnParticles(player.pos, 18, COLORS.cyan, 8, 0.6, 0.7);
  showMessage('ВОССТАНОВЛЕНИЕ', 'ШТРАФ +2 С', 'magenta', 1.4);
  audio.tone(420, 0.16, 'sine', 0.05, -180);
}

function passGate(g, radial) {
  const perfect = radial < g.radius * 0.34;
  g.flash = 1;
  race.gatesPassed++;
  player.energy = Math.min(100, player.energy + (perfect ? 26 : 18));
  player.speed = Math.min(playerStats().boostSpeed + 6, player.speed + 2.5);
  game.trauma = Math.max(game.trauma, perfect ? 0.22 : 0.12);
  const ringPos = addScaled(addScaled(g.center, g.right, (Math.random() - 0.5) * g.radius), g.up, (Math.random() - 0.5) * g.radius);
  spawnParticles(ringPos, perfect ? 26 : 16, perfect ? COLORS.gold : COLORS.cyan, 12, 0.7, 0.8, { bias: mul(g.tan, -3) });
  audio.gate(perfect);
  flashScreen('gate');

  if (g.index === 0) {
    completeLap();
    return;
  }
  race.nextGate = (g.index + 1) % gates.length;
  if (perfect) {
    showMessage('ИДЕАЛЬНО', '+26% УСКОРЕНИЯ', 'gold', 1.15);
  } else {
    showMessage(`ВОРОТА ${String(g.index).padStart(2, '0')}`, '+18% УСКОРЕНИЯ', '', 0.9);
  }
  if (race.nextGate === 0) {
    showMessage('ФИНИШНАЯ ПРЯМАЯ', 'ПОСЛЕДНИЕ ВОРОТА', 'magenta', 1.4);
  }
}

function completeLap() {
  const lapTime = race.time - race.lapStart;
  race.bestLapRace = Math.min(race.bestLapRace, lapTime);
  if (lapTime < bestLapOn(currentMapId)) {
    if (!save.bestLaps) save.bestLaps = {};
    save.bestLaps[currentMapId] = lapTime;
    race.newRecord = true;
    saveData();
    updateBestLapUI();
  }
  if (race.lap >= race.laps) {
    finishRace();
    return;
  }
  race.lap++;
  race.lapStart = race.time;
  race.nextGate = 1;
  showMessage(`КРУГ ${race.lap} / ${race.laps}`, `ЛУЧШИЙ КРУГ ${formatTime(lapTime)}`, 'gold', 2.2);
  audio.lap();
  flashScreen('gate');
}

function finishRace() {
  if (race.finished) return;
  race.finished = true;
  race.totalTime = race.time;
  game.state = 'finished';
  game.finishTimer = 1.35;
  player.speed = 0;
  player.boosting = 0;
  game.trauma = 0.45;
  gates[0].flash = 1;
  spawnParticles(gates[0].center, 40, COLORS.gold, 16, 1.2, 1.0);
  buildStandings();
  race.rewardBase = RACE_REWARDS[Math.min(race.rank - 1, RACE_REWARDS.length - 1)] || 100;
  race.rewardBonus = race.newRecord ? RECORD_BONUS : 0;
  race.reward = race.rewardBase + race.rewardBonus;
  save.credits += race.reward;
  saveData();
  showMessage('ФИНИШ', `ВРЕМЯ ${formatTime(race.totalTime)}`, 'gold', 2.4);
  audio.finish();
  audio.setEngine(0, 0, false);
  dom.wrongway.classList.add('hidden');
  document.body.classList.remove('racing');
}

function checkGates(prevPos) {
  const g = gates[race.nextGate];
  const prevRel = dot(sub(prevPos, g.center), g.tan);
  const currRel = dot(sub(player.pos, g.center), g.tan);
  if (!(prevRel < 0 && currRel >= 0)) return;
  const t = -prevRel / (currRel - prevRel || 1);
  const hit = lerpV(prevPos, player.pos, clamp(t, 0, 1));
  const rel = sub(hit, g.center);
  const radial = Math.hypot(dot(rel, g.right), dot(rel, g.up));
  if (radial <= g.radius * 1.04) {
    passGate(g, radial);
  } else if (radial < g.radius * 3.2 && game.msgTimer <= 0) {
    showMessage('МИМО', 'ВЕРНИСЬ В ЦЕНТР ВОРОТ', 'magenta', 1.0);
    audio.tone(180, 0.18, 'sawtooth', 0.035, -60);
  }
}

function updatePlayer(dt) {
  const prev = player.pos;
  const keySteer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  // Инвертированная вертикаль: вниз — нос вверх, вверх — нос вниз (как в авиасимуляторах).
  const keyClimb = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const steer = clamp(keySteer + touch.x, -1, 1);
  const climb = clamp(keyClimb - touch.y, -1, 1);
  const wantBoost = (keys.ShiftLeft || keys.ShiftRight || touch.boost) && player.energy > 0.5;
  const brake = keys.Space || touch.brake;

  const stats = playerStats();
  player.steer = damp(player.steer, steer, 9, dt);
  player.yaw += player.steer * stats.turnRate * dt * (0.9 + clamp(player.speed / stats.maxSpeed, 0, 1) * 0.12);
  if (Math.abs(climb) > 0.05) player.pitch += climb * stats.pitchRate * dt;
  else player.pitch *= Math.exp(-2.25 * dt);
  player.pitch = clamp(player.pitch, -0.76, 0.82);

  const boosting = wantBoost && !brake;
  // Ветер: медленный дрейф направления + снос вбок; сильнее при малой скорости.
  // Формула совпадает с показанием панели телеметрии (ВЕТЕР).
  const windAngle = Math.sin(game.time * 0.7) * 1.5 + Math.sin(game.time * 0.23 + 1.7) * 0.8;
  const wind = 2.4 + Math.sin(game.time * 0.7) * 1.5 + Math.sin(game.time * 0.23 + 1.7) * 0.8;
  const windStrength = 3.4 - clamp(player.speed / stats.maxSpeed, 0, 1) * 1.8;
  player.yaw += Math.sin(windAngle) * windStrength * 0.012 * dt;
  const windDrift = Math.cos(windAngle) * windStrength * 0.06;
  player.pos = addScaled(player.pos, V(Math.cos(player.yaw), 0, Math.sin(player.yaw)), windDrift * dt);

  let targetSpeed = stats.maxSpeed;
  if (boosting) targetSpeed = stats.boostSpeed;
  if (brake) targetSpeed = 23;
  const rate = targetSpeed > player.speed ? 19 : 36;
  player.speed = clamp(player.speed + clamp(targetSpeed - player.speed, -rate * dt, rate * dt * 1.2), 0, stats.boostSpeed + 10);

  if (boosting) {
    player.energy = Math.max(0, player.energy - stats.boostDrain * dt);
    player.boosting = damp(player.boosting, 1, 9, dt);
  } else {
    player.energy = Math.min(100, player.energy + (brake ? 13 : 8) * dt);
    player.boosting = damp(player.boosting, 0, 6, dt);
  }
  player.braking = damp(player.braking, brake ? 1 : 0, 8, dt);
  player.roll = damp(player.roll, -player.steer * 0.42, 7, dt);
  player.rotor += dt * (9 + player.speed * 0.28);

  const fwd = dirFromYawPitch(player.yaw, player.pitch);
  player.pos = addScaled(player.pos, fwd, player.speed * dt);

  // Столкновение с башнями (только вне коридора трассы)
  if (game.collisionCooldown <= 0) {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (Math.abs(player.pos.x - b.x) < b.w * 0.5 + 1.1 && Math.abs(player.pos.z - b.z) < b.d * 0.5 + 1.1 && player.pos.y < b.h + 1.1) {
        player.pos.x = prev.x; player.pos.z = prev.z;
        player.speed *= stats.crashKeep;
        player.pitch = 0.22;
        game.collisionCooldown = stats.crashCooldown;
        game.trauma = 0.9;
        spawnParticles(V(player.pos.x, player.pos.y, player.pos.z), 22, COLORS.orange, 9, 0.6, 0.8, { gravity: 8 });
        showMessage('СТОЛКНОВЕНИЕ', 'ОБЛЕТАЙ БАШНИ', 'magenta', 1.1);
        audio.crash();
        flashScreen('hit');
        break;
      }
    }
  }

  // Земля и потолок
  if (player.pos.y < 3.3) {
    player.pos.y = 3.3;
    player.pitch = Math.max(player.pitch, 0.18);
    player.speed *= stats.groundKeep;
    player.energy = Math.max(0, player.energy - stats.groundEnergy);
    if (game.groundCooldown <= 0) {
      game.groundCooldown = stats.groundCooldown;
      game.trauma = 0.95;
      spawnParticles(V(player.pos.x, 2.2, player.pos.z), 24, COLORS.orange, 9, 0.65, 0.9, { gravity: 10 });
      showMessage('ЖЁСТКАЯ ПОСАДКА', 'ДЕРЖИ ВЫСОТУ', 'magenta', 1.1);
      audio.crash();
      flashScreen('hit');
    }
  }
  if (player.pos.y > 94) {
    player.pos.y = 94;
    player.pitch = Math.min(player.pitch, 0);
    player.speed *= 0.97;
  }

  checkGates(prev);
  if (race.finished) return;

  const nr = nearestTrack(player.pos, player.trackIndex);
  player.trackIndex = nr.index;
  player.trackDist = nr.dist;

  // Положение в гонке
  const pp = (race.lap - 1) * track.length + player.trackDist;
  let ahead = 0;
  for (const ai of ais) {
    const ap = (ai.lap - 1) * track.length + ai.dist;
    if (ai.finished || ap > pp) ahead++;
  }
  race.rank = 1 + ahead;

  // Направление по трассе
  const frame = track.samples[player.trackIndex];
  const hf = dirFromYawPitch(player.yaw, 0);
  const along = hf.x * frame.tan.x + hf.z * frame.tan.z;
  if (along < -0.25) game.wrongTimer += dt; else game.wrongTimer = 0;
  game.wrong = game.wrongTimer > 0.85;
  dom.wrongway.classList.toggle('hidden', !game.wrong);

  // След ускорителя
  if (player.boosting > 0.18 && Math.random() < dt * 46) {
    const tail = addScaled(addScaled(player.pos, fwd, -1.25), WORLD_UP, -0.02);
    const fx = THEME.fx || [COLORS.magenta, COLORS.cyan];
    spawnParticles(tail, 1, Math.random() < 0.5 ? fx[0] : fx[1], 2.5, 0.42, 0.55, {
      bias: mul(fwd, -7), drag: 2.2,
    });
  }

  audio.setEngine(clamp(player.speed / stats.boostSpeed, 0, 1), player.boosting, true);
}

function updateAIs(dt) {
  const playerProgress = (race.lap - 1) * track.length + player.trackDist;
  const def = currentMap;
  for (const ai of ais) {
    const rv = ai.rival;
    const aiProgress = (ai.lap - 1) * track.length + ai.dist;
    const gap = playerProgress - aiProgress;
    const idx = Math.floor((ai.dist / track.length) * track.N) % track.N;
    const load = track.load[(idx + track.N) % track.N];
    const mod = (def.rivals && def.rivals[rv.id]) || 1;
    const top = rv.top * mod * (def.aiScale || 1);
    // Характер пилота: VEX жмёт на прямых, но теряет в виражах; NOVA почти не сбрасывает
    // скорость в поворотах; KITE ровно силён везде и меньше зависит от случайного ритма.
    let target = top * (1 - (1 - rv.grip) * load);
    if (!ai.finished) {
      target += Math.sin(game.time * 0.85 + ai.phase) * (rv.id === 'kite' ? 0.55 : 0.95);
      target += clamp(gap / track.length, -0.55, 0.55) * 5.5;
      target = Math.max(target, 26);
    } else {
      target = 26;
    }
    ai.speed = damp(ai.speed, target, 1.45, dt);
    ai.dist += ai.speed * dt;
    if (ai.dist >= track.length) {
      ai.dist -= track.length;
      ai.lap++;
      if (ai.lap > race.laps && !ai.finished) {
        ai.finished = true;
        ai.finishTime = race.time;
      }
    }
    ai.boosting = damp(ai.boosting, (!ai.finished && load < 0.14 && ai.speed > top * 0.8) ? 0.75 : 0, 3, dt);
    ai.rotor += dt * (8 + ai.speed * 0.24);
    placeAI(ai, dt, false);
    if (ai.boosting > 0.25 && Math.random() < dt * 12) {
      const b = droneBasis(ai);
      spawnParticles(addScaled(ai.pos, b.fwd, -1.2), 1, ai.color, 2, 0.4, 0.55, { bias: mul(b.fwd, -6) });
    }
  }
}

function updateCamera(dt) {
  if (game.state === 'menu') {
    const center = gates[0].center;
    const angle = game.time * 0.16;
    const desired = add(center, V(Math.sin(angle) * 31, 10 + Math.sin(angle * 0.7) * 2.5, Math.cos(angle) * 31));
    cam.pos = dampV(cam.pos, desired, 2.2, dt);
    cam.look = dampV(cam.look, add(center, V(0, 2, 0)), 2.8, dt);
    cam.roll = damp(cam.roll, Math.sin(angle * 0.8) * 0.025, 2, dt);
    cam.fov = damp(cam.fov, 62, 2, dt);
  } else if (game.state === 'finished') {
    const center = player.pos;
    const angle = game.time * 0.3;
    const desired = add(center, V(Math.sin(angle) * 18, 6.5, Math.cos(angle) * 18));
    cam.pos = dampV(cam.pos, desired, 2.8, dt);
    cam.look = dampV(cam.look, add(center, V(0, 1.2, 0)), 4, dt);
    cam.roll = damp(cam.roll, 0, 2, dt);
    cam.fov = damp(cam.fov, 64, 2, dt);
  } else if (game.state === 'racing' || game.state === 'countdown' || game.state === 'paused') {
    const fwd = dirFromYawPitch(player.yaw, player.pitch);
    const speedNorm = clamp(player.speed / 86, 0, 1);
    // На мобильных камера ближе: дрон крупнее в кадре
    const mobile = matchMedia('(pointer: coarse)').matches;
    const camScale = mobile ? 0.72 : 1;
    const dist = (15.5 + speedNorm * 1.7 + player.boosting * 2.3) * camScale;
    const desired = add(addScaled(player.pos, fwd, -dist), mul(WORLD_UP, (5.5 + speedNorm * 0.35) * camScale));
    desired.y = Math.max(desired.y, 2.5);
    cam.pos = dampV(cam.pos, desired, 6.5, dt);
    const look = add(addScaled(player.pos, fwd, 12), mul(WORLD_UP, 1.25));
    cam.look = dampV(cam.look, look, 9, dt);
    cam.roll = damp(cam.roll, -player.steer * 0.1 - player.boosting * 0.012, 5, dt);
    cam.fov = damp(cam.fov, (68 + speedNorm * 4.5 + player.boosting * 5.5) * (mobile ? 0.86 : 1), 4, dt);

    game.trauma = Math.max(0, game.trauma - dt * 2.1);
    if (!reduceMotion && game.trauma > 0.01) {
      const t = game.trauma * game.trauma;
      const ox = (Math.random() * 2 - 1) * t * 1.6;
      const oy = (Math.random() * 2 - 1) * t * 1.2;
      cam.pos.x += ox; cam.pos.y += oy;
      cam.look.x += ox * 0.35; cam.look.y += oy * 0.35;
    }
  }
  updateCameraBasis();
}

function updateCountdown(dt) {
  game.countdown -= dt;
  const n = Math.ceil(game.countdown);
  if (n > 0 && n <= 3 && n !== game.countShown) {
    game.countShown = n;
    showCountdown(String(n));
    audio.count(n);
  }
  if (game.countdown <= 0.55 && !game.goShown) {
    game.goShown = true;
    showCountdown('ВПЕРЁД!', true);
    audio.go();
    flashScreen('gate');
  }
  if (game.countdown <= 0) {
    game.state = 'racing';
    race.time = 0;
    race.lapStart = 0;
    game.countShown = -1;
    dom.countdown.textContent = '';
    audio.setEngine(0, 0, true);
  }
}

function update(dt) {
  if (game.state === 'paused') return;
  game.time += dt;
  updateMessage(dt);
  updateParticles(dt);
  if (game.respawnCooldown > 0) game.respawnCooldown -= dt;
  if (game.groundCooldown > 0) game.groundCooldown -= dt;
  if (game.collisionCooldown > 0) game.collisionCooldown -= dt;

  if (game.state === 'menu') {
    player.rotor += dt * 5;
    for (const ai of ais) { ai.rotor += dt * 5; placeAI(ai, dt, true); }
    updateCamera(dt);
    return;
  }

  if (game.state === 'countdown') {
    player.rotor += dt * 6;
    for (const ai of ais) { ai.rotor += dt * 6; placeAI(ai, dt, true); }
    updateCountdown(dt);
    updateCamera(dt);
    updateHUD();
    drawMinimap();
    return;
  }

  if (game.state === 'racing') {
    race.time += dt;
    updatePlayer(dt);
    updateAIs(dt);
    updateCamera(dt);
    updateHUD();
    drawMinimap();
    return;
  }

  if (game.state === 'finished') {
    updateCamera(dt);
    updateHUD();
    drawMinimap();
    if (game.finishTimer > 0) {
      game.finishTimer -= dt;
      if (game.finishTimer <= 0) {
        game.finishTimer = -1;
        showResults();
      }
    }
    return;
  }
}

/* ==========================================================================
   ВВОД И ЗАПУСК
   ========================================================================== */

function codeFromKey(key) {
  if (!key) return '';
  if (key === ' ' || key === 'Spacebar') return 'Space';
  if (key === 'Esc') return 'Escape';
  if (key === 'Shift') return 'ShiftLeft';
  if (key.length === 1) {
    const u = key.toUpperCase();
    if (u >= 'A' && u <= 'Z') return 'Key' + u;
    if (u >= '0' && u <= '9') return 'Digit' + u;
  }
  return key;
}

window.addEventListener('keydown', (e) => {
  const c = e.code || codeFromKey(e.key);
  if (c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'Space') e.preventDefault();
  keys[c] = true;
  if (e.repeat) return;
  if (c === 'KeyM') {
    audio.init(); audio.resume(); audio.toggle();
    return;
  }
  if (c === 'Escape' || c === 'KeyP') {
    if (game.state === 'racing' || game.state === 'countdown') pauseGame();
    else if (game.state === 'paused') resumeGame();
    return;
  }
  if (c === 'KeyR' && game.state === 'racing') { respawnPlayer(); return; }
  if (c === 'Enter') {
    if (game.state === 'menu') { e.preventDefault(); startRace(); }
    else if (game.state === 'paused') { e.preventDefault(); resumeGame(); }
    else if (game.state === 'finished' && !dom.resultScreen.classList.contains('hidden')) { e.preventDefault(); startRace(); }
  }
});
window.addEventListener('keyup', (e) => { keys[e.code || codeFromKey(e.key)] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  touch.x = touch.y = 0; touch.boost = touch.brake = false;
  if (game.state === 'racing' || game.state === 'countdown') pauseGame();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (game.state === 'racing' || game.state === 'countdown')) pauseGame();
});

dom.mapCards.addEventListener('click', (e) => {
  const card = e.target.closest ? e.target.closest('.map-card') : null;
  if (card && card.dataset.map) selectMap(card.dataset.map);
});
dom.upgradeList.addEventListener('click', (e) => {
  const btn = e.target.closest ? e.target.closest('.up-btn[data-up]') : null;
  if (btn) buyUpgrade(btn.dataset.up);
});

// Клик по любой кнопке даёт короткий звук интерфейса
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  const isButton = t.closest && t.closest('button');
  const isCard = t.closest && t.closest('.map-card');
  if (!isButton && !isCard) return;
  audio.click();
}, true);
$('startBtn').addEventListener('click', startRace);
$('againBtn').addEventListener('click', startRace);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRace);
$('pauseMenuBtn').addEventListener('click', showMenu);
$('menuBtn').addEventListener('click', showMenu);
dom.hudMenuBtn.addEventListener('click', () => { audio.init(); audio.resume(); pauseGame(); });

// Кнопки звука и полного экрана
function updateSoundUI() {
  dom.soundBtn.textContent = `ЗВУК: ${audio.enabled ? 'ВКЛ' : 'ВЫКЛ'}`;
}
dom.soundBtn.addEventListener('click', () => { audio.init(); audio.resume(); audio.toggle(); audio.click(); });
function toggleFullscreen() {
  audio.init(); audio.resume(); audio.ui();
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
}
dom.fullscreenBtn.addEventListener('click', toggleFullscreen);
dom.hudFullscreenBtn.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  dom.fullscreenBtn.textContent = on ? 'ЭКРАН: ПОЛНЫЙ' : 'ЭКРАН: ОБЫЧНЫЙ';
  dom.hudFullscreenBtn.setAttribute('aria-label', on ? 'Выйти из полного экрана' : 'Полный экран');
  dom.hudFullscreenBtn.title = on ? 'Выйти из полного экрана' : 'Полный экран';
});

// Виртуальный стик для сенсорных экранов
const STICK_DEAD = 0.05;   // мёртвая зона: дрожание пальца не даёт шума
const STICK_GAIN = 1.7;    // усиление: короткие движения дают полный отклик
function setStickFromEvent(e) {
  const rect = dom.touchStick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  let dx = (e.clientX - cx) / (rect.width / 2);
  let dy = (e.clientY - cy) / (rect.height / 2);
  let mag = Math.hypot(dx, dy);
  if (mag > 1) { dx /= mag; dy /= mag; mag = 1; }
  const norm = mag <= STICK_DEAD ? 0 : Math.min(1, (mag - STICK_DEAD) / (1 - STICK_DEAD));
  const curve = Math.pow(norm, 0.7); // подъём кривой: быстрый отклик на малом ходе
  touch.x = clamp(dx * curve * STICK_GAIN, -1, 1);
  touch.y = clamp(dy * curve * STICK_GAIN, -1, 1);
  const knob = dom.touchStick.firstElementChild;
  if (knob) knob.style.transform = `translate(${dx * 30}px, ${dy * 30}px)`;
}
dom.touchStick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touch.stickId = e.pointerId;
  dom.touchStick.setPointerCapture(e.pointerId);
  setStickFromEvent(e);
});
dom.touchStick.addEventListener('pointermove', (e) => {
  if (touch.stickId !== e.pointerId) return;
  e.preventDefault();
  setStickFromEvent(e);
});
function releaseStick(e) {
  if (touch.stickId !== e.pointerId) return;
  touch.stickId = null; touch.x = 0; touch.y = 0;
  const knob = dom.touchStick.firstElementChild;
  if (knob) knob.style.transform = 'translate(0px, 0px)';
}
dom.touchStick.addEventListener('pointerup', releaseStick);
dom.touchStick.addEventListener('pointercancel', releaseStick);
dom.touchBoost.addEventListener('pointerdown', (e) => { e.preventDefault(); touch.boost = true; });
dom.touchBoost.addEventListener('pointerup', () => { touch.boost = false; });
dom.touchBoost.addEventListener('pointercancel', () => { touch.boost = false; });
dom.touchBrake.addEventListener('pointerdown', (e) => { e.preventDefault(); touch.brake = true; });
dom.touchBrake.addEventListener('pointerup', () => { touch.brake = false; });
dom.touchBrake.addEventListener('pointercancel', () => { touch.brake = false; });

window.addEventListener('resize', () => { resize(); });

function loop(ts) {
  if (!game.lastTs) game.lastTs = ts;
  let dt = (ts - game.lastTs) / 1000;
  game.lastTs = ts;
  dt = clamp(dt, 0, 0.05);
  update(dt);
  renderScene();
  requestAnimationFrame(loop);
}

/* ==========================================================================
   ПРЕЛОАДЕР
   ========================================================================== */

const preloadEl = $('preload'), preloadFill = $('preloadFill'), preloadPct = $('preloadPct'), preloadStatus = $('preloadStatus');
const PRELOAD_STEPS = [
  [12, 'ИНИЦИАЛИЗАЦИЯ'],
  [34, 'ГЕНЕРАЦИЯ ТРАСС'],
  [58, 'СБОРКА ДРОНОВ'],
  [82, 'КАЛИБРОВКА СИСТЕМ'],
  [100, 'ГОТОВО'],
];

function preloadSet(step) {
  const [pct, label] = PRELOAD_STEPS[step];
  preloadFill.style.width = pct + '%';
  preloadPct.textContent = pct + '%';
  preloadStatus.textContent = label;
}

function preloadFinish() {
  preloadSet(PRELOAD_STEPS.length - 1);
  setTimeout(() => {
    preloadEl.classList.add('done');
    setTimeout(() => preloadEl.remove(), 700);
  }, 260);
}

function runPreload(done) {
  let step = 0;
  preloadSet(0);
  const next = () => {
    step++;
    if (step >= PRELOAD_STEPS.length - 1) { done(); return; }
    preloadSet(step);
    requestAnimationFrame(() => setTimeout(next, 120));
  };
  requestAnimationFrame(() => setTimeout(next, 140));
}

function init() {
  audio.enabled = save.sound !== false;
  resize();
  updateSoundUI();
  runPreload(() => {
    buildMapCards();
    loadMap(save.map || 'kyoto');
    showMenu();
    requestAnimationFrame(loop);
    preloadFinish();
  });
}
init();

