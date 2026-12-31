// Exercise 2: Brücke bauen (Section 7 of PHONIA_Frontend_Uebergabe.md, 30.12.2026)
// - Bridge builds plank-by-plank across the river in Village style [FEST]
// - Beaver with builder's hard hat leads the construction site in speech bubbles [FEST]
// - Interrupted voice keeps partial plank progress lying in place (<200ms gaps ignored) [VORSCHLAG]
// - Phase 1 (duration only, praises duration only) & Phase 2 (phoneme score styles plank: sehr_gut ornate, gut solid, fast simple plank) [FEST]
import { stage, Assets, Container, Sprite, Graphics, glowTexture, glow, Sparks, clamp, mix } from './stage.js';
import { Voice } from './voice.js';
import { add } from './licht.js';
import { mountExerciseShell, AnalysisClient, scoreToLevel, emitAttemptResult, friendlyErrorMessage } from './phonia_core.js';

const Q = new URLSearchParams(location.search), demo = Q.has('demo');
if (self !== top) document.body.classList.add('frame');
const $ = s => document.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms));

let cfg = null;
const shell = await mountExerciseShell({
  exerciseId: 'bruecke',
  title: 'Brücke bauen',
  usesBackend: true,
  defaultSignVideoUrl: 'signs/sprechen.mp4',
  onConfigChange: updated => {
    cfg = updated;
    updateMetaLine();
  }
});
cfg = shell.cfg;

const { app, world, W, H } = await stage(1344, 756, '#1f2330');
const backTex = await Assets.load('img/bridge_back.jpg');
let beaverTex = null;
try { beaverTex = await Assets.load('img/beaver_helm.webp'); } catch { beaverTex = await Assets.load('img/beaver_wait.webp'); }

const bg = new Sprite(backTex); bg.width = W; bg.height = H; world.addChild(bg);
const G = glowTexture();
const lanternGlow = glow(G, 210, .34, 0xffc266); lanternGlow.position.set(330, 224); world.addChild(lanternGlow);

// Bridge geometry spanning between left stone pier (x=428, y=428) and right stone pier (x=896, y=428)
const BRIDGE_X0 = 426, BRIDGE_X1 = 898, BRIDGE_Y = 434;
const bridgeLayer = new Graphics();
world.addChild(bridgeLayer);

const beaver = new Container();
const beaverSprite = new Sprite(beaverTex);
beaverSprite.anchor.set(0.5, 1);
const BEAVER_H = 195;
beaverSprite.scale.set(BEAVER_H / beaverTex.height);
beaver.addChild(beaverSprite);

// If fallback beaver_wait is used without baked helmet, draw a neat storybook carpenter helmet crown
if (!beaverTex.label?.includes('helm')) {
  const helm = new Graphics();
  helm.ellipse(0, -BEAVER_H + 18, 36, 18).fill({ color: 0xe6a832 }).stroke({ width: 2.5, color: 0x6b440b });
  helm.roundRect(-44, -BEAVER_H + 17, 88, 7, 3).fill({ color: 0xd1901f });
  beaver.addChild(helm);
}
beaver.position.set(345, 444);
world.addChild(beaver);

const sparks = new Sparks(world, G, 200);
const voice = new Voice();

const BR = {
  stageIdx: 0,
  partIdx: 0,
  holding: false,
  evaluating: false,
  heldMs: 0,          // partial progress preserved across breaks!
  gapAccumMs: 0,
  hadVoiceInHold: false,
  attemptForPart: 1,
  planks: []          // { progress: 0..1, quality: 'phase1'|'sehr_gut'|'gut'|'fast' }
};

function currentStage() {
  return cfg.bruecke.stages[BR.stageIdx] || cfg.bruecke.stages[0];
}

function targetHoldMs() {
  const st = currentStage();
  return (cfg.bruecke.holdMs && cfg.bruecke.holdMs[BR.stageIdx]) || st.holdMs || 1500;
}

