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

function testLevelsSchema() {
  assert.strictEqual(Levels.FOLIOS.length, 8, 'Expected 8 Folios');
  Levels.FOLIOS.forEach((f, idx) => {
    assert.strictEqual(f.id, idx + 1);
    assert.ok(f.title && f.lore);
    assert.ok(f.timeLimit > 0);
    assert.ok(f.tolerance > 0);
    assert.ok(f.targets.length >= 1);
    assert.strictEqual(f.sealThresholds.length, 3);
  });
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

function testInkBlotAndDropHazards() {
  const folio5 = Levels.FOLIOS[4];
  const state = Physics.createLevelState(folio5);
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
  assert.ok(state.integrity < 100, 'Ink blot should reduce manuscript integrity');

  state.drops.push({ id: 999, x: 0, y: 0, vx: 0, vy: 0.4, r: 0.05 });
  const prevIntegrity = state.integrity;
  Physics.stepSimulation(state, 1 / 60, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.ok(state.integrity < prevIntegrity, 'Droplet hit should reduce integrity');
}

function testTimerExpirationAndBrake() {
  const folio1 = Levels.FOLIOS[0];
  const state = Physics.createLevelState(folio1);
  assert.strictEqual(Physics.triggerSteadyBrake(state), true);
  assert.ok(state.brakeCharge < 1);

  state.timeLeft = 0.02;
  Physics.stepSimulation(state, 0.05, { tiltInput: 0, bobInput: 0, fineMode: false });
  assert.strictEqual(state.status, 'lost');
}

function testStoragePersistence() {
  const apiStore = createMockStorage();
  let prog = Storage.loadProgress(apiStore);
  assert.strictEqual(prog.highestUnlocked, 1);
  prog = Storage.recordFolioResult(prog, 1, 2200, 3, 8);
  Storage.saveProgress(prog, apiStore);
  const reloaded = Storage.loadProgress(apiStore);
  assert.strictEqual(reloaded.highestUnlocked, 2);
  assert.strictEqual(reloaded.folios[1].seals, 3);
}

function testCentralizedStateManagement() {
  const store = State.createStore({
    Levels,
    Physics,
    Storage,
    storageBackend: createMockStorage()
  });

  // Initial state is title, cannot pause while on title
  let snap = store.getSnapshot();
  assert.strictEqual(snap.completion.phase, store.PHASES.TITLE);
  assert.strictEqual(snap.pause.canPause, false);
  assert.strictEqual(snap.level.id, 1);

  // Start game connects level, angles, balance, bobs, timer, score, lineProgress
  snap = store.startGame();
  assert.strictEqual(snap.completion.phase, store.PHASES.PLAYING);
  assert.strictEqual(snap.completion.isActivelyRunning, true);
  assert.strictEqual(snap.targetAngle, 15);
  assert.strictEqual(typeof snap.currentAngle, 'number');
  assert.strictEqual(snap.lineProgress.phaseIndex, 0);
  assert.strictEqual(snap.lineProgress.totalPhases, 1);
  assert.strictEqual(snap.timer.timeLeft, 55);

  // Actions & input hygiene on pause / modal
  store.setKey('KeyD', true);
  store.setHoldTilt(1);
  assert.strictEqual(store.getSnapshot().actions.tiltInput, 1);

  snap = store.openModal('codex');
  assert.strictEqual(snap.pause.isPaused, true);
  assert.strictEqual(snap.pause.pausedByModal, true);
  assert.strictEqual(snap.actions.tiltInput, 0, 'Inputs must clear on modal pause');
  assert.strictEqual(store.step(0.1).stepped, false, 'Simulation must not advance while modal paused');

  snap = store.closeModal();
  assert.strictEqual(snap.completion.phase, store.PHASES.PLAYING);
  assert.strictEqual(snap.pause.isPaused, false);

  // Drive Folio I to completion via pointer action and verify state transition + persistence
  store.setPointer(true, 15);
  for (let i = 0; i < 240; i += 1) {
    const res = store.step(1 / 60);
    if (res.snapshot.completion.won) break;
  }
  snap = store.getSnapshot();
  assert.strictEqual(snap.completion.phase, store.PHASES.WON);
  assert.strictEqual(snap.completion.isCompleted, true);
  assert.strictEqual(snap.level.highestUnlocked, 2);
  assert.ok(snap.score.totalScore > 0);
}

function testDomWiringAndPaths() {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');

  const idMatches = [...mainJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(idMatches.length > 20);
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

testLevelsSchema();
testBeamRotationAndTargetHold();
testGravityShiftAndCounterpoise();
testInkBlotAndDropHazards();
testTimerExpirationAndBrake();
testStoragePersistence();
testCentralizedStateManagement();
testDomWiringAndPaths();

console.log('All Chronicle Inclinometer tests passed!');
