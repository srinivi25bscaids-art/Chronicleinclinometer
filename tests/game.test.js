'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const Levels = require('../js/levels.js');
const Physics = require('../js/physics.js');
const Storage = require('../js/storage.js');
const State = require('../js/state.js');

function createMockStorage() {
  const mem = {};
  return {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); }
  };
}

function testLevelsSchemaAndUniqueTargets() {
  assert.strictEqual(Levels.FOLIOS.length, 9, 'Expected 9 Folios');
  const seenSignatures = new Set();
  Levels.FOLIOS.forEach((f, idx) => {
    assert.strictEqual(f.id, idx + 1);
    assert.ok(f.title && f.lore);
    assert.ok(f.timeLimit > 0);
    assert.ok(f.tolerance > 0);
    assert.ok(f.targets.length >= 1);
    assert.strictEqual(f.sealThresholds.length, 3);
    const sig = f.targets.map((t) => t.angle).join(',');
    assert.ok(!seenSignatures.has(sig), `Duplicate target signature on Folio ${f.id}: ${sig}`);
    seenSignatures.add(sig);
  });
}

function testSignedDegreeFormatting() {
  assert.strictEqual(Physics.formatSignedDeg(0), '0.0°');
  assert.strictEqual(Physics.formatSignedDeg(-0.02), '0.0°');
  assert.strictEqual(Physics.formatSignedDeg(15), '+15.0°');
  assert.strictEqual(Physics.formatSignedDeg(-22.5), '-22.5°');
}

function testBalanceMatchingAndStability() {
  const folio = Levels.FOLIOS[0];
  const state = Physics.createLevelState(folio);
  const target = Physics.getActiveTarget(state);

  state.beamAngle = target.angle - folio.tolerance;
  state.plumbAngle = state.gravityAngle;
  state.plumbVel = 0;
  state.sliderPos = folio.bobSafeHalfWidth;
  state.sliderVel = 0;
  let balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.inAngleZone, true);
  assert.strictEqual(balance.plumbSettled, true);
  assert.strictEqual(balance.sliderBalanced, true);
  assert.strictEqual(balance.isBalanced, true);

  state.beamAngle = target.angle - folio.tolerance - 0.01;
  balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.inAngleZone, false);

  state.beamAngle = target.angle;
  state.plumbAngle = state.gravityAngle + folio.pendulumSafeDeg + 0.01;
  balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.plumbSettled, false);

  state.plumbAngle = state.gravityAngle;
  state.plumbVel = 15.01;
  balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.plumbSettled, false);

  state.plumbVel = 0;
  state.sliderPos = folio.bobSafeHalfWidth + 0.01;
  state.sliderVel = 0;
  balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.sliderBalanced, false);

  state.sliderPos = folio.bobSafeHalfWidth;
  state.sliderVel = 0.41;
  balance = Physics.evaluateBalance(state);
  assert.strictEqual(balance.sliderBalanced, false);
}

