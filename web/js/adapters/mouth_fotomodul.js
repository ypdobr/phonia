// Isolated Frontend Adapter 3: Fotomodul (Video-Upload -> Synchronized Result Video + Ampelfeedback)
// Pipeline contract:
//   Input (multipart/form-data): `video` (MP4/MOV/WebM) + `targetText` (known word pair or sentence)
//   Output (JSON): { mode, resultVideoUrl, summary, segments: [{ startSec, endSec, phoneme, word, status: "gruen"|"gelb"|"rot", mouthHint }] }

function isStaticPagesHost() {
  const h = (typeof location !== 'undefined' && location.hostname) || '';
  return !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || location.protocol === 'file:';
}

export function resolveFotomodulUrl(endpoints) {
  const localOv = (localStorage.getItem('phonia.api.mundbild') || '').trim().replace(/\/+$/, '');
  if (localOv) return localOv.endsWith('/v1/fotomodul') ? localOv : `${localOv}/v1/fotomodul`;

  const mod = endpoints?.modules?.mouth_fotomodul || {};
  if (mod.enabled === false) return null;
  const path = mod.path || '/v1/fotomodul';
  const base = (mod.url || endpoints?.backendBaseUrl || '').trim().replace(/\/+$/, '');
  if (base) {
    return base.endsWith(path) ? base : `${base}${path}`;
  }
  if (endpoints?.autoSameOriginBackend && !isStaticPagesHost()) {
    return `${location.origin}${path}`;
  }
  return null;
}

export async function analyzeMouthVideo(endpoints, videoFileOrBlob, targetText) {
  const url = resolveFotomodulUrl(endpoints);
  if (url && videoFileOrBlob) {
    const fd = new FormData();
    fd.append('video', videoFileOrBlob, videoFileOrBlob?.name || 'aufnahme.mp4');
    fd.append('targetText', targetText || '');
    const resp = await fetch(url, { method: 'POST', body: fd });
    if (!resp.ok) throw new Error(`Fotomodul HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data.resultVideoUrl && videoFileOrBlob) {
      data.resultVideoUrl = URL.createObjectURL(videoFileOrBlob);
    }
    return data;
  }

  // Built-in simulation fallback when running pure static webspace without external backend URL
  await new Promise(r => setTimeout(r, 650));
  const localUrl = videoFileOrBlob ? URL.createObjectURL(videoFileOrBlob) : null;
  const words = String(targetText || 'Die müde Frau öffnet die grüne Tür.').trim().split(/\s+/).filter(Boolean).filter(w => w !== '–' && w !== '-');
  const dur = 3.2;
  const step = +(dur / Math.max(1, words.length)).toFixed(2);
  const segments = words.map((w, idx) => {
    const clean = w.replace(/[.,!?]/g, '');
    const hasRound = /[üöäÜÖÄ]|sch|Sch/.test(clean);
    const status = hasRound && idx === words.length - 1 ? 'gelb' : (idx === 1 && hasRound ? 'rot' : 'gruen');
    return {
      startSec: +(idx * step).toFixed(2),
      endSec: +((idx + 1) * step).toFixed(2),
      word: clean,
      phoneme: hasRound ? 'yː / øː' : 'a / e',
      status,
      mouthHint: status === 'gruen'
        ? 'Mundöffnung und Lippenform passen zum Soll-Laut.'
        : (status === 'gelb'
          ? `Bei „${clean}“ Lippenrundung noch etwas deutlicher halten.`
          : `Bei „${clean}“ fehlte die Lippenrundung nach vorn (Soll-Ist-Abweichung).`)
    };
  });

  return {
    mode: 'simulation',
    resultVideoUrl: localUrl,
    targetText,
    summary: 'Simulationsvorschau aktiv (echten Endpunkt in config/endpoints.json unter mouth_fotomodul.url eintragen).',
    segments
  };
}
