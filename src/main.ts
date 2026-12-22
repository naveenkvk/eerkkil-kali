import './style.css';
import { GameAudio } from './audio';
import { crossingsFor, distanceToStick, stickOutline, type Pt } from './game/geometry';
import { evaluatePose, MAX_LIFT, type PoseEvaluation } from './game/extraction';
import { generatePile } from './game/generator';
import { LEVELS, levelDef } from './game/levels';
import { restPose, type Pose, type Stick } from './game/types';
import {
  clampView,
  defaultView,
  panBy,
  screenToWorld,
  TILTED_TILT_Y,
  TOP_TILT_Y,
  zoomAt,
  type ViewState,
} from './game/view';

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <div>
      <h1>Eerkkil Kali <span class="ml" lang="ml">ഈർക്കിൽ കളി</span></h1>
      <p class="tagline">Raaniyum Makkalum — slide, pivot or lift each eerkkil free. Move another and… anangi!</p>
    </div>
    <div style="display:flex;gap:6px">
      <button class="icon-btn" id="helpBtn" aria-label="How to play">?</button>
      <button class="icon-btn" id="muteBtn" aria-pressed="false">Sound on</button>
    </div>
  </header>
  <div class="levels" role="group" aria-label="Level">
    ${LEVELS.map(
      (l) =>
        `<button id="levelBtn${l.level}" aria-pressed="false" aria-label="Level ${l.level}, pass at ${l.passTarget} points">L${l.level}</button>`,
    ).join('')}
  </div>
  <div class="scorebar">
    <div class="stat"><span class="label" id="scoreLabel">Score</span><span class="value" id="scoreVal">0 <small>/ 300</small></span></div>
    <div class="stat"><span class="label">Taken</span><span class="value" id="takenVal">0 <small>/ 13</small></span></div>
    <div class="stat"><span class="label">Best</span><span class="value" id="bestVal">—</span></div>
  </div>
  <div class="board-wrap">
    <canvas id="board" tabindex="0" role="img" aria-label="Pile of eerkkil sticks. Tap a stick to select it, then drag to slide, pivot or lift it free without moving another stick."></canvas>
    <button id="skipTossBtn" class="skip-toss" hidden>Skip toss</button>
    <div class="banner" id="banner" role="alertdialog" aria-labelledby="bannerTitle">
      <h2 id="bannerTitle"></h2>
      <p id="bannerText"></p>
      <div class="row">
        <button id="nextLevelBtn" hidden>Next level</button>
        <button id="retryBtn">Retry same pile</button>
        <button id="newTossBtn" class="secondary">New toss</button>
      </div>
    </div>
  </div>
  <div class="pressure" id="pressure" role="meter" aria-label="Pressure on crossing sticks" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="pressureFill"></div></div>
  <p class="hint" id="hint">Tap a stick to select it, then drag it free.</p>
  <div class="chips" role="group" aria-label="Maneuver">
    <button id="chipAuto" aria-pressed="true">Auto</button>
    <button id="chipSlide" aria-pressed="false">Slide</button>
    <button id="chipPivot" aria-pressed="false">Pivot</button>
    <button id="chipLift" aria-pressed="false">Lift</button>
  </div>
  <div class="controls" role="group" aria-label="View">
    <button id="tiltBtn" aria-pressed="false">Tilt view</button>
    <button id="focusBtn" disabled>Focus stick</button>
    <button id="resetViewBtn">Reset view</button>
  </div>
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
        <li><b>Drag it free</b> — along its length to <b>slide</b>, sideways from an end to <b>pivot</b> it around the other end, or drag an end <b>up to lift</b> it, then pull. Grab the middle to move it at any angle. The <b>Auto / Slide / Pivot / Lift</b> chips force one maneuver; the step buttons nudge it.</li>
        <li>Lifting an end that has sticks resting on it pushes those sticks — lift the end that is on top, and lift gently. Pulling a stick toward a crossing that sits on top of it drags that stick — pull so crossings slip off the trailing end instead. Watch the <b>pressure bar</b>: if a crossing stick moves too far — <b>anangi!</b> — the turn ends. Drag back or release to cancel safely.</li>
        <li><b>Pry</b> uses a taken stick to lift you over one crossing (the rest still count). Higher levels limit pry uses.</li>
        <li>Reach the level's <b>pass score</b> in one toss to unlock the next level. 300 is a perfect clear.</li>
        <li><b>View:</b> <b>pinch</b> to zoom (or mouse wheel), drag empty floor to pan, <b>double-tap</b> or <b>Reset view</b> to go back, <b>Focus stick</b> zooms to the selected eerkkil, and <b>Tilt view</b> angles the board so lift and layering read with more depth.</li>
        <li><b>Keyboard:</b> focus the board, then <b>N</b> next stick, <b>←/→</b> slide, <b>Q/E</b> pivot, <b>W/S</b> lift/lower end, <b>1–4</b> maneuver chips, <b>P</b> pry, <b>+/-</b> zoom, <b>0</b> reset view, <b>T</b> tilt, <b>Esc</b> cancel.</li>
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

type Chip = 'auto' | 'slide' | 'pivot' | 'lift';
type AnimKind = 'toss' | 'retry';

interface Anim {
  kind: AnimKind;
  start: number;
  whooshPlayed: boolean;
  landed: Set<number>;
}

interface GameState {
  level: number;
  seed: string;
  sticks: Stick[];
  selectedId: number | null;
  score: number;
  takenCount: number;
  gameOver: boolean;
  foulId: number | null;
  pryArmed: boolean;
  pryUsesUsed: number;
  passed: boolean;
  chip: Chip;
  grabEnd: 1 | -1;
  pose: Pose | null;
  evaluation: PoseEvaluation | null;
  anim: Anim | null;
}

let state: GameState;
let pointer: {
  id: number;
  start: Pt;
  startScreen: Pt;
  dragging: boolean;
  grabAlong: number;
  basePose: Pose;
  intent: 'slide' | 'pivot' | 'lift' | 'free' | null;
} | null = null;
let lastTap: Pt | null = null;

// ---------- View (zoom / pan / tilt; transform only, model untouched) ----------
let tilted = localStorage.getItem('eerkkil-tilt') === '1';
let view: ViewState = defaultView(tilted ? TILTED_TILT_Y : TOP_TILT_Y);
let tiltAnim: { from: number; to: number; start: number } | null = null;
const activePointers = new Map<number, Pt>(); // pointerId -> screen pt (0..100)
const ignoredPointers = new Set<number>(); // extra fingers that must not hijack a drag
let pinch: { ids: [number, number]; prevDist: number; prevMid: Pt } | null = null;
let panDrag: { id: number; startScreen: Pt; startView: ViewState; moved: boolean } | null = null;
let lastTapAt = 0;
let lastTapScreen: Pt | null = null;

