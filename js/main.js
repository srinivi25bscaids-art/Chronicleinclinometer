(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    const Levels = global.ChronicleLevels;
    const Physics = global.ChroniclePhysics;
    const Audio = global.ChronicleAudio;
    const Storage = global.ChronicleStorage;
    const RendererLib = global.ChronicleRenderer;

    const canvas = document.getElementById('inclinometer-canvas');
    const renderer = RendererLib.createRenderer(canvas, Physics);
    const audio = Audio.createAudioEngine();

    let progress = Storage.loadProgress();
    audio.setEnabled(progress.audioEnabled);

    let currentFolioIndex = 0;
    let gameState = Physics.createLevelState(Levels.FOLIOS[0]);
    let screenMode = 'title'; // 'title' | 'playing' | 'paused' | 'won' | 'lost' | 'grand'
    let modalOpen = null; // null | 'levels' | 'codex'
    let lastTimestamp = 0;

    // Input State
    const keysDown = new Set();
    let holdTiltDir = 0;
    let holdBobDir = 0;
    let fineToggle = false;
    let pointerActive = false;
    let pointerTargetAngle = null;

    // DOM Elements
    const el = {
      headerFolioLabel: document.getElementById('header-folio-label'),
      hudPhase: document.getElementById('hud-phase'),
      hudTarget: document.getElementById('hud-target'),
      hudBeam: document.getElementById('hud-beam'),
      hudTolerance: document.getElementById('hud-tolerance'),
      hudPlumb: document.getElementById('hud-plumb'),
      hudHoldPct: document.getElementById('hud-hold-pct'),
      barHold: document.getElementById('bar-hold'),
      hudLockStatus: document.getElementById('hud-lock-status'),
      hudGravTimer: document.getElementById('hud-grav-timer'),
      hudGravAngle: document.getElementById('hud-grav-angle'),
      hudGravStrength: document.getElementById('hud-grav-strength'),
      hudSlider: document.getElementById('hud-slider'),
      hudStreak: document.getElementById('hud-streak'),
      hudScore: document.getElementById('hud-score'),
      hudTimer: document.getElementById('hud-timer'),
      hudPurity: document.getElementById('hud-purity'),
      hudPurityLabel: document.getElementById('hud-purity-bar-label'),
      barPurity: document.getElementById('bar-purity'),
      hudBrakeLabel: document.getElementById('hud-brake-label'),
      barBrake: document.getElementById('bar-brake'),
      hudDifficulty: document.getElementById('hud-difficulty'),
      hudLore: document.getElementById('hud-lore'),
      hudEvents: document.getElementById('hud-events'),
      hudTotalSeals: document.getElementById('hud-total-seals'),
      hudTotalScore: document.getElementById('hud-total-score'),
      hudBestScore: document.getElementById('hud-best-score'),

      btnCodex: document.getElementById('btn-codex'),
      btnLevels: document.getElementById('btn-levels'),
      btnAudio: document.getElementById('btn-audio'),
      btnPause: document.getElementById('btn-pause'),
      btnRestart: document.getElementById('btn-restart'),

      btnTiltLeft: document.getElementById('btn-tilt-left'),
      btnTiltRight: document.getElementById('btn-tilt-right'),
      btnFineMode: document.getElementById('btn-fine-mode'),
      btnDampen: document.getElementById('btn-dampen'),
      btnBobLeft: document.getElementById('btn-bob-left'),
      btnBobRight: document.getElementById('btn-bob-right'),

      overlayTitle: document.getElementById('overlay-title'),
      overlayPause: document.getElementById('overlay-pause'),
      overlayVictory: document.getElementById('overlay-victory'),
      overlayFail: document.getElementById('overlay-fail'),
      overlayGrand: document.getElementById('overlay-grand-victory'),
      modalLevels: document.getElementById('modal-levels'),
      modalCodex: document.getElementById('modal-codex'),

      btnStartGame: document.getElementById('btn-start-game'),
      btnOpenLevels: document.getElementById('btn-open-levels'),
      btnOpenCodex: document.getElementById('btn-open-codex'),

      btnResume: document.getElementById('btn-resume'),
      btnPauseRestart: document.getElementById('btn-pause-restart'),
      btnPauseLevels: document.getElementById('btn-pause-levels'),

      victorySubtitle: document.getElementById('victory-subtitle'),
      victorySeals: document.getElementById('victory-seals'),
      victoryBreakdown: document.getElementById('victory-breakdown'),
      btnNextLevel: document.getElementById('btn-next-level'),
      btnVictoryReplay: document.getElementById('btn-victory-replay'),
      btnVictoryLevels: document.getElementById('btn-victory-levels'),

      failReason: document.getElementById('fail-reason'),
      btnFailRetry: document.getElementById('btn-fail-retry'),
      btnFailLevels: document.getElementById('btn-fail-levels'),

      grandSummary: document.getElementById('grand-summary'),
      btnGrandReplay: document.getElementById('btn-grand-replay'),
      btnGrandLevels: document.getElementById('btn-grand-levels'),

      folioGrid: document.getElementById('folio-grid'),
      btnCloseLevels: document.getElementById('btn-close-levels'),
      btnCloseCodex: document.getElementById('btn-close-codex'),
      btnResetProgress: document.getElementById('btn-reset-progress')
    };

    function formatSignedDeg(val) {
      const sign = val >= 0 ? '+' : '';
      return sign + val.toFixed(1) + '°';
    }

    function pushMarginaliaEvent(text) {
      const li = document.createElement('li');
      li.textContent = text;
      el.hudEvents.prepend(li);
      while (el.hudEvents.children.length > 5) {
        el.hudEvents.removeChild(el.hudEvents.lastElementChild);
      }
    }

    function syncOverlays() {
      el.overlayTitle.hidden = screenMode !== 'title' || modalOpen !== null;
      el.overlayPause.hidden = screenMode !== 'paused' || modalOpen !== null;
      el.overlayVictory.hidden = screenMode !== 'won' || modalOpen !== null;
      el.overlayFail.hidden = screenMode !== 'lost' || modalOpen !== null;
      el.overlayGrand.hidden = screenMode !== 'grand' || modalOpen !== null;
      el.modalLevels.hidden = modalOpen !== 'levels';
      el.modalCodex.hidden = modalOpen !== 'codex';
    }

    function updateAudioButton() {
      const on = audio.isEnabled();
      el.btnAudio.textContent = on ? 'Chimes: On' : 'Chimes: Off';
      el.btnAudio.setAttribute('aria-pressed', String(on));
      el.btnAudio.classList.toggle('is-on', on);
    }

    function updateFineButton() {
      const active = fineToggle || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
      el.btnFineMode.classList.toggle('is-on', active);
      el.btnFineMode.setAttribute('aria-pressed', String(active));
    }

    function renderLevelGrid() {
      el.folioGrid.innerHTML = '';
      for (let i = 0; i < Levels.FOLIOS.length; i += 1) {
        const folio = Levels.FOLIOS[i];
        const unlocked = folio.id <= progress.highestUnlocked;
        const record = progress.folios[folio.id] || { bestScore: 0, seals: 0 };

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'folio-tile';
        btn.disabled = !unlocked;

        const sealsText = unlocked
          ? '★'.repeat(record.seals) + '☆'.repeat(3 - record.seals)
          : 'Locked';

        btn.innerHTML =
          `<span class="folio-tile__num">Folio ${folio.roman}</span>` +
          `<span class="folio-tile__title">${folio.title}</span>` +
          `<span class="folio-tile__meta"><span>${sealsText}</span><span>${record.bestScore} pts</span></span>`;

        if (unlocked) {
          btn.addEventListener('click', function () {
            audio.playClick();
            modalOpen = null;
            startFolio(i);
          });
        }

        el.folioGrid.appendChild(btn);
      }
    }

    function updateLedgerHud() {
      const summary = Storage.summarizeProgress(progress);
      const maxSeals = Levels.FOLIOS.length * 3;
      const currentRecord = progress.folios[gameState.folio.id] || { bestScore: 0 };
      el.hudTotalSeals.textContent = `${summary.totalSeals} / ${maxSeals} Seals`;
      el.hudTotalScore.textContent = `${summary.totalScore}`;
      el.hudBestScore.textContent = `${currentRecord.bestScore}`;
    }

    function startFolio(index) {
      currentFolioIndex = Physics.clamp(index, 0, Levels.FOLIOS.length - 1);
      const folio = Levels.FOLIOS[currentFolioIndex];
      gameState = Physics.createLevelState(folio);
      screenMode = 'playing';
      modalOpen = null;
      pointerActive = false;
      pointerTargetAngle = null;
      holdTiltDir = 0;
      holdBobDir = 0;

      el.headerFolioLabel.textContent = `Folio ${folio.roman} — ${folio.title}`;
      el.hudDifficulty.textContent = folio.roman;
      el.hudLore.textContent = folio.lore;
      el.hudEvents.innerHTML = '';
      pushMarginaliaEvent(`Folio ${folio.roman} opened (${folio.targets.length} target seal${folio.targets.length > 1 ? 's' : ''}).`);

      el.btnBobLeft.disabled = !folio.hasSliderBob;
      el.btnBobRight.disabled = !folio.hasSliderBob;

      updateLedgerHud();
      syncOverlays();
      updateHud();
    }

    function openVictoryOverlay() {
      const bd = gameState.victoryBreakdown;
      const folio = gameState.folio;

      progress = Storage.recordFolioResult(
        progress,
        folio.id,
        bd.totalScore,
        bd.seals,
        Levels.FOLIOS.length
      );
      Storage.saveProgress(progress);
      updateLedgerHud();

      if (folio.id === Levels.FOLIOS.length) {
        screenMode = 'grand';
        const summary = Storage.summarizeProgress(progress);
        el.grandSummary.innerHTML =
          `<div class="score-row"><span>Final Folio Score</span><span>${bd.totalScore} pts</span></div>` +
          `<div class="score-row"><span>Wax Seals Collected</span><span>${summary.totalSeals} / ${Levels.FOLIOS.length * 3}</span></div>` +
          `<div class="score-row score-row--total"><span>Chronicle Total</span><span>${summary.totalScore} pts</span></div>`;
        audio.playVictory();
        syncOverlays();
        return;
      }

      screenMode = 'won';
      el.victorySubtitle.textContent = `Folio ${folio.roman} — ${folio.title} sealed in gold.`;
      el.victorySeals.innerHTML = '';
      for (let s = 1; s <= 3; s += 1) {
        const img = document.createElement('img');
        img.src = './assets/textures/brass-seal.svg';
        img.alt = s <= bd.seals ? 'Earned Wax Seal' : 'Unearned Wax Seal';
        img.className = 'wax-seal-icon' + (s <= bd.seals ? '' : ' is-unearned');
        el.victorySeals.appendChild(img);
      }

      el.victoryBreakdown.innerHTML =
        `<div class="score-row"><span>Folio Base</span><span>${bd.baseScore}</span></div>` +
        `<div class="score-row"><span>Phase Streak Bonus</span><span>${bd.phaseScore}</span></div>` +
        `<div class="score-row"><span>Accuracy Bonus</span><span>${bd.accuracyBonus}</span></div>` +
        `<div class="score-row"><span>Sandglass Bonus</span><span>${bd.timeBonus}</span></div>` +
        `<div class="score-row"><span>Vellum Purity Bonus</span><span>${bd.purityBonus}</span></div>` +
        `<div class="score-row score-row--total"><span>Total Folio Score</span><span>${bd.totalScore} pts</span></div>`;

      audio.playVictory();
      syncOverlays();
    }

    function openFailOverlay() {
      screenMode = 'lost';
      el.failReason.textContent = gameState.failReason || 'Calibration could not be completed in time.';
      audio.playFail();
      syncOverlays();
    }

    function updateHud() {
      const target = Physics.getActiveTarget(gameState);
      el.hudPhase.textContent = `Phase ${gameState.targetIndex + 1} / ${gameState.folio.targets.length}`;
      el.hudTarget.textContent = formatSignedDeg(target.angle);
      el.hudBeam.textContent = formatSignedDeg(gameState.beamAngle);
      el.hudBeam.className = 'readout-value ' + (gameState.inAngleZone ? 'readout-value--good' : '');
      el.hudTolerance.textContent = `±${gameState.folio.tolerance.toFixed(1)}°`;

      el.hudPlumb.textContent = gameState.plumbSettled ? 'Steady' : 'Swaying';
      el.hudPlumb.className = 'readout-value ' + (gameState.plumbSettled ? 'readout-value--good' : 'readout-value--warn');

      const pct = Math.round(gameState.holdProgress * 100);
      el.hudHoldPct.textContent = `${pct}%`;
      el.barHold.style.width = `${pct}%`;

      el.hudLockStatus.className = 'status-pill';
      if (gameState.inInkBlot) {
        el.hudLockStatus.textContent = 'Ink Interference! Steer clear of blot';
        el.hudLockStatus.classList.add('is-danger');
      } else if (!gameState.inAngleZone) {
        el.hudLockStatus.textContent = `Align beam to ${formatSignedDeg(target.angle)}`;
      } else if (!gameState.plumbSettled) {
        el.hudLockStatus.textContent = 'Calm the plumb bob (Space for Brake)';
      } else if (!gameState.sliderBalanced) {
        el.hudLockStatus.textContent = 'Trim counterpoise bob to center (Q/E)';
      } else {
        el.hudLockStatus.textContent = 'Holding Equilibrium Seal...';
        el.hudLockStatus.classList.add('is-locked');
      }

      el.hudGravAngle.textContent = formatSignedDeg(gameState.gravityAngle);
      el.hudGravStrength.textContent = `${gameState.gravityStrength.toFixed(2)}g`;
      el.hudGravTimer.textContent = gameState.gravityEnabled
        ? `Shift ${Math.max(0, gameState.gravityCycleTimer).toFixed(1)}s`
        : 'Stable';

      if (!gameState.folio.hasSliderBob) {
        el.hudSlider.textContent = 'Inactive';
        el.hudSlider.className = 'readout-value';
      } else {
        el.hudSlider.textContent = gameState.sliderBalanced
          ? 'Balanced'
          : (gameState.sliderPos > 0 ? 'Heavy Right' : 'Heavy Left');
        el.hudSlider.className = 'readout-value ' + (gameState.sliderBalanced ? 'readout-value--good' : 'readout-value--warn');
      }

      el.hudStreak.textContent = `${gameState.streak.toFixed(1)}×`;
      el.hudScore.textContent = `${gameState.score} pts`;
      el.hudTimer.textContent = `${gameState.timeLeft.toFixed(1)}s`;
      el.hudTimer.className = 'readout-value ' + (gameState.timeLeft <= 10 ? 'readout-value--target' : '');

      const purity = Math.round(gameState.integrity);
      el.hudPurity.textContent = `${purity}%`;
      el.hudPurity.className = 'readout-value ' + (purity > 55 ? 'readout-value--good' : purity > 25 ? 'readout-value--warn' : 'readout-value--target');
      el.barPurity.style.width = `${purity}%`;
      el.hudPurityLabel.textContent = purity >= 90 ? 'Unblemished' : purity >= 50 ? 'Smudged' : 'Imperiled';

      const brakePct = Math.round(gameState.brakeCharge * 100);
      el.barBrake.style.width = `${brakePct}%`;
      el.hudBrakeLabel.textContent = gameState.brakeCharge >= 0.45 ? 'Ready' : 'Charging';
      el.btnDampen.disabled = gameState.brakeCharge < 0.45 || screenMode !== 'playing';
    }

    function computeInput() {
      let tiltInput = holdTiltDir;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) tiltInput -= 1;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) tiltInput += 1;

      let bobInput = holdBobDir;
      if (keysDown.has('KeyQ')) bobInput -= 1;
      if (keysDown.has('KeyE')) bobInput += 1;

      const fineMode = fineToggle || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');

      return {
        tiltInput: Physics.clamp(tiltInput, -1, 1),
        bobInput: Physics.clamp(bobInput, -1, 1),
        fineMode,
        pointerTargetAngle: pointerActive ? pointerTargetAngle : null
      };
    }

    function tick(timestamp) {
      if (!lastTimestamp) lastTimestamp = timestamp;
      const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;

      if (screenMode === 'playing' && modalOpen === null) {
        const input = computeInput();
        Physics.stepSimulation(gameState, dt, input);

        for (let i = 0; i < gameState.lastEvents.length; i += 1) {
          const ev = gameState.lastEvents[i];
          pushMarginaliaEvent(ev.text);
          if (ev.type === 'gravity') audio.playGravityShift();
          else if (ev.type === 'ink') audio.playInkHit();
          else if (ev.type === 'phase') audio.playPhaseSeal();
        }

        if (gameState.status === 'won') {
          openVictoryOverlay();
        } else if (gameState.status === 'lost') {
          openFailOverlay();
        }
        updateHud();
      }

      renderer.render(gameState);
      requestAnimationFrame(tick);
    }

    // Bind Holdable Control Deck Buttons
    function bindHoldButton(btn, onStart, onStop) {
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        audio.playClick();
        onStart();
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (evName) {
        btn.addEventListener(evName, function () {
          onStop();
        });
      });
    }

    bindHoldButton(el.btnTiltLeft, function () { holdTiltDir = -1; }, function () { if (holdTiltDir < 0) holdTiltDir = 0; });
    bindHoldButton(el.btnTiltRight, function () { holdTiltDir = 1; }, function () { if (holdTiltDir > 0) holdTiltDir = 0; });
    bindHoldButton(el.btnBobLeft, function () { holdBobDir = -1; }, function () { if (holdBobDir < 0) holdBobDir = 0; });
    bindHoldButton(el.btnBobRight, function () { holdBobDir = 1; }, function () { if (holdBobDir > 0) holdBobDir = 0; });

    el.btnFineMode.addEventListener('click', function () {
      fineToggle = !fineToggle;
      audio.playClick();
      updateFineButton();
    });

    el.btnDampen.addEventListener('click', function () {
      if (screenMode === 'playing' && Physics.triggerSteadyBrake(gameState)) {
        audio.playBrake();
        pushMarginaliaEvent('Brass Steady Brake engaged.');
        updateHud();
      }
    });

    // Pointer Drag directly on Canvas
    canvas.addEventListener('pointerdown', function (e) {
      if (screenMode !== 'playing' || modalOpen !== null) return;
      pointerActive = true;
      pointerTargetAngle = renderer.pointerEventToAngle(e.clientX, e.clientY);
      if (canvas.setPointerCapture) {
        canvas.setPointerCapture(e.pointerId);
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointerActive) return;
      pointerTargetAngle = renderer.pointerEventToAngle(e.clientX, e.clientY);
    });

    function releasePointer() {
      pointerActive = false;
      pointerTargetAngle = null;
    }

    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);

    // Header & Modal Buttons
    el.btnStartGame.addEventListener('click', function () {
      audio.playClick();
      startFolio(Math.max(0, progress.highestUnlocked - 1));
    });

    function openLevelsModal() {
      audio.playClick();
      renderLevelGrid();
      modalOpen = 'levels';
      syncOverlays();
    }

    function openCodexModal() {
      audio.playClick();
      modalOpen = 'codex';
      syncOverlays();
    }

    el.btnLevels.addEventListener('click', openLevelsModal);
    el.btnOpenLevels.addEventListener('click', openLevelsModal);
    el.btnPauseLevels.addEventListener('click', openLevelsModal);
    el.btnVictoryLevels.addEventListener('click', openLevelsModal);
    el.btnFailLevels.addEventListener('click', openLevelsModal);
    el.btnGrandLevels.addEventListener('click', openLevelsModal);

    el.btnCodex.addEventListener('click', openCodexModal);
    el.btnOpenCodex.addEventListener('click', openCodexModal);

    el.btnCloseLevels.addEventListener('click', function () {
      audio.playClick();
      modalOpen = null;
      syncOverlays();
    });

    el.btnCloseCodex.addEventListener('click', function () {
      audio.playClick();
      modalOpen = null;
      syncOverlays();
    });

    el.btnResetProgress.addEventListener('click', function () {
      progress = Storage.clearProgress();
      audio.setEnabled(progress.audioEnabled);
      updateAudioButton();
      updateLedgerHud();
      renderLevelGrid();
      audio.playClick();
      pushMarginaliaEvent('Chronicle ledger cleared.');
    });

    el.btnAudio.addEventListener('click', function () {
      const nextState = !audio.isEnabled();
      audio.setEnabled(nextState);
      progress.audioEnabled = nextState;
      Storage.saveProgress(progress);
      updateAudioButton();
      if (nextState) audio.playClick();
    });

    function togglePause() {
      if (modalOpen !== null) {
        modalOpen = null;
        syncOverlays();
        return;
      }
      if (screenMode === 'playing') {
        screenMode = 'paused';
        audio.playClick();
        syncOverlays();
      } else if (screenMode === 'paused') {
        screenMode = 'playing';
        audio.playClick();
        syncOverlays();
      }
    }

    el.btnPause.addEventListener('click', togglePause);
    el.btnResume.addEventListener('click', togglePause);

    function restartCurrent() {
      audio.playClick();
      startFolio(currentFolioIndex);
    }

    el.btnRestart.addEventListener('click', restartCurrent);
    el.btnPauseRestart.addEventListener('click', restartCurrent);
    el.btnVictoryReplay.addEventListener('click', restartCurrent);
    el.btnFailRetry.addEventListener('click', restartCurrent);

    el.btnNextLevel.addEventListener('click', function () {
      audio.playClick();
      startFolio(currentFolioIndex + 1);
    });

    el.btnGrandReplay.addEventListener('click', function () {
      audio.playClick();
      startFolio(0);
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keysDown.add(e.code);

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        updateFineButton();
      } else if (e.code === 'Space' && !e.repeat && screenMode === 'playing' && modalOpen === null) {
        if (Physics.triggerSteadyBrake(gameState)) {
          audio.playBrake();
          pushMarginaliaEvent('Brass Steady Brake engaged.');
          updateHud();
        }
      } else if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
        togglePause();
      } else if (e.code === 'KeyR' && !e.repeat && screenMode !== 'title' && modalOpen === null) {
        restartCurrent();
      }
    });

    window.addEventListener('keyup', function (e) {
      keysDown.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        updateFineButton();
      }
    });

    window.addEventListener('resize', renderer.resize);

    // Boot
    renderer.resize();
    updateAudioButton();
    updateFineButton();
    updateLedgerHud();
    updateHud();
    syncOverlays();
    requestAnimationFrame(tick);
  });
})(typeof window !== 'undefined' ? window : globalThis);
