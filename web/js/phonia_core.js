// PHONIA Core (Stand 30.12.2026 — PHONIA_Frontend_Uebergabe.md Sections 1-5, 11):
// - Central configuration loader + team override drawer (no hardcoded thresholds)
// - 4-stage score mapping: sehr_gut (>=0.85), gut (>=0.65), fast (>=0.45), nochmal (<0.45)
// - Encapsulated AnalysisClient.analyze(audioBlob, request) with 8s timeout + complete 10-case Mock + POST /v1/analyses
// - AttemptResult emitter + calm accessible shell (background-off / high-contrast toggle, optional signVideoUrl slot without empty gaps, zero emojis)

import { resolveAnalysesUrl, postAnalyses } from './adapters/phoneme_analyses.js';

const OVERRIDE_KEY = 'phonia.cfg.override.v1';
const ATTEMPTS_KEY = 'phonia.attempts.v1';
const CALIB_KEY = 'phonia.calib.v1';

let BASE_CFG = null;
let ENDPOINTS_CFG = null;
let PUBLIC_RUNTIME = null;

async function fetchPublicRuntime(baseUrl) {
  if (PUBLIC_RUNTIME !== null) return PUBLIC_RUNTIME;
  const h = location.hostname || '';
  const isStatic = !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.surge.sh') || location.protocol === 'file:';
  const base = (baseUrl || (!isStatic ? location.origin : '') || '').trim().replace(/\/+$/, '');
  if (!base) {
    PUBLIC_RUNTIME = {};
    return PUBLIC_RUNTIME;
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2200);
  try {
    const r = await fetch(`${base}/api/public-config`, { signal: ctrl.signal });
    clearTimeout(t);
    PUBLIC_RUNTIME = r.ok ? await r.json() : {};
  } catch {
    clearTimeout(t);
    PUBLIC_RUNTIME = {};
  }
  return PUBLIC_RUNTIME;
}

export function invalidateSharedCache() {
  ENDPOINTS_CFG = null;
  PUBLIC_RUNTIME = null;
}

export async function loadEndpoints() {
  if (!ENDPOINTS_CFG) {
    let raw = { backendBaseUrl: '', autoSameOriginBackend: true, modules: {} };
    try {
      raw = await (await fetch('config/endpoints.json')).json();
    } catch {}
    const pub = await fetchPublicRuntime(raw.backendBaseUrl);
    if (pub && typeof pub.showFotomodul === 'boolean') {
      raw.modules = raw.modules || {};
      raw.modules.mouth_fotomodul = Object.assign({ enabled: true, path: '/v1/fotomodul' }, raw.modules.mouth_fotomodul, { showInVillage: pub.showFotomodul });
    }
    if (pub && pub.prosodyMode) {
      raw.modules = raw.modules || {};
      raw.modules.prosody_ballon = Object.assign({ path: '/v1/prosody' }, raw.modules.prosody_ballon, { mode: pub.prosodyMode });
    }
    ENDPOINTS_CFG = raw;
  }
  return ENDPOINTS_CFG;
}

export async function loadPhoniaConfig() {
  if (!BASE_CFG) {
    BASE_CFG = await (await fetch('js/phonia_config.json')).json();
  }
  const ep = await loadEndpoints();
  const pub = await fetchPublicRuntime(ep.backendBaseUrl);
  const merged = structuredClone(BASE_CFG);
  if (pub && pub.configPatch) {
    deepMerge(merged, pub.configPatch);
  }
  let ov = {};
  try { ov = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}'); } catch {}
  return deepMerge(merged, ov);
}

export function saveConfigOverride(patch) {
  let cur = {};
  try { cur = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}'); } catch {}
  const next = deepMerge(cur, patch);
  try { localStorage.setItem(OVERRIDE_KEY, JSON.stringify(next)); } catch {}
  return next;
}

export function resetConfigOverride() {
  try { localStorage.removeItem(OVERRIDE_KEY); } catch {}
}

