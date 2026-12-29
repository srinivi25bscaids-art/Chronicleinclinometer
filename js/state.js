(function (global) {
  'use strict';

  /**
   * Centralized Game State Management System for Chronicle Inclinometer.
   * Connects level, currentAngle, targetAngle, balance, bobs, gravity,
   * actions, score, lives, lineProgress, inkTime, timer, pause, completion,
   * and real-time matching instructions in one source of truth.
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
    let actionCount = 0;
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

    function isFineModeActive() {
      return (
        actionsState.fineToggle ||
        actionsState.keysDown.has('ShiftLeft') ||
        actionsState.keysDown.has('ShiftRight')
      );
    }

    function computeInputVector() {
      let tiltInput = actionsState.holdTiltDir;
      if (actionsState.keysDown.has('KeyA') || actionsState.keysDown.has('ArrowLeft')) tiltInput -= 1;
      if (actionsState.keysDown.has('KeyD') || actionsState.keysDown.has('ArrowRight')) tiltInput += 1;

      let bobInput = actionsState.holdBobDir;
      if (actionsState.keysDown.has('KeyQ')) bobInput -= 1;
      if (actionsState.keysDown.has('KeyE')) bobInput += 1;

      return {
        tiltInput: Physics.clamp(tiltInput, -1, 1),
        bobInput: Physics.clamp(bobInput, -1, 1),
        fineMode: isFineModeActive(),
        pointerTargetAngle: actionsState.pointerActive ? actionsState.pointerTargetAngle : null
      };
    }

    function buildActiveActionsLabel(inputVec) {
      const parts = [];
      if (actionsState.pointerActive) {
        parts.push('Pointer Drag');
      } else if (inputVec.tiltInput < 0) {
        parts.push('Tilt Left (-°)');
      } else if (inputVec.tiltInput > 0) {
        parts.push('Tilt Right (+°)');
      }
      if (inputVec.bobInput < 0) parts.push('Bob Left');
      else if (inputVec.bobInput > 0) parts.push('Bob Right');
      if (inputVec.fineMode) parts.push('Fine Trim');
      if (sim.brakeActiveTimer > 0) parts.push('Brake Active');
      return parts.length > 0 ? parts.join(' • ') : 'Idle';
    }

    function buildLiveInstruction(target, inputVec) {
      const fmt = Physics.formatSignedDeg;
      if (phase === PHASES.TITLE) {
        return `Press Begin Calibration to align Folio ${sim.folio.roman} toward Target ${fmt(target.angle)}.`;
      }
      if (phase === PHASES.PAUSED) {
        return 'Calibration paused. Resume to continue adjusting the brass arm.';
      }
      if (phase === PHASES.WON || phase === PHASES.GRAND) {
        return `Folio ${sim.folio.roman} sealed! Total score: ${sim.score} pts.`;
      }
      if (phase === PHASES.LOST) {
        return sim.failReason || 'Calibration lost. Retry Folio to try again.';
      }

      if (sim.folio.tutorial && sim.folio.tutorial.enabled) {
        if (!sim.inAngleZone) {
          const direction = target.angle > sim.beamAngle ? 'Move Right' : 'Move Left';
          return `Tutorial: Target ${fmt(target.angle)}. ${direction} using A / D, Arrow keys, the Tilt buttons, or dial drag. Current: ${fmt(sim.beamAngle)}.`;
        }
        if (!sim.plumbSettled || !sim.sliderBalanced) {
          return `Tutorial: Beam Matched at ${fmt(target.angle)}. Center the bob with Q / E and calm sway with Steady Brake or Space.`;
        }
        const remainingHold = Math.max(0, (1 - sim.holdProgress) * sim.folio.holdDuration);
        return `Tutorial Matched: Keep Balanced. Hold stable for ${remainingHold.toFixed(1)}s to confirm the seal.`;
      }

      if (sim.inInkBlot) {
        const escapeDir = sim.beamAngle <= target.angle ? 'Move Right' : 'Move Left';
        return `Balance Lost: ink blot interference at ${fmt(sim.beamAngle)}! ${escapeDir} immediately to protect vellum.`;
      }

      const incomingDrop = sim.drops.some(function (d) {
        return d.y > -0.65 && d.y < 0.35;
      });
      if (incomingDrop && !sim.inAngleZone) {
        return `Ink droplet falling! Steer toward ${fmt(target.angle)} or press Space (Brake) to stabilize.`;
      }

      const diff = target.angle - sim.beamAngle;
      if (!sim.inAngleZone) {
        const dirText = diff > 0
          ? 'Move Right (D / →)'
          : 'Move Left (A / ←)';
        const fineHint = Math.abs(diff) <= 6 && !inputVec.fineMode ? ' Hold Shift for Fine Trim.' : '';
        return `${dirText} by ${fmt(diff)} to reach Target ${fmt(target.angle)}.${fineHint}`;
      }

      if (!sim.plumbSettled) {
        return `Beam aligned at ${fmt(sim.beamAngle)}! Calm the swinging Plumb Bob (press Space for Brake).`;
      }

      if (!sim.sliderBalanced) {
        return sim.sliderPos > 0
          ? 'Beam aligned! Slide Counterweight Left (Q or Bob ◀) to center.'
          : 'Beam aligned! Slide Counterweight Right (E or Bob ▶) to center.';
      }

      const remainingHold = Math.max(0, (1 - sim.holdProgress) * sim.folio.holdDuration);
      return `Keep Balanced at ${fmt(sim.beamAngle)} (Target ${fmt(target.angle)})! Hold steady ${remainingHold.toFixed(1)}s to seal.`;
    }

    function getSnapshot() {
      const folio = sim.folio;
      const target = Physics.getActiveTarget(sim);
      const liveBalance = Physics.evaluateBalance(sim);
      const lineProgress = Physics.calculateLineProgress(sim);
      const summary = Storage.summarizeProgress(progress);
      const folioRecord = progress.folios[folio.id] || { bestScore: 0, seals: 0 };
      const inputVec = computeInputVector();

      const isPaused = phase === PHASES.PAUSED;
      const isCompleted = phase === PHASES.WON || phase === PHASES.LOST || phase === PHASES.GRAND;
      const isActivelyRunning = phase === PHASES.PLAYING && modal === null;

      let balanceStatus = 'move_right';
      let balanceLabel = 'Move Right';
      if (sim.inInkBlot) {
        balanceStatus = 'balance_lost';
        balanceLabel = 'Balance Lost';
      } else if (sim.status === 'lost') {
        balanceStatus = 'balance_lost';
        balanceLabel = 'Balance Lost';
      } else if (liveBalance.isBalanced) {
        if (sim.holdProgress > 0) {
          balanceStatus = 'keep_balanced';
          balanceLabel = 'Keep Balanced';
        } else {
          balanceStatus = 'matched';
          balanceLabel = 'Matched';
        }
      } else if (liveBalance.inAngleZone) {
        balanceStatus = 'keep_balanced';
        balanceLabel = 'Keep Balanced';
      } else if (target.angle - sim.beamAngle > 0) {
        balanceStatus = 'move_right';
        balanceLabel = 'Move Right';
      } else {
        balanceStatus = 'move_left';
        balanceLabel = 'Move Left';
      }

      const dropsEnabled = Boolean(folio.inkDrops && folio.inkDrops.enabled);
      const nextDropIn = dropsEnabled ? Math.max(0, sim.dropSpawnTimer) : null;
      let inkTimeDisplay = 'Clear';
      if (sim.inInkBlot) {
        inkTimeDisplay = `Blot ${sim.inkExposureTime.toFixed(1)}s`;
      } else if (dropsEnabled) {
        inkTimeDisplay = `Drop ${nextDropIn.toFixed(1)}s`;
      } else if (folio.inkBlots.length > 0) {
        inkTimeDisplay = `Arc Blots (${sim.inkExposureTime.toFixed(1)}s)`;
      }

      const allTargetsFormatted = folio.targets
        .map(function (t) { return Physics.formatSignedDeg(t.angle); })
        .join(' → ');

      return {
        level: {
          index: levelIndex,
          id: folio.id,
          roman: folio.roman,
          title: folio.title,
          lore: folio.lore,
          totalLevels: Levels.FOLIOS.length,
          displayLabel: `Level ${folio.id} / ${Levels.FOLIOS.length}`,
          highestUnlocked: progress.highestUnlocked,
          folios: Levels.FOLIOS
        },
        tutorial: sim.folio.tutorial ? {
          enabled: Boolean(sim.folio.tutorial.enabled),
          title: sim.folio.tutorial.title,
          target: sim.folio.tutorial.target,
          beam: sim.folio.tutorial.beam,
          bobs: sim.folio.tutorial.bobs,
          confirmation: sim.folio.tutorial.confirmation
        } : null,

        currentAngle: sim.beamAngle,
        currentAngleFormatted: Physics.formatSignedDeg(sim.beamAngle),
        beamVelocity: sim.beamVel,
        targetAngle: target.angle,
        targetAngleFormatted: Physics.formatSignedDeg(target.angle),
        targetLabel: target.label,
        allTargetsFormatted: allTargetsFormatted,
        tolerance: folio.tolerance,

        balance: {
          status: balanceStatus,
          label: balanceLabel,
          inAngleZone: liveBalance.inAngleZone,
          plumbSettled: liveBalance.plumbSettled,
          sliderBalanced: liveBalance.sliderBalanced,
          inInkBlot: sim.inInkBlot,
          isBalanced: liveBalance.isBalanced
        },

        bobs: {
          plumbAngle: sim.plumbAngle,
          plumbAngleFormatted: Physics.formatSignedDeg(sim.plumbAngle),
          plumbVel: sim.plumbVel,
          hasSliderBob: folio.hasSliderBob,
          sliderPos: sim.sliderPos,
          sliderVel: sim.sliderVel,
          sliderTolerance: sim.sliderTolerance
        },

        gravity: {
          enabled: sim.gravityEnabled,
          angle: sim.gravityAngle,
          angleFormatted: Physics.formatSignedDeg(sim.gravityAngle),
          strength: sim.gravityStrength,
          label: sim.gravityLabel,
          nextShiftIn: sim.gravityCycleTimer
        },

        actions: {
          tiltInput: inputVec.tiltInput,
          bobInput: inputVec.bobInput,
          fineMode: inputVec.fineMode,
          pointerActive: actionsState.pointerActive,
          pointerTargetAngle: actionsState.pointerTargetAngle,
          activeLabel: buildActiveActionsLabel(inputVec),
          count: actionCount,
          brakeCharge: sim.brakeCharge,
          brakeReady: isActivelyRunning && Physics.canTriggerSteadyBrake(sim),
          brakeActive: sim.brakeActiveTimer > 0
        },

        score: {
          current: sim.score,
          streak: sim.streak,
          bestForFolio: folioRecord.bestScore,
          totalScore: summary.totalScore,
          totalSeals: summary.totalSeals,
          maxSeals: Levels.FOLIOS.length * 3,
          breakdown: sim.victoryBreakdown || null
        },

        lives: {
          current: sim.lives,
          max: sim.maxLives,
          graceActive: sim.lifeGraceTimer > 0
        },

        lineProgress: {
          phaseIndex: sim.targetIndex,
          totalPhases: folio.targets.length,
          holdProgress: lineProgress.holdProgress,
          holdPercent: lineProgress.holdPercent,
          overallPercent: lineProgress.overallPercent,
          integrity: sim.integrity,
          integrityPercent: Math.round(sim.integrity)
        },

        inkTime: {
          dropsEnabled: dropsEnabled,
          nextDropIn: nextDropIn,
          activeDrops: sim.drops.length,
          exposureTime: sim.inkExposureTime,
          inInkBlot: sim.inInkBlot,
          displayText: inkTimeDisplay
        },

        timer: {
          timeLeft: sim.timeLeft,
          timeLimit: folio.timeLimit,
          elapsed: sim.elapsed
        },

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
          failReason: sim.failReason,
          details: isCompleted ? {
            folioRoman: sim.folio.roman,
            folioTitle: sim.folio.title,
            outcome: phase === PHASES.GRAND ? 'Grand Chronicle Complete'
              : phase === PHASES.WON ? 'Folio Sealed'
              : 'Calibration Lost',
            totalTargets: sim.folio.targets.length,
            completedTargets: phase === PHASES.LOST ? sim.targetIndex : sim.folio.targets.length,
            holdDuration: sim.folio.holdDuration,
            finalAngle: sim.beamAngle,
            finalAngleFormatted: Physics.formatSignedDeg(sim.beamAngle),
            targetAngle: target.angle,
            targetAngleFormatted: Physics.formatSignedDeg(target.angle),
            tolerance: sim.folio.tolerance,
            timeRemaining: sim.timeLeft,
            integrity: sim.integrity,
            score: sim.score,
            waxSeals: sim.victoryBreakdown ? sim.victoryBreakdown.seals : 0
          } : null
        },

        instruction: buildLiveInstruction(target, inputVec),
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
      if (levelIndex + 1 > progress.highestUnlocked) {
        levelIndex = Physics.clamp(progress.highestUnlocked - 1, 0, Levels.FOLIOS.length - 1);
      }
      const folio = Levels.FOLIOS[levelIndex];
      sim = Physics.createLevelState(folio);
      clearInputs();
      actionsState.fineToggle = false;
      pausedByModal = false;
      modal = null;
      actionCount = 0;
      phase = autoPlay === false ? PHASES.TITLE : PHASES.PLAYING;
      eventLog = [];
      pushLog(`Folio ${folio.roman} opened — Target ${Physics.formatSignedDeg(folio.targets[0].angle)}.`);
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
      if (phase !== PHASES.WON) return getSnapshot();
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
      const prevTilt = computeInputVector().tiltInput;
      const prevBob = computeInputVector().bobInput;
      const wasDown = actionsState.keysDown.has(code);

      if (isDown) {
        actionsState.keysDown.add(code);
      } else {
        actionsState.keysDown.delete(code);
      }

      if (phase === PHASES.PLAYING && modal === null && isDown && !wasDown) {
        const nextVec = computeInputVector();
        if (nextVec.tiltInput !== 0 && nextVec.tiltInput !== prevTilt) {
          Physics.nudgeBeam(sim, nextVec.tiltInput, nextVec.fineMode);
          actionCount += 1;
        }
        if (nextVec.bobInput !== 0 && nextVec.bobInput !== prevBob) {
          Physics.nudgeSlider(sim, nextVec.bobInput, nextVec.fineMode);
          actionCount += 1;
        }
      }
      return notify({ type: 'input' });
    }

    function setHoldTilt(dir) {
      const clamped = Physics.clamp(dir, -1, 1);
      const changed = clamped !== actionsState.holdTiltDir;
      actionsState.holdTiltDir = clamped;
      if (phase === PHASES.PLAYING && modal === null && changed && clamped !== 0) {
        Physics.nudgeBeam(sim, clamped, isFineModeActive());
        actionCount += 1;
      }
      return notify({ type: 'input' });
    }

    function setHoldBob(dir) {
      const clamped = Physics.clamp(dir, -1, 1);
      const changed = clamped !== actionsState.holdBobDir;
      actionsState.holdBobDir = clamped;
      if (phase === PHASES.PLAYING && modal === null && changed && clamped !== 0) {
        Physics.nudgeSlider(sim, clamped, isFineModeActive());
        actionCount += 1;
      }
      return notify({ type: 'input' });
    }

    function toggleFineMode() {
      actionsState.fineToggle = !actionsState.fineToggle;
      actionCount += 1;
      return notify({ type: 'fine_toggled' });
    }

    function setPointer(active, angle) {
      if (!active || phase !== PHASES.PLAYING || modal !== null) {
        actionsState.pointerActive = false;
        actionsState.pointerTargetAngle = null;
        return notify({ type: 'input' });
      }
      if (!actionsState.pointerActive) {
        actionCount += 1;
      }
      actionsState.pointerActive = true;
      actionsState.pointerTargetAngle = angle;
      return notify({ type: 'input' });
    }

    function triggerBrake() {
      if (phase !== PHASES.PLAYING || modal !== null) return false;
      const fired = Physics.triggerSteadyBrake(sim);
      if (fired) {
        actionCount += 1;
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
