// Open-source German Sign Language (DGS) system:
// 1. Always-On Live Human DGS Video Signer Companion (38 SignDict.org videos, automatic multi-sign sentence playback + 0.5x slow motion)
// 2. Sutton SignWriting ISWA 2010 vector GebärdenSchrift renderer (MIT, 77 DGS signs)
// 3. Full DGS Dictionary & Step-by-Step Visual Guide modal.
let CACHE = null;
const RE_SYM = /(S[123][0-9a-f]{2}[0-5][0-9a-f])(\d{3})x(\d{3})/g;
const RE_BOX = /[BLMR](\d{3})x(\d{3})/;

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

export function videoUrl(file) {
  if (!file) return '';
  return file.replace(/^\/+/, '');
}

function getAdminCfg() {
  try { return JSON.parse(localStorage.getItem('phonia.admin.cfg') || '{}'); } catch { return {}; }
}

export async function mountDGSGuide(sceneKey = 'dorf') {
  const dgs = await loadDGS();
  const scene = dgs.scenes[sceneKey] || dgs.scenes.dorf;
  const cfg = getAdminCfg();
  if (sceneKey === 'ballon' || sceneKey === 'dorf') document.body.classList.add('dgs-right');

  // --- 1. Full Modal Guide & 38-Video Library ---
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

  let tab = 'anleitung', stepIdx = 0, rate = +(cfg.dgsSpeed || 0.85), dictVid = scene.steps?.[0]?.video || 'laden';

  function closeModal() {
    bg.hidden = true;
    const v = bg.querySelector('video');
    if (v) v.pause();
  }

  function playModalVideo(vKey) {
    const info = dgs.videos[vKey] || dgs.videos.laden;
    const v = bg.querySelector('#ph-dgs-vid');
    const meta = bg.querySelector('#ph-dgs-meta');
    const title = bg.querySelector('#ph-dgs-vword');
    if (!v || !info) return;
    v.src = videoUrl(info.file);
    v.playbackRate = rate;
    v.play().catch(() => {});
    if (title) title.textContent = `DGS: ${info.word}`;
    if (meta) meta.innerHTML = `Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})`;
  }

  function renderModal() {
    const activeVidKey = tab === 'anleitung' ? (scene.steps[stepIdx]?.video || 'laden') : dictVid;
    const info = dgs.videos[activeVidKey] || dgs.videos.laden;
    const headStrip = (scene.gloss || []).map(g => glossCardHTML(g, dgs)).join('');

    const bodyHTML = tab === 'anleitung'
      ? `<div class="ph-dgs-grid">
          <div class="ph-video-card">
            <video id="ph-dgs-vid" src="${videoUrl(info.file)}" autoplay loop muted playsinline></video>
            <div class="ph-video-bar">
              <strong id="ph-dgs-vword">DGS: ${info.word}</strong>
              <button type="button" class="ph-icon-btn" id="ph-dgs-rate">${rate < 0.7 ? '0.5x Langsam' : 'Normal'}</button>
            </div>
            <div class="ph-video-meta" id="ph-dgs-meta">
              Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})
            </div>
          </div>
          <div class="ph-steps">
            ${scene.steps.map((st, idx) => `
              <button type="button" class="ph-step ${idx === stepIdx ? 'on' : ''}" data-step="${idx}">
                <span class="ph-step-num">${st.icon || ('Schritt ' + (idx + 1))}</span>
                <p>${st.text}</p>
                <div class="ph-sw-strip">${(st.gloss || []).map(g => glossCardHTML(g, dgs)).join('')}</div>
              </button>
            `).join('')}
          </div>
        </div>`
      : `<div class="ph-dgs-grid">
          <div class="ph-video-card">
            <video id="ph-dgs-vid" src="${videoUrl(info.file)}" autoplay loop muted playsinline></video>
            <div class="ph-video-bar">
              <strong id="ph-dgs-vword">DGS: ${info.word}</strong>
              <button type="button" class="ph-icon-btn" id="ph-dgs-rate">${rate < 0.7 ? '0.5x Langsam' : 'Normal'}</button>
            </div>
            <div class="ph-video-meta" id="ph-dgs-meta">
              Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})
            </div>
          </div>
          <div>
            <p style="margin:0 0 8px;font:700 14px Nunito,sans-serif;color:#6b4f35">${Object.keys(dgs.videos).length} echte DGS-Gebärdenvideos (SignDict.org) &amp; ${Object.keys(dgs.fsw).length} GebärdenSchrift-Zeichen (ISWA 2010):</p>
            <div class="ph-tabs" style="margin-bottom:10px;max-height:145px;overflow-y:auto">
              ${Object.entries(dgs.videos).map(([k, v]) => `<button type="button" class="ph-tab ${k === dictVid ? 'on' : ''}" data-vid="${k}">${v.word}</button>`).join('')}
            </div>
            <div class="ph-dict-grid">
              ${Object.keys(dgs.fsw).sort().map(w => glossCardHTML(w, dgs)).join('')}
            </div>
          </div>
        </div>`;

    bg.innerHTML = `<div class="ph-modal" role="dialog" aria-modal="true" aria-label="DGS Gebärden-Anleitung">
      <header>
        <div>
          <h2>${scene.title}</h2>
          <small>Visuelle Anleitung in Deutscher Gebärdensprache (SignDict.org) &amp; GebärdenSchrift (ISWA 2010)</small>
        </div>
        <button type="button" class="ph-close" id="ph-dgs-x" aria-label="Schließen">×</button>
      </header>
      <div class="ph-tabs">
        <button type="button" class="ph-tab ${tab === 'anleitung' ? 'on' : ''}" data-tab="anleitung">Schritt-für-Schritt in Gebärden</button>
        <button type="button" class="ph-tab ${tab === 'lexikon' ? 'on' : ''}" data-tab="lexikon">Alle ${Object.keys(dgs.videos).length} DGS-Videos &amp; Bibliothek</button>
      </div>
      <div class="ph-sw-strip" style="margin-bottom:14px">${headStrip}</div>
      ${bodyHTML}
    </div>`;

    const vidEl = bg.querySelector('#ph-dgs-vid');
    if (vidEl) { vidEl.playbackRate = rate; vidEl.play().catch(() => {}); }
    bg.querySelector('#ph-dgs-x').onclick = closeModal;
    bg.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { tab = b.dataset.tab; renderModal(); }; });
    bg.querySelectorAll('[data-step]').forEach(b => {
      b.onclick = () => {
        stepIdx = +b.dataset.step;
        bg.querySelectorAll('[data-step]').forEach((el, j) => el.classList.toggle('on', j === stepIdx));
        playModalVideo(scene.steps[stepIdx].video);
      };
    });
    bg.querySelectorAll('[data-vid]').forEach(b => {
      b.onclick = () => {
        dictVid = b.dataset.vid;
        bg.querySelectorAll('[data-vid]').forEach(el => el.classList.toggle('on', el.dataset.vid === dictVid));
        playModalVideo(dictVid);
      };
    });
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

  // --- 2. ALWAYS-ON Live DGS Video Companion (PiP Signer Window) ---
  let pip = document.getElementById('ph-dgs-pip');
  let curSeq = (scene.sequence && scene.sequence.length ? scene.sequence : ['willkommen', 'sprechen']).filter(k => dgs.videos[k]);
  if (!curSeq.length) curSeq = ['laden'];
  let seqIdx = 0, pipRate = +(cfg.dgsSpeed || 0.85), actionLabel = scene.action || scene.title;
  let minimized = cfg.dgsAuto === false;

  if (!pip && self === top) {
    pip = document.createElement('aside');
    pip.id = 'ph-dgs-pip';
    pip.className = 'ph-dgs-pip' + (minimized ? ' min' : '');
    pip.setAttribute('aria-label', 'Live Gebärdensprach-Assistent (DGS)');
    document.body.append(pip);
  }

  function renderPip() {
    if (!pip) return;
    pip.classList.toggle('min', minimized);
    const vKey = curSeq[seqIdx] || curSeq[0];
    const info = dgs.videos[vKey] || dgs.videos.laden;
    const fswKey = (info.fsw_key || info.word || '').toLowerCase();
    const swSvg = dgs.fsw[fswKey] ? renderFSW(dgs.fsw[fswKey], dgs) : '';

    if (minimized) {
      pip.innerHTML = `<div class="ph-pip-top" style="padding:8px 14px;cursor:pointer" id="ph-pip-expand">
        <span>🤟 DGS-Video zeigen</span>
      </div>`;
      pip.querySelector('#ph-pip-expand').onclick = () => { minimized = false; renderPip(); };
      return;
    }

    pip.innerHTML = `
      <div class="ph-pip-top">
        <span>🤟 DGS-Begleiter</span>
        <div style="display:flex;gap:4px">
          <button type="button" id="ph-pip-spd" title="Video-Geschwindigkeit">${pipRate < 0.7 ? '0.5×' : '1×'}</button>
          <button type="button" id="ph-pip-lib" title="Alle 38 Gebärden &amp; Schritte öffnen">Alle</button>
          <button type="button" id="ph-pip-min" title="Verkleinern">–</button>
        </div>
      </div>
      <div class="ph-pip-body">
        <div class="ph-pip-vid-wrap">
          <video id="ph-pip-video" src="${videoUrl(info.file)}" autoplay muted playsinline></video>
          <div class="ph-pip-action" id="ph-pip-act">${actionLabel}</div>
        </div>
        <div class="ph-pip-seq" id="ph-pip-chips">
          ${curSeq.map((k, i) => `<button type="button" class="ph-seq-chip ${i === seqIdx ? 'on' : ''}" data-si="${i}">${(dgs.videos[k]?.word || k)}</button>`).join('')}
        </div>
        <div class="ph-pip-sw" id="ph-pip-foot">
          <div style="display:flex;align-items:center;gap:6px">${swSvg}<span>Gebärde: <strong>${info.word}</strong></span></div>
          <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a>
        </div>
      </div>
    `;

    const vEl = pip.querySelector('#ph-pip-video');
    vEl.playbackRate = pipRate;
    vEl.onended = () => {
      seqIdx = (seqIdx + 1) % curSeq.length;
      stepPipVideo();
    };
    vEl.play().catch(() => {});

    pip.querySelector('#ph-pip-spd').onclick = () => {
      pipRate = pipRate < 0.7 ? 0.88 : 0.5;
      pip.querySelector('#ph-pip-spd').textContent = pipRate < 0.7 ? '0.5×' : '1×';
      vEl.playbackRate = pipRate;
    };
    pip.querySelector('#ph-pip-lib').onclick = () => openModal('anleitung');
    pip.querySelector('#ph-pip-min').onclick = () => { minimized = true; renderPip(); };
    pip.querySelectorAll('[data-si]').forEach(b => {
      b.onclick = () => { seqIdx = +b.dataset.si; stepPipVideo(); };
    });
  }

  function stepPipVideo() {
    if (!pip || minimized) return;
    const vKey = curSeq[seqIdx] || curSeq[0];
    const info = dgs.videos[vKey] || dgs.videos.laden;
    const vEl = pip.querySelector('#ph-pip-video');
    if (vEl) {
      vEl.src = videoUrl(info.file);
      vEl.playbackRate = pipRate;
      vEl.play().catch(() => {});
    }
    pip.querySelectorAll('[data-si]').forEach((b, i) => b.classList.toggle('on', i === seqIdx));
    const foot = pip.querySelector('#ph-pip-foot');
    if (foot) {
      const fswKey = (info.fsw_key || info.word || '').toLowerCase();
      const swSvg = dgs.fsw[fswKey] ? renderFSW(dgs.fsw[fswKey], dgs) : '';
      foot.innerHTML = `<div style="display:flex;align-items:center;gap:6px">${swSvg}<span>Gebärde: <strong>${info.word}</strong></span></div>
        <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a>`;
    }
  }

  function signSequence(keys, label = '') {
    const valid = (Array.isArray(keys) ? keys : [keys]).filter(k => dgs.videos[k]);
    if (!valid.length) return;
    curSeq = valid;
    seqIdx = 0;
    if (label) actionLabel = label;
    renderPip();
  }

  function signForWord(wordOrCue, label = '') {
    const raw = String(wordOrCue || '').trim();
    const mapped = scene.word_sequences?.[raw] || scene.word_sequences?.[raw.toLowerCase()];
    if (mapped && mapped.length) return signSequence(mapped, label || raw);
    const norm = raw.toLowerCase().replace(/ü/g, 'ue').replace(/ö/g, 'oe').replace(/ä/g, 'ae').replace(/[.,!?]/g, '');
    if (dgs.videos[norm]) return signSequence([norm, 'sprechen'], label || `Jetzt sprechen: ${raw}`);
    if (dgs.videos[raw.toLowerCase()]) return signSequence([raw.toLowerCase(), 'sprechen'], label || `Jetzt sprechen: ${raw}`);
  }

  function openModal(initialTab = 'anleitung', videoOverride = null) {
    tab = initialTab;
    if (videoOverride && dgs.videos[videoOverride]) {
      dictVid = videoOverride;
      const idx = scene.steps.findIndex(s => s.video === videoOverride);
      if (idx >= 0) stepIdx = idx;
    }
    bg.hidden = false;
    renderModal();
  }

  renderPip();
  window.phoniaSign = signForWord;
  window.phoniaSignSeq = signSequence;

  return { dgs, open: openModal, close: closeModal, signForWord, signSequence };
}
