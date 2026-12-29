// Unified PHONIA Scoring, 5-Dimension Style/Metrics Vector (phonia.bewertung/1), Clear Model-Source Attribution & Top HUD.
import WaveSurfer from '../vendor/wavesurfer/wavesurfer.esm.js'
import { lights } from './licht.js'
import { mountDGSGuide, glossCardHTML } from './dgs.js'

const STORE_KEY = 'phonia.profil.v7';
const AXES = [
  { id: 'laute', label: 'Laute & GOP', house: 'Laden & Buch' },
  { id: 'mundbild', label: 'Mundbild', house: 'Fotostudio' },
  { id: 'melodie', label: 'Satzmelodie', house: 'Ballonfahrt' },
  { id: 'rhythmus', label: 'Rhythmus & Pausen', house: 'Mühle & Buch' },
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
      villageSub: 'Wohin möchtest du?',
      dgsAuto: true,
      dgsSpeed: 0.85
    }, JSON.parse(localStorage.getItem('phonia.admin.cfg') || '{}'));
  } catch {
    return { passThreshold: 78, nearThreshold: 52, wLaute: 50, wFluss: 25, wMelodie: 15, wPegel: 10, villageTitle: 'PHONIA', villageSub: 'Wohin möchtest du?', dgsAuto: true, dgsSpeed: 0.85 };
  }
}

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
export const stufe = s => { const c = getAdminConfig(); return s >= c.passThreshold ? 'passt' : s >= c.nearThreshold ? 'fast' : 'noch nicht'; };
export const stufeLabel = s => { const c = getAdminConfig(); return s >= c.passThreshold ? 'Sicher erkannt' : s >= c.nearThreshold ? 'Fast da' : 'Im Fokus'; };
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

let hudUpdater = null, toastWave = null, modalWave = null, lastBlobUrl = null;