function testProgressOnlyFromRealBalance() {
  const folio = Levels.FOLIOS[0];
  const state = Physics.createLevelState(folio);
  const target = Physics.getActiveTarget(state);

  state.beamAngle = target.angle + folio.tolerance + 0.1;
  state.plumbAngle = state.gravityAngle;
  state.plumbVel = 0;
  state.sliderPos = 0;
  state.sliderVel = 0;

  for (let i = 0; i < 30; i += 1) {
    Physics.stepSimulation(state, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  }
  assert.strictEqual(state.status, 'playing');
  assert.strictEqual(state.holdProgress, 0);

  state.beamAngle = target.angle;
  for (let i = 0; i < 180 && state.status === 'playing'; i += 1) {
    Physics.stepSimulation(state, 1 / 60, {
      tiltInput: 0,
      bobInput: 0,
      fineMode: false,
      pointerTargetAngle: target.angle
    });
  }
  assert.strictEqual(state.status, 'won');
  assert.strictEqual(state.holdProgress, 1);

  const progress = Physics.calculateLineProgress(state);
  assert.strictEqual(progress.holdPercent, 100);
  assert.strictEqual(progress.overallPercent, 100);

  const unstable = Physics.createLevelState(Levels.FOLIOS[1]);
  unstable.beamAngle = unstable.folio.targets[0].angle;
  unstable.plumbAngle = unstable.gravityAngle;
  unstable.plumbVel = 16;
  unstable.sliderPos = unstable.folio.bobSafeHalfWidth + 0.01;
  unstable.sliderVel = 0;
  Physics.stepSimulation(unstable, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.strictEqual(unstable.status, 'playing');
  assert.strictEqual(unstable.holdProgress, 0);
  assert.strictEqual(Physics.evaluateBalance(unstable).isBalanced, false);
}

function testImmediateTiltAndStability() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });
  store.loadLevel(0, true);
  const startAngle = store.getSnapshot().currentAngle;

  // Tilt Right immediately increases angle (+)
  let snap = store.setHoldTilt(1);
  assert.ok(snap.currentAngle > startAngle, 'Tilt Right must immediately increase beam angle');
  assert.ok(snap.actions.activeLabel.includes('Tilt Right'));

  // Hold Right for 0.3s, then release -> must stop smoothly without shaking
  for (let i = 0; i < 18; i += 1) store.step(1 / 60);
  const afterRight = store.getSnapshot().currentAngle;
  assert.ok(afterRight > startAngle + 5);

  store.setHoldTilt(0);
  for (let i = 0; i < 30; i += 1) store.step(1 / 60);
  assert.strictEqual(Math.abs(store.getSnapshot().beamVelocity) < 0.2, true, 'Beam velocity must settle to 0');

  // Tilt Left immediately decreases angle (-)
  const beforeLeft = store.getSnapshot().currentAngle;
  snap = store.setHoldTilt(-1);
  assert.ok(snap.currentAngle < beforeLeft, 'Tilt Left must immediately decrease beam angle');
}

function testBeamRotationAndTargetHold() {
  const folio1 = Levels.FOLIOS[0];
  const state = Physics.createLevelState(folio1);
  assert.strictEqual(state.status, 'playing');

  for (let i = 0; i < 240; i += 1) {
    Physics.stepSimulation(state, 1 / 60, {
      tiltInput: 0,
      bobInput: 0,
      fineMode: false,
      pointerTargetAngle: 15
    });
    if (state.status === 'won') break;
  }

  assert.strictEqual(state.status, 'won', 'Folio I should seal when beam holds target');
  assert.ok(state.victoryBreakdown.totalScore >= folio1.sealThresholds[0]);
  assert.ok(state.victoryBreakdown.seals >= 1 && state.victoryBreakdown.seals <= 3);
}

