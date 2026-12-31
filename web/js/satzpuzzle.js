// Exercise 5: Satz-Puzzle (Section 10 of PHONIA_Frontend_Uebergabe.md, 30.12.2026)
// - Top-down view onto a wooden table in a Village house with a 12-piece puzzle per sentence [FEST]
// - pieces = result.score >= sehr_gut ? 12 : Math.round(result.score * 12); shown = Math.max(previousPieces, pieces) [FEST/VORSCHLAG]
// - Worse second attempt NEVER takes away earned pieces (score 0.5 -> 6 of 12 pieces) [FEST]
// - At most ONE word highlighted (lowest word score), never coloring the whole sentence [FEST]
// - Sentence remains readable during recording [FEST]
// - After 3 attempts, full picture is shown briefly with auto-completed missing pieces rendered pale (.pale) [FEST]
import { Voice } from './voice.js';
import { add } from './licht.js';
import { mountExerciseShell, AnalysisClient, scoreToLevel, emitAttemptResult, friendlyErrorMessage } from './phonia_core.js';

const Q = new URLSearchParams(location.search), demo = Q.has('demo');
if (self !== top) document.body.classList.add('frame');
const $ = s => document.querySelector(s);

let cfg = null;
const shell = await mountExerciseShell({
  exerciseId: 'satzpuzzle',
  title: 'Satz-Puzzle',
  usesBackend: true,
  defaultSignVideoUrl: 'signs/satz.mp4',
  onConfigChange: updated => {
    cfg = updated;
    $('#privacy-line').textContent = shell.privacyText();
  }
});
cfg = shell.cfg;

const voice = new Voice();

// Deterministic scatter offsets so scattered pieces look naturally arranged around the wooden frame
const SCATTER = [
  [-26, -18, -11], [14, -24, 8], [-18, 20, 9], [24, -16, -9],
  [-28, 14, 12], [18, 22, -7], [-16, -22, -8], [26, 16, 10],
  [-22, 24, -10], [20, -20, 7], [-14, 18, 11], [24, 22, -12]
];

// Order in which pieces snap in (outer corners -> edges -> focal center), so partial progress frames the scene clearly
const SNAP_ORDER = [0, 3, 8, 11, 1, 2, 4, 7, 9, 10, 5, 6];

const PZ = {
  sentIdx: 0,
  attempt: 1,
  shownPieces: 0,
  palePieces: false,
  weakestWord: null,
  recording: false,
  evaluating: false
};

function totalPieces() {
  return cfg.satzpuzzle.pieces || 12;
}

function currentSentence() {
  return cfg.satzpuzzle.sentences[PZ.sentIdx] || cfg.satzpuzzle.sentences[0];
}

// Formula directly from Section 10 (exported on window for deterministic verification)
export function computePuzzlePieces(score, prevPieces, cfgObj = cfg) {
  const N = cfgObj?.satzpuzzle?.pieces || 12;
  const sg = cfgObj?.scoreLevels?.sehr_gut ?? 0.85;
  const pieces = score >= sg ? N : Math.round(score * N);
  return Math.max(prevPieces, Math.max(0, Math.min(N, pieces)));
}

function renderTabs() {
  const bar = $('#stage-tabs');
  // Feature the first 3 demo sentences directly as tabs + dropdown if user wants sentences 4-10
  const list = cfg.satzpuzzle.sentences;
  bar.innerHTML = list.slice(0, 3).map((s, idx) =>
    `<button type="button" class="ph-st-btn ${idx === PZ.sentIdx ? 'on' : ''}" data-idx="${idx}">Puzzle ${idx + 1}</button>`
  ).join('') + (list.length > 3 ? `
    <select id="pz-more-sel" class="ph-st-btn ${PZ.sentIdx >= 3 ? 'on' : ''}" aria-label="Weitere Sätze aus dem Korpus">
      <option value="">Weitere Sätze (4-${list.length})...</option>
      ${list.slice(3).map((s, i) => `<option value="${i + 3}" ${PZ.sentIdx === i + 3 ? 'selected' : ''}>Satz ${i + 4}: ${s.text.slice(0, 26)}...</option>`).join('')}
    </select>
  ` : '');

  bar.querySelectorAll('[data-idx]').forEach(b => {
    b.onclick = () => { PZ.sentIdx = +b.dataset.idx; loadSentence(); };
  });
  const sel = bar.querySelector('#pz-more-sel');
  if (sel) {
    sel.onchange = () => {
      if (sel.value !== '') { PZ.sentIdx = +sel.value; loadSentence(); }
    };
  }
}

