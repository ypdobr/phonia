// Exercise 4: Hüpfpfad (Section 9 of PHONIA_Frontend_Uebergabe.md, 30.12.2026)
// - Frog crosses 10 stepping stones across a painted marsh [FEST]
// - 10 words per round, each with its own clear picture [FEST]
// - sehr_gut / gut -> hop to next stone; fast / nochmal (try 1 or 2) -> stay + single hint (on fast frog leans/wiggles forward);
//   try 3 -> hop forward anyway ("Weiter geht's. Das Wort üben wir später noch mal."), counted honestly as "üben wir noch" [FEST]
// - reliable: false or recording error never consumes an attempt [FEST]
// - End summary always sums to 10 (e.g. "7 sehr gut · 2 gut · 1 üben wir noch") + direct retry of open words [FEST]
import { stage, Assets, Container, Sprite, Graphics, glowTexture, Sparks, clamp, mix } from './stage.js';
import { Voice } from './voice.js';
import { add } from './licht.js';
import { mountExerciseShell, AnalysisClient, scoreToLevel, emitAttemptResult, friendlyErrorMessage } from './phonia_core.js';

const Q = new URLSearchParams(location.search), demo = Q.has('demo');
if (self !== top) document.body.classList.add('frame');
const $ = s => document.querySelector(s);

let cfg = null;
const shell = await mountExerciseShell({
  exerciseId: 'huepfpfad',
  title: 'Hüpfpfad',
  usesBackend: true,
  defaultSignVideoUrl: 'signs/sprechen.mp4',
  onConfigChange: updated => { cfg = updated; }
});
cfg = shell.cfg;

const { app, world, W, H } = await stage(1344, 756, '#1c2620');
const backTex = await Assets.load('img/swamp_back.jpg');
let frogIdleTex = null, frogJumpTex = null;
try { frogIdleTex = await Assets.load('img/frog_idle.webp'); } catch {}
try { frogJumpTex = await Assets.load('img/frog_jump.webp'); } catch { frogJumpTex = frogIdleTex; }

const bg = new Sprite(backTex); bg.width = W; bg.height = H; world.addChild(bg);
const G = glowTexture();
const stonesGfx = new Graphics();
world.addChild(stonesGfx);

// 11 stone positions: index 0 = starting mossy bank stone, indices 1..10 = the 10 target stepping stones!
const STONES = Array.from({ length: 11 }, (_, i) => ({
  x: mix(130, 1215, i / 10),
  y: 468 + Math.sin(i * 1.15) * 26
}));

const frog = new Container();
let frogSprite = null;
const FROG_H = 112;
if (frogIdleTex) {
  frogSprite = new Sprite(frogIdleTex);
  frogSprite.anchor.set(0.5, 0.92);
  frogSprite.scale.set(FROG_H / frogIdleTex.height);
  frog.addChild(frogSprite);
} else {
  const fg = new Graphics();
  fg.ellipse(0, -34, 34, 28).fill({ color: 0x5c8a3c }).stroke({ width: 3, color: 0x284019 });
  fg.circle(14, -56, 9).fill({ color: 0xfff8e6 });
  fg.circle(16, -56, 4.5).fill({ color: 0x1e160e });
  frog.addChild(fg);
}
frog.position.set(STONES[0].x, STONES[0].y);
world.addChild(frog);
const sparks = new Sparks(world, G, 200);
const voice = new Voice();

