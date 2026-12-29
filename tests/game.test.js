'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const Levels = require('../js/levels.js');
const Physics = require('../js/physics.js');
const Storage = require('../js/storage.js');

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

  // Steer beam toward +15° target using pointerTargetAngle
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

  // Advance beyond one gravity cycle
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

  // Hold inside ink blot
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

  // Force a direct drop hit at center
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
  const mockStore = {};
  const apiStore = {
    getItem: (k) => (k in mockStore ? mockStore[k] : null),
    setItem: (k, v) => { mockStore[k] = String(v); }
  };
  let prog = Storage.loadProgress(apiStore);
  assert.strictEqual(prog.highestUnlocked, 1);
  prog = Storage.recordFolioResult(prog, 1, 2200, 3, 8);
  Storage.saveProgress(prog, apiStore);
  const reloaded = Storage.loadProgress(apiStore);
  assert.strictEqual(reloaded.highestUnlocked, 2);
  assert.strictEqual(reloaded.folios[1].seals, 3);
}

function testDomWiringAndPaths() {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');

  // Every getElementById in main.js must exist in index.html
  const idMatches = [...mainJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(idMatches.length > 20);
  idMatches.forEach((id) => {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id} in index.html`);
  });

  // Every relative ./ asset/css/js reference in index.html must exist on disk
  const refMatches = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refMatches.length >= 10);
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
testDomWiringAndPaths();

console.log('All Chronicle Inclinometer tests passed!');