function updateMetaLine() {
  const p2 = Boolean(cfg.bruecke.usePhonemeScore);
  $('#br-phase').textContent = p2 ? 'Phase 2: Dauer + Lautnähe' : 'Phase 1: Haltedauer';
  $('#privacy-line').textContent = p2 ? shell.privacyText() : 'Deine Stimme wird direkt im Browser ausgewertet und bleibt auf diesem Gerät.';
}

function bubble(title, sub = '') {
  const b = $('#bubble');
  if (!title) { b.classList.add('off'); return; }
  b.classList.remove('off');
  b.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
}

function positionBubble() {
  const sc = world.scale.x;
  const bx = world.position.x + beaver.x * sc - 30;
  const by = world.position.y + (beaver.y - BEAVER_H - 18) * sc;
  const b = $('#bubble');
  b.style.left = clamp(bx, 14, innerWidth - b.offsetWidth - 14) + 'px';
  b.style.top = Math.max(66, by - b.offsetHeight) + 'px';
}

function drawBridge() {
  bridgeLayer.clear();
  const st = currentStage();
  const N = st.sounds.length;
  const spanW = (BRIDGE_X1 - BRIDGE_X0) / N;

  // Support beams under completed/active planks
  bridgeLayer.moveTo(BRIDGE_X0, BRIDGE_Y + 18).lineTo(BRIDGE_X1, BRIDGE_Y + 18)
    .stroke({ width: 6, color: 0x4d3520, alpha: 0.45 });

  for (let i = 0; i < N; i++) {
    const p = BR.planks[i] || { progress: 0, quality: null };
    const x0 = BRIDGE_X0 + i * spanW + 3;
    const fullW = spanW - 6;

    // Guide slot outline so user sees how many planks form the bridge
    bridgeLayer.roundRect(x0, BRIDGE_Y - 6, fullW, 24, 5)
      .stroke({ width: 2, color: 0xffe4ad, alpha: 0.32 });

    if (p.progress <= 0.01) continue;
    const curW = fullW * clamp(p.progress, 0, 1);

    // Visual appearance reflects Phase 2 quality (or warm timber in Phase 1) + grayscale-distinct ornaments
    let fillCol = 0x9c6b3b, borderCol = 0x4a2e14;
    if (p.quality === 'sehr_gut') { fillCol = 0xc98b3c; borderCol = 0xffdf88; }
    else if (p.quality === 'gut') { fillCol = 0x8d6236; borderCol = 0x3b230e; }
    else if (p.quality === 'fast') { fillCol = 0x7a6855; borderCol = 0x3b3128; }

    bridgeLayer.roundRect(x0, BRIDGE_Y - 6, curW, 24, 5)
      .fill({ color: fillCol })
      .stroke({ width: 2.5, color: borderCol });

    // Railing posts: ornate arch + lantern dot for sehr_gut, sturdy handrail for gut/phase1, simple plank for fast
    if (p.progress >= 0.99 && p.quality !== 'fast') {
      const mx = x0 + fullW * 0.5;
      bridgeLayer.roundRect(mx - 4, BRIDGE_Y - 42, 8, 36, 3).fill({ color: 0x6b4725 }).stroke({ width: 1.5, color: 0x36210d });
      bridgeLayer.moveTo(x0, BRIDGE_Y - 34).lineTo(x0 + fullW, BRIDGE_Y - 34).stroke({ width: 5, color: 0x8a5c32 });
      if (p.quality === 'sehr_gut') {
        bridgeLayer.circle(mx, BRIDGE_Y - 48, 6).fill({ color: 0xffe08a }).stroke({ width: 1.5, color: 0x784f12 });
      }
    }
  }
}

