// Open-source German Sign Language (DGS) guide: SignDict/Wikisign videos (CC BY-SA 3.0 DE) + Sutton SignWriting ISWA 2010 vector glyphs (MIT).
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

export async function mountDGSGuide(sceneKey = 'dorf') {
  const dgs = await loadDGS();
  const scene = dgs.scenes[sceneKey] || dgs.scenes.dorf;
  let bg = document.getElementById('ph-dgs-modal');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'ph-dgs-modal';
    bg.className = 'ph-modal-bg';
    bg.hidden = true;
    document.body.append(bg);
    bg.addEventListener('click', e => { if (e.target === bg) close(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !bg.hidden) close(); });
  }

  let tab = 'anleitung', stepIdx = 0, rate = 1.0, dictVid = scene.steps?.[0]?.video || 'laden';

  function close() {
    bg.hidden = true;
    const v = bg.querySelector('video');
    if (v) v.pause();
  }

  function playVideo(vKey) {
    const info = dgs.videos[vKey] || dgs.videos.laden;
    const v = bg.querySelector('#ph-dgs-vid');
    const meta = bg.querySelector('#ph-dgs-meta');
    const title = bg.querySelector('#ph-dgs-vword');
    if (!v || !info) return;
    v.src = videoUrl(info.file);
    v.playbackRate = rate;
    v.play().catch(() => {});
    if (title) title.textContent = `DGS: ${info.word}`;
    if (meta) {
      meta.innerHTML = `Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})`;
    }
  }

  function render() {
    const activeVidKey = tab === 'anleitung' ? (scene.steps[stepIdx]?.video || 'laden') : dictVid;
    const info = dgs.videos[activeVidKey] || dgs.videos.laden;
    const headStrip = (scene.gloss || []).map(g => glossCardHTML(g, dgs)).join('');

    const bodyHTML = tab === 'anleitung'
      ? `<div class="ph-dgs-grid">
          <div class="ph-video-card">
            <video id="ph-dgs-vid" src="${videoUrl(info.file)}" autoplay loop muted playsinline></video>
            <div class="ph-video-bar">
              <strong id="ph-dgs-vword">DGS: ${info.word}</strong>
              <button type="button" class="ph-icon-btn" id="ph-dgs-rate">${rate < 1 ? '0.5x Langsam' : '1.0x Tempo'}</button>
            </div>
            <div class="ph-video-meta" id="ph-dgs-meta">
              Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})
            </div>
          </div>
          <div class="ph-steps">
            ${scene.steps.map((st, idx) => `
              <button type="button" class="ph-step ${idx === stepIdx ? 'on' : ''}" data-step="${idx}">
                <span class="ph-step-num">Schritt ${idx + 1}</span>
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
              <button type="button" class="ph-icon-btn" id="ph-dgs-rate">${rate < 1 ? '0.5x Langsam' : '1.0x Tempo'}</button>
            </div>
            <div class="ph-video-meta" id="ph-dgs-meta">
              Quelle: <a href="${info.signdict}" target="_blank" rel="noopener">SignDict #${info.id}</a> · ${info.author} (${info.license})
            </div>
          </div>
          <div>
            <p style="margin:0 0 8px;font:700 14px Nunito,sans-serif;color:#6b4f35">14 DGS-Videos (SignDict / Wikisign) &amp; ${Object.keys(dgs.fsw).length} GebärdenSchrift-Einträge (ISWA 2010):</p>
            <div class="ph-tabs" style="margin-bottom:10px">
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
          <small>Deutsche Gebärdensprache (SignDict.org) &amp; Sutton GebärdenSchrift (ISWA 2010)</small>
        </div>
        <button type="button" class="ph-close" id="ph-dgs-x" aria-label="Schließen">×</button>
      </header>
      <div class="ph-tabs">
        <button type="button" class="ph-tab ${tab === 'anleitung' ? 'on' : ''}" data-tab="anleitung">Anleitung in Gebärden</button>
        <button type="button" class="ph-tab ${tab === 'lexikon' ? 'on' : ''}" data-tab="lexikon">DGS-Bibliothek (${Object.keys(dgs.videos).length} Videos · ${Object.keys(dgs.fsw).length} Zeichen)</button>
      </div>
      <div class="ph-sw-strip" style="margin-bottom:14px">${headStrip}</div>
      ${bodyHTML}
    </div>`;

    const vidEl = bg.querySelector('#ph-dgs-vid');
    if (vidEl) { vidEl.playbackRate = rate; vidEl.play().catch(() => {}); }
    bg.querySelector('#ph-dgs-x').onclick = close;
    bg.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { tab = b.dataset.tab; render(); }; });
    bg.querySelectorAll('[data-step]').forEach(b => {
      b.onclick = () => {
        stepIdx = +b.dataset.step;
        bg.querySelectorAll('[data-step]').forEach((el, j) => el.classList.toggle('on', j === stepIdx));
        playVideo(scene.steps[stepIdx].video);
      };
    });
    bg.querySelectorAll('[data-vid]').forEach(b => {
      b.onclick = () => {
        dictVid = b.dataset.vid;
        bg.querySelectorAll('[data-vid]').forEach(el => el.classList.toggle('on', el.dataset.vid === dictVid));
        playVideo(dictVid);
      };
    });
    const rateBtn = bg.querySelector('#ph-dgs-rate');
    if (rateBtn) {
      rateBtn.onclick = () => {
        rate = rate < 1 ? 1.0 : 0.5;
        rateBtn.textContent = rate < 1 ? '0.5x Langsam' : '1.0x Tempo';
        const v = bg.querySelector('#ph-dgs-vid');
        if (v) v.playbackRate = rate;
      };
    }
  }

  return {
    dgs,
    open(initialTab = 'anleitung', videoOverride = null) {
      tab = initialTab;
      if (videoOverride && dgs.videos[videoOverride]) {
        dictVid = videoOverride;
        const idx = scene.steps.findIndex(s => s.video === videoOverride);
        if (idx >= 0) stepIdx = idx;
      }
      bg.hidden = false;
      render();
    },
    close
  };
}