function deepMerge(target, src) {
  if (!src || typeof src !== 'object') return target;
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      deepMerge(target[k], v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

export function loadCalibration() {
  try {
    return Object.assign({ noiseFloorDbfs: null, userLowHz: 125, userHighHz: 235, calibratedPitch: false }, JSON.parse(localStorage.getItem(CALIB_KEY) || '{}'));
  } catch {
    return { noiseFloorDbfs: null, userLowHz: 125, userHighHz: 235, calibratedPitch: false };
  }
}

export function saveCalibration(patch) {
  const next = Object.assign(loadCalibration(), patch);
  try { localStorage.setItem(CALIB_KEY, JSON.stringify(next)); } catch {}
  return next;
}

// Section 2.4: Translate 0..1 score into the 4 mandatory levels
export function scoreToLevel(score, cfg) {
  if (typeof score !== 'number' || Number.isNaN(score)) return null;
  const L = cfg?.scoreLevels || { sehr_gut: 0.85, gut: 0.65, fast: 0.45 };
  if (score >= L.sehr_gut) return 'sehr_gut';
  if (score >= L.gut) return 'gut';
  if (score >= L.fast) return 'fast';
  return 'nochmal';
}

export const LEVEL_LABELS = {
  sehr_gut: 'Sehr gut',
  gut: 'Gut',
  fast: 'Fast da',
  nochmal: 'Noch einmal'
};

// Section 11: Emit AttemptResult at the end of an attempt
export function emitAttemptResult({ exerciseId, itemId, attempt, level, score, skipped = false }) {
  const result = {
    exerciseId,
    itemId,
    attempt,
    level: level ?? null,
    score: typeof score === 'number' ? +score.toFixed(3) : null,
    skipped: Boolean(skipped),
    timestamp: new Date().toISOString()
  };
  try {
    const arr = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || '[]');
    arr.unshift(result);
    if (arr.length > 60) arr.length = 60;
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(arr));
  } catch {}
  window.PHONIA_LAST_ATTEMPT = result;
  window.dispatchEvent(new CustomEvent('phonia:attempt', { detail: result }));
  return result;
}

export function getAttemptHistory() {
  try { return JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || '[]'); } catch { return []; }
}

// Section 1 Privacy Notice helper: accurate wording depending on Browser vs Backend mode
export function privacyNoticeText(cfg, usesBackendInExercise = false, endpoints = ENDPOINTS_CFG) {
  let hasExplicitMockOv = false;
  try {
    const rawOv = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}');
    hasExplicitMockOv = typeof rawOv.useMock === 'boolean';
  } catch {}
  const liveUrl = usesBackendInExercise ? resolveAnalysesUrl(endpoints, cfg, hasExplicitMockOv) : null;
  const activeBackend = Boolean(liveUrl && getMockPreset() === 'auto');
  if (activeBackend) {
    return 'Hinweis: Deine Aufnahme wird zur Auswertung an unseren PHONIA-Server (Deutschland) gesendet und nicht dauerhaft gespeichert.';
  }
  return 'Deine Stimme wird direkt im Browser ausgewertet und bleibt auf diesem Gerät.';
}

// Inspect 16-bit WAV blob energy & clipping for realistic auto-mock feedback
async function inspectWavStats(blob) {
  if (!blob || typeof blob.arrayBuffer !== 'function') {
    return { durationSec: 1.2, rmsDb: -22, peak: 0.45 };
  }
  const buf = await blob.arrayBuffer();
  if (buf.byteLength <= 44) return { durationSec: 0, rmsDb: -90, peak: 0 };
  const view = new DataView(buf, 44);
  const n = view.byteLength >> 1;
  let sumSq = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const v = view.getInt16(i * 2, true) / 32768;
    sumSq += v * v;
    const av = Math.abs(v);
    if (av > peak) peak = av;
  }
  const rmsDb = 10 * Math.log10(Math.max(1e-10, sumSq / Math.max(1, n)));
  return { durationSec: n / 16000, rmsDb, peak };
}