// Clean high-contrast storybook SVG illustrations for all 30 words in Section 9
const WORD_ICONS = {
  ball: '<circle cx="48" cy="48" r="34" fill="#d85c3e" stroke="#3a2a1c" stroke-width="4"/><path d="M16 42 Q48 60 80 42 M28 19 Q48 48 68 77" fill="none" stroke="#fff6e2" stroke-width="4"/>',
  nut: '<path d="M30 44 C30 66 48 80 48 80 C48 80 66 66 66 44 Z" fill="#b6783a" stroke="#3a2a1c" stroke-width="4"/><path d="M26 44 C26 28 70 28 70 44 Z" fill="#6e441e" stroke="#3a2a1c" stroke-width="4"/><path d="M48 20 V29" stroke="#3a2a1c" stroke-width="4" stroke-linecap="round"/>',
  hare: '<ellipse cx="48" cy="60" rx="22" ry="18" fill="#c79c6b" stroke="#3a2a1c" stroke-width="4"/><path d="M38 44 C32 14 44 14 44 43 M52 43 C54 14 66 14 58 44" fill="#dfbe96" stroke="#3a2a1c" stroke-width="4"/><circle cx="55" cy="56" r="3" fill="#2e2014"/>',
  sun: '<circle cx="48" cy="48" r="21" fill="#f3b63f" stroke="#3a2a1c" stroke-width="4"/><path d="M48 12 V21 M48 75 V84 M12 48 H21 M75 48 H84 M22 22 L29 29 M67 67 L74 74 M74 22 L67 29 M29 67 L22 74" stroke="#d98a1e" stroke-width="4" stroke-linecap="round"/>',
  house: '<polygon points="48,16 18,44 78,44" fill="#b5573a" stroke="#3a2a1c" stroke-width="4"/><rect x="24" y="44" width="48" height="36" fill="#f7ead2" stroke="#3a2a1c" stroke-width="4"/><rect x="42" y="58" width="12" height="22" fill="#7c522b" stroke="#3a2a1c" stroke-width="3"/>',
  tree: '<rect x="42" y="56" width="12" height="26" fill="#7c522b" stroke="#3a2a1c" stroke-width="4"/><circle cx="48" cy="38" r="24" fill="#5c8a42" stroke="#3a2a1c" stroke-width="4"/>',
  car: '<path d="M22 54 L30 36 H66 L76 54 H82 V68 H16 V54 Z" fill="#4f7ea8" stroke="#3a2a1c" stroke-width="4"/><circle cx="30" cy="68" r="9" fill="#3a2a1c"/><circle cx="68" cy="68" r="9" fill="#3a2a1c"/>',
  bed: '<path d="M16 34 V74 M80 46 V74 M16 60 H80" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round"/><rect x="20" y="48" width="56" height="12" rx="4" fill="#d86f4b" stroke="#3a2a1c" stroke-width="3"/><ellipse cx="29" cy="44" rx="9" ry="5" fill="#fff8ec" stroke="#3a2a1c" stroke-width="3"/>',
  cow: '<rect x="24" y="34" width="48" height="36" rx="12" fill="#fff8ec" stroke="#3a2a1c" stroke-width="4"/><ellipse cx="48" cy="62" rx="18" ry="10" fill="#e8b4a6" stroke="#3a2a1c" stroke-width="3"/><path d="M24 34 L16 24 M72 34 L80 24" stroke="#8c6843" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="46" r="3.5" fill="#2e2014"/><circle cx="58" cy="46" r="3.5" fill="#2e2014"/>',
  moon: '<path d="M58 18 A30 30 0 1 0 76 66 A24 24 0 1 1 58 18 Z" fill="#f2c45a" stroke="#3a2a1c" stroke-width="4"/>',
  cat: '<polygon points="26,40 22,18 40,30" fill="#d48c46" stroke="#3a2a1c" stroke-width="4"/><polygon points="70,40 74,18 56,30" fill="#d48c46" stroke="#3a2a1c" stroke-width="4"/><circle cx="48" cy="52" r="24" fill="#e09b52" stroke="#3a2a1c" stroke-width="4"/><circle cx="40" cy="48" r="3" fill="#2e2014"/><circle cx="56" cy="48" r="3" fill="#2e2014"/>',
  fish: '<path d="M18 48 Q42 22 68 48 Q42 74 18 48 Z" fill="#e0883d" stroke="#3a2a1c" stroke-width="4"/><polygon points="68,48 84,32 84,64" fill="#c96b28" stroke="#3a2a1c" stroke-width="4"/><circle cx="32" cy="44" r="3.5" fill="#2e2014"/>',
  lamp: '<polygon points="30,20 66,20 76,48 20,48" fill="#f5c768" stroke="#3a2a1c" stroke-width="4"/><path d="M48 48 V76 M34 76 H62" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round"/>',
  ship: '<polygon points="16,56 80,56 68,74 28,74" fill="#8c5832" stroke="#3a2a1c" stroke-width="4"/><polygon points="48,18 48,52 72,48" fill="#fff8ec" stroke="#3a2a1c" stroke-width="4"/><line x1="48" y1="16" x2="48" y2="56" stroke="#3a2a1c" stroke-width="4"/>',
  fork: '<path d="M36 16 V40 M48 16 V40 M60 16 V40 M36 40 C36 52 60 52 60 40 M48 49 V80" fill="none" stroke="#5b6670" stroke-width="5" stroke-linecap="round"/>',
  flower: '<circle cx="48" cy="36" r="10" fill="#f2b838" stroke="#3a2a1c" stroke-width="3"/><circle cx="48" cy="18" r="9" fill="#d96248" stroke="#3a2a1c" stroke-width="3"/><circle cx="66" cy="36" r="9" fill="#d96248" stroke="#3a2a1c" stroke-width="3"/><circle cx="30" cy="36" r="9" fill="#d96248" stroke="#3a2a1c" stroke-width="3"/><circle cx="48" cy="54" r="9" fill="#d96248" stroke="#3a2a1c" stroke-width="3"/><line x1="48" y1="63" x2="48" y2="84" stroke="#4d7a38" stroke-width="5"/>',
  bird: '<ellipse cx="48" cy="52" rx="22" ry="16" fill="#5b8bb5" stroke="#3a2a1c" stroke-width="4"/><polygon points="70,48 84,52 70,57" fill="#e8a638" stroke="#3a2a1c" stroke-width="3"/><circle cx="60" cy="47" r="3" fill="#2e2014"/>',
  plate: '<circle cx="48" cy="48" r="32" fill="#fff8ec" stroke="#3a2a1c" stroke-width="4"/><circle cx="48" cy="48" r="20" fill="none" stroke="#b99b76" stroke-width="3"/>',
  jug: '<path d="M32 24 H60 L66 74 H28 Z" fill="#c77d48" stroke="#3a2a1c" stroke-width="4"/><path d="M60 32 C76 32 76 58 63 58" fill="none" stroke="#3a2a1c" stroke-width="5"/>',
  lion: '<circle cx="48" cy="48" r="30" fill="#b86b28" stroke="#3a2a1c" stroke-width="4"/><circle cx="48" cy="48" r="20" fill="#eab657" stroke="#3a2a1c" stroke-width="3"/><circle cx="41" cy="44" r="3" fill="#2e2014"/><circle cx="55" cy="44" r="3" fill="#2e2014"/>',
  butterfly: '<ellipse cx="30" cy="38" rx="16" ry="20" fill="#e08448" stroke="#3a2a1c" stroke-width="4"/><ellipse cx="66" cy="38" rx="16" ry="20" fill="#e08448" stroke="#3a2a1c" stroke-width="4"/><line x1="48" y1="20" x2="48" y2="74" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round"/>',
  sock: '<path d="M38 18 H60 V54 C60 66 48 74 34 74 C24 74 20 66 24 58 L38 50 Z" fill="#6b8e4e" stroke="#3a2a1c" stroke-width="4"/>',
  drop: '<path d="M48 16 C48 16 72 46 72 62 A24 24 0 1 1 24 62 C24 46 48 16 48 16 Z" fill="#6aa4c8" stroke="#3a2a1c" stroke-width="4"/>',
  hat: '<polygon points="48,14 20,74 76,74" fill="#b5573a" stroke="#3a2a1c" stroke-width="4"/>',
  cross: '<rect x="20" y="36" width="56" height="24" rx="8" fill="#f0c999" stroke="#3a2a1c" stroke-width="4"/><rect x="38" y="36" width="20" height="24" fill="#fff8ec" stroke="#3a2a1c" stroke-width="3"/>',
  chimney: '<rect x="34" y="38" width="28" height="42" fill="#9c4a32" stroke="#3a2a1c" stroke-width="4"/><circle cx="52" cy="24" r="8" fill="#d8d2c9"/><circle cx="62" cy="15" r="6" fill="#d8d2c9"/>',
  acorn: '<path d="M30 44 C30 68 48 80 48 80 C48 80 66 68 66 44 Z" fill="#b87838" stroke="#3a2a1c" stroke-width="4"/><rect x="26" y="32" width="44" height="14" rx="6" fill="#633c17" stroke="#3a2a1c" stroke-width="4"/>',
  star: '<polygon points="48,14 58,36 82,38 63,54 69,78 48,65 27,78 33,54 14,38 38,36" fill="#f2c45a" stroke="#3a2a1c" stroke-width="4"/>',
  croc: '<rect x="14" y="42" width="68" height="20" rx="8" fill="#558240" stroke="#3a2a1c" stroke-width="4"/><circle cx="28" cy="38" r="5" fill="#fff8ec" stroke="#3a2a1c" stroke-width="3"/>',
  key: '<circle cx="30" cy="48" r="14" fill="none" stroke="#c9962c" stroke-width="6"/><path d="M44 48 H80 V62 M68 48 V58" fill="none" stroke="#c9962c" stroke-width="6" stroke-linecap="round"/>'
};

