// PHONIA Team & Configuration Portal (Stand 30.12.2026 — aligned with PHONIA_Frontend_Uebergabe.md Sections 5, 11, 12).
// Zero emojis, zero personal names in code (salted SHA-256 verification).
import { loadDGS, relAsset } from './dgs.js';
import { loadPhoniaConfig, saveConfigOverride, resetConfigOverride, MOCK_PRESETS, getMockPreset, setMockPreset, getAttemptHistory } from './phonia_core.js';

const USER_HASHES = {
  'dda80494ed332919092d3098b262cb55e476edb3f42ae6c6a06e40c796510d25': { role: 'Administrator', start: 'dashboard' },
  'b889c3fd798d89f2df6c3647525215e4904197b1e5dc25bf80a911da38eaddb0': { role: 'Frontend & Visuelles Feedback', start: 'dashboard' },
  'f68079c48220d3c3d117d3834d3994bdb42545a6d2ac0cd724dd78af7d6a88a0': { role: 'Phonemerkennung & Analyse-Backend', start: 'backend' },
  '559747940e06e72cda4c1936dc2c67135f8732e207a55a840e51c545bd1eb036': { role: 'Tonhöhe & Prosodie', start: 'backend' },
  'a6971bbba071ed7359825714108fd84021fd7d428bb6f7ca8e2176198c98340a': { role: 'Tonhöhe & Prosodie', start: 'backend' },
  '93a48fa4b035642ef9776878b5274012d2a4b2c765fbbcb04f29a50230b100f6': { role: 'Mundkinematik', start: 'dashboard' },
  '6c8396521651c8d96ccd4e4c5acbd8af378fcd2008cd817a2dd158f0526a8b4b': { role: 'Mundkinematik', start: 'dashboard' },
  '98926b62d172899f025c696dbd766d0e86464bed6eeafbc0f2e19dfae358dac2': { role: 'Mundkinematik', start: 'dashboard' },
  'c563c2e0a53dc86361597ca60fd19780c6f8dfd1b2377e11dd572a2f4fd5acbd': { role: 'Übungskorpus', start: 'config' },
  '0069bef26ac60f2fd5789713202bc0ddc901c87cdd1b0eea54bfdf1a158a0d84': { role: 'Rekrutierung & Studie', start: 'attempts' },
  'b9324b7742f1ed611f94717f31ddc643f7ef957de1b9fe4bf29d9290a086094f': { role: 'Rekrutierung & Studie', start: 'attempts' },
  'd207b725e83e04e836a0c0590b2dcf4474f4d63202e960ede98f1fd8b3e80094': { role: 'Rekrutierung & Betrieb', start: 'dashboard' },
  '37ac6e5186812ec695f9065b6c41789e45b4271800f6db83c23bdf8952ee7828': { role: 'Betreuung & Gebärdensprache', start: 'dgs' },
  '2c0cf589c2e540a4e1a5e6ec8dc590ca67758250f1122f16994969ef1ed0d1a1': { role: 'Projektleitung & Betreuung', start: 'dashboard' },
  '114f5db0428d065648d3a37fb96b0eb04f2dbe13890d3f06590f57b012219099': { role: 'PHONIA Team', start: 'dashboard' }
};

