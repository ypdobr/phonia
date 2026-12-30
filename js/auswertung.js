// Unified PHONIA Reading-Progress Scoring Ziffern (Genauigkeit %, Sicher, Laut-Hinweis, Versuche),
// 5D Vector, High-Contrast/Background-Off Toggle (22.12 Protocol), and Optional Tech Mode — zero emojis.
import WaveSurfer from '../vendor/wavesurfer/wavesurfer.esm.js'
import { lights } from './licht.js'
import { mountDGSGuide } from './dgs.js'

const STORE_KEY = 'phonia.profil.v7';
const AXES = [
  { id: 'laute', label: 'Laute', house: 'Laden & Lesebuch' },
  { id: 'mundbild', label: 'Mundbild', house: 'Fotostudio' },
  { id: 'melodie', label: 'Satzmelodie', house: 'Ballonfahrt' },
  { id: 'rhythmus', label: 'Rhythmus & Pausen', house: 'Mühle & Lesebuch' },
  { id: 'lautstaerke', label: 'Stimmpegel', house: 'Alle Stationen' }
];

export function getAdminConfig() {
  try {
    return Object.assign({
      passThreshold: 78,
      nearThreshold: 52,
      wLaute: 50,
      wFluss: 25,
      wMelodie: 15,
      wPegel: 10,
      villageTitle: 'PHONIA',
      villageSub: 'Wähle ein Haus (1 bis 5)',
      dgsAuto: true,
      dgsSpeed: 0.85,
      highContrast: false,
      techMode: false
    }, JSON.parse(localStorage.getItem('phonia.admin.cfg') || '{}'));
  } catch {
    return { passThreshold: 78, nearThreshold: 52, wLaute: 50, wFluss: 25, wMelodie: 15, wPegel: 10, villageTitle: 'PHONIA', villageSub: 'Wähle ein Haus (1 bis 5)', dgsAuto: true, dgsSpeed: 0.85, highContrast: false, techMode: false };
  }
}

export function applyContrastMode(on) {
  document.body.classList.toggle('hc-mode', Boolean(on));
}

export function toggleContrastMode() {
  const cur = getAdminConfig();
  const next = !cur.highContrast;
  cur.highContrast = next;
  try { localStorage.setItem('phonia.admin.cfg', JSON.stringify(cur)); } catch {}
  applyContrastMode(next);
  return next;
}

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
export const stufe = s => { const c = getAdminConfig(); return s >= c.passThreshold ? 'passt' : s >= c.nearThreshold ? 'fast' : 'noch nicht'; };
export const stufeLabel = s => { const c = getAdminConfig(); return s >= c.passThreshold ? 'Sicher erkannt' : s >= c.nearThreshold ? 'Fast erreicht' : 'Laut-Hinweis'; };
export const stufeClass = s => { const c = getAdminConfig(); return s >= c.passThreshold ? 'passt' : s >= c.nearThreshold ? 'fast' : 'ueben'; };

export function loadProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (raw && typeof raw === 'object' && raw.axes) return raw;
  } catch {}
  return {
    axes: { laute: null, mundbild: null, melodie: null, rhythmus: null, lautstaerke: null },
    attempts: [],
    practiced: {}
  };
}

export function saveProfile(p) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch {}
}

export function overallScore(p = loadProfile()) {
  const vals = AXES.map(a => p.axes[a.id]).filter(v => typeof v === 'number');
  if (!vals.length) return null;
  return clamp(vals.reduce((a, b) => a + b, 0) / vals.length);
}

export function computeZiffern(p = loadProfile(), sceneFilter = '') {
  const cfg = getAdminConfig();
  const list = sceneFilter ? p.attempts.filter(a => a.scene === sceneFilter) : p.attempts;
  const total = list.length;
  const sicher = list.filter(a => a.score >= cfg.passThreshold).length;
  const hinweis = total - sicher;
  const accuracy = total ? clamp(list.reduce((s, a) => s + a.score, 0) / total) : overallScore(p);
  return { total, sicher, hinweis, accuracy };
}

let hudUpdater = null, toastWave = null, modalWave = null, lastBlobUrl = null;