function wordSVG(iconKey) {
  const body = WORD_ICONS[iconKey] || WORD_ICONS.star;
  return `<svg viewBox="0 0 96 96" role="img" aria-hidden="true">${body}</svg>`;
}

const HP = {
  setIdx: 0,
  words: [],          // active 10 words (or subset when retrying open words)
  fullRoundMode: true,
  idx: 0,
  attempt: 1,         // 1..3 per word (unreliable never increments this!)
  recording: false,
  evaluating: false,
  outcomes: []        // { word, status: 'sehr_gut' | 'gut' | 'offen' }
};

function drawSteppingStones() {
  stonesGfx.clear();
  const totalStones = HP.words.length;
  for (let i = 0; i <= totalStones; i++) {
    const pos = STONES[i] || STONES[STONES.length - 1];
    const outcome = i > 0 ? HP.outcomes[i - 1] : null;

    let fill = 0x877e73, stroke = 0x3b352e;
    if (i === 0) { fill = 0x6f7d5c; }
    else if (outcome?.status === 'sehr_gut') { fill = 0x5c8f42; stroke = 0xe8ffd9; }
    else if (outcome?.status === 'gut') { fill = 0x7ba35a; stroke = 0xd9ebc8; }
    else if (outcome?.status === 'offen') { fill = 0xb56d4f; stroke = 0xffe2d6; }

    // Shadow in water
    stonesGfx.ellipse(pos.x, pos.y + 8, 44, 18).fill({ color: 0x0e1412, alpha: 0.42 });
    // Stepping stone top
    stonesGfx.ellipse(pos.x, pos.y, 42, 17).fill({ color: fill }).stroke({ width: i === HP.idx ? 3.5 : 2.2, color: i === HP.idx ? 0xffcf7a : stroke });

    // Grayscale-accessible marker on completed stones: star/double ring for sehr_gut, check for gut, dot for offen
    if (outcome?.status === 'sehr_gut') {
      stonesGfx.circle(pos.x, pos.y - 1, 7).fill({ color: 0xfff8e6 });
    } else if (outcome?.status === 'gut') {
      stonesGfx.moveTo(pos.x - 6, pos.y).lineTo(pos.x - 1, pos.y + 5).lineTo(pos.x + 7, pos.y - 5).stroke({ width: 3, color: 0xfff8e6 });
    } else if (outcome?.status === 'offen') {
      stonesGfx.circle(pos.x, pos.y, 5).stroke({ width: 2.5, color: 0xfff8e6 });
    }
  }
}