function buildMockWords(request, targetScore) {
  const rawWords = String(request.targetText || '').trim().split(/\s+/).filter(Boolean);
  if (!rawWords.length) rawWords.push(request.itemId || 'Laut');
  let weakestWord = rawWords[rawWords.length - 1].replace(/[.,!?]/g, '');
  let weakestPhoneme = 's';

  const words = rawWords.map((w, idx) => {
    const clean = w.replace(/[.,!?]/g, '');
    const isFocus = idx === rawWords.length - 1 && targetScore < 0.85;
    const wScore = isFocus ? Math.max(0.18, +(targetScore - 0.14).toFixed(2)) : Math.min(0.98, +(targetScore + 0.07).toFixed(2));
    if (isFocus) weakestWord = clean;
    const chars = clean.toLowerCase().match(/sch|ch|pf|au|ei|eu|äu|[a-zäöüß]/g) || ['a'];
    const phonemes = chars.map((ph, pIdx) => {
      const pLow = isFocus && pIdx === Math.min(1, chars.length - 1);
      if (pLow) weakestPhoneme = ph;
      const pScore = pLow ? Math.max(0.12, +(wScore - 0.25).toFixed(2)) : Math.min(0.98, +(wScore + 0.05).toFixed(2));
      return {
        target: ph,
        recognized: pLow && targetScore < 0.55 ? (ph === 's' ? 'ʃ' : ph) : ph,
        gop: +(pScore * 4.5 - 4.6).toFixed(2),
        score: pScore
      };
    });
    return { text: clean, score: wScore, phonemes };
  });

  const hint = targetScore >= 0.85
    ? null
    : {
        phoneme: weakestPhoneme,
        text: request.hintOverride || `Achte beim Wort „${weakestWord}“ besonders auf den Laut „${weakestPhoneme}“.`
      };
  return { words, hint };
}

// Section 5: Encapsulated AnalysisClient (supports all 10 required Mock scenarios + live POST /v1/analyses)
export const MOCK_PRESETS = [
  { id: 'auto', label: 'Automatisch (prüft echtes Mikrofon-Signal)' },
  { id: 'sehr_gut', label: 'Stufe: sehr_gut (0,92)' },
  { id: 'gut', label: 'Stufe: gut (0,74)' },
  { id: 'fast', label: 'Stufe: fast (0,54)' },
  { id: 'nochmal', label: 'Stufe: nochmal (0,31)' },
  { id: 'unreliable', label: 'Unsicher (reliable: false)' },
  { id: 'no_speech', label: 'Keine Sprache (no_speech)' },
  { id: 'too_quiet', label: 'Zu leise (too_quiet)' },
  { id: 'clipped', label: 'Übersteuert (clipped)' },
  { id: 'error', label: 'Backend-Fehler (error)' },
  { id: 'slow9s', label: 'Zeitüberschreitung (> 8 s)' }
];

export function getMockPreset() {
  const q = new URLSearchParams(location.search).get('mock');
  if (q) return q;
  try { return localStorage.getItem('phonia.mock.preset') || 'auto'; } catch { return 'auto'; }
}

export function setMockPreset(id) {
  try { localStorage.setItem('phonia.mock.preset', id); } catch {}
}