function syncViewUi(): void {
  const btn = $('tiltBtn');
  btn.setAttribute('aria-pressed', String(tilted));
  btn.textContent = tilted ? 'Top view' : 'Tilt view';
  ($('focusBtn') as HTMLButtonElement).disabled = !selected();
}

function setTilt(next: boolean, announceIt = true): void {
  tilted = next;
  localStorage.setItem('eerkkil-tilt', tilted ? '1' : '0');
  const to = tilted ? TILTED_TILT_Y : TOP_TILT_Y;
  if (reducedMotion) {
    view = clampView({ ...view, tiltY: to });
    tiltAnim = null;
  } else {
    tiltAnim = { from: view.tiltY, to, start: performance.now() };
  }
  syncViewUi();
  if (announceIt) announce(tilted ? 'Tilted view.' : 'Top view.');
  requestAnimationFrame(draw);
}

function resetView(announceIt = true): void {
  view = defaultView(view.tiltY);
  if (announceIt) announce('View reset.');
  draw();
}

function focusSelected(): void {
  const sel = selected();
  if (!sel) return;
  const pose = currentPose(sel);
  view = clampView({ ...view, zoom: Math.max(view.zoom, 2), cx: pose.cx, cy: pose.cy });
  announce(`Zoomed to the ${sel.kind} stick.`);
  draw();
}
let warnedThisDrag = false;

// ---------- Persistence ----------

// v1 per-mode bests are obsolete in Classic-only v2.
localStorage.removeItem('eerkkil-best-classic');
localStorage.removeItem('eerkkil-best-childhood');

function unlockedLevel(): number {
  const v = Number(localStorage.getItem('eerkkil-unlocked') ?? '1');
  return Math.max(1, Math.min(LEVELS.length, Number.isFinite(v) ? v : 1));
}
function bestKey(level: number): string {
  return `eerkkil-best-level-${level}`;
}
function getBest(level: number): number | null {
  const v = localStorage.getItem(bestKey(level));
  return v === null ? null : Number(v);
}
function recordBest(): void {
  const best = getBest(state.level);
  if (best === null || state.score > best) {
    localStorage.setItem(bestKey(state.level), String(state.score));
  }
  if (state.score >= 300) localStorage.setItem(`eerkkil-perfect-level-${state.level}`, '1');
}
function checkPass(): void {
  const def = levelDef(state.level);
  if (!state.passed && state.score >= def.passTarget) {
    state.passed = true;
    if (state.level < LEVELS.length && unlockedLevel() < state.level + 1) {
      localStorage.setItem('eerkkil-unlocked', String(state.level + 1));
    }
    announce(`Level ${state.level} passed with ${state.score} points.`);
  }
}

// ---------- Game flow ----------

function newGame(level: number, seed: string, animKind: AnimKind | null): void {
  const pile = generatePile(level, seed);
  state = {
    level,
    seed,
    sticks: pile.sticks,
    selectedId: null,
    score: 0,
    takenCount: 0,
    gameOver: false,
    foulId: null,
    pryArmed: false,
    pryUsesUsed: 0,
    passed: false,
    chip: state?.chip ?? 'auto',
    grabEnd: 1,
    pose: null,
    evaluation: null,
    anim:
      animKind && !reducedMotion
        ? { kind: animKind, start: performance.now(), whooshPlayed: false, landed: new Set() }
        : null,
  };
  view = defaultView(view.tiltY);
  localStorage.setItem('eerkkil-level', String(level));
  banner.classList.remove('show');
  const def = levelDef(level);
  $('scoreLabel').textContent = `Score · pass ${def.passTarget}`;
  setHint(
    `Level ${level}: reach ${def.passTarget} in one toss. The queen is under the pile — tap a stick, then slide, pivot or lift it free.`,
  );
  syncLevels();
  syncChips();
  syncUi();
  requestAnimationFrame(draw);
}

function selected(): Stick | null {
  return state.sticks.find((s) => s.id === state.selectedId && !s.taken) ?? null;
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
        : 'Small stick';
  const crossings = crossingsFor(stick, state.sticks);
  const above = crossings.filter((c) => c.otherAbove).length;
  return `${name} · ${stick.points} pts · ${crossings.length} crossing${crossings.length === 1 ? '' : 's'} (${above} on top). Drag to slide, pivot or lift it free.`;
}

function pryAvailable(): boolean {
  const def = levelDef(state.level);
  if (state.gameOver) return false;
  if (def.pryNeedsFirstTake && state.takenCount === 0) return false;
  return state.pryUsesUsed < def.pryMaxUses;
}

function syncLevels(): void {
  const unlocked = unlockedLevel();
  for (const def of LEVELS) {
    const btn = $(`levelBtn${def.level}`) as HTMLButtonElement;
    const locked = def.level > unlocked;
    const perfect = localStorage.getItem(`eerkkil-perfect-level-${def.level}`) === '1';
    btn.disabled = locked;
    btn.setAttribute('aria-pressed', String(state.level === def.level));
    btn.textContent = locked ? `L${def.level} 🔒` : perfect ? `L${def.level} ★` : `L${def.level}`;
    btn.setAttribute(
      'aria-label',
      locked
        ? `Level ${def.level}, locked. Pass level ${def.level - 1} at ${levelDef(def.level - 1).passTarget} points to unlock.`
        : `Level ${def.level}, pass at ${def.passTarget} points${perfect ? ', perfect clear achieved' : ''}`,
    );
  }
}

const CHIP_BUTTONS: Record<Chip, string> = {
  auto: 'chipAuto',
  slide: 'chipSlide',
  pivot: 'chipPivot',
  lift: 'chipLift',
};
function syncChips(): void {
  for (const [chip, id] of Object.entries(CHIP_BUTTONS)) {
    $(id).setAttribute('aria-pressed', String(state.chip === chip));
  }
  const labels: Record<Chip, [string, string]> = {
    auto: ['Slide ◀', 'Slide ▶'],
    slide: ['Slide ◀', 'Slide ▶'],
    pivot: ['Pivot ↺', 'Pivot ↻'],
    lift: ['Lower ▼', 'Lift ▲'],
  };
  $('stepBackBtn').textContent = labels[state.chip][0];
  $('stepFwdBtn').textContent = labels[state.chip][1];
}

