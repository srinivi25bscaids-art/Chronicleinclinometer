(function (global) {
  'use strict';

  /**
   * Centralized Game State Management System for Chronicle Inclinometer.
   * Connects level, currentAngle, targetAngle, balance, bobs, gravity,
   * actions, score, lineProgress, timer, pause, and completion states
   * in a single source of truth with explicit transitions.
   */
  function createStore(deps) {
    const Levels = deps.Levels;
    const Physics = deps.Physics;
    const Storage = deps.Storage;
    const storageBackend = deps.storageBackend;

    const PHASES = Object.freeze({
      TITLE: 'title',
      PLAYING: 'playing',
      PAUSED: 'paused',
      WON: 'won',
      LOST: 'lost',
      GRAND: 'grand'
    });

    let progress = Storage.loadProgress(storageBackend);
    let levelIndex = 0;
    let sim = Physics.createLevelState(Levels.FOLIOS[0]);
    let phase = PHASES.TITLE;
    let modal = null; // null | 'levels' | 'codex'
    let pausedByModal = false;
    let eventLog = [];
    const listeners = new Set();

    const actionsState = {
      keysDown: new Set(),
      holdTiltDir: 0,
      holdBobDir: 0,
      fineToggle: false,
      pointerActive: false,
      pointerTargetAngle: null
    };

    function clearInputs() {
      actionsState.keysDown.clear();
      actionsState.holdTiltDir = 0;
      actionsState.holdBobDir = 0;
      actionsState.pointerActive = false;
      actionsState.pointerTargetAngle = null;
    }

    function pushLog(text) {
      if (!text) return;
      eventLog.unshift(text);
      if (eventLog.length > 6) {
        eventLog.length = 6;
      }
    }

    function computeInputVector() {
      let tiltInput = actionsState.holdTiltDir;
      if (actionsState.keysDown.has('KeyA') || actionsState.keysDown.has('ArrowLeft')) tiltInput -= 1;
      if (actionsState.keysDown.has('KeyD') || actionsState.keysDown.has('ArrowRight')) tiltInput += 1;

      let bobInput = actionsState.holdBobDir;
      if (actionsState.keysDown.has('KeyQ')) bobInput -= 1;
      if (actionsState.keysDown.has('KeyE')) bobInput += 1;

      const fineMode =
        actionsState.fineToggle ||
        actionsState.keysDown.has('ShiftLeft') ||
        actionsState.keysDown.has('ShiftRight');

      return {
        tiltInput: Physics.clamp(tiltInput, -1, 1),
        bobInput: Physics.clamp(bobInput, -1, 1),
        fineMode: fineMode,
        pointerTargetAngle: actionsState.pointerActive ? actionsState.pointerTargetAngle : null
      };
    }

    function getSnapshot() {
      const folio = sim.folio;
      const target = Physics.getActiveTarget(sim);
      const summary = Storage.summarizeProgress(progress);
      const folioRecord = progress.folios[folio.id] || { bestScore: 0, seals: 0 };
      const inputVec = computeInputVector();

      const isPaused = phase === PHASES.PAUSED;
      const isCompleted = phase === PHASES.WON || phase === PHASES.LOST || phase === PHASES.GRAND;
      const isActivelyRunning = phase === PHASES.PLAYING && modal === null;

      let balanceStatus = 'aligning';
      if (sim.inInkBlot) balanceStatus = 'ink_interference';
      else if (sim.inAngleZone && sim.plumbSettled && sim.sliderBalanced) balanceStatus = 'holding_seal';
      else if (sim.inAngleZone && !sim.plumbSettled) balanceStatus = 'plumb_swaying';
      else if (sim.inAngleZone && !sim.sliderBalanced) balanceStatus = 'slider_off_center';

      return {
        // 1. Level state
        level: {
          index: levelIndex,
          id: folio.id,
          roman: folio.roman,
          title: folio.title,
          lore: folio.lore,
          totalLevels: Levels.FOLIOS.length,
          highestUnlocked: progress.highestUnlocked,
          folios: Levels.FOLIOS
        },

        // 2. Current & Target Angles
        currentAngle: sim.beamAngle,
        beamVelocity: sim.beamVel,
        targetAngle: target.angle,
        targetLabel: target.label,
        tolerance: folio.tolerance,

        // 3. Balance state
        balance: {
          status: balanceStatus,
          inAngleZone: sim.inAngleZone,
          plumbSettled: sim.plumbSettled,
          sliderBalanced: sim.sliderBalanced,
          inInkBlot: sim.inInkBlot,
          isBalanced: sim.inAngleZone && sim.plumbSettled && sim.sliderBalanced && !sim.inInkBlot
        },

        // 4. Bobs state (Plumb Bob + Sliding Counterpoise)
        bobs: {
          plumbAngle: sim.plumbAngle,
          plumbVel: sim.plumbVel,
          hasSliderBob: folio.hasSliderBob,
          sliderPos: sim.sliderPos,
          sliderVel: sim.sliderVel,
          sliderTolerance: folio.sliderTolerance
        },

        // 5. Gravity state
        gravity: {
          enabled: sim.gravityEnabled,
          angle: sim.gravityAngle,
          strength: sim.gravityStrength,
          label: sim.gravityLabel,
          nextShiftIn: sim.gravityCycleTimer
        },

        // 6. Player Actions & Brake
        actions: {
          tiltInput: inputVec.tiltInput,
          bobInput: inputVec.bobInput,
          fineMode: inputVec.fineMode,
          pointerActive: actionsState.pointerActive,
          pointerTargetAngle: actionsState.pointerTargetAngle,
          brakeCharge: sim.brakeCharge,
          brakeReady: sim.brakeCharge >= 0.45 && isActivelyRunning,
          brakeActive: sim.brakeActiveTimer > 0
        },

        // 7. Score state
        score: {
          current: sim.score,
          streak: sim.streak,
          bestForFolio: folioRecord.bestScore,
          totalScore: summary.totalScore,
          totalSeals: summary.totalSeals,
          maxSeals: Levels.FOLIOS.length * 3,
          breakdown: sim.victoryBreakdown || null
        },

        // 8. Line / Equilibrium Progress & Integrity
        lineProgress: {
          phaseIndex: sim.targetIndex,
          totalPhases: folio.targets.length,
          holdProgress: sim.holdProgress,
          holdPercent: Math.round(sim.holdProgress * 100),
          integrity: sim.integrity,
          integrityPercent: Math.round(sim.integrity)
        },

        // 9. Timer state
        timer: {
          timeLeft: sim.timeLeft,
          timeLimit: folio.timeLimit,
          elapsed: sim.elapsed
        },

        // 10. Pause & Completion states
        pause: {
          isPaused: isPaused,
          canPause: phase === PHASES.PLAYING || phase === PHASES.PAUSED,
          pausedByModal: pausedByModal
        },
        completion: {
          phase: phase,
          modal: modal,
          isCompleted: isCompleted,
          isActivelyRunning: isActivelyRunning,
          won: phase === PHASES.WON || phase === PHASES.GRAND,
          lost: phase === PHASES.LOST,
          grandComplete: phase === PHASES.GRAND,
          failReason: sim.failReason
        },

        audioEnabled: progress.audioEnabled,
        progress: progress,
        eventLog: eventLog.slice(),
        sim: sim
      };
    }

    function notify(meta) {
      const snap = getSnapshot();
      listeners.forEach(function (fn) {
        fn(snap, meta || null);
      });
      return snap;
    }

    function subscribe(listener) {
      listeners.add(listener);
      return function unsubscribe() {
        listeners.delete(listener);
      };
    }

    function loadLevel(index, autoPlay) {
      levelIndex = Physics.clamp(index, 0, Levels.FOLIOS.length - 1);
      const folio = Levels.FOLIOS[levelIndex];
      sim = Physics.createLevelState(folio);
      clearInputs();
      actionsState.fineToggle = false;
      pausedByModal = false;
      modal = null;
      phase = autoPlay === false ? PHASES.TITLE : PHASES.PLAYING;
      eventLog = [];
      pushLog(`Folio ${folio.roman} opened (${folio.targets.length} target seal${folio.targets.length > 1 ? 's' : ''}).`);
      return notify({ type: 'level_loaded', levelIndex: levelIndex });
    }

    function startGame() {
      const targetIdx = Math.max(0, progress.highestUnlocked - 1);
      return loadLevel(targetIdx, true);
    }

    function restartLevel() {
      return loadLevel(levelIndex, true);
    }

    function nextLevel() {
      if (levelIndex + 1 >= Levels.FOLIOS.length) {
        phase = PHASES.GRAND;
        return notify({ type: 'grand_complete' });
      }
      return loadLevel(levelIndex + 1, true);
    }

    function pause(fromModal) {
      if (phase !== PHASES.PLAYING) return getSnapshot();
      phase = PHASES.PAUSED;
      pausedByModal = Boolean(fromModal);
      clearInputs();
      return notify({ type: 'paused' });
    }

    function resume() {
      if (phase !== PHASES.PAUSED) return getSnapshot();
      phase = PHASES.PLAYING;
      pausedByModal = false;
      return notify({ type: 'resumed' });
    }

    function togglePause() {
      if (modal !== null) {
        return closeModal();
      }
      if (phase === PHASES.PLAYING) {
        return pause(false);
      }
      if (phase === PHASES.PAUSED) {
        return resume();
      }
      return getSnapshot();
    }

    function openModal(modalName) {
      if (modalName !== 'levels' && modalName !== 'codex') return getSnapshot();
      if (phase === PHASES.PLAYING) {
        pause(true);
      } else {
        clearInputs();
      }
      modal = modalName;
      return notify({ type: 'modal_opened', modal: modalName });
    }

    function closeModal() {
      if (modal === null) return getSnapshot();
      modal = null;
      if (pausedByModal && phase === PHASES.PAUSED) {
        phase = PHASES.PLAYING;
      }
      pausedByModal = false;
      return notify({ type: 'modal_closed' });
    }

    function setKey(code, isDown) {
      if (isDown) {
        actionsState.keysDown.add(code);
      } else {
        actionsState.keysDown.delete(code);
      }
      return getSnapshot();
    }

    function setHoldTilt(dir) {
      actionsState.holdTiltDir = Physics.clamp(dir, -1, 1);
      return getSnapshot();
    }

    function setHoldBob(dir) {
      actionsState.holdBobDir = Physics.clamp(dir, -1, 1);
      return getSnapshot();
    }

    function toggleFineMode() {
      actionsState.fineToggle = !actionsState.fineToggle;
      return notify({ type: 'fine_toggled' });
    }

    function setPointer(active, angle) {
      if (!active || phase !== PHASES.PLAYING || modal !== null) {
        actionsState.pointerActive = false;
        actionsState.pointerTargetAngle = null;
        return getSnapshot();
      }
      actionsState.pointerActive = true;
      actionsState.pointerTargetAngle = angle;
      return getSnapshot();
    }

    function triggerBrake() {
      if (phase !== PHASES.PLAYING || modal !== null) return false;
      const fired = Physics.triggerSteadyBrake(sim);
      if (fired) {
        pushLog('Brass Steady Brake engaged.');
        notify({ type: 'brake' });
      }
      return fired;
    }

    function toggleAudio() {
      progress = {
        highestUnlocked: progress.highestUnlocked,
        audioEnabled: !progress.audioEnabled,
        folios: Object.assign({}, progress.folios)
      };
      Storage.saveProgress(progress, storageBackend);
      return notify({ type: 'audio_toggled', audioEnabled: progress.audioEnabled });
    }

    function resetProgress() {
      progress = Storage.clearProgress(storageBackend);
      pushLog('Chronicle ledger cleared.');
      return notify({ type: 'progress_reset' });
    }

    function step(dt) {
      if (phase !== PHASES.PLAYING || modal !== null) {
        return { stepped: false, events: [], snapshot: getSnapshot() };
      }

      const input = computeInputVector();
      Physics.stepSimulation(sim, dt, input);

      const events = sim.lastEvents.slice();
      for (let i = 0; i < events.length; i += 1) {
        pushLog(events[i].text);
      }

      if (sim.status === 'won') {
        clearInputs();
        const bd = sim.victoryBreakdown;
        progress = Storage.recordFolioResult(
          progress,
          sim.folio.id,
          bd.totalScore,
          bd.seals,
          Levels.FOLIOS.length
        );
        Storage.saveProgress(progress, storageBackend);
        phase = sim.folio.id === Levels.FOLIOS.length ? PHASES.GRAND : PHASES.WON;
        notify({ type: 'completed', outcome: phase, events: events });
      } else if (sim.status === 'lost') {
        clearInputs();
        phase = PHASES.LOST;
        notify({ type: 'completed', outcome: phase, events: events });
      } else {
        notify({ type: 'tick', events: events });
      }

      return { stepped: true, events: events, snapshot: getSnapshot() };
    }

    return {
      PHASES: PHASES,
      subscribe: subscribe,
      getSnapshot: getSnapshot,
      loadLevel: loadLevel,
      startGame: startGame,
      restartLevel: restartLevel,
      nextLevel: nextLevel,
      pause: pause,
      resume: resume,
      togglePause: togglePause,
      openModal: openModal,
      closeModal: closeModal,
      setKey: setKey,
      setHoldTilt: setHoldTilt,
      setHoldBob: setHoldBob,
      toggleFineMode: toggleFineMode,
      setPointer: setPointer,
      clearInputs: clearInputs,
      triggerBrake: triggerBrake,
      toggleAudio: toggleAudio,
      resetProgress: resetProgress,
      step: step
    };
  }

  const api = { createStore: createStore };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChronicleState = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