let T = 0;
app.ticker.add(k => {
  const dt = Math.min(.05, k.deltaMS / 1000), L = voice.live;
  T += dt;
  lanternGlow.alpha = 0.3 + 0.05 * Math.sin(T * 3.1);
  beaverSprite.scale.y = (BEAVER_H / beaverTex.height) * (1 + Math.sin(T * 2.2) * 0.008);
  positionBubble();
  sparks.tick(dt);

  if (!BR.holding || BR.evaluating) return;

  const holdGoal = targetHoldMs();
  const gapLimit = cfg.bruecke.gapMs || 200;

  if (L.isVoice) {
    BR.hadVoiceInHold = true;
    BR.gapAccumMs = 0;
    BR.heldMs = Math.min(holdGoal, BR.heldMs + dt * 1000);
    const frac = BR.heldMs / holdGoal;
    BR.planks[BR.partIdx] = { progress: frac, quality: 'phase1' };
    drawBridge();
    $('#br-fill').style.width = (frac * 100).toFixed(1) + '%';
    $('#br-time').textContent = `${(BR.heldMs / 1000).toFixed(1).replace('.', ',')} / ${(holdGoal / 1000).toFixed(1).replace('.', ',')} s gehalten`;

    if (BR.heldMs >= holdGoal) {
      finishHoldSegment();
    }
  } else if (BR.hadVoiceInHold) {
    // Interruptions under 200 ms do not break the hold; longer breaks pause cleanly & preserve partial plank!
    BR.gapAccumMs += dt * 1000;
    if (BR.gapAccumMs > gapLimit) {
      BR.holding = false;
      voice.finishCapture();
      $('#br-status').textContent = 'Teil liegt bereit';
      $('#br-status').className = 'ph-status-tag think';
      bubble('Fast fertig!', 'Das halbe Teil bleibt liegen. Drücke Start für den Rest.');
      renderStartButton('Weiterbauen');
    }
  }
});

function renderTabs() {
  const bar = $('#stage-tabs');
  bar.innerHTML = cfg.bruecke.stages.map((st, idx) =>
    `<button type="button" class="ph-st-btn ${idx === BR.stageIdx ? 'on' : ''}" data-idx="${idx}">${st.label}</button>`
  ).join('');
  bar.querySelectorAll('[data-idx]').forEach(b => {
    b.onclick = () => {
      BR.stageIdx = +b.dataset.idx;
      resetBridgeStage();
    };
  });
}

function resetBridgeStage() {
  renderTabs();
  updateMetaLine();
  const st = currentStage();
  BR.partIdx = 0;
  BR.holding = false;
  BR.evaluating = false;
  BR.heldMs = 0;
  BR.attemptForPart = 1;
  BR.planks = st.sounds.map(() => ({ progress: 0, quality: null }));
  beaver.position.set(345, 444);
  drawBridge();
  loadCurrentSound();
}

function loadCurrentSound() {
  const st = currentStage();
  const item = st.sounds[BR.partIdx];
  const holdGoal = targetHoldMs();
  BR.heldMs = 0;
  BR.hadVoiceInHold = false;
  BR.gapAccumMs = 0;

  $('#br-status').textContent = 'Bereit';
  $('#br-status').className = 'ph-status-tag';
  $('#br-parts').textContent = `Teil ${BR.partIdx + 1} von ${st.sounds.length}`;
  $('#br-prompt').innerHTML = `Halte: <strong>${item.display}</strong>`;
  $('#br-sub').textContent = 'Drücke Start und halte den Laut ruhig.';
  $('#br-fill').style.width = '0%';
  $('#br-time').textContent = `0,0 / ${(holdGoal / 1000).toFixed(1).replace('.', ',')} s gehalten`;
  shell.setSignVideo(item.signVideoUrl || null);
  bubble(`Halte: ${item.display}`, 'Ich baue mit deiner Stimme.');
  renderStartButton(demo ? 'Beispiel starten' : 'Start');
}

function renderStartButton(label = 'Start') {
  $('#row').innerHTML = `<button type="button" class="btn" id="btn-hold">${label}</button>`;
  $('#row #btn-hold').onclick = startHold;
}