export const AnalysisClient = {
  async analyze(audioBlob, request) {
    const [cfg, endpoints] = await Promise.all([loadPhoniaConfig(), loadEndpoints()]);
    const timeoutMs = cfg.analysisTimeoutMs || 8000;
    const preset = getMockPreset();
    let hasExplicitMockOv = false;
    try {
      const rawOv = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}');
      hasExplicitMockOv = typeof rawOv.useMock === 'boolean';
    } catch {}
    const liveUrl = resolveAnalysesUrl(endpoints, cfg, hasExplicitMockOv);
    const shouldUseMock = !liveUrl || preset !== 'auto';

    const runPromise = shouldUseMock
      ? runMockAnalysis(audioBlob, request, preset)
      : postAnalyses(liveUrl, audioBlob, request);

    let timer = null;
    const timeoutPromise = new Promise(resolve => {
      timer = setTimeout(() => {
        resolve({
          requestId: 'timeout-' + Date.now(),
          status: 'error',
          timedOut: true,
          reliable: false,
          score: null,
          per: null,
          words: [],
          hint: { phoneme: '', text: 'Die Auswertung hat länger als 8 Sekunden gedauert. Bitte versuche es ruhig noch einmal.' }
        });
      }, timeoutMs);
    });

    try {
      const res = await Promise.race([runPromise, timeoutPromise]);
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      return {
        requestId: 'err-' + Date.now(),
        status: 'error',
        reliable: false,
        score: null,
        per: null,
        words: [],
        hint: { phoneme: '', text: 'Das habe ich gerade nicht gut verstanden. Bitte noch einmal versuchen.' }
      };
    }
  }
};

async function runMockAnalysis(audioBlob, request, preset) {
  if (preset === 'slow9s') {
    await new Promise(r => setTimeout(r, 9200));
  } else {
    // Realistic 420 ms delay so the animal's >300ms "thinking" indicator is visibly demonstrable
    await new Promise(r => setTimeout(r, 420));
  }

  const reqId = 'mock-' + Math.random().toString(36).slice(2, 8);
  if (preset === 'no_speech') return { requestId: reqId, status: 'no_speech', reliable: false, score: null, per: null, words: [], hint: null };
  if (preset === 'too_quiet') return { requestId: reqId, status: 'too_quiet', reliable: false, score: null, per: null, words: [], hint: null };
  if (preset === 'clipped') return { requestId: reqId, status: 'clipped', reliable: false, score: null, per: null, words: [], hint: null };
  if (preset === 'error') return { requestId: reqId, status: 'error', reliable: false, score: null, per: null, words: [], hint: null };
  if (preset === 'unreliable') {
    const { words } = buildMockWords(request, 0.52);
    return { requestId: reqId, status: 'ok', reliable: false, score: 0.52, per: 0.45, words, hint: null };
  }

  const scoreMap = { sehr_gut: 0.92, gut: 0.74, fast: 0.54, nochmal: 0.31 };
  let score = scoreMap[preset];

  if (score === undefined) {
    // 'auto' mode: inspect real WAV recording stats so silence / whisper / clipping behave authentically!
    const stats = await inspectWavStats(audioBlob);
    const isDemo = new URLSearchParams(location.search).has('demo');
    if (!isDemo) {
      if (stats.durationSec < 0.18 || stats.rmsDb < -52) {
        return { requestId: reqId, status: 'no_speech', reliable: false, score: null, per: null, words: [], hint: null };
      }
      if (stats.rmsDb < -43) {
        return { requestId: reqId, status: 'too_quiet', reliable: false, score: null, per: null, words: [], hint: null };
      }
      if (stats.peak >= 0.985) {
        return { requestId: reqId, status: 'clipped', reliable: false, score: null, per: null, words: [], hint: null };
      }
    }
    // Map speaking clarity/duration to a natural encouraging score (0.72 - 0.93)
    const energyFactor = Math.max(0, Math.min(1, (stats.rmsDb + 38) / 18));
    score = +(0.68 + 0.24 * energyFactor).toFixed(2);
  }

  const per = +(Math.max(0, (1 - score) * 0.75)).toFixed(2);
  const { words, hint } = buildMockWords(request, score);
  return {
    requestId: reqId,
    mode: 'simulation',
    status: 'ok',
    reliable: true,
    score,
    per,
    words,
    hint
  };
}