function radarSVG(axesObj) {
  const cx = 110, cy = 110, R = 76;
  const pts = (scaleFn) => AXES.map((a, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    const r = R * scaleFn(a, i);
    return [+(cx + Math.cos(ang) * r).toFixed(1), +(cy + Math.sin(ang) * r).toFixed(1)];
  });
  const rings = [0.33, 0.66, 1].map(k => `<polygon points="${pts(() => k).map(xy => xy.join(',')).join(' ')}" fill="none" stroke="rgba(58,42,28,.16)" stroke-width="1"/>`).join('');
  const spokes = pts(() => 1).map(([x, y], i) => {
    const lbl = pts(() => 1.24)[i];
    const short = ['Laute', 'Mund', 'Melodie', 'Rhythmus', 'Pegel'][i];
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(58,42,28,.15)"/>
      <text x="${lbl[0]}" y="${lbl[1]}" text-anchor="middle" dominant-baseline="middle" font-family="Nunito,sans-serif" font-weight="800" font-size="11" fill="#5c442c">${short}</text>`;
  }).join('');
  const poly = pts(a => Math.max(0.12, ((axesObj[a.id] ?? 50) / 100))).map(xy => xy.join(',')).join(' ');
  const dots = pts(a => Math.max(0.12, ((axesObj[a.id] ?? 50) / 100))).map(([x, y], i) => {
    const has = typeof axesObj[AXES[i].id] === 'number';
    return `<circle cx="${x}" cy="${y}" r="4.2" fill="${has ? '#5f7347' : '#c7b296'}" stroke="#fffaf0" stroke-width="1.5"/>`;
  }).join('');
  return `<svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="PHONIA Stil- und Messvektor">${rings}${spokes}
    <polygon points="${poly}" fill="rgba(95,115,71,.24)" stroke="#b5573a" stroke-width="2.4"/>${dots}</svg>`;
}

export function buildBewertung({ scene, item, ebene = 'wort', metrics = [], hinweis = '' }) {
  const active = metrics.filter(m => typeof m.score === 'number');
  const score = active.length ? clamp(active.reduce((s, m) => s + m.score * (m.weight || 1), 0) / active.reduce((s, m) => s + (m.weight || 1), 0)) : 0;
  const gewichte = {};
  active.forEach(m => { gewichte[m.id || m.schemaId] = +(m.weight || 1).toFixed(2); });
  return {
    schema: 'phonia.bewertung/1',
    version: '1.8',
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
  if (p.attempts.length > 25) p.attempts.length = 25;
  saveProfile(p);
  if (lastBlobUrl && blob) { URL.revokeObjectURL(lastBlobUrl); lastBlobUrl = null; }
  const playSrc = blob ? (lastBlobUrl = URL.createObjectURL(blob)) : audioUrl;
  hudUpdater?.();
  showToast(entry, playSrc);
  if (window.phoniaSignSeq) {
    if (s >= getAdminConfig().passThreshold) window.phoniaSignSeq(['verstehen', 'gut'], 'Super! Verstanden');
    else window.phoniaSignSeq(['wiederholen', 'sprechen'], 'Noch einmal probieren');
  }
  return entry;
}

function showToast(entry, playSrc) {
  let el = document.getElementById('ph-score-toast');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'ph-score-toast';
    el.className = 'ph-toast';
    document.body.append(el);
  }
  if (toastWave) { try { toastWave.destroy(); } catch {} toastWave = null; }
  el.hidden = false;
  el.innerHTML = `
    <div class="ph-toast-hd">
      <div>
        <span class="ph-badge ${stufeClass(entry.score)}">${stufeLabel(entry.score)}</span>
        <div style="font:800 15px/1.25 Nunito,sans-serif;margin-top:4px">${entry.title}</div>
      </div>
      <div style="text-align:right">
        <div class="ph-score-num">${entry.score}<small style="font-size:14px;opacity:.65">/100</small></div>
        <button type="button" class="ph-icon-btn alt" id="ph-toast-more" style="margin-top:4px">Details</button>
      </div>
    </div>
    <div class="ph-toast-metrics">
      ${entry.chips.map(([k, v]) => `<span class="ph-chip">${k}: <strong>${v}</strong></span>`).join('')}
    </div>
    <div style="margin-top:6px;font:800 11.5px/1.25 Nunito,sans-serif;color:#7a5a3a">⚙️ Quelle: ${entry.sourceLabel}</div>
    ${entry.hint ? `<div style="margin-top:5px;font:700 13px/1.3 Nunito,sans-serif;color:#5f452c">${entry.hint}</div>` : ''}
    ${playSrc ? `<div class="ph-wave-wrap">
      <button type="button" class="ph-icon-btn" id="ph-toast-play" aria-label="Aufnahme abspielen">▶</button>
      <div class="ph-wave-box" id="ph-toast-wave"></div>
      <button type="button" class="ph-icon-btn alt" id="ph-toast-close" aria-label="Ausblenden">×</button>
    </div>` : `<div style="text-align:right;margin-top:6px"><button type="button" class="ph-icon-btn alt" id="ph-toast-close">Schließen</button></div>`}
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
    toastWave.on('play', () => { btn.textContent = '❚❚'; });
    toastWave.on('pause', () => { btn.textContent = '▶'; });
    toastWave.on('finish', () => { btn.textContent = '▶'; });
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
  const total = overallScore(p);
  const last = p.attempts[0];
  bg.hidden = false;
  bg.innerHTML = `<div class="ph-modal" role="dialog" aria-modal="true" aria-label="PHONIA Auswertung und Messvektor">
    <header>
      <div>
        <h2>Dorf-Auswertung &amp; Stil-Vektor</h2>
        <small>Jede Achse kann im Admin-Bereich zwischen Team-Modell (REST) und eingebauter Browser-Mechanik umgeschaltet werden</small>
      </div>
      <button type="button" class="ph-close" id="ph-sc-x" aria-label="Schließen">×</button>
    </header>
    <div class="ph-vec-grid">
      <div style="text-align:center">
        ${radarSVG(p.axes)}
        <div style="font:800 15px Nunito,sans-serif;color:#5c442c">Gesamt-Score: <strong style="font:650 24px Fraunces,serif;color:#3a2a1c">${total ?? '–'}${total !== null ? ' / 100' : ''}</strong></div>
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
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
          <a class="ph-icon-btn" href="lesebuch.html${location.search.includes('demo') ? '?demo' : ''}" style="text-decoration:none">📖 Zum Lesebuch</a>
          <a class="ph-icon-btn alt" href="team.html" style="text-decoration:none">⚙️ Admin &amp; Modell-Tausch</a>
          <button type="button" class="ph-icon-btn alt" id="ph-sc-reset">Verlauf leeren</button>
        </div>
      </div>
    </div>
    ${last ? `<div style="margin-top:18px;border-top:1px solid rgba(58,42,28,.12);padding-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <strong>Letzter Versuch: ${last.title} (${last.score}/100 · ${stufeLabel(last.score)})</strong>
        <span style="font:800 12px Nunito,sans-serif;color:#8a3d20">Quelle: ${last.sourceLabel || 'Standard'}</span>
      </div>
      ${playSrc ? `<div class="ph-wave-wrap" style="margin-top:10px">
        <button type="button" class="ph-icon-btn" id="ph-mod-play">▶ Abspielen</button>
        <div class="ph-wave-box" id="ph-mod-wave"></div>
      </div>` : ''}
    </div>` : ''}
  </div>`;
  bg.querySelector('#ph-sc-x').onclick = () => { bg.hidden = true; };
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
  if (self !== top) return null;
  if (sceneKey === 'laden') document.body.classList.add('has-shop-list');
  const cfg = getAdminConfig();
  if (sceneKey === 'dorf') {
    const h1 = document.querySelector('h1');
    if (h1 && (cfg.villageTitle || cfg.villageSub)) {
      h1.innerHTML = `${cfg.villageTitle || 'PHONIA'}<small>${cfg.villageSub || 'Wohin möchtest du?'}</small>`;
    }
  }
  const guide = await mountDGSGuide(sceneKey);
  let nav = document.getElementById('ph-top-hud');
  if (!nav) {
    nav = document.createElement('nav');
    nav.id = 'ph-top-hud';
    nav.className = 'ph-hud';
    nav.setAttribute('aria-label', 'PHONIA Steuerung');
    document.body.append(nav);
  }
  const q = location.search.includes('demo') ? '?demo' : '';
  function refresh() {
    const p = loadProfile();
    const sc = overallScore(p);
    const bars = AXES.map(a => `<i style="height:${Math.max(22, p.axes[a.id] ?? 26)}%"></i>`).join('');
    nav.innerHTML = `
      <button type="button" class="ph-pill gold" id="ph-btn-dgs" title="Alle 38 DGS-Gebärdenvideos &amp; Schritt-für-Schritt-Hilfe">
        <span>🤟 38 Gebärden</span>
      </button>
      ${sceneKey !== 'lesebuch' ? `<a class="ph-pill" href="lesebuch.html${q}" title="Lesebuch mit Wort-für-Wort-Auswertung"><span>📖 Lesebuch</span></a>` : ''}
      <button type="button" class="ph-pill" id="ph-btn-score" title="Dorf-Score &amp; 5D-Vektor">
        <span class="ph-bars">${bars}</span>
        <span>Score <b>${sc !== null ? sc : '–'}</b></span>
      </button>
      <a class="ph-pill" href="team.html" title="Einfacher Login &amp; Admin-Steuerung (Frontend, Scoring, Backend-Modelle)"><span>⚙️ Login / Admin</span></a>
    `;
    nav.querySelector('#ph-btn-dgs').onclick = () => guide.open('anleitung');
    nav.querySelector('#ph-btn-score').onclick = () => openScoreModal();
  }
  hudUpdater = refresh;
  refresh();

  if (sceneKey === 'dorf') {
    const houseSeq = {
      toShop: [['laden', 'tasse', 'sprechen'], '🏪 Laden: Wort sprechen'],
      toStudio: [['kamera', 'mund', 'foto'], '📷 Fotostudio: Lippen rund / breit'],
      toMill: [['wasser', 'langsam', 'pause'], '🌊 Mühle: Langsam & Pausen'],
      toBalloon: [['stimme', 'fliegen', 'fragen'], '🎈 Ballon: Tonhöhe & Frage'],
      toBook: [['buch', 'lesen', 'verstehen'], '📖 Lesebuch: Satz vorlesen']
    };
    for (const [id, [seq, label]] of Object.entries(houseSeq)) {
      const a = document.getElementById(id);
      if (!a) continue;
      a.addEventListener('mouseenter', () => guide.signSequence(seq, label));
      a.addEventListener('focus', () => guide.signSequence(seq, label));
    }
  }
  return { guide, refresh };
}
