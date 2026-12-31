// Isolated Frontend Adapter 2: Ballonfahrt Pitch & Prosody Hook (POST /v1/prosody)
// By default, Ballonfahrt flies live at 30 FPS in the browser via AudioWorklet + Pitchy (`mode: "browser_live"`).
// When `modules.prosody_ballon.url` (or `mode: "backend_post"`) is set in `config/endpoints.json`,
// Ballonfahrt ALSO posts the recorded 16 kHz flight WAV to `/v1/prosody` and shows the returned prosody feedback.

function isStaticPagesHost() {
  const h = (typeof location !== 'undefined' && location.hostname) || '';
  return !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.surge.sh') || location.protocol === 'file:';
}

export function resolveBallonProsodyUrl(endpoints) {
  const localOv = (localStorage.getItem('phonia.api.prosodie') || '').trim().replace(/\/+$/, '');
  if (localOv) {
    return localOv.endsWith('/v1/prosody') || localOv.endsWith('/prosodie') ? localOv : `${localOv}/v1/prosody`;
  }
  const mod = endpoints?.modules?.prosody_ballon || {};
  const path = mod.path || '/v1/prosody';
  const base = (mod.url || (mod.mode === 'backend_post' ? endpoints?.backendBaseUrl : '') || '').trim().replace(/\/+$/, '');
  if (base) {
    return base.endsWith(path) ? base : `${base}${path}`;
  }
  if (mod.mode === 'backend_post' && endpoints?.autoSameOriginBackend && !isStaticPagesHost()) {
    return `${location.origin}${path}`;
  }
  return null;
}

export async function evaluateFlightProsody(endpoints, audioWavBlob, stageMeta) {
  const url = resolveBallonProsodyUrl(endpoints);
  if (!url || !audioWavBlob) return null;
  const fd = new FormData();
  fd.append('audio', audioWavBlob, 'ballon_16k.wav');
  fd.append('targetText', stageMeta.prompt || '');
  fd.append('curve', stageMeta.curve || 'flat');
  fd.append('stageId', stageMeta.id || '');
  const resp = await fetch(url, { method: 'POST', body: fd });
  if (!resp.ok) throw new Error(`Prosody HTTP ${resp.status}`);
  return resp.json();
}