async function startHold() {
  try {
    if (!voice.open) {
      bubble('Einen Moment...', 'Mikrofon startet.');
      await voice.start({ mic: !demo });
      if (!demo) await voice.measureSilence(900);
    }
  } catch {
    bubble('Kein Mikrofon', 'Bitte Mikrofon im Browser freigeben.');
    return;
  }

  const st = currentStage();
  const item = st.sounds[BR.partIdx];
  BR.hadVoiceInHold = false;
  BR.gapAccumMs = 0;
  BR.holding = true;
  voice.beginCapture({ autoStopSilenceMs: 0, maxDurationMs: 12000 });

  $('#br-status').textContent = 'Aufnahme läuft';
  $('#br-status').className = 'ph-status-tag rec';
  bubble(`Halte: ${item.display}`, 'Weiter halten, das Teil wächst...');
  $('#row').innerHTML = `<button type="button" class="btn rec-active" id="btn-pause">Pause</button>`;
  $('#row #btn-pause').onclick = () => {
    BR.holding = false;
    voice.finishCapture();
    $('#br-status').textContent = 'Pausiert';
    $('#br-status').className = 'ph-status-tag';
    bubble('Pause', 'Dein Fortschritt bleibt liegen.');
    renderStartButton('Weiterbauen');
  };

  if (demo) {
    const remMs = Math.max(400, targetHoldMs() - BR.heldMs + 260);
    voice.playToneSequence([{ hz: 185, gain: 0.12, ms: remMs }]);
  }
}

async function finishHoldSegment() {
  BR.holding = false;
  const cap = voice.finishCapture();
  const st = currentStage();
  const item = st.sounds[BR.partIdx];
  const N = st.sounds.length;
  const spanW = (BRIDGE_X1 - BRIDGE_X0) / N;
  const plankCenterX = BRIDGE_X0 + (BR.partIdx + 0.5) * spanW;

  // Phase 2 optional phoneme check (Section 7)
  if (cfg.bruecke.usePhonemeScore) {
    BR.evaluating = true;
    $('#br-status').textContent = 'Auswertung...';
    $('#br-status').className = 'ph-status-tag think';
    const thinkTimer = setTimeout(() => bubble('Moment...', 'Ich höre mir den Laut genau an.'), 300);

    const res = await AnalysisClient.analyze(cap.wav, {
      exerciseId: 'bruecke',
      itemId: item.id,
      targetType: 'phoneme',
      targetText: item.display,
      language: 'de'
    });
    clearTimeout(thinkTimer);
    BR.evaluating = false;

    if (res.status !== 'ok' || !res.reliable) {
      // Unreliable / error never counts as failed attempt; allow retry
      BR.heldMs = Math.max(0, targetHoldMs() * 0.75);
      BR.planks[BR.partIdx] = { progress: 0.75, quality: 'phase1' };
      drawBridge();
      $('#br-status').textContent = 'Bitte wiederholen';
      $('#br-status').className = 'ph-status-tag think';
      const msg = friendlyErrorMessage(res);
      $('#br-sub').textContent = msg;
      bubble('Nicht gut verstanden', 'Zählt nicht als Fehlversuch.');
      renderStartButton('Noch einmal');
      return;
    }

    const lvl = scoreToLevel(res.score, cfg);
    emitAttemptResult({
      exerciseId: 'bruecke',
      itemId: item.id,
      attempt: BR.attemptForPart,
      level: lvl,
      score: res.score,
      skipped: false
    });

    if (lvl === 'nochmal' && BR.attemptForPart < (cfg.maxAttempts || 3)) {
      BR.attemptForPart += 1;
      BR.heldMs = targetHoldMs() * 0.5;
      BR.planks[BR.partIdx] = { progress: 0.5, quality: 'fast' };
      drawBridge();
      $('#br-fill').style.width = '50%';
      $('#br-status').textContent = 'Noch einmal probieren';
      $('#br-status').className = 'ph-status-tag think';
      const hintTxt = res.hint?.text || `Versuche den Laut „${item.display}“ noch deutlicher zu formen.`;
      $('#br-sub').textContent = hintTxt;
      bubble('Fast!', hintTxt);
      renderStartButton('Noch einmal');
      return;
    }

    // sehr_gut -> ornate plank, gut -> solid plank, fast (or 3rd attempt) -> simple plank (visible progress!)
    const finalQual = lvl === 'nochmal' ? 'fast' : lvl;
    BR.planks[BR.partIdx] = { progress: 1, quality: finalQual };
    drawBridge();
    sparks.burst(plankCenterX, BRIDGE_Y, 26, { tint: 0xffdf9a });

    const simTag = res.mode === 'simulation' ? ' (Simulation)' : '';
    const praise = (finalQual === 'sehr_gut'
      ? 'Verziertes Brückenteil sitzt fest!'
      : (finalQual === 'gut' ? 'Stabiles Brückenteil eingebaut!' : 'Einfaches Brückenteil sitzt — weiter geht es!')) + simTag;
    $('#br-sub').textContent = res.hint?.text ? `${praise} (${res.hint.text})` : praise;
    bubble(finalQual === 'fast' ? 'Teil sitzt!' : 'Sehr schön!', praise);
  } else {
    // Phase 1: strictly praise duration only ("Texte dürfen dann nur die Dauer loben: Schön lange gehalten!")
    BR.planks[BR.partIdx] = { progress: 1, quality: 'phase1' };
    drawBridge();
    sparks.burst(plankCenterX, BRIDGE_Y, 26, { tint: 0xffdf9a });
    emitAttemptResult({
      exerciseId: 'bruecke',
      itemId: item.id,
      attempt: 1,
      level: null,
      score: null,
      skipped: false
    });
    $('#br-sub').textContent = 'Schön lange gehalten! Das Brückenteil sitzt fest.';
    bubble('Schön lange gehalten!', 'Das Teil sitzt fest.');
  }

  $('#br-status').textContent = 'Teil fertig';
  $('#br-status').className = 'ph-status-tag ok';

  if (BR.partIdx + 1 < N) {
    BR.partIdx += 1;
    BR.attemptForPart = 1;
    $('#row').innerHTML = `<button type="button" class="btn" id="btn-next">Nächstes Brückenteil</button>`;
    $('#row #btn-next').focus({ preventScroll: true });
    $('#row #btn-next').onclick = loadCurrentSound;
  } else {
    await celebrateCompletedBridge();
  }
}