function syncUi(): void {
  const def = levelDef(state.level);
  $('scoreVal').innerHTML = `${state.score} <small>/ 300</small>`;
  $('takenVal').innerHTML = `${state.takenCount} <small>/ 13</small>`;
  const best = getBest(state.level);
  const perfect = localStorage.getItem(`eerkkil-perfect-level-${state.level}`) === '1';
  $('bestVal').textContent = best === null ? '—' : perfect ? `${best} ★` : String(best);
  const sel = selected();
  const pryBtn = $('pryBtn') as HTMLButtonElement;
  pryBtn.disabled = !(sel && pryAvailable());
  pryBtn.classList.toggle('armed', state.pryArmed);
  const pryLeft =
    def.pryMaxUses === Infinity ? '' : ` (${Math.max(0, def.pryMaxUses - state.pryUsesUsed)} left)`;
  pryBtn.textContent = state.pryArmed ? `Pry armed${pryLeft}` : `Pry${pryLeft}`;
  ($('stepBackBtn') as HTMLButtonElement).disabled = !sel || state.gameOver;
  ($('stepFwdBtn') as HTMLButtonElement).disabled = !sel || state.gameOver;
  ($('cancelBtn') as HTMLButtonElement).disabled = state.gameOver || state.pose === null;
  ($('cycleBtn') as HTMLButtonElement).disabled = state.gameOver;
  const pressure = state.evaluation
    ? Math.min(1, state.evaluation.maxDisplacement / def.foulBudget)
    : 0;
  $('pressureFill').style.width = `${pressure * 100}%`;
  $('pressure').setAttribute('aria-valuenow', String(Math.round(pressure * 100)));
  $('pressure').classList.toggle('hot', pressure > 0.65);
  ($('skipTossBtn') as HTMLButtonElement).hidden = !(state.anim && state.anim.kind === 'toss');
  syncViewUi();
}

function endTurn(title: string, text: string): void {
  state.gameOver = true;
  state.pose = state.evaluation?.pose ?? state.pose;
  recordBest();
  $('bannerTitle').textContent = title;
  $('bannerText').textContent = text;
  const nextBtn = $('nextLevelBtn') as HTMLButtonElement;
  nextBtn.hidden = !(state.passed && state.level < LEVELS.length);
  banner.classList.add('show');
  setHint('Turn over — retry the same pile or take a new toss.');
  announce(`${title} ${text}`);
  (nextBtn.hidden ? $('retryBtn') : nextBtn).focus({ preventScroll: true });
  syncLevels();
  syncUi();
  draw();
}

function consumePryIfUsed(): void {
  if (state.pryArmed && state.evaluation?.pryOtherId !== null && state.evaluation) {
    state.pryUsesUsed++;
  }
  state.pryArmed = false;
}

function collect(stick: Stick): void {
  consumePryIfUsed();
  stick.taken = true;
  state.takenCount++;
  state.score += stick.points;
  state.selectedId = null;
  state.pose = null;
  state.evaluation = null;
  warnedThisDrag = false;
  audio.collect();
  checkPass();
  announce(`Took the ${stick.kind} stick for ${stick.points} points. Score ${state.score}.`);
  if (state.takenCount >= 13) {
    endTurn(
      'Perfect — 300! 🎉',
      state.level < LEVELS.length
        ? 'The queen and all her children, without a single anangi. Next level unlocked.'
        : 'The queen and all her children, without a single anangi. Every level cleared.',
    );
    return;
  }
  setHint(state.passed ? 'Level passed — keep going for a perfect 300.' : 'Clean take. Pick the next one.');
  syncUi();
  draw();
}

function foul(stick: Stick, ev: PoseEvaluation): void {
  state.foulId = ev.foulId;
  state.evaluation = ev;
  state.pose = ev.pose;
  consumePryIfUsed();
  audio.foul();
  const moved = state.sticks.find((s) => s.id === ev.foulId);
  const def = levelDef(state.level);
  endTurn(
    'Anangi! — that stick moved',
    `Maneuvering the ${stick.kind} stick dragged a ${moved?.kind ?? ''} stick with it. Banked: ${state.score} points${
      state.passed
        ? ` — level ${state.level} passed.`
        : ` (pass at ${def.passTarget}).`
    } Retry the same pile or take a new toss.`,
  );
}

/** Apply a maneuver pose; returns true if the attempt resolved (collect/foul). */
function applyPose(pose: Pose): boolean {
  const stick = selected();
  if (!stick || state.gameOver) return false;
  const def = levelDef(state.level);
  state.pose = pose;
  const ev = evaluatePose(stick, state.sticks, pose, {
    pryArmed: state.pryArmed,
    foulBudget: def.foulBudget,
  });
  state.evaluation = ev;
  const pressure = ev.maxDisplacement / def.foulBudget;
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

function cancelPose(): void {
  if (state.gameOver) return; // foul state is frozen; Cancel must not clear it
  state.pose = null;
  state.evaluation = null;
  warnedThisDrag = false;
  const sel = selected();
  if (sel) setHint(describe(sel));
  syncUi();
  draw();
}

function currentPose(stick: Stick): Pose {
  return state.pose ?? restPose(stick);
}

// ---------- Rendering ----------

function resize(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.width * dpr);
  draw();
}

interface DrawPose {
  cx: number;
  cy: number;
  angle: number;
  hMinus: number;
  hPlus: number;
  /** Extra height (toss arc) applied to both ends. */
  arcHeight: number;
}

/** Screen-space endpoints (world units) with lift foreshortening + rise. */
function poseEndpoints(s: Stick, p: DrawPose): [Pt, Pt] {
  const half = s.length / 2;
  // Foreshorten as the stick tilts up by its height difference.
  const tilt = Math.atan2(p.hPlus - p.hMinus, s.length);
  const projHalf = half * Math.cos(tilt);
  const ux = Math.cos(p.angle);
  const uy = Math.sin(p.angle);
  // World units of rise per lift unit; grows as tilt foreshortens Y so
  // lifted ends separate from their shadows with visible depth.
  const rise = (2.0 * (1 + (1 - view.tiltY) * 2.2)) / view.tiltY;
  return [
    {
      x: p.cx - ux * projHalf,
      y: p.cy - uy * projHalf - (p.hMinus + p.arcHeight) * rise,
    },
    {
      x: p.cx + ux * projHalf,
      y: p.cy + uy * projHalf - (p.hPlus + p.arcHeight) * rise,
    },
  ];
}

