// Open-source German Sign Language (DGS) module — zero emojis, clinical-grade accessibility:
// 1. Full-Sentence Continuous DGS Avatar via open-source sign.mt + pose-viewer@1.2.0 (MIT) — signs complete German sentences continuously with full 21-joint hand/finger articulation.
// 2. 38 Real Human DGS Reference Videos from SignDict.org (incl. #435 Laden) + 77 Sutton GebärdenSchrift vector signs (ISWA 2010, MIT).
import { setNonce as _pvInit } from '../vendor/pose-viewer/pose-viewer.esm.js'
void _pvInit;

let CACHE = null;
const RE_SYM = /(S[123][0-9a-f]{2}[0-5][0-9a-f])(\d{3})x(\d{3})/g;
const RE_BOX = /[BLMR](\d{3})x(\d{3})/;

export const SENTENCE_CATALOG = {
  dorf_intro: {
    pose: 'signs/sentences/dorf_intro.pose',
    de: 'Willkommen im Dorf. Bitte wähle ein Haus zum Üben aus.',
    videos: ['willkommen', 'dorf', 'haus', 'spielen']
  },
  laden_intro: {
    pose: 'signs/sentences/laden_intro.pose',
    de: 'Willkommen im Laden. Bitte sprich das gezeigte Wort ruhig und deutlich in das Mikrofon.',
    videos: ['laden', 'wort', 'mikrofon', 'sprechen']
  },
  laden_tasse: {
    pose: 'signs/sentences/laden_tasse.pose',
    de: 'Bitte sage das Wort Tasse. Lass die Lippen beim S breit.',
    videos: ['tasse', 'mund', 'sprechen']
  },
  laden_tasche: {
    pose: 'signs/sentences/laden_tasche.pose',
    de: 'Bitte sage das Wort Tasche. Schiebe die Lippen beim Sch nach vorn.',
    videos: ['tasche', 'mund', 'sprechen']
  },
  laden_kasse: {
    pose: 'signs/sentences/laden_kasse.pose',
    de: 'Bitte sage das Wort Kasse. Das K entsteht hinten im Mund.',
    videos: ['kasse', 'mund', 'sprechen']
  },
  laden_lauter: {
    pose: 'signs/sentences/laden_lauter.pose',
    de: 'Bitte sprich etwas lauter oder gehe näher an das Mikrofon.',
    videos: ['laut', 'mikrofon', 'sprechen']
  },
  laden_nochmal: {
    pose: 'signs/sentences/laden_nochmal.pose',
    de: 'Fast geschafft. Schau auf den Hinweis zur Mundform und sprich das Wort noch einmal.',
    videos: ['mund', 'wiederholen', 'sprechen']
  },
  laden_gut: {
    pose: 'signs/sentences/laden_gut.pose',
    de: 'Sehr gut gesprochen. Das Wort wurde klar verstanden.',
    videos: ['verstehen', 'richtig', 'gut']
  },
  ballon_summen: {
    pose: 'signs/sentences/ballon_summen.pose',
    de: 'Summe ruhig mit geschlossenem Mund. Eine höhere Stimme hebt den Ballon, eine tiefere Stimme senkt ihn.',
    videos: ['stimme', 'fliegen', 'langsam']
  },
  ballon_frage: {
    pose: 'signs/sentences/ballon_frage.pose',
    de: 'Bitte sprich den Satz als Frage. Am Ende geht deine Stimme nach oben.',
    videos: ['satz', 'fragen', 'sprechen']
  },
  ballon_aussage: {
    pose: 'signs/sentences/ballon_aussage.pose',
    de: 'Bitte sprich den Satz als Aussage. Am Ende geht deine Stimme ruhig nach unten.',
    videos: ['satz', 'sprechen', 'leise']
  },
  muehle_intro: {
    pose: 'signs/sentences/muehle_intro.pose',
    de: 'Sprich den Satz langsam vor. Mache bei jedem Sack eine kurze Pause.',
    videos: ['wasser', 'langsam', 'sprechen', 'pause']
  },
  muehle_schnell: {
    pose: 'signs/sentences/muehle_schnell.pose',
    de: 'Das war zu schnell. Bitte sprich langsamer und mache eine deutliche Pause.',
    videos: ['langsam', 'pause', 'wiederholen']
  },
  studio_intro: {
    pose: 'signs/sentences/studio_intro.pose',
    de: 'Schau bitte gerade in die Kamera. Die Aufnahme bleibt auf deinem Gerät.',
    videos: ['kamera', 'mund', 'foto']
  },
  studio_rund: {
    pose: 'signs/sentences/studio_rund.pose',
    de: 'Bitte forme deutlich runde Lippen nach vorn und sprich das Wort.',
    videos: ['tuer', 'mund', 'sprechen']
  },
  studio_breit: {
    pose: 'signs/sentences/studio_breit.pose',
    de: 'Bitte ziehe die Mundwinkel breit zur Seite und sprich das Wort.',
    videos: ['lesen', 'mund', 'sprechen']
  },
  lesebuch_intro: {
    pose: 'signs/sentences/lesebuch_intro.pose',
    de: 'Lies den Satz ruhig vor. Tippe auf markierte Wörter, um die Laute genau zu sehen.',
    videos: ['buch', 'lesen', 'sprechen', 'verstehen']
  }
};

