// Exercise 3: Ballonfahrt (Section 8 of PHONIA_Frontend_Uebergabe.md, 30.12.2026)
// - Higher pitch -> rises, lower pitch -> sinks; loudness NEVER moves the balloon [FEST]
// - Without detectable pitch (pauses, "s", "f"), balloon strictly holds its current height [FEST]
// - Semitone mapping from personal userLowHz..userHighHz with minRangeSemitones >= 4 [FEST/VORSCHLAG]
// - Visible target flight corridor (Bahn) with share of speaking time inside the corridor [FEST]
import { stage, Assets, Container, Sprite, MeshPlane, Graphics, painted, glowTexture, glow, Sparks, clamp, mix, rnd } from './stage.js';
import { Voice } from './voice.js';
import { add } from './licht.js';
import { mountExerciseShell, loadEndpoints, loadCalibration, saveCalibration, scoreToLevel, emitAttemptResult } from './phonia_core.js';
import { evaluateFlightProsody } from './adapters/prosody_ballon.js';

const Q = new URLSearchParams(location.search), demo = Q.has('demo');
if (self !== top) document.body.classList.add('frame');
const $ = s => document.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms));

let cfg = null;
const shell = await mountExerciseShell({
  exerciseId: 'ballon',
  title: 'Ballonfahrt',
  usesBackend: false,
  defaultSignVideoUrl: 'signs/fliegen.mp4',
  onConfigChange: updated => { cfg = updated; drawCorridor(); }
});
cfg = shell.cfg;
$('#privacy-line').textContent = shell.privacyText();

const { app, world, cam, W, H } = await stage();
const [back, map, btex] = await Promise.all(['img/flight_back.jpg', 'img/flight_map.png', 'img/balloon.png'].map(f => Assets.load(f)));
const land = painted(back, map, W, H, null);
world.addChild(land);

const G = glowTexture();
const corridorGfx = new Graphics();
const trailGfx = new Graphics();
world.addChild(corridorGfx, trailGfx);

const bal = new Container(), mesh = new MeshPlane({ texture: btex, verticesX: 9, verticesY: 17 });
mesh.scale.set(270 / btex.width); bal.pivot.set(135, 165);
const inner = glow(G, 210, .28, 0xffb060), flame = glow(G, 58, .65, 0xffd890), halo = glow(G, 480, .12, 0xffb65c);
inner.position.set(135, 222); flame.position.set(135, 296); halo.position.set(135, 195);
bal.addChild(halo, mesh, inner, flame);
world.addChild(bal);
const air = new Sparks(world, G, 220);

const Y_TOP = 115, Y_BOT = 475; // Safe sky vertical range in 1344x756 world
const X_START = 220, X_END = 1120;

let calib = loadCalibration();
const voice = new Voice();

const semitones = (hz, ref) => 12 * Math.log2(hz / ref);

function pitchToNormY(pitchHz) {
  const low = Math.max(65, calib.userLowHz || 125);
  const high = Math.max(low + 5, calib.userHighHz || 235);
  const minSt = cfg.ballon.minRangeSemitones || 4;
  const rangeSt = Math.max(minSt, semitones(high, low));
  return clamp(semitones(pitchHz, low) / rangeSt, 0, 1); // 0 bottom, 1 top
}

function normToWorldY(yNorm) {
  return mix(Y_BOT, Y_TOP, clamp(yNorm, 0, 1));
}

function targetCurveNorm(curveKind, u) {
  if (curveKind === 'flat') return 0.5;
  if (curveKind === 'hill') return 0.25 + 0.58 * Math.sin(Math.PI * u);
  if (curveKind === 'fall') return u < 0.55 ? 0.62 : mix(0.62, 0.2, (u - 0.55) / 0.45);
  if (curveKind === 'rise') return u < 0.55 ? 0.32 : mix(0.32, 0.82, (u - 0.55) / 0.45);
  if (curveKind === 'peak_mid') return 0.32 + 0.5 * Math.exp(-Math.pow((u - 0.48) / 0.18, 2));
  return 0.5;
}

const B = {
  stageIdx: 0,
  flying: false,
  elapsed: 0,
  x: X_START,
  y: normToWorldY(0.5),
  targetY: normToWorldY(0.5),
  vy: 0,
  s: 0.54,
  voicedMs: 0,
  inBandMs: 0,
  trail: []
};

function currentStage() {
  return cfg.ballon.stages[B.stageIdx] || cfg.ballon.stages[0];
}

function bandHalfHeightWorld() {
  const st = currentStage();
  const tier = st.id.startsWith('f1') ? 0 : (st.id.startsWith('f2') ? 1 : 2);
  const ratio = (cfg.ballon.bandWidthRatio || [0.34, 0.24, 0.2])[tier] || 0.28;
  return (Y_BOT - Y_TOP) * ratio * 0.5;
}