function stickPathBetween(s: Stick, p0: Pt, p1: Pt, scale: number, widthScale = 1): void {
  // Tapered: thick butt at -end, thin tip at +end (coconut midrib).
  // Outline is in world units; scale applied exactly once (v1 proportions).
  const outline = stickOutline(p0, p1, s.kind, widthScale);
  ctx.beginPath();
  ctx.moveTo(outline[0].x * scale, outline[0].y * scale);
  for (const p of outline.slice(1)) ctx.lineTo(p.x * scale, p.y * scale);
  ctx.closePath();
}

function drawStick(s: Stick, p: DrawPose, scale: number): void {
  const sel = selected();
  // Wobble offset for crossing sticks under pressure.
  let cx = p.cx;
  let cy = p.cy;
  if (sel && s.id !== sel.id && state.evaluation && !state.anim) {
    const disp = state.evaluation.displacements.get(s.id) ?? 0;
    if (disp > 0 && state.pose) {
      const rest = restPose(sel);
      let vx = state.pose.cx - rest.cx;
      let vy = state.pose.cy - rest.cy;
      const mag = Math.hypot(vx, vy);
      if (mag < 0.5) {
        vx = Math.cos(sel.angle);
        vy = Math.sin(sel.angle);
      } else {
        vx /= mag;
        vy /= mag;
      }
      cx += vx * disp * 0.55;
      cy += vy * disp * 0.55;
    }
  }
  const pose: DrawPose = { ...p, cx, cy };
  const [p0, p1] = poseEndpoints(s, pose);
  const height = (pose.hMinus + pose.hPlus) / 2 + pose.arcHeight;

  // Shadow on the floor: offset and softness grow with layer + lift height.
  const shadowPose: DrawPose = { ...pose, hMinus: 0, hPlus: 0, arcHeight: 0 };
  const [s0, s1] = poseEndpoints(s, shadowPose);
  const shX = (0.5 + s.z * 0.07 + height * 0.55) * scale;
  const shY = (0.7 + s.z * 0.09 + height * 0.35) * scale;
  ctx.save();
  ctx.translate(shX, shY);
  stickPathBetween(s, s0, s1, scale, 1 + height * 0.05);
  ctx.fillStyle = `rgba(20,8,4,${Math.max(0.14, 0.38 - height * 0.05)})`;
  ctx.fill();
  ctx.restore();

  stickPathBetween(s, p0, p1, scale);
  const grad = ctx.createLinearGradient(p0.x * scale, p0.y * scale, p1.x * scale, p1.y * scale);
  if (s.kind === 'queen') {
    grad.addColorStop(0, '#d9b877');
    grad.addColorStop(1, '#a9824a');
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
    (p0.x + (p1.x - p0.x) * 0.04) * scale,
    (p0.y + (p1.y - p0.y) * 0.04) * scale,
  );
  ctx.lineTo(
    (p0.x + (p1.x - p0.x) * 0.96) * scale,
    (p0.y + (p1.y - p0.y) * 0.96) * scale,
  );
  ctx.strokeStyle = 'rgba(255,244,214,0.5)';
  ctx.lineWidth = Math.max(1, 0.16 * scale);
  ctx.stroke();

  // Bands near the butt: medium 1, queen 2 — readable without color alone.
  const bands = s.kind === 'queen' ? 2 : s.kind === 'medium' ? 1 : 0;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  for (let i = 0; i < bands; i++) {
    const t = (2.2 + i * 1.9) / s.length;
    const bx = p0.x + dx * t;
    const by = p0.y + dy * t;
    ctx.beginPath();
    ctx.moveTo((bx + px * 0.95) * scale, (by + py * 0.95) * scale);
    ctx.lineTo((bx - px * 0.95) * scale, (by - py * 0.95) * scale);
    ctx.strokeStyle = s.kind === 'queen' ? '#f2ede3' : '#4a3319';
    ctx.lineWidth = Math.max(1.5, 0.5 * scale);
    ctx.stroke();
  }

  const isFoul = state.foulId === s.id;
  const isSelected = sel?.id === s.id && !state.anim;
  if (isSelected || isFoul) {
    stickPathBetween(s, p0, p1, scale);
    ctx.strokeStyle = isFoul ? '#ff5a4d' : '#f2ede3';
    ctx.lineWidth = Math.max(2, 0.45 * scale);
    ctx.stroke();
    if (isSelected && !state.gameOver) {
      for (const end of [p0, p1]) {
        ctx.beginPath();
        ctx.arc(end.x * scale, end.y * scale, 1.15 * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#c8a24a';
        ctx.fill();
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = Math.max(1, 0.18 * scale);
        ctx.stroke();
      }
    }
  }
}

// ---------- Hand-toss animation (plain silhouette, code-drawn) ----------

const TOSS_MS = 1800;
const RETRY_MS = 280;

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Fan offset per stick in the held bundle; queen centered, longest. */
function bundlePose(s: Stick, grip: Pt): DrawPose {
  const order = [...state.sticks].sort((a, b) => b.length - a.length || a.id - b.id);
  const idx = order.findIndex((o) => o.id === s.id);
  const fan = (idx - (order.length - 1) / 2) * 0.14;
  const angle = -Math.PI / 2 + fan;
  return {
    cx: grip.x + Math.cos(angle) * s.length * 0.3,
    cy: grip.y + Math.sin(angle) * s.length * 0.3,
    angle,
    hMinus: 0,
    hPlus: 0,
    arcHeight: 1.2,
  };
}

/** Plain silhouette hand: forearm, palm, curled fingers over the bundle. */
function drawHand(grip: Pt, scale: number, open: number): void {
  const ink = '#1d120b';
  ctx.save();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  // Forearm tapering off the bottom edge.
  ctx.beginPath();
  ctx.moveTo((grip.x - 6.5) * scale, (grip.y + 4) * scale);
  ctx.lineTo((grip.x + 6.5) * scale, (grip.y + 4) * scale);
  ctx.lineTo((grip.x + 11) * scale, 150 * scale);
  ctx.lineTo((grip.x - 11) * scale, 150 * scale);
  ctx.closePath();
  ctx.fill();
  // Palm.
  ctx.beginPath();
  ctx.ellipse(grip.x * scale, (grip.y + 2.5) * scale, 7.2 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFingers(grip: Pt, scale: number, open: number): void {
  const ink = '#1d120b';
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  // Four curled fingers wrapping over the bundle; they uncurl on the flick.
  for (let i = 0; i < 4; i++) {
    const fx = grip.x - 4.8 + i * 3.2;
    const curl = 1 - open;
    ctx.lineWidth = 2.9 * scale;
    ctx.beginPath();
    ctx.moveTo(fx * scale, (grip.y + 3.5) * scale);
    ctx.quadraticCurveTo(
      (fx - 0.6) * scale,
      (grip.y - 3.2 * curl - 0.5) * scale,
      (fx + 1.8 * open + 0.8) * scale,
      (grip.y - 1.2 - 2.4 * open) * scale,
    );
    ctx.stroke();
  }
  // Thumb across the front.
  ctx.lineWidth = 3.1 * scale;
  ctx.beginPath();
  ctx.moveTo((grip.x + 6.4) * scale, (grip.y + 4.5) * scale);
  ctx.quadraticCurveTo(
    (grip.x + 3.4) * scale,
    (grip.y - 0.5 - 2 * open) * scale,
    (grip.x + 0.5 + 2.5 * open) * scale,
    (grip.y - 0.8 - 2.6 * open) * scale,
  );
  ctx.stroke();
  ctx.restore();
}

function animPoseFor(s: Stick, t: number): DrawPose {
  const rest: DrawPose = { ...restPose(s), arcHeight: 0 };
  if (!state.anim) return rest;
  if (state.anim.kind === 'retry') {
    const e = easeOut(clamp01(t));
    return {
      ...rest,
      cx: 50 + (s.cx - 50) * e,
      cy: 50 + (s.cy - 50) * e,
      angle: s.angle + (1 - e) * 0.5 * (s.id % 2 === 0 ? 1 : -1),
      arcHeight: Math.sin(e * Math.PI) * 0.7,
    };
  }
  // Toss timeline: hand in (0–0.32), gather/shake (0.32–0.48),
  // flick + release (0.48–0.62), sticks arc and settle (0.5–1).
  const gripY =
    t < 0.32
      ? lerp(114, 76, easeInOut(t / 0.32))
      : t < 0.48
        ? 76
        : lerp(76, 120, easeInOut(clamp01((t - 0.48) / 0.16)));
  const shake = t >= 0.32 && t < 0.48 ? Math.sin(t * 90) * 0.7 : 0;
  const grip: Pt = { x: 50 + shake, y: gripY };
  const release = 0.5 + (s.id % 13) * 0.012;
  if (t < release) return bundlePose(s, grip);
  const flight = clamp01((t - release) / 0.34);
  const e = easeOut(flight);
  const from = bundlePose(s, { x: 50, y: 76 });
  const settle =
    flight >= 1 ? 0 : Math.sin(flight * Math.PI * 3) * (1 - flight) * 0.06;
  return {
    cx: lerp(from.cx, rest.cx, e),
    cy: lerp(from.cy, rest.cy, e),
    angle: lerpAngle(from.angle, rest.angle, e) + settle,
    hMinus: 0,
    hPlus: 0,
    arcHeight: Math.sin(flight * Math.PI) * 2.6 + (1 - e) * 1.2,
  };
}

function drawAnimHand(t: number, scale: number): void {
  if (!state.anim || state.anim.kind !== 'toss') return;
  const gripY =
    t < 0.32
      ? lerp(114, 76, easeInOut(t / 0.32))
      : t < 0.48
        ? 76
        : lerp(76, 120, easeInOut(clamp01((t - 0.48) / 0.16)));
  const shake = t >= 0.32 && t < 0.48 ? Math.sin(t * 90) * 0.7 : 0;
  const grip: Pt = { x: 50 + shake, y: gripY };
  const open = clamp01((t - 0.48) / 0.1);
  drawHand(grip, scale, open);
  // Bundle sticks still in hand draw between palm and fingers.
  const ordered = [...state.sticks].filter((s) => !s.taken).sort((a, b) => a.z - b.z);
  for (const s of ordered) {
    const release = 0.5 + (s.id % 13) * 0.012;
    if (t < release) drawStick(s, bundlePose(s, grip), scale);
  }
  drawFingers(grip, scale, open);
}

function draw(): void {
  if (!state) return;
  const size = canvas.width;
  if (size === 0) return;
  const scale = size / 100;
  // Tilt transition (instant under reduced motion, handled in setTilt).
  if (tiltAnim) {
    const t = clamp01((performance.now() - tiltAnim.start) / 350);
    view = clampView({ ...view, tiltY: lerp(tiltAnim.from, tiltAnim.to, easeInOut(t)) });
    if (t >= 1) tiltAnim = null;
  }
  // Surround beyond the board plane (visible when tilted).
  ctx.fillStyle = '#2e1710';
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(view.zoom, view.zoom * view.tiltY);
  ctx.translate(-view.cx * scale, -view.cy * scale);
  // Oxide-red polished verandah floor (the 100x100 board plane).
  const floor = ctx.createRadialGradient(50 * scale, 50 * scale, 10 * scale, 50 * scale, 50 * scale, 75 * scale);
  floor.addColorStop(0, '#7a2e22');
  floor.addColorStop(1, '#4e1d15');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, 100 * scale, 100 * scale);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = Math.max(1, 0.25 * scale);
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(25 * i * scale, 0);
    ctx.lineTo(25 * i * scale, 100 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 25 * i * scale);
    ctx.lineTo(100 * scale, 25 * i * scale);
    ctx.stroke();
  }
  if (view.tiltY < 0.999) {
    ctx.strokeStyle = 'rgba(242,237,227,0.25)';
    ctx.lineWidth = Math.max(1, 0.3 * scale);
    ctx.strokeRect(0, 0, 100 * scale, 100 * scale);
  }

  let animT = 1;
  if (state.anim) {
    const dur = state.anim.kind === 'toss' ? TOSS_MS : RETRY_MS;
    animT = clamp01((performance.now() - state.anim.start) / dur);
    if (state.anim.kind === 'toss') {
      if (animT >= 0.48 && !state.anim.whooshPlayed) {
        state.anim.whooshPlayed = true;
        audio.whoosh();
      }
      for (const s of state.sticks) {
        const release = 0.5 + (s.id % 13) * 0.012;
        if (animT >= release + 0.34 && !state.anim.landed.has(s.id)) {
          state.anim.landed.add(s.id);
          audio.land();
        }
      }
    }
    if (animT >= 1) {
      state.anim = null;
      syncUi();
    }
  }

  const ordered = [...state.sticks].filter((s) => !s.taken).sort((a, b) => a.z - b.z);
  const sel = selected();
  for (const s of ordered) {
    if (state.anim && state.anim.kind === 'toss') {
      const release = 0.5 + (s.id % 13) * 0.012;
      if (animT < release) continue; // drawn with the hand, between palm and fingers
    }
    const pose: DrawPose =
      state.anim
        ? animPoseFor(s, animT)
        : sel && s.id === sel.id && state.pose
          ? { ...state.pose, arcHeight: 0 }
          : { ...restPose(s), arcHeight: 0 };
    drawStick(s, pose, scale);
  }
  if (state.anim && state.anim.kind === 'toss') drawAnimHand(animT, scale);
  ctx.restore();
  if (state.anim || tiltAnim) requestAnimationFrame(draw);
}

function skipAnim(): void {
  if (!state.anim) return;
  state.anim = null;
  syncUi();
  draw();
}
$('skipTossBtn').addEventListener('click', skipAnim);

// ---------- Input ----------

/** Screen point normalized to 0..100 across the canvas. */
function toScreen(ev: PointerEvent): Pt {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * 100,
    y: ((ev.clientY - rect.top) / rect.height) * 100,
  };
}