let T = 0;
app.ticker.add(k => {
  const dt = Math.min(.05, k.deltaMS / 1000);
  T += dt;
  if (frogSprite && !HP.evaluating) {
    frogSprite.scale.y = (FROG_H / frogSprite.texture.height) * (1 + Math.sin(T * 2.6) * 0.014);
  }
  sparks.tick(dt);
});

function renderTabs() {
  const bar = $('#stage-tabs');
  bar.innerHTML = cfg.huepfpfad.sets.map((s, idx) =>
    `<button type="button" class="ph-st-btn ${idx === HP.setIdx ? 'on' : ''}" data-idx="${idx}">${s.label}</button>`
  ).join('');
  bar.querySelectorAll('[data-idx]').forEach(b => {
    b.onclick = () => {
      HP.setIdx = +b.dataset.idx;
      startSet(cfg.huepfpfad.sets[HP.setIdx].words.slice(0, cfg.huepfpfad.wordsPerRound || 10), true);
    };
  });
}

function startSet(wordList, isFullRound = true) {
  renderTabs();
  HP.words = wordList;
  HP.fullRoundMode = isFullRound;
  HP.idx = 0;
  HP.attempt = 1;
  HP.recording = false;
  HP.evaluating = false;
  HP.outcomes = [];
  frog.position.set(STONES[0].x, STONES[0].y);
  if (frogSprite && frogIdleTex) frogSprite.texture = frogIdleTex;
  drawSteppingStones();
  renderWordCard('Bereit', 'Drücke Start und sprich das Wort deutlich.');
}