async function celebrateCompletedBridge() {
  add();
  bubble('Brücke fertig!', 'Ich laufe hinüber!');
  $('#br-status').textContent = 'Brücke fertiggestellt';
  $('#br-prompt').textContent = 'Alle Teile sitzen fest!';
  $('#row').innerHTML = '';

  // Beaver walks cheerfully across the finished bridge from left pier to right pier!
  const walkObj = { x: beaver.x, step: 0 };
  await gsap.to(walkObj, {
    x: 965,
    step: Math.PI * 10,
    duration: 2.6,
    ease: 'power1.inOut',
    onUpdate() {
      beaver.x = walkObj.x;
      beaver.y = 434 - Math.abs(Math.sin(walkObj.step)) * 11;
    },
    onComplete() {
      beaver.y = 442;
    }
  });
  sparks.burst(beaver.x, beaver.y - 90, 42, { tint: 0xffdf9a });
  bubble('Geschafft!', 'Die Brücke trägt uns sicher.');

  const hasNextStage = BR.stageIdx + 1 < cfg.bruecke.stages.length;
  $('#row').innerHTML = `
    <button type="button" class="btn" id="btn-next-st">${hasNextStage ? 'Nächste Stufe' : 'Noch einmal bauen'}</button>
    <a class="btn quiet" href="index.html${demo ? '?demo' : ''}" style="text-decoration:none">Ins Dorf</a>
  `;
  $('#row #btn-next-st').onclick = () => {
    BR.stageIdx = hasNextStage ? BR.stageIdx + 1 : 0;
    resetBridgeStage();
  };
}

resetBridgeStage();
setTimeout(() => $('.veil').classList.add('gone'), 180);
window.PHONIA_BRUECKE = { BR, voice, resetBridgeStage };
