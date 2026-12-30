// Browser Audio Engine (Section 4 of PHONIA_Frontend_Uebergabe.md, 30.12.2026):
// - Disables autoGainControl, noiseSuppression, echoCancellation and inspects getSettings()
// - Emits smoothed 25-30 Hz LiveVoiceFrame { timeMs, levelDbfs, isVoice, pitchHz, pitchConfidence }
// - Supports 2s ambient room-noise calibration (measureSilence) and personal pitch range
// - Exports mono 16 kHz 16-bit PCM WAV (Section 4.4)
import { PitchDetector } from '../vendor/pitchy/pitchy.mjs'

export class Voice {
  constructor() {
    this.listeners = new Set();
    this.live = {
      timeMs: 0,
      levelDbfs: -90,
      isVoice: false,
      pitchHz: null,
      pitchConfidence: 0,
      // legacy aliases kept for smooth scene compatibility
      hz: null,
      db: -90,
      level: 0,
      t: 0,
      speaking: false
    };
    this.floor = -58;
    this.calibratedFloor = null;
    this.trackSettings = null;
    this.agcWarning = false;
    this.open = false;
    this.pre = [];
    this.manualChunks = null;
    this._smoothDb = -75;
    this._smoothHz = null;
  }

  on(f) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  async start({ mic = true } = {}) {
    if (this.open) return;
    if (mic) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          autoGainControl: false,
          noiseSuppression: false,
          echoCancellation: false
        }
      });
      const track = this.stream.getAudioTracks()[0];
      if (track && typeof track.getSettings === 'function') {
        this.trackSettings = track.getSettings();
        if (this.trackSettings.autoGainControl === true) {
          this.agcWarning = true;
          console.warn('[PHONIA Audio] Browser/Gerät erzwingt autoGainControl=true. Lautstärke-Messung im Mühlrad kann abgeflacht sein.', this.trackSettings);
        }
      }
    }
    const c = this.context = new AudioContext({ latencyHint: 'interactive' });
    await c.resume();
    await c.audioWorklet.addModule('js/recorder.js');
    this.rate = c.sampleRate;
    const src = this.input = mic ? c.createMediaStreamSource(this.stream) : c.createGain();
    const node = this.node = new AudioWorkletNode(c, 'recorder', { channelCount: 1, channelCountMode: 'explicit' });
    src.connect(node);
    node.connect(c.destination);
    if (!mic) {
      const k = new ConstantSourceNode(c, { offset: 1e-6 });
      k.connect(src);
      k.start();
    }
    const det = PitchDetector.forFloat32Array(2048);
    const ring = new Float32Array(2048);
    const win = new Float32Array(2048);
    const recentHz = [];
    let off = 0, n = 0;
    const quietHist = [];
    this.open = true;

    node.port.onmessage = e => {
      const s = e.data.samples;
      n += s.length;
      ring.set(s, off);
      off = (off + 512) % 2048;
      win.set(ring.subarray(off));
      win.set(ring.subarray(0, off), 2048 - off);

      let sumSq = 0;
      let peak = 0;
      for (const v of s) {
        sumSq += v * v;
        const av = Math.abs(v);
        if (av > peak) peak = av;
      }
      const rawDb = 10 * Math.log10(Math.max(1e-10, sumSq / s.length));
      // Light smoothing (~25-30 updates/sec effective stability, <80 ms response)
      this._smoothDb = this._smoothDb * 0.62 + rawDb * 0.38;
      const db = this._smoothDb;

      if (this.calibratedFloor === null) {
        quietHist.push(rawDb);
        if (quietHist.length > 240) quietHist.shift();
        if (quietHist.length % 24 === 0) {
          const sorted = [...quietHist].sort((a, b) => a - b);
          this.floor = Math.max(-78, Math.min(-42, sorted[Math.floor(sorted.length * 0.15)]));
        }
      } else {
        this.floor = this.calibratedFloor;
      }

      const [hzRaw, clRaw] = det.findPitch(win, this.rate);
      const conf = Number.isFinite(clRaw) ? Math.max(0, Math.min(1, clRaw)) : 0;
      if (n > 2048 && conf >= 0.82 && hzRaw >= 65 && hzRaw <= 540 && db > this.floor + 8) {
        recentHz.push(hzRaw);
        if (recentHz.length > 5) recentHz.shift();
      } else {
        if (recentHz.length > 0) recentHz.shift();
      }

      let medHz = null;
      if (recentHz.length >= 3) {
        const sortedHz = [...recentHz].sort((a, b) => a - b);
        medHz = sortedHz[Math.floor(sortedHz.length / 2)];
        // Octave-jump guard: ignore isolated single-frame octave flips (>10 st jump) unless sustained
        if (this._smoothHz !== null) {
          const jumpSt = Math.abs(12 * Math.log2(medHz / this._smoothHz));
          if (jumpSt > 10 && recentHz.length < 5) {
            medHz = this._smoothHz;
          } else {
            this._smoothHz = this._smoothHz * 0.55 + medHz * 0.45;
            medHz = this._smoothHz;
          }
        } else {
          this._smoothHz = medHz;
        }
      } else if (recentHz.length === 0) {
        this._smoothHz = null;
      }

      const isVoice = medHz !== null || db > Math.max(this.floor + 11, -50);
      const timeMs = Math.round((n / this.rate) * 1000);
      Object.assign(this.live, {
        timeMs,
        levelDbfs: +db.toFixed(1),
        isVoice,
        pitchHz: medHz !== null ? +medHz.toFixed(1) : null,
        pitchConfidence: +conf.toFixed(2),
        peak,
        hz: medHz !== null ? +medHz.toFixed(1) : null,
        db: +db.toFixed(1),
        level: Math.max(0, Math.min(1, (db + 50) / 38)),
        t: n / this.rate,
        speaking: isVoice
      });

      if (this.manualChunks) {
        this.manualChunks.chunks.push(s.slice());
        this.manualChunks.n += s.length;
        if (peak > this.manualChunks.maxPeak) this.manualChunks.maxPeak = peak;
        if (db > this.manualChunks.maxDb) this.manualChunks.maxDb = db;
        if (isVoice) this.manualChunks.voicedSamples += s.length;
      }

      if (this.rec) this.take(s, isVoice);
      this.pre.push([s.slice(), isVoice]);
      if (this.pre.length * 512 > this.rate * 0.5) this.pre.shift();
      for (const f of this.listeners) f(this.live);
    };
  }

  // Section 4.3: Measure ambient silence for 2 seconds
  async measureSilence(durationMs = 2000) {
    const samples = [];
    const unsub = this.on(frame => samples.push(frame.levelDbfs));
    await new Promise(r => setTimeout(r, durationMs));
    unsub();
    if (samples.length > 4) {
      const sorted = [...samples].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length * 0.5)];
      this.calibratedFloor = Math.max(-78, Math.min(-36, med));
      this.floor = this.calibratedFloor;
    }
    return this.floor;
  }

  // Explicit Start -> Stop recording controlled by user (Section 3.1 & 4.4)
  beginCapture({ autoStopSilenceMs = 1150, maxDurationMs = 9000, onAutoStop = null } = {}) {
    this.manualChunks = {
      chunks: [],
      n: 0,
      maxPeak: 0,
      maxDb: -90,
      voicedSamples: 0,
      t0: performance.now(),
      lastVoiceAt: null
    };
    if (this._capTimer) clearInterval(this._capTimer);
    this._capTimer = setInterval(() => {
      const m = this.manualChunks;
      if (!m) { clearInterval(this._capTimer); return; }
      const now = performance.now();
      if (this.live.isVoice) m.lastVoiceAt = now;
      const elapsed = now - m.t0;
      const voicedMs = (m.voicedSamples / (this.rate || 48000)) * 1000;
      if (elapsed >= maxDurationMs || (autoStopSilenceMs && m.lastVoiceAt && voicedMs >= 260 && (now - m.lastVoiceAt) >= autoStopSilenceMs)) {
        clearInterval(this._capTimer);
        this._capTimer = null;
        if (onAutoStop) onAutoStop();
      }
    }, 60);
  }

  finishCapture() {
    if (this._capTimer) { clearInterval(this._capTimer); this._capTimer = null; }
    const m = this.manualChunks;
    this.manualChunks = null;
    if (!m || !m.chunks.length) {
      return { wav: wav16k([], this.rate || 16000), durationSec: 0, maxPeak: 0, maxDb: -90, voicedSec: 0 };
    }
    return {
      wav: wav16k(m.chunks, this.rate),
      durationSec: +(m.n / this.rate).toFixed(2),
      maxPeak: m.maxPeak,
      maxDb: +m.maxDb.toFixed(1),
      voicedSec: +(m.voicedSamples / this.rate).toFixed(2)
    };
  }

  async play(url, loud = 1) {
    const b = await this.context.decodeAudioData(await (await fetch(url)).arrayBuffer());
    const n = this.context.createBufferSource();
    const g = this.context.createGain();
    g.gain.value = loud;
    n.buffer = b;
    n.connect(g);
    g.connect(this.input.gain ? this.input : this.node);
    n.connect(this.context.destination);
    n.start();
    return new Promise(r => n.onended = r);
  }

  // Synthesize clean demo tone or speech-like envelope when no .wav sample file is needed in ?demo mode
  async playToneSequence(steps = [{ hz: 190, gain: 0.22, ms: 1600 }]) {
    if (!this.context) return;
    for (const st of steps) {
      const osc = this.context.createOscillator();
      const g = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(st.hz || 180, this.context.currentTime);
      if (st.hzEnd) {
        osc.frequency.linearRampToValueAtTime(st.hzEnd, this.context.currentTime + (st.ms || 1000) / 1000);
      }
      g.gain.setValueAtTime(0.0001, this.context.currentTime);
      g.gain.linearRampToValueAtTime(st.gain ?? 0.2, this.context.currentTime + 0.06);
      g.gain.setValueAtTime(st.gain ?? 0.2, this.context.currentTime + Math.max(0.08, (st.ms || 1000) / 1000 - 0.06));
      g.gain.linearRampToValueAtTime(0.0001, this.context.currentTime + (st.ms || 1000) / 1000);
      osc.connect(g);
      g.connect(this.input.gain ? this.input : this.node);
      g.connect(this.context.destination);
      osc.start();
      osc.stop(this.context.currentTime + (st.ms || 1000) / 1000 + 0.02);
      await new Promise(r => setTimeout(r, (st.ms || 1000) + 40));
    }
  }

  take(s, speaking) {
    const r = this.rec;
    r.chunks.push(s.slice());
    r.n += s.length;
    const t = r.n / this.rate;
    if (speaking) { r.first ??= t; r.last = t; r.active = (r.active || 0) + s.length / this.rate; }
    if (!r.first && r.chunks.length * 512 > this.rate * 0.6 && t < r.wait) {
      const drop = r.chunks.shift();
      r.n -= drop.length;
      r.waited = (r.waited || 0) + drop.length / this.rate;
      if (r.waited > r.wait) this.done('still');
    }
    if (r.first && r.active > 0.12 && t - r.last > r.silence) this.done('ok');
    else if (r.first && r.active <= 0.12 && t - r.last > 1.2) { r.first = null; r.active = 0; }
    else if (t > r.max) this.done('ok');
  }

  listen({ max = 5, silence = 0.75, wait = 9 } = {}) {
    this.cancel();
    return new Promise(res => {
      this.rec = { chunks: [], n: 0, first: null, last: 0, max, silence, wait, res };
      for (const [s, k] of this.pre.splice(0)) if (this.rec) this.take(s, k);
    });
  }

  done(why) {
    const r = this.rec;
    if (!r) return;
    this.rec = null;
    r.res({ why, wav: why === 'ok' ? wav16k(r.chunks, this.rate) : null, seconds: r.n / this.rate });
  }

  cancel() {
    if (this.rec) { const r = this.rec; this.rec = null; r.res({ why: 'abbruch', wav: null }); }
  }

  async stop() {
    this.cancel();
    if (this._capTimer) { clearInterval(this._capTimer); this._capTimer = null; }
    if (!this.open) return;
    this.open = false;
    this.node.port.postMessage('stop');
    this.stream?.getTracks().forEach(t => t.stop());
    await this.context.close();
    Object.assign(this.live, {
      hz: null, pitchHz: null, db: -90, levelDbfs: -90, level: 0, speaking: false, isVoice: false, pitchConfidence: 0
    });
  }
}