function renderWordCard(stateLabel, message, statusClass = '') {
  const w = HP.words[HP.idx];
  shell.setSignVideo(w.signVideoUrl || 'signs/sprechen.mp4');
  $('#hp-panel').innerHTML = `
    <div class="hp-card">
      <div class="word-pic">${wordSVG(w.icon)}</div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="ph-status-tag ${statusClass}"><span class="ph-rec-dot"></span>${stateLabel}</span>
          <span style="font:800 13.5px Nunito,sans-serif">Stein ${HP.idx + 1} von ${HP.words.length} · Versuch ${HP.attempt}/${cfg.maxAttempts || 3}</span>
        </div>
        <div class="hp-word">${w.text}</div>
        <div class="hp-hint" id="hp-msg">${message}</div>
        <div class="ph-privacy">${shell.privacyText()}</div>
      </div>
    </div>
  `;

  const row = $('#row');
  if (HP.evaluating) {
    row.innerHTML = '';
  } else if (!HP.recording) {
    row.innerHTML = `<button type="button" class="btn" id="btn-rec">${demo ? 'Beispiel sprechen' : 'Start'}</button>`;
    row.querySelector('#btn-rec').onclick = beginWordRecording;
  } else {
    row.innerHTML = `<button type="button" class="btn rec-active" id="btn-done">Fertig gesprochen</button>`;
    row.querySelector('#btn-done').onclick = stopAndEvaluateWord;
  }
}

async function beginWordRecording() {
  try {
    if (!voice.open) await voice.start({ mic: !demo });
  } catch {
    renderWordCard('Kein Mikrofon', 'Bitte erlaube den Mikrofonzugriff im Browser.', 'think');
    return;
  }
  HP.recording = true;
  renderWordCard('Aufnahme läuft', 'Sprich jetzt das Wort.', 'rec');
  voice.beginCapture({
    autoStopSilenceMs: 1050,
    maxDurationMs: 6500,
    onAutoStop: () => { if (HP.recording) stopAndEvaluateWord(); }
  });

  if (demo) {
    await voice.playToneSequence([{ hz: 195, gain: 0.14, ms: 780 }]);
    if (HP.recording) stopAndEvaluateWord();
  }
}

async function stopAndEvaluateWord() {
  if (!HP.recording) return;
  HP.recording = false;
  HP.evaluating = true;
  const cap = voice.finishCapture();
  const w = HP.words[HP.idx];

  // Section 3.1: If evaluation takes >300 ms, animal visibly shows it is thinking
  const thinkTimer = setTimeout(() => {
    if (HP.evaluating) renderWordCard('Frosch überlegt...', 'Einen kleinen Moment.', 'think');
  }, 300);

  const res = await AnalysisClient.analyze(cap.wav, {
    exerciseId: 'huepfpfad',
    itemId: w.id,
    targetType: 'word',
    targetText: w.text,
    hintOverride: w.hint,
    language: 'de'
  });
  clearTimeout(thinkTimer);
  HP.evaluating = false;

  // Section 2.5 & 9: unreliable or audio error NEVER consumes an attempt!
  if (res.status !== 'ok' || res.reliable === false || typeof res.score !== 'number') {
    renderWordCard('Noch einmal probieren', friendlyErrorMessage(res), 'think');
    return;
  }

  const simTag = res.mode === 'simulation' ? ' · Simulation' : '';
  const lvl = scoreToLevel(res.score, cfg);
  const maxTries = cfg.maxAttempts || 3;

  if (lvl === 'sehr_gut' || lvl === 'gut') {
    emitAttemptResult({ exerciseId: 'huepfpfad', itemId: w.id, attempt: HP.attempt, level: lvl, score: res.score, skipped: false });
    HP.outcomes.push({ word: w, status: lvl });
    await hopToNextStone((lvl === 'sehr_gut' ? 'Sehr gut ausgesprochen!' : 'Gut ausgesprochen!') + simTag, false, simTag);
    return;
  }

  // fast or nochmal on attempt 1 or 2 -> stay on stone + 1 concrete hint (on fast, frog leans/wiggles forward!)
  if (HP.attempt < maxTries) {
    emitAttemptResult({ exerciseId: 'huepfpfad', itemId: w.id, attempt: HP.attempt, level: lvl, score: res.score, skipped: false });
    if (lvl === 'fast') {
      // Wiggle forward visibly so user sees little is missing [VORSCHLAG]
      gsap.timeline()
        .to(frog, { x: frog.x + 24, rotation: 0.14, duration: 0.18, ease: 'power2.out' })
        .to(frog, { x: STONES[HP.idx].x, rotation: 0, duration: 0.28, ease: 'elastic.out(1, 0.4)' });
    }
    HP.attempt += 1;
    const oneHint = res.hint?.text || w.hint;
    renderWordCard((lvl === 'fast' ? 'Fast geschafft' : 'Noch ein Versuch') + simTag, oneHint, 'think');
    return;
  }

  // Attempt 3 with fast or nochmal -> hop forward anyway, counted honestly as "üben wir noch" (skipped: true) [FEST]
  emitAttemptResult({ exerciseId: 'huepfpfad', itemId: w.id, attempt: HP.attempt, level: lvl, score: res.score, skipped: true });
  HP.outcomes.push({ word: w, status: 'offen' });
  await hopToNextStone('Weiter geht’s. Das Wort üben wir später noch mal.', true, simTag);
}

