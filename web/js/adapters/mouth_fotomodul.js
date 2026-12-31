// Isolated Frontend Adapter 3: Fotomodul (Video-Upload + exerciseId -> Result Video + Ampelfeedback)
// Pipeline contract:
//   Input (multipart/form-data): `video` (MP4/MOV/WebM) + `targetText` + `exerciseId`
//   Output (JSON): { mode: "live_pipeline"|"simulation", resultVideoUrl, summary, segments: [...] }

function isStaticPagesHost() {
  const h = (typeof location !== 'undefined' && location.hostname) || '';
  return !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.surge.sh') || location.protocol === 'file:';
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

export async function analyzeMouthVideo(endpoints, videoFileOrBlob, targetText, exerciseId = 'kasse_gasse') {
  const url = resolveFotomodulUrl(endpoints);
  if (url && videoFileOrBlob) {
    const fd = new FormData();
    fd.append('video', videoFileOrBlob, videoFileOrBlob?.name || 'aufnahme.mp4');
    fd.append('targetText', targetText || '');
    fd.append('exerciseId', exerciseId || '');
    const resp = await fetch(url, { method: 'POST', body: fd });
    if (!resp.ok) throw new Error(`Fotomodul HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data.resultVideoUrl && videoFileOrBlob) {
      data.resultVideoUrl = URL.createObjectURL(videoFileOrBlob);
    }
    return data;
  }

  await new Promise(r => setTimeout(r, 550));
  const localUrl = videoFileOrBlob ? URL.createObjectURL(videoFileOrBlob) : null;
  const words = String(targetText || 'Kasse – Gasse').trim().split(/\s+/).filter(Boolean).filter(w => w !== '–' && w !== '-');
  const dur = 3.0;
  const step = +(dur / Math.max(1, words.length)).toFixed(2);
  const segments = words.map((w, idx) => {
    const clean = w.replace(/[.,!?]/g, '');
    const hasRound = /[üöäÜÖÄ]|sch|Sch/.test(clean);
    const status = idx === words.length - 1 ? 'gelb' : 'gruen';
    return {
      startSec: +(idx * step).toFixed(2),
      endSec: +((idx + 1) * step).toFixed(2),
      word: clean,
      phoneme: hasRound ? 'yː / øː' : 's / a',
      status,
      mouthHint: 'Simulation: Farben sind Testdaten bis der Mundkinematik-Dienst angebunden ist.'
    };
  });

  return {
    mode: 'simulation',
    resultVideoUrl: localUrl,
    targetText,
    exerciseId,
    summary: 'Simulation aktiv (Farben sind Testdaten).',
    segments
  };
}
