// PHONIA Shared Team Portal (WordPress-simple live control center backed by the German Cloud Server).
// Zero emojis, zero plaintext personal names in code (salted SHA-256 verification).
import {
  loadPhoniaConfig,
  loadEndpoints,
  invalidateSharedCache,
  MOCK_PRESETS,
  getMockPreset,
  setMockPreset,
  getAttemptHistory,
  resetConfigOverride
} from './phonia_core.js';

const USER_HASHES = {
  'dda80494ed332919092d3098b262cb55e476edb3f42ae6c6a06e40c796510d25': { role: 'Administrator', start: 'overview' },
  '114f5db0428d065648d3a37fb96b0eb04f2dbe13890d3f06590f57b012219099': { role: 'PHONIA Team', start: 'overview' },
  'b889c3fd798d89f2df6c3647525215e4904197b1e5dc25bf80a911da38eaddb0': { role: 'Frontend & Cloud-Architektur', start: 'overview' },
  'f68079c48220d3c3d117d3834d3994bdb42545a6d2ac0cd724dd78af7d6a88a0': { role: 'Phonemerkennung & GOP (/v1/analyses)', start: 'modules' },
  '559747940e06e72cda4c1936dc2c67135f8732e207a55a840e51c545bd1eb036': { role: 'Ballonfahrt & Prosodie (/v1/prosody)', start: 'modules' },
  '6c8396521651c8d96ccd4e4c5acbd8af378fcd2008cd817a2dd158f0526a8b4b': { role: 'Fotomodul & Mundkinematik (/v1/fotomodul)', start: 'modules' },
  '93a48fa4b035642ef9776878b5274012d2a4b2c765fbbcb04f29a50230b100f6': { role: 'Fotomodul & Mundkinematik (/v1/fotomodul)', start: 'modules' },
  '98926b62d172899f025c696dbd766d0e86464bed6eeafbc0f2e19dfae358dac2': { role: 'Fotomodul & Visuelle Analyse (/v1/fotomodul)', start: 'modules' },
  'c563c2e0a53dc86361597ca60fd19780c6f8dfd1b2377e11dd572a2f4fd5acbd': { role: 'Übungskorpus & Evaluation', start: 'overview' },
  'd207b725e83e04e836a0c0590b2dcf4474f4d63242e960ede98f1fd8b3e80094': { role: 'Studie & Organisation', start: 'overview' },
  'b9324b7742f1ed611f94717f31ddc643f7ef957de1b9fe4bf29d9290a086094f': { role: 'Studie & Gebärdensprache', start: 'overview' },
  '0069bef26ac60f2fd5789713202bc0ddc901c87cdd1b0eea54bfdf1a158a0d84': { role: 'Studie & Gebärdensprache', start: 'overview' },
  '5b6024be1b47c31ca3195e55b241535a2e541633717e03bd7fc888e298a61936': { role: 'Rekrutierung & Studie', start: 'overview' },
  '1391e850173a4a0ea66c124031bc6f4edd32e05af79e574cbdaf61ee8be8adcc': { role: 'Prosodie & Analyse', start: 'modules' },
  '37ac6e5186812ec695f9065b6c41789e45b4271800f6db83c23bdf8952ee7828': { role: 'Betreuung & Infrastruktur', start: 'overview' },
  '2c0cf589c2e540a4e1a5e6ec8dc590ca67758250f1122f16994969ef1ed0d1a1': { role: 'Projektleitung', start: 'overview' }
};

const root = document.getElementById('admin-root');
const SESSION_KEY = 'phonia.team.session.v2';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function resolveApiBase() {
  const ep = await loadEndpoints();
  const isStatic = !location.hostname || location.hostname.endsWith('.github.io') || location.protocol === 'file:';
  return ((ep.backendBaseUrl || (!isStatic ? location.origin : '') || '').trim()).replace(/\/+$/, '');
}

