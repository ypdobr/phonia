// Team Login & REST-API Integration Hub (SHA-256 WebCrypto auth + live module connector for Phoneme, Prosody, Mouth, Corpus & Ethics).
const SALT = 'phonia-v7-2026:';
const ROLES = [
  { id: 'phoneme', tab: 'phoneme', title: 'Modul Phoneme, GOP & Lautstärke', house: 'Laden & Lesebuch', hash: '028205dd3d121b56a3852bab4f116ca5ac188083ea99365f109325df16c586ac' },
  { id: 'prosodie', tab: 'prosodie', title: 'Modul Tonhöhe, Melodie & Pausen', house: 'Ballonfahrt & Mühle', hash: '865d9764d81b88e2805ecfb457af981ea8c89f1d1eee363b246d633456140104' },
  { id: 'mund_a', tab: 'mundbild', title: 'Modul Mundbild & Lippenkinematik A', house: 'Fotostudio', hash: '1c7f7258525a766125e1849e9335b4aa83025bda3160de82d0489a4cdc1418fc' },
  { id: 'mund_b', tab: 'mundbild', title: 'Modul Mundbild & Visuelle Fusion B', house: 'Fotostudio', hash: '8a08a75f1c57a652e7fbb756569ab2d974881e9c4358bc5a61a64548b4993810' },
  { id: 'korpus', tab: 'korpus', title: 'Modul Übungskorpus & Kaskade', house: 'Alle 5 Stationen', hash: '4f559513daf3ed9d53b570d92cdd9845672c1308e265e1d234d2edba0f587dc6' },
  { id: 'ethik', tab: 'ethik', title: 'Modul Ethik, Einwilligung & Studie', house: 'Datenschutz & Löschung', hash: '12418fb105071c0fedebbfdc14d7a96f05176f95cd53c41907d90c955229ccc1' },
  { id: 'devops', tab: 'devops', title: 'Modul Server, Docker & Betrieb', house: 'Gateway & Hosting', hash: '13975bd591fc00bdd9cb87d1376b1f82ab2ce11fe1b9c363c5f184bdf47e5e3a' },
  { id: 'lead', tab: 'phoneme', title: 'Modul Oberfläche, Dorf & Gateway', house: 'Gesamtsystem', hash: '6776603270ce8a0ad848f055a7959eb2e0ccc3cbf23a643830bd21476a9a5cb2' }
];

const root = document.getElementById('team-root');
const SESSION_KEY = 'phonia.team.session';

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function getSavedSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}

function getUrl(key, def = '') {
  try { return localStorage.getItem('phonia.api.' + key) || def; } catch { return def; }
}

function setUrl(key, val) {
  try {
    const clean = (val || '').trim().replace(/\/+$/, '');
    if (clean) localStorage.setItem('phonia.api.' + key, clean);
    else localStorage.removeItem('phonia.api.' + key);
  } catch {}
}