function renderSentenceHTML() {
  const s = currentSentence();
  const focus = PZ.weakestWord ? PZ.weakestWord.toLowerCase().replace(/[.,!?]/g, '') : null;
  let highlightedOnce = false;
  // Section 10: Highlight AT MOST ONE word (the one with lowest score), NEVER color the whole sentence!
  const tokens = s.text.split(/\s+/).map(tok => {
    const clean = tok.toLowerCase().replace(/[.,!?]/g, '');
    if (focus && !highlightedOnce && clean === focus) {
      highlightedOnce = true;
      return `<span class="pz-focus-word">${tok}</span>`;
    }
    return tok;
  });
  $('#pz-sentence').innerHTML = tokens.join(' ');
}

function renderBoard() {
  const board = $('#pz-board');
  const s = currentSentence();
  const N = totalPieces();
  const cols = 4, rows = Math.ceil(N / cols);
  const imgUrl = s.image.replace(/^\/+/, '');

  const activeSet = new Set(SNAP_ORDER.slice(0, PZ.shownPieces));

  board.innerHTML = Array.from({ length: N }, (_, idx) => {
    const c = idx % cols, r = Math.floor(idx / cols);
    const bx = cols > 1 ? (c / (cols - 1)) * 100 : 0;
    const by = rows > 1 ? (r / (rows - 1)) * 100 : 0;
    const [sx, sy, sr] = SCATTER[idx % SCATTER.length];

    let stateCls = 'scattered';
    if (activeSet.has(idx)) stateCls = 'placed';
    else if (PZ.palePieces) stateCls = 'pale';

    return `<div class="pz-slot">
      <div class="pz-piece ${stateCls}" style="background-image:url('${imgUrl}');background-position:${bx}% ${by}%;--sx:${sx}px;--sy:${sy}px;--sr:${sr}deg"></div>
    </div>`;
  }).join('');
}

function updateHeader(statusText, statusCls, hintText) {
  const N = totalPieces();
  const st = $('#pz-status');
  st.className = 'ph-status-tag ' + statusCls;
  st.innerHTML = `<span class="ph-rec-dot"></span>${statusText}`;
  $('#pz-meta').textContent = `Teile: ${PZ.shownPieces} / ${N} · Versuch ${PZ.attempt}/${cfg.maxAttempts || 3}`;
  $('#pz-hint').textContent = hintText;
  $('#privacy-line').textContent = shell.privacyText();
  renderSentenceHTML();
}

function loadSentence() {
  renderTabs();
  const s = currentSentence();
  PZ.attempt = 1;
  PZ.shownPieces = 0;
  PZ.palePieces = false;
  PZ.weakestWord = null;
  PZ.recording = false;
  PZ.evaluating = false;
  shell.setSignVideo(s.signVideoUrl || 'signs/satz.mp4');
  renderBoard();
  updateHeader('Bereit', '', 'Drücke Start und sprich den Satz in deinem Tempo.');
  renderControls('ready');
}

function renderControls(mode) {
  const row = $('#row');
  if (mode === 'ready') {
    row.innerHTML = `<button type="button" class="btn" id="btn-start">${demo ? 'Beispielsatz sprechen' : 'Start'}</button>`;
    row.querySelector('#btn-start').onclick = startRecording;
  } else if (mode === 'recording') {
    row.innerHTML = `<button type="button" class="btn rec-active" id="btn-stop">Fertig gesprochen</button>`;
    row.querySelector('#btn-stop').onclick = finishRecording;
  } else if (mode === 'evaluating') {
    row.innerHTML = '';
  } else if (mode === 'next') {
    const hasNext = PZ.sentIdx + 1 < cfg.satzpuzzle.sentences.length;
    row.innerHTML = `
      <button type="button" class="btn" id="btn-next">${hasNext ? 'Nächstes Puzzle' : 'Von vorn beginnen'}</button>
      <a class="btn quiet" href="index.html${demo ? '?demo' : ''}" style="text-decoration:none">Ins Dorf</a>
    `;
    row.querySelector('#btn-next').focus({ preventScroll: true });
    row.querySelector('#btn-next').onclick = () => {
      PZ.sentIdx = hasNext ? PZ.sentIdx + 1 : 0;
      loadSentence();
    };
  }
}

