// Fotomodul UI controller (Video-Upload -> Synchronized Result Video + Ampelfeedback)
// Connects automatically to `modules.mouth_fotomodul.url` in `config/endpoints.json`!
import { mountExerciseShell, loadEndpoints } from './phonia_core.js';
import { analyzeMouthVideo, resolveFotomodulUrl } from './adapters/mouth_fotomodul.js';

const $ = s => document.querySelector(s);
await mountExerciseShell({
  exerciseId: 'fotomodul',
  title: 'Fotomodul',
  usesBackend: true,
  defaultSignVideoUrl: 'signs/kamera.mp4'
});

const endpoints = await loadEndpoints();
const liveUrl = resolveFotomodulUrl(endpoints);
$('#fm-endpoint-info').textContent = liveUrl
  ? `Verbunden mit Backend: ${liveUrl}`
  : 'Simulationsmodus aktiv. Für echtes Backend URL in config/endpoints.json (mouth_fotomodul.url) eintragen.';

let recordedBlob = null;

async function runEvaluation(fileOrBlob) {
  const targetText = $('#fm-target').value;
  $('#fm-status').textContent = 'Videoanalyse läuft...';
  $('#fm-status').className = 'ph-status-tag think';
  $('#fm-fox').src = 'img/fox_think.webp';

  try {
    const res = await analyzeMouthVideo(endpoints, fileOrBlob, targetText);
    $('#fm-status').textContent = 'Auswertung fertig';
    $('#fm-status').className = 'ph-status-tag ok';
    $('#fm-fox').src = 'img/fox_happy.webp';
    $('#fm-mode-badge').textContent = res.mode === 'simulation' ? 'Simulation' : 'Live-Backend';

    const vbox = $('#fm-vbox');
    if (res.resultVideoUrl) {
      vbox.innerHTML = `<video id="fm-vid" src="${res.resultVideoUrl}" controls playsinline></video>`;
    } else {
      vbox.innerHTML = `<div style="padding:20px;text-align:center;font:700 14.5px Nunito,sans-serif">Auswertung abgeschlossen (${res.segments?.length || 0} Zeitabschnitte). Kein Video ausgewählt — im Live-Betrieb erscheint hier das annotierte Ergebnisvideo.</div>`;
    }

    const segs = res.segments || [];
    const labels = { gruen: 'Grün · Passt', gelb: 'Gelb · Nah dran', rot: 'Rot · Hinweis' };
    $('#fm-ampel').innerHTML = segs.map((sg, i) => `
      <button type="button" class="fm-seg ${sg.status}" data-idx="${i}">
        <div>${sg.word}</div>
        <small>${labels[sg.status] || sg.status} (${sg.startSec}s)</small>
      </button>
    `).join('');

    const vid = $('#fm-vid');
    const showSeg = idx => {
      const sg = segs[idx];
      if (!sg) return;
      $('#fm-detail').textContent = `${sg.word} [${sg.phoneme || ''}]: ${sg.mouthHint || ''}`;
      if (vid && typeof sg.startSec === 'number') {
        vid.currentTime = sg.startSec;
      }
    };
    if (segs.length) showSeg(0);
    $('#fm-ampel').querySelectorAll('[data-idx]').forEach(b => {
      b.onclick = () => showSeg(+b.dataset.idx);
    });
  } catch (err) {
    $('#fm-status').textContent = 'Verbindungsfehler';
    $('#fm-status').className = 'ph-status-tag rec';
    $('#fm-detail').textContent = 'Backend nicht erreichbar: ' + err.message;
  }
}

$('#fm-run').onclick = () => {
  const f = $('#fm-file').files?.[0] || recordedBlob;
  runEvaluation(f || null);
};

$('#fm-cam').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const vbox = $('#fm-vbox');
    vbox.innerHTML = `<video id="fm-live" autoplay muted playsinline></video>`;
    const lv = $('#fm-live');
    lv.srcObject = stream;
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    $('#fm-status').textContent = 'Kamera nimmt auf (3 s)...';
    $('#fm-status').className = 'ph-status-tag rec';
    rec.start();
    await new Promise(r => setTimeout(r, 3200));
    rec.stop();
    await new Promise(r => rec.onstop = r);
    stream.getTracks().forEach(t => t.stop());
    recordedBlob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    runEvaluation(recordedBlob);
  } catch {
    $('#fm-detail').textContent = 'Kamera/Mikrofon nicht freigegeben — bitte stattdessen eine Videodatei auswählen.';
  }
};

setTimeout(() => $('.veil').classList.add('gone'), 150);
