// Exercise 1: Mühlrad (Section 6 of PHONIA_Frontend_Uebergabe.md, 30.12.2026)
// - Existing painted mill + beaver design preserved [FEST]
// - Live voice loudness drives the wheel in <150 ms; room noise alone never moves it [FEST]
// - Fixed target ring + growing circle with 4 states distinguishable in grayscale (none, quiet, good, loud) + 200 ms hold debounce [FEST/VORSCHLAG]
// - 3 seconds cumulative green time fills a flour sack; pauses never reset progress [VORSCHLAG]
import { stage, Assets, Container, Sprite, Graphics, glowTexture, glow, Sparks, clamp, mix, rnd } from './stage.js';
import { Voice } from './voice.js';
import { add } from './licht.js';
import { mountExerciseShell, emitAttemptResult } from './phonia_core.js';

const Q = new URLSearchParams(location.search), demo = Q.has('demo');
if (self !== top) document.body.classList.add('frame');
const $ = s => document.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms));

let cfg = null;
const shell = await mountExerciseShell({
  exerciseId: 'muehlrad',
  title: 'Mühlrad',
  usesBackend: false,
  defaultSignVideoUrl: 'signs/sprechen.mp4',
  onConfigChange: updated => { cfg = updated; renderTeamNote(); }
});
cfg = shell.cfg;

const { app, world, cam, W, H } = await stage(1344, 756, '#20203a');
const P = await (await fetch('js/muehle_orte.json')).json();

const names = ['wait', 'carry', 'dusty', 'happy'], tex = {};
const [back, wheelT, openT, fullT] = await Promise.all(['mill_back.jpg', 'mill_wheel.webp', 'sack_open.webp', 'sack_full.webp'].map(f => Assets.load('img/' + f)));
await Promise.all(names.map(async n => { tex[n] = await Assets.load(`img/beaver_${n}.webp`); }));

const G = glowTexture(), DUST = glowTexture([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.55)'], [.7, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)']]);
const pic = new Sprite(back); pic.width = W; pic.height = H; world.addChild(pic); cam.min = P.min || 760;
const far = new Sprite(await Assets.load('img/mill_blur.jpg')); far.anchor.set(.5); far.tint = 0xb9b4d0; app.stage.addChildAt(far, 0);
const lamp = glow(G, P.lamp[2], .3, 0xffb860); lamp.position.set(P.lamp[0], P.lamp[1]); world.addChild(lamp);
const behind = new Sparks(world, G, 260), wheel = new Sprite(wheelT); wheel.anchor.set(.5); wheel.position.set(...P.axle); wheel.width = wheel.height = P.r * 2;
const shade = new Sprite(wheelT); shade.anchor.set(.5); shade.position.set(P.axle[0] + 14, P.axle[1] + 12); shade.width = shade.height = P.r * 2; shade.tint = 0x000000; shade.alpha = .34;
world.addChild(shade, wheel);

const front = new Sprite(await Assets.load('img/mill_front.webp')); front.position.set(0, 640); front.width = 600; front.height = 116; world.addChild(front);
const stream = new Graphics(); world.addChildAt(stream, world.getChildIndex(front));
const water = new Sparks(world, DUST, 360), pile = new Container(), spot = new Container(), pour = new Graphics();
world.addChild(pile, pour, spot);
const flour = new Sparks(world, DUST, 360), soft = p => { if (p) p.s.blendMode = 'normal'; };

const [ax, ay] = P.axle, hit = -2.02, out = -3.62;
const way = (u, off) => {
  const k = .2;
  if (u < k) { const v = u / k, x1 = ax + Math.cos(hit) * P.r, y1 = ay + Math.sin(hit) * P.r; return [mix(P.channel[0], x1, v) + off * .8, mix(P.channel[1], y1, v * v)]; }
  const a = mix(hit, out, (u - k) / (1 - k)), q = P.r + off * .55;
  return [ax + Math.cos(a) * q, ay + Math.sin(a) * q];
};
const drops = Array.from({ length: 150 }, () => ({ u: rnd(1), o: rnd(16, -13), v: rnd(.7, .42), l: rnd(.15, .05), w: rnd(3.1, .8), a: rnd(.75, .2), c: rnd(1) < .55 ? 0xffffff : 0xb5daf6 }));