function testGravityShiftAndCounterpoise() {
  const folio4 = Levels.FOLIOS[3];
  const state = Physics.createLevelState(folio4);
  const initialGrav = state.gravityAngle;

  for (let i = 0; i < 600; i += 1) {
    Physics.stepSimulation(state, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  }
  assert.notStrictEqual(state.gravityAngle, initialGrav, 'Gravity angle should shift on Folio IV');
  assert.ok(Math.abs(state.plumbAngle - state.gravityAngle) < 20, 'Plumb bob should track gravity angle');
}

function testInkBlotDropsAndLives() {
  const folio5 = Levels.FOLIOS[4];
  const state = Physics.createLevelState(folio5);
  assert.strictEqual(state.lives, 3);
  state.beamAngle = folio5.inkBlots[0].angleDeg;

  for (let i = 0; i < 60; i += 1) {
    Physics.stepSimulation(state, 1 / 60, {
      tiltInput: 0,
      bobInput: 0,
      fineMode: false,
      pointerTargetAngle: folio5.inkBlots[0].angleDeg
    });
  }
  assert.ok(state.inInkBlot, 'Beam should detect active ink blot');
  assert.ok(state.inkExposureTime > 0, 'Ink exposure time should track blot exposure');
  assert.ok(state.integrity < 100, 'Ink blot should reduce manuscript integrity');

  state.drops.push({ id: 999, x: 0, y: 0, vx: 0, vy: 0.4, r: 0.05 });
  const prevIntegrity = state.integrity;
  Physics.stepSimulation(state, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.ok(state.integrity < prevIntegrity, 'Droplet hit should reduce integrity');

  // Losing all integrity consumes 1 life and resets purity to 100 while lives > 0
  state.lifeGraceTimer = 0;
  state.integrity = 5;
  state.drops.push({ id: 1000, x: 0, y: 0, vx: 0, vy: 0.4, r: 0.05 });
  Physics.stepSimulation(state, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.strictEqual(state.lives, 2);
  assert.strictEqual(state.integrity, 100);
}

function testTimerExpirationAndBrake() {
  const folio1 = Levels.FOLIOS[0];
  const state = Physics.createLevelState(folio1);
  state.beamAngle = folio1.targets[0].angle;
  state.plumbVel = 16;
  assert.strictEqual(Physics.triggerSteadyBrake(state), true);
  assert.ok(state.brakeCharge < 1);
  assert.strictEqual(Physics.triggerSteadyBrake(state), false);

  state.timeLeft = 0.02;
  Physics.stepSimulation(state, 0.05, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.strictEqual(state.status, 'lost');
}

function testCentralizedStateAndInstructions() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });

  let snap = store.startGame();
  assert.strictEqual(snap.level.displayLabel, 'Level 1 / 9');
  assert.strictEqual(snap.lives.current, 3);
  assert.ok(snap.instruction.includes('Move Right'), 'Real-time instruction should guide toward +15.0°');

  store.setPointer(true, 15);
  for (let i = 0; i < 60; i += 1) store.step(1 / 60);
  snap = store.getSnapshot();
  assert.ok(snap.balance.isBalanced || snap.balance.inAngleZone);

  for (let i = 0; i < 200; i += 1) {
    const res = store.step(1 / 60);
    if (res.snapshot.completion.won) break;
  }
  snap = store.getSnapshot();
  assert.strictEqual(snap.completion.phase, store.PHASES.WON);
  assert.strictEqual(snap.level.highestUnlocked, 2);
}

function testLevelOneTutorial() {
  const folio = Levels.FOLIOS[0];
  assert.strictEqual(folio.tutorial.enabled, true);
  assert.ok(folio.tutorial.target.includes('+15'));
  assert.ok(folio.tutorial.beam.includes('A') && folio.tutorial.beam.includes('D'));
  assert.ok(folio.tutorial.bobs.includes('Q') && folio.tutorial.bobs.includes('E'));
  assert.ok(folio.tutorial.confirmation.includes('Steady Brake') || folio.tutorial.confirmation.includes('Space'));

  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });
  const snap = store.startGame();
  assert.strictEqual(snap.tutorial.enabled, true);
  assert.ok(snap.instruction.includes('Tutorial'));
  assert.ok(snap.instruction.includes('Target'));
}

function testVoidChronicleChallengeAndProgression() {
  const challenge = Levels.FOLIOS[8];
  assert.strictEqual(challenge.id, 9);
  assert.strictEqual(challenge.roman, 'IX');
  assert.strictEqual(challenge.targets.length, 4);
  assert.strictEqual(new Set(challenge.targets.map(function (target) { return target.angle; })).size, 4);
  assert.ok(challenge.tolerance < Levels.FOLIOS[7].tolerance);
  assert.ok(challenge.bobSafeHalfWidth < Levels.FOLIOS[7].bobSafeHalfWidth);
  assert.ok(challenge.pendulumSafeDeg < Levels.FOLIOS[7].pendulumSafeDeg);
  assert.ok(challenge.holdDuration > Levels.FOLIOS[7].holdDuration);

  const storage = createMockStorage();
  let progress = Storage.defaultProgress();
  for (let folioId = 1; folioId <= Levels.FOLIOS.length; folioId += 1) {
    progress = Storage.recordFolioResult(
      progress,
      folioId,
      folioId === 9 ? 13200 : 1000 * folioId,
      folioId === 9 ? 3 : 1,
      Levels.FOLIOS.length
    );
  }
  Storage.saveProgress(progress, storage);
  const loaded = Storage.loadProgress(storage);
  assert.strictEqual(loaded.folios[9].seals, 3);
  assert.strictEqual(loaded.highestUnlocked, 9);
}