async function fetchServerState() {
  const base = await resolveApiBase();
  if (!base) return { online: false, base: '', activityLog: [], uploads: [], endpointsPatch: {} };
  try {
    const r = await fetch(`${base}/api/team/state`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    return { online: true, base, ...data };
  } catch {
    return { online: false, base, activityLog: [], uploads: [], endpointsPatch: {} };
  }
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function renderLogin(err = '') {
  root.innerHTML = `
    <div class="wp-login-bg">
      <div class="wp-login-card">
        <div style="text-align:center;margin-bottom:18px">
          <span class="wp-tag own">PHONIA Team-Portal</span>
          <h1 style="font:650 30px/1.1 Fraunces,serif;margin:10px 0 6px">Team-Anmeldung</h1>
          <p style="font:700 14px/1.4 Nunito,sans-serif;color:#6c5238;margin:0">
            Übersicht aller Änderungen, Modell-Schnittstellen verbinden, Dateien teilen und Schwellenwerte für alle anpassen.
          </p>
        </div>
        <form id="wp-form" style="display:flex;flex-direction:column;gap:12px">
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Vorname (oder <code>team</code>)</label>
            <input class="wp-inp" id="wp-user" type="text" autocomplete="username" placeholder="Eigener Vorname" required>
          </div>
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Team-Passwort</label>
            <input class="wp-inp" id="wp-pass" type="password" autocomplete="current-password" placeholder="Team-Passwort" required>
          </div>
          ${err ? `<div style="background:#fae0d6;color:#8a2c10;padding:9px 12px;border-radius:10px;font:800 13px Nunito,sans-serif">${esc(err)}</div>` : ''}
          <button type="submit" class="btn" style="width:100%;margin-top:4px">Einloggen</button>
        </form>
        <div style="text-align:center;margin-top:16px">
          <a href="index.html" style="color:#6c5238;font:800 13.5px Nunito,sans-serif;text-decoration:none">Zurück zum Dorf</a>
        </div>
      </div>
    </div>
  `;
  root.querySelector('#wp-form').onsubmit = async e => {
    e.preventDefault();
    const u = root.querySelector('#wp-user').value.trim().toLowerCase();
    const p = root.querySelector('#wp-pass').value.trim().toLowerCase().replace(/!+$/, '');
    const digest = await sha256(`phonia-wp:${u}:${p}`);
    const hit = USER_HASHES[digest];
    if (!hit) return renderLogin('Vorname oder Passwort stimmt nicht.');
    const sess = {
      token: digest,
      role: hit.role,
      page: 'overview',
      userDisplay: u[0].toUpperCase() + u.slice(1)
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    renderAdmin(sess);
  };
}

async function renderAdmin(sess) {
  let page = sess.page || 'overview';
  let flashMsg = '';

  function showFlash(msg) {
    flashMsg = msg;
    draw();
    setTimeout(() => { flashMsg = ''; const el = document.getElementById('wp-flash'); if (el) el.hidden = true; }, 4500);
  }

  async function draw() {
    invalidateSharedCache();
    const [cfg, endpoints, srv] = await Promise.all([loadPhoniaConfig(), loadEndpoints(), fetchServerState()]);
    const preset = getMockPreset();
    const mods = endpoints.modules || {};

    const menus = [
      ['overview', '1. Übersicht & Änderungen'],
      ['modules', '2. Modelle & APIs verbinden'],
      ['thresholds', '3. Schwellen & Übungswerte'],
      ['code', '4. GitHub & Container']
    ];

    const serverBanner = srv.online
      ? `<div style="background:#dcefd1;color:#1c4510;padding:10px 14px;border-radius:12px;font:800 13.5px Nunito,sans-serif;margin-bottom:14px;border:1.5px solid #598744">
           Live verbunden mit PHONIA Cloud-Server (${esc(srv.base)}) — alle gespeicherten Änderungen sind sofort für das gesamte Team sichtbar.
         </div>`
      : `<div style="background:#fbf0cd;color:#664608;padding:10px 14px;border-radius:12px;font:800 13.5px Nunito,sans-serif;margin-bottom:14px;border:1.5px solid #c98d18">
           Cloud-Server gerade nicht erreichbar — Anzeige im lokalen Browser-Modus.
         </div>`;

    let body = '';

    if (page === 'overview') {
      const cards = [
        ['1. Mühlrad (leicht)', 'Lautstärke im Zielring · 4 Graustufen-Zustände · 3 s füllen Mehlsack', 'muehle.html', 'Live im Browser'],
        ['2. Brücke bauen (leicht)', 'Laute halten mit Biber im Bauhelm · Phase 1 Dauer, Phase 2 Lautnähe', 'bruecke.html', cfg.bruecke.usePhonemeScore ? 'Phase 2 aktiv' : 'Phase 1 aktiv'],
        ['3. Ballonfahrt (leicht)', 'Tonhöhe in Halbtönen steuert Ballon in Bahn · unabhängig von Lautstärke', 'ballon.html', mods.prosody_ballon?.mode === 'backend_post' ? 'Live + /v1/prosody' : 'Live im Browser'],
        ['4. Hüpfpfad (mittel)', '10 Wörter über Steine im Sumpf · Frosch · ehrliche 10er-Auswertung', 'huepfpfad.html', mods.phoneme_analyses?.url ? 'Externes Backend' : 'Cloud /v1/analyses'],
        ['5. Satz-Puzzle (schwer)', '12 Puzzleteile auf Holztisch · max. 1 Fokuswort markiert', 'satzpuzzle.html', mods.phoneme_analyses?.url ? 'Externes Backend' : 'Cloud /v1/analyses'],
        ['Fotomodul (Mundbild)', 'Video-Upload (MP4/MOV) -> Ergebnisvideo mit synchronisiertem Ampelfeedback', 'fotomodul.html', mods.mouth_fotomodul?.showInVillage !== false ? 'Im Dorf sichtbar' : 'Ausgeblendet']
      ];

      body = `
        <div class="wp-card" style="margin-bottom:16px;background:#fff8eb;border:2px solid #e2c792">
          <h3 style="margin-top:0">Aktueller Stand auf einen Blick</h3>
          <ul style="margin:6px 0 0;padding-left:18px;font:700 14px/1.55 Nunito,sans-serif;color:#3d2c1b">
            <li><strong>Dorf-Oberfläche:</strong> Alle 5 offiziellen Übungen umgesetzt + <strong>Fotomodul</strong> ergänzt. Das alte Lesebuch ist vollständig entfernt.</li>
            <li><strong>Modelle eigenständig anbinden:</strong> Unter <em>2. Modelle &amp; APIs verbinden</em> kann jedes Teilprojekt seine eigene Server-URL eintragen, Dateien hochladen und die Schnittstelle mit 1 Klick live testen.</li>
            <li><strong>Gemeinsames Protokoll:</strong> Jede Änderung unten wird zentral auf dem deutschen Server gespeichert — jeder im Team sieht sofort, was neu ist.</li>
          </ul>
        </div>

        <div class="wp-cards" style="margin-bottom:18px">
          ${cards.map(([t, desc, href, tag]) => `
            <div class="wp-card">
              <span class="wp-tag team">${esc(tag)}</span>
              <h3 style="margin-top:8px">${esc(t)}</h3>
              <p>${esc(desc)}</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <a class="wp-btn" href="${href}">Öffnen</a>
                <a class="wp-btn light" href="${href}?demo">Demo (ohne Mikro)</a>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="wp-card">
          <h3 style="margin-top:0">Gemeinsames Team-Änderungsprotokoll (live für alle)</h3>
          <form id="note-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
            <select class="wp-inp" id="note-area" style="width:auto;min-width:165px">
              <option value="Phoneme (/v1/analyses)">Phoneme (/v1/analyses)</option>
              <option value="Ballon & Prosodie">Ballon &amp; Prosodie</option>
              <option value="Fotomodul (Video)">Fotomodul (Video)</option>
              <option value="Korpus & Schwellen">Korpus &amp; Schwellen</option>
              <option value="Oberfläche / Allgemein">Oberfläche / Allgemein</option>
            </select>
            <input class="wp-inp" id="note-text" type="text" placeholder="Kurzes Update für das Team eintragen (z. B. Neuer Endpunkt aktiv / Parameter angepasst)..." style="flex:1;min-width:240px" required>
            <button type="submit" class="wp-btn green">Eintragen</button>
          </form>

          <div style="display:flex;flex-direction:column;gap:8px">
            ${(srv.activityLog || []).map(item => `
              <div style="background:#f6ebd6;padding:10px 14px;border-radius:12px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline">
                <div>
                  <span class="wp-tag own" style="margin-right:6px">${esc(item.area)}</span>
                  <strong style="font:800 14px Nunito,sans-serif">${esc(item.summary)}</strong>
                  <div style="font:700 12px Nunito,sans-serif;color:#6c5238;margin-top:2px">von ${esc(item.actor)}</div>
                </div>
                <small style="font:800 12px Nunito,sans-serif;color:#6c5238;white-space:nowrap">${esc(fmtTime(item.timestamp))}</small>
              </div>
            `).join('') || '<p>Noch keine Einträge.</p>'}
          </div>
        </div>
      `;
    } else if (page === 'modules') {
      const mPhon = mods.phoneme_analyses || {};
      const mPros = mods.prosody_ballon || {};
      const mFoto = mods.mouth_fotomodul || {};

      body = `
        <div class="wp-cards">
          <div class="wp-card">
            <span class="wp-tag own">Modul 1 · POST /v1/analyses</span>
            <h3 style="margin-top:8px">Phonemerkennung, GOP &amp; Ähnlichkeit</h3>
            <p>Genutzt von <strong>Brücke (Phase 2)</strong>, <strong>Hüpfpfad</strong> und <strong>Satz-Puzzle</strong>. Sendet 16-kHz-Mono-WAV + <code>targetText</code>.</p>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">
              Eigene Server-URL (leer = eingebauter Cloud-Endpunkt):
              <input class="wp-inp" id="m-phon-url" type="url" value="${esc(mPhon.url || '')}" placeholder="https://mein-phonem-server.example/v1/analyses" style="margin-top:4px">
            </label>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="wp-btn green" id="save-phon">Für alle speichern</button>
              <button type="button" class="wp-btn light" id="test-phon">Jetzt live testen</button>
            </div>
            <pre id="out-phon" hidden style="background:#f3e7d0;padding:10px;border-radius:10px;font-size:12px;overflow-x:auto;margin-top:10px"></pre>
          </div>

          <div class="wp-card">
            <span class="wp-tag own">Modul 2 · POST /v1/prosody</span>
            <h3 style="margin-top:8px">Ballonfahrt · Tonhöhe &amp; Prosodie</h3>
            <p>Steuert die Auswertung der <strong>Ballonfahrt</strong> (Live im Browser oder mit zusätzlichem WAV-POST an <code>/v1/prosody</code>).</p>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">
              Modus:
              <select class="wp-inp" id="m-pros-mode" style="margin-top:4px">
                <option value="browser_live" ${mPros.mode !== 'backend_post' ? 'selected' : ''}>Live im Browser (AudioWorklet + Pitchy)</option>
                <option value="backend_post" ${mPros.mode === 'backend_post' ? 'selected' : ''}>Live + Flug-WAV an /v1/prosody senden</option>
              </select>
            </label>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">
              Eigene Prosodie-URL (leer = Praat/Parselmouth auf Cloud-Server):
              <input class="wp-inp" id="m-pros-url" type="url" value="${esc(mPros.url || '')}" placeholder="https://mein-prosodie-server.example/v1/prosody" style="margin-top:4px">
            </label>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="wp-btn green" id="save-pros">Für alle speichern</button>
              <button type="button" class="wp-btn light" id="test-pros">Jetzt live testen</button>
            </div>
            <pre id="out-pros" hidden style="background:#f3e7d0;padding:10px;border-radius:10px;font-size:12px;overflow-x:auto;margin-top:10px"></pre>
          </div>

          <div class="wp-card">
            <span class="wp-tag own">Modul 3 · POST /v1/fotomodul</span>
            <h3 style="margin-top:8px">Fotomodul · Mundbild &amp; Ampel</h3>
            <p>Nimmt MP4/MOV-Video + <code>targetText</code> entgegen und liefert synchronisiertes Ergebnisvideo + Grün/Gelb/Rot-Abschnitte.</p>
            <label style="display:flex;align-items:center;gap:8px;font:800 13.5px Nunito,sans-serif;margin-bottom:8px">
              <input type="checkbox" id="m-foto-vis" ${mFoto.showInVillage !== false ? 'checked' : ''}>
              Fotomodul-Station im Dorf anzeigen
            </label>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">
              Eigene Fotomodul-URL (leer = Cloud-FFmpeg-Vorschau):
              <input class="wp-inp" id="m-foto-url" type="url" value="${esc(mFoto.url || '')}" placeholder="https://mein-fotomodul-server.example/v1/fotomodul" style="margin-top:4px">
            </label>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="wp-btn green" id="save-foto">Für alle speichern</button>
              <a class="wp-btn light" href="fotomodul.html">Fotomodul öffnen</a>
            </div>
          </div>
        </div>

        <div class="wp-card" style="margin-top:16px">
          <h3 style="margin-top:0">Modul-Paket oder Referenzdatei für das Team hochladen (.zip, .py, .json, .wav, .mp4)</h3>
          <p>Dateien werden direkt auf dem Cloud-Server abgelegt, im Änderungsprotokoll vermerkt und können von allen Teammitgliedern geladen werden.</p>
          <form id="up-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;align-items:end">
            <label style="font:800 13px Nunito,sans-serif">Teilprojekt
              <select class="wp-inp" id="up-mod" style="margin-top:4px">
                <option value="phoneme_analyses">Phoneme &amp; GOP</option>
                <option value="prosody_ballon">Ballonfahrt &amp; Prosodie</option>
                <option value="mouth_fotomodul">Fotomodul (Mundbild)</option>
                <option value="korpus_studie">Korpus &amp; Studie</option>
              </select>
            </label>
            <label style="font:800 13px Nunito,sans-serif">Datei auswählen
              <input class="wp-inp" id="up-file" type="file" required style="margin-top:4px;padding:8px">
            </label>
            <label style="font:800 13px Nunito,sans-serif">Kurzbeschreibung
              <input class="wp-inp" id="up-note" type="text" placeholder="z. B. sprachanalyse v0.3 / Testvideo" style="margin-top:4px">
            </label>
            <button type="submit" class="wp-btn">Hochladen</button>
          </form>

          ${(srv.uploads && srv.uploads.length) ? `
            <div style="margin-top:14px;display:flex;flex-direction:column;gap:6px">
              ${srv.uploads.map(u => `
                <div style="background:#f6ebd6;padding:8px 12px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font:700 13px Nunito,sans-serif">
                  <span><strong>${esc(u.originalName)}</strong> (${u.sizeKb} KB · ${esc(u.module)}) — ${esc(u.note || u.actor)}</span>
                  <a class="wp-btn light" href="${esc(srv.base + u.downloadPath)}" target="_blank" style="padding:5px 10px;font-size:12px">Herunterladen</a>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    } else if (page === 'thresholds') {
      const effMin = cfg.muehlrad.minDbfs ?? cfg.muehlrad.defaultMinDbfs;
      const effMax = cfg.muehlrad.maxDbfs ?? cfg.muehlrad.defaultMaxDbfs;
      body = `
        <div class="wp-card" style="margin-bottom:16px">
          <h3 style="margin-top:0">Gemeinsame Schwellenwerte (gelten sofort für alle Nutzer)</h3>
          <div class="wp-cards">
            <div>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Stufe <code>sehr_gut</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-sg" value="${cfg.scoreLevels.sehr_gut}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Stufe <code>gut</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-g" value="${cfg.scoreLevels.gut}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Stufe <code>fast</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-f" value="${cfg.scoreLevels.fast}">
              </label>
            </div>
            <div>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>minDbfs</code> (untere Zielring-Grenze)
                <input class="wp-inp" type="number" step="1" id="c-mindb" value="${effMin}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>maxDbfs</code> (obere Zielring-Grenze)
                <input class="wp-inp" type="number" step="1" id="c-maxdb" value="${effMax}">
              </label>
              <label style="display:flex;align-items:center;gap:8px;font:800 13.5px Nunito,sans-serif;margin-top:16px">
                <input type="checkbox" id="c-brp2" ${cfg.bruecke.usePhonemeScore ? 'checked' : ''}>
                Brücke Phase 2 (Lautnähe im Brückenbau) aktivieren
              </label>
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">
            <button type="button" class="wp-btn green" id="c-save-shared">Für das gesamte Team speichern</button>
            <button type="button" class="wp-btn light" id="c-reset-shared">Auf Übergabe-Standard zurücksetzen</button>
          </div>
        </div>

        <div class="wp-card">
          <h3 style="margin-top:0">Lokaler Browser-Schnelltest (10 Mock-Fälle aus Abschnitt 5)</h3>
          <p>Nur in diesem Browser aktiv, um Fehlermeldungen und Randfälle in Hüpfpfad &amp; Satz-Puzzle zu prüfen, ohne andere Teammitglieder zu stören.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <select class="wp-inp" id="local-preset" style="max-width:380px">
              ${MOCK_PRESETS.map(p => `<option value="${p.id}" ${p.id === preset ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
            <button type="button" class="wp-btn" id="save-local-preset">Lokal setzen</button>
          </div>
        </div>
      `;
    } else if (page === 'code') {
      const attempts = getAttemptHistory().slice(0, 10);
      body = `
        <div class="wp-card" style="margin-bottom:16px">
          <h3 style="margin-top:0">Direkter Code- &amp; Container-Zugriff (GitHub Auto-Deploy)</h3>
          <p>Jeder Commit auf <code>main</code> aktualisiert automatisch innerhalb von ~2 Minuten sowohl die Webseite als auch den deutschen Cloud-Server:</p>
          <ul style="font:700 14px/1.65 Nunito,sans-serif">
            <li><strong>Gesamtes Repository:</strong> <a href="https://github.com/ypdobr/phonia" target="_blank">github.com/ypdobr/phonia</a></li>
            <li><strong>Dorf-GUI bearbeiten:</strong> <a href="https://github.com/ypdobr/phonia/tree/main/web" target="_blank">web/</a> (HTML, JS, <code>config/endpoints.json</code>)</li>
            <li><strong>Modul 1 (Phoneme / GOP Python-Slot):</strong> <a href="https://github.com/ypdobr/phonia/tree/main/backend/integrations/phoneme_analyses" target="_blank">backend/integrations/phoneme_analyses/</a></li>
            <li><strong>Modul 2 (Ballonfahrt / Prosodie Python-Slot):</strong> <a href="https://github.com/ypdobr/phonia/tree/main/backend/integrations/prosody_ballon" target="_blank">backend/integrations/prosody_ballon/</a></li>
            <li><strong>Modul 3 (Fotomodul / Face Landmarks Python-Slot):</strong> <a href="https://github.com/ypdobr/phonia/tree/main/backend/integrations/mouth_fotomodul" target="_blank">backend/integrations/mouth_fotomodul/</a></li>
          </ul>
          <pre style="background:#f3e7d0;padding:12px;border-radius:12px;font-size:13px;overflow-x:auto">docker run --rm -p 7860:7860 ghcr.io/ypdobr/phonia:latest</pre>
        </div>

        <div class="wp-card">
          <h3 style="margin-top:0">Letzte Übungsversuche in diesem Browser (AttemptResult, ${attempts.length})</h3>
          <pre style="background:#f3e7d0;padding:12px;border-radius:12px;font-size:12px;max-height:240px;overflow:auto">${esc(JSON.stringify(attempts, null, 2))}</pre>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="wp-shell">
        <aside class="wp-side">
          <div class="wp-brand">
            <b>PHONIA Team</b>
            <small>${esc(sess.userDisplay)} · ${esc(sess.role)}</small>
          </div>
          <nav class="wp-nav">
            ${menus.map(([id, lbl]) => `<button type="button" class="${page === id ? 'on' : ''}" data-nav="${id}">${esc(lbl)}</button>`).join('')}
          </nav>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <a class="wp-btn gold" href="index.html">Zum Dorf</a>
            <button type="button" class="wp-btn light" id="wp-logout">Abmelden</button>
          </div>
        </aside>
        <main class="wp-main">
          <div class="wp-top">
            <h1>${esc(menus.find(m => m[0] === page)?.[1] || 'Übersicht')}</h1>
            <a class="wp-btn light" href="index.html?demo">Dorf im Demo-Modus</a>
          </div>
          ${flashMsg ? `<div id="wp-flash" style="background:#2d5e1e;color:#fff;padding:10px 14px;border-radius:12px;font:800 14px Nunito,sans-serif;margin-bottom:12px">${esc(flashMsg)}</div>` : ''}
          ${serverBanner}
          ${body}
        </main>
      </div>
    `;

    root.querySelectorAll('[data-nav]').forEach(b => {
      b.onclick = () => { page = b.dataset.nav; draw(); };
    });
    root.querySelector('#wp-logout').onclick = () => {
      localStorage.removeItem(SESSION_KEY);
      renderLogin();
    };

    const headers = () => ({
      'Content-Type': 'application/json',
      'X-Phonia-Token': sess.token,
      'X-Phonia-Actor': sess.userDisplay
    });

    async function postSharedConfig(payload, okMsg) {
      if (!srv.base) return showFlash('Kein Cloud-Server erreichbar.');
      const r = await fetch(`${srv.base}/api/team/config`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(payload)
      });
      if (!r.ok) return showFlash('Fehler beim Speichern (HTTP ' + r.status + ').');
      resetConfigOverride();
      showFlash(okMsg);
    }

    const noteForm = root.querySelector('#note-form');
    if (noteForm) {
      noteForm.onsubmit = async e => {
        e.preventDefault();
        const area = root.querySelector('#note-area').value;
        const summary = root.querySelector('#note-text').value.trim();
        if (!summary || !srv.base) return;
        const r = await fetch(`${srv.base}/api/team/note`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ area, summary })
        });
        if (r.ok) showFlash('Update im Team-Protokoll gespeichert.');
      };
    }

    const savePhon = root.querySelector('#save-phon');
    if (savePhon) {
      savePhon.onclick = () => {
        const url = root.querySelector('#m-phon-url').value.trim();
        postSharedConfig({
          area: 'Phoneme (/v1/analyses)',
          summary: url ? `Phonem-Endpunkt auf ${url} gesetzt` : 'Phonem-Endpunkt auf Cloud-Standard gesetzt',
          endpointsPatch: { modules: { phoneme_analyses: { enabled: true, url } } }
        }, 'Phonem-Schnittstelle für alle aktualisiert.');
      };
    }

    const testPhon = root.querySelector('#test-phon');
    if (testPhon) {
      testPhon.onclick = async () => {
        const out = root.querySelector('#out-phon');
        out.hidden = false;
        out.textContent = 'Sende Beispielwort „Tasche“ (16 kHz WAV) an /v1/analyses...';
        try {
          const wav = await (await fetch('samples/tasche.wav')).blob();
          const fd = new FormData();
          fd.append('audio', wav, 'tasche.wav');
          fd.append('request', JSON.stringify({ exerciseId: 'huepfpfad', itemId: 'tasche', targetType: 'word', targetText: 'Tasche', language: 'de' }));
          const target = root.querySelector('#m-phon-url').value.trim() || `${srv.base}/v1/analyses`;
          const r = await fetch(target, { method: 'POST', body: fd });
          out.textContent = JSON.stringify(await r.json(), null, 2);
        } catch (err) {
          out.textContent = 'Test fehlgeschlagen: ' + err.message;
        }
      };
    }

    const savePros = root.querySelector('#save-pros');
    if (savePros) {
      savePros.onclick = () => {
        const mode = root.querySelector('#m-pros-mode').value;
        const url = root.querySelector('#m-pros-url').value.trim();
        postSharedConfig({
          area: 'Ballon & Prosodie',
          summary: `Ballonfahrt-Modus: ${mode}` + (url ? ` (${url})` : ''),
          endpointsPatch: { modules: { prosody_ballon: { mode, url } } }
        }, 'Ballonfahrt-/Prosodie-Einstellung für alle gespeichert.');
      };
    }

    const testPros = root.querySelector('#test-pros');
    if (testPros) {
      testPros.onclick = async () => {
        const out = root.querySelector('#out-pros');
        out.hidden = false;
        out.textContent = 'Sende Beispielstimme an /v1/prosody...';
        try {
          const wav = await (await fetch('samples/morgen_frage.wav')).blob();
          const fd = new FormData();
          fd.append('audio', wav, 'morgen_frage.wav');
          fd.append('targetText', 'Guten Morgen?');
          fd.append('curve', 'rise');
          fd.append('stageId', 'f2_frage');
          const target = root.querySelector('#m-pros-url').value.trim() || `${srv.base}/v1/prosody`;
          const r = await fetch(target, { method: 'POST', body: fd });
          out.textContent = JSON.stringify(await r.json(), null, 2);
        } catch (err) {
          out.textContent = 'Test fehlgeschlagen: ' + err.message;
        }
      };
    }

    const saveFoto = root.querySelector('#save-foto');
    if (saveFoto) {
      saveFoto.onclick = () => {
        const showInVillage = root.querySelector('#m-foto-vis').checked;
        const url = root.querySelector('#m-foto-url').value.trim();
        postSharedConfig({
          area: 'Fotomodul (Video)',
          summary: `Fotomodul ${showInVillage ? 'im Dorf sichtbar' : 'ausgeblendet'}` + (url ? ` · URL: ${url}` : ''),
          endpointsPatch: { modules: { mouth_fotomodul: { showInVillage, enabled: true, url } } }
        }, 'Fotomodul-Einstellung für alle gespeichert.');
      };
    }

    const upForm = root.querySelector('#up-form');
    if (upForm) {
      upForm.onsubmit = async e => {
        e.preventDefault();
        const f = root.querySelector('#up-file').files?.[0];
        if (!f || !srv.base) return;
        const fd = new FormData();
        fd.append('file', f);
        fd.append('module', root.querySelector('#up-mod').value);
        fd.append('note', root.querySelector('#up-note').value.trim());
        const r = await fetch(`${srv.base}/api/team/upload`, {
          method: 'POST',
          headers: { 'X-Phonia-Token': sess.token, 'X-Phonia-Actor': sess.userDisplay },
          body: fd
        });
        if (r.ok) showFlash(`Datei „${f.name}“ hochgeladen und im Team-Protokoll vermerkt.`);
        else showFlash('Upload fehlgeschlagen (HTTP ' + r.status + ').');
      };
    }

    const saveSharedC = root.querySelector('#c-save-shared');
    if (saveSharedC) {
      saveSharedC.onclick = () => {
        const sg = +root.querySelector('#c-sg').value;
        const g = +root.querySelector('#c-g').value;
        const f = +root.querySelector('#c-f').value;
        const minDbfs = +root.querySelector('#c-mindb').value;
        const maxDbfs = +root.querySelector('#c-maxdb').value;
        const usePhonemeScore = root.querySelector('#c-brp2').checked;
        postSharedConfig({
          area: 'Schwellenwerte',
          summary: `Schwellen (${sg}/${g}/${f}), Mühlrad (${minDbfs}..${maxDbfs} dBFS), Brücke P2=${usePhonemeScore}`,
          configPatch: {
            scoreLevels: { sehr_gut: sg, gut: g, fast: f },
            muehlrad: { minDbfs, maxDbfs },
            bruecke: { usePhonemeScore }
          }
        }, 'Schwellenwerte für das gesamte Team gespeichert.');
      };
    }

    const resetSharedC = root.querySelector('#c-reset-shared');
    if (resetSharedC) {
      resetSharedC.onclick = () => {
        postSharedConfig({
          reset: true,
          area: 'Konfiguration',
          summary: 'Alle Schwellenwerte und Modulpfade auf Übergabe-Standard zurückgesetzt'
        }, 'Auf Standardwerte zurückgesetzt.');
      };
    }

    const saveLocalPreset = root.querySelector('#save-local-preset');
    if (saveLocalPreset) {
      saveLocalPreset.onclick = () => {
        setMockPreset(root.querySelector('#local-preset').value);
        showFlash('Lokaler Test-Fall für diesen Browser gesetzt.');
      };
    }
  }

  draw();
}

try {
  const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  if (saved && saved.token && USER_HASHES[saved.token]) renderAdmin(saved);
  else renderLogin();
} catch {
  renderLogin();
}