const miller = new Container(), body = new Sprite(tex.wait), next = new Sprite(tex.wait);
function fitTo(s) { s.scale.set(P.tall / s.texture.height); }
for (const s of [body, next]) { s.anchor.set(.5, 1); fitTo(s); }
next.alpha = 0; miller.position.set(...P.beaver); miller.addChild(body, next); world.addChild(miller);

let mood = 'wait', T = 0, emit = 0, emitF = 0, sack = null;
const voice = new Voice(), stack = [];

const STATE = {
  active: false,
  stageIdx: 0,
  itemIdx: 0,
  zone: 'none',          // 'none' | 'quiet' | 'good' | 'loud'
  candZone: 'none',
  candSince: 0,
  greenMs: 0,
  quietSeenInStep3: false,
  sacksFilled: 0,
  wheelSpeed: 0,
  flow: 0.16,
  pour: 0,
  liveRadius: 10
};

function pose(n) {
  if (n === mood) return;
  mood = n; next.texture = tex[n]; fitTo(next); next.alpha = 0;
  gsap.killTweensOf([body, next]);
  gsap.to(next, { alpha: 1, duration: .1, onComplete() { body.texture = tex[n]; fitTo(body); body.alpha = 1; next.alpha = 0; } });
  gsap.fromTo(miller.scale, { x: 1.03, y: .96 }, { x: 1, y: 1, duration: .45, ease: 'elastic.out(1,.6)' });
}

function freshSack() {
  if (sack && sack.parent === spot) spot.removeChild(sack);
  const s = new Sprite(openT); s.anchor.set(.5, 1); s.position.set(...P.sack); s.k = P.big / openT.height; s.scale.set(0);
  spot.addChild(s);
  gsap.to(s.scale, { x: s.k * .9, y: s.k * .84, duration: .3, ease: 'back.out(2)' });
  sack = s;
}

function completeSack() {
  const s = sack, [x, y] = P.pile[stack.length % P.pile.length], x0 = s.x, y0 = s.y, p = { u: 0 }, k = P.big * .94 / fullT.height;
  gsap.killTweensOf(s.scale); s.texture = fullT; s.scale.set(k); pile.addChild(s); stack.push(s); pose('carry');
  for (let i = 0; i < 14; i++) soft(flour.add({ x: x0 + rnd(30, -30), y: y0 - P.big * .8, vx: rnd(60, -60), vy: -rnd(70, 10), ay: 50, drag: 1.4, life: rnd(1.3, .6), size: rnd(60, 22), tint: 0xfff4e0, alpha: .42, grow: .7 }));
  gsap.to(p, {
    u: 1, duration: .6, ease: 'power1.inOut',
    onUpdate() { s.x = mix(x0, x, p.u); s.y = mix(y0, y, p.u) - Math.sin(p.u * Math.PI) * P.hop; s.rotation = Math.sin(p.u * Math.PI) * .15; },
    onComplete() { s.rotation = 0; pose('happy'); }
  });
  freshSack();
}

function bubble(text, sub = '') {
  const b = $('#bubble');
  if (!text) { b.classList.remove('on'); return; }
  b.innerHTML = '';
  const e = document.createElement('b'); e.textContent = text; b.append(e);
  if (sub) { const s = document.createElement('span'); s.textContent = sub; b.append(s); }
  b.classList.add('on');
}

function getBounds() {
  const minDb = cfg.muehlrad.minDbfs ?? cfg.muehlrad.defaultMinDbfs ?? -35;
  const maxDb = cfg.muehlrad.maxDbfs ?? cfg.muehlrad.defaultMaxDbfs ?? -14;
  return { minDb, maxDb };
}

