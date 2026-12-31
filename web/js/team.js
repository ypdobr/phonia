// PHONIA Hetzner Server-Studio & Team-Portal (v9.0)
// Authenticates strictly via server-side PBKDF2-HMAC-SHA256 (`POST /api/team/login`) -> ephemeral 256-bit session token.
// Zero password hashes or secrets exist in client JavaScript.
import {
  loadPhoniaConfig,
  loadEndpoints,
  invalidateSharedCache,
  MOCK_PRESETS,
  getMockPreset,
  setMockPreset,
  resetConfigOverride
} from './phonia_core.js';

const root = document.getElementById('admin-root');
const SESSION_KEY = 'phonia.team.session.v9';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function resolveApiBase() {
  const ep = await loadEndpoints();
  const configured = (ep.backendBaseUrl || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const h = location.hostname || '';
  const isStatic = !h || h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.surge.sh') || location.protocol === 'file:';
  return isStatic ? '' : location.origin.replace(/\/+$/, '');
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function renderLogin(err = '') {
  root.innerHTML = `
    <div class="wp-login-bg">
      <div class="wp-login-card">
        <div style="text-align:center;margin-bottom:18px">
          <span class="wp-tag own">PHONIA · Deutscher Cloud-Server</span>
          <h1 style="font:650 29px/1.12 Fraunces,serif;margin:10px 0 6px">Server-Studio Login</h1>
          <p style="font:700 13.8px/1.42 Nunito,sans-serif;color:#6c5238;margin:0">
            Geschützter Team-Zugang auf Frontend (<code>web/</code>), Python-Backends (<code>backend/integrations/</code>), ZIP-Uploads, Schwellenwerte und das gemeinsame Änderungsprotokoll.
          </p>
        </div>
        <form id="wp-form" style="display:flex;flex-direction:column;gap:12px">
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Benutzername (Kleinbuchstaben, z. B. <code>team</code>)</label>
            <input class="wp-inp" id="wp-user" type="text" autocomplete="username" placeholder="team" required>
          </div>
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Passwort</label>
            <input class="wp-inp" id="wp-pass" type="password" autocomplete="current-password" placeholder="Team-Passwort" required>
          </div>
          ${err ? `<div style="background:#fae0d6;color:#8a2c10;padding:9px 12px;border-radius:10px;font:800 13px Nunito,sans-serif">${esc(err)}</div>` : ''}
          <button type="submit" class="btn" id="wp-submit" style="width:100%;margin-top:4px">Auf Server einloggen</button>
        </form>
        <div style="text-align:center;margin-top:16px">
          <a href="index.html" style="color:#6c5238;font:800 13.5px Nunito,sans-serif;text-decoration:none">Zurück zur Dorf-Oberfläche</a>
        </div>
      </div>
    </div>
  `;
  root.querySelector('#wp-form').onsubmit = async e => {
    e.preventDefault();
    const base = await resolveApiBase();
    if (!base) {
      return renderLogin('Login ist nur direkt auf dem PHONIA Cloud-Server verfügbar (nicht auf statischem Webspace).');
    }
    const btn = root.querySelector('#wp-submit');
    btn.disabled = true;
    btn.textContent = 'Prüfe Zugang...';
    const username = root.querySelector('#wp-user').value.trim().toLowerCase();
    const password = root.querySelector('#wp-pass').value.trim();
    try {
      const r = await fetch(`${base}/api/team/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.token) {
        return renderLogin(res.detail || 'Benutzername oder Passwort stimmt nicht.');
      }
      const sess = { token: res.token, role: res.role, page: 'overview', loginName: res.loginName };
      localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      renderStudio(sess);
    } catch {
      renderLogin('Server nicht erreichbar. Bitte Verbindung prüfen.');
    }
  };
}

async function renderStudio(sess) {
  let page = sess.page || 'overview';
  let flashMsg = '';
  let flashErr = false;
  let selectedPath = 'backend/integrations/phoneme_analyses/router.py';
  let fileListCache = [];

  function notify(msg, isErr = false) {
    flashMsg = msg;
    flashErr = isErr;
    draw();
  }

  const authHeaders = (json = true) => {
    const h = { 'X-Phonia-Token': sess.token };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  };

  async function fetchServerState() {
    const base = await resolveApiBase();
    if (!base) return { online: false, unauthorized: false, base: '', activityLog: [], uploads: [], endpointsPatch: {}, serverInfo: {}, health: {} };
    try {
      const [rState, rHealth] = await Promise.all([
        fetch(`${base}/api/team/state`, { headers: authHeaders(false) }),
        fetch(`${base}/api/health`).catch(() => null)
      ]);
      if (rState.status === 401) {
        return { online: true, unauthorized: true, base };
      }
      if (!rState.ok) throw new Error('HTTP ' + rState.status);
      const data = await rState.json();
      const health = (rHealth && rHealth.ok) ? await rHealth.json() : {};
      return { online: true, unauthorized: false, base, health, ...data };
    } catch {
      return { online: false, unauthorized: false, base, activityLog: [], uploads: [], endpointsPatch: {}, serverInfo: {}, health: {} };
    }
  }

  async function openDiffModal(revId, srvBase) {
    let modal = document.getElementById('wp-diff-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'wp-diff-modal';
      modal.className = 'wp-diff-bg';
      document.body.append(modal);
      modal.onclick = e => { if (e.target === modal) modal.hidden = true; };
    }
    modal.hidden = false;
    modal.innerHTML = `<div class="wp-diff-card"><strong>Lade Zeilenänderungen...</strong></div>`;
    try {
      const r = await fetch(`${srvBase}/api/team/revisions/${encodeURIComponent(revId)}`, { headers: authHeaders(false) });
      const d = await r.json();
      modal.innerHTML = `
        <div class="wp-diff-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px">
            <div>
              <h3 style="margin:0;font:650 20px Fraunces,serif">${esc(d.path)}</h3>
              <small style="font:700 12.5px Nunito,sans-serif;color:#6c5238">${esc(d.actor)} · ${esc(fmtTime(d.timestamp))}</small>
            </div>
            <div style="display:flex;gap:8px">
              <button type="button" class="wp-btn red" id="rev-undo">Auf Stand vor dieser Änderung zurücksetzen</button>
              <button type="button" class="wp-btn light" id="rev-close">Schließen</button>
            </div>
          </div>
          <pre style="background:#16120e;color:#f6ede0;padding:14px;border-radius:14px;overflow-x:auto;font:500 12.5px/1.45 ui-monospace,Consolas,monospace;max-height:62vh">${esc(d.diff)}</pre>
        </div>
      `;
      modal.querySelector('#rev-close').onclick = () => { modal.hidden = true; };
      modal.querySelector('#rev-undo').onclick = async () => {
        const rr = await fetch(`${srvBase}/api/team/revisions/${encodeURIComponent(revId)}/revert`, {
          method: 'POST',
          headers: authHeaders(false)
        });
        modal.hidden = true;
        if (rr.ok) notify(`Datei ${d.path} wurde auf den vorherigen Stand zurückgesetzt.`);
        else notify('Zurücksetzen fehlgeschlagen.', true);
      };
    } catch (err) {
      modal.innerHTML = `<div class="wp-diff-card"><p>Fehler: ${esc(err.message)}</p></div>`;
    }
  }

  async function draw() {
    invalidateSharedCache();
    const [cfg, srv] = await Promise.all([loadPhoniaConfig(), fetchServerState()]);
    if (srv.unauthorized) {
      localStorage.removeItem(SESSION_KEY);
      return renderLogin('Sitzung abgelaufen — bitte neu anmelden.');
    }

    const preset = getMockPreset();
    const mods = (srv.endpointsPatch && srv.endpointsPatch.modules) || {};
    const si = srv.serverInfo || {};
    const hm = (srv.health && srv.health.modules) || {};
    const phonLive = Boolean(hm.phoneme_analyses?.sprachanalyse_embedded || hm.phoneme_analyses?.proxy_url || mods.phoneme_analyses?.url);
    const phonTag = phonLive ? 'Live: Phonemmodell aktiv' : ({
      laedt: 'Phonemmodell lädt gerade',
      fehler: 'Fehler im Phonemmodell, siehe Tab 4'
    }[hm.phoneme_analyses?.sprachanalyse_state] || 'Simulation (bereit für sprachanalyse)');
    const fotoLive = Boolean(hm.mouth_fotomodul?.proxy_url || mods.mouth_fotomodul?.url);

    const menus = [
      ['overview', '1. Übersicht & Änderungen'],
      ['editor', '2. Dateien & Code (Server)'],
      ['settings', '3. Modelle & Schwellen'],
      ['tester', '4. Live-Tester & Server-Logs']
    ];

    const serverBanner = srv.online
      ? `<div style="background:#dcefd1;color:#1c4510;padding:10px 14px;border-radius:12px;font:800 13px Nunito,sans-serif;margin-bottom:14px;border:1.5px solid #598744;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
           <span>Hetzner Cloud-Server aktiv (Python ${esc(si.python || '3.11')} · FFmpeg ${si.ffmpeg ? 'bereit' : 'aus'} · ${esc(si.diskFreeGb ?? '?')} GB frei) — geschützte Sitzung aktiv.</span>
           <a class="wp-btn light" href="${esc(srv.base)}/api/team/export.zip?token=${encodeURIComponent(sess.token)}" style="padding:6px 11px;font-size:12px">Server-Backup (.zip) laden</a>
         </div>`
      : `<div style="background:#fae0d6;color:#7d2310;padding:10px 14px;border-radius:12px;font:800 13px Nunito,sans-serif;margin-bottom:14px">
           Server nicht erreichbar. Bitte direkt über die HTTPS-Domain öffnen.
         </div>`;

    let body = '';

    if (page === 'overview') {
      const cards = [
        ['1. Mühlrad (leicht)', 'Lautstärke (dBFS) im Zielring · 4 Graustufen-Zustände · 3 s füllen Mehlsack', 'muehle.html', 'Echt gemessen (Browser)', true, 'web/js/muehle.js', 'web/muehle.html'],
        ['2. Brücke bauen (leicht)', 'Laute halten mit Biber im Bauhelm · Phase 1 Dauer, Phase 2 Lautnähe', 'bruecke.html', cfg.bruecke.usePhonemeScore ? (phonLive ? 'Phase 2 · Live' : 'Phase 2 · Simulation') : 'Echt gemessen (Phase 1)', !cfg.bruecke.usePhonemeScore || phonLive, 'web/js/bruecke.js', 'backend/integrations/phoneme_analyses/router.py'],
        ['3. Ballonfahrt (leicht)', 'Tonhöhe (F0 in Halbtönen) steuert Ballon in Bahn · unabhängig von Lautstärke', 'ballon.html', 'Echt gemessen (AudioWorklet + Pitchy)', true, 'web/js/ballon.js', 'backend/integrations/prosody_ballon/router.py'],
        ['4. Hüpfpfad (mittel)', '10 Wörter über Steine im Sumpf · Frosch · ehrliche 10er-Auswertung', 'huepfpfad.html', phonTag, phonLive, 'web/js/huepfpfad.js', 'backend/integrations/phoneme_analyses/router.py'],
        ['5. Satz-Puzzle (schwer)', '12 Puzzleteile auf Holztisch · max. 1 Fokuswort markiert', 'satzpuzzle.html', phonTag, phonLive, 'web/js/satzpuzzle.js', 'backend/integrations/phoneme_analyses/router.py'],
        ['Fotomodul (Mundbild)', 'Video-Upload (inkl. Kasse – Gasse) -> Ergebnisvideo & Ampelfeedback', 'fotomodul.html', fotoLive ? 'Live: Mundkinematik aktiv' : 'Simulation (bereit für SpeechAPI_v2)', fotoLive, 'web/js/fotomodul.js', 'backend/integrations/mouth_fotomodul/router.py']
      ];

      body = `
        <div class="wp-card" style="margin-bottom:16px;background:#fff8eb;border:2px solid #e2c792">
          <h3 style="margin-top:0">So verbindet jedes Teilprojekt seinen Teil direkt hier im Browser</h3>
          <ul style="margin:6px 0 0;padding-left:18px;font:700 13.8px/1.55 Nunito,sans-serif;color:#3d2c1b">
            <li><strong>Tab 2 (Dateien &amp; Code):</strong> Alle Frontend-Dateien (<code>web/</code>) und alle drei Python-Backend-Ordner (<code>backend/integrations/phoneme_analyses</code>, <code>prosody_ballon</code>, <code>mouth_fotomodul</code>) direkt im Browser bearbeiten oder als <code>.zip</code> hochladen &amp; entpacken.</li>
            <li><strong>Tab 3 (Modelle &amp; Schwellen):</strong> Externe REST-URL eintragen oder Bewertungsschwellen für alle speichern.</li>
            <li><strong>Ehrliche Anzeige:</strong> Solange ein Backend-Modell noch nicht eingehängt ist, kennzeichnet die App Ergebnisse transparent mit <em>Simulation</em>. Sobald das Modell aktiv ist, schaltet die Anzeige auf <em>Live</em>.</li>
          </ul>
        </div>

        <div class="wp-cards">
          ${cards.map(([t, desc, href, tag, isReal, feCode, beCode]) => `
            <div class="wp-card">
              <span class="wp-tag ${isReal ? 'team' : 'own'}">${esc(tag)}</span>
              <h3 style="margin-top:8px">${esc(t)}</h3>
              <p>${esc(desc)}</p>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <a class="wp-btn" href="${esc(srv.base)}/${href}" target="_blank">App öffnen</a>
                <button type="button" class="wp-btn light" data-jump="${esc(feCode)}">GUI-Code</button>
                <button type="button" class="wp-btn light" data-jump="${esc(beCode)}">${beCode.endsWith('.py') ? 'Python-Code' : 'HTML-Code'}</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="wp-card">
          <h3 style="margin-top:0">Gemeinsames Server-Änderungsprotokoll (alle Edits, Uploads &amp; Notizen)</h3>
          <form id="note-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
            <select class="wp-inp" id="note-area" style="width:auto;min-width:170px">
              <option value="Phoneme (/v1/analyses)">Phoneme (/v1/analyses)</option>
              <option value="Ballon & Prosodie">Ballon &amp; Prosodie</option>
              <option value="Fotomodul (Video)">Fotomodul (Video)</option>
              <option value="Oberfläche / Korpus">Oberfläche / Korpus</option>
              <option value="Allgemein">Allgemein</option>
            </select>
            <input class="wp-inp" id="note-text" type="text" placeholder="Kurze Status-Notiz für das Team hinterlassen..." style="flex:1;min-width:230px" required>
            <button type="submit" class="wp-btn green">Notiz speichern</button>
          </form>

          <div style="display:flex;flex-direction:column;gap:8px">
            ${(srv.activityLog || []).map(item => `
              <div style="background:#f6ebd6;padding:10px 14px;border-radius:12px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center">
                <div style="flex:1;min-width:240px">
                  <span class="wp-tag own" style="margin-right:6px">${esc(item.area)}</span>
                  <strong style="font:800 13.8px Nunito,sans-serif">${esc(item.summary)}</strong>
                  <div style="font:700 12px Nunito,sans-serif;color:#6c5238;margin-top:2px">Login: <code>${esc(item.actor)}</code> · ${esc(fmtTime(item.timestamp))}</div>
                </div>
                ${item.revisionId ? `
                  <div style="display:flex;gap:6px">
                    <button type="button" class="wp-btn light" data-diff="${esc(item.revisionId)}" style="padding:6px 11px;font-size:12px">Diff ansehen / Zurücksetzen</button>
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else if (page === 'editor') {
      if (srv.online) {
        try {
          const rf = await fetch(`${srv.base}/api/team/files`, { headers: authHeaders(false) });
          if (rf.ok) fileListCache = (await rf.json()).files || [];
        } catch {}
      }
      const editableFiles = fileListCache.filter(f => f.editable);
      if (editableFiles.length && !editableFiles.some(f => f.path === selectedPath)) {
        selectedPath = editableFiles[0].path;
      }
      let currentContent = '';
      if (srv.online && selectedPath) {
        try {
          const rc = await fetch(`${srv.base}/api/team/files/read?path=${encodeURIComponent(selectedPath)}`, { headers: authHeaders(false) });
          if (rc.ok) currentContent = (await rc.json()).content || '';
        } catch {}
      }

      const backendFiles = editableFiles.filter(f => f.path.startsWith('backend/'));
      const frontendFiles = editableFiles.filter(f => f.path.startsWith('web/'));

      body = `
        <div class="wp-studio">
          <div>
            <div class="wp-tree">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong style="font:800 13.5px Nunito,sans-serif">Dateien auf Server</strong>
                <button type="button" class="wp-btn light" id="btn-new-file" style="padding:5px 9px;font-size:11.5px">+ Neue Datei</button>
              </div>

              <div class="wp-tree-grp">Backend · Python-Modelle</div>
              ${backendFiles.map(f => `
                <button type="button" class="wp-file-item ${f.path === selectedPath ? 'on' : ''}" data-path="${esc(f.path)}">
                  <span>${esc(f.path.replace('backend/integrations/', ''))}</span>
                </button>
              `).join('')}

              <div class="wp-tree-grp">Frontend · Dorf-GUI</div>
              ${frontendFiles.map(f => `
                <button type="button" class="wp-file-item ${f.path === selectedPath ? 'on' : ''}" data-path="${esc(f.path)}">
                  <span>${esc(f.path.replace(/^web\//, ''))}</span>
                </button>
              `).join('')}
            </div>

            <div class="wp-card" style="margin-top:14px;padding:14px">
              <strong style="display:block;font:800 13.5px Nunito,sans-serif;margin-bottom:6px">Datei oder ZIP direkt in Server-Ordner laden</strong>
              <form id="up-form" style="display:flex;flex-direction:column;gap:8px">
                <label style="font:800 12px Nunito,sans-serif">Zielordner:
                  <select class="wp-inp" id="up-dir" style="margin-top:3px;padding:7px;font-size:12.5px">
                    <option value="backend/integrations/phoneme_analyses">backend/integrations/phoneme_analyses/</option>
                    <option value="backend/integrations/prosody_ballon">backend/integrations/prosody_ballon/</option>
                    <option value="backend/integrations/mouth_fotomodul">backend/integrations/mouth_fotomodul/</option>
                    <option value="web/signs">web/signs/ (Gebärdenvideos .mp4)</option>
                    <option value="web/img">web/img/ (Bilder .jpg/.webp/.png)</option>
                    <option value="web/samples">web/samples/ (Audio .wav)</option>
                    <option value="uploads">Geschützter Team-Speicher</option>
                  </select>
                </label>
                <input class="wp-inp" id="up-file" type="file" required style="padding:7px;font-size:12px">
                <label style="display:flex;align-items:center;gap:6px;font:800 12px Nunito,sans-serif">
                  <input type="checkbox" id="up-unpack" checked>
                  Falls <code>.zip</code>: direkt im Zielordner entpacken
                </label>
                <input class="wp-inp" id="up-note" type="text" placeholder="Kurzkommentar (optional)" style="padding:7px;font-size:12.5px">
                <button type="submit" class="wp-btn">Auf Server hochladen</button>
              </form>
              ${(srv.uploads && srv.uploads.length) ? `
                <div style="margin-top:10px;display:flex;flex-direction:column;gap:5px">
                  ${srv.uploads.slice(0, 6).map(u => `
                    <a href="${esc(srv.base + u.downloadPath)}?token=${encodeURIComponent(sess.token)}" target="_blank" style="font:700 11.8px Nunito,sans-serif;color:#5a3c20;text-decoration:underline">${esc(u.originalName)} (${u.sizeKb} KB)</a>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </div>

          <div class="wp-editor-box">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
              <div>
                <code style="font:700 14.5px ui-monospace,Consolas,monospace;color:#ffcf7a">${esc(selectedPath)}</code>
                <div style="font:700 12px Nunito,sans-serif;color:#cbb598;margin-top:2px">
                  ${selectedPath.endsWith('.py') ? 'Python-Backend — wird beim Speichern auf Syntax geprüft und sofort per Hot-Reload aktiviert.' : srv.base === location.origin ? 'Frontend-Datei, nach dem Speichern sofort live.' : `Frontend-Datei, nach dem Speichern sofort auf dem Server live, auf ${esc(location.host)} kurz danach.`}
                </div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <input id="ed-note" type="text" placeholder="Änderungsnotiz (optional)" style="padding:7px 10px;border-radius:9px;border:1px solid rgba(255,235,205,.25);background:#2b211a;color:#fff;font:700 12.5px Nunito,sans-serif;width:190px">
                <button type="button" class="wp-btn green" id="btn-save-file">Speichern &amp; live schalten</button>
                <button type="button" class="wp-btn light" id="btn-go-tester">Live testen</button>
              </div>
            </div>
            <textarea class="wp-code-area" id="ed-textarea" spellcheck="false"></textarea>
          </div>
        </div>
      `;

      setTimeout(() => {
        const ta = document.getElementById('ed-textarea');
        if (ta) ta.value = currentContent;
      }, 0);
    } else if (page === 'settings') {
      const mPhon = mods.phoneme_analyses || {};
      const mPros = mods.prosody_ballon || {};
      const mFoto = mods.mouth_fotomodul || {};
      const effMin = cfg.muehlrad.minDbfs ?? cfg.muehlrad.defaultMinDbfs;
      const effMax = cfg.muehlrad.maxDbfs ?? cfg.muehlrad.defaultMaxDbfs;

      body = `
        <div class="wp-cards">
          <div class="wp-card">
            <span class="wp-tag own">Modul 1 · POST /v1/analyses</span>
            <h3 style="margin-top:8px">Phoneme, GOP &amp; Ähnlichkeit</h3>
            <p>Leer = Python-Ordner direkt auf diesem Server (<code>backend/integrations/phoneme_analyses/</code>). Oder externe Backend-URL (Server leitet intern weiter):</p>
            <input class="wp-inp" id="m-phon-url" type="url" value="${esc(mPhon.url || '')}" placeholder="Leer = direkt auf diesem Server" style="margin-bottom:10px">
            <button type="button" class="wp-btn green" id="save-phon">Für alle speichern</button>
          </div>

          <div class="wp-card">
            <span class="wp-tag own">Modul 2 · POST /v1/prosody</span>
            <h3 style="margin-top:8px">Ballonfahrt &amp; Prosodie</h3>
            <select class="wp-inp" id="m-pros-mode" style="margin-bottom:8px">
              <option value="browser_live" ${mPros.mode !== 'backend_post' ? 'selected' : ''}>Live im Browser (AudioWorklet + Pitchy)</option>
              <option value="backend_post" ${mPros.mode === 'backend_post' ? 'selected' : ''}>Live + Flug-WAV an /v1/prosody senden</option>
            </select>
            <input class="wp-inp" id="m-pros-url" type="url" value="${esc(mPros.url || '')}" placeholder="Leer = Praat/Python auf diesem Server" style="margin-bottom:10px">
            <button type="button" class="wp-btn green" id="save-pros">Für alle speichern</button>
          </div>

          <div class="wp-card">
            <span class="wp-tag own">Modul 3 · POST /v1/fotomodul</span>
            <h3 style="margin-top:8px">Fotomodul (Video &amp; Ampel)</h3>
            <label style="display:flex;align-items:center;gap:8px;font:800 13.5px Nunito,sans-serif;margin-bottom:8px">
              <input type="checkbox" id="m-foto-vis" ${mFoto.showInVillage !== false ? 'checked' : ''}>
              Fotomodul-Station im Dorf anzeigen
            </label>
            <input class="wp-inp" id="m-foto-url" type="url" value="${esc(mFoto.url || '')}" placeholder="Leer = Python/FFmpeg auf diesem Server" style="margin-bottom:10px">
            <button type="button" class="wp-btn green" id="save-foto">Für alle speichern</button>
          </div>
        </div>

        <div class="wp-card" style="margin-bottom:16px">
          <h3 style="margin-top:0">Gemeinsame Bewertungsschwellen &amp; Übungsparameter</h3>
          <div class="wp-cards">
            <div>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Schwelle <code>sehr_gut</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-sg" value="${cfg.scoreLevels.sehr_gut}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Schwelle <code>gut</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-g" value="${cfg.scoreLevels.gut}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Schwelle <code>fast</code> (0..1)
                <input class="wp-inp" type="number" step="0.05" id="c-f" value="${cfg.scoreLevels.fast}">
              </label>
            </div>
            <div>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>minDbfs</code>
                <input class="wp-inp" type="number" step="1" id="c-mindb" value="${effMin}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>maxDbfs</code>
                <input class="wp-inp" type="number" step="1" id="c-maxdb" value="${effMax}">
              </label>
              <label style="display:flex;align-items:center;gap:8px;font:800 13.5px Nunito,sans-serif;margin-top:16px">
                <input type="checkbox" id="c-brp2" ${cfg.bruecke.usePhonemeScore ? 'checked' : ''}>
                Brücke Phase 2 (Phonem-Score) aktivieren
              </label>
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="wp-btn green" id="c-save-shared">Für das gesamte Team speichern</button>
            <button type="button" class="wp-btn light" id="c-reset-shared">Auf Übergabe-Standard zurücksetzen</button>
          </div>
        </div>

        <div class="wp-card">
          <h3 style="margin-top:0">Lokaler Browser-Mock (nur für eigenen Browser-Test der 10 Fehlerfälle)</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <select class="wp-inp" id="local-preset" style="max-width:360px">
              ${MOCK_PRESETS.map(p => `<option value="${p.id}" ${p.id === preset ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
            <button type="button" class="wp-btn" id="save-local-preset">Nur lokal setzen</button>
          </div>
        </div>
      `;
    } else if (page === 'tester') {
      let logs = [];
      if (srv.online) {
        try {
          const rl = await fetch(`${srv.base}/api/team/logs`, { headers: authHeaders(false) });
          if (rl.ok) logs = (await rl.json()).logs || [];
        } catch {}
      }

      body = `
        <div class="wp-cards">
          <div class="wp-card">
            <h3 style="margin-top:0">1. Test <code>POST /v1/analyses</code> (WAV)</h3>
            <input class="wp-inp" id="t1-text" type="text" value="Tasche" placeholder="Soll-Text (Wort oder Satz)" style="margin-bottom:8px">
            <input class="wp-inp" id="t1-file" type="file" accept="audio/*" style="margin-bottom:8px;padding:7px;font-size:12px">
            <button type="button" class="wp-btn green" id="t1-run">Senden (leer = tasche.wav)</button>
            <pre id="t1-out" style="background:#f3e7d0;padding:10px;border-radius:10px;font-size:11.8px;overflow:auto;max-height:200px;margin-top:10px">Bereit.</pre>
          </div>

          <div class="wp-card">
            <h3 style="margin-top:0">2. Test <code>POST /v1/prosody</code> (Ballon-WAV)</h3>
            <select class="wp-inp" id="t2-curve" style="margin-bottom:8px">
              <option value="rise">Frage-Anstieg (rise)</option>
              <option value="fall">Aussage-Abfall (fall)</option>
              <option value="hill">Tonhöhenbogen (hill)</option>
              <option value="flat">Halteton (flat)</option>
            </select>
            <input class="wp-inp" id="t2-file" type="file" accept="audio/*" style="margin-bottom:8px;padding:7px;font-size:12px">
            <button type="button" class="wp-btn green" id="t2-run">Senden (leer = morgen_frage.wav)</button>
            <pre id="t2-out" style="background:#f3e7d0;padding:10px;border-radius:10px;font-size:11.8px;overflow:auto;max-height:200px;margin-top:10px">Bereit.</pre>
          </div>

          <div class="wp-card">
            <h3 style="margin-top:0">3. Test <code>POST /v1/fotomodul</code> (Video)</h3>
            <input class="wp-inp" id="t3-text" type="text" value="Kasse – Gasse" placeholder="Soll-Text" style="margin-bottom:8px">
            <input class="wp-inp" id="t3-file" type="file" accept="video/*" style="margin-bottom:8px;padding:7px;font-size:12px">
            <button type="button" class="wp-btn green" id="t3-run">Senden (leer = kamera.mp4)</button>
            <pre id="t3-out" style="background:#f3e7d0;padding:10px;border-radius:10px;font-size:11.8px;overflow:auto;max-height:200px;margin-top:10px">Bereit.</pre>
          </div>
        </div>

        <div class="wp-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">Live Python-Server-Logs (${logs.length})</h3>
            <button type="button" class="wp-btn light" id="btn-refresh-logs">Aktualisieren</button>
          </div>
          <pre style="background:#16120e;color:#f5ece0;padding:14px;border-radius:14px;font:500 12px/1.45 ui-monospace,Consolas,monospace;max-height:360px;overflow:auto">${
            logs.length
              ? logs.map(l => `[${fmtTime(l.timestamp)}] [${l.level}] (${l.source}) ${esc(l.message)}`).join('\n')
              : 'Noch keine Log-Einträge.'
          }</pre>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="wp-shell">
        <aside class="wp-side">
          <div class="wp-brand">
            <b>PHONIA Server</b>
            <small>Angemeldet als: <code>${esc(sess.loginName)}</code><br>${esc(sess.role)}</small>
          </div>
          <nav class="wp-nav">
            ${menus.map(([id, lbl]) => `<button type="button" class="${page === id ? 'on' : ''}" data-nav="${id}">${esc(lbl)}</button>`).join('')}
          </nav>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <a class="wp-btn gold" href="index.html">Zur Dorf-Oberfläche</a>
            <button type="button" class="wp-btn light" id="wp-logout">Abmelden</button>
          </div>
        </aside>
        <main class="wp-main">
          <div class="wp-top">
            <h1>${esc(menus.find(m => m[0] === page)?.[1] || 'Server-Studio')}</h1>
            <a class="wp-btn light" href="${esc(srv.base)}/index.html?demo" target="_blank">Dorf im Demo-Modus</a>
          </div>
          ${flashMsg ? `<div style="background:${flashErr ? '#9e2c16' : '#2d5e1e'};color:#fff;padding:10px 14px;border-radius:12px;font:800 13.8px Nunito,sans-serif;margin-bottom:12px">${esc(flashMsg)}</div>` : ''}
          ${serverBanner}
          ${body}
        </main>
      </div>
    `;

    flashMsg = '';

    root.querySelectorAll('[data-nav]').forEach(b => {
      b.onclick = () => { page = b.dataset.nav; sess.page = page; localStorage.setItem(SESSION_KEY, JSON.stringify(sess)); draw(); };
    });
    root.querySelector('#wp-logout').onclick = async () => {
      if (srv.base) {
        fetch(`${srv.base}/api/team/logout`, { method: 'POST', headers: authHeaders(false) }).catch(() => {});
      }
      localStorage.removeItem(SESSION_KEY);
      renderLogin();
    };

    root.querySelectorAll('[data-diff]').forEach(b => {
      b.onclick = () => openDiffModal(b.dataset.diff, srv.base);
    });
    root.querySelectorAll('[data-jump]').forEach(b => {
      b.onclick = () => {
        selectedPath = b.dataset.jump;
        page = 'editor';
        sess.page = 'editor';
        localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
        draw();
      };
    });
    const btnGoTester = root.querySelector('#btn-go-tester');
    if (btnGoTester) {
      btnGoTester.onclick = () => {
        page = 'tester';
        sess.page = 'tester';
        localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
        draw();
      };
    }

    const noteForm = root.querySelector('#note-form');
    if (noteForm) {
      noteForm.onsubmit = async e => {
        e.preventDefault();
        const r = await fetch(`${srv.base}/api/team/note`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ area: root.querySelector('#note-area').value, summary: root.querySelector('#note-text').value.trim() })
        });
        if (r.ok) notify('Status-Notiz gespeichert.');
        else notify('Speichern fehlgeschlagen.', true);
      };
    }

    root.querySelectorAll('[data-path]').forEach(b => {
      b.onclick = () => { selectedPath = b.dataset.path; draw(); };
    });

    const btnNewFile = root.querySelector('#btn-new-file');
    if (btnNewFile) {
      btnNewFile.onclick = async () => {
        const p = prompt('Pfad für neue Datei (unter backend/integrations/... oder web/...):', 'backend/integrations/phoneme_analyses/mein_modul.py');
        if (!p) return;
        const r = await fetch(`${srv.base}/api/team/files/write`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ path: p.trim(), content: '# Neue Datei\n', note: 'Neue Datei angelegt' })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok) return notify(res.detail || 'Anlegen fehlgeschlagen.', true);
        selectedPath = p.trim().replace(/^\/+/, '');
        notify(`Datei ${selectedPath} angelegt.`);
      };
    }

    const btnSaveFile = root.querySelector('#btn-save-file');
    if (btnSaveFile) {
      const saveNow = async () => {
        const content = document.getElementById('ed-textarea').value;
        const note = document.getElementById('ed-note').value.trim();
        btnSaveFile.disabled = true;
        btnSaveFile.textContent = 'Speichert...';
        const r = await fetch(`${srv.base}/api/team/files/write`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ path: selectedPath, content, note })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok) {
          btnSaveFile.disabled = false;
          btnSaveFile.textContent = 'Speichern & live schalten';
          alert('Nicht gespeichert:\n' + (res.detail || 'HTTP ' + r.status));
          return;
        }
        notify(`Gespeichert & live: ${selectedPath} (+${res.added} / -${res.removed} Zeilen)${res.reload ? ' · ' + res.reload : ''}`);
      };
      btnSaveFile.onclick = saveNow;
      const ta = document.getElementById('ed-textarea');
      if (ta) {
        ta.onkeydown = e => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            saveNow();
          }
        };
      }
    }

    const upForm = root.querySelector('#up-form');
    if (upForm) {
      upForm.onsubmit = async e => {
        e.preventDefault();
        const f = root.querySelector('#up-file').files?.[0];
        if (!f) return;
        const fd = new FormData();
        fd.append('file', f);
        fd.append('targetDir', root.querySelector('#up-dir').value);
        fd.append('unpackZip', root.querySelector('#up-unpack').checked ? 'true' : 'false');
        fd.append('note', root.querySelector('#up-note').value.trim());
        const r = await fetch(`${srv.base}/api/team/upload`, {
          method: 'POST',
          headers: authHeaders(false),
          body: fd
        });
        const res = await r.json().catch(() => ({}));
        if (r.ok) notify(`Upload erfolgreich: ${res.uploaded?.deployedInto || f.name}`);
        else notify(res.detail || 'Upload fehlgeschlagen.', true);
      };
    }

    async function postSharedConfig(payload, msg) {
      const r = await fetch(`${srv.base}/api/team/config`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload)
      });
      if (!r.ok) return notify('Speichern fehlgeschlagen (HTTP ' + r.status + ').', true);
      resetConfigOverride();
      notify(msg);
    }

    const savePhon = root.querySelector('#save-phon');
    if (savePhon) {
      savePhon.onclick = () => {
        const url = root.querySelector('#m-phon-url').value.trim();
        postSharedConfig({
          area: 'Phoneme (/v1/analyses)',
          summary: url ? `Phonem-Proxy auf ${url} gesetzt` : 'Phonem-Modul direkt auf Server aktiv',
          endpointsPatch: { modules: { phoneme_analyses: { enabled: true, url } } }
        }, 'Phonem-Modul für alle gespeichert.');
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
        }, 'Ballon-/Prosodie-Einstellung gespeichert.');
      };
    }
    const saveFoto = root.querySelector('#save-foto');
    if (saveFoto) {
      saveFoto.onclick = () => {
        const showInVillage = root.querySelector('#m-foto-vis').checked;
        const url = root.querySelector('#m-foto-url').value.trim();
        postSharedConfig({
          area: 'Fotomodul',
          summary: `Fotomodul ${showInVillage ? 'im Dorf sichtbar' : 'ausgeblendet'}` + (url ? ` (${url})` : ''),
          endpointsPatch: { modules: { mouth_fotomodul: { showInVillage, enabled: true, url } } }
        }, 'Fotomodul-Einstellung gespeichert.');
      };
    }
    const saveSharedC = root.querySelector('#c-save-shared');
    if (saveSharedC) {
      saveSharedC.onclick = () => {
        const sg = +root.querySelector('#c-sg').value, g = +root.querySelector('#c-g').value, f = +root.querySelector('#c-f').value;
        const minDbfs = +root.querySelector('#c-mindb').value, maxDbfs = +root.querySelector('#c-maxdb').value;
        const usePhonemeScore = root.querySelector('#c-brp2').checked;
        postSharedConfig({
          area: 'Schwellenwerte',
          summary: `Schwellen (${sg}/${g}/${f}), Mühlrad (${minDbfs}..${maxDbfs} dBFS), Brücke P2=${usePhonemeScore}`,
          configPatch: { scoreLevels: { sehr_gut: sg, gut: g, fast: f }, muehlrad: { minDbfs, maxDbfs }, bruecke: { usePhonemeScore } }
        }, 'Schwellenwerte für das gesamte Team gespeichert.');
      };
    }
    const resetSharedC = root.querySelector('#c-reset-shared');
    if (resetSharedC) {
      resetSharedC.onclick = () => postSharedConfig({ reset: true, area: 'Reset', summary: 'Auf Übergabe-Standard zurückgesetzt' }, 'Standardwerte wiederhergestellt.');
    }
    const saveLocal = root.querySelector('#save-local-preset');
    if (saveLocal) {
      saveLocal.onclick = () => { setMockPreset(root.querySelector('#local-preset').value); notify('Lokaler Browser-Mock aktualisiert.'); };
    }

    const t1 = root.querySelector('#t1-run');
    if (t1) {
      t1.onclick = async () => {
        const out = root.querySelector('#t1-out');
        out.textContent = 'Läuft...';
        const t0 = performance.now();
        try {
          const blob = root.querySelector('#t1-file').files?.[0] || await (await fetch('samples/tasche.wav')).blob();
          const fd = new FormData();
          fd.append('audio', blob, 'test.wav');
          fd.append('request', JSON.stringify({ exerciseId: 'huepfpfad', itemId: 'test', targetType: 'word', targetText: root.querySelector('#t1-text').value, language: 'de' }));
          const r = await fetch(`${srv.base}/v1/analyses`, { method: 'POST', body: fd });
          out.textContent = `HTTP ${r.status} (${Math.round(performance.now() - t0)} ms):\n` + JSON.stringify(await r.json(), null, 2);
        } catch (err) { out.textContent = 'Fehler: ' + err.message; }
      };
    }
    const t2 = root.querySelector('#t2-run');
    if (t2) {
      t2.onclick = async () => {
        const out = root.querySelector('#t2-out');
        out.textContent = 'Läuft...';
        const t0 = performance.now();
        try {
          const blob = root.querySelector('#t2-file').files?.[0] || await (await fetch('samples/morgen_frage.wav')).blob();
          const fd = new FormData();
          fd.append('audio', blob, 'test.wav');
          fd.append('targetText', 'Guten Morgen?');
          fd.append('curve', root.querySelector('#t2-curve').value);
          fd.append('stageId', 'test');
          const r = await fetch(`${srv.base}/v1/prosody`, { method: 'POST', body: fd });
          out.textContent = `HTTP ${r.status} (${Math.round(performance.now() - t0)} ms):\n` + JSON.stringify(await r.json(), null, 2);
        } catch (err) { out.textContent = 'Fehler: ' + err.message; }
      };
    }
    const t3 = root.querySelector('#t3-run');
    if (t3) {
      t3.onclick = async () => {
        const out = root.querySelector('#t3-out');
        out.textContent = 'Video wird verarbeitet...';
        const t0 = performance.now();
        try {
          const blob = root.querySelector('#t3-file').files?.[0] || await (await fetch('signs/kamera.mp4')).blob();
          const fd = new FormData();
          fd.append('video', blob, blob.name || 'kamera.mp4');
          fd.append('targetText', root.querySelector('#t3-text').value);
          fd.append('exerciseId', 'kasse_gasse');
          const r = await fetch(`${srv.base}/v1/fotomodul`, { method: 'POST', body: fd });
          out.textContent = `HTTP ${r.status} (${Math.round(performance.now() - t0)} ms):\n` + JSON.stringify(await r.json(), null, 2);
        } catch (err) { out.textContent = 'Fehler: ' + err.message; }
      };
    }
    const btnLogs = root.querySelector('#btn-refresh-logs');
    if (btnLogs) btnLogs.onclick = () => draw();
  }

  draw();
}

const { serverUrl } = location.hostname.endsWith('.github.io') ? await loadEndpoints() : {};
if (serverUrl) location.replace(`${serverUrl}/team.html`); // the static copy has no login
else try {
  const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  if (saved && saved.token && saved.token.length >= 32) renderStudio(saved);
  else renderLogin();
} catch {
  renderLogin();
}