function noteTap(screenPt: Pt): void {
  const now = performance.now();
  const isDouble =
    lastTapScreen !== null &&
    now - lastTapAt < 350 &&
    Math.hypot(screenPt.x - lastTapScreen.x, screenPt.y - lastTapScreen.y) < 7;
  lastTapAt = now;
  lastTapScreen = screenPt;
  if (isDouble && (view.zoom > 1.01 || view.cx !== 50 || view.cy !== 50)) {
    lastTapAt = 0;
    lastTapScreen = null;
    resetView();
  }
}

function startPinch(secondId: number, secondPt: Pt): void {
  const first = [...activePointers.entries()][0];
  if (!first) return;
  const [firstId, firstPt] = first;
  activePointers.set(secondId, secondPt);
  pinch = {
    ids: [firstId, secondId],
    prevDist: Math.hypot(secondPt.x - firstPt.x, secondPt.y - firstPt.y) || 1,
    prevMid: { x: (firstPt.x + secondPt.x) / 2, y: (firstPt.y + secondPt.y) / 2 },
  };
}

function candidatesAt(p: Pt): Stick[] {
  return state.sticks
    .filter((s) => !s.taken)
    .map((s) => ({ s, dist: distanceToStick(p, s).dist }))
    .filter((c) => c.dist < 5.5)
    .sort((a, b) => a.dist - a.s.z * 0.18 - (b.dist - b.s.z * 0.18))
    .map((c) => c.s);
}

