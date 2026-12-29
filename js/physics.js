(function (global) {
  'use strict';

  const BEAM_MIN_ANGLE = -60;
  const BEAM_MAX_ANGLE = 60;
  const BEAM_HALF_LEN = 0.72;
  const PLUMB_LENGTH = 0.44;
  const PLUMB_RADIUS = 0.052;
  const SLIDER_MAX_POS = 0.88;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function degToRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function radToDeg(rad) {
    return (rad * 180) / Math.PI;
  }

  function formatSignedDeg(val) {
    const rounded = Math.round(val * 10) / 10;
    if (Math.abs(rounded) < 0.05) return '0.0°';
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + '°';
  }

  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq === 0) return Math.hypot(px - ax, py - ay);
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
    const cx = ax + t * abx;
    const cy = ay + t * aby;
    return Math.hypot(px - cx, py - cy);
  }

  function createLevelState(folio) {
    const initialGrav = folio.gravity.states[0] || { angleDeg: 0, strength: 1.0, label: 'True Plumb' };
    const sliderTolerance = folio.sliderTolerance ?? folio.bobSafeHalfWidth ?? 0.16;
    const pendulumTolerance = folio.pendulumSafeDeg ?? 10;
    return {
      folio,
      elapsed: 0,
      timeLeft: folio.timeLimit,
      status: 'playing', // 'playing' | 'won' | 'lost'
      failReason: '',

      beamAngle: clamp(folio.initialBeamAngle || 0, BEAM_MIN_ANGLE, BEAM_MAX_ANGLE),
      beamVel: 0,

      plumbAngle: initialGrav.angleDeg,
      plumbVel: 0,

      sliderPos: folio.hasSliderBob ? (folio.initialBobOffset ?? 0.08) : 0,
      sliderVel: 0,
      sliderTolerance,
      pendulumTolerance,

      gravityEnabled: Boolean(folio.gravity && folio.gravity.enabled),
      gravityAngle: initialGrav.angleDeg,
      gravityStrength: initialGrav.strength,
      gravityLabel: initialGrav.label,
      gravityStateIndex: 0,
      gravityCycleTimer: folio.gravity.cycleSeconds || 0,
      targetGravityAngle: initialGrav.angleDeg,
      targetGravityStrength: initialGrav.strength,

      targetIndex: 0,
      holdProgress: 0,
      inAngleZone: false,
      plumbSettled: true,
      sliderBalanced: true,
      inInkBlot: false,

      integrity: 100,
      lives: 3,
      maxLives: 3,
      lifeGraceTimer: 0,
      inkExposureTime: 0,
      score: 0,
      phaseScore: 0,
      streak: 1.0,
      accuracySum: 0,
      accuracySamples: 0,

      brakeCharge: 1.0,
      brakeActiveTimer: 0,

      drops: [],
      dropSpawnTimer: folio.inkDrops && folio.inkDrops.enabled ? folio.inkDrops.intervalSeconds * 0.75 : 0,
      nextDropId: 1,
      splashes: [],

      inkStainFlash: 0,
      phaseFlash: 0,
      lastEvents: []
    };
  }

  function getActiveTarget(state) {
    return state.folio.targets[state.targetIndex] || state.folio.targets[0];
  }

  function evaluateBalance(state) {
    const target = getActiveTarget(state);
    const angleErr = Math.abs(state.beamAngle - target.angle);
    const inAngleZone = angleErr <= state.folio.tolerance + 1e-9;
    const pendulumTolerance = state.pendulumTolerance ?? state.folio.pendulumSafeDeg ?? 10;
    const plumbSettled =
      Math.abs(state.plumbVel) <= 15 &&
      Math.abs(state.plumbAngle - state.gravityAngle) <= pendulumTolerance;
    const sliderTolerance = state.sliderTolerance ?? state.folio.sliderTolerance ?? state.folio.bobSafeHalfWidth ?? 0.16;
    const sliderBalanced =
      !state.folio.hasSliderBob ||
      (
        Math.abs(state.sliderPos) <= sliderTolerance &&
        Math.abs(state.sliderVel) <= 0.40
      );

    return {
      angleErr,
      inAngleZone,
      plumbSettled,
      sliderBalanced,
      isBalanced: inAngleZone && plumbSettled && sliderBalanced && !state.inInkBlot
    };
  }

  function calculateLineProgress(state) {
    const totalPhases = Math.max(1, state.folio.targets.length);
    if (state.status === 'won') {
      return { holdProgress: 1, holdPercent: 100, overallPercent: 100 };
    }

    const holdProgress = state.status === 'lost'
      ? 0
      : clamp(Number.isFinite(state.holdProgress) ? state.holdProgress : 0, 0, 1);
    const completedPhases = clamp(state.targetIndex || 0, 0, totalPhases - 1);
    const overallProgress = clamp(
      ((completedPhases + holdProgress) / totalPhases) * 100,
      0,
      100
    );

    return {
      holdProgress,
      holdPercent: clamp(Math.round(holdProgress * 100), 0, 100),
      overallPercent: clamp(Math.round(overallProgress), 0, 100)
    };
  }

  function getBlotEffectiveRadius(blot, elapsed) {
    const amp = blot.pulseAmp || 0;
    const speed = blot.pulseSpeed || 1;
    return blot.radiusDeg + Math.sin(elapsed * speed) * amp;
  }

  /**
   * Immediate controlled nudge for single button taps / initial press,
   * ensuring instant visual & numeric feedback without jitter.
   */
  function nudgeBeam(state, dir, fineMode) {
    if (state.status !== 'playing' || !dir) return false;
    const step = (dir > 0 ? 1 : -1) * (fineMode ? 0.25 : 1.0);
    state.beamAngle = clamp(state.beamAngle + step, BEAM_MIN_ANGLE, BEAM_MAX_ANGLE);
    state.beamVel = (dir > 0 ? 1 : -1) * (fineMode ? 6 : 18);
    return true;
  }

  function nudgeSlider(state, dir, fineMode) {
    if (state.status !== 'playing' || !state.folio.hasSliderBob || !dir) return false;
    const step = (dir > 0 ? 1 : -1) * (fineMode ? 0.025 : 0.06);
    state.sliderPos = clamp(state.sliderPos + step, -SLIDER_MAX_POS, SLIDER_MAX_POS);
    return true;
  }

  function triggerSteadyBrake(state) {
    if (!canTriggerSteadyBrake(state)) {
      return false;
    }
    state.brakeCharge = clamp(state.brakeCharge - 0.45, 0, 1);
    state.brakeActiveTimer = 0.65;
    state.beamVel = 0;
    state.plumbVel *= 0.15;
    state.sliderVel *= 0.15;
    state.lastEvents.push({ type: 'brake', text: 'Brass Steady Brake engaged.' });
    return true;
  }

  function canTriggerSteadyBrake(state) {
    if (
      state.status !== 'playing' ||
      state.brakeCharge < 0.45 ||
      state.brakeActiveTimer > 0 ||
      state.inInkBlot
    ) {
      return false;
    }

    const target = getActiveTarget(state);
    if (Math.abs(state.beamAngle - target.angle) > state.folio.tolerance) return false;
    const balance = evaluateBalance(state);
    return !balance.isBalanced && (!balance.plumbSettled || !balance.sliderBalanced);
  }

  function computeVictoryBreakdown(state) {
    if (state.victoryBreakdown) return state.victoryBreakdown;
    const baseScore = 1000 * state.folio.id;
    const avgError = state.accuracySamples > 0 ? state.accuracySum / state.accuracySamples : state.folio.tolerance;
    const accuracyRatio = clamp(1 - avgError / Math.max(0.5, state.folio.tolerance), 0, 1);
    const accuracyBonus = Math.round(accuracyRatio * 900 * (1 + (state.folio.id - 1) * 0.15));
    const timeBonus = Math.round(Math.max(0, state.timeLeft) * 28);
    const purityBonus = Math.round(Math.max(0, state.integrity) * 10);
    const livesBonus = state.lives * 250;
    const totalScore = state.score + baseScore + accuracyBonus + timeBonus + purityBonus + livesBonus;

    const [t1, t2, t3] = state.folio.sealThresholds;
    let seals = 1;
    if (totalScore >= t3) seals = 3;
    else if (totalScore >= t2) seals = 2;
    else if (totalScore >= t1) seals = 1;

    return {
      baseScore,
      accuracyBonus,
      timeBonus,
      purityBonus,
      livesBonus,
      phaseScore: state.phaseScore || state.score,
      totalScore,
      seals
    };
  }

  function applyLifeLossCheck(state) {
    if (state.integrity > 0) return;
    state.lives = Math.max(0, state.lives - 1);
    state.streak = 1.0;
    state.holdProgress = 0;
    if (state.lives > 0) {
      state.integrity = 100;
      state.lifeGraceTimer = 1.5;
      state.lastEvents.push({
        type: 'life',
        text: `Vellum stained! 1 life lost (${state.lives}/${state.maxLives} remaining).`
      });
    } else {
      state.integrity = 0;
      state.status = 'lost';
      state.failReason = 'All 3 lives were lost to iron-gall ink.';
      state.lastEvents.push({ type: 'fail', text: state.failReason });
    }
  }

  function stepSimulation(state, dt, input, rng) {
    if (state.status !== 'playing') return state;
    const randomFn = typeof rng === 'function' ? rng : Math.random;
    const safeDt = clamp(dt, 0, 0.05);

    state.lastEvents = [];
    state.elapsed += safeDt;
    state.timeLeft = Math.max(0, state.timeLeft - safeDt);
    if (state.timeLeft <= 0) {
      state.status = 'lost';
      state.failReason = 'The sandglass emptied before the equilibrium seal set.';
      state.lastEvents.push({ type: 'fail', text: state.failReason });
      return state;
    }
    state.inkStainFlash = Math.max(0, state.inkStainFlash - safeDt * 2.2);
    state.phaseFlash = Math.max(0, state.phaseFlash - safeDt * 1.8);
    state.brakeCharge = clamp(state.brakeCharge + safeDt * 0.16, 0, 1);

    if (state.brakeActiveTimer > 0) {
      state.brakeActiveTimer = Math.max(0, state.brakeActiveTimer - safeDt);
    }
    if (state.lifeGraceTimer > 0) {
      state.lifeGraceTimer = Math.max(0, state.lifeGraceTimer - safeDt);
    }

    for (let i = state.splashes.length - 1; i >= 0; i -= 1) {
      state.splashes[i].life -= safeDt * 2.2;
      if (state.splashes[i].life <= 0) state.splashes.splice(i, 1);
    }

    // 1. Gravity shift cycle
    if (state.gravityEnabled && state.folio.gravity.states.length > 1) {
      state.gravityCycleTimer -= safeDt;
      if (state.gravityCycleTimer <= 0) {
        state.gravityStateIndex = (state.gravityStateIndex + 1) % state.folio.gravity.states.length;
        const nextGrav = state.folio.gravity.states[state.gravityStateIndex];
        state.targetGravityAngle = nextGrav.angleDeg;
        state.targetGravityStrength = nextGrav.strength;
        state.gravityLabel = nextGrav.label;
        state.gravityCycleTimer = state.folio.gravity.cycleSeconds;
        state.lastEvents.push({
          type: 'gravity',
          text: `Gravity shifted: ${nextGrav.label} (${formatSignedDeg(nextGrav.angleDeg)}, ${nextGrav.strength.toFixed(2)}g)`
        });
      }
      const lerpRate = Math.min(1, safeDt * 2.6);
      state.gravityAngle += (state.targetGravityAngle - state.gravityAngle) * lerpRate;
      state.gravityStrength += (state.targetGravityStrength - state.gravityStrength) * lerpRate;
    }

    // 2. Smooth, Shake-Free Beam Rotation Physics
    const fineFactor = input.fineMode ? 0.28 : 1.0;
    const tiltDir = clamp(input.tiltInput || 0, -1, 1);
    const hasPointerTarget =
      typeof input.pointerTargetAngle === 'number' && !Number.isNaN(input.pointerTargetAngle);

    if (hasPointerTarget) {
      const targetAngle = clamp(input.pointerTargetAngle, BEAM_MIN_ANGLE, BEAM_MAX_ANGLE);
      const diff = targetAngle - state.beamAngle;
      if (Math.abs(diff) < 0.04) {
        state.beamAngle = targetAngle;
        state.beamVel = 0;
      } else {
        // Critically damped direct follow — zero overshoot or shaking
        const maxStep = (input.fineMode ? 45 : 140) * safeDt;
        const followStep = clamp(diff * Math.min(1, safeDt * 18), -maxStep, maxStep);
        state.beamAngle = clamp(state.beamAngle + followStep, BEAM_MIN_ANGLE, BEAM_MAX_ANGLE);
        state.beamVel = followStep / Math.max(0.001, safeDt);
      }
    } else if (tiltDir !== 0) {
      // Controlled target angular speed; immediate response without wild acceleration
      const maxSpeed = 38 * fineFactor;
      const desiredVel = tiltDir * maxSpeed;
      const blend = Math.min(1, safeDt * 16);
      state.beamVel += (desiredVel - state.beamVel) * blend;
      state.beamAngle += state.beamVel * safeDt;
    } else {
      // Idle: strong clean damping + subtle counterpoise pull only when significantly off-center
      let driftAccel = 0;
      if (state.folio.hasSliderBob && Math.abs(state.sliderPos) > state.sliderTolerance) {
        const excess = state.sliderPos - Math.sign(state.sliderPos) * state.sliderTolerance;
        driftAccel = excess * state.gravityStrength * 10;
      }
      if (driftAccel === 0) {
        state.beamVel *= Math.exp(-16 * safeDt);
        if (Math.abs(state.beamVel) < 0.15) state.beamVel = 0;
      } else {
        state.beamVel = (state.beamVel + driftAccel * safeDt) * Math.exp(-6 * safeDt);
      }
      state.beamAngle += state.beamVel * safeDt;
    }

    // Clamp cleanly at mechanical stops with zero bounce
    if (state.beamAngle <= BEAM_MIN_ANGLE) {
      state.beamAngle = BEAM_MIN_ANGLE;
      if (state.beamVel < 0) state.beamVel = 0;
    } else if (state.beamAngle >= BEAM_MAX_ANGLE) {
      state.beamAngle = BEAM_MAX_ANGLE;
      if (state.beamVel > 0) state.beamVel = 0;
    }

    // 3. Plumb bob pendulum physics (smooth coupling, zero micro-shake)
    const plumbDisplacement = degToRad(state.plumbAngle - state.gravityAngle);
    const plumbFreqSq = 16.0 * state.gravityStrength;
    const plumbDamping = state.brakeActiveTimer > 0 ? 9.0 : 2.6;
    const smoothCoupling = clamp(state.beamVel, -40, 40) * 0.06;
    const plumbAccelRad =
      -plumbFreqSq * Math.sin(plumbDisplacement) -
      plumbDamping * degToRad(state.plumbVel) -
      degToRad(smoothCoupling);

    state.plumbVel += radToDeg(plumbAccelRad) * safeDt;
    state.plumbAngle = clamp(state.plumbAngle + state.plumbVel * safeDt, -58, 58);

    // Deadband so calm plumb bob settles cleanly with zero micro-jitter
    if (
      Math.abs(state.plumbVel) < 0.25 &&
      Math.abs(state.plumbAngle - state.gravityAngle) < 0.15 &&
      Math.abs(state.beamVel) < 1
    ) {
      state.plumbVel = 0;
      state.plumbAngle = state.gravityAngle;
    }

    // 4. Sliding counterweight bob physics
    if (state.folio.hasSliderBob) {
      const bobInput = clamp(input.bobInput || 0, -1, 1);
      const slideForce = Math.sin(degToRad(state.beamAngle - state.gravityAngle)) * state.gravityStrength * 0.95;
      const trimForce = bobInput * (input.fineMode ? 1.2 : 2.4);
      const slideDamp = state.brakeActiveTimer > 0 ? 9.5 : 3.2;
      const centerSpring = state.sliderPos * 16.0;
      const sliderAccel = slideForce + trimForce - centerSpring - state.sliderVel * slideDamp;

      state.sliderVel += sliderAccel * safeDt;
      state.sliderPos += state.sliderVel * safeDt;

      if (state.sliderPos <= -SLIDER_MAX_POS) {
        state.sliderPos = -SLIDER_MAX_POS;
        if (state.sliderVel < 0) state.sliderVel = 0;
      } else if (state.sliderPos >= SLIDER_MAX_POS) {
        state.sliderPos = SLIDER_MAX_POS;
        if (state.sliderVel > 0) state.sliderVel = 0;
      }
    }

    // 5. Ink Blot Arc Obstacle Collision
    let touchingBlot = false;
    for (let i = 0; i < state.folio.inkBlots.length; i += 1) {
      const blot = state.folio.inkBlots[i];
      const effRad = getBlotEffectiveRadius(blot, state.elapsed);
      if (Math.abs(state.beamAngle - blot.angleDeg) <= effRad) {
        touchingBlot = true;
        break;
      }
    }
    state.inInkBlot = touchingBlot;
    if (touchingBlot) {
      state.inkExposureTime += safeDt;
      state.streak = 1.0;
      state.inkStainFlash = Math.max(state.inkStainFlash, 0.55);
      if (state.lifeGraceTimer <= 0) {
        state.integrity = Math.max(0, state.integrity - safeDt * 22);
        applyLifeLossCheck(state);
        if (state.status !== 'playing') return state;
      }
    }

    // 6. Falling Ink Droplets
    if (state.folio.inkDrops && state.folio.inkDrops.enabled) {
      state.dropSpawnTimer -= safeDt;
      if (state.dropSpawnTimer <= 0) {
        state.dropSpawnTimer = state.folio.inkDrops.intervalSeconds * (0.85 + randomFn() * 0.3);
        const gravRad = degToRad(state.gravityAngle);
        const speed = state.folio.inkDrops.speed;
        state.drops.push({
          id: state.nextDropId++,
          x: randomFn() * 1.4 - 0.7,
          y: -0.92,
          vx: Math.sin(gravRad) * speed,
          vy: Math.cos(gravRad) * speed,
          r: state.folio.inkDrops.radius || 0.045
        });
      }
    }

    const beamRad = degToRad(state.beamAngle);
    const bx = Math.cos(beamRad) * BEAM_HALF_LEN;
    const by = Math.sin(beamRad) * BEAM_HALF_LEN;
    const plumbRad = degToRad(state.plumbAngle);
    const px = Math.sin(plumbRad) * PLUMB_LENGTH;
    const py = Math.cos(plumbRad) * PLUMB_LENGTH;

    for (let i = state.drops.length - 1; i >= 0; i -= 1) {
      const d = state.drops[i];
      const gravRad = degToRad(state.gravityAngle);
      const speed = (state.folio.inkDrops && state.folio.inkDrops.speed) || 0.45;
      d.vx = Math.sin(gravRad) * speed * state.gravityStrength;
      d.vy = Math.cos(gravRad) * speed * state.gravityStrength;
      d.x += d.vx * safeDt;
      d.y += d.vy * safeDt;

      const hitBeamDist = pointToSegmentDist(d.x, d.y, -bx, -by, bx, by);
      const hitPlumbDist = Math.hypot(d.x - px, d.y - py);

      if (hitBeamDist <= d.r + 0.028 || hitPlumbDist <= d.r + PLUMB_RADIUS) {
        state.streak = 1.0;
        state.inkStainFlash = 1.0;
        state.holdProgress = Math.max(0, state.holdProgress - 0.22);
        const impactSide = d.x >= 0 ? 1 : -1;
        state.plumbVel += impactSide * 18;
        state.splashes.push({ x: d.x, y: d.y, life: 1.0 });
        state.lastEvents.push({ type: 'ink', text: 'Ink droplet struck the brass balance!' });
        state.drops.splice(i, 1);

        if (state.lifeGraceTimer <= 0) {
          state.integrity = Math.max(0, state.integrity - 35);
          applyLifeLossCheck(state);
          if (state.status !== 'playing') return state;
        }
        continue;
      }

      if (d.y > 1.05 || d.x < -1.1 || d.x > 1.1) {
        state.drops.splice(i, 1);
      }
    }

    // 7. Target Equilibrium Check & Phase Progression
    const target = getActiveTarget(state);
    const balance = evaluateBalance(state);
    const angleErr = balance.angleErr;
    state.inAngleZone = balance.inAngleZone;
    state.plumbSettled = balance.plumbSettled;
    state.sliderBalanced = balance.sliderBalanced;

    if (balance.isBalanced) {
      state.holdProgress = clamp(state.holdProgress + safeDt / state.folio.holdDuration, 0, 1);
      state.accuracySum += angleErr;
      state.accuracySamples += 1;
      state.streak = clamp(state.streak + safeDt * 0.18, 1.0, 2.5);
    } else {
      const decay = state.inInkBlot ? 0.55 : 0.24;
      state.holdProgress = Math.max(0, state.holdProgress - safeDt * decay);
    }

    if (state.holdProgress >= 1) {
      const phasePoints = Math.round(450 * state.streak);
      state.score += phasePoints;
      state.phaseScore += phasePoints;
      state.phaseFlash = 1.0;

      if (state.targetIndex + 1 < state.folio.targets.length) {
        state.targetIndex += 1;
        state.holdProgress = 0;
        const nextTarget = getActiveTarget(state);
        state.lastEvents.push({
          type: 'phase',
          text: `Seal locked! Next target: ${formatSignedDeg(nextTarget.angle)} (${nextTarget.label})`
        });
      } else {
        state.status = 'won';
        state.victoryBreakdown = computeVictoryBreakdown(state);
        state.score = state.victoryBreakdown.totalScore;
        state.lastEvents.push({ type: 'win', text: `Folio ${state.folio.roman} sealed!` });
        return state;
      }
    }

    return state;
  }

  const api = {
    BEAM_MIN_ANGLE,
    BEAM_MAX_ANGLE,
    BEAM_HALF_LEN,
    PLUMB_LENGTH,
    PLUMB_RADIUS,
    SLIDER_MAX_POS,
    clamp,
    degToRad,
    radToDeg,
    formatSignedDeg,
    pointToSegmentDist,
    createLevelState,
    getActiveTarget,
    evaluateBalance,
    calculateLineProgress,
    getBlotEffectiveRadius,
    nudgeBeam,
    nudgeSlider,
    canTriggerSteadyBrake,
    triggerSteadyBrake,
    computeVictoryBreakdown,
    stepSimulation
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChroniclePhysics = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