function renderTeamNote() {
  const box = $('#team-open-note');
  $('#privacy-line').textContent = shell.privacyText();
  const notes = [];
  if (cfg.muehlrad.minDbfs === null || cfg.muehlrad.maxDbfs === null) {
    const { minDb, maxDb } = getBounds();
    notes.push(`Team-Hinweis (O5): Gerätebereich minDbfs/maxDbfs noch offen · Startwert ${minDb} bis ${maxDb} dBFS aktiv`);
  }
  if (voice.agcWarning) {
    notes.push('Geräte-Hinweis: Browser erzwingt automatische Mikrofonverstärkung (autoGainControl).');
  }
  box.innerHTML = notes.map(n => `<div class="ph-team-note">${n}</div>`).join('');
}

function computeInstantZone(frame) {
  if (!STATE.active || !frame.isVoice) return 'none';
  const { minDb, maxDb } = getBounds();
  if (frame.levelDbfs < minDb) return 'quiet';
  if (frame.levelDbfs > maxDb) return 'loud';
  return 'good';
}

const ZONE_META = {
  none: { text: 'Sprich los.', cls: 'none', fill: '#8a837b', stroke: '#5c564f', dash: '', glyph: 'M61 65 H69' },
  quiet: { text: 'Etwas lauter', cls: 'quiet', fill: '#e6b23c', stroke: '#966b0b', dash: '4 3', glyph: 'M65 73 V57 M59 63 L65 57 L71 63' },
  good: { text: 'Genau richtig', cls: 'good', fill: '#4d7a38', stroke: '#234216', dash: '', glyph: 'M56 66 L63 73 L76 58' },
  loud: { text: 'Etwas leiser', cls: 'loud', fill: '#c4452b', stroke: '#6e1c0c', dash: '7 3', glyph: 'M65 54 V67 M65 74 V75' }
};

function applyZoneVisuals(zone, frame) {
  const meta = ZONE_META[zone];
  const lbl = $('#ring-label');
  lbl.textContent = meta.text;
  lbl.className = 'ring-state-lbl ' + meta.cls;

  const { minDb, maxDb } = getBounds();
  let targetR = 10;
  if (zone === 'quiet') {
    const t = clamp((frame.levelDbfs - (minDb - 18)) / 18, 0.15, 0.95);
    targetR = mix(16, 31, t);
  } else if (zone === 'good') {
    targetR = 40; // fills the fixed R=40 target ring
  } else if (zone === 'loud') {
    const t = clamp((frame.levelDbfs - maxDb) / 12, 0.1, 1);
    targetR = mix(49, 57, t);
  }
  STATE.liveRadius = mix(STATE.liveRadius, targetR, 0.35);

  const vc = $('#voice-circle');
  vc.setAttribute('r', STATE.liveRadius.toFixed(1));
  vc.setAttribute('fill', meta.fill);
  vc.setAttribute('stroke', meta.stroke);
  if (meta.dash) vc.setAttribute('stroke-dasharray', meta.dash);
  else vc.removeAttribute('stroke-dasharray');

  $('#state-glyph').setAttribute('d', meta.glyph);
  $('#db-readout').textContent = frame.isVoice ? `${frame.levelDbfs.toFixed(0)} dBFS` : 'Ruhe';
}

