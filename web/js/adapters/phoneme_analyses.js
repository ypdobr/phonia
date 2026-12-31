// Isolated Frontend Adapter 1: Phoneme / GOP / Similarity Analysis (POST /v1/analyses)
// Used by: Brücke (Phase 2), Hüpfpfad, Satz-Puzzle.
// Point `modules.phoneme_analyses.url` (or `backendBaseUrl`) in `config/endpoints.json` to any backend server,
// or run inside the unified Docker container where same-origin `/v1/analyses` is active automatically.

function isStaticPagesHost() {
  const h = (typeof location !== 'undefined' && location.hostname) || '';
  return !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.surge.sh') || location.protocol === 'file:';
}

export function resolveAnalysesUrl(endpoints, cfg, hasExplicitLocalMockOverride = false) {
  if (hasExplicitLocalMockOverride && cfg?.useMock) return null;

  const localOv = (cfg?.backendUrl || localStorage.getItem('phonia.api.gateway') || '').trim().replace(/\/+$/, '');
  if (localOv && !cfg?.useMock) {
    return localOv.endsWith('/v1/analyses') ? localOv : `${localOv}/v1/analyses`;
  }

  const mod = endpoints?.modules?.phoneme_analyses || {};
  if (mod.enabled === false) return null;

  const path = mod.path || '/v1/analyses';
  const configuredBase = (mod.url || endpoints?.backendBaseUrl || '').trim().replace(/\/+$/, '');
  if (configuredBase) {
    return configuredBase.endsWith(path) ? configuredBase : `${configuredBase}${path}`;
  }

  if (endpoints?.autoSameOriginBackend && !isStaticPagesHost()) {
    return `${location.origin}${path}`;
  }
  return null;
}

export async function postAnalyses(url, audioWavBlob, analysisRequest) {
  const fd = new FormData();
  fd.append('audio', audioWavBlob, 'aufnahme_16k.wav');
  fd.append('request', JSON.stringify(analysisRequest));
  const resp = await fetch(url, { method: 'POST', body: fd });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}