async function runLiveBackendAnalysis(audioBlob, request, baseUrl) {
  const fd = new FormData();
  fd.append('audio', audioBlob, 'aufnahme_16k.wav');
  fd.append('request', JSON.stringify(request));
  const url = baseUrl.endsWith('/v1/analyses') ? baseUrl : `${baseUrl}/v1/analyses`;
  const r = await fetch(url, { method: 'POST', body: fd });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// Friendly German message for non-ok / unreliable results (Section 2.5 & 3.3: NEVER blame the speaker!)
export function friendlyErrorMessage(res) {
  if (!res) return 'Das habe ich nicht gut verstanden. Bitte noch einmal versuchen.';
  if (res.timedOut) return 'Die Auswertung dauert gerade zu lange. Bitte noch einmal versuchen.';
  if (res.status === 'no_speech') return 'Ich habe noch keine Stimme gehört. Bitte drücke Start und sprich.';
  if (res.status === 'too_quiet') return 'Das war sehr leise. Bitte etwas lauter oder näher ans Mikrofon.';
  if (res.status === 'clipped') return 'Das Mikrofon war übersteuert. Bitte etwas weiter weg vom Mikrofon.';
  if (res.status === 'error') return 'Die Verbindung zur Auswertung hat nicht geklappt. Bitte noch einmal.';
  if (res.reliable === false) return 'Das habe ich nicht sicher verstanden. Dieser Versuch zählt nicht als Fehlversuch.';
  return 'Das habe ich nicht gut verstanden. Bitte noch einmal.';
}

// --- Calm, Ultra-Clean Accessibility & Team Shell (Section 3.2, Zero Emojis) ---
export async function mountExerciseShell({ exerciseId, title, usesBackend = false, defaultSignVideoUrl = null, onConfigChange = null } = {}) {
  const [cfg, endpoints] = await Promise.all([loadPhoniaConfig(), loadEndpoints()]);
  const hcInit = localStorage.getItem('phonia.hc') === '1';
  document.body.classList.toggle('hc-mode', hcInit);

  let hud = document.getElementById('ph-top-hud');
  if (!hud && self === top) {
    hud = document.createElement('nav');
    hud.id = 'ph-top-hud';
    hud.className = 'ph-hud';
    hud.setAttribute('aria-label', 'Anzeige und Hilfe');
    document.body.append(hud);
  }

  // Optional sign language video card (Section 3.2: "Platz für ein optionales Gebärdenvideo vorsehen (signVideoUrl). Fehlt es, bleibt keine Lücke.")
  let signBox = document.getElementById('ph-sign-slot');
  if (!signBox && self === top) {
    signBox = document.createElement('aside');
    signBox.id = 'ph-sign-slot';
    signBox.className = 'ph-sign-slot';
    signBox.hidden = true;
    document.body.append(signBox);
  }

  let currentSignUrl = defaultSignVideoUrl;
  let signOpen = false;

  function renderSignSlot() {
    if (!signBox) return;
    if (!currentSignUrl || !signOpen) {
      signBox.hidden = true;
      signBox.innerHTML = '';
      return;
    }
    const src = currentSignUrl.replace(/^\/+/, '');
    signBox.hidden = false;
    signBox.innerHTML = `
      <div class="ph-sign-head">
        <span>Gebärdenvideo (DGS)</span>
        <button type="button" id="ph-sign-close" aria-label="Gebärdenvideo schließen">Ausblenden</button>
      </div>
      <video src="${src}" autoplay loop muted playsinline></video>
    `;
    signBox.querySelector('#ph-sign-close').onclick = () => {
      signOpen = false;
      renderSignSlot();
      renderHud();
    };
  }

  function setSignVideo(url) {
    currentSignUrl = url || null;
    renderSignSlot();
    renderHud();
  }

  function renderHud() {
    if (!hud) return;
    const isHc = document.body.classList.contains('hc-mode');
    const preset = getMockPreset();
    hud.innerHTML = `
      ${currentSignUrl ? `<button type="button" class="ph-pill ${signOpen ? 'gold' : ''}" id="ph-btn-sign" aria-pressed="${signOpen}">
        <span>${signOpen ? 'Gebärde aus' : 'Gebärde'}</span>
      </button>` : ''}
      <button type="button" class="ph-pill ${isHc ? 'gold' : ''}" id="ph-btn-hc" aria-pressed="${isHc}">
        <span>${isHc ? 'Hintergrund an' : 'Hintergrund aus'}</span>
      </button>
      <a class="ph-pill" href="team.html" style="text-decoration:none" title="Team-Login, Modelle verbinden und Änderungsprotokoll">
        <span>Team-Login</span>
      </a>
      <button type="button" class="ph-pill" id="ph-btn-team" title="Schnelltest & Mock-Stufen">
        <span>Schnelltest${preset !== 'auto' ? ' · ' + preset : ''}</span>
      </button>
    `;
    const sb = hud.querySelector('#ph-btn-sign');
    if (sb) sb.onclick = () => { signOpen = !signOpen; renderSignSlot(); renderHud(); };
    hud.querySelector('#ph-btn-hc').onclick = () => {
      const next = !document.body.classList.contains('hc-mode');
      document.body.classList.toggle('hc-mode', next);
      try { localStorage.setItem('phonia.hc', next ? '1' : '0'); } catch {}
      renderHud();
    };
    hud.querySelector('#ph-btn-team').onclick = () => openTeamDrawer(exerciseId, usesBackend, onConfigChange, renderHud);
  }

  renderHud();
  renderSignSlot();

  return {
    cfg,
    setSignVideo,
    privacyText: () => privacyNoticeText(cfg, usesBackend, ENDPOINTS_CFG || endpoints),
    refreshCfg: async () => {
      const updated = await loadPhoniaConfig();
      if (onConfigChange) onConfigChange(updated);
      return updated;
    }
  };
}

async function openTeamDrawer(exerciseId, usesBackend, onConfigChange, onCloseCb) {
  const cfg = await loadPhoniaConfig();
  let bg = document.getElementById('ph-team-modal');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'ph-team-modal';
    bg.className = 'ph-modal-bg';
    document.body.append(bg);
    bg.addEventListener('click', e => { if (e.target === bg) bg.hidden = true; });
  }
  const preset = getMockPreset();
  const attempts = getAttemptHistory().slice(0, 8);
  const effMin = cfg.muehlrad.minDbfs ?? cfg.muehlrad.defaultMinDbfs;
  const effMax = cfg.muehlrad.maxDbfs ?? cfg.muehlrad.defaultMaxDbfs;

  bg.hidden = false;
  bg.innerHTML = `<div class="ph-modal" role="dialog" aria-modal="true" aria-label="Team-Konfiguration und Mock">
    <header>
      <div>
        <h2>Team-Einstellungen &amp; Mock-Steuerung</h2>
        <small>Zentrale Konfiguration (Abschnitt 5 &amp; 11 der Übergabe vom 30.12.2026) · ohne Codeänderung anpassbar</small>
      </div>
      <button type="button" class="ph-close" id="ph-tm-x" aria-label="Schließen">×</button>
    </header>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-bottom:16px">
      <div style="background:#f6ebd6;padding:14px;border-radius:16px">
        <strong style="display:block;margin-bottom:6px">1. Analyse-Quelle &amp; Mock-Fälle (Abschnitt 5)</strong>
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px">
          Mock-Fall zum Testen aller Abnahmekriterien:
          <select id="tm-preset" style="width:100%;margin-top:4px;padding:7px;border-radius:9px;font:700 13px Nunito,sans-serif">
            ${MOCK_PRESETS.map(p => `<option value="${p.id}" ${p.id === preset ? 'selected' : ''}>${p.label}</option>`).join('')}
          </select>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin:8px 0">
          <input type="checkbox" id="tm-usemock" ${cfg.useMock ? 'checked' : ''}>
          Mock verwenden (aus = echtes POST /v1/analyses)
        </label>
        <label style="display:block;font-size:12.5px;font-weight:700">
          Backend-Basisadresse (leer = gleicher Server):
          <input type="url" id="tm-url" value="${cfg.backendUrl || ''}" placeholder="http://localhost:8000" style="width:100%;margin-top:3px;padding:6px 9px;border-radius:8px;border:1px solid rgba(58,42,28,.25)">
        </label>
      </div>

      <div style="background:#f6ebd6;padding:14px;border-radius:16px">
        <strong style="display:block;margin-bottom:6px">2. Schwellen &amp; Übungswerte (Abschnitt 11)</strong>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:12px;font-weight:700;margin-bottom:8px">
          <label>sehr_gut<input type="number" step="0.05" min="0.1" max="1" id="tm-sg" value="${cfg.scoreLevels.sehr_gut}" style="width:100%;padding:5px;border-radius:7px"></label>
          <label>gut<input type="number" step="0.05" min="0.1" max="1" id="tm-g" value="${cfg.scoreLevels.gut}" style="width:100%;padding:5px;border-radius:7px"></label>
          <label>fast<input type="number" step="0.05" min="0.1" max="1" id="tm-f" value="${cfg.scoreLevels.fast}" style="width:100%;padding:5px;border-radius:7px"></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:12px;font-weight:700;margin-bottom:8px">
          <label>Mühlrad minDbfs (${cfg.muehlrad.minDbfs === null ? 'offen' : 'gesetzt'})
            <input type="number" step="1" max="-3" min="-75" id="tm-mindb" value="${effMin}" style="width:100%;padding:5px;border-radius:7px">
          </label>
          <label>Mühlrad maxDbfs (${cfg.muehlrad.maxDbfs === null ? 'offen' : 'gesetzt'})
            <input type="number" step="1" max="0" min="-65" id="tm-maxdb" value="${effMax}" style="width:100%;padding:5px;border-radius:7px">
          </label>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700">
          <input type="checkbox" id="tm-brp2" ${cfg.bruecke.usePhonemeScore ? 'checked' : ''}>
          Brücke Phase 2 aktivieren (Phonem-Score im Bau)
        </label>
      </div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <button type="button" class="ph-icon-btn" id="tm-save" style="padding:8px 16px">Übernehmen</button>
      <button type="button" class="ph-icon-btn alt" id="tm-reset" style="padding:8px 14px">Auf Standard zurücksetzen</button>
      <a class="ph-icon-btn alt" href="team.html" style="padding:8px 14px;text-decoration:none">Erweitertes Admin-Portal</a>
    </div>

    <details style="font-size:12.5px">
      <summary style="cursor:pointer;font-weight:800">Letzte AttemptResult-Objekte (Abschnitt 11, ${attempts.length})</summary>
      <pre style="background:#f3e7d0;padding:10px;border-radius:12px;overflow-x:auto;max-height:170px">${JSON.stringify(attempts, null, 2)}</pre>
    </details>
  </div>`;

  bg.querySelector('#ph-tm-x').onclick = () => { bg.hidden = true; };
  bg.querySelector('#tm-save').onclick = async () => {
    setMockPreset(bg.querySelector('#tm-preset').value);
    saveConfigOverride({
      useMock: bg.querySelector('#tm-usemock').checked,
      backendUrl: bg.querySelector('#tm-url').value.trim() || null,
      scoreLevels: {
        sehr_gut: +bg.querySelector('#tm-sg').value,
        gut: +bg.querySelector('#tm-g').value,
        fast: +bg.querySelector('#tm-f').value
      },
      muehlrad: {
        minDbfs: +bg.querySelector('#tm-mindb').value,
        maxDbfs: +bg.querySelector('#tm-maxdb').value
      },
      bruecke: {
        usePhonemeScore: bg.querySelector('#tm-brp2').checked
      }
    });
    const updated = await loadPhoniaConfig();
    if (onConfigChange) onConfigChange(updated);
    if (onCloseCb) onCloseCb();
    bg.hidden = true;
  };
  bg.querySelector('#tm-reset').onclick = async () => {
    resetConfigOverride();
    setMockPreset('auto');
    const updated = await loadPhoniaConfig();
    if (onConfigChange) onConfigChange(updated);
    if (onCloseCb) onCloseCb();
    bg.hidden = true;
  };
}