app.ticker.add(k => {
  const dt = Math.min(.05, k.deltaMS / 1000), L = voice.live;
  T += dt;

  // 200 ms hold debounce so display never flickers (Section 6)
  const rawZone = computeInstantZone(L);
  const now = performance.now();
  if (rawZone !== STATE.candZone) {
    STATE.candZone = rawZone;
    STATE.candSince = now;
  } else if (STATE.zone !== rawZone) {
    const hold = rawZone === 'none' ? (cfg.muehlrad.holdMs || 200) : Math.min(140, cfg.muehlrad.holdMs || 200);
    if (now - STATE.candSince >= hold) {
      STATE.zone = rawZone;
      if (rawZone === 'loud') pose('dusty');
      else if (rawZone === 'good') pose('wait');
    }
  }

  applyZoneVisuals(STATE.zone, L);

  // Wheel & flour physics per Section 6 table:
  // none -> stands still (0), quiet -> barely turns (0.22), good -> turns calmly (1.35) + flour flows, loud -> judders/rattles + no flour
  const z = STATE.zone;
  let targetW = 0;
  if (z === 'quiet') targetW = 0.22;
  else if (z === 'good') targetW = 1.38;
  else if (z === 'loud') targetW = 0.35 + Math.sin(T * 52) * 1.45; // visible judder

  STATE.wheelSpeed = z === 'loud' ? targetW : mix(STATE.wheelSpeed, targetW, 1 - Math.exp(-dt * 9));
  wheel.rotation -= STATE.wheelSpeed * dt;
  shade.rotation = wheel.rotation;

  const isGood = STATE.active && z === 'good';
  const stageObj = cfg.muehlrad.stages[STATE.stageIdx];
  const itemObj = stageObj?.items[STATE.itemIdx];
  if (STATE.active && itemObj?.mode === 'leise_start' && z === 'quiet') {
    STATE.quietSeenInStep3 = true;
  }

  if (isGood && sack) {
    const sackGoalMs = cfg.muehlrad.sackMs || 3000;
    STATE.greenMs = Math.min(sackGoalMs, STATE.greenMs + dt * 1000);
    const frac = STATE.greenMs / sackGoalMs;
    sack.scale.set(sack.k * (.9 + .1 * frac), sack.k * (.84 + .17 * frac));
    $('#sack-fill').style.width = (frac * 100).toFixed(1) + '%';
    $('#sack-sec').textContent = `${(STATE.greenMs / 1000).toFixed(1).replace('.', ',')} / ${(sackGoalMs / 1000).toFixed(1).replace('.', ',')} s im Zielring`;

    emitF += dt * 44;
    while (emitF > 1) {
      emitF--;
      soft(flour.add({ x: P.sack[0] + rnd(20, -20), y: P.sack[1] - P.big * .86, vx: rnd(44, -44), vy: -rnd(48, 10), ay: 60, drag: 1.6, life: rnd(1, .5), size: rnd(32, 12), tint: 0xfff4e0, alpha: .4, grow: .8 }));
    }
    if (STATE.greenMs >= sackGoalMs) {
      onItemCompleted();
    }
  }

  STATE.flow = mix(STATE.flow, STATE.active && z !== 'none' ? 1 : .18, 1 - Math.exp(-dt * 5));
  stream.clear();
  for (const [w, al] of [[30, .1], [20, .13], [10, .12]]) {
    for (let i = 0; i <= 24; i++) { const q = way(i / 24, 1); i ? stream.lineTo(...q) : stream.moveTo(...q); }
    stream.stroke({ width: w * (.35 + .65 * STATE.flow), color: 0xa7cdec, alpha: al * (.4 + STATE.flow), cap: 'round', join: 'round' });
  }
  for (const d of drops) {
    d.u = (d.u + dt * d.v * (.55 + .45 * STATE.flow)) % 1;
    const e = Math.sin(Math.PI * Math.min(1, d.u / .94)), al = d.a * (.3 + .8 * STATE.flow) * Math.min(1, e * 2.4);
    if (al < .03) continue;
    for (let i = 0; i <= 5; i++) { const q = way(Math.min(1, d.u + d.l * i / 5), d.o); i ? stream.lineTo(...q) : stream.moveTo(...q); }
    stream.stroke({ width: d.w, color: d.c, alpha: al, cap: 'round' });
  }

  STATE.pour = mix(STATE.pour, isGood && sack ? 1 : 0, 1 - Math.exp(-dt * 14));
  pour.clear();
  if (STATE.pour > .03) {
    const [x0, y0] = P.chute, x1 = P.sack[0], y1 = P.sack[1] - P.big * .72, m = (y0 + y1) / 2;
    [[17, 0xdcc39c, .55], [12, 0xf5e4c8, .85], [6, 0xfffaf0, 1]].forEach(([w, c, al], i) => {
      const kw = w * STATE.pour * (.9 + .1 * Math.sin(T * 37 + i * 2)), j = Math.sin(T * 23 + i) * 1.4;
      pour.moveTo(x0 - kw, y0).bezierCurveTo(x0 - kw, m, x1 - kw * .8 + j, m, x1 - kw * .75 + j, y1)
        .lineTo(x1 + kw * .75 + j, y1).bezierCurveTo(x1 + kw * .8 + j, m, x0 + kw, m, x0 + kw, y0).closePath()
        .fill({ color: c, alpha: al * Math.min(1, STATE.pour * 1.6) });
    });
  }

  lamp.alpha = .26 + .05 * Math.sin(T * 1.7);
  if (Math.random() < dt * 1.1) behind.add({ x: rnd(W), y: rnd(700, 480), vx: rnd(8, -8), vy: rnd(-3, -10), life: rnd(6, 3), size: rnd(9, 4), tint: 0xffe0a0, tw: rnd(5, 2), alpha: .65 });
  behind.tick(dt); water.tick(dt); flour.tick(dt);

  const sw = app.screen.width, sh = app.screen.height;
  far.visible = sh > H * world.scale.y; far.position.set(sw / 2, sh / 2); far.scale.set(1.5 * Math.max(sw / 64, sh / 36));
  const sc = world.scale.x, b = $('#bubble'), bx0 = world.position.x + P.bubble[0] * sc;
  const bx1 = Math.max(12, Math.min(bx0, innerWidth - b.offsetWidth - 18));
  b.style.left = bx1 + 'px';
  b.style.setProperty('--t', clamp(36 + bx0 - bx1, 22, Math.max(24, b.offsetWidth - 64)) + 'px');
  b.style.top = Math.max(70, world.position.y + P.bubble[1] * sc - b.offsetHeight) + 'px';
});