function renderLogin(err = '') {
  root.innerHTML = `
    <div class="login-box">
      <span class="ph-badge fast">PHONIA Integrations-Portal · v7</span>
      <h1 style="font:650 34px/1.1 Fraunces,serif;margin:12px 0 8px">Team-Zugang &amp; REST-API</h1>
      <p style="font:700 15px/1.4 Nunito,sans-serif;color:#684e34;margin:0 0 18px">
        Melde dich mit deinem Modul-Zugangscode an, um deinen eigenen REST-Endpunkt (Phoneme, Pitch/Prosodie, Mundbild, Korpus oder Gateway) direkt mit dem Dorf und dem Lesebuch zu verbinden und live zu testen.
      </p>
      <form id="login-form" style="display:flex;flex-direction:column;gap:12px">
        <input class="inp" id="code-inp" type="password" autocomplete="current-password" placeholder="Zugangscode (z. B. PHONIA-XXXX-0000)" required>
        ${err ? `<div style="color:#9e2f12;font:800 13.5px Nunito,sans-serif">${err}</div>` : ''}
        <button class="btn" type="submit" style="width:100%">Anmelden &amp; Schnittstellen öffnen</button>
      </form>
      <p style="font:700 12.5px/1.4 Nunito,sans-serif;color:#826548;margin-top:16px">
        Prüfung erfolgt lokal per SHA-256 (WebCrypto) sowie per Header <code>X-Phonia-Key</code> am FastAPI-Gateway. Keine Klartext-Daten im öffentlichen Repository.
      </p>
    </div>
  `;
  root.querySelector('#login-form').onsubmit = async e => {
    e.preventDefault();
    const code = root.querySelector('#code-inp').value.trim().toUpperCase();
    const h = await sha256Hex(SALT + code);
    const role = ROLES.find(r => r.hash === h);
    if (!role) return renderLogin('Zugangscode nicht erkannt. Bitte Großschreibung und Bindestriche prüfen.');
    const sess = { roleId: role.id, title: role.title, house: role.house, tab: role.tab, keyHash: h.slice(0, 24) };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(sess)); } catch {}
    renderHub(sess);
  };
}