const root = document.getElementById('admin-root');
const SESSION_KEY = 'phonia.team.session';

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function renderLogin(err = '') {
  root.innerHTML = `
    <div class="wp-login-bg">
      <div class="wp-login-card">
        <div style="text-align:center;margin-bottom:18px">
          <span class="wp-tag own">PHONIA Team-Portal</span>
          <h1 style="font:650 30px/1.1 Fraunces,serif;margin:10px 0 6px">Anmelden</h1>
          <p style="font:700 14px/1.35 Nunito,sans-serif;color:#6c5238;margin:0">Zentrale Konfiguration der fünf Dorf-Übungen, Mock-Szenarien und Backend-Schnittstelle (Stand 30.12.2026).</p>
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
  let activeVid = 'laden';
  const dgs = await loadDGS();

  async function draw() {
    const cfg = await loadPhoniaConfig();
    const preset = getMockPreset();
    const attempts = getAttemptHistory();

    const menus = [
      ['dashboard', '1. Fünf Übungen'],
      ['backend', '2. Backend & Mock (Abschn. 5)'],
      ['config', '3. Schwellen & Parameter (Abschn. 11)'],
      ['dgs', '4. Gebärdenvideos (signVideoUrl)'],
      ['attempts', '5. AttemptResult-Protokoll']
    ];

    let body = '';
    if (page === 'dashboard') {
      const cards = [
        ['1. Mühlrad (leicht)', 'Lautstärke im Zielring · 4 Zustände (auch Graustufen) · 3 s füllen Mehlsack', 'muehle.html', 'Live im Browser'],
        ['2. Brücke bauen (leicht)', 'Laute halten mit Biber im Bauhelm · Phase 1 Dauer, Phase 2 Lautnähe', 'bruecke.html', cfg.bruecke.usePhonemeScore ? 'Phase 2 aktiv' : 'Phase 1 aktiv'],
        ['3. Ballonfahrt (leicht)', 'Tonhöhe in Halbtönen steuert Ballon in Bahn · unabhängig von Lautstärke', 'ballon.html', 'Live im Browser'],
        ['4. Hüpfpfad (mittel)', '10 Wörter über Steine im Sumpf · Frosch · ehrliche 10er-Zusammenfassung', 'huepfpfad.html', cfg.useMock ? 'Mock: ' + preset : 'POST /v1/analyses'],
        ['5. Satz-Puzzle (schwer)', '12 Puzzleteile auf Holztisch · max. 1 Wort markiert · Erreichtes bleibt', 'satzpuzzle.html', cfg.useMock ? 'Mock: ' + preset : 'POST /v1/analyses']
      ];
      body = `
        <div class="wp-cards">
          ${cards.map(([t, desc, href, tag]) => `
            <div class="wp-card">
              <span class="wp-tag team">${tag}</span>
              <h3 style="margin-top:8px">${t}</h3>
              <p>${desc}</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <a class="wp-btn" href="${href}">Öffnen</a>
                <a class="wp-btn light" href="${href}?demo">Mit Beispielstimme</a>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (page === 'backend') {
      body = `
        <div class="wp-card" style="margin-bottom:16px">
          <h3>Schnittstelle zum Analyse-Backend (Abschnitt 5: <code>POST /v1/analyses</code>)</h3>
          <p>Alle Übungen mit Spracherkennung (Hüpfpfad, Satz-Puzzle, Brücke Phase 2) rufen ausschließlich <code>AnalysisClient.analyze(audio, request)</code> mit Mono-WAV (16 kHz, 16 Bit) auf.</p>
          <label style="display:flex;align-items:center;gap:8px;font:800 14px Nunito,sans-serif;margin:10px 0">
            <input type="checkbox" id="adm-mock" ${cfg.useMock ? 'checked' : ''}>
            Mock-Modus aktiv (ausschalten für echtes <code>POST /v1/analyses</code>)
          </label>
          <label style="display:block;font:800 13.5px Nunito,sans-serif;margin-bottom:10px">
            Mock-Szenario (alle 10 Pflichtfälle aus Abschnitt 5 testbar):
            <select class="wp-inp" id="adm-preset" style="margin-top:4px">
              ${MOCK_PRESETS.map(p => `<option value="${p.id}" ${p.id === preset ? 'selected' : ''}>${p.label}</option>`).join('')}
            </select>
          </label>
          <label style="display:block;font:800 13.5px Nunito,sans-serif;margin-bottom:12px">
            Backend-Basisadresse (z. B. <code>http://localhost:8797</code> für lokalen FastAPI + CommonPhone Server):
            <input class="wp-inp" id="adm-url" type="url" value="${cfg.backendUrl || ''}" placeholder="http://localhost:8797" style="margin-top:4px">
          </label>
          <button type="button" class="wp-btn green" id="adm-save-be">Speichern</button>
        </div>
      `;
    } else if (page === 'config') {
      const effMin = cfg.muehlrad.minDbfs ?? cfg.muehlrad.defaultMinDbfs;
      const effMax = cfg.muehlrad.maxDbfs ?? cfg.muehlrad.defaultMaxDbfs;
      body = `
        <div class="wp-card">
          <h3>Zentrale Konfiguration (Abschnitt 11)</h3>
          <p>Änderungen gelten sofort in allen fünf Übungen ohne Codeänderung.</p>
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
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>minDbfs</code> (${cfg.muehlrad.minDbfs === null ? 'offen -> Startwert' : 'kalibriert'})
                <input class="wp-inp" type="number" step="1" id="c-mindb" value="${effMin}">
              </label>
              <label style="display:block;font:800 13px Nunito,sans-serif;margin-bottom:8px">Mühlrad <code>maxDbfs</code> (${cfg.muehlrad.maxDbfs === null ? 'offen -> Startwert' : 'kalibriert'})
                <input class="wp-inp" type="number" step="1" id="c-maxdb" value="${effMax}">
              </label>
              <label style="display:flex;align-items:center;gap:8px;font:800 13.5px Nunito,sans-serif;margin-top:16px">
                <input type="checkbox" id="c-brp2" ${cfg.bruecke.usePhonemeScore ? 'checked' : ''}>
                Brücke Phase 2 (Phonem-Score) einschalten
              </label>
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="wp-btn green" id="c-save">Konfiguration speichern</button>
            <button type="button" class="wp-btn light" id="c-reset">Auf Übergabe-Standard zurücksetzen</button>
          </div>
        </div>
      `;
    } else if (page === 'dgs') {
      const info = dgs.videos[activeVid] || dgs.videos.laden;
      body = `
        <div class="wp-card">
          <h3>Optionale DGS-Gebärdenvideos (<code>signVideoUrl</code>, Abschnitt 3.2)</h3>
          <p>${Object.keys(dgs.videos).length} lokale Referenzvideos aus SignDict.org stehen für <code>signVideoUrl</code> bereit. Fehlt ein Video, bleibt in der Oberfläche keine Lücke.</p>
          <div style="display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:16px;align-items:start">
            <div style="background:#1c140e;border-radius:16px;overflow:hidden;color:#fff8ec">
              <video src="${relAsset(info.file)}" autoplay loop muted playsinline style="width:100%;display:block;aspect-ratio:4/3;object-fit:cover"></video>
              <div style="padding:10px 12px;font:700 13px Nunito,sans-serif">
                <strong>${info.word}</strong> · <code>/${relAsset(info.file)}</code><br>
                <small>SignDict #${info.id} (${info.license})</small>
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${Object.entries(dgs.videos).map(([k, v]) => `<button type="button" class="wp-btn ${k === activeVid ? '' : 'light'}" data-vid="${k}" style="padding:6px 11px;font-size:12.5px">${v.word}</button>`).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (page === 'attempts') {
      body = `
        <div class="wp-card">
          <h3>Gesammelte <code>AttemptResult</code>-Objekte (Abschnitt 11, ${attempts.length})</h3>
          <pre style="background:#f3e7d0;padding:14px;border-radius:14px;overflow-x:auto;max-height:420px;font-size:12.5px">${JSON.stringify(attempts, null, 2)}</pre>
          <button type="button" class="wp-btn light" id="att-clear">Protokoll leeren</button>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="wp-shell">
        <aside class="wp-side">
          <div class="wp-brand">
            <b>PHONIA</b>
            <small>${sess.userDisplay} · ${sess.role}</small>
          </div>
          <nav class="wp-nav">
            ${menus.map(([id, lbl]) => `<button type="button" class="${page === id ? 'on' : ''}" data-nav="${id}">${lbl}</button>`).join('')}
          </nav>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <a class="wp-btn gold" href="index.html">Zum Dorf</a>
            <button type="button" class="wp-btn light" id="wp-logout">Abmelden</button>
          </div>
        </aside>
        <main class="wp-main">
          <div class="wp-top">
            <h1>${menus.find(m => m[0] === page)?.[1] || 'Übersicht'}</h1>
            <a class="wp-btn light" href="index.html?demo">Demo-Modus öffnen</a>
          </div>
          <div class="wp-notice" id="wp-notice">Gespeichert.</div>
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
    const saveBe = root.querySelector('#adm-save-be');
    if (saveBe) {
      saveBe.onclick = () => {
        setMockPreset(root.querySelector('#adm-preset').value);
        saveConfigOverride({
          useMock: root.querySelector('#adm-mock').checked,
          backendUrl: root.querySelector('#adm-url').value.trim() || null
        });
        draw();
      };
    }
    const saveC = root.querySelector('#c-save');
    if (saveC) {
      saveC.onclick = () => {
        saveConfigOverride({
          scoreLevels: {
            sehr_gut: +root.querySelector('#c-sg').value,
            gut: +root.querySelector('#c-g').value,
            fast: +root.querySelector('#c-f').value
          },
          muehlrad: {
            minDbfs: +root.querySelector('#c-mindb').value,
            maxDbfs: +root.querySelector('#c-maxdb').value
          },
          bruecke: {
            usePhonemeScore: root.querySelector('#c-brp2').checked
          }
        });
        draw();
      };
    }
    const resC = root.querySelector('#c-reset');
    if (resC) {
      resC.onclick = () => { resetConfigOverride(); setMockPreset('auto'); draw(); };
    }
    root.querySelectorAll('[data-vid]').forEach(b => {
      b.onclick = () => { activeVid = b.dataset.vid; draw(); };
    });
    const clr = root.querySelector('#att-clear');
    if (clr) {
      clr.onclick = () => { localStorage.removeItem('phonia.attempts.v1'); draw(); };
    }
  }

  draw();
}

try {
  const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  if (saved && saved.role) renderAdmin(saved);
  else renderLogin();
} catch {
  renderLogin();
}
