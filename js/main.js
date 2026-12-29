(function (global) {
  'use strict';

  function bootChronicle() {
    if (typeof global.__chronicleCleanup === 'function') {
      global.__chronicleCleanup();
    }

    const Levels = global.ChronicleLevels;
    const Physics = global.ChroniclePhysics;
    const Audio = global.ChronicleAudio;
    const Storage = global.ChronicleStorage;
    const RendererLib = global.ChronicleRenderer;
    const StateLib = global.ChronicleState;

    const canvas = document.getElementById('inclinometer-canvas');
    const renderer = RendererLib.createRenderer(canvas, Physics);
    const audio = Audio.createAudioEngine();

    const store = StateLib.createStore({
      Levels: Levels,
      Physics: Physics,
      Storage: Storage
    });
    global.__chronicleStore = store;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const listenerOpts = controller ? { signal: controller.signal } : false;

    let rafId = 0;
    let lastTimestamp = 0;

    // DOM Elements
    const el = {
      headerFolioLabel: document.getElementById('header-folio-label'),
      hudLevel: document.getElementById('hud-level'),
      hudPhase: document.getElementById('hud-phase'),
      hudTarget: document.getElementById('hud-target'),
      hudBeam: document.getElementById('hud-beam'),
      hudBalance: document.getElementById('hud-balance'),
      hudTolerance: document.getElementById('hud-tolerance'),
      hudPlumb: document.getElementById('hud-plumb'),
      hudHoldPct: document.getElementById('hud-hold-pct'),
      barHold: document.getElementById('bar-hold'),
      hudLockStatus: document.getElementById('hud-lock-status'),
      hudActionCount: document.getElementById('hud-action-count'),
      hudActions: document.getElementById('hud-actions'),
      hudGravTimer: document.getElementById('hud-grav-timer'),
      hudGravAngle: document.getElementById('hud-grav-angle'),
      hudSlider: document.getElementById('hud-slider'),
      hudStreak: document.getElementById('hud-streak'),
      hudScore: document.getElementById('hud-score'),
      hudLives: document.getElementById('hud-lives'),
      hudInkTime: document.getElementById('hud-ink-time'),
      hudTimer: document.getElementById('hud-timer'),
      hudPurity: document.getElementById('hud-purity'),
      hudPurityLabel: document.getElementById('hud-purity-bar-label'),
      barPurity: document.getElementById('bar-purity'),
      hudBrakeLabel: document.getElementById('hud-brake-label'),
      barBrake: document.getElementById('bar-brake'),
      hudInstructionBar: document.getElementById('hud-instruction-bar'),
      hudProgress: document.getElementById('hud-progress'),
      hudLiveInstruction: document.getElementById('hud-live-instruction'),
      hudLevelTargets: document.getElementById('hud-level-targets'),
      hudTutorial: document.getElementById('hud-tutorial'),
      hudTutorialTitle: document.getElementById('hud-tutorial-title'),
      hudTutorialTarget: document.getElementById('hud-tutorial-target'),
      hudTutorialBeam: document.getElementById('hud-tutorial-beam'),
      hudTutorialBobs: document.getElementById('hud-tutorial-bobs'),
      hudTutorialConfirmation: document.getElementById('hud-tutorial-confirmation'),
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

    function renderEventLog(logItems) {
      el.hudEvents.innerHTML = '';
      for (let i = 0; i < logItems.length; i += 1) {
        const li = document.createElement('li');
        li.textContent = logItems[i];
        el.hudEvents.appendChild(li);
      }
    }

    function renderLevelGrid(snap) {
      el.folioGrid.innerHTML = '';
      const folios = snap.level.folios;
      for (let i = 0; i < folios.length; i += 1) {
        const folio = folios[i];
        const unlocked = folio.id <= snap.level.highestUnlocked;
        const record = snap.progress.folios[folio.id] || { bestScore: 0, seals: 0 };

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'folio-tile';
        btn.disabled = !unlocked;
        btn.dataset.folioIndex = String(i);

        const sealsText = unlocked
          ? '★'.repeat(record.seals) + '☆'.repeat(3 - record.seals)
          : 'Locked';

        btn.innerHTML =
          `<span class="folio-tile__num">Folio ${folio.roman}</span>` +
          `<span class="folio-tile__title">${folio.title}</span>` +
          `<span class="folio-tile__meta"><span>${sealsText}</span><span>${record.bestScore} pts</span></span>`;

        el.folioGrid.appendChild(btn);
      }
    }

    function renderCompletionPanels(snap) {
      const details = snap.completion.details;
      if (snap.completion.phase === store.PHASES.WON && snap.score.breakdown) {
        const bd = snap.score.breakdown;
        el.victorySubtitle.textContent = details
          ? `${details.outcome}: Folio ${details.folioRoman} — ${details.folioTitle}. ${details.completedTargets}/${details.totalTargets} targets held within ±${details.tolerance.toFixed(1)}°.`
          : `Folio ${snap.level.roman} — ${snap.level.title} sealed in gold.`;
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
          `<div class="score-row"><span>Lives Remaining Bonus</span><span>${bd.livesBonus || 0}</span></div>` +
          `<div class="score-row score-row--total"><span>Total Folio Score</span><span>${bd.totalScore} pts</span></div>`;
      } else if (snap.completion.phase === store.PHASES.GRAND && snap.score.breakdown) {
        const bd = snap.score.breakdown;
        const details = snap.completion.details;
        el.grandSummary.innerHTML =
          `<div class="score-row"><span>Final Folio Score</span><span>${bd.totalScore} pts</span></div>` +
          (details ? `<div class="score-row"><span>Completed Targets</span><span>${details.completedTargets}/${details.totalTargets}</span></div>` : '') +
          (details ? `<div class="score-row"><span>Time Remaining</span><span>${details.timeRemaining.toFixed(1)}s</span></div>` : '') +
          `<div class="score-row"><span>Wax Seals Collected</span><span>${snap.score.totalSeals} / ${snap.score.maxSeals}</span></div>` +
          `<div class="score-row score-row--total"><span>Chronicle Total</span><span>${snap.score.totalScore} pts</span></div>`;
      } else if (snap.completion.phase === store.PHASES.LOST) {
        el.failReason.textContent = snap.completion.failReason || 'Calibration could not be completed in time.';
      }
    }

    function renderView(snap, meta) {
      audio.setEnabled(snap.audioEnabled);

      // Header & Marginalia
      el.headerFolioLabel.textContent = `Folio ${snap.level.roman} — ${snap.level.title}`;
      el.hudDifficulty.textContent = snap.level.roman;
      el.hudLore.textContent = snap.level.lore;
      el.hudTotalSeals.textContent = `${snap.score.totalSeals} / ${snap.score.maxSeals} Seals`;
      el.hudTotalScore.textContent = `${snap.score.totalScore}`;
      el.hudBestScore.textContent = `${snap.score.bestForFolio}`;

      // Audio & Pause & Control Buttons
      el.btnAudio.textContent = snap.audioEnabled ? 'Chimes: On' : 'Chimes: Off';
      el.btnAudio.setAttribute('aria-pressed', String(snap.audioEnabled));
      el.btnAudio.classList.toggle('is-on', snap.audioEnabled);

      el.btnPause.disabled = !snap.pause.canPause;
      el.btnPause.textContent = snap.pause.isPaused ? 'Resume (P)' : 'Pause (P)';

      el.btnFineMode.classList.toggle('is-on', snap.actions.fineMode);
      el.btnFineMode.setAttribute('aria-pressed', String(snap.actions.fineMode));

      const activePlay = snap.completion.isActivelyRunning;
      el.btnTiltLeft.disabled = !activePlay;
      el.btnTiltRight.disabled = !activePlay;
      el.btnBobLeft.disabled = !activePlay || !snap.bobs.hasSliderBob;
      el.btnBobRight.disabled = !activePlay || !snap.bobs.hasSliderBob;
      el.btnDampen.disabled = !snap.actions.brakeReady;

      // Astrolabe Readout
      el.hudLevel.textContent = snap.level.displayLabel;
      el.hudPhase.textContent = `Phase ${snap.lineProgress.phaseIndex + 1} / ${snap.lineProgress.totalPhases}`;
      el.hudTarget.textContent = snap.targetAngleFormatted;
      el.hudBeam.textContent = snap.currentAngleFormatted;
      el.hudBeam.className = 'readout-value ' + (snap.balance.inAngleZone ? 'readout-value--good' : '');
      el.hudBalance.textContent = snap.balance.label;
      el.hudBalance.className = 'readout-value ' + (
        snap.balance.isBalanced
          ? 'readout-value--good'
          : snap.balance.inInkBlot
            ? 'readout-value--target'
            : 'readout-value--warn'
      );
      el.hudTolerance.textContent = `±${snap.tolerance.toFixed(1)}°`;

      el.hudPlumb.textContent = snap.balance.plumbSettled ? 'Steady' : 'Swaying';
      el.hudPlumb.className = 'readout-value ' + (snap.balance.plumbSettled ? 'readout-value--good' : 'readout-value--warn');

      el.hudHoldPct.textContent = `${snap.lineProgress.holdPercent}%`;
      el.barHold.style.width = `${snap.lineProgress.holdPercent}%`;

      el.hudLockStatus.textContent = `Targets: ${snap.allTargetsFormatted}`;
      el.hudLockStatus.className = 'status-pill';
      if (snap.balance.status === 'ink_interference') {
        el.hudLockStatus.classList.add('is-danger');
      } else if (snap.balance.status === 'matched' || snap.balance.status === 'keep_balanced') {
        el.hudLockStatus.classList.add('is-locked');
      }

      // Live Real-Time Matching Instruction Bar & Overall Progress
      el.hudProgress.textContent = `${snap.lineProgress.overallPercent}% Done`;
      el.hudLiveInstruction.textContent = snap.instruction;
      el.hudLevelTargets.textContent = snap.allTargetsFormatted;
      el.hudTutorial.hidden = !snap.tutorial || !snap.tutorial.enabled;
      if (snap.tutorial) {
        el.hudTutorialTitle.textContent = snap.tutorial.title;
        el.hudTutorialTarget.textContent = snap.tutorial.target;
        el.hudTutorialBeam.textContent = snap.tutorial.beam;
        el.hudTutorialBobs.textContent = snap.tutorial.bobs;
        el.hudTutorialConfirmation.textContent = snap.tutorial.confirmation;
      }
      el.hudInstructionBar.className = 'live-instruction-bar';
      if (snap.balance.isBalanced) {
        el.hudInstructionBar.classList.add('is-balanced');
      } else if (snap.balance.inInkBlot) {
        el.hudInstructionBar.classList.add('is-danger');
      }

      // Actions & Gravity
      el.hudActionCount.textContent = `${snap.actions.count} action${snap.actions.count === 1 ? '' : 's'}`;
      el.hudActions.textContent = snap.actions.activeLabel;
      el.hudGravAngle.textContent = snap.gravity.angleFormatted;
      el.hudGravTimer.textContent = snap.gravity.enabled
        ? `Shift ${Math.max(0, snap.gravity.nextShiftIn).toFixed(1)}s • ${snap.gravity.strength.toFixed(2)}g`
        : `Stable • ${snap.gravity.strength.toFixed(2)}g`;

      if (!snap.bobs.hasSliderBob) {
        el.hudSlider.textContent = 'Inactive';
        el.hudSlider.className = 'readout-value';
      } else {
        el.hudSlider.textContent = snap.balance.sliderBalanced
          ? 'Balanced'
          : (snap.bobs.sliderPos > 0 ? 'Heavy Right' : 'Heavy Left');
        el.hudSlider.className = 'readout-value ' + (snap.balance.sliderBalanced ? 'readout-value--good' : 'readout-value--warn');
      }

      // Sandglass, Score, Lives & Ink Time
      el.hudStreak.textContent = `${snap.score.streak.toFixed(1)}×`;
      el.hudScore.textContent = `${snap.score.current} pts`;
      const hearts = '♥'.repeat(snap.lives.current) + '♡'.repeat(Math.max(0, snap.lives.max - snap.lives.current));
      el.hudLives.textContent = `${hearts} ${snap.lives.current}/${snap.lives.max}`;
      el.hudInkTime.textContent = snap.inkTime.displayText;
      el.hudInkTime.className = 'readout-value ' + (snap.inkTime.inInkBlot ? 'readout-value--target' : '');
      el.hudTimer.textContent = `${snap.timer.timeLeft.toFixed(1)}s`;
      el.hudTimer.className = 'readout-value ' + (snap.timer.timeLeft <= 10 ? 'readout-value--target' : '');

      const purity = snap.lineProgress.integrityPercent;
      el.hudPurity.textContent = `${purity}%`;
      el.hudPurity.className = 'readout-value ' + (purity > 55 ? 'readout-value--good' : purity > 25 ? 'readout-value--warn' : 'readout-value--target');
      el.barPurity.style.width = `${purity}%`;
      el.hudPurityLabel.textContent = purity >= 90 ? 'Unblemished' : purity >= 50 ? 'Smudged' : 'Imperiled';

      const brakePct = Math.round(snap.actions.brakeCharge * 100);
      el.barBrake.style.width = `${brakePct}%`;
      el.hudBrakeLabel.textContent = snap.actions.brakeCharge >= 0.45 ? 'Ready' : 'Charging';

      // Overlays & Modals
      const phase = snap.completion.phase;
      const modal = snap.completion.modal;
      el.overlayTitle.hidden = phase !== store.PHASES.TITLE || modal !== null;
      el.overlayPause.hidden = phase !== store.PHASES.PAUSED || modal !== null;
      el.overlayVictory.hidden = phase !== store.PHASES.WON || modal !== null;
      el.overlayFail.hidden = phase !== store.PHASES.LOST || modal !== null;
      el.overlayGrand.hidden = phase !== store.PHASES.GRAND || modal !== null;
      el.modalLevels.hidden = modal !== 'levels';
      el.modalCodex.hidden = modal !== 'codex';

      if (meta && meta.type !== 'tick') {
        renderEventLog(snap.eventLog);
        if (modal === 'levels' || meta.type === 'progress_reset') {
          renderLevelGrid(snap);
        }
        if (meta.type === 'completed') {
          renderCompletionPanels(snap);
          if (snap.completion.won) audio.playVictory();
          else if (snap.completion.lost) audio.playFail();
        }
      } else if (meta && meta.events && meta.events.length > 0) {
        renderEventLog(snap.eventLog);
      }

      // Audio triggers for simulation events
      if (meta && meta.events) {
        for (let i = 0; i < meta.events.length; i += 1) {
          const ev = meta.events[i];
          if (ev.type === 'gravity') audio.playGravityShift();
          else if (ev.type === 'ink' || ev.type === 'life') audio.playInkHit();
          else if (ev.type === 'phase') audio.playPhaseSeal();
        }
      }

      renderer.render(snap.sim);
    }

    const unsubscribe = store.subscribe(renderView);

    function tick(timestamp) {
      if (!lastTimestamp) lastTimestamp = timestamp;
      const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;

      const snap = store.getSnapshot();
      if (snap.completion.isActivelyRunning) {
        store.step(dt);
      } else {
        renderer.render(snap.sim);
      }
      rafId = requestAnimationFrame(tick);
    }

    // Helper for holdable buttons without duplicate listeners
    function bindHoldButton(btn, onStart, onStop) {
      btn.addEventListener('pointerdown', function (e) {
        if (btn.disabled) return;
        e.preventDefault();
        audio.playClick();
        onStart();
      }, listenerOpts);
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (evName) {
        btn.addEventListener(evName, onStop, listenerOpts);
      });
    }

    bindHoldButton(el.btnTiltLeft, function () { store.setHoldTilt(-1); }, function () { store.setHoldTilt(0); });
    bindHoldButton(el.btnTiltRight, function () { store.setHoldTilt(1); }, function () { store.setHoldTilt(0); });
    bindHoldButton(el.btnBobLeft, function () { store.setHoldBob(-1); }, function () { store.setHoldBob(0); });
    bindHoldButton(el.btnBobRight, function () { store.setHoldBob(1); }, function () { store.setHoldBob(0); });

    el.btnFineMode.addEventListener('click', function () {
      audio.playClick();
      store.toggleFineMode();
    }, listenerOpts);

    el.btnDampen.addEventListener('click', function () {
      if (store.triggerBrake()) {
        audio.playBrake();
      }
    }, listenerOpts);

    // Canvas pointer drag
    canvas.addEventListener('pointerdown', function (e) {
      const snap = store.getSnapshot();
      if (!snap.completion.isActivelyRunning) return;
      store.setPointer(true, renderer.pointerEventToAngle(e.clientX, e.clientY));
      if (canvas.setPointerCapture) {
        canvas.setPointerCapture(e.pointerId);
      }
    }, listenerOpts);

    canvas.addEventListener('pointermove', function (e) {
      const snap = store.getSnapshot();
      if (!snap.actions.pointerActive) return;
      store.setPointer(true, renderer.pointerEventToAngle(e.clientX, e.clientY));
    }, listenerOpts);

    function releasePointer() {
      store.setPointer(false, null);
    }
    canvas.addEventListener('pointerup', releasePointer, listenerOpts);
    canvas.addEventListener('pointercancel', releasePointer, listenerOpts);

    // Delegated listener for Folio Grid (prevents per-tile listener leaks)
    el.folioGrid.addEventListener('click', function (e) {
      const tile = e.target.closest('.folio-tile');
      if (!tile || tile.disabled) return;
      const idx = Number(tile.dataset.folioIndex);
      if (!Number.isNaN(idx)) {
        audio.playClick();
        lastTimestamp = 0;
        store.loadLevel(idx, true);
      }
    }, listenerOpts);

    // Navigation & Modal buttons
    el.btnStartGame.addEventListener('click', function () {
      audio.playClick();
      lastTimestamp = 0;
      store.startGame();
    }, listenerOpts);

    function openLevelsModal() {
      audio.playClick();
      store.openModal('levels');
    }

    function openCodexModal() {
      audio.playClick();
      store.openModal('codex');
    }

    [el.btnLevels, el.btnOpenLevels, el.btnPauseLevels, el.btnVictoryLevels, el.btnFailLevels, el.btnGrandLevels].forEach(function (btn) {
      btn.addEventListener('click', openLevelsModal, listenerOpts);
    });

    [el.btnCodex, el.btnOpenCodex].forEach(function (btn) {
      btn.addEventListener('click', openCodexModal, listenerOpts);
    });

    el.btnCloseLevels.addEventListener('click', function () {
      audio.playClick();
      lastTimestamp = 0;
      store.closeModal();
    }, listenerOpts);

    el.btnCloseCodex.addEventListener('click', function () {
      audio.playClick();
      lastTimestamp = 0;
      store.closeModal();
    }, listenerOpts);

    el.btnResetProgress.addEventListener('click', function () {
      audio.playClick();
      store.resetProgress();
    }, listenerOpts);

    el.btnAudio.addEventListener('click', function () {
      const next = store.toggleAudio();
      if (next.audioEnabled) audio.playClick();
    }, listenerOpts);

    function handleTogglePause() {
      audio.playClick();
      lastTimestamp = 0;
      store.togglePause();
    }
    el.btnPause.addEventListener('click', handleTogglePause, listenerOpts);
    el.btnResume.addEventListener('click', handleTogglePause, listenerOpts);

    function handleRestart() {
      audio.playClick();
      lastTimestamp = 0;
      store.restartLevel();
    }
    [el.btnRestart, el.btnPauseRestart, el.btnVictoryReplay, el.btnFailRetry].forEach(function (btn) {
      btn.addEventListener('click', handleRestart, listenerOpts);
    });

    el.btnNextLevel.addEventListener('click', function () {
      audio.playClick();
      lastTimestamp = 0;
      store.nextLevel();
    }, listenerOpts);

    el.btnGrandReplay.addEventListener('click', function () {
      audio.playClick();
      lastTimestamp = 0;
      store.loadLevel(0, true);
    }, listenerOpts);

    // Keyboard & Focus Hygiene
    window.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      store.setKey(e.code, true);

      if (e.code === 'Space' && !e.repeat) {
        if (store.triggerBrake()) audio.playBrake();
      } else if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
        handleTogglePause();
      } else if (e.code === 'KeyR' && !e.repeat) {
        const snap = store.getSnapshot();
        if (snap.completion.phase !== store.PHASES.TITLE && snap.completion.modal === null) {
          handleRestart();
        }
      }
    }, listenerOpts);

    window.addEventListener('keyup', function (e) {
      store.setKey(e.code, false);
    }, listenerOpts);

    window.addEventListener('blur', function () {
      store.clearInputs();
    }, listenerOpts);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        store.clearInputs();
        const snap = store.getSnapshot();
        if (snap.completion.phase === store.PHASES.PLAYING) {
          store.pause(false);
        }
      } else {
        lastTimestamp = 0;
      }
    }, listenerOpts);

    window.addEventListener('resize', renderer.resize, listenerOpts);

    // Register teardown so re-booting never duplicates listeners or loops
    global.__chronicleCleanup = function () {
      if (rafId) cancelAnimationFrame(rafId);
      if (controller) controller.abort();
      unsubscribe();
      store.clearInputs();
    };

    // Initial render & loop start
    renderer.resize();
    const initialSnap = store.getSnapshot();
    renderView(initialSnap, { type: 'boot' });
    renderer.render(initialSnap.sim);
    rafId = requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootChronicle, { once: true });
  } else {
    bootChronicle();
  }
})(typeof window !== 'undefined' ? window : globalThis);