function renderStageTabs() {
  const bar = $('#stage-tabs');
  bar.innerHTML = cfg.muehlrad.stages.map((st, idx) =>
    `<button type="button" class="ph-st-btn ${idx === STATE.stageIdx ? 'on' : ''}" data-st="${idx}">${st.label}</button>`
  ).join('');
  bar.querySelectorAll('[data-st]').forEach(btn => {
    btn.onclick = () => {
      STATE.stageIdx = +btn.dataset.st;
      STATE.itemIdx = 0;
      STATE.greenMs = 0;
      STATE.active = false;
      loadCurrentItem();
    };
  });
}

function loadCurrentItem() {
  renderStageTabs();
  renderTeamNote();
  const stageObj = cfg.muehlrad.stages[STATE.stageIdx];
  const item = stageObj.items[STATE.itemIdx];
  const sackGoalMs = cfg.muehlrad.sackMs || 3000;
  STATE.greenMs = 0;
  STATE.quietSeenInStep3 = false;
  STATE.zone = 'none';
  $('#step-badge').textContent = `${stageObj.label} · ${STATE.itemIdx + 1}/${stageObj.items.length}`;
  $('#step-badge').className = 'ph-status-tag';
  $('#prompt-word').textContent = item.prompt;
  $('#prompt-sub').textContent = item.sub;
  $('#sack-fill').style.width = '0%';
  $('#sack-sec').textContent = `0,0 / ${(sackGoalMs / 1000).toFixed(1).replace('.', ',')} s im Zielring`;
  $('#sacks-count').textContent = `Mehlsäcke: ${STATE.sacksFilled}`;
  shell.setSignVideo(item.signVideoUrl || null);
  pose('wait');
  bubble('Bereit', 'Drücke Start und sprich im grünen Ring.');
  renderControls();
}