function selectStick(stick: Stick): void {
  state.selectedId = stick.id;
  state.pose = null;
  state.evaluation = null;
  warnedThisDrag = false;
  audio.select();
  setHint(describe(stick));
  announce(describe(stick));
  syncUi();
  draw();
}

function rotatePoseAround(pose: Pose, pin: Pt, dAngle: number): Pose {
  const cos = Math.cos(dAngle);
  const sin = Math.sin(dAngle);
  const dx = pose.cx - pin.x;
  const dy = pose.cy - pin.y;
  return {
    ...pose,
    cx: pin.x + dx * cos - dy * sin,
    cy: pin.y + dx * sin + dy * cos,
    angle: pose.angle + dAngle,
  };
}

function poseEndPoint(stick: Stick, pose: Pose, end: 1 | -1): Pt {
  const half = stick.length / 2;
  return {
    x: pose.cx + Math.cos(pose.angle) * end * half,
    y: pose.cy + Math.sin(pose.angle) * end * half,
  };
}

canvas.addEventListener('pointerdown', (ev) => {
  const screenPt = toScreen(ev);
  if (state.anim) {
    skipAnim();
    return;
  }
  // Second finger: pinch-zoom, unless a stick drag is already active —
  // then the extra finger is ignored so it can never hijack or foul.
  if (pinch) {
    ignoredPointers.add(ev.pointerId);
    return;
  }
  if (pointer && pointer.dragging) {
    ignoredPointers.add(ev.pointerId);
    return;
  }
  if (pointer || panDrag) {
    // First finger hasn't started a drag yet: convert to pinch, no penalty.
    pointer = null;
    panDrag = null;
    canvas.setPointerCapture(ev.pointerId);
    startPinch(ev.pointerId, screenPt);
    return;
  }
  const p = screenToWorld(view, screenPt);
  lastTap = p;
  const candidates = state.gameOver ? [] : candidatesAt(p);
  const sel = selected();
  const target = sel && candidates.some((c) => c.id === sel.id) ? sel : candidates[0];
  canvas.setPointerCapture(ev.pointerId);
  activePointers.set(ev.pointerId, screenPt);
  if (!target) {
    // Empty floor: pan candidate (moves only when zoomed; a tap can
    // still double-tap-reset). Also the desktop mouse drag-pan path.
    panDrag = { id: ev.pointerId, startScreen: screenPt, startView: view, moved: false };
    return;
  }
  if (!sel || target.id !== sel.id) selectStick(target);
  const grabAlong = distanceToStick(p, target).along;
  if (Math.abs(grabAlong) > target.length * 0.25) {
    state.grabEnd = grabAlong > 0 ? 1 : -1;
  }
  pointer = {
    id: ev.pointerId,
    start: p,
    startScreen: screenPt,
    dragging: false,
    grabAlong,
    basePose: currentPose(target),
    intent: null,
  };
});

