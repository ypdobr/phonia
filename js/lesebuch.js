// Das Lesebuch: Reading-Progress-inspired passage & phoneme scoring with village backdrop ("aus einem Guss"),
// vowel-length clustering (22.12.2026 protocol: long/short vowels grouped, not false errors), WaveSurfer regions, and zero emojis.
import WaveSurfer from '../vendor/wavesurfer/wavesurfer.esm.js'
import RegionsPlugin from '../vendor/wavesurfer/regions.esm.js'
import { Voice } from './voice.js'
import { serverOnline } from './server.js'
import { add } from './licht.js'
import { loadDGS, glossCardHTML } from './dgs.js'
import { mountVillageHUD, recordAttempt, loadProfile, saveProfile, buildBewertung, getAdminConfig } from './auswertung.js'

const CHAPTERS = [
  {
    id: 'baeckerei',
    label: '1 · Bäckerei und Pausen',
    title: 'Einkauf in der Bäckerei (Stufe 3)',
    sub: 'Lies den Satz mit ruhigen Pausen vor. Achte auf ch, sch, ö und klare Wortgrenzen.',
    text: 'Ich möchte noch frische Brötchen und ein Buch kaufen.',
    house: 'muehle.html',
    houseName: 'In der Mühle üben',
    takes: [
      { key: 'muehle_brot', label: 'Aufnahme 1: Ruhig mit Pausen' },
      { key: 'muehle_brot_ohne', label: 'Aufnahme 2: Ohne Pausen durchgesprochen' },
      { key: 'muehle_brot_schnell', label: 'Aufnahme 3: Zu schnelles Tempo' }
    ]
  },
  {
    id: 'platz',
    label: '2 · Höfliche Frage',
    title: 'Im Wartezimmer nachfragen (Stufe 3)',
    sub: 'Stelle die Ja-Nein-Frage ruhig mit kurzer Pause nach der Anrede und steigender Melodie am Ende.',
    text: 'Entschuldigung, ist dieser Platz frei?',
    house: 'ballon.html',
    houseName: 'In der Ballonfahrt üben',
    takes: [
      { key: 'muehle_platz', label: 'Aufnahme: Höfliche Frage (+2.8 Halbtöne)' }
    ]
  },
  {
    id: 'melodie',
    label: '3 · Frage und Aussage',
    title: 'Satzmelodie steuern (Stufe 2)',
    sub: 'Derselbe Satz einmal als Rückfrage (steigend) und einmal als ruhige Aussage (fallend).',
    text: 'Du kommst morgen?',
    house: 'ballon.html',
    houseName: 'In der Ballonfahrt üben',
    takes: [
      { key: 'morgen_frage', label: 'Aufnahme 1: Als Frage (+3.4 Halbtöne)', text: 'Du kommst morgen?' },
      { key: 'morgen_aussage', label: 'Aufnahme 2: Als Aussage (-3.1 Halbtöne)', text: 'Du kommst morgen.' }
    ]
  },
  {
    id: 'kaskade',
    label: '4 · Laut-Kontraste',
    title: 'Minimalpaare und Lippenrundung (Stufe 2)',
    sub: 'Vergleiche sichere Treffer mit konkreten Laut-Abweichungen (s gegen sch sowie ö gegen e).',
    text: 'Tasche',
    house: 'laden.html',
    houseName: 'Im Laden üben',
    takes: [
      { key: 'tasche', label: 'Tasche: Sicher gesprochen (/ʃ/)', text: 'Tasche', house: 'laden.html', houseName: 'Im Laden üben' },
      { key: 'tasche_als_tasse', label: 'Tasche: Als Tasse gesprochen (/s/ statt /ʃ/)', text: 'Tasche', house: 'laden.html', houseName: 'Im Laden üben' },
      { key: 'studio_loesen', label: 'lösen: Gerundetes /øː/', text: 'lösen', house: 'studio.html', houseName: 'Im Fotostudio üben' },
      { key: 'loesen_als_lesen', label: 'lösen: Ungerundet als lesen (/eː/ statt /øː/)', text: 'lösen', house: 'studio.html', houseName: 'Im Fotostudio üben' },
      { key: 'studio_tuer', label: 'Tür: Gerundetes /yː/', text: 'Tür', house: 'studio.html', houseName: 'Im Fotostudio üben' },
      { key: 'tuer_als_tier', label: 'Tür: Ungerundet als Tier (/iː/ statt /yː/)', text: 'Tür', house: 'studio.html', houseName: 'Im Fotostudio üben' }
    ]
  }
];

