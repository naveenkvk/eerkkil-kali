import './style.css';
import { GameAudio } from './audio';
import { crossingsFor, distanceToStick, type Pt } from './game/geometry';
import { evaluateDrag, FOUL_THRESHOLD, type DragEvaluation } from './game/extraction';
import { generatePile } from './game/generator';
import type { Mode, Stick } from './game/types';

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <div>
      <h1>Eerkkil Kali <span class="ml" lang="ml">ഈർക്കിൽ കളി</span></h1>
      <p class="tagline">Raaniyum Makkalum — slide each eerkkil free. Move another and… anangi!</p>
    </div>
    <div style="display:flex;gap:6px">
      <button class="icon-btn" id="helpBtn" aria-label="How to play">?</button>
      <button class="icon-btn" id="muteBtn" aria-pressed="false">Sound on</button>
    </div>
  </header>
  <div class="modes" role="group" aria-label="Game mode">
    <button id="modeClassic" aria-pressed="true">Classic 300</button>
    <button id="modeChildhood" aria-pressed="false">Childhood 1+10</button>
  </div>
  <div class="scorebar">
    <div class="stat"><span class="label" id="scoreLabel">Score</span><span class="value" id="scoreVal">0 <small>/ 300</small></span></div>
    <div class="stat"><span class="label">Taken</span><span class="value" id="takenVal">0 <small>/ 13</small></span></div>
    <div class="stat"><span class="label">Best</span><span class="value" id="bestVal">—</span></div>
  </div>
  <div class="board-wrap">
    <canvas id="board" tabindex="0" role="img" aria-label="Pile of eerkkil sticks. Tap a stick to select it, then drag along its length to slide it free."></canvas>
    <div class="banner" id="banner" role="alertdialog" aria-labelledby="bannerTitle">
      <h2 id="bannerTitle"></h2>
      <p id="bannerText"></p>
      <div class="row">
        <button id="retryBtn">Retry same pile</button>
        <button id="newTossBtn" class="secondary">New toss</button>
      </div>
    </div>
  </div>
  <div class="pressure" id="pressure" role="meter" aria-label="Pressure on crossing sticks" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="pressureFill"></div></div>
  <p class="hint" id="hint">Tap a stick to select it, then drag an end along its length.</p>
  <div class="controls">
    <button id="cycleBtn">Next stick</button>
    <button id="pryBtn" disabled>Pry</button>
    <button id="stepBackBtn" disabled>Slide ◀</button>
    <button id="stepFwdBtn" disabled>Slide ▶</button>
    <button id="cancelBtn" disabled>Cancel</button>
  </div>
  <div class="controls">
    <button id="tossBtn">New toss</button>
    <button id="retryBtn2">Retry same pile</button>
    <button id="endBtn">End turn</button>
  </div>
  <p class="legend">
    <span><b>Queen</b> longest, 2 bands · 100</span>
    <span><b>Medium</b> 1 band · 50</span>
    <span><b>Small</b> plain · 10</span>
  </p>
  <div class="sr-only" aria-live="polite" id="live"></div>
  <div class="overlay" id="tutorial">
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="tutorialTitle">
      <h2 id="tutorialTitle">How to play</h2>
      <ol>
        <li><b>Tap</b> an eerkkil to select it. Use <b>Next stick</b> when sticks overlap.</li>
        <li><b>Drag an end along its length</b> to slide it out of the pile. Direction matters — crossings should slip off the trailing end.</li>
        <li>Watch the <b>pressure bar</b>: if a crossing stick moves too far — <b>anangi!</b> — the turn ends. Drag back to cancel safely.</li>
        <li>After your first take, <b>Pry</b> lifts you over one crossing with a taken stick.</li>
        <li><b>Keyboard:</b> focus the board, then <b>N</b> next stick, <b>←/→</b> slide along the stick, <b>P</b> pry, <b>Esc</b> cancel.</li>
      </ol>
      <div class="row">
        <button id="tutorialStart">Start playing</button>
        <button id="tutorialSkip" class="secondary">Skip</button>
      </div>
    </div>
  </div>