function drawCorridor() {
  const st = currentStage();
  const halfH = bandHalfHeightWorld();
  corridorGfx.clear();
  const N = 44;
  const topPts = [], botPts = [], midPts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = mix(X_START, X_END, u);
    const cy = normToWorldY(targetCurveNorm(st.curve, u));
    topPts.push([x, cy - halfH]);
    botPts.push([x, cy + halfH]);
    midPts.push([x, cy]);
  }
  // Translucent golden sky corridor
  corridorGfx.moveTo(topPts[0][0], topPts[0][1]);
  for (let i = 1; i <= N; i++) corridorGfx.lineTo(topPts[i][0], topPts[i][1]);
  for (let i = N; i >= 0; i--) corridorGfx.lineTo(botPts[i][0], botPts[i][1]);
  corridorGfx.closePath().fill({ color: 0xffe4a3, alpha: 0.22 });

  // Clear upper & lower boundary rails (distinguishable in grayscale too!)
  for (const rail of [topPts, botPts]) {
    for (let i = 0; i < N; i += 2) {
      corridorGfx.moveTo(rail[i][0], rail[i][1]).lineTo(rail[i + 1][0], rail[i + 1][1]);
    }
    corridorGfx.stroke({ width: 3, color: 0xfff6e0, alpha: 0.85, cap: 'round' });
  }
  // Center guide line
  corridorGfx.moveTo(midPts[0][0], midPts[0][1]);
  for (let i = 1; i <= N; i++) corridorGfx.lineTo(midPts[i][0], midPts[i][1]);
  corridorGfx.stroke({ width: 2, color: 0xffcf7a, alpha: 0.55 });
}

let T = 0;
app.ticker.add(k => {
  const dt = Math.min(.05, k.deltaMS / 1000), L = voice.live;
  T += dt;
  land.u.uTime = T;

  if (B.flying) {
    const st = currentStage();
    const dur = st.durationSec || 6;
    // Advance horizontally smoothly while flying
    B.elapsed = Math.min(dur, B.elapsed + dt);
    const u = clamp(B.elapsed / dur, 0, 1);
    B.x = mix(X_START, X_END, u);

    // CRITICAL Section 8 rules:
    // 1. ONLY pitchHz moves targetY — loudness NEVER moves targetY!
    // 2. When pitchHz is null (pauses, "s", "f"), balloon strictly holds its current height!
    if (L.isVoice && L.pitchHz !== null) {
      const yNorm = pitchToNormY(L.pitchHz);
      B.targetY = normToWorldY(yNorm);
    }

    // Smooth vertical spring without octave jumps
    B.vy += ((B.targetY - B.y) * 18 - B.vy * 7) * dt;
    B.y = clamp(B.y + B.vy * dt, Y_TOP - 25, Y_BOT + 25);

    const centerCurveY = normToWorldY(targetCurveNorm(st.curve, u));
    const inBand = Math.abs(B.y - centerCurveY) <= bandHalfHeightWorld();

    if (L.isVoice) {
      B.voicedMs += dt * 1000;
      if (inBand) B.inBandMs += dt * 1000;
    }

    const pct = B.voicedMs > 80 ? Math.round((B.inBandMs / B.voicedMs) * 100) : 0;
    $('#inband-pct').textContent = `In der Bahn: ${pct} %`;
    const pill = $('#track-state');
    if (!L.isVoice) {
      pill.textContent = 'Hält Höhe (Pause)';
      pill.className = 'bal-track-pill';
    } else if (inBand) {
      pill.textContent = 'In der Bahn';
      pill.className = 'bal-track-pill in';
    } else {
      pill.textContent = B.y < centerCurveY ? 'Etwas tiefer' : 'Etwas höher';
      pill.className = 'bal-track-pill';
    }

    if (L.pitchHz !== null) {
      $('#pitch-readout').textContent = `Tonhöhe: ${Math.round(L.pitchHz)} Hz`;
    }

    B.trail.push([B.x, B.y, inBand]);
    trailGfx.clear();
    for (let i = 1; i < B.trail.length; i++) {
      const a = B.trail[i - 1], b = B.trail[i];
      trailGfx.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 4.5, color: b[2] ? 0x7be068 : 0xffb35c, alpha: 0.9, cap: 'round' });
    }

    if (B.elapsed >= dur) {
      finishFlight();
    }
  }

  // Gentle idle sway (strictly constant flame/envelope — NOT driven by loudness!)
  bal.position.set(B.x, B.y + Math.sin(T * 1.4) * 2);
  bal.scale.set(B.s);
  bal.rotation = clamp(-B.vy * 0.0007, -0.1, 0.1);
  flame.alpha = 0.65 + 0.12 * Math.sin(T * 14);
  air.tick(dt);
});