function radarSVG(axesObj) {
  const cx = 110, cy = 110, R = 76;
  const pts = (scaleFn) => AXES.map((a, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    const r = R * scaleFn(a, i);
    return [+(cx + Math.cos(ang) * r).toFixed(1), +(cy + Math.sin(ang) * r).toFixed(1)];
  });
  const rings = [0.33, 0.66, 1].map(k => `<polygon points="${pts(() => k).map(xy => xy.join(',')).join(' ')}" fill="none" stroke="rgba(120,100,80,.28)" stroke-width="1"/>`).join('');
  const spokes = pts(() => 1).map(([x, y], i) => {
    const lbl = pts(() => 1.24)[i];
    const short = ['Laute', 'Mund', 'Melodie', 'Rhythmus', 'Pegel'][i];
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(120,100,80,.24)"/>
      <text x="${lbl[0]}" y="${lbl[1]}" text-anchor="middle" dominant-baseline="middle" font-family="Nunito,sans-serif" font-weight="800" font-size="11" fill="currentColor">${short}</text>`;
  }).join('');
  const poly = pts(a => Math.max(0.12, ((axesObj[a.id] ?? 50) / 100))).map(xy => xy.join(',')).join(' ');
  const dots = pts(a => Math.max(0.12, ((axesObj[a.id] ?? 50) / 100))).map(([x, y], i) => {
    const has = typeof axesObj[AXES[i].id] === 'number';
    return `<circle cx="${x}" cy="${y}" r="4.2" fill="${has ? '#5f7347' : '#c7b296'}" stroke="#fffaf0" stroke-width="1.5"/>`;
  }).join('');
  return `<svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="PHONIA Auswertungs-Profil">${rings}${spokes}
    <polygon points="${poly}" fill="rgba(95,115,71,.24)" stroke="#b5573a" stroke-width="2.4"/>${dots}</svg>`;
}

export function buildBewertung({ scene, item, ebene = 'wort', metrics = [], hinweis = '' }) {
  const active = metrics.filter(m => typeof m.score === 'number');
  const score = active.length ? clamp(active.reduce((s, m) => s + m.score * (m.weight || 1), 0) / active.reduce((s, m) => s + (m.weight || 1), 0)) : 0;
  const gewichte = {};
  active.forEach(m => { gewichte[m.id || m.schemaId] = +(m.weight || 1).toFixed(2); });
  return {
    schema: 'phonia.bewertung/1',
    version: '2.0',
    aufnahme: `${scene}_${Date.now()}`,
    item: String(item || scene),
    ebene,
    metriken: active.map(m => ({
      id: m.schemaId || 'phonemgenauigkeit',
      status: 'ok',
      abstand: +(m.abstand ?? (100 - m.score) / 100).toFixed(3),
      einheit: m.einheit || 'Score',
      score: clamp(m.score),
      stufe: stufe(m.score),
      hinweis: m.hinweis || hinweis || stufeLabel(m.score)
    })),
    gesamt: { score, stufe: stufe(score), gewichte },
    hinweis: { metrik: active[0]?.schemaId || null, text: hinweis || stufeLabel(score) }
  };
}

export function detectEngineSource(scene, explicitSource = '') {
  if (explicitSource) return explicitSource;
  try {
    const gw = localStorage.getItem('phonia.api.gateway');
    if (scene === 'laden' && (gw || localStorage.getItem('phonia.api.phoneme'))) return 'Team-Modell REST (CommonPhone)';
    if ((scene === 'ballon' || scene === 'muehle') && (gw || localStorage.getItem('phonia.api.prosodie'))) return 'Team-Modell REST (Prosodie/Praat)';
    if (scene === 'studio' && (gw || localStorage.getItem('phonia.api.mundbild'))) return 'Team-Modell REST (Mundbild)';
  } catch {}
  const map = {
    laden: 'Browser-Akustik (im Admin auf Team-Server umschaltbar)',
    ballon: 'Browser-Pitchy F0 (im Admin auf Praat-REST umschaltbar)',
    muehle: 'Browser-Pausendetektor (im Admin umschaltbar)',
    studio: 'Browser-MediaPipe Lippen (im Admin umschaltbar)',
    lesebuch: 'Team-Paket v0.2.0 (CommonPhone + CARinA-50 + PanPhon)'
  };
  return map[scene] || 'Eingebaute Mechanik (im Admin umschaltbar)';
}

export function recordAttempt({ scene, title, score, axes = {}, chips = [], hint = '', formula = '', engineSource = '', blob = null, audioUrl = null, bewertung = null }) {
  const s = clamp(score);
  const p = loadProfile();
  for (const [k, v] of Object.entries(axes)) {
    if (typeof v === 'number' && k in p.axes) {
      const prev = p.axes[k];
      p.axes[k] = prev === null ? clamp(v) : clamp(prev * 0.35 + v * 0.65);
    }
  }
  const sourceLabel = detectEngineSource(scene, engineSource);
  const entry = {
    t: new Date().toISOString(),
    scene,
    title,
    score: s,
    stufe: stufe(s),
    chips,
    hint,
    formula,
    sourceLabel,
    bewertung: bewertung || buildBewertung({ scene, item: title, metrics: [{ score: s, schemaId: 'phonemgenauigkeit' }], hinweis: hint })
  };
  p.attempts.unshift(entry);
  if (p.attempts.length > 30) p.attempts.length = 30;
  saveProfile(p);
  if (lastBlobUrl && blob) { URL.revokeObjectURL(lastBlobUrl); lastBlobUrl = null; }
  const playSrc = blob ? (lastBlobUrl = URL.createObjectURL(blob)) : audioUrl;
  hudUpdater?.();
  showToast(entry, playSrc, p);
  if (window.phoniaSentence) {
    if (s >= getAdminConfig().passThreshold) window.phoniaSentence('laden_gut');
    else window.phoniaSentence('laden_nochmal', hint || undefined);
  }
  return entry;
}

function showToast(entry, playSrc, profile) {
  let el = document.getElementById('ph-score-toast');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'ph-score-toast';
    el.className = 'ph-toast';
    document.body.append(el);
  }
  if (toastWave) { try { toastWave.destroy(); } catch {} toastWave = null; }
  const cfg = getAdminConfig();
  const z = computeZiffern(profile, entry.scene);
  el.hidden = false;
  el.innerHTML = `
    <div class="ph-toast-hd">
      <div>
        <span class="ph-badge ${stufeClass(entry.score)}">${stufeLabel(entry.score)}</span>
        <div style="font:800 15.5px/1.22 Nunito,sans-serif;margin-top:4px">${entry.title}</div>
      </div>
      <div style="text-align:right">
        <div class="ph-score-num">${entry.score}%</div>
        <div style="font:800 10.5px/1 Nunito,sans-serif;text-transform:uppercase;letter-spacing:.04em;opacity:.72">Genauigkeit</div>
      </div>
    </div>
    <div class="ph-ziffern-grid" aria-label="Auswertungs-Ziffern">
      <div class="ph-zbox ok"><b>${z.sicher}</b><span>Sicher</span></div>
      <div class="ph-zbox ${z.hinweis > 0 ? 'warn' : ''}"><b>${z.hinweis}</b><span>Laut-Hinweis</span></div>
      <div class="ph-zbox"><b>${z.accuracy ?? entry.score}%</b><span>Schnitt (${z.total})</span></div>
    </div>
    ${entry.hint ? `<div style="margin-top:8px;font:700 13.5px/1.35 Nunito,sans-serif">${entry.hint}</div>` : ''}
    ${cfg.techMode ? `<div class="ph-toast-metrics">
      ${entry.chips.map(([k, v]) => `<span class="ph-chip">${k}: <strong>${v}</strong></span>`).join('')}
    </div>
    <div style="margin-top:5px;font:800 11.5px/1.25 Nunito,sans-serif;opacity:.8">Modell-Quelle: ${entry.sourceLabel}</div>` : ''}
    ${playSrc ? `<div class="ph-wave-wrap">
      <button type="button" class="ph-icon-btn" id="ph-toast-play" aria-label="Aufnahme abspielen">Anhören</button>
      <div class="ph-wave-box" id="ph-toast-wave"></div>
      <button type="button" class="ph-icon-btn alt" id="ph-toast-more">Details</button>
      <button type="button" class="ph-icon-btn alt" id="ph-toast-close" aria-label="Ausblenden">×</button>
    </div>` : `<div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px">
      <button type="button" class="ph-icon-btn alt" id="ph-toast-more">Details</button>
      <button type="button" class="ph-icon-btn alt" id="ph-toast-close">Schließen</button>
    </div>`}
  `;
  el.querySelector('#ph-toast-close').onclick = () => { el.hidden = true; };
  el.querySelector('#ph-toast-more').onclick = () => openScoreModal(playSrc);
  if (playSrc) {
    const box = el.querySelector('#ph-toast-wave');
    const btn = el.querySelector('#ph-toast-play');
    toastWave = WaveSurfer.create({
      container: box,
      url: playSrc,
      height: 34,
      waveColor: '#b99b76',
      progressColor: '#b5573a',
      cursorColor: '#3a2a1c',
      barWidth: 2,
      barGap: 1,
      barRadius: 2
    });
    btn.onclick = () => toastWave.playPause();
    toastWave.on('play', () => { btn.textContent = 'Pause'; });
    toastWave.on('pause', () => { btn.textContent = 'Anhören'; });
    toastWave.on('finish', () => { btn.textContent = 'Anhören'; });
  }
}

export function openScoreModal(playSrc = lastBlobUrl) {
  let bg = document.getElementById('ph-score-modal');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'ph-score-modal';
    bg.className = 'ph-modal-bg';
    document.body.append(bg);
    bg.addEventListener('click', e => { if (e.target === bg) bg.hidden = true; });
  }
  if (modalWave) { try { modalWave.destroy(); } catch {} modalWave = null; }
  const p = loadProfile();
  const cfg = getAdminConfig();
  const z = computeZiffern(p);
  const last = p.attempts[0];
  bg.hidden = false;
  bg.innerHTML = `<div class="ph-modal" role="dialog" aria-modal="true" aria-label="PHONIA Auswertung und Ziffern">
    <header>
      <div>
        <h2>Auswertungs-Ziffern &amp; Fortschritt</h2>
        <small>${lights()} von 19 Lichtern im Dorf aktiv · ${z.total} gesprochene Übungen</small>
      </div>
      <button type="button" class="ph-close" id="ph-sc-x" aria-label="Schließen">×</button>
    </header>
    <div class="ph-ziffern-grid" style="margin:0 0 18px">
      <div class="ph-zbox"><b style="font-size:28px">${z.accuracy !== null ? z.accuracy + '%' : '–'}</b><span>Genauigkeit gesamt</span></div>
      <div class="ph-zbox ok"><b style="font-size:28px">${z.sicher}</b><span>Sicher gesprochen</span></div>
      <div class="ph-zbox ${z.hinweis > 0 ? 'warn' : ''}"><b style="font-size:28px">${z.hinweis}</b><span>Mit Laut-Hinweis</span></div>
    </div>
    <div class="ph-vec-grid">
      <div style="text-align:center">
        ${radarSVG(p.axes)}
      </div>
      <div>
        ${AXES.map(a => {
          const val = p.axes[a.id];
          return `<div class="ph-axis-row">
            <span>${a.label}</span>
            <div class="ph-axis-track"><div class="ph-axis-fill" style="width:${val ?? 4}%"></div></div>
            <strong style="text-align:right">${val !== null ? val + '%' : 'offen'}</strong>
          </div>`;
        }).join('')}
        <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <a class="ph-icon-btn" href="lesebuch.html${location.search.includes('demo') ? '?demo' : ''}" style="text-decoration:none">Zum Lesebuch</a>
          <button type="button" class="ph-icon-btn alt" id="ph-toggle-tech">${cfg.techMode ? 'Technik-Modus ausblenden' : 'Technik-Modus (Therapeut/Debug)'}</button>
          <a class="ph-icon-btn alt" href="team.html" style="text-decoration:none">Admin &amp; Modelle</a>
          <button type="button" class="ph-icon-btn alt" id="ph-sc-reset">Ziffern zurücksetzen</button>
        </div>
      </div>
    </div>
    ${last ? `<div style="margin-top:18px;border-top:1px solid rgba(120,100,80,.2);padding-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <strong>Letzter Versuch: ${last.title} (${last.score}% · ${stufeLabel(last.score)})</strong>
        ${cfg.techMode ? `<span style="font:800 12px Nunito,sans-serif">Quelle: ${last.sourceLabel || 'Standard'}</span>` : ''}
      </div>
      ${last.hint ? `<p style="margin:6px 0 0;font:700 14px Nunito,sans-serif">${last.hint}</p>` : ''}
      ${playSrc ? `<div class="ph-wave-wrap" style="margin-top:10px">
        <button type="button" class="ph-icon-btn" id="ph-mod-play">Aufnahme abspielen</button>
        <div class="ph-wave-box" id="ph-mod-wave"></div>
      </div>` : ''}
      ${cfg.techMode ? `<details style="margin-top:10px;font:700 12.5px Nunito,sans-serif">
        <summary style="cursor:pointer">Technische Messdaten (phonia.bewertung/1)</summary>
        <pre style="background:rgba(0,0,0,.08);padding:10px;border-radius:12px;overflow-x:auto;font-size:11.5px">${JSON.stringify(last.bewertung, null, 2)}</pre>
      </details>` : ''}
    </div>` : ''}
  </div>`;
  bg.querySelector('#ph-sc-x').onclick = () => { bg.hidden = true; };
  bg.querySelector('#ph-toggle-tech').onclick = () => {
    const c = getAdminConfig();
    c.techMode = !c.techMode;
    try { localStorage.setItem('phonia.admin.cfg', JSON.stringify(c)); } catch {}
    openScoreModal(playSrc);
  };
  bg.querySelector('#ph-sc-reset').onclick = () => {
    localStorage.removeItem(STORE_KEY);
    hudUpdater?.();
    openScoreModal(null);
  };
  if (last && playSrc) {
    const box = bg.querySelector('#ph-mod-wave');
    const btn = bg.querySelector('#ph-mod-play');
    modalWave = WaveSurfer.create({
      container: box,
      url: playSrc,
      height: 40,
      waveColor: '#b99b76',
      progressColor: '#5f7347',
      cursorColor: '#3a2a1c',
      barWidth: 2,
      barGap: 1
    });
    btn.onclick = () => modalWave.playPause();
  }
}

export async function mountVillageHUD(sceneKey = 'dorf') {
  const cfg = getAdminConfig();
  applyContrastMode(cfg.highContrast);
  if (self !== top) return null;
  if (sceneKey === 'laden') document.body.classList.add('has-shop-list');
  if (sceneKey === 'dorf') {
    const h1 = document.querySelector('h1');
    if (h1) {
      h1.innerHTML = `${cfg.villageTitle || 'PHONIA'}<small>${cfg.villageSub || 'Wähle ein Haus (1 bis 5)'}</small>`;
    }
  }
  const guide = await mountDGSGuide(sceneKey);
  let nav = document.getElementById('ph-top-hud');
  if (!nav) {
    nav = document.createElement('nav');
    nav.id = 'ph-top-hud';
    nav.className = 'ph-hud';
    nav.setAttribute('aria-label', 'PHONIA Steuerung und Auswertungs-Ziffern');
    document.body.append(nav);
  }
  const q = location.search.includes('demo') ? '?demo' : '';
  function refresh() {
    const p = loadProfile();
    const curCfg = getAdminConfig();
    const z = computeZiffern(p, sceneKey === 'dorf' ? '' : sceneKey);
    nav.innerHTML = `
      <button type="button" class="ph-pill gold" id="ph-btn-dgs" title="Hilfe 1-2-3 und 3D-Gebärdenavatar (DGS)">
        <span>Hilfe &amp; DGS</span>
      </button>
      <button type="button" class="ph-pill" id="ph-btn-score" title="Genauigkeit und Ziffern anzeigen">
        <span class="ph-hud-ziff">
          <span>Genauigkeit <b>${z.accuracy !== null ? z.accuracy + '%' : '–'}</b></span>
          <span class="ph-zdot ok">${z.sicher} Richtig</span>
          ${z.hinweis > 0 ? `<span class="ph-zdot warn">${z.hinweis} Hinweis</span>` : ''}
        </span>
      </button>
      ${sceneKey !== 'lesebuch' ? `<a class="ph-pill" href="/lesebuch.html${q}" title="Satz-Auswertung mit Ziffern"><span>Lesebuch</span></a>` : ''}
      <button type="button" class="ph-pill" id="ph-btn-hc" aria-pressed="${curCfg.highContrast}" title="Hoher Kontrast und Hintergrund abschalten">
        <span>${curCfg.highContrast ? 'Hintergrund ein' : 'Kontrast'}</span>
      </button>
      <a class="ph-pill" href="team.html" title="Admin-Anmeldung und Team-Backend"><span>Admin</span></a>
    `;
    nav.querySelector('#ph-btn-dgs').onclick = () => guide.open('saetze');
    nav.querySelector('#ph-btn-hc').onclick = () => { toggleContrastMode(); refresh(); };
    nav.querySelector('#ph-btn-score').onclick = () => openScoreModal();
  }
  hudUpdater = refresh;
  refresh();

  if (sceneKey === 'dorf') {
    const houseSentences = {
      toShop: 'laden_intro',
      toStudio: 'studio_intro',
      toMill: 'muehle_intro',
      toBalloon: 'ballon_summen',
      toBook: 'lesebuch_intro'
    };
    for (const [id, skey] of Object.entries(houseSentences)) {
      const a = document.getElementById(id);
      if (!a) continue;
      a.addEventListener('mouseenter', () => guide.playSentence(skey));
      a.addEventListener('focus', () => guide.playSentence(skey));
    }
  }
  return { guide, refresh };
}