function testCompletionTransitionsAndTimerStop() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });

  store.loadLevel(0, true);
  const beforeNext = store.getSnapshot();
  assert.strictEqual(beforeNext.completion.isCompleted, false);
  const blocked = store.nextLevel();
  assert.strictEqual(blocked.completion.phase, store.PHASES.PLAYING);

  store.setPointer(true, 15);
  for (let i = 0; i < 180 && !store.getSnapshot().completion.isCompleted; i += 1) {
    store.step(1 / 60);
  }
  let snap = store.getSnapshot();
  assert.strictEqual(snap.completion.won, true);
  assert.strictEqual(snap.completion.details.completedTargets, snap.completion.details.totalTargets);
  assert.strictEqual(snap.completion.details.waxSeals >= 1, true);
  const frozenTime = snap.timer.timeLeft;
  store.step(1);
  snap = store.getSnapshot();
  assert.strictEqual(snap.timer.timeLeft, frozenTime);
  assert.strictEqual(snap.completion.isActivelyRunning, false);

  const advanced = store.nextLevel();
  assert.strictEqual(advanced.level.id, 2);
  assert.strictEqual(advanced.completion.phase, store.PHASES.PLAYING);
}

function testPauseResumeRetryAndFrozenLifecycle() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });
  store.loadLevel(0, true);

  const beforePause = store.getSnapshot().timer.timeLeft;
  store.step(0.05);
  const afterStep = store.getSnapshot().timer.timeLeft;
  assert.ok(afterStep < beforePause);

  store.pause(false);
  const pausedTime = store.getSnapshot().timer.timeLeft;
  for (let i = 0; i < 60; i += 1) store.step(0.05);
  assert.strictEqual(store.getSnapshot().timer.timeLeft, pausedTime);

  store.resume();
  store.step(0.05);
  assert.ok(store.getSnapshot().timer.timeLeft < pausedTime);

  const retry = store.restartLevel();
  assert.strictEqual(retry.timer.timeLeft, retry.timer.timeLimit);
  assert.strictEqual(retry.lives.current, retry.lives.max);
  assert.strictEqual(retry.score.current, 0);
  assert.strictEqual(retry.lineProgress.holdPercent, 0);

  store.setPointer(true, 15);
  for (let i = 0; i < 180 && !store.getSnapshot().completion.isCompleted; i += 1) {
    store.step(1 / 60);
  }
  const won = store.getSnapshot();
  assert.strictEqual(won.completion.won, true);
  const wonTime = won.timer.timeLeft;
  const wonScore = won.score.current;
  const wonLives = won.lives.current;
  store.step(1);
  const afterCompletion = store.getSnapshot();
  assert.strictEqual(afterCompletion.timer.timeLeft, wonTime);
  assert.strictEqual(afterCompletion.score.current, wonScore);
  assert.strictEqual(afterCompletion.lives.current, wonLives);
}

function testAllFolioTargetCompletion() {
  for (let folioIndex = 0; folioIndex < Levels.FOLIOS.length; folioIndex += 1) {
    const folio = JSON.parse(JSON.stringify(Levels.FOLIOS[folioIndex]));
    folio.inkBlots = [];
    if (folio.inkDrops) folio.inkDrops.enabled = false;

    const state = Physics.createLevelState(folio);
    for (let phase = 0; phase < folio.targets.length && state.status === 'playing'; phase += 1) {
      const target = folio.targets[phase];
      let reachedNextPhase = false;

      for (let i = 0; i < 800 && state.status === 'playing'; i += 1) {
        Physics.stepSimulation(state, 1 / 60, {
          tiltInput: 0,
          bobInput: 0,
          fineMode: false,
          pointerTargetAngle: target.angle
        });
        if (state.targetIndex > phase || state.status === 'won') {
          reachedNextPhase = true;
          break;
        }
      }

      assert.strictEqual(reachedNextPhase, true,
        `Folio ${folio.roman} target ${target.angle}° should complete`);
    }

    assert.strictEqual(state.status, 'won',
      `Folio ${folio.roman} should complete with all unique targets`);
  }
}