const FEATURE_TIPS = {
  round: 'Lippen deutlich nach vorn runden (wie bei ö oder ü).',
  voi: 'Stimmlippen früh mitschwingen lassen (weicher Stimmton im Kehlkopf).',
  ant: 'Zungenspitze leicht hinter den Zahndamm zurückziehen (wie bei sch).',
  cor: 'Zungenblatt vorn am Zahndamm ausrichten.',
  back: 'Zungenrücken weiter nach vorn verlagern.',
  hi: 'Zunge etwas höher zum Gaumen heben.',
  lo: 'Kiefer beim Vokal etwas weiter öffnen.',
  cont: 'Luftstrom ruhig fließen lassen statt abrupt zu verschließen.',
  long: 'Den Vokal etwas ruhiger halten.'
};

// 22.12.2026 Protocol requirement (Prof. Goetze): group similar phonemes (such as long/short vowels a/aː, eː/ɛ, iː/ɪ, oː/ɔ, uː/ʊ, øː/œ, yː/ʏ and r/ɐ) so they are never counted as false errors.
const PHONEME_CLUSTERS = [
  new Set(['a', 'aː', 'ɐ']),
  new Set(['e', 'eː', 'ɛ', 'ɛː', 'ə']),
  new Set(['i', 'iː', 'ɪ']),
  new Set(['o', 'oː', 'ɔ']),
  new Set(['u', 'uː', 'ʊ']),
  new Set(['ø', 'øː', 'œ']),
  new Set(['y', 'yː', 'ʏ']),
  new Set(['r', 'ʁ', 'ɐ']),
  new Set(['s', 'z']),
  new Set(['g', 'ɡ'])
];

function isSameCluster(a, b) {
  if (!a || !b) return false;
  const x = String(a).trim(), y = String(b).trim();
  if (x === y) return true;
  return PHONEME_CLUSTERS.some(c => c.has(x) && c.has(y));
}

const $ = s => document.querySelector(s);
const hudProm = mountVillageHUD('lesebuch');
const [CACHE, DGS] = await Promise.all([
  fetch('js/uebergabe_cache.json').then(r => r.json()),
  loadDGS()
]);

let chapIdx = 0, takeIdx = 0, currentAnalysis = null, selectedWordNr = 1, activeFilter = null, playbackRate = 1.0;
let ws = null, wsRegions = null, voice = null, recording = false;

function getGatewayBase() {
  try { return (localStorage.getItem('phonia.api.phoneme') || localStorage.getItem('phonia.api.gateway') || '').trim().replace(/\/+$/, ''); } catch { return ''; }
}