async function startRecording() {
  try {
    if (!voice.open) await voice.start({ mic: !demo });
  } catch {
    updateHeader('Kein Mikrofon', 'think', 'Bitte Mikrofon im Browser erlauben und Start drücken.');
    return;
  }
  PZ.recording = true;
  // Sentence stays clearly readable while recording!
  updateHeader('Aufnahme läuft', 'rec', 'Sprich jetzt den Satz oben vor.');
  renderControls('recording');

  voice.beginCapture({
    autoStopSilenceMs: 1350,
    maxDurationMs: 10000,
    onAutoStop: () => { if (PZ.recording) finishRecording(); }
  });

  if (demo) {
    await voice.playToneSequence([
      { hz: 190, gain: 0.14, ms: 900 },
      { hz: 205, gain: 0.14, ms: 950 }
    ]);
    if (PZ.recording) finishRecording();
  }
}

function pickWeakestWord(res, sentObj) {
  if (Array.isArray(res.words) && res.words.length > 0) {
    let worst = res.words[0];
    for (const w of res.words) {
      if (typeof w.score === 'number' && w.score < worst.score) worst = w;
    }
    return worst;
  }
  return null;
}

async function finishRecording() {
  if (!PZ.recording) return;
  PZ.recording = false;
  PZ.evaluating = true;
  const cap = voice.finishCapture();
  const s = currentSentence();
  renderControls('evaluating');

  const thinkTimer = setTimeout(() => {
    if (PZ.evaluating) updateHeader('Auswertung läuft...', 'think', 'Die Puzzleteile werden zugeordnet...');
  }, 300);

  const res = await AnalysisClient.analyze(cap.wav, {
    exerciseId: 'satzpuzzle',
    itemId: s.id,
    targetType: 'sentence',
    targetText: s.text,
    language: 'de'
  });
  clearTimeout(thinkTimer);
  PZ.evaluating = false;

  // Section 2.5: unreliable or audio error NEVER counts as an attempt
  if (res.status !== 'ok' || res.reliable === false || typeof res.score !== 'number') {
    updateHeader('Bitte wiederholen', 'think', friendlyErrorMessage(res));
    renderControls('ready');
    return;
  }

  const simTag = res.mode === 'simulation' ? ' · Simulation' : '';
  const N = totalPieces();
  const lvl = scoreToLevel(res.score, cfg);
  PZ.shownPieces = computePuzzlePieces(res.score, PZ.shownPieces, cfg);

  // Completed puzzle (>= sehr_gut -> 12/12 pieces!)
  if (PZ.shownPieces >= N) {
    PZ.weakestWord = null;
    PZ.palePieces = false;
    renderBoard();
    add();
    emitAttemptResult({ exerciseId: 'satzpuzzle', itemId: s.id, attempt: PZ.attempt, level: lvl, score: res.score, skipped: false });
    updateHeader('Puzzle vollständig!' + simTag, 'ok', 'Sehr gut verständlich gesprochen — alle 12 Teile liegen!');
    renderControls('next');
    return;
  }

  // Highlight AT MOST ONE word (the one with lowest score)
  const worst = pickWeakestWord(res, s);
  PZ.weakestWord = worst ? worst.text : null;
  const customHint = (PZ.weakestWord && s.focusHints?.[PZ.weakestWord]) || res.hint?.text || (PZ.weakestWord ? `Sprich das markierte Wort „${PZ.weakestWord}“ besonders ruhig aus.` : 'Sprich noch einmal ruhig weiter, um die restlichen Teile zu ergänzen.');

  const maxTries = cfg.maxAttempts || 3;
  if (PZ.attempt < maxTries) {
    emitAttemptResult({ exerciseId: 'satzpuzzle', itemId: s.id, attempt: PZ.attempt, level: lvl, score: res.score, skipped: false });
    PZ.attempt += 1;
    renderBoard();
    updateHeader(`${PZ.shownPieces} von ${N} Teilen liegen${simTag}`, 'think', customHint);
    renderControls('ready');
    return;
  }

  // After 3rd attempt: show full picture with auto-completed missing pieces rendered pale (.pale) [FEST]
  emitAttemptResult({ exerciseId: 'satzpuzzle', itemId: s.id, attempt: PZ.attempt, level: lvl, score: res.score, skipped: true });
  PZ.palePieces = true;
  renderBoard();
  updateHeader(`${PZ.shownPieces} erreicht · Bild ergänzt${simTag}`, 'ok', 'Weiter geht’s! Die ergänzten Teile sind blass dargestellt.');
  renderControls('next');
}

loadSentence();
setTimeout(() => $('.veil').classList.add('gone'), 180);
window.PHONIA_SATZPUZZLE = { PZ, computePuzzlePieces, loadSentence };