// Section 4.4: Downsample cleanly to mono 16,000 Hz 16-bit PCM WAV
export function wav16k(chunks, srcRate = 48000, targetRate = 16000) {
  const totalIn = chunks.reduce((a, b) => a + b.length, 0);
  const flat = new Float32Array(totalIn);
  let p = 0;
  for (const c of chunks) { flat.set(c, p); p += c.length; }

  let pcm;
  if (!totalIn) {
    pcm = new Float32Array(0);
  } else if (srcRate === targetRate) {
    pcm = flat;
  } else {
    const ratio = srcRate / targetRate;
    const outLen = Math.max(1, Math.round(totalIn / ratio));
    pcm = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(totalIn, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j++) acc += flat[j];
      pcm[i] = acc / (end - start);
    }
  }

  const byteLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + byteLen);
  const v = new DataView(buf);
  let i = 0;
  const str = s => { for (const ch of s) v.setUint8(i++, ch.charCodeAt(0)); };
  const u32 = x => { v.setUint32(i, x, true); i += 4; };
  const i16 = x => { v.setInt16(i, x, true); i += 2; };

  str('RIFF'); u32(byteLen + 36); str('WAVEfmt '); u32(16);
  i16(1); i16(1); u32(targetRate); u32(targetRate * 2); i16(2); i16(16);
  str('data'); u32(byteLen);
  for (let k = 0; k < pcm.length; k++) {
    i16(Math.max(-32768, Math.min(32767, Math.round(pcm[k] * 32767))));
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export { wav16k as wav };
export { ask } from './server.js';