function classifyAnalysis(res, targetText) {
  const tokens = (targetText || res.text || '').trim().split(/\s+/).filter(Boolean);
  const wordsRaw = res.aussprache?.woerter || [];
  const abwRaw = res.aussprache?.abweichungen || [];
  const gopLaute = res.gop?.laute || [];
  const pausen = res.pausen?.pausen || [];

  const counts = { sicher: 0, variante: 0, fokus: 0, ausgelassen: 0, zusatz: 0 };
  const featPenalties = { voi: [], round: [], place: [] };

  const words = tokens.map((tok, idx) => {
    const nr = idx + 1;
    const w = wordsRaw.find(x => x.wort_nr === nr) || { wort_nr: nr, wort: tok.replace(/[.,!?]/g, ''), soll: '', erkannt: '', start_s: null, ende_s: null };
    const wAbw = abwRaw.filter(a => a.wort_nr === nr);
    const wGop = gopLaute.filter(g => g.wort_nr === nr);

    const isBenign = a => Boolean(a.hinweis) || (a.art === 'ersetzt' && isSameCluster(a.soll, a.ist));
    const realSubs = wAbw.filter(a => a.art === 'ersetzt' && !isBenign(a));
    const realMiss = wAbw.filter(a => a.art === 'fehlt' && !isBenign(a));
    const realExtra = wAbw.filter(a => a.art === 'zusätzlich' && !isBenign(a));
    const variants = wAbw.filter(isBenign);

    for (const a of realSubs) {
      for (const mf of (a.merkmale_falsch || [])) {
        if (mf.merkmal === 'voi') featPenalties.voi.push(a.schweregrad ?? 0.35);
        else if (mf.merkmal === 'round') featPenalties.round.push(a.schweregrad ?? 0.35);
        else if (['ant', 'back', 'cor', 'hi', 'lo'].includes(mf.merkmal)) featPenalties.place.push(a.schweregrad ?? 0.35);
      }
    }

    counts.zusatz += realExtra.length;
    const sollCount = Math.max(1, (w.soll || '').split(/\s+/).filter(Boolean).length);
    let cat = 'sicher';
    if (realMiss.length >= Math.ceil(sollCount * 0.6) && !(w.erkannt || '').trim()) {
      cat = 'ausgelassen';
      counts.ausgelassen++;
    } else if (realSubs.length || realMiss.length) {
      cat = 'fokus';
      counts.fokus++;
    } else if (variants.length) {
      cat = 'variante';
      counts.variante++;
    } else {
      counts.sicher++;
    }

    let hint = 'Alle Laute dieses Wortes wurden verständlich gesprochen.';
    let targetHouse = null;
    let dgsSentence = 'laden_gut';
    const primaryAbw = realSubs[0] || realMiss[0];
    if (primaryAbw) {
      const mf = (primaryAbw.merkmale_falsch || []).find(m => FEATURE_TIPS[m.merkmal]) || (primaryAbw.merkmale_falsch || [])[0];
      if (mf && FEATURE_TIPS[mf.merkmal]) {
        hint = `Laut [${primaryAbw.soll}] klang wie [${primaryAbw.ist || '–'}]: ${FEATURE_TIPS[mf.merkmal]}`;
        if (mf.merkmal === 'round') {
          targetHouse = ['studio.html', 'Lippenrundung im Fotostudio üben'];
          dgsSentence = 'studio_rund';
        } else {
          targetHouse = ['laden.html', 'Lautkontrast im Laden üben'];
          dgsSentence = 'laden_nochmal';
        }
      } else if (primaryAbw.art === 'fehlt') {
        hint = `Der Laut [${primaryAbw.soll}] war kaum hörbar. Sprich die Silbe ruhig zu Ende.`;
        targetHouse = ['laden.html', 'Im Laden üben'];
        dgsSentence = 'laden_nochmal';
      } else {
        hint = `Laut [${primaryAbw.soll}] klang näher an [${primaryAbw.ist}].`;
        targetHouse = ['laden.html', 'Im Laden üben'];
        dgsSentence = 'laden_nochmal';
      }
    } else if (variants[0]) {
      hint = variants[0].hinweis
        ? `Natürliche Aussprachevariante (${variants[0].hinweis}). Gilt als richtig.`
        : `Ähnlicher Vokalcluster ([${variants[0].soll}] / [${variants[0].ist}]). Gilt als richtig.`;
    }

    const gopScores = wGop.map(g => {
      const isVar = variants.some(v => v.soll === g.soll);
      if (isVar) return 94;
      if (typeof g.perzentil_ref === 'number') return Math.min(100, Math.round(48 + g.perzentil_ref * 0.62));
      return Math.round((g.p_soll ?? 0.82) * 100);
    });
    const wordScore = gopScores.length
      ? Math.round(gopScores.reduce((a, b) => a + b, 0) / gopScores.length)
      : (cat === 'sicher' ? 95 : cat === 'variante' ? 91 : cat === 'fokus' ? 54 : 25);

    const pauseAfter = pausen.find(p => p.nach_wort_nr === nr || (w.ende_s && Math.abs(p.start_s - w.ende_s) < 0.28));

    return {
      nr,
      display: tok,
      clean: tok.replace(/[.,!?;:„“"]/g, ''),
      cat,
      wordScore,
      focusPhoneme: primaryAbw ? primaryAbw.soll : null,
      soll: w.soll || '–',
      erkannt: w.erkannt || '–',
      start_s: w.start_s,
      ende_s: w.ende_s,
      gop: wGop,
      abw: wAbw,
      variants,
      hint,
      targetHouse,
      dgsSentence,
      pauseAfter
    };
  });

  const totalSollLaute = Math.max(1, gopLaute.length || words.length * 3);
  const realErrorWeight = abwRaw
    .filter(a => !a.hinweis && a.art !== 'zusätzlich' && !(a.art === 'ersetzt' && isSameCluster(a.soll, a.ist)))
    .reduce((s, a) => s + Math.min(1, a.schweregrad ?? 0.65), 0);
  const accuracyPct = Math.max(15, Math.min(100, Math.round(100 * (1 - realErrorWeight / totalSollLaute))));

  const tempo = res.tempo || {};
  const wpm = Math.round(tempo.woerter_je_minute || (tokens.length / Math.max(0.5, res.dauer_s || 2)) * 60);
  const sylRate = +(tempo.artikulationsrate_silben_je_s || tempo.sprechrate_silben_je_s || 3.8).toFixed(1);
  const f0 = res.prosodie_f0 || {};
  const db = res.lautstaerke?.gesamt?.sprechpegel;

  const axScore = arr => arr.length ? Math.max(28, Math.round(100 - (arr.reduce((a, b) => a + b, 0) / arr.length) * 85)) : Math.min(97, accuracyPct + 4);
  const flowScore = sylRate > 6.6 ? 56 : (tokens.length >= 6 && !pausen.length ? 64 : 93);
  const wantQ = (targetText || '').trim().endsWith('?');
  const melScore = f0.endbewegung_st == null ? 84 : (wantQ ? (f0.endbewegung_st >= 1.8 ? 94 : 55) : (f0.endbewegung_st <= 1.2 ? 92 : 66));
  const lvlScore = typeof db === 'number' ? (db > -38 && db < -6 ? 92 : 66) : 86;

  const vector = {
    voi: axScore(featPenalties.voi),
    round: axScore(featPenalties.round),
    place: axScore(featPenalties.place),
    flow: flowScore,
    melody: melScore,
    level: lvlScore
  };

  const cfg = getAdminConfig();
  const wSum = (cfg.wLaute || 50) + (cfg.wFluss || 25) + 15 + 10;
  const totalScore = Math.round((accuracyPct * (cfg.wLaute || 50) + flowScore * (cfg.wFluss || 25) + melScore * 15 + lvlScore * 10) / wSum);
  return { words, counts, pausen, accuracyPct, wpm, sylRate, f0, db, vector, totalScore };
}

function initWave(url, parsed) {
  if (ws) { try { ws.destroy(); } catch {} ws = null; }
  wsRegions = RegionsPlugin.create();
  ws = WaveSurfer.create({
    container: '#book-wave',
    url,
    height: 58,
    waveColor: '#bfa27a',
    progressColor: '#b5573a',
    cursorColor: '#3a2a1c',
    barWidth: 2,
    barGap: 1,
    barRadius: 2,
    plugins: [wsRegions]
  });
  ws.on('ready', () => {
    ws.setPlaybackRate(playbackRate);
    for (const w of parsed.words) {
      if (typeof w.start_s === 'number' && typeof w.ende_s === 'number' && w.ende_s > w.start_s) {
        const col = w.cat === 'fokus' ? 'rgba(181,87,58,.24)' : w.cat === 'variante' ? 'rgba(215,154,43,.18)' : 'rgba(95,115,71,.16)';
        wsRegions.addRegion({ start: Math.max(0, w.start_s - 0.02), end: w.ende_s + 0.03, color: col, drag: false, resize: false });
      }
    }
  });
  ws.on('play', () => { $('#btn-play').textContent = 'Pause'; });
  ws.on('pause', () => { $('#btn-play').textContent = 'Abspielen'; });
  ws.on('finish', () => { $('#btn-play').textContent = 'Abspielen'; });
}

function renderInspector(parsed, chap, take) {
  const w = parsed.words.find(x => x.nr === selectedWordNr) || parsed.words[0];
  if (!w) return;
  const cfg = getAdminConfig();
  const cleanLower = w.clean.toLowerCase();
  const hasSign = Boolean(DGS.fsw[cleanLower]);
  const [hUrl, hLabel] = w.targetHouse || [take.house || chap.house, take.houseName || chap.houseName];
  const relHouse = hUrl.replace(/^\/+/, '');
  const q = location.search.includes('demo') ? '?demo' : '';

  const tiles = w.gop.length
    ? w.gop.map(g => {
        const pPct = Math.round((g.p_soll ?? 0) * 100);
        const isVar = w.variants.some(a => a.soll === g.soll);
        const cls = isVar ? 'var' : (g.perzentil_ref != null ? (g.perzentil_ref >= 22 ? 'ok' : 'fok') : (pPct >= 50 ? 'ok' : 'fok'));
        const sub = isVar ? 'Cluster OK' : (cfg.techMode && g.perzentil_ref != null ? `P${Math.round(g.perzentil_ref)}` : `${Math.max(pPct, isVar ? 92 : pPct)}%`);
        return `<div class="ph-tile ${cls}" title="Laut /${g.soll}/">
          <b>/${g.soll}/</b><small>${sub}</small>
        </div>`;
      }).join('')
    : `<div class="ph-tile ${w.cat === 'fokus' ? 'fok' : 'ok'}"><b>${w.clean}</b><small>${w.wordScore}%</small></div>`;

  $('#inspector').innerHTML = `
    <div class="insp-hd">
      <div>
        <span class="ph-badge ${w.cat === 'sicher' ? 'passt' : w.cat === 'variante' ? 'fast' : 'ueben'}">
          ${w.cat === 'sicher' ? 'Sicher erkannt' : w.cat === 'variante' ? 'Ähnlicher Laut (OK)' : w.cat === 'ausgelassen' ? 'Ausgelassen' : 'Laut-Hinweis'}
        </span>
        <div class="insp-word" style="margin-top:6px">${w.clean} <small style="font-size:16px;opacity:.7">(${w.wordScore}/100)</small></div>
        ${cfg.techMode ? `<div class="ipa-row">Ziel-Laute: <strong>/${w.soll}/</strong> · Erkannt: <strong>/${w.erkannt}/</strong></div>` : ''}
      </div>
      ${hasSign ? glossCardHTML(cleanLower, DGS) : ''}
    </div>
    <div class="ph-tiles">${tiles}</div>
    <p style="margin:6px 0 12px;font:700 14px/1.38 Nunito,sans-serif">${w.hint}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" class="ph-icon-btn" id="btn-word-play">Wort anhören</button>
      <button type="button" class="ph-icon-btn alt" id="btn-word-dgs">Hinweis in DGS zeigen</button>
      <button type="button" class="ph-icon-btn alt" id="btn-word-star">Als geübt speichern</button>
      <a class="ph-icon-btn alt" href="${relHouse}${q}" style="text-decoration:none">${hLabel}</a>
    </div>
  `;

  $('#btn-word-play').onclick = () => {
    if (!ws) return;
    if (typeof w.start_s === 'number' && typeof w.ende_s === 'number' && w.ende_s > w.start_s) {
      ws.play(Math.max(0, w.start_s - 0.06), w.ende_s + 0.08);
    } else {
      ws.playPause();
    }
  };
  $('#btn-word-dgs').onclick = () => {
    window.phoniaSentence?.(w.dgsSentence, w.hint);
  };
  $('#btn-word-star').onclick = () => {
    const prof = loadProfile();
    prof.practiced[w.clean] = Math.min(3, (prof.practiced[w.clean] || 0) + 1);
    saveProfile(prof);
    renderStars(parsed);
  };
}

function renderStars(parsed) {
  const prof = loadProfile();
  const focusWords = parsed.words.filter(w => w.cat === 'fokus' || w.cat === 'variante' || prof.practiced[w.clean]);
  const list = focusWords.length ? focusWords : parsed.words.slice(0, 3);
  $('#star-list').innerHTML = list.map(w => {
    const n = prof.practiced[w.clean] || (w.cat === 'sicher' ? 2 : 1);
    return `<button type="button" class="star-pill" data-wnr="${w.nr}">
      <span>${w.clean}</span><strong>${n}/3</strong>
    </button>`;
  }).join('');
  $('#star-list').querySelectorAll('[data-wnr]').forEach(b => {
    b.onclick = () => {
      selectedWordNr = +b.dataset.wnr;
      renderBookView(false);
    };
  });
}

function renderBookView(reloadWave = true, recordToHud = false, customBlob = null) {
  const chap = CHAPTERS[chapIdx];
  const take = chap.takes[takeIdx] || chap.takes[0];
  const targetText = currentAnalysis._targetText || take.text || chap.text;
  const parsed = classifyAnalysis(currentAnalysis, targetText);
  const cfg = getAdminConfig();

  $('#chap-title').textContent = chap.title;
  $('#chap-sub').textContent = chap.sub;

  $('#passage').innerHTML = parsed.words.map(w => {
    const dim = activeFilter && w.cat !== activeFilter ? 'style="opacity:.38"' : '';
    const sub = w.focusPhoneme ? `Laut /${w.focusPhoneme}/` : (w.cat === 'variante' ? 'Cluster OK' : `${w.wordScore}%`);
    const pBadge = w.pauseAfter
      ? `<span class="p-tok ${w.pauseAfter.lage === 'im Wort' ? 'warn' : ''}" title="Sprechpause ${w.pauseAfter.dauer_s?.toFixed(2)} s">Pause ${w.pauseAfter.dauer_s?.toFixed(2)}s</span>`
      : '';
    return `<button type="button" class="w-tok ${w.cat} ${w.nr === selectedWordNr ? 'sel' : ''}" data-wnr="${w.nr}" ${dim}>${w.display}<small>${sub}</small></button>${pBadge}`;
  }).join('');

  $('#passage').querySelectorAll('[data-wnr]').forEach(b => {
    b.onclick = () => {
      selectedWordNr = +b.dataset.wnr;
      renderBookView(false);
      const selW = parsed.words.find(x => x.nr === selectedWordNr);
      if (selW) window.phoniaSentence?.(selW.dgsSentence, selW.hint);
    };
  });

  const f0Move = parsed.f0.endbewegung_st;
  const f0Text = f0Move != null ? `${f0Move > 0 ? '+' : ''}${f0Move} st` : 'stabil';
  $('#kpis').innerHTML = `
    <div class="kpi">
      <span>Genauigkeit</span>
      <b>${parsed.accuracyPct}%</b>
      <small>Gesamtwert ${parsed.totalScore} von 100</small>
    </div>
    <div class="kpi">
      <span>Sprechtempo</span>
      <b>${parsed.wpm}</b>
      <small>Wörter/Min · ${parsed.sylRate} Silben/s</small>
    </div>
    <div class="kpi">
      <span>Satzmelodie</span>
      <b>${f0Text}</b>
      <small>${parsed.pausen.length} Pausen erkannt</small>
    </div>
  `;

  const cats = [
    ['sicher', 'Sicher', parsed.counts.sicher],
    ['variante', 'Ähnlicher Laut OK', parsed.counts.variante],
    ['fokus', 'Laut-Hinweis', parsed.counts.fokus],
    ['ausgelassen', 'Ausgelassen', parsed.counts.ausgelassen]
  ];
  $('#counters').innerHTML = cats.map(([id, lbl, n]) => `
    <button type="button" class="cnt ${id} ${activeFilter === id ? 'on' : ''}" data-cat="${id}">
      <span>${lbl}</span><strong>${n}</strong>
    </button>
  `).join('');
  $('#counters').querySelectorAll('[data-cat]').forEach(b => {
    b.onclick = () => {
      activeFilter = activeFilter === b.dataset.cat ? null : b.dataset.cat;
      renderBookView(false);
    };
  });

  const vRows = [
    ['Stimmhaftigkeit', parsed.vector.voi],
    ['Lippenrundung', parsed.vector.round],
    ['Zungenstellung', parsed.vector.place],
    ['Sprechfluss & Pausen', parsed.vector.flow],
    ['Satzmelodie', parsed.vector.melody]
  ];
  $('#vec-mini').innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:7px;font:800 13px Nunito,sans-serif">
      <span>Auswertungs-Profil</span>${cfg.techMode ? `<span>${currentAnalysis._sourceLabel || 'CommonPhone v0.2.0'}</span>` : ''}
    </div>` + vRows.map(([lbl, val]) => `
    <div class="ph-axis-row" style="margin-bottom:6px;font-size:13px">
      <span>${lbl}</span>
      <div class="ph-axis-track"><div class="ph-axis-fill" style="width:${val}%"></div></div>
      <strong style="text-align:right">${val}%</strong>
    </div>
  `).join('');

  renderInspector(parsed, chap, take);
  renderStars(parsed);

  const audioSrc = customBlob ? URL.createObjectURL(customBlob) : (currentAnalysis.sample_audio || 'samples/muehle_brot.wav').replace(/^\/+/, '');
  if (reloadWave) initWave(audioSrc, parsed);

  if (recordToHud) {
    if (parsed.totalScore >= cfg.passThreshold) add();
    const focusW = parsed.words.find(w => w.cat === 'fokus');
    recordAttempt({
      scene: 'lesebuch',
      title: `Lesebuch: ${targetText.slice(0, 28)}${targetText.length > 28 ? '…' : ''}`,
      score: parsed.totalScore,
      axes: {
        laute: parsed.accuracyPct,
        mundbild: parsed.vector.round,
        melodie: parsed.vector.melody,
        rhythmus: parsed.vector.flow,
        lautstaerke: parsed.vector.level
      },
      chips: [
        ['Genauigkeit', `${parsed.accuracyPct}%`],
        ['Tempo', `${parsed.wpm} W/Min`],
        ['Melodie', f0Text]
      ],
      hint: focusW ? focusW.hint : 'Flüssig und verständlich vorgelesen.',
      formula: 'GOP-SF mit Vokalcluster-Toleranz + Sprechfluss + Satzmelodie',
      engineSource: currentAnalysis._sourceLabel || 'Team-Paket v0.2.0 (CommonPhone + PanPhon)',
      blob: customBlob,
      audioUrl: customBlob ? null : audioSrc,
      bewertung: buildBewertung({
        scene: 'lesebuch',
        item: targetText,
        ebene: targetText.includes(' ') ? 'satz' : 'wort',
        metrics: [
          { schemaId: 'phonemgenauigkeit', score: parsed.accuracyPct, weight: 0.5, einheit: '% Ziellaute' },
          { schemaId: 'tempo', score: parsed.vector.flow, weight: 0.25, einheit: 'Silben/s' },
          { schemaId: 'tonhoehe', score: parsed.vector.melody, weight: 0.15, einheit: 'st' },
          { schemaId: 'lautstaerke', score: parsed.vector.level, weight: 0.1, einheit: 'dBFS' }
        ],
        hinweis: focusW ? focusW.hint : 'Text sicher gelesen.'
      })
    });
  }
}

async function analyseMicBlob(blob, targetText) {
  const base = getGatewayBase();
  const hasBackend = Boolean(base) || await serverOnline();
  const endpoints = base ? [`${base}/api/v1/analyse`, `${base}/analyse`] : (hasBackend ? ['api/v1/analyse'] : []);
  for (const ep of endpoints) {
    try {
      const fd = new FormData();
      fd.append('datei', blob, 'lesebuch.wav');
      fd.append('text', targetText.replace(/[?!.]/g, ''));
      fd.append('modelle', 'CommonPhone');
      fd.append('mit_pegelverlauf', 'true');
      const r = await fetch(ep, { method: 'POST', body: fd });
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) {
        const data = await r.json();
        data._targetText = targetText;
        data._sourceLabel = 'Live CommonPhone REST';
        return data;
      }
    } catch {}
  }

  const mel = await (await import('../js/melodie.js')).melody(blob);
  const words = targetText.trim().split(/\s+/).filter(Boolean);
  const dur = Math.max(0.8, mel.voiced ? mel.voiced * 1.35 : 2.2);
  const dtW = dur / Math.max(1, words.length);
  return {
    version: '0.2.0-browser',
    dauer_s: +dur.toFixed(2),
    text: targetText,
    _targetText: targetText,
    _sourceLabel: 'Browser-Prosodie (lokal)',
    aussprache: {
      woerter: words.map((w, i) => ({
        wort_nr: i + 1,
        wort: w.replace(/[.,!?]/g, ''),
        soll: w.replace(/[.,!?]/g, '').toLowerCase(),
        erkannt: w.replace(/[.,!?]/g, '').toLowerCase(),
        abweichungen: 0,
        start_s: +(i * dtW).toFixed(2),
        ende_s: +((i + 0.9) * dtW).toFixed(2)
      })),
      abweichungen: [],
      kennzahlen: { woerter: words.length, abweichungen: 0 }
    },
    gop: { laute: [], woerter: [], gesamt: { p_soll_mittel: 0.88 } },
    pausen: { pausen: [], kennzahlen: { anzahl: 0 } },
    tempo: {
      woerter_je_minute: Math.round((words.length / dur) * 60),
      artikulationsrate_silben_je_s: +((words.join('').length * 0.34) / dur).toFixed(1)
    },
    lautstaerke: { gesamt: { sprechpegel: -18.5 } },
    prosodie_f0: {
      endbewegung_st: mel.move ?? 0,
      median_hz: mel.median_hz ?? null,
      spanne_st: mel.range_st ?? 0,
      satzart: mel.kind || 'offen'
    }
  };
}

function selectChapter(cIdx, tIdx = 0) {
  chapIdx = cIdx;
  takeIdx = tIdx;
  activeFilter = null;
  const chap = CHAPTERS[chapIdx];
  $('#chap-bar').innerHTML = CHAPTERS.map((c, i) => `<button type="button" class="chap-btn ${i === chapIdx ? 'on' : ''}" data-c="${i}">${c.label}</button>`).join('');
  $('#chap-bar').querySelectorAll('[data-c]').forEach(b => { b.onclick = () => selectChapter(+b.dataset.c, 0); });

  const sel = $('#take-sel');
  sel.innerHTML = chap.takes.map((t, i) => `<option value="${i}" ${i === takeIdx ? 'selected' : ''}>${t.label}</option>`).join('');
  sel.onchange = () => selectTake(+sel.value, true);
  selectTake(takeIdx, false);
}

function selectTake(tIdx, logAttempt = false) {
  takeIdx = tIdx;
  const chap = CHAPTERS[chapIdx];
  const take = chap.takes[takeIdx] || chap.takes[0];
  currentAnalysis = structuredClone(CACHE[take.key] || Object.values(CACHE)[0]);
  currentAnalysis._targetText = take.text || chap.text;
  currentAnalysis._sourceLabel = 'Team-Paket v0.2.0 (CommonPhone + CARinA-50)';
  const parsed = classifyAnalysis(currentAnalysis, currentAnalysis._targetText);
  const firstFocus = parsed.words.find(w => w.cat === 'fokus' || w.cat === 'variante');
  selectedWordNr = firstFocus ? firstFocus.nr : 1;
  renderBookView(true, logAttempt);
}

$('#btn-play').onclick = () => ws?.playPause();
$('#btn-slow').onclick = () => {
  playbackRate = playbackRate < 1 ? 1.0 : 0.7;
  $('#btn-slow').textContent = playbackRate < 1 ? 'Tempo 0.7x' : 'Tempo 1.0x';
  ws?.setPlaybackRate(playbackRate);
};

$('#btn-mic').onclick = async () => {
  const btn = $('#btn-mic');
  const chap = CHAPTERS[chapIdx];
  const take = chap.takes[takeIdx] || chap.takes[0];
  const targetText = take.text || chap.text;
  if (recording && voice) {
    voice.done('ok');
    return;
  }
  try {
    voice = new Voice();
    const demo = new URLSearchParams(location.search).has('demo');
    await voice.start({ mic: !demo });
    recording = true;
    btn.classList.add('rec');
    btn.textContent = 'Aufnahme beenden';
    const recProm = voice.listen({ max: 9, silence: 1.15, wait: 10 });
    if (demo) {
      const sampleFile = (CACHE[take.key]?.sample_audio || 'samples/muehle_brot.wav').replace(/^\/+/, '');
      setTimeout(() => voice.play(sampleFile), 350);
    }
    const r = await recProm;
    await voice.stop();
    recording = false;
    btn.classList.remove('rec');
    btn.textContent = 'Vorlesen starten';
    if (r.why === 'ok' && r.wav) {
      $('#wave-label').textContent = 'Aufnahme wird ausgewertet …';
      currentAnalysis = await analyseMicBlob(r.wav, targetText);
      $('#wave-label').textContent = 'Eigene Aufnahme und Wortbereiche';
      selectedWordNr = 1;
      renderBookView(true, true, r.wav);
    }
  } catch (e) {
    recording = false;
    btn.classList.remove('rec');
    btn.textContent = 'Vorlesen starten';
    alert('Mikrofon konnte nicht gestartet werden. Bitte Zugriff erlauben oder ?demo an die Adresse anhängen.');
  }
};

await hudProm;
selectChapter(0, 0);
window.PHONIA_BOOK = { CHAPTERS, CACHE, selectChapter, selectTake };