const SCENE_DEFAULT_SENTENCE = {
  dorf: 'dorf_intro',
  laden: 'laden_intro',
  ballon: 'ballon_summen',
  muehle: 'muehle_intro',
  studio: 'studio_intro',
  lesebuch: 'lesebuch_intro'
};

export async function loadDGS() {
  if (CACHE) return CACHE;
  CACHE = await (await fetch('js/dgs_signs.json')).json();
  return CACHE;
}

export function renderFSW(fsw, dgs, { ink = '#3a2a1c', fill = '#fffaf0', pad = 6 } = {}) {
  if (!fsw || !dgs?.symbols) return '';
  const box = RE_BOX.exec(fsw);
  const pts = [];
  let m;
  RE_SYM.lastIndex = 0;
  while ((m = RE_SYM.exec(fsw))) {
    const sym = dgs.symbols[m[1]];
    if (sym) pts.push({ key: m[1], x: +m[2], y: +m[3], w: sym.w, h: sym.h, g: sym.g });
  }
  if (!pts.length) return '';
  let x1 = Math.min(...pts.map(p => p.x)), y1 = Math.min(...pts.map(p => p.y));
  let x2 = Math.max(box ? +box[1] : 0, ...pts.map(p => p.x + p.w));
  let y2 = Math.max(box ? +box[2] : 0, ...pts.map(p => p.y + p.h));
  x1 -= pad; y1 -= pad; x2 += pad; y2 += pad;
  const inner = pts.map(p => {
    const g = p.g
      .replace(/class="sym-line"/g, `class="sym-line" fill="${ink}"`)
      .replace(/class="sym-fill"\s+fill="#ffffff"/g, `class="sym-fill" fill="${fill}"`);
    return `<svg x="${p.x}" y="${p.y}">${g}</svg>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x1} ${y1} ${Math.max(1, x2 - x1)} ${Math.max(1, y2 - y1)}" role="img" aria-label="DGS GebärdenSchrift">${inner}</svg>`;
}

export function glossCardHTML(word, dgs, opts = {}) {
  const key = String(word || '').toLowerCase().trim();
  const fsw = dgs?.fsw?.[key];
  const svg = fsw ? renderFSW(fsw, dgs, opts) : '';
  if (!svg) return `<div class="ph-sw-card"><span>${word}</span></div>`;
  return `<div class="ph-sw-card" title="GebärdenSchrift (DGS): ${word}">${svg}<span>${word}</span></div>`;
}

export function relAsset(file) {
  if (!file) return '';
  return file.replace(/^\/+/, '');
}

export { relAsset as videoUrl };

function getAdminCfg() {
  try { return JSON.parse(localStorage.getItem('phonia.admin.cfg') || '{}'); } catch { return {}; }
}

export async function mountDGSGuide(sceneKey = 'dorf') {
  const dgs = await loadDGS();
  const scene = dgs.scenes[sceneKey] || dgs.scenes.dorf;
  const cfg = getAdminCfg();
  if (sceneKey === 'ballon' || sceneKey === 'dorf') document.body.classList.add('dgs-right');

  let bg = document.getElementById('ph-dgs-modal');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'ph-dgs-modal';
    bg.className = 'ph-modal-bg';
    bg.hidden = true;
    document.body.append(bg);
    bg.addEventListener('click', e => { if (e.target === bg) closeModal(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !bg.hidden) closeModal(); });
  }

  let modalTab = 'saetze', modalSentenceKey = SCENE_DEFAULT_SENTENCE[sceneKey] || 'dorf_intro', dictVid = 'laden', rate = +(cfg.dgsSpeed || 0.85);

  function closeModal() {
    bg.hidden = true;
    const v = bg.querySelector('video');
    if (v) v.pause();
  }

  function renderModal() {
    const sent = SENTENCE_CATALOG[modalSentenceKey] || SENTENCE_CATALOG.dorf_intro;
    const info = dgs.videos[dictVid] || dgs.videos.laden;

    const bodyHTML = modalTab === 'saetze'
      ? `<div class="ph-dgs-grid">
          <div class="ph-video-card" style="background:#101419">
            <pose-viewer id="ph-mod-pose" src="${relAsset(sent.pose)}" autoplay loop aspect-ratio="1" background="#101419" thickness="2" padding="14px" style="display:block;width:100%;height:300px"></pose-viewer>
            <div class="ph-video-bar">
              <strong>Ganzer Satz in DGS</strong>
              <span style="font-size:12px;opacity:.8">sign.mt / pose-viewer (MIT)</span>
            </div>
            <div class="ph-video-meta" style="color:#f4ead8;font-size:13.5px;font-weight:700">${sent.de}</div>
          </div>
          <div class="ph-steps" style="max-height:54vh;overflow-y:auto;padding-right:4px">
            ${Object.entries(SENTENCE_CATALOG).map(([k, s]) => `
              <button type="button" class="ph-step ${k === modalSentenceKey ? 'on' : ''}" data-msent="${k}">
                <span class="ph-step-num">DGS-Satz</span>
                <p style="margin:4px 0 0">${s.de}</p>
              </button>
            `).join('')}
          </div>
        </div>`
      : `<div class="ph-dgs-grid">
          <div class="ph-video-card">
            <video id="ph-dgs-vid" src="${relAsset(info.file)}" autoplay loop muted playsinline></video>
            <div class="ph-video-bar">
              <strong id="ph-dgs-vword">DGS-Einzelgebärde: ${info.word}</strong>
              <button type="button" class="ph-icon-btn" id="ph-dgs-rate">${rate < 0.7 ? '0.5x Langsam' : 'Normal'}</button>
            </div>
            <div class="ph-video-meta" id="ph-dgs-meta">
              Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})
            </div>
          </div>
          <div>
            <p style="margin:0 0 8px;font:700 14px Nunito,sans-serif;color:#5b442d">${Object.keys(dgs.videos).length} Einzelvideos (SignDict.org) und ${Object.keys(dgs.fsw).length} GebärdenSchrift-Zeichen (ISWA 2010):</p>
            <div class="ph-tabs" style="margin-bottom:10px;max-height:145px;overflow-y:auto">
              ${Object.entries(dgs.videos).map(([k, v]) => `<button type="button" class="ph-tab ${k === dictVid ? 'on' : ''}" data-vid="${k}">${v.word}</button>`).join('')}
            </div>
            <div class="ph-dict-grid">
              ${Object.keys(dgs.fsw).sort().map(w => glossCardHTML(w, dgs)).join('')}
            </div>
          </div>
        </div>`;

    bg.innerHTML = `<div class="ph-modal" role="dialog" aria-modal="true" aria-label="Gebärdensprache DGS">
      <header>
        <div>
          <h2>Gebärdensprache (DGS)</h2>
          <small>Vollständige Satz-Gebärden (sign.mt / pose-viewer) sowie Einzelgebärden (SignDict.org &amp; ISWA 2010)</small>
        </div>
        <button type="button" class="ph-close" id="ph-dgs-x" aria-label="Schließen">×</button>
      </header>
      <div class="ph-tabs">
        <button type="button" class="ph-tab ${modalTab === 'saetze' ? 'on' : ''}" data-tab="saetze">Ganze Anleitungssätze (DGS-Avatar)</button>
        <button type="button" class="ph-tab ${modalTab === 'lexikon' ? 'on' : ''}" data-tab="lexikon">Einzelgebärden-Lexikon (${Object.keys(dgs.videos).length} Videos)</button>
      </div>
      ${bodyHTML}
    </div>`;

    bg.querySelector('#ph-dgs-x').onclick = closeModal;
    bg.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { modalTab = b.dataset.tab; renderModal(); }; });
    bg.querySelectorAll('[data-msent]').forEach(b => {
      b.onclick = () => { modalSentenceKey = b.dataset.msent; renderModal(); };
    });
    bg.querySelectorAll('[data-vid]').forEach(b => {
      b.onclick = () => { dictVid = b.dataset.vid; renderModal(); };
    });
    const vidEl = bg.querySelector('#ph-dgs-vid');
    if (vidEl) { vidEl.playbackRate = rate; vidEl.play().catch(() => {}); }
    const rateBtn = bg.querySelector('#ph-dgs-rate');
    if (rateBtn) {
      rateBtn.onclick = () => {
        rate = rate < 0.7 ? 0.9 : 0.5;
        rateBtn.textContent = rate < 0.7 ? '0.5x Langsam' : 'Normal';
        const v = bg.querySelector('#ph-dgs-vid');
        if (v) v.playbackRate = rate;
      };
    }
  }

  // --- Always-On Full-Sentence DGS Companion Window ---
  let pip = document.getElementById('ph-dgs-pip');
  let activeSentenceKey = SCENE_DEFAULT_SENTENCE[sceneKey] || 'dorf_intro';
  let viewMode = 'sentence'; // 'sentence' (continuous full-sentence DGS avatar) | 'video' (SignDict human videos)
  let seqIdx = 0;
  let pipRate = +(cfg.dgsSpeed || 0.85);
  let minimized = cfg.dgsAuto === false;
  let large = false;

  if (!pip && self === top) {
    pip = document.createElement('aside');
    pip.id = 'ph-dgs-pip';
    pip.className = 'ph-dgs-pip' + (minimized ? ' min' : '');
    pip.setAttribute('aria-label', 'Gebärdensprache DGS Anleitung');
    document.body.append(pip);
  }

  function renderPip() {
    if (!pip) return;
    pip.classList.toggle('min', minimized);
    pip.classList.toggle('large', large && !minimized);
    const sent = SENTENCE_CATALOG[activeSentenceKey] || SENTENCE_CATALOG.dorf_intro;
    const vidKeys = (sent.videos || ['sprechen']).filter(k => dgs.videos[k]);
    if (!vidKeys.length) vidKeys.push('laden');
    const curVid = dgs.videos[vidKeys[seqIdx % vidKeys.length]] || dgs.videos.laden;

    if (minimized) {
      pip.innerHTML = `<div class="ph-pip-top" style="padding:9px 15px;cursor:pointer;border:0" id="ph-pip-expand">
        <span>Gebärdensprache (DGS) einblenden</span>
      </div>`;
      pip.querySelector('#ph-pip-expand').onclick = () => { minimized = false; renderPip(); };
      return;
    }

    const stageHTML = viewMode === 'sentence'
      ? `<pose-viewer id="ph-pip-pose" src="${relAsset(sent.pose)}" autoplay loop background="#101419" thickness="2" padding="12px"></pose-viewer>`
      : `<video id="ph-pip-video" src="${relAsset(curVid.file)}" autoplay muted playsinline></video>`;

    pip.innerHTML = `
      <div class="ph-pip-top">
        <span>DGS-Anleitung (Ganzer Satz)</span>
        <div style="display:flex;gap:4px">
          <button type="button" id="ph-pip-mode" class="${viewMode === 'video' ? 'on' : ''}" title="Zwischen Satz-Avatar und menschlichen Einzelvideos wechseln">${viewMode === 'sentence' ? 'Einzelvideos' : 'Ganzer Satz'}</button>
          <button type="button" id="ph-pip-size" class="${large ? 'on' : ''}" title="Fenster vergrößern">${large ? 'Klein' : 'Groß'}</button>
          <button type="button" id="ph-pip-all" title="Alle Sätze und Lexikon öffnen">Lexikon</button>
          <button type="button" id="ph-pip-min" title="Ausblenden">Aus</button>
        </div>
      </div>
      <div class="ph-pip-body">
        <div class="ph-pip-stage">${stageHTML}</div>
        <div class="ph-pip-sentence">
          <small>${viewMode === 'sentence' ? 'Gebärdeter Satz (Deutsche Gebärdensprache)' : `SignDict Video #${curVid.id}: ${curVid.word}`}</small>
          <span id="ph-pip-text">${sent.de}</span>
        </div>
        ${viewMode === 'video' ? `<div class="ph-pip-seq">
          ${vidKeys.map((k, i) => `<button type="button" class="ph-seq-chip ${i === (seqIdx % vidKeys.length) ? 'on' : ''}" data-si="${i}">${dgs.videos[k]?.word || k}</button>`).join('')}
        </div>` : ''}
      </div>
    `;

    if (viewMode === 'video') {
      const vEl = pip.querySelector('#ph-pip-video');
      if (vEl) {
        vEl.playbackRate = pipRate;
        vEl.onended = () => { seqIdx = (seqIdx + 1) % vidKeys.length; renderPip(); };
        vEl.play().catch(() => {});
      }
      pip.querySelectorAll('[data-si]').forEach(b => {
        b.onclick = () => { seqIdx = +b.dataset.si; renderPip(); };
      });
    }

    pip.querySelector('#ph-pip-mode').onclick = () => {
      viewMode = viewMode === 'sentence' ? 'video' : 'sentence';
      seqIdx = 0;
      renderPip();
    };
    pip.querySelector('#ph-pip-size').onclick = () => { large = !large; renderPip(); };
    pip.querySelector('#ph-pip-all').onclick = () => openModal('saetze');
    pip.querySelector('#ph-pip-min').onclick = () => { minimized = true; renderPip(); };
  }

  function playSentence(sentenceKey, customDeText = '') {
    if (!SENTENCE_CATALOG[sentenceKey]) return;
    activeSentenceKey = sentenceKey;
    seqIdx = 0;
    renderPip();
    if (customDeText && pip && !minimized) {
      const t = pip.querySelector('#ph-pip-text');
      if (t) t.textContent = customDeText;
    }
  }

  function signForCue(cue, customDeText = '') {
    const k = String(cue || '').trim();
    const map = {
      Tasse: 'laden_tasse',
      Tasche: 'laden_tasche',
      Kasse: 'laden_kasse',
      lauter: 'laden_lauter',
      nochmal: 'laden_nochmal',
      gut: 'laden_gut',
      ton: 'ballon_summen',
      frage: 'ballon_frage',
      aussage: 'ballon_aussage',
      start: 'muehle_intro',
      schnell: 'muehle_schnell',
      Tür: 'studio_rund',
      lösen: 'studio_rund',
      Tier: 'studio_breit',
      lesen: 'studio_breit'
    };
    const skey = SENTENCE_CATALOG[k] ? k : (map[k] || SCENE_DEFAULT_SENTENCE[sceneKey] || 'dorf_intro');
    playSentence(skey, customDeText);
  }

  function openModal(initialTab = 'saetze') {
    modalTab = initialTab;
    modalSentenceKey = activeSentenceKey;
    bg.hidden = false;
    renderModal();
  }

  renderPip();
  window.phoniaSign = signForCue;
  window.phoniaSentence = playSentence;

  return { dgs, open: openModal, close: closeModal, signForCue, playSentence };
}