async function hopToNextStone(feedbackMsg, wasSkipped = false, simTag = '') {
  const fromPos = STONES[HP.idx] || STONES[0];
  const toPos = STONES[HP.idx + 1] || STONES[STONES.length - 1];
  drawSteppingStones();

  if (frogSprite && frogJumpTex) frogSprite.texture = frogJumpTex;
  const p = { u: 0 };
  await gsap.to(p, {
    u: 1,
    duration: 0.55,
    ease: 'power1.inOut',
    onUpdate() {
      frog.x = mix(fromPos.x, toPos.x, p.u);
      frog.y = mix(fromPos.y, toPos.y, p.u) - Math.sin(p.u * Math.PI) * 78;
    }
  });
  if (frogSprite && frogIdleTex) frogSprite.texture = frogIdleTex;
  if (!wasSkipped) sparks.burst(toPos.x, toPos.y - 30, 24, { tint: 0xffdf9a });

  if (HP.idx + 1 < HP.words.length) {
    HP.idx += 1;
    HP.attempt = 1;
    drawSteppingStones();
    renderWordCard((wasSkipped ? 'Nächstes Wort' : 'Sprung geschafft!') + simTag, feedbackMsg, 'ok');
  } else {
    showRoundSummary();
  }
}

function showRoundSummary() {
  add();
  drawSteppingStones();
  const nSehrGut = HP.outcomes.filter(o => o.status === 'sehr_gut').length;
  const nGut = HP.outcomes.filter(o => o.status === 'gut').length;
  const openWords = HP.outcomes.filter(o => o.status === 'offen').map(o => o.word);
  const nOffen = openWords.length;
  // Section 9: Honest summary — sum always equals HP.outcomes.length (10 in standard round)
  const headline = nSehrGut === HP.outcomes.length
    ? `${nSehrGut}/${HP.outcomes.length} sehr gut ausgesprochen`
    : `${nSehrGut} sehr gut · ${nGut} gut · ${nOffen} üben wir noch`;

  $('#hp-panel').innerHTML = `
    <div style="text-align:left">
      <span class="ph-status-tag ok">Runde abgeschlossen (${HP.outcomes.length} Wörter)</span>
      <h2 style="margin:8px 0 4px;font:650 clamp(24px,2.8vw,38px)/1.1 Fraunces,serif">${headline}</h2>
      <div class="summary-stones" aria-label="Ergebnis je Stein">
        ${HP.outcomes.map((o, i) => `
          <div class="sum-stone ${o.status}">
            <div>${i + 1}. ${o.word.text}</div>
            <small>${o.status === 'sehr_gut' ? 'sehr gut' : (o.status === 'gut' ? 'gut' : 'üben wir noch')}</small>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const hasNextSet = HP.setIdx + 1 < cfg.huepfpfad.sets.length;
  $('#row').innerHTML = `
    ${nOffen > 0 ? `<button type="button" class="btn" id="btn-open">Offene Wörter üben (${nOffen})</button>` : ''}
    <button type="button" class="btn ${nOffen > 0 ? 'quiet' : ''}" id="btn-next-set">${hasNextSet ? 'Nächster Wortsatz' : 'Satz neu starten'}</button>
    <a class="btn quiet" href="index.html${demo ? '?demo' : ''}" style="text-decoration:none">Ins Dorf</a>
  `;
  const openBtn = $('#row #btn-open');
  if (openBtn) openBtn.onclick = () => startSet(openWords, false);
  $('#row #btn-next-set').onclick = () => {
    if (hasNextSet) HP.setIdx += 1;
    startSet(cfg.huepfpfad.sets[HP.setIdx].words.slice(0, cfg.huepfpfad.wordsPerRound || 10), true);
  };
}

startSet(cfg.huepfpfad.sets[0].words.slice(0, cfg.huepfpfad.wordsPerRound || 10), true);
setTimeout(() => $('.veil').classList.add('gone'), 180);
window.PHONIA_HUEPFPFAD = { HP, voice, startSet };
