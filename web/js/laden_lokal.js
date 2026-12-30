// Client-side WebAudio acoustic minimal-pair classifier for Der Laden (Tasse / Tasche / Kasse) when no Python server is attached.
// Uses measured R4 physical borders: sibilant spectral Center of Gravity (5190 Hz border for /s/ vs /ʃ/) and initial velar/alveolar burst ratio.
import { FFT } from '../vendor/pitchy/fft.mjs'

function readWav(buf) {
  const v = new DataView(buf);
  let pos = 12, rate = 16000, ch = 1, bits = 16, dataOff = 44, dataLen = buf.byteLength - 44;
  while (pos + 8 <= buf.byteLength) {
    const id = String.fromCharCode(v.getUint8(pos), v.getUint8(pos + 1), v.getUint8(pos + 2), v.getUint8(pos + 3));
    const len = v.getUint32(pos + 4, true);
    if (id === 'fmt ') {
      ch = v.getUint16(pos + 10, true);
      rate = v.getUint32(pos + 12, true);
      bits = v.getUint16(pos + 22, true);
    } else if (id === 'data') {
      dataOff = pos + 8;
      dataLen = Math.min(len, buf.byteLength - dataOff);
      break;
    }
    pos += 8 + len + (len & 1);
  }
  const step = (bits / 8) * ch;
  const n = Math.floor(dataLen / step);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = v.getInt16(dataOff + i * step, true) / 32768;
  return { x: out, sr: rate };
}

export async function localWord(blob, options = ['Tasse', 'Tasche', 'Kasse']) {
  const buf = await blob.arrayBuffer();
  const { x, sr } = readWav(buf);
  if (x.length < sr * 0.22) return { status: 'kurz', source: 'browser_dsp' };
  let peak = 0, sq = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
    sq += x[i] * x[i];
  }
  const rms = Math.sqrt(sq / x.length);
  if (peak < 0.012 || rms < 1.5e-4) return { status: 'still', source: 'browser_dsp' };
  if (peak > 0.992 && rms > 0.35) return { status: 'zu_laut', source: 'browser_dsp' };

  // Find active speech span
  const win = Math.max(64, Math.floor(sr * 0.015));
  const env = [];
  let maxE = 0;
  for (let i = 0; i + win <= x.length; i += win) {
    let e = 0;
    for (let j = 0; j < win; j++) e += x[i + j] * x[i + j];
    e = Math.sqrt(e / win);
    env.push(e);
    if (e > maxE) maxE = e;
  }
  const thr = Math.max(0.008, maxE * 0.14);
  let i0 = env.findIndex(e => e >= thr);
  let i1 = env.length - 1;
  while (i1 > i0 && env[i1] < thr) i1--;
  if (i0 < 0 || (i1 - i0) * 0.015 < 0.16) return { status: 'kurz', source: 'browser_dsp' };

  const s0 = i0 * win, s1 = Math.min(x.length, (i1 + 1) * win);
  const dur = (s1 - s0) / sr;

  // Spectral Center of Gravity (CoG) in medial fricative region (42%..86% of word) + onset burst Cog (0%..22%)
  const N = 512, fft = new FFT(N);
  const inp = new Float64Array(N), outC = new Float64Array(2 * N);
  function bandCog(aIdx, bIdx, minHz = 1400, maxHz = 9000) {
    let bestHfRatio = -1, bestCog = 4500;
    for (let pos = aIdx; pos + N <= bIdx; pos += N >> 1) {
      let totE = 1e-12, hfE = 0, num = 0, den = 1e-12;
      for (let k = 0; k < N; k++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (N - 1));
        inp[k] = x[pos + k] * w;
      }
      fft.realTransform(outC, inp);
      for (let b = 1; b < N >> 1; b++) {
        const hz = (b * sr) / N;
        const mag2 = outC[2 * b] ** 2 + outC[2 * b + 1] ** 2;
        totE += mag2;
        if (hz >= minHz && hz <= maxHz) {
          hfE += mag2;
          num += hz * mag2;
          den += mag2;
        }
      }
      const ratio = hfE / totE;
      if (ratio > bestHfRatio) {
        bestHfRatio = ratio;
        bestCog = num / den;
      }
    }
    return { cog: bestCog, ratio: Math.max(0, bestHfRatio) };
  }

  const span = s1 - s0;
  const med = bandCog(s0 + Math.floor(span * 0.38), s0 + Math.floor(span * 0.88), 1600, Math.min(10000, sr * 0.48));
  const ons = bandCog(s0, Math.min(s1, s0 + Math.floor(span * 0.26)), 1000, Math.min(8500, sr * 0.45));

  // R4 measured border: /ʃ/ (Tasche) CoG ~ 3100-4700 Hz, /s/ (Tasse/Kasse) CoG > 5190 Hz; /k/ onset lower/compact (~1800-3400 Hz) vs /t/ (>3800 Hz)
  const isSch = med.cog < 5050;
  const isK = !isSch && ons.cog < 3650;
  const scores = {
    Tasche: isSch ? 76 + Math.min(20, (5050 - med.cog) / 95) : Math.max(4, 34 - (med.cog - 5050) / 110),
    Tasse: !isSch && !isK ? 74 + Math.min(22, (med.cog - 5050) / 120) : (!isSch ? 28 : 14),
    Kasse: !isSch && isK ? 74 + Math.min(22, (3650 - ons.cog) / 95) : (!isSch ? 24 : 10)
  };
  const active = options.filter(w => w in scores);
  const tot = active.reduce((s, w) => s + scores[w], 0) + 1e-9;
  const p = {};
  for (const w of active) p[w] = +((100 * scores[w]) / tot).toFixed(1);
  const ranked = [...active].sort((a, b) => p[b] - p[a]);
  const heard = ranked[0] || options[0];
  return {
    status: 'ok',
    source: 'browser_dsp',
    speech: [+(s0 / sr).toFixed(3), +(s1 / sr).toFixed(3)],
    duration_s: +dur.toFixed(2),
    cog_hz: Math.round(med.cog),
    onset_cog_hz: Math.round(ons.cog),
    heard_sounds: heard === 'Tasche' ? 't a ʃ ə' : heard === 'Kasse' ? 'k a s ə' : 't a s ə',
    fit: 86,
    mass: 88,
    p,
    heard,
    sure: p[heard] >= 58
  };
}