`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');
const ctx = canvas.getContext('2d')!;
const hint = $('hint');
const live = $('live');
const banner = $('banner');
const audio = new GameAudio();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface GameState {
  mode: Mode;
  seed: string;
  sticks: Stick[];
  selectedId: number | null;
  score: number;
  takenCount: number;
  gameOver: boolean;
  foulId: number | null;
  pryArmed: boolean;
  dragDir: 1 | -1;
  dragProgress: number;
  evaluation: DragEvaluation | null;
  scatterStart: number;
}

let state: GameState;
let pointer: { id: number; start: Pt; dragging: boolean } | null = null;
let lastTap: Pt | null = null;
let warnedThisDrag = false;

function bestKey(mode: Mode): string {
  return `eerkkil-best-${mode}`;
}
function getBest(mode: Mode): number | null {
  const v = localStorage.getItem(bestKey(mode));
  return v === null ? null : Number(v);
}
function recordBest(): void {
  const best = getBest(state.mode);
  if (best === null || state.score > best) localStorage.setItem(bestKey(state.mode), String(state.score));
}

function newGame(mode: Mode, seed: string): void {
  const pile = generatePile(mode, seed);
  state = {
    mode,
    seed,
    sticks: pile.sticks,
    selectedId: null,
    score: 0,
    takenCount: 0,
    gameOver: false,
    foulId: null,
    pryArmed: false,
    dragDir: 1,
    dragProgress: 0,
    evaluation: null,
    scatterStart: performance.now(),
  };
  banner.classList.remove('show');
  $('modeClassic').setAttribute('aria-pressed', String(mode === 'classic'));
  $('modeChildhood').setAttribute('aria-pressed', String(mode === 'childhood'));
  $('scoreLabel').textContent = mode === 'classic' ? 'Score' : 'Cleared';
  setHint(
    mode === 'classic'
      ? 'The queen is under the pile. Tap a stick, then drag an end along its length.'
      : 'Clear the 10 tossed eerkkils without moving the base stick.',
  );
  audio.scatter(state.sticks.length);
  syncUi();
  requestAnimationFrame(draw);
}

function selected(): Stick | null {
  return state.sticks.find((s) => s.id === state.selectedId && !s.taken) ?? null;
}

function collectibleTotal(): number {
  return state.sticks.filter((s) => s.kind !== 'base').length;
}

function setHint(text: string): void {
  hint.textContent = text;
}
function announce(text: string): void {
  live.textContent = text;
}

function describe(stick: Stick): string {
  const name =
    stick.kind === 'queen'
      ? 'Queen (Raaniyum Makkalum)'
      : stick.kind === 'medium'
        ? 'Medium stick'
        : stick.kind === 'base'
          ? 'Base stick'
          : 'Small stick';
  const crossings = crossingsFor(stick, state.sticks);
  const above = crossings.filter((c) => c.otherAbove).length;
  const pts = state.mode === 'classic' ? ` · ${stick.points} pts` : '';
  return `${name}${pts} · ${crossings.length} crossing${crossings.length === 1 ? '' : 's'} (${above} on top). Drag an end along its length.`;
}

function syncUi(): void {
  const total = state.mode === 'classic' ? 300 : 10;
  $('scoreVal').innerHTML = `${state.score} <small>/ ${total}</small>`;
  $('takenVal').innerHTML = `${state.takenCount} <small>/ ${collectibleTotal()}</small>`;
  const best = getBest(state.mode);
  $('bestVal').textContent = best === null ? '—' : String(best);
  const sel = selected();
  ($('pryBtn') as HTMLButtonElement).disabled = !(sel && state.takenCount > 0 && !state.gameOver);
  $('pryBtn').classList.toggle('armed', state.pryArmed);
  $('pryBtn').textContent = state.pryArmed ? 'Pry armed' : 'Pry';
  ($('stepBackBtn') as HTMLButtonElement).disabled = !sel || state.gameOver;
  ($('stepFwdBtn') as HTMLButtonElement).disabled = !sel || state.gameOver;
  ($('cancelBtn') as HTMLButtonElement).disabled = state.gameOver || state.dragProgress <= 0;
  ($('cycleBtn') as HTMLButtonElement).disabled = state.gameOver;
  const pressure = state.evaluation
    ? Math.min(1, state.evaluation.maxDisplacement / FOUL_THRESHOLD)
    : 0;
  $('pressureFill').style.width = `${pressure * 100}%`;
  $('pressure').setAttribute('aria-valuenow', String(Math.round(pressure * 100)));
  $('pressure').classList.toggle('hot', pressure > 0.65);
}

function endTurn(title: string, text: string): void {
  state.gameOver = true;
  recordBest();
  $('bannerTitle').textContent = title;
  $('bannerText').textContent = text;
  banner.classList.add('show');
  setHint('Turn over — retry the same pile or take a new toss.');
  announce(`${title} ${text}`);
  $('retryBtn').focus({ preventScroll: true });
  syncUi();
  draw();
}

function collect(stick: Stick): void {
  stick.taken = true;
  state.takenCount++;
  state.score += state.mode === 'classic' ? stick.points : 1;
  state.selectedId = null;
  state.dragProgress = 0;
  state.evaluation = null;
  state.pryArmed = false;
  audio.collect();
  announce(
    state.mode === 'classic'
      ? `Took the ${stick.kind} stick for ${stick.points} points. Score ${state.score}.`
      : `Cleared ${state.score} of 10.`,
  );
  if (state.takenCount >= collectibleTotal()) {
    endTurn(
      state.mode === 'classic' ? 'Perfect — 300! 🎉' : 'All 10 cleared! 🎉',
      state.mode === 'classic'
        ? 'The queen and all her children, without a single anangi.'
        : 'Every tossed eerkkil cleared and the base never moved.',
    );
    return;
  }
  setHint('Clean take. Pick the next one.');
  syncUi();
  draw();
}

function foul(stick: Stick, ev: DragEvaluation): void {
  state.foulId = ev.foulId;
  state.evaluation = ev;
  audio.foul();
  const moved = state.sticks.find((s) => s.id === ev.foulId);
  const what = moved?.kind === 'base' ? 'the base stick' : `a ${moved?.kind ?? ''} stick`;
  endTurn(
    'Anangi! — that stick moved',
    `Sliding the ${stick.kind} stick dragged ${what} with it. Banked: ${
      state.mode === 'classic' ? `${state.score} points` : `${state.score} cleared`
    }. Retry the same pile or take a new toss.`,
  );
}

/** Apply a drag/step progress; returns true if the attempt resolved (collect/foul). */
function applyProgress(dir: 1 | -1, progress: number): boolean {
  const stick = selected();
  if (!stick || state.gameOver) return false;
  if (dir !== state.dragDir && state.dragProgress > 0 && progress > 0) {
    // Changing direction restarts the slide from rest.
    progress = Math.max(0, progress - state.dragProgress);
  }
  state.dragDir = dir;
  state.dragProgress = progress;
  const ev = evaluateDrag(stick, state.sticks, dir, progress, state.pryArmed);
  state.evaluation = ev;
  const pressure = ev.maxDisplacement / FOUL_THRESHOLD;
  if (pressure > 0.55 && !warnedThisDrag) {
    warnedThisDrag = true;
    audio.warn();
    setHint('Careful — a crossing stick is starting to move. Drag back to cancel.');
    announce('Careful — a crossing stick is starting to move. Drag back to cancel.');
  }
  if (ev.foulId !== null) {
    foul(stick, ev);
    return true;
  }
  if (ev.clear) {
    collect(stick);
    return true;
  }
  syncUi();
  draw();
  return false;
}

function cancelDrag(): void {
  if (state.gameOver) return; // foul state is frozen; Cancel must not clear it
  state.dragProgress = 0;
  state.evaluation = null;
  warnedThisDrag = false;
  const sel = selected();
  if (sel) setHint(describe(sel));
  syncUi();
  draw();
}

// ---------- Rendering ----------

function resize(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.width * dpr);
  draw();
}

function stickPath(s: Stick, cx: number, cy: number, angle: number, scale: number): void {
  const widths: Record<Stick['kind'], number> = { small: 1.15, medium: 1.62, queen: 1.85, base: 1.5 };
  const w = widths[s.kind] * scale;
  const half = (s.length / 2) * scale;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const px = -uy;
  const py = ux;
  const x = cx * scale;
  const y = cy * scale;
  // Tapered: thick butt at -end, thin tip at +end (coconut midrib).
  ctx.beginPath();
  ctx.moveTo(x - ux * half + px * (w / 2), y - uy * half + py * (w / 2));
  ctx.lineTo(x + ux * half + px * (w * 0.16), y + uy * half + py * (w * 0.16));
  ctx.lineTo(x + ux * half - px * (w * 0.16), y + uy * half - py * (w * 0.16));
  ctx.lineTo(x - ux * half - px * (w / 2), y - uy * half - py * (w / 2));
  ctx.closePath();
}

function drawStick(s: Stick, scale: number, scatterT: number): void {
  const sel = selected();
  let cx = s.cx;
  let cy = s.cy;
  let angle = s.angle;
  if (scatterT < 1) {
    const e = 1 - Math.pow(1 - scatterT, 3);
    cx = 50 + (s.cx - 50) * e;
    cy = 50 + (s.cy - 50) * e;
    angle = s.angle + (1 - e) * 0.9 * (s.id % 2 === 0 ? 1 : -1);
  }
  // Drag offset for the selected stick; wobble offset for crossing sticks.
  if (sel && s.id === sel.id && state.dragProgress > 0) {
    cx += Math.cos(s.angle) * state.dragDir * state.dragProgress;
    cy += Math.sin(s.angle) * state.dragDir * state.dragProgress;
  } else if (sel && state.evaluation) {
    const disp = state.evaluation.displacements.get(s.id) ?? 0;
    if (disp > 0) {
      const shift = disp * 0.55;
      cx += Math.cos(sel.angle) * state.dragDir * shift;
      cy += Math.sin(sel.angle) * state.dragDir * shift;
    }
  }

  // Shadow scaled by layer height sells over/under.
  ctx.save();
  ctx.translate((0.5 + s.z * 0.07) * scale, (0.7 + s.z * 0.09) * scale);
  stickPath(s, cx, cy, angle, scale);
  ctx.fillStyle = 'rgba(20,8,4,0.38)';
  ctx.fill();
  ctx.restore();

  stickPath(s, cx, cy, angle, scale);
  const grad = ctx.createLinearGradient(
    (cx - Math.cos(angle) * s.length * 0.5) * scale,
    (cy - Math.sin(angle) * s.length * 0.5) * scale,
    (cx + Math.cos(angle) * s.length * 0.5) * scale,
    (cy + Math.sin(angle) * s.length * 0.5) * scale,
  );
  if (s.kind === 'queen') {
    grad.addColorStop(0, '#d9b877');
    grad.addColorStop(1, '#a9824a');
  } else if (s.kind === 'base') {
    grad.addColorStop(0, '#b08d57');
    grad.addColorStop(1, '#7d5f36');
  } else {
    grad.addColorStop(0, '#c9a96e');
    grad.addColorStop(1, '#8a6a3a');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,18,0.55)';
  ctx.lineWidth = Math.max(1, 0.14 * scale);
  ctx.stroke();

  // Sheen line along the midrib.
  ctx.beginPath();
  ctx.moveTo(
    (cx - Math.cos(angle) * s.length * 0.46) * scale,
    (cy - Math.sin(angle) * s.length * 0.46) * scale,
  );
  ctx.lineTo(
    (cx + Math.cos(angle) * s.length * 0.46) * scale,
    (cy + Math.sin(angle) * s.length * 0.46) * scale,
  );
  ctx.strokeStyle = 'rgba(255,244,214,0.5)';
  ctx.lineWidth = Math.max(1, 0.16 * scale);
  ctx.stroke();

  // Bands near the butt: medium 1, queen 2 — readable without color alone.
  const bands = s.kind === 'queen' ? 2 : s.kind === 'medium' ? 1 : 0;
  for (let i = 0; i < bands; i++) {
    const along = -s.length / 2 + 2.2 + i * 1.9;
    const bx = cx + Math.cos(angle) * along;
    const by = cy + Math.sin(angle) * along;
    const px = -Math.sin(angle);
    const py = Math.cos(angle);
    ctx.beginPath();
    ctx.moveTo((bx + px * 0.95) * scale, (by + py * 0.95) * scale);
    ctx.lineTo((bx - px * 0.95) * scale, (by - py * 0.95) * scale);
    ctx.strokeStyle = s.kind === 'queen' ? '#f2ede3' : '#4a3319';
    ctx.lineWidth = Math.max(1.5, 0.5 * scale);
    ctx.stroke();
  }

  const isFoul = state.foulId === s.id;
  const isSelected = sel?.id === s.id;
  if (isSelected || isFoul) {
    stickPath(s, cx, cy, angle, scale);
    ctx.strokeStyle = isFoul ? '#ff5a4d' : '#f2ede3';
    ctx.lineWidth = Math.max(2, 0.45 * scale);
    ctx.stroke();
    if (isSelected && !state.gameOver) {
      for (const end of [-1, 1]) {
        const ex = cx + Math.cos(angle) * end * (s.length / 2);
        const ey = cy + Math.sin(angle) * end * (s.length / 2);
        ctx.beginPath();
        ctx.arc(ex * scale, ey * scale, 1.15 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#c8a24a';
        ctx.fill();
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = Math.max(1, 0.18 * scale);
        ctx.stroke();
      }
    }
  }
}

function draw(): void {
  if (!state) return;
  const size = canvas.width;
  if (size === 0) return;
  const scale = size / 100;
  // Oxide-red polished verandah floor.
  const floor = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.75);
  floor.addColorStop(0, '#7a2e22');
  floor.addColorStop(1, '#4e1d15');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = Math.max(1, 0.25 * scale);
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo((size / 4) * i, 0);
    ctx.lineTo((size / 4) * i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, (size / 4) * i);
    ctx.lineTo(size, (size / 4) * i);
    ctx.stroke();
  }
  const scatterT = reducedMotion
    ? 1
    : Math.min(1, (performance.now() - state.scatterStart) / 650);
  const ordered = [...state.sticks].filter((s) => !s.taken).sort((a, b) => a.z - b.z);
  for (const s of ordered) drawStick(s, scale, scatterT);
  if (scatterT < 1) requestAnimationFrame(draw);
}

// ---------- Input ----------

function toWorld(ev: PointerEvent): Pt {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * 100,
    y: ((ev.clientY - rect.top) / rect.height) * 100,
  };
}

function candidatesAt(p: Pt): Stick[] {
  return state.sticks
    .filter((s) => !s.taken && s.kind !== 'base')
    .map((s) => ({ s, dist: distanceToStick(p, s).dist }))
    .filter((c) => c.dist < 5.5)
    .sort((a, b) => a.dist - a.s.z * 0.18 - (b.dist - b.s.z * 0.18))
    .map((c) => c.s);
}

function selectStick(stick: Stick): void {
  state.selectedId = stick.id;
  state.dragProgress = 0;
  state.evaluation = null;
  warnedThisDrag = false;
  audio.select();
  setHint(describe(stick));
  announce(describe(stick));
  syncUi();
  draw();
}

canvas.addEventListener('pointerdown', (ev) => {
  if (state.gameOver) return;
  const p = toWorld(ev);
  lastTap = p;
  const candidates = candidatesAt(p);
  const sel = selected();
  // Dragging the already-selected stick keeps it; otherwise pick the topmost near the tap.
  const target = sel && candidates.some((c) => c.id === sel.id) ? sel : candidates[0];
  if (!target) return;
  if (!sel || target.id !== sel.id) selectStick(target);
  pointer = { id: ev.pointerId, start: p, dragging: false };
  canvas.setPointerCapture(ev.pointerId);
});

canvas.addEventListener('pointermove', (ev) => {
  if (!pointer || ev.pointerId !== pointer.id || state.gameOver) return;
  const stick = selected();
  if (!stick) return;
  const p = toWorld(ev);
  const proj =
    (p.x - pointer.start.x) * Math.cos(stick.angle) +
    (p.y - pointer.start.y) * Math.sin(stick.angle);
  if (Math.abs(proj) < 1.2 && !pointer.dragging) return;
  pointer.dragging = true;
  const dir: 1 | -1 = proj >= 0 ? 1 : -1;
  const resolved = applyProgress(dir, Math.abs(proj));
  if (resolved) pointer = null;
});

function endPointer(ev: PointerEvent, cancelled: boolean): void {
  if (!pointer || ev.pointerId !== pointer.id) return;
  const wasDragging = pointer.dragging;
  pointer = null;
  // Releasing before clear/foul cancels the slide — no penalty.
  // pointercancel (OS interrupt) never penalizes either.
  if (wasDragging && !state.gameOver) {
    cancelDrag();
    if (!cancelled) setHint('Slide cancelled — the stick settles back. Drag further to take it.');
  }
}
canvas.addEventListener('pointerup', (ev) => endPointer(ev, false));
canvas.addEventListener('pointercancel', (ev) => endPointer(ev, true));

$('cycleBtn').addEventListener('click', () => {
  if (state.gameOver) return;
  const near = lastTap ? candidatesAt(lastTap) : [];
  const pool = near.length > 1 ? near : state.sticks.filter((s) => !s.taken && s.kind !== 'base').sort((a, b) => b.z - a.z);
  if (pool.length === 0) return;
  const idx = pool.findIndex((s) => s.id === state.selectedId);
  selectStick(pool[(idx + 1) % pool.length]);
});

$('pryBtn').addEventListener('click', () => {
  if (state.gameOver) return;
  state.pryArmed = !state.pryArmed;
  setHint(
    state.pryArmed
      ? 'Pry armed: a taken stick lifts this one over its worst crossing. Other crossings still count.'
      : 'Pry off.',
  );
  syncUi();
});

$('stepBackBtn').addEventListener('click', () => step(-1));
$('stepFwdBtn').addEventListener('click', () => step(1));
function step(dir: 1 | -1): void {
  if (!selected() || state.gameOver) return;
  // Fine steps once pressure builds, so one coarse step cannot jump from
  // warning straight past the foul threshold.
  const pressure = state.evaluation ? state.evaluation.maxDisplacement / FOUL_THRESHOLD : 0;
  const size = pressure > 0.5 ? 1.25 : 3;
  const next = state.dragDir === dir ? state.dragProgress + size : size;
  applyProgress(dir, next);
}
$('cancelBtn').addEventListener('click', cancelDrag);

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 9);
}
$('tossBtn').addEventListener('click', () => newGame(state.mode, randomSeed()));
$('newTossBtn').addEventListener('click', () => newGame(state.mode, randomSeed()));
$('retryBtn').addEventListener('click', () => newGame(state.mode, state.seed));
$('retryBtn2').addEventListener('click', () => newGame(state.mode, state.seed));
$('endBtn').addEventListener('click', () => {
  if (state.gameOver) return;
  endTurn(
    'Turn ended',
    state.mode === 'classic'
      ? `You bank ${state.score} of 300 points.`
      : `You cleared ${state.score} of 10.`,
  );
});
$('modeClassic').addEventListener('click', () => newGame('classic', randomSeed()));
$('modeChildhood').addEventListener('click', () => newGame('childhood', randomSeed()));

const muteBtn = $('muteBtn');
function syncMute(): void {
  muteBtn.textContent = audio.muted ? 'Sound off' : 'Sound on';
  muteBtn.setAttribute('aria-pressed', String(audio.muted));
}
audio.muted = localStorage.getItem('eerkkil-muted') === '1';
syncMute();
muteBtn.addEventListener('click', () => {
  audio.muted = !audio.muted;
  localStorage.setItem('eerkkil-muted', audio.muted ? '1' : '0');
  syncMute();
  if (!audio.muted) audio.select();
});

const tutorial = $('tutorial');
let tutorialInvoker: HTMLElement | null = null;
function openTutorial(invoker: HTMLElement | null): void {
  tutorialInvoker = invoker;
  tutorial.classList.add('show');
  $('tutorialStart').focus({ preventScroll: true });
}
function closeTutorial(focusBoard: boolean): void {
  tutorial.classList.remove('show');
  localStorage.setItem('eerkkil-tutorial-seen', '1');
  if (focusBoard) canvas.focus({ preventScroll: true });
  else if (tutorialInvoker) tutorialInvoker.focus({ preventScroll: true });
  tutorialInvoker = null;
}
$('tutorialStart').addEventListener('click', () => closeTutorial(true));
$('tutorialSkip').addEventListener('click', () => closeTutorial(false));
$('helpBtn').addEventListener('click', () => openTutorial($('helpBtn')));
tutorial.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    closeTutorial(false);
    ev.preventDefault();
  } else if (ev.key === 'Tab') {
    const focusables = [$('tutorialStart'), $('tutorialSkip')];
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    const next = ev.shiftKey
      ? focusables[(idx <= 0 ? focusables.length : idx) - 1]
      : focusables[(idx + 1) % focusables.length];
    next.focus({ preventScroll: true });
    ev.preventDefault();
  }
});
if (!localStorage.getItem('eerkkil-tutorial-seen')) openTutorial(null);

canvas.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowLeft') {
    step(-1);
    ev.preventDefault();
  } else if (ev.key === 'ArrowRight') {
    step(1);
    ev.preventDefault();
  } else if (ev.key === 'n' || ev.key === 'N' || ev.key === ']') {
    $('cycleBtn').click();
  } else if (ev.key === 'p' || ev.key === 'P') {
    if (!($('pryBtn') as HTMLButtonElement).disabled) $('pryBtn').click();
  } else if (ev.key === 'Escape') {
    cancelDrag();
  }
});

window.addEventListener('resize', resize);

const params = new URLSearchParams(location.search);
const initialMode: Mode = params.get('mode') === 'childhood' ? 'childhood' : 'classic';
newGame(initialMode, params.get('seed') ?? randomSeed());
resize();

// Small QA hook so automated browser checks can read game state.
(window as unknown as { __eerkkil: unknown }).__eerkkil = {
  state: () => ({
    mode: state.mode,
    seed: state.seed,
    score: state.score,
    takenCount: state.takenCount,
    gameOver: state.gameOver,
    selectedId: state.selectedId,
    sticks: state.sticks.map((s) => ({ ...s })),
  }),
};
