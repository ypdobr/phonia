// Lightweight DGS Video & SignWriting helper (SignDict.org + ISWA 2010, zero emojis).
let CACHE = null;
const RE_SYM = /(S[123][0-9a-f]{2}[0-5][0-9a-f])(\d{3})x(\d{3})/g;
const RE_BOX = /[BLMR](\d{3})x(\d{3})/;

export async function loadDGS() {
  if (!CACHE) CACHE = await (await fetch('js/dgs_signs.json')).json();
  return CACHE;
}

export function relAsset(file) {
  return file ? file.replace(/^\/+/, '') : '';
}
export { relAsset as videoUrl };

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
  let x1 = Math.min(...pts.map(p => p.x)) - pad, y1 = Math.min(...pts.map(p => p.y)) - pad;
  let x2 = Math.max(box ? +box[1] : 0, ...pts.map(p => p.x + p.w)) + pad;
  let y2 = Math.max(box ? +box[2] : 0, ...pts.map(p => p.y + p.h)) + pad;
  const inner = pts.map(p => `<svg x="${p.x}" y="${p.y}">${p.g.replace(/class="sym-line"/g, `class="sym-line" fill="${ink}"`).replace(/class="sym-fill"\s+fill="#ffffff"/g, `class="sym-fill" fill="${fill}"`)}</svg>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x1} ${y1} ${Math.max(1, x2 - x1)} ${Math.max(1, y2 - y1)}" role="img" aria-label="DGS GebärdenSchrift">${inner}</svg>`;
}

export async function mountDGSGuide() {
  const dgs = await loadDGS();
  return { dgs, open() {}, close() {}, signForCue() {}, playSentence() {} };
}