function renderTabs() {
  const bar = $('#stage-tabs');
  bar.innerHTML = cfg.ballon.stages.map((st, idx) =>
    `<button type="button" class="ph-st-btn ${idx === B.stageIdx ? 'on' : ''}" data-idx="${idx}">${st.label}</button>`
  ).join('');
  bar.querySelectorAll('[data-idx]').forEach(btn => {
    btn.onclick = () => {
      B.stageIdx = +btn.dataset.idx;
      B.flying = false;
      loadStage();
    };
  });
}

function updateCalibDisplay() {
  $('#pitch-readout').textContent = `Umfang: ${Math.round(calib.userLowHz)} bis ${Math.round(calib.userHighHz)} Hz`;
}

function loadStage() {
  renderTabs();
  const st = currentStage();
  B.flying = false;
  B.elapsed = 0;
  B.voicedMs = 0;
  B.inBandMs = 0;
  B.trail = [];
  trailGfx.clear();
  B.x = X_START;
  const startY = normToWorldY(targetCurveNorm(st.curve, 0));
  B.y = startY;
  B.targetY = startY;
  drawCorridor();

  $('#bal-status').textContent = st.graded ? 'Bereit' : 'Freie Übung (Stufe 3)';
  $('#bal-status').className = 'ph-status-tag';
  $('#bal-prompt').textContent = st.prompt;
  $('#bal-sub').textContent = st.sub;
  $('#track-state').textContent = 'Bahn bereit';
  $('#track-state').className = 'bal-track-pill';
  $('#inband-pct').textContent = 'In der Bahn: 0 %';
  updateCalibDisplay();
  shell.setSignVideo(st.signVideoUrl || null);

  $('#row').innerHTML = `<button type="button" class="btn" id="btn-fly">${demo ? 'Beispielflug starten' : 'Start'}</button>`;
  $('#row #btn-fly').onclick = startFlight;
}

async function runPitchCalibration() {
  try {
    if (!voice.open) await voice.start({ mic: !demo });
  } catch {
    $('#bal-sub').textContent = 'Bitte Mikrofon im Browser freigeben.';
    return;
  }
  $('#bal-status').textContent = 'Schritt 1/2: Tiefe Stimme';
  $('#bal-status').className = 'ph-status-tag rec';
  $('#bal-prompt').textContent = 'mmm (bequem tief)';
  $('#bal-sub').textContent = 'Summe kurz einen bequemen tiefen Ton.';
  $('#row').innerHTML = '';

  if (demo) voice.playToneSequence([{ hz: 130, gain: 0.12, ms: 1400 }]);
  const lowHz = await captureMedianPitch(1600, 130);

  $('#bal-status').textContent = 'Schritt 2/2: Hohe Stimme';
  $('#bal-prompt').textContent = 'mmm (bequem hoch)';
  $('#bal-sub').textContent = 'Summe jetzt einen bequemen höheren Ton.';
  if (demo) voice.playToneSequence([{ hz: 245, gain: 0.12, ms: 1400 }]);
  const highHz = await captureMedianPitch(1600, 240);

  const lo = Math.min(lowHz, highHz);
  const hi = Math.max(lowHz + 15, highHz);
  calib = saveCalibration({ userLowHz: Math.round(lo), userHighHz: Math.round(hi), calibratedPitch: true });
  loadStage();
}

function captureMedianPitch(ms, fallbackHz) {
  return new Promise(resolve => {
    const vals = [];
    const unsub = voice.on(f => { if (f.pitchHz) vals.push(f.pitchHz); });
    setTimeout(() => {
      unsub();
      if (vals.length >= 3) {
        vals.sort((a, b) => a - b);
        resolve(vals[Math.floor(vals.length / 2)]);
      } else {
        resolve(fallbackHz);
      }
    }, ms);
  });
}

$('#btn-calib').onclick = runPitchCalibration;