function renderControls() {
  const row = $('#row');
  if (!STATE.active) {
    row.innerHTML = `<button type="button" class="btn" id="btn-start">${demo ? 'Beispiel starten' : 'Start'}</button>`;
    row.querySelector('#btn-start').onclick = startSpeaking;
  } else {
    row.innerHTML = `<button type="button" class="btn rec-active" id="btn-stop">Pause</button>`;
    row.querySelector('#btn-stop').onclick = () => {
      STATE.active = false;
      STATE.zone = 'none';
      $('#step-badge').className = 'ph-status-tag';
      bubble('Pausiert', 'Der Fortschritt im Sack bleibt erhalten.');
      renderControls();
    };
  }
}

async function startSpeaking() {
  try {
    if (!voice.open) {
      bubble('Einen Moment...', 'Raumgeräusch wird kurz gemessen.');
      await voice.start({ mic: !demo });
      renderTeamNote();
      if (!demo) await voice.measureSilence(1200);
    }
  } catch {
    bubble('Kein Mikrofon', 'Bitte Mikrofon erlauben und Start drücken.');
    return;
  }
  STATE.active = true;
  const stageObj = cfg.muehlrad.stages[STATE.stageIdx];
  const item = stageObj.items[STATE.itemIdx];
  $('#step-badge').textContent = 'Aufnahme läuft';
  $('#step-badge').className = 'ph-status-tag rec';
  bubble('Sprich jetzt', item.prompt);
  renderControls();

  if (demo) {
    if (item.mode === 'leise_start') {
      await voice.playToneSequence([
        { hz: 175, gain: 0.015, ms: 900 },
        { hz: 185, gain: 0.095, ms: 3400 }
      ]);
    } else {
      await voice.playToneSequence([{ hz: 180, gain: 0.095, ms: 3400 }]);
    }
  }
}

async function onItemCompleted() {
  STATE.active = false;
  STATE.zone = 'none';
  STATE.sacksFilled += 1;
  $('#sacks-count').textContent = `Mehlsäcke: ${STATE.sacksFilled}`;
  $('#step-badge').textContent = 'Geschafft';
  $('#step-badge').className = 'ph-status-tag ok';

  const stageObj = cfg.muehlrad.stages[STATE.stageIdx];
  const item = stageObj.items[STATE.itemIdx];
  completeSack();
  add();
  flour.burst(P.beaver[0], P.beaver[1] - P.tall * .7, 36, { tint: 0xffdf9a });
  emitAttemptResult({
    exerciseId: 'muehlrad',
    itemId: item.id,
    attempt: 1,
    level: 'sehr_gut',
    score: 1.0,
    skipped: false
  });
  bubble('Mehlsack voll!', 'Genau die richtige Lautstärke.');

  const row = $('#row');
  const hasNextInStage = STATE.itemIdx + 1 < stageObj.items.length;
  const hasNextStage = STATE.stageIdx + 1 < cfg.muehlrad.stages.length;
  row.innerHTML = `
    <button type="button" class="btn" id="btn-next">${hasNextInStage ? 'Nächste Aufgabe' : (hasNextStage ? 'Nächste Stufe' : 'Noch einmal')}</button>
    <a class="btn quiet" href="index.html${demo ? '?demo' : ''}" style="text-decoration:none">Ins Dorf</a>
  `;
  row.querySelector('#btn-next').focus({ preventScroll: true });
  row.querySelector('#btn-next').onclick = () => {
    if (hasNextInStage) STATE.itemIdx += 1;
    else if (hasNextStage) { STATE.stageIdx += 1; STATE.itemIdx = 0; }
    else { STATE.stageIdx = 0; STATE.itemIdx = 0; }
    loadCurrentItem();
  };
}

freshSack();
loadCurrentItem();
setTimeout(() => $('.veil').classList.add('gone'), 180);
window.PHONIA_MUEHLRAD = { STATE, voice, getBounds };