function testFinalGrandVictoryTransition() {
  const storage = createMockStorage();
  let progress = Storage.defaultProgress();
  for (let folioId = 1; folioId <= Levels.FOLIOS.length; folioId += 1) {
    progress = Storage.recordFolioResult(progress, folioId, 1000 + folioId * 100, 3, 9);
  }
  Storage.saveProgress(progress, storage);

  const finalFolio = Levels.FOLIOS[8];
  const originalInkBlots = finalFolio.inkBlots;
  const originalDropsEnabled = finalFolio.inkDrops.enabled;
  finalFolio.inkBlots = [];
  finalFolio.inkDrops.enabled = false;

  try {
    const store = State.createStore({
      Levels,
      Physics,
      Storage,
      storageBackend: storage
    });
    let snap = store.startGame();
    assert.strictEqual(snap.level.id, 9);

    for (let phase = 0; phase < finalFolio.targets.length && snap.completion.phase === store.PHASES.PLAYING; phase += 1) {
      const targetAngle = finalFolio.targets[phase].angle;
      store.setPointer(true, targetAngle);
      for (let i = 0; i < 800 && snap.completion.phase === store.PHASES.PLAYING; i += 1) {
        snap = store.step(1 / 60).snapshot;
        if (snap.lineProgress.phaseIndex > phase || snap.completion.grandComplete) break;
      }
    }

    assert.strictEqual(snap.completion.phase, store.PHASES.GRAND);
    assert.strictEqual(snap.completion.grandComplete, true);
    assert.strictEqual(snap.lineProgress.overallPercent, 100);
  } finally {
    finalFolio.inkBlots = originalInkBlots;
    finalFolio.inkDrops.enabled = originalDropsEnabled;
  }
}

function testReplayPreservesUnlockAndLevelReset() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });
  store.loadLevel(0, true);
  store.setPointer(true, 15);
  for (let i = 0; i < 180 && !store.getSnapshot().completion.isCompleted; i += 1) {
    store.step(1 / 60);
  }

  const completed = store.getSnapshot();
  assert.strictEqual(completed.completion.won, true);
  assert.strictEqual(completed.level.highestUnlocked, 2);

  const replay = store.restartLevel();
  assert.strictEqual(replay.level.id, 1);
  assert.strictEqual(replay.level.highestUnlocked, 2);
  assert.strictEqual(replay.completion.phase, store.PHASES.PLAYING);
  assert.strictEqual(replay.timer.timeLeft, replay.timer.timeLimit);
  assert.strictEqual(replay.lineProgress.holdPercent, 0);
  assert.strictEqual(replay.progress.folios[1].completed, true);

  const directLockedLoad = store.loadLevel(8, true);
  assert.strictEqual(directLockedLoad.level.id, 2);

  let progress = Storage.defaultProgress();
  progress = Storage.recordFolioResult(progress, 1, 2100, 1, 9);
  progress = Storage.recordFolioResult(progress, 2, 3450, 2, 9);
  const storage = createMockStorage();
  Storage.saveProgress(progress, storage);
  const reloaded = Storage.loadProgress(storage);
  assert.strictEqual(reloaded.highestUnlocked, 3);
  assert.strictEqual(reloaded.folios[1].completed, true);
  assert.strictEqual(reloaded.folios[2].completed, true);
}

function testDomWiringAndPaths() {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');

  const idMatches = [...mainJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(idMatches.length > 25);
  idMatches.forEach((id) => {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id} in index.html`);
  });

  const refMatches = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refMatches.length >= 11);
  refMatches.forEach((rel) => {
    const abs = path.join(root, rel.replace('./', ''));
    assert.ok(fs.existsSync(abs), `Missing referenced file: ${rel}`);
  });
}

testLevelsSchemaAndUniqueTargets();
testSignedDegreeFormatting();
testBalanceMatchingAndStability();
testProgressOnlyFromRealBalance();
testImmediateTiltAndStability();
testBeamRotationAndTargetHold();
testGravityShiftAndCounterpoise();
testInkBlotDropsAndLives();
testTimerExpirationAndBrake();
testCentralizedStateAndInstructions();
testLevelOneTutorial();
testVoidChronicleChallengeAndProgression();
testCompletionTransitionsAndTimerStop();
testPauseResumeRetryAndFrozenLifecycle();
testAllFolioTargetCompletion();
testFinalGrandVictoryTransition();
testReplayPreservesUnlockAndLevelReset();
testDomWiringAndPaths();

console.log('All Chronicle Inclinometer tests passed!');