canvas.addEventListener('pointermove', (ev) => {
  if (ignoredPointers.has(ev.pointerId) || state.anim) return;
  const screenPt = toScreen(ev);
  if (activePointers.has(ev.pointerId)) activePointers.set(ev.pointerId, screenPt);
  if (pinch && pinch.ids.includes(ev.pointerId)) {
    const [a, b] = pinch.ids.map((id) => activePointers.get(id));
    if (!a || !b) return;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    view = zoomAt(view, mid, dist / pinch.prevDist);
    view = panBy(view, mid.x - pinch.prevMid.x, mid.y - pinch.prevMid.y);
    pinch.prevDist = dist;
    pinch.prevMid = mid;
    draw();
    return;
  }
  if (panDrag && ev.pointerId === panDrag.id) {
    const dxs = screenPt.x - panDrag.startScreen.x;
    const dys = screenPt.y - panDrag.startScreen.y;
    if (Math.hypot(dxs, dys) > 1.2) panDrag.moved = true;
    if (panDrag.moved && view.zoom > 1.01) {
      view = panBy(panDrag.startView, dxs, dys);
      draw();
    }
    return;
  }
  if (!pointer || ev.pointerId !== pointer.id || state.gameOver) return;
  const stick = selected();
  if (!stick) return;
  const p = screenToWorld(view, screenPt);
  const dx = p.x - pointer.start.x;
  const dy = p.y - pointer.start.y;
  // Screen-space delta drives threshold/intent/lift so feel is the same
  // at any zoom/tilt; world delta drives the pose itself.
  const sdx = screenPt.x - pointer.startScreen.x;
  const sdy = screenPt.y - pointer.startScreen.y;
  const base = pointer.basePose;
  const axis = { x: Math.cos(base.angle), y: Math.sin(base.angle) };
  const perp = { x: -axis.y, y: axis.x };
  const axisProj = dx * axis.x + dy * axis.y;
  const perpProj = dx * perp.x + dy * perp.y;
  const sAxisProj = sdx * axis.x + sdy * axis.y;
  const sPerpProj = sdx * perp.x + sdy * perp.y;
  const up = -sdy;

  if (!pointer.dragging && Math.hypot(sdx, sdy) < 1.4) return;

  // Resolve maneuver intent once, then lock it for this drag.
  if (!pointer.intent) {
    if (state.chip !== 'auto') {
      pointer.intent = state.chip;
    } else if (Math.abs(pointer.grabAlong) <= stick.length * 0.25) {
      pointer.intent = 'free';
    } else if (up > 2.5 && up >= Math.abs(sPerpProj) && up >= Math.abs(sAxisProj) * 0.9) {
      pointer.intent = 'lift';
    } else if (Math.abs(sPerpProj) > Math.abs(sAxisProj)) {
      pointer.intent = 'pivot';
    } else {
      pointer.intent = 'slide';
    }
  }
  pointer.dragging = true;

  let pose: Pose;
  switch (pointer.intent) {
    case 'slide':
      pose = { ...base, cx: base.cx + axis.x * axisProj, cy: base.cy + axis.y * axisProj };
      break;
    case 'free': {
      const mag = Math.hypot(dx, dy);
      const clamp = mag > 48 ? 48 / mag : 1;
      pose = { ...base, cx: base.cx + dx * clamp, cy: base.cy + dy * clamp };
      break;
    }
    case 'pivot': {
      const pin = poseEndPoint(stick, base, state.grabEnd === 1 ? -1 : 1);
      const a0 = Math.atan2(pointer.start.y - pin.y, pointer.start.x - pin.x);
      const a1 = Math.atan2(p.y - pin.y, p.x - pin.x);
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      d = Math.max(-1.1, Math.min(1.1, d));
      pose = rotatePoseAround(base, pin, d);
      break;
    }
    case 'lift': {
      const h = Math.max(
        0,
        Math.min(
          MAX_LIFT,
          (state.grabEnd === 1 ? base.hPlus : base.hMinus) + up * 0.16,
        ),
      );
      pose = {
        ...base,
        cx: base.cx + axis.x * axisProj,
        cy: base.cy + axis.y * axisProj,
        hMinus: state.grabEnd === -1 ? h : base.hMinus,
        hPlus: state.grabEnd === 1 ? h : base.hPlus,
      };
      break;
    }
  }
  const resolved = applyPose(pose);
  if (resolved) pointer = null;
});

function endPointer(ev: PointerEvent, cancelled: boolean): void {
  activePointers.delete(ev.pointerId);
  if (ignoredPointers.delete(ev.pointerId)) return;
  if (pinch && pinch.ids.includes(ev.pointerId)) {
    // Remaining finger is parked until it lifts — no jump into pan/drag.
    const other = pinch.ids.find((id) => id !== ev.pointerId);
    if (other !== undefined) ignoredPointers.add(other);
    pinch = null;
    announce(`Zoom ${Math.round(view.zoom * 100)}%.`);
    return;
  }
  if (panDrag && ev.pointerId === panDrag.id) {
    const wasTap = !panDrag.moved;
    panDrag = null;
    if (wasTap && !cancelled) noteTap(toScreen(ev));
    return;
  }
  if (!pointer || ev.pointerId !== pointer.id) return;
  const wasDragging = pointer.dragging;
  pointer = null;
  if (!wasDragging && !cancelled) noteTap(toScreen(ev));
  // Releasing before clear/foul settles the stick back — no penalty.
  // pointercancel (OS interrupt) never penalizes either.
  if (wasDragging && !state.gameOver) {
    cancelPose();
    if (!cancelled) setHint('Maneuver cancelled — the stick settles back. Drag further to take it.');
  }
}
canvas.addEventListener('pointerup', (ev) => endPointer(ev, false));
canvas.addEventListener('pointercancel', (ev) => endPointer(ev, true));

canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    if (state.anim) return;
    const rect = canvas.getBoundingClientRect();
    const screenPt = {
      x: ((ev.clientX - rect.left) / rect.width) * 100,
      y: ((ev.clientY - rect.top) / rect.height) * 100,
    };
    view = zoomAt(view, screenPt, Math.exp(-ev.deltaY * 0.0015));
    draw();
  },
  { passive: false },
);

$('tiltBtn').addEventListener('click', () => setTilt(!tilted));
$('focusBtn').addEventListener('click', focusSelected);
$('resetViewBtn').addEventListener('click', () => resetView());

$('cycleBtn').addEventListener('click', () => {
  if (state.gameOver) return;
  const near = lastTap ? candidatesAt(lastTap) : [];
  const pool =
    near.length > 1 ? near : state.sticks.filter((s) => !s.taken).sort((a, b) => b.z - a.z);
  if (pool.length === 0) return;
  const idx = pool.findIndex((s) => s.id === state.selectedId);
  selectStick(pool[(idx + 1) % pool.length]);
});

$('pryBtn').addEventListener('click', () => {
  if (state.gameOver || !pryAvailable()) return;
  state.pryArmed = !state.pryArmed;
  setHint(
    state.pryArmed
      ? 'Pry armed: a taken stick lifts this one over its worst crossing. Other crossings still count.'
      : 'Pry off.',
  );
  syncUi();
});

for (const [chip, id] of Object.entries(CHIP_BUTTONS) as Array<[Chip, string]>) {
  $(id).addEventListener('click', () => {
    state.chip = chip;
    syncChips();
    const hints: Record<Chip, string> = {
      auto: 'Auto: drag an end along the stick to slide, sideways to pivot, up to lift; grab the middle to move at any angle.',
      slide: 'Slide: drag along the stick’s length. Crossings slip off the trailing end.',
      pivot: 'Pivot: drag an end sideways to swing the stick around its other end.',
      lift: 'Lift: drag an end up to raise it, then pull while it is lifted. Lift the end that is on top.',
    };
    setHint(hints[chip]);
  });
}

function pressureRatio(): number {
  return state.evaluation ? state.evaluation.maxDisplacement / levelDef(state.level).foulBudget : 0;
}

