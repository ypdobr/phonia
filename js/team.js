// WordPress-style PHONIA Control Center — zero emojis, dignified clinical UI, 1-click Team REST vs Built-in Mechanics switcher,
// High-Contrast / Background-Off toggle, Therapist Tech-Mode toggle, Scoring sliders, and Full-Sentence DGS previewer.
import { loadDGS, relAsset, SENTENCE_CATALOG } from './dgs.js'
import { loadProfile, getAdminConfig, applyContrastMode } from './auswertung.js'

const USER_HASHES = {
  'dda80494ed332919092d3098b262cb55e476edb3f42ae6c6a06e40c796510d25': { role: 'Administrator (Vollzugriff)', start: 'dashboard' },
  'b889c3fd798d89f2df6c3647525215e4904197b1e5dc25bf80a911da38eaddb0': { role: 'Projektleitung UI & Feedback (Vollzugriff)', start: 'dashboard' },
  'f68079c48220d3c3d117d3834d3994bdb42545a6d2ac0cd724dd78af7d6a88a0': { role: 'Phoneme, GOP & Lautstärke (Vollzugriff)', start: 'modules' },
  '559747940e06e72cda4c1936dc2c67135f8732e207a55a840e51c545bd1eb036': { role: 'Tonhöhe, Pitch & Prosodie (Vollzugriff)', start: 'modules' },
  'a6971bbba071ed7359825714108fd84021fd7d428bb6f7ca8e2176198c98340a': { role: 'Tonhöhe, Pitch & Prosodie (Vollzugriff)', start: 'modules' },
  '93a48fa4b035642ef9776878b5274012d2a4b2c765fbbcb04f29a50230b100f6': { role: 'Mundbild & Lippenkinematik (Vollzugriff)', start: 'modules' },
  '6c8396521651c8d96ccd4e4c5acbd8af378fcd2008cd817a2dd158f0526a8b4b': { role: 'Mundbild & Lippenkinematik (Vollzugriff)', start: 'modules' },
  '98926b62d172899f025c696dbd766d0e86464bed6eeafbc0f2e19dfae358dac2': { role: 'Mundbild & Visuelle Fusion (Vollzugriff)', start: 'modules' },
  'c563c2e0a53dc86361597ca60fd19780c6f8dfd1b2377e11dd572a2f4fd5acbd': { role: 'Übungskorpus & Lesebuch (Vollzugriff)', start: 'gui' },
  '0069bef26ac60f2fd5789713202bc0ddc901c87cdd1b0eea54bfdf1a158a0d84': { role: 'Ethik, Studie & Datenschutz (Vollzugriff)', start: 'data' },
  'b9324b7742f1ed611f94717f31ddc643f7ef957de1b9fe4bf29d9290a086094f': { role: 'Ethik, Studie & Datenschutz (Vollzugriff)', start: 'data' },
  'd207b725e83e04e836a0c0590b2dcf4474f4d63242e960ede98f1fd8b3e80094': { role: 'Server & Betrieb (Vollzugriff)', start: 'modules' },
  '37ac6e5186812ec695f9065b6c41789e45b4271800f6db83c23bdf8952ee7828': { role: 'Betreuung & Gebärdensprache (Vollzugriff)', start: 'dgs' },
  '2c0cf589c2e540a4e1a5e6ec8dc590ca67758250f1122f16994969ef1ed0d1a1': { role: 'Betreuung & Gesamtsystem (Vollzugriff)', start: 'dashboard' },
  '114f5db0428d065648d3a37fb96b0eb04f2dbe13890d3f06590f57b012219099': { role: 'PHONIA Team-Zugang (Vollzugriff)', start: 'dashboard' }
};

const root = document.getElementById('admin-root');
const SESSION_KEY = 'phonia.team.session';

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const getApi = k => { try { return localStorage.getItem('phonia.api.' + k) || ''; } catch { return ''; } };
const setApi = (k, v) => {
  try {
    const c = (v || '').trim().replace(/\/+$/, '');
    if (c) localStorage.setItem('phonia.api.' + k, c);
    else localStorage.removeItem('phonia.api.' + k);
  } catch {}
};
const saveCfg = obj => {
  const cur = getAdminConfig();
  const next = Object.assign(cur, obj);
  localStorage.setItem('phonia.admin.cfg', JSON.stringify(next));
  applyContrastMode(next.highContrast);
};