async function startFlight() {
  try {
    if (!voice.open) await voice.start({ mic: !demo });
  } catch {
    $('#bal-sub').textContent = 'Kein Mikrofon gefunden. Bitte Zugriff erlauben.';
    return;
  }
  const st = currentStage();
  B.elapsed = 0;
  B.voicedMs = 0;
  B.inBandMs = 0;
  B.trail = [];
  trailGfx.clear();
  B.x = X_START;
  B.y = normToWorldY(targetCurveNorm(st.curve, 0));
  B.targetY = B.y;
  B.flying = true;
  voice.beginCapture({ autoStopSilenceMs: 0, maxDurationMs: Math.round((st.durationSec || 6) * 1000 + 1500) });

  $('#bal-status').textContent = 'Flug läuft';
  $('#bal-status').className = 'ph-status-tag rec';
  $('#row').innerHTML = `<button type="button" class="btn quiet" id="btn-cancel">Neu ansetzen</button>`;
  $('#row #btn-cancel').onclick = () => loadStage();

  if (demo) {
    const lo = calib.userLowHz || 125, hi = calib.userHighHz || 235;
    const mid = Math.sqrt(lo * hi);
    if (st.curve === 'flat') voice.playToneSequence([{ hz: mid, gain: 0.12, ms: st.durationSec * 1000 }]);
    else if (st.curve === 'hill') voice.playToneSequence([{ hz: lo * 1.12, hzEnd: hi * 0.92, gain: 0.12, ms: st.durationSec * 500 }, { hz: hi * 0.92, hzEnd: lo * 1.12, gain: 0.12, ms: st.durationSec * 500 }]);
    else if (st.curve === 'fall') voice.playToneSequence([{ hz: mid * 1.1, gain: 0.12, ms: 2300 }, { hz: mid * 1.1, hzEnd: lo * 1.05, gain: 0.12, ms: 2000 }]);
    else if (st.curve === 'rise') voice.playToneSequence([{ hz: lo * 1.18, gain: 0.12, ms: 2300 }, { hz: lo * 1.18, hzEnd: hi * 0.94, gain: 0.12, ms: 2000 }]);
    else voice.playToneSequence([{ hz: lo * 1.18, hzEnd: hi * 0.9, gain: 0.12, ms: 2500 }, { hz: hi * 0.9, hzEnd: lo * 1.15, gain: 0.12, ms: 2600 }]);
  }
}

async function finishFlight() {
  B.flying = false;
  const cap = voice.finishCapture();
  const st = currentStage();
  if (B.voicedMs < 250) {
    $('#bal-status').textContent = 'Keine Stimme erkannt';
    $('#bal-status').className = 'ph-status-tag think';
    $('#bal-sub').textContent = 'Das habe ich nicht gut gehört. Dieser Versuch zählt nicht. Bitte noch einmal starten.';
    $('#row').innerHTML = `<button type="button" class="btn" id="btn-retry">Noch einmal</button>`;
    $('#row #btn-retry').onclick = startFlight;
    return;
  }

  const ratio = clamp(B.inBandMs / B.voicedMs, 0, 1);
  const pct = Math.round(ratio * 100);
  const lvl = st.graded ? scoreToLevel(ratio, cfg) : null;
  if (ratio >= 0.45 || !st.graded) add();
  air.burst(B.x, B.y, 32, { tint: 0xffdf9a });

  emitAttemptResult({
    exerciseId: 'ballon',
    itemId: st.id,
    attempt: 1,
    level: lvl,
    score: st.graded ? +ratio.toFixed(2) : null,
    skipped: false
  });

  $('#bal-status').textContent = st.graded ? `${pct} % in der Bahn` : `Frei geübt (${pct} % in der Bahn)`;
  $('#bal-status').className = 'ph-status-tag ok';
  $('#bal-sub').textContent = pct >= 65
    ? 'Schön gleichmäßig in der Bahn geflogen!'
    : 'Gute Annäherung! Folge der hellen Bahn ruhig mit deiner Tonhöhe.';

  try {
    const endpoints = await loadEndpoints();
    const extProsody = await evaluateFlightProsody(endpoints, cap.wav, st);
    if (extProsody && extProsody.hint) {
      $('#bal-sub').textContent += ` (Prosodie-Backend: ${extProsody.hint})`;
    }
  } catch {}

  const hasNext = B.stageIdx + 1 < cfg.ballon.stages.length;
  $('#row').innerHTML = `
    <button type="button" class="btn" id="btn-next">${hasNext ? 'Nächste Bahn' : 'Von vorn'}</button>
    <button type="button" class="btn quiet" id="btn-again">Bahn wiederholen</button>
    <a class="btn quiet" href="index.html${demo ? '?demo' : ''}" style="text-decoration:none">Ins Dorf</a>
  `;
  $('#row #btn-next').onclick = () => {
    B.stageIdx = hasNext ? B.stageIdx + 1 : 0;
    loadStage();
  };
  $('#row #btn-again').onclick = () => loadStage();
}

loadStage();
setTimeout(() => $('.veil').classList.add('gone'), 180);
window.PHONIA_BALLON = { B, voice, pitchToNormY, getCalib: () => calib };