/** Step-button / keyboard maneuver, per current chip. Pose persists between steps. */
function step(dir: 1 | -1): void {
  const stick = selected();
  if (!stick || state.gameOver || state.anim) return;
  const pose = currentPose(stick);
  const fine = pressureRatio() > 0.5;
  if (state.chip === 'pivot') {
    const pin = poseEndPoint(stick, pose, state.grabEnd === 1 ? -1 : 1);
    // Screen coords: ↺ is negative angle, ↻ positive.
    applyPose(rotatePoseAround(pose, pin, dir * (fine ? 0.045 : 0.09)));
  } else if (state.chip === 'lift') {
    const delta = dir * (fine ? 0.12 : 0.25);
    const h = Math.max(
      0,
      Math.min(MAX_LIFT, (state.grabEnd === 1 ? pose.hPlus : pose.hMinus) + delta),
    );
    applyPose({
      ...pose,
      hMinus: state.grabEnd === -1 ? h : pose.hMinus,
      hPlus: state.grabEnd === 1 ? h : pose.hPlus,
    });
  } else {
    const size = fine ? 1.25 : 3;
    applyPose({
      ...pose,
      cx: pose.cx + Math.cos(pose.angle) * dir * size,
      cy: pose.cy + Math.sin(pose.angle) * dir * size,
    });
  }
}
$('stepBackBtn').addEventListener('click', () => step(-1));
$('stepFwdBtn').addEventListener('click', () => step(1));
$('cancelBtn').addEventListener('click', cancelPose);

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 9);
}
$('tossBtn').addEventListener('click', () => newGame(state.level, randomSeed(), 'toss'));
$('newTossBtn').addEventListener('click', () => newGame(state.level, randomSeed(), 'toss'));
$('retryBtn').addEventListener('click', () => newGame(state.level, state.seed, 'retry'));
$('retryBtn2').addEventListener('click', () => newGame(state.level, state.seed, 'retry'));
$('nextLevelBtn').addEventListener('click', () =>
  newGame(Math.min(LEVELS.length, state.level + 1), randomSeed(), 'toss'),
);
$('endBtn').addEventListener('click', () => {
  if (state.gameOver) return;
  const def = levelDef(state.level);
  endTurn(
    'Turn ended',
    `You bank ${state.score} of 300 points${state.passed ? ` — level ${state.level} passed.` : ` (pass at ${def.passTarget}).`}`,
  );
});
for (const def of LEVELS) {
  $(`levelBtn${def.level}`).addEventListener('click', () => {
    if (def.level <= unlockedLevel()) newGame(def.level, randomSeed(), 'toss');
  });
}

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
  localStorage.setItem('eerkkil-tutorial-seen', '2');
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
if (localStorage.getItem('eerkkil-tutorial-seen') !== '2') openTutorial(null);

// The end-of-turn banner is an alertdialog over a frozen page: trap Tab
// among its visible buttons so keyboard/SR users can't tab behind it.
// Escape does not dismiss a finished turn; it returns focus to Retry.
banner.addEventListener('keydown', (ev) => {
  if (!banner.classList.contains('show')) return;
  const focusables = [$('nextLevelBtn'), $('retryBtn'), $('newTossBtn')].filter(
    (b) => !(b as HTMLButtonElement).hidden,
  );
  if (ev.key === 'Escape') {
    $('retryBtn').focus({ preventScroll: true });
    ev.preventDefault();
  } else if (ev.key === 'Tab') {
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    const next = ev.shiftKey
      ? focusables[(idx <= 0 ? focusables.length : idx) - 1]
      : focusables[(idx + 1) % focusables.length];
    next.focus({ preventScroll: true });
    ev.preventDefault();
  }
});

canvas.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();
  if (ev.key === 'ArrowLeft') {
    step(-1);
    ev.preventDefault();
  } else if (ev.key === 'ArrowRight') {
    step(1);
    ev.preventDefault();
  } else if (key === 'q') {
    const prev = state.chip;
    state.chip = 'pivot';
    step(-1);
    state.chip = prev;
    syncChips();
  } else if (key === 'e') {
    const prev = state.chip;
    state.chip = 'pivot';
    step(1);
    state.chip = prev;
    syncChips();
  } else if (key === 'w') {
    const prev = state.chip;
    state.chip = 'lift';
    step(1);
    state.chip = prev;
    syncChips();
  } else if (key === 's') {
    const prev = state.chip;
    state.chip = 'lift';
    step(-1);
    state.chip = prev;
    syncChips();
  } else if (key === 'n' || ev.key === ']') {
    $('cycleBtn').click();
  } else if (key === 'p') {
    if (!($('pryBtn') as HTMLButtonElement).disabled) $('pryBtn').click();
  } else if (['1', '2', '3', '4'].includes(ev.key)) {
    const chips: Chip[] = ['auto', 'slide', 'pivot', 'lift'];
    $(CHIP_BUTTONS[chips[Number(ev.key) - 1]]).click();
  } else if (ev.key === '+' || ev.key === '=') {
    view = zoomAt(view, { x: 50, y: 50 }, 1.25);
    announce(`Zoom ${Math.round(view.zoom * 100)}%.`);
    draw();
  } else if (ev.key === '-') {
    view = zoomAt(view, { x: 50, y: 50 }, 0.8);
    announce(`Zoom ${Math.round(view.zoom * 100)}%.`);
    draw();
  } else if (ev.key === '0') {
    resetView();
  } else if (key === 't') {
    setTilt(!tilted);
  } else if (ev.key === 'Escape') {
    cancelPose();
  }
});

window.addEventListener('resize', resize);

const params = new URLSearchParams(location.search);
const requestedLevel = Number(params.get('level') ?? localStorage.getItem('eerkkil-level') ?? '1');
const initialLevel = Math.max(
  1,
  Math.min(unlockedLevel(), Number.isFinite(requestedLevel) ? requestedLevel : 1),
);
newGame(initialLevel, params.get('seed') ?? randomSeed(), 'toss');
resize();

// Small QA hook so automated browser checks can read game state.
(window as unknown as { __eerkkil: unknown }).__eerkkil = {
  state: () => ({
    level: state.level,
    seed: state.seed,
    score: state.score,
    takenCount: state.takenCount,
    gameOver: state.gameOver,
    passed: state.passed,
    selectedId: state.selectedId,
    chip: state.chip,
    pose: state.pose,
    maxDisplacement: state.evaluation?.maxDisplacement ?? 0,
    foulId: state.foulId,
    pryArmed: state.pryArmed,
    pryUsesUsed: state.pryUsesUsed,
    unlocked: unlockedLevel(),
    view: { ...view, tilted },
    animating: state.anim !== null,
    animKind: state.anim?.kind ?? null,
    sticks: state.sticks.map((s) => ({ ...s })),
  }),
};