function renderLogin(err = '') {
  root.innerHTML = `
    <div class="wp-login-bg">
      <div class="wp-login-card">
        <div style="text-align:center;margin-bottom:18px">
          <span class="wp-tag own">PHONIA Verwaltung</span>
          <h1 style="font:650 32px/1.1 Fraunces,serif;margin:10px 0 6px">Anmelden</h1>
          <p style="font:700 14px/1.35 Nunito,sans-serif;color:#6c5238;margin:0">Zentraler Zugang für Oberfläche, Barrierefreiheit, Gebärdensprache, Scoring und Backend-Modelle.</p>
        </div>
        <form id="wp-form" style="display:flex;flex-direction:column;gap:12px">
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Benutzername (Vorname oder <code>admin</code>)</label>
            <input class="wp-inp" id="wp-user" type="text" autocomplete="username" placeholder="z. B. admin" required>
          </div>
          <div>
            <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:4px">Passwort</label>
            <input class="wp-inp" id="wp-pass" type="password" autocomplete="current-password" placeholder="Passwort eingeben" required>
          </div>
          ${err ? `<div style="background:#fae0d6;color:#8a2c10;padding:9px 12px;border-radius:10px;font:800 13px Nunito,sans-serif">${err}</div>` : ''}
          <button type="submit" class="btn" style="width:100%;margin-top:4px">Anmelden</button>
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
    if (!hit) return renderLogin('Benutzername oder Passwort stimmt nicht.');
    const sess = { role: hit.role, page: hit.start, userDisplay: u[0].toUpperCase() + u.slice(1) };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    renderAdmin(sess);
  };
}

async function renderAdmin(sess) {
  let page = sess.page || 'dashboard';
  let activeSent = 'laden_intro';
  const dgs = await loadDGS();

  function flash(msg) {
    const n = root.querySelector('#wp-notice');
    if (!n) return;
    n.textContent = msg;
    n.classList.add('on');
    setTimeout(() => n.classList.remove('on'), 3500);
  }

  function draw() {
    const cfg = getAdminConfig();
    const phUrl = getApi('phoneme');
    const prUrl = getApi('prosodie');
    const muUrl = getApi('mundbild');
    const gwUrl = getApi('gateway');
    const prof = loadProfile();

    const menus = [
      ['dashboard', 'Übersicht'],
      ['modules', 'Modelle & Backend'],
      ['scoring', 'Scoring & Schwellen'],
      ['gui', 'Oberfläche & Kontrast'],
      ['dgs', 'Gebärdensprache (Sätze)'],
      ['data', 'Messdaten & Reset']
    ];

    let body = '';
    if (page === 'dashboard') {
      body = `
        <div class="wp-cards">
          <div class="wp-card">
            <span class="wp-tag team">Alle 5 Übungsstationen</span>
            <h3 style="margin-top:8px">Direktstart der Anwendungen</h3>
            <p>Jede Seite verfügt über vollständige Satz-Gebärden (DGS), zuschaltbaren Kontrastmodus (Hintergründe aus) und Auswertung.</p>
            <div style="display:flex;gap:7px;flex-wrap:wrap">
              <a class="wp-btn gold" href="index.html">Dorf</a>
              <a class="wp-btn gold" href="lesebuch.html">Lesebuch</a>
              <a class="wp-btn light" href="laden.html?demo">Laden (Demo)</a>
              <a class="wp-btn light" href="ballon.html?demo">Ballonfahrt (Demo)</a>
              <a class="wp-btn light" href="muehle.html?demo">Mühle (Demo)</a>
              <a class="wp-btn light" href="studio.html?demo">Fotostudio (Demo)</a>
            </div>
          </div>
          <div class="wp-card">
            <span class="wp-tag ${phUrl || gwUrl ? 'team' : 'own'}">Aktive Analyse-Quellen</span>
            <h3 style="margin-top:8px">Welches Modell rechnet aktuell?</h3>
            <div style="font:700 13.5px/1.65 Nunito,sans-serif;margin-bottom:10px">
              • <strong>Lesebuch-Aufnahmen:</strong> <span class="wp-tag team">Team-Paket v0.2.0 (CommonPhone + PanPhon)</span><br>
              • <strong>Laden (Mikrofon):</strong> <span class="wp-tag ${phUrl || gwUrl ? 'team' : 'own'}">${phUrl || gwUrl ? 'Team REST-Server' : 'Eingebaute Browser-Akustik'}</span><br>
              • <strong>Ballon &amp; Mühle:</strong> <span class="wp-tag ${prUrl || gwUrl ? 'team' : 'own'}">${prUrl || gwUrl ? 'Team REST-Server (Praat)' : 'Eingebaute Browser-Mechanik (Pitchy)'}</span><br>
              • <strong>Fotostudio:</strong> <span class="wp-tag ${muUrl || gwUrl ? 'team' : 'own'}">${muUrl || gwUrl ? 'Team REST-Server' : 'Eingebaute Kamera-Mechanik (MediaPipe)'}</span>
            </div>
            <button type="button" class="wp-btn" id="go-mods">Modelle wechseln oder REST-URL eintragen</button>
          </div>
        </div>`;
    } else if (page === 'modules') {
      const modCard = (key, title, who, ownDesc, placeholder, curVal) => `
        <div class="wp-card" data-mcard="${key}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="wp-tag ${curVal ? 'team' : 'own'}">${curVal ? 'Aktiv: Team REST-Modell' : 'Aktiv: Eingebaute Mechanik'}</span>
            <small style="font:800 12px Nunito,sans-serif;color:#7a5c3e">${who}</small>
          </div>
          <h3>${title}</h3>
          <p>${ownDesc}</p>
          <div class="wp-switch-row">
            <button type="button" class="wp-mode-btn ${!curVal ? 'on' : ''}" data-setmode="own" data-k="${key}">Eingebaute Browser-Mechanik</button>
            <button type="button" class="wp-mode-btn ${curVal ? 'on' : ''}" data-setmode="team" data-k="${key}">Team-Modell (REST-URL)</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input class="wp-inp" id="inp-${key}" value="${curVal}" placeholder="${placeholder}" style="flex:1;min-width:200px">
            <button type="button" class="wp-btn green" data-saveurl="${key}">Übernehmen</button>
            <button type="button" class="wp-btn light" data-pingurl="${key}">Verbindung prüfen</button>
          </div>
          <div id="res-${key}" style="font:700 12px/1.35 Nunito,sans-serif;color:#5f462d;margin-top:7px"></div>
        </div>`;

      body = `
        <p style="font:700 14.5px/1.45 Nunito,sans-serif;color:#5e4730;margin:0 0 16px">
          Jedes Modul lässt sich einzeln zwischen der eingebauten Browser-Mechanik und einem externen Team-REST-Server umschalten.
        </p>
        <div class="wp-cards">
          ${modCard('phoneme', '1. Phoneme, GOP & Lautstärke', 'Laden & Lesebuch (/analyse)', 'Eingebaut: Vorberechnete CommonPhone-v0.2.0-Daten mit Vokalcluster-Toleranz im Lesebuch sowie WebAudio-Akustik im Laden.', 'http://localhost:8000', phUrl)}
          ${modCard('prosodie', '2. Tonhöhe (Pitch F0) & Pausen', 'Ballon & Mühle (/prosodie)', 'Eingebaut: Echtzeit-Grundfrequenz (Pitchy) und Pausenerkennung ab 0.38 Sekunden.', 'http://localhost:8001', prUrl)}
          ${modCard('mundbild', '3. Mundbild & Lippenkinematik', 'Fotostudio (/mundbild)', 'Eingebaut: Lokale Lippenvermessung über MediaPipe Face Landmarker im Browser.', 'http://localhost:8002', muUrl)}
          ${modCard('gateway', '4. Zentrales PHONIA-Gateway', 'Alle Module gebündelt', 'Verbindet alle Stationen gleichzeitig mit einem gemeinsamen Python/Docker-Server.', 'http://localhost:8797', gwUrl)}
        </div>`;
    } else if (page === 'scoring') {
      body = `
        <div class="wp-card">
          <h3>Bewertungs-Gewichte und Schwellenwerte (0 bis 100 Punkte)</h3>
          <p>Ähnliche Vokale (z. B. kurzes und langes A) sind gemäß Projekttreffen vom 22.12.2026 bereits zu Clustern zusammengefasst und werden nicht als Fehler abgezogen.</p>
          <div class="wp-slider-row">
            <span>Schwelle „Sicher erkannt“</span>
            <input type="range" min="60" max="95" value="${cfg.passThreshold}" id="sl-pass">
            <strong id="v-pass">${cfg.passThreshold} Pkt</strong>
          </div>
          <div class="wp-slider-row">
            <span>Schwelle „Fast erreicht“</span>
            <input type="range" min="35" max="75" value="${cfg.nearThreshold}" id="sl-near">
            <strong id="v-near">${cfg.nearThreshold} Pkt</strong>
          </div>
          <div class="wp-slider-row">
            <span>Gewicht Lautgenauigkeit</span>
            <input type="range" min="20" max="80" value="${cfg.wLaute}" id="sl-wl">
            <strong id="v-wl">${cfg.wLaute} %</strong>
          </div>
          <div class="wp-slider-row">
            <span>Gewicht Sprechfluss &amp; Pausen</span>
            <input type="range" min="5" max="50" value="${cfg.wFluss}" id="sl-wf">
            <strong id="v-wf">${cfg.wFluss} %</strong>
          </div>
          <button type="button" class="wp-btn green" id="btn-save-scoring">Einstellungen speichern</button>
        </div>`;
    } else if (page === 'gui') {
      body = `
        <div class="wp-card">
          <h3>Barrierefreiheit, Kontrast und Techniker-Ansicht</h3>
          <p>Steuere Hintergrundbilder, hohen Kontrast für Seheinschränkungen, automatische Satz-Gebärden und den Debug-/Therapeuten-Modus.</p>
          <div style="display:grid;gap:13px;max-width:580px">
            <div>
              <label style="font:800 13px Nunito,sans-serif">Haupttitel im Dorf</label>
              <input class="wp-inp" id="gui-title" value="${cfg.villageTitle}">
            </div>
            <div>
              <label style="font:800 13px Nunito,sans-serif">Untertitel im Dorf</label>
              <input class="wp-inp" id="gui-sub" value="${cfg.villageSub}">
            </div>
            <label style="display:flex;align-items:center;gap:10px;font:800 14px Nunito,sans-serif;cursor:pointer">
              <input type="checkbox" id="gui-hc" ${cfg.highContrast ? 'checked' : ''} style="width:18px;height:18px">
              Hoher Kontrast &amp; illustrierte Hintergründe ausblenden (Barrierefreiheit bei Seheinschränkungen)
            </label>
            <label style="display:flex;align-items:center;gap:10px;font:800 14px Nunito,sans-serif;cursor:pointer">
              <input type="checkbox" id="gui-dgs" ${cfg.dgsAuto !== false ? 'checked' : ''} style="width:18px;height:18px">
              Satz-Gebärdensprache (DGS) auf allen Bildschirmen automatisch einblenden
            </label>
            <label style="display:flex;align-items:center;gap:10px;font:800 14px Nunito,sans-serif;cursor:pointer">
              <input type="checkbox" id="gui-tech" ${cfg.techMode ? 'checked' : ''} style="width:18px;height:18px">
              Technik-/Therapeuten-Modus aktivieren (zeigt IPA, Perzentile, Modell-Quelle und JSON)
            </label>
            <button type="button" class="wp-btn green" id="btn-save-gui">Oberfläche speichern</button>
          </div>
        </div>`;
    } else if (page === 'dgs') {
      const sent = SENTENCE_CATALOG[activeSent] || SENTENCE_CATALOG.laden_intro;
      body = `
        <div class="wp-card">
          <h3>Vollständige DGS-Anleitungssätze (${Object.keys(SENTENCE_CATALOG).length} ganze Sätze + ${Object.keys(dgs.videos).length} Einzelvideos)</h3>
          <p>Jede Aufgabe wird als vollständiger zusammenhängender Satz in Deutscher Gebärdensprache (sign.mt / pose-viewer, MIT) dargestellt.</p>
          <div style="display:grid;grid-template-columns:minmax(240px,340px) 1fr;gap:18px;align-items:start">
            <div style="background:#101419;border-radius:18px;overflow:hidden;color:#fff6e6">
              <pose-viewer id="adm-pose" src="${relAsset(sent.pose)}" autoplay loop background="#101419" thickness="2" padding="14px" style="display:block;width:100%;height:280px"></pose-viewer>
              <div style="padding:10px 14px;font:700 13.5px/1.35 Nunito,sans-serif" id="adm-pose-cap">${sent.de}</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;max-height:360px;overflow-y:auto">
              ${Object.entries(SENTENCE_CATALOG).map(([k, s]) => `
                <button type="button" class="wp-btn ${k === activeSent ? '' : 'light'}" data-playsent="${k}" style="text-align:left;line-height:1.3">${s.de}</button>
              `).join('')}
            </div>
          </div>
        </div>`;
    } else if (page === 'data') {
      body = `
        <div class="wp-card">
          <h3>Gespeicherte Versuche und Datenschutz-Reset</h3>
          <p>Lokal gespeicherte Übungsversuche in diesem Browser: <strong>${prof.attempts.length}</strong></p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
            <button type="button" class="wp-btn" id="btn-export">Als JSON exportieren</button>
            <button type="button" class="wp-btn light" id="btn-wipe">Alle lokalen Spielstände löschen</button>
          </div>
          <pre style="background:#23180f;color:#fbead1;padding:12px;border-radius:14px;max-height:280px;overflow:auto;font-size:12px">${JSON.stringify(prof.attempts.slice(0, 5), null, 2)}</pre>
        </div>`;
    }

    root.innerHTML = `
      <div class="wp-shell">
        <aside class="wp-side">
          <div class="wp-brand">
            <b>PHONIA</b>
            <small>Angemeldet: ${sess.userDisplay}<br>${sess.role}</small>
          </div>
          <nav class="wp-nav">
            ${menus.map(([id, lbl]) => `<button type="button" class="${page === id ? 'on' : ''}" data-nav="${id}">${lbl}</button>`).join('')}
          </nav>
          <div style="margin-top:auto;padding-top:12px;display:flex;flex-direction:column;gap:7px">
            <a class="wp-btn gold" href="index.html" style="justify-content:center">Zur Anwendung</a>
            <button type="button" class="wp-btn light" id="wp-logout" style="justify-content:center">Abmelden</button>
          </div>
        </aside>
        <main class="wp-main">
          <div class="wp-top">
            <h1>${menus.find(m => m[0] === page)?.[1] || 'Übersicht'}</h1>
            <a class="wp-btn gold" href="lesebuch.html">Lesebuch öffnen</a>
          </div>
          <div class="wp-notice" id="wp-notice"></div>
          ${body}
        </main>
      </div>
    `;

    root.querySelectorAll('[data-nav]').forEach(b => { b.onclick = () => { page = b.dataset.nav; draw(); }; });
    root.querySelector('#wp-logout').onclick = () => { localStorage.removeItem(SESSION_KEY); renderLogin(); };
    if (root.querySelector('#go-mods')) root.querySelector('#go-mods').onclick = () => { page = 'modules'; draw(); };

    root.querySelectorAll('[data-setmode]').forEach(b => {
      b.onclick = () => {
        const k = b.dataset.k, mode = b.dataset.setmode;
        if (mode === 'own') {
          setApi(k, '');
          draw();
          flash('Eingebaute Browser-Mechanik aktiviert.');
        } else {
          const inp = root.querySelector('#inp-' + k);
          if (inp && !inp.value.trim()) inp.value = k === 'phoneme' ? 'http://localhost:8000' : k === 'prosodie' ? 'http://localhost:8001' : k === 'mundbild' ? 'http://localhost:8002' : 'http://localhost:8797';
          setApi(k, inp.value);
          draw();
          flash('Team-REST-Server aktiviert.');
        }
      };
    });
    root.querySelectorAll('[data-saveurl]').forEach(b => {
      b.onclick = () => {
        const k = b.dataset.saveurl;
        const val = root.querySelector('#inp-' + k).value;
        setApi(k, val);
        draw();
        flash(val.trim() ? `Team-Modell (${val.trim()}) gespeichert.` : 'Auf eingebaute Mechanik zurückgesetzt.');
      };
    });
    root.querySelectorAll('[data-pingurl]').forEach(b => {
      b.onclick = async () => {
        const k = b.dataset.pingurl;
        const val = root.querySelector('#inp-' + k).value.trim().replace(/\/+$/, '');
        const out = root.querySelector('#res-' + k);
        if (!val) { out.textContent = 'Eingebaute Browser-Mechanik ist aktiv.'; return; }
        out.textContent = 'Prüfe Erreichbarkeit …';
        try {
          const r = await fetch(val + (k === 'gateway' ? 'api/health' : '/health'));
          out.textContent = r.ok ? `Verbunden (HTTP ${r.status}): ${await r.text()}` : `Antwort HTTP ${r.status}`;
        } catch (e) {
          out.textContent = `Server unter ${val} antwortet aktuell nicht (${e.message}). Solange er ausgeschaltet ist, greift automatisch der Browser-Fallback.`;
        }
      };
    });

    for (const [sl, vl, sfx] of [['sl-pass', 'v-pass', ' Pkt'], ['sl-near', 'v-near', ' Pkt'], ['sl-wl', 'v-wl', ' %'], ['sl-wf', 'v-wf', ' %']]) {
      const el = root.querySelector('#' + sl);
      if (el) el.oninput = () => { root.querySelector('#' + vl).textContent = el.value + sfx; };
    }
    if (root.querySelector('#btn-save-scoring')) {
      root.querySelector('#btn-save-scoring').onclick = () => {
        saveCfg({
          passThreshold: +root.querySelector('#sl-pass').value,
          nearThreshold: +root.querySelector('#sl-near').value,
          wLaute: +root.querySelector('#sl-wl').value,
          wFluss: +root.querySelector('#sl-wf').value
        });
        flash('Bewertungsregeln gespeichert.');
      };
    }

    if (root.querySelector('#btn-save-gui')) {
      root.querySelector('#btn-save-gui').onclick = () => {
        saveCfg({
          villageTitle: root.querySelector('#gui-title').value.trim() || 'PHONIA',
          villageSub: root.querySelector('#gui-sub').value.trim() || 'Wohin möchtest du?',
          highContrast: root.querySelector('#gui-hc').checked,
          dgsAuto: root.querySelector('#gui-dgs').checked,
          techMode: root.querySelector('#gui-tech').checked
        });
        flash('Oberflächen- und Barrierefreiheits-Einstellungen gespeichert.');
      };
    }

    root.querySelectorAll('[data-playsent]').forEach(b => {
      b.onclick = () => {
        activeSent = b.dataset.playsent;
        draw();
      };
    });

    if (root.querySelector('#btn-export')) {
      root.querySelector('#btn-export').onclick = () => {
        const blob = new Blob([JSON.stringify(prof, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'phonia_auswertungen.json';
        a.click();
      };
    }
    if (root.querySelector('#btn-wipe')) {
      root.querySelector('#btn-wipe').onclick = () => {
        localStorage.removeItem('phonia.profil.v7');
        localStorage.removeItem('phonia.lichter');
        localStorage.removeItem('phonia.gezeigt');
        draw();
        flash('Alle lokalen Spielstände wurden gelöscht.');
      };
    }
  }

  draw();
}

const saved = (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } })();
if (saved && saved.role) renderAdmin(saved);
else renderLogin();