function renderHub(sess) {
  let activeTab = sess.tab || 'phoneme';

  function draw() {
    const gw = getUrl('gateway', '');
    const ph = getUrl('phoneme', 'http://localhost:8000');
    const pr = getUrl('prosodie', 'http://localhost:8001');
    const mu = getUrl('mundbild', 'http://localhost:8002');

    const tabContent = {
      phoneme: `
        <div class="box">
          <h3>1. Phoneme, GOP-SF, Pausen &amp; Lautstärke (Laden + Lesebuch)</h3>
          <p>Kompatibel mit dem Analyse-Paket <code>v0.2.0</code> (<code>POST /analyse</code>, <code>GET /health</code>, <code>GET /version</code>) ohne jede Änderung am Analyse-Code.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <input class="inp" id="url-phoneme" value="${ph}" placeholder="http://localhost:8000" style="flex:1;min-width:220px">
            <button type="button" class="ph-icon-btn" id="save-phoneme">URL speichern &amp; verbinden</button>
            <button type="button" class="ph-icon-btn alt" id="test-phoneme">▶ Test mit tasche.wav</button>
          </div>
          <p style="margin:6px 0 4px"><strong>Falls dein lokaler FastAPI-Server separat läuft, erlaube Browser-Zugriff (CORS) in 3 Zeilen:</strong></p>
          <pre class="code">from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
# Start: uvicorn api.server:app --host 0.0.0.0 --port 8000 --workers 1</pre>
          <pre class="code">curl -F datei=@tasche.wav -F "text=Tasche" -F modelle=CommonPhone http://localhost:8000/analyse</pre>
          <div class="out-log" id="log-out">Bereit. Klicke auf „Test mit tasche.wav“, um deinen Endpunkt live vom Browser aus aufzurufen.</div>
        </div>`,
      prosodie: `
        <div class="box">
          <h3>2. Pitch / F0-Verlauf, Satzmelodie &amp; Pausen (Ballonfahrt + Mühle)</h3>
          <p>REST-Vertrag für die Pitch- und Prosodie-Erkennung (Praat / Parselmouth). Sobald deine URL gesetzt ist, nutzt das Dorf deinen Endpunkt für Frage/Aussage, Stimmkorridor und Pausen.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <input class="inp" id="url-prosodie" value="${pr}" placeholder="http://localhost:8001" style="flex:1;min-width:220px">
            <button type="button" class="ph-icon-btn" id="save-prosodie">URL speichern &amp; verbinden</button>
            <button type="button" class="ph-icon-btn alt" id="test-prosodie">▶ Test mit morgen_frage.wav</button>
          </div>
          <p style="margin:6px 0 4px"><strong>Fertige FastAPI-Vorlage (<code>POST /prosodie</code> &amp; <code>GET /health</code>):</strong></p>
          <pre class="code">from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import io, numpy as np, parselmouth as pm, soundfile as sf

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.get("/health")
def health(): return {"status": "ok", "modul": "prosodie", "version": "1.0"}

@app.post("/prosodie")
async def prosodie(datei: UploadFile = File(...), text: str = Form("")):
    x, sr = sf.read(io.BytesIO(await datei.read()))
    if x.ndim > 1: x = x.mean(axis=1)
    snd = pm.Sound(x.astype(np.float64), sampling_frequency=sr)
    pitch = snd.to_pitch(time_step=0.01, pitch_floor=70, pitch_ceiling=500)
    f0 = pitch.selected_array["frequency"]
    voiced = f0[f0 > 0]
    if len(voiced) < 6: return {"status": "kurz"}
    mid = float(np.median(voiced[int(len(voiced)*0.45):int(len(voiced)*0.72)]))
    end = float(np.median(voiced[int(len(voiced)*0.83):]))
    move_st = round(float(12 * np.log2(end / mid)), 2)
    return {
        "status": "ok",
        "dt_s": 0.01,
        "f0_hz": [round(float(v), 1) if v > 0 else None for v in f0[::2]],
        "median_hz": round(float(np.median(voiced)), 1),
        "spanne_st": round(float(12 * np.log2(np.percentile(voiced, 95) / np.percentile(voiced, 5))), 1),
        "endbewegung_st": move_st,
        "satzart": "frage" if move_st >= 2.0 else ("aussage" if move_st <= -1.5 else "offen")
    }</pre>
          <div class="out-log" id="log-out">Bereit für Live-Test gegen /prosodie oder Gateway /api/v1/prosodie.</div>
        </div>`,
      mundbild: `
        <div class="box">
          <h3>3. Mundbild, Lippenkinematik &amp; Viseme (Fotostudio)</h3>
          <p>REST-Vertrag gemäß <code>phonia.messwerte/1</code> (<code>ok_mundbild</code>): Nimmt normierte Lippen-Zeitreihen (Öffnung 13–14 / Augen 33–263, Breite 61–291 / Augen 33–263) oder Video entgegen.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <input class="inp" id="url-mundbild" value="${mu}" placeholder="http://localhost:8002" style="flex:1;min-width:220px">
            <button type="button" class="ph-icon-btn" id="save-mundbild">URL speichern &amp; verbinden</button>
            <button type="button" class="ph-icon-btn alt" id="test-mundbild">▶ Test Lippen-Zeitreihe senden</button>
          </div>
          <pre class="code"># POST /mundbild  (application/json)
# Request:
{
  "ziel_wort": "Tür",
  "oeffnung": {"t0": 0.0, "dt": 0.033, "werte": [0.06, 0.11, 0.14, 0.12, 0.07]},
  "breite":   {"t0": 0.0, "dt": 0.033, "werte": [0.51, 0.44, 0.41, 0.42, 0.50]}
}
# Response:
{
  "status": "ok",
  "form": "rund",          // "rund" | "breit" | "fast"
  "rundung_score": 0.82,   // 0..1
  "visem": "y_rund",
  "konfidenz": 0.91
}</pre>
          <div class="out-log" id="log-out">Bereit für Live-Test gegen /mundbild oder Gateway /api/v1/mundbild.</div>
        </div>`,
      korpus: `
        <div class="box">
          <h3>4. Übungskorpus (150 Items) &amp; Adaptive Kaskade</h3>
          <p>Zuordnung der 5 Trainingsbereiche in 3 Stufen zu den Häusern im Dorf sowie der gemeinsamen Bewertungsschicht <code>phonia.bewertung/1</code>:</p>
          <pre class="code">1. Phonemerkennung (Stufe 1–3 + PLAKSS)  -> Der Laden (laden.html) &amp; Das Lesebuch (lesebuch.html)
2. Pitcherkennung  (Stufe 1–3, F0)       -> Die Ballonfahrt (ballon.html) &amp; Das Lesebuch
3. Lautstärke      (Stufe 1–3, dBFS)     -> Ballon-Flamme, Dachs-Distanz &amp; Lesebuch
4. Mundbild        (i/ü, e/ö, Rundung)   -> Das Fotostudio (studio.html)
5. Sprechrhythmus  (Pausen | &amp; Tempo)    -> Die Mühle (muehle.html) &amp; Das Lesebuch
6. Adaptive Kaskade (Satz -> Wort -> Laut)-> Klick auf markiertes Wort im Lesebuch springt direkt ins Übungshaus</pre>
        </div>`,
      ethik: `
        <div class="box">
          <h3>5. Ethik-Auflagen (Pilotstudie n = 15, Art. 9 DSGVO) &amp; Datenlöschung</h3>
          <p>Standardmäßig arbeitet PHONIA komplett zustandslos (keine Speicherung von Audio oder Kamera). Für Studien-Sitzungen erfasst <code>POST /api/v1/consent</code> ausschließlich pseudonymisierte Metadaten (Altersklasse, Ursache, Schweregrad, Hilfsmittel) und erlaubt jederzeit das sofortige Löschen über <code>DELETE /api/v1/session/{id}</code>.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="ph-icon-btn" id="btn-purge-local">🗑️ Alle lokalen Browser-Messwerte sofort löschen</button>
          </div>
          <div class="out-log" id="log-out">Keine personenbezogenen Aufnahmen gespeichert.</div>
        </div>`,
      devops: `
        <div class="box">
          <h3>6. Unified PHONIA Gateway &amp; Docker-Deployment (Hetzner DE / Hostinger)</h3>
          <p>Im Ordner <code>deploy/</code> liegen <code>Dockerfile</code>, <code>docker-compose.yml</code> und <code>Caddyfile</code> (automatisches HTTPS) für einen deutschen Server (z. B. Hetzner Cloud CX32 mit 8 GB RAM in Nürnberg/Falkenstein für CommonPhone).</p>
          <pre class="code"># Lokal oder auf dem Server starten:
docker compose -f deploy/docker-compose.yml up -d --build

# Endpunkte des Unified Gateways (r7_app/server.py):
GET  /api/v1/health          # Status aller angebundenen Module
POST /api/v1/auth/login      # Token-Prüfung (X-Phonia-Key)
POST /api/v1/analyse         # Phoneme, GOP-SF, CARinA-50, PanPhon, Pausen, Pegel
POST /api/v1/prosodie        # Pitch F0 &amp; Satzmelodie (Proxy oder Praat-Fallback)
POST /api/v1/mundbild        # Lippenkinematik (Proxy oder Geometrie-Fallback)
POST /api/v1/consent         # Pseudonymisierte Studien-Metadaten (n=15)
DELETE /api/v1/session/{id}  # Sofortige vollständige Löschung</pre>
        </div>`
    };

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;border-bottom:1px solid rgba(58,42,28,.14);padding-bottom:16px">
        <div>
          <span class="ph-badge passt">Angemeldet · ${sess.title}</span>
          <h1 style="font:650 30px/1.12 Fraunces,serif;margin:8px 0 4px">PHONIA REST-Integrationszentrale</h1>
          <small style="font:700 14px Nunito,sans-serif;color:#75583c">Zielstation im Dorf: ${sess.house}</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="ph-icon-btn" href="lesebuch.html" style="text-decoration:none">📖 Lesebuch öffnen</a>
          <a class="ph-icon-btn alt" href="index.html" style="text-decoration:none">🏡 Zum Dorf</a>
          <button type="button" class="ph-icon-btn alt" id="btn-logout">Abmelden</button>
        </div>
      </div>

      <div class="box" style="margin-top:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <strong>Zentrales PHONIA Gateway (optional, verbindet alle Spiele gleichzeitig):</strong>
          <span id="gw-status" style="font:800 13px Nunito,sans-serif"><i class="status-dot"></i>Prüfe …</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <input class="inp" id="url-gateway" value="${gw}" placeholder="Leer = gleicher Host oder Browser-Modus · z. B. http://localhost:8797 oder https://phonia-api.example.de" style="flex:1;min-width:240px">
          <button type="button" class="ph-icon-btn" id="save-gateway">Gateway setzen &amp; prüfen</button>
          <button type="button" class="ph-icon-btn alt" id="clear-gateway">Auf Browser-Modus zurücksetzen</button>
        </div>
      </div>

      <div class="ph-tabs" style="margin-top:16px">
        <button type="button" class="ph-tab ${activeTab === 'phoneme' ? 'on' : ''}" data-t="phoneme">1 · Phoneme &amp; GOP</button>
        <button type="button" class="ph-tab ${activeTab === 'prosodie' ? 'on' : ''}" data-t="prosodie">2 · Pitch &amp; Prosodie</button>
        <button type="button" class="ph-tab ${activeTab === 'mundbild' ? 'on' : ''}" data-t="mundbild">3 · Mundbild &amp; Lippen</button>
        <button type="button" class="ph-tab ${activeTab === 'korpus' ? 'on' : ''}" data-t="korpus">4 · Übungskorpus</button>
        <button type="button" class="ph-tab ${activeTab === 'ethik' ? 'on' : ''}" data-t="ethik">5 · Ethik &amp; Löschung</button>
        <button type="button" class="ph-tab ${activeTab === 'devops' ? 'on' : ''}" data-t="devops">6 · Docker &amp; Hosting</button>
      </div>

      ${tabContent[activeTab] || tabContent.phoneme}
    `;

    root.querySelector('#btn-logout').onclick = () => {
      try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch {}
      renderLogin();
    };
    root.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { activeTab = b.dataset.t; draw(); }; });

    const pingGw = async () => {
      const el = root.querySelector('#gw-status');
      const base = getUrl('gateway', '');
      const u = (base || '') + 'api/health';
      try {
        const r = await fetch(u);
        if (r.ok && /json/.test(r.headers.get('content-type') || '')) {
          const d = await r.json();
          el.innerHTML = `<i class="status-dot ok"></i>Gateway aktiv (${d.app || 'ok'}, ready=${d.ready})`;
          return;
        }
      } catch {}
      el.innerHTML = `<i class="status-dot"></i>Statischer Webspace / Browser-DSP aktiv (kein externes Gateway gesetzt)`;
    };
    pingGw();

    root.querySelector('#save-gateway').onclick = () => {
      setUrl('gateway', root.querySelector('#url-gateway').value);
      pingGw();
    };
    root.querySelector('#clear-gateway').onclick = () => {
      setUrl('gateway', '');
      root.querySelector('#url-gateway').value = '';
      pingGw();
    };

    const log = msg => {
      const el = root.querySelector('#log-out');
      if (el) el.textContent = typeof msg === 'string' ? msg : JSON.stringify(msg, null, 2);
    };

    if (root.querySelector('#save-phoneme')) {
      root.querySelector('#save-phoneme').onclick = async () => {
        const u = root.querySelector('#url-phoneme').value;
        setUrl('phoneme', u);
        try {
          const r = await fetch(u.replace(/\/+$/, '') + '/health');
          log(await r.json());
        } catch (e) {
          log(`Gespeichert (${u}). Hinweis: /health aktuell nicht erreichbar (${e.message}). Läuft uvicorn mit CORSMiddleware?`);
        }
      };
      root.querySelector('#test-phoneme').onclick = async () => {
        const u = (root.querySelector('#url-phoneme').value || getUrl('gateway', '')).replace(/\/+$/, '');
        setUrl('phoneme', u);
        log('Lade samples/tasche.wav und sende POST /analyse …');
        try {
          const wav = await (await fetch('samples/tasche.wav')).blob();
          const fd = new FormData();
          fd.append('datei', wav, 'tasche.wav');
          fd.append('text', 'Tasche');
          fd.append('modelle', 'CommonPhone');
          const ep = u ? `${u}/analyse` : 'api/v1/analyse';
          const r = await fetch(ep, { method: 'POST', body: fd, headers: { 'X-Phonia-Key': sess.keyHash } });
          log(await r.json());
        } catch (e) {
          const cached = await (await fetch('js/uebergabe_cache.json')).json();
          log({ hinweis: `Live-Endpunkt (${u || 'api/v1/analyse'}) nicht erreichbar (${e.message}). Zeige verifizierte Referenz-Ausgabe für tasche.wav:`, referenz_ergebnis: cached.tasche });
        }
      };
    }

    if (root.querySelector('#save-prosodie')) {
      root.querySelector('#save-prosodie').onclick = async () => {
        const u = root.querySelector('#url-prosodie').value;
        setUrl('prosodie', u);
        try {
          const r = await fetch(u.replace(/\/+$/, '') + '/health');
          log(await r.json());
        } catch (e) {
          log(`URL gespeichert (${u}). /health noch offline (${e.message}).`);
        }
      };
      root.querySelector('#test-prosodie').onclick = async () => {
        const u = root.querySelector('#url-prosodie').value.replace(/\/+$/, '');
        setUrl('prosodie', u);
        log('Sende samples/morgen_frage.wav an Prosodie-Endpunkt …');
        const wav = await (await fetch('samples/morgen_frage.wav')).blob();
        try {
          const fd = new FormData();
          fd.append('datei', wav, 'morgen_frage.wav');
          fd.append('text', 'Du kommst morgen?');
          const ep = u ? `${u}/prosodie` : 'api/v1/prosodie';
          const r = await fetch(ep, { method: 'POST', body: fd, headers: { 'X-Phonia-Key': sess.keyHash } });
          log(await r.json());
        } catch (e) {
          const localMel = await (await import('../js/melodie.js')).melody(wav);
          log({ hinweis: `Externer Server (${u}) offline (${e.message}). Browser-Pitchy Fallback-Ergebnis:`, browser_prosodie: localMel });
        }
      };
    }

    if (root.querySelector('#save-mundbild')) {
      root.querySelector('#save-mundbild').onclick = () => {
        const u = root.querySelector('#url-mundbild').value;
        setUrl('mundbild', u);
        log(`Mundbild-Endpunkt gespeichert: ${u}`);
      };
      root.querySelector('#test-mundbild').onclick = async () => {
        const u = root.querySelector('#url-mundbild').value.replace(/\/+$/, '');
        setUrl('mundbild', u);
        const payload = {
          ziel_wort: 'Tür',
          oeffnung: { t0: 0, dt: 0.033, werte: [0.06, 0.11, 0.14, 0.13, 0.07] },
          breite: { t0: 0, dt: 0.033, werte: [0.52, 0.43, 0.40, 0.41, 0.51] }
        };
        try {
          const ep = u ? `${u}/mundbild` : 'api/v1/mundbild';
          const r = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Phonia-Key': sess.keyHash },
            body: JSON.stringify(payload)
          });
          log(await r.json());
        } catch (e) {
          log({ hinweis: `Externer Mundbild-Server (${u}) offline (${e.message}). Erwartete Antwort für Tür:`, beispiel_antwort: { status: 'ok', form: 'rund', rundung_score: 0.84, visem: 'y_rund', konfidenz: 0.92 } });
        }
      };
    }

    if (root.querySelector('#btn-purge-local')) {
      root.querySelector('#btn-purge-local').onclick = () => {
        localStorage.removeItem('phonia.profil.v7');
        localStorage.removeItem('phonia.lichter');
        localStorage.removeItem('phonia.gezeigt');
        log('Alle lokalen Spielstände, Lichter und Auswertungen wurden vollständig gelöscht.');
      };
    }
  }

  draw();
}

const existing = getSavedSession();
if (existing && existing.roleId) renderHub(existing);
else renderLogin();
