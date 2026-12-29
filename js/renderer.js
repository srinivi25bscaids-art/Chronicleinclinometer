(function (global) {
  'use strict';

  function createRenderer(canvas, physics) {
    const ctx = canvas.getContext('2d');
    let width = 640;
    let height = 460;
    let dpr = 1;

    // Decorative floating aether motes in normalized [-1, 1] coords
    const motes = [];
    for (let i = 0; i < 22; i += 1) {
      motes.push({
        x: ((i * 37) % 100) / 50 - 1,
        y: ((i * 53) % 100) / 50 - 1,
        size: 1.3 + (i % 3) * 0.7,
        alpha: 0.18 + (i % 4) * 0.08
      });
    }

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(320, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function getMetrics() {
      const cx = width * 0.5;
      const cy = height * 0.46;
      const scale = Math.min(width, height) * 0.48;
      return { cx, cy, scale };
    }

    function drawManuscriptBackdrop(cx, cy, scale, state) {
      // Subtle parchment glow
      const bgGrad = ctx.createRadialGradient(cx, cy, scale * 0.1, cx, cy, scale * 1.45);
      bgGrad.addColorStop(0, '#fcf4df');
      bgGrad.addColorStop(0.65, '#edd9ae');
      bgGrad.addColorStop(1, '#d3b278');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Celestial manuscript geometry circles
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(139, 90, 43, 0.22)';
      ctx.lineWidth = 1;
      [0.34, 0.58, 0.88, 0.96].forEach(function (r) {
        ctx.beginPath();
        ctx.arc(0, 0, scale * r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Crosshairs
      ctx.strokeStyle = 'rgba(27, 73, 101, 0.18)';
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(-scale * 0.95, 0);
      ctx.lineTo(scale * 0.95, 0);
      ctx.moveTo(0, -scale * 0.88);
      ctx.lineTo(0, scale * 0.95);
      ctx.stroke();
      ctx.setLineDash([]);

      // Drifting aether motes aligned to gravity
      const gravRad = physics.degToRad(state.gravityAngle);
      const driftX = Math.sin(gravRad) * state.gravityStrength * 0.14;
      const driftY = Math.cos(gravRad) * state.gravityStrength * 0.14;
      ctx.fillStyle = 'rgba(181, 130, 38, 0.36)';
      for (let i = 0; i < motes.length; i += 1) {
        const m = motes[i];
        const mx = ((((m.x + state.elapsed * driftX + 1) % 2) + 2) % 2 - 1) * width * 0.46;
        const my = ((((m.y + state.elapsed * driftY + 1) % 2) + 2) % 2 - 1) * height * 0.46;
        ctx.globalAlpha = m.alpha;
        ctx.beginPath();
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    function drawProtractorArc(cx, cy, scale, state) {
      const arcR = scale * 0.78;
      const minRad = physics.degToRad(physics.BEAM_MIN_ANGLE);
      const maxRad = physics.degToRad(physics.BEAM_MAX_ANGLE);

      ctx.save();
      ctx.translate(cx, cy);

      // Outer brass protractor band (right-hand measurement arc)
      ctx.beginPath();
      ctx.arc(0, 0, arcR, minRad - 0.08, maxRad + 0.08);
      ctx.strokeStyle = 'rgba(90, 61, 14, 0.85)';
      ctx.lineWidth = 22;
      ctx.stroke();

      const ringGrad = ctx.createLinearGradient(0, -arcR, 0, arcR);
      ringGrad.addColorStop(0, '#f3d786');
      ringGrad.addColorStop(0.5, '#c59436');
      ringGrad.addColorStop(1, '#845916');
      ctx.beginPath();
      ctx.arc(0, 0, arcR, minRad - 0.06, maxRad + 0.06);
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = 17;
      ctx.stroke();

      // Mirror counter-arc on left for visual balance
      ctx.beginPath();
      ctx.arc(0, 0, arcR, Math.PI + minRad - 0.06, Math.PI + maxRad + 0.06);
      ctx.strokeStyle = 'rgba(139, 90, 43, 0.28)';
      ctx.lineWidth = 8;
      ctx.stroke();

      // Target Angle Sector
      const target = physics.getActiveTarget(state);
      const tol = state.folio.tolerance;
      const tStart = physics.degToRad(target.angle - tol);
      const tEnd = physics.degToRad(target.angle + tol);

      // Translucent target wedge from pivot
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, arcR - 10, tStart, tEnd);
      ctx.closePath();
      ctx.fillStyle = state.inAngleZone
        ? 'rgba(45, 106, 79, 0.20)'
        : 'rgba(207, 160, 66, 0.16)';
      ctx.fill();

      // Target arc band
      ctx.beginPath();
      ctx.arc(0, 0, arcR, tStart, tEnd);
      ctx.strokeStyle = state.inAngleZone ? '#2d6a4f' : '#8e1b1e';
      ctx.lineWidth = 19;
      ctx.stroke();

      // Golden Equilibrium progress ring inside target band
      if (state.holdProgress > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, arcR + 14, tStart, tStart + (tEnd - tStart) * state.holdProgress);
        ctx.strokeStyle = '#40916c';
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      // Target diamond pip & visible Target Angle callout
      const tMid = physics.degToRad(target.angle);
      const tx = Math.cos(tMid) * (arcR + 17);
      const ty = Math.sin(tMid) * (arcR + 17);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(tMid);
      ctx.fillStyle = state.inAngleZone ? '#40916c' : '#8e1b1e';
      ctx.strokeStyle = '#f7e19c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(0, -5);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Target Angle pill label inside dial
      const labelR = arcR - 36;
      const lxT = Math.cos(tMid) * labelR;
      const lyT = Math.sin(tMid) * labelR;
      const tgtText = 'TGT ' + physics.formatSignedDeg(target.angle);
      ctx.save();
      ctx.font = '700 10px Georgia, serif';
      const tw = ctx.measureText(tgtText).width + 10;
      ctx.fillStyle = state.inAngleZone ? 'rgba(45, 106, 79, 0.92)' : 'rgba(142, 27, 30, 0.92)';
      ctx.strokeStyle = '#f7e19c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(lxT - tw / 2, lyT - 9, tw, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbf2dc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tgtText, lxT, lyT);
      ctx.restore();

      // Engraved degree ticks on right arc
      for (let deg = physics.BEAM_MIN_ANGLE; deg <= physics.BEAM_MAX_ANGLE; deg += 2) {
        const rad = physics.degToRad(deg);
        const isMajor = deg % 15 === 0;
        const isMed = deg % 5 === 0;
        const inner = arcR - (isMajor ? 14 : isMed ? 9 : 5);
        const outer = arcR + (isMajor ? 9 : 5);

        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
        ctx.lineTo(Math.cos(rad) * outer, Math.sin(rad) * outer);
        ctx.strokeStyle = isMajor ? '#24170c' : 'rgba(36, 23, 12, 0.55)';
        ctx.lineWidth = isMajor ? 1.8 : 1;
        ctx.stroke();

        if (isMajor) {
          const lx = Math.cos(rad) * (arcR + 27);
          const ly = Math.sin(rad) * (arcR + 27);
          ctx.fillStyle = '#3c2716';
          ctx.font = '600 11px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText((deg > 0 ? '+' : '') + deg + '°', lx, ly);
        }
      }

      // Ink Blots along the arc
      for (let i = 0; i < state.folio.inkBlots.length; i += 1) {
        const blot = state.folio.inkBlots[i];
        const effRad = physics.getBlotEffectiveRadius(blot, state.elapsed);
        const bStart = physics.degToRad(blot.angleDeg - effRad);
        const bEnd = physics.degToRad(blot.angleDeg + effRad);
        const bMid = physics.degToRad(blot.angleDeg);

        ctx.beginPath();
        ctx.arc(0, 0, arcR, bStart, bEnd);
        ctx.strokeStyle = 'rgba(20, 15, 18, 0.88)';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.lineCap = 'butt';

        // Organic iron-gall ink splatter lobes
        for (let lobe = -1; lobe <= 1; lobe += 1) {
          const lAng = bMid + lobe * physics.degToRad(effRad * 0.45);
          const lRad = arcR + (lobe === 0 ? 4 : -4);
          ctx.beginPath();
          ctx.arc(
            Math.cos(lAng) * lRad,
            Math.sin(lAng) * lRad,
            scale * (lobe === 0 ? 0.042 : 0.028),
            0,
            Math.PI * 2
          );
          ctx.fillStyle = '#18141c';
          ctx.fill();
        }
      }

      ctx.restore();
    }

    function drawPlumbBob(cx, cy, scale, state) {
      const plumbRad = physics.degToRad(state.plumbAngle);
      const len = scale * physics.PLUMB_LENGTH;
      const px = cx + Math.sin(plumbRad) * len;
      const py = cy + Math.cos(plumbRad) * len;

      ctx.save();
      // Rest-angle guide tick (gravity direction)
      const gRad = physics.degToRad(state.gravityAngle);
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(gRad) * (len * 0.72), cy + Math.cos(gRad) * (len * 0.72));
      ctx.lineTo(cx + Math.sin(gRad) * (len + 26), cy + Math.cos(gRad) * (len + 26));
      ctx.strokeStyle = 'rgba(27, 73, 101, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Braided cord
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.strokeStyle = '#5a3d0e';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Plumb weight
      ctx.translate(px, py);
      ctx.rotate(-plumbRad);

      if (state.plumbSettled) {
        ctx.beginPath();
        ctx.arc(0, 0, scale * 0.068, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(45, 106, 79, 0.16)';
        ctx.fill();
      }

      const bobGrad = ctx.createLinearGradient(-12, -12, 12, 18);
      bobGrad.addColorStop(0, '#f7e19c');
      bobGrad.addColorStop(0.55, '#c59436');
      bobGrad.addColorStop(1, '#5a3d0e');

      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(11, 2);
      ctx.lineTo(0, 20);
      ctx.lineTo(-11, 2);
      ctx.closePath();
      ctx.fillStyle = bobGrad;
      ctx.strokeStyle = state.plumbSettled ? '#2d6a4f' : '#8e1b1e';
      ctx.lineWidth = 1.8;
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    function drawBeamAndSlider(cx, cy, scale, state) {
      const halfLen = scale * physics.BEAM_HALF_LEN;
      const beamRad = physics.degToRad(state.beamAngle);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(beamRad);

      // Shadow beneath beam
      ctx.fillStyle = 'rgba(30, 18, 8, 0.24)';
      ctx.fillRect(-halfLen, 4, halfLen * 2, 10);

      // Main sculpted brass beam
      const beamGrad = ctx.createLinearGradient(0, -10, 0, 10);
      beamGrad.addColorStop(0, '#f7e19c');
      beamGrad.addColorStop(0.45, '#c99738');
      beamGrad.addColorStop(1, '#6f4b12');

      ctx.beginPath();
      ctx.moveTo(-halfLen, -5);
      ctx.lineTo(halfLen - 18, -7);
      ctx.lineTo(halfLen + 14, 0);
      ctx.lineTo(halfLen - 18, 7);
      ctx.lineTo(-halfLen, 5);
      ctx.closePath();
      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = '#3b250a';
      ctx.lineWidth = 1.6;
      ctx.fill();
      ctx.stroke();

      // Engraved rail slot along beam
      ctx.beginPath();
      ctx.moveTo(-halfLen * 0.85, 0);
      ctx.lineTo(halfLen * 0.82, 0);
      ctx.strokeStyle = 'rgba(38, 23, 9, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Safe counterpoise balance zone marker
      if (state.folio.hasSliderBob) {
        const tolX = halfLen * state.folio.sliderTolerance;
        ctx.fillStyle = state.sliderBalanced
          ? 'rgba(45, 106, 79, 0.35)'
          : 'rgba(181, 71, 8, 0.28)';
        ctx.fillRect(-tolX, -6, tolX * 2, 12);

        // Sliding brass counterweight bob
        const sx = state.sliderPos * halfLen;
        ctx.save();
        ctx.translate(sx, 0);
        ctx.fillStyle = state.sliderBalanced ? '#2d6a4f' : '#b54708';
        ctx.strokeStyle = '#f7e19c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(-11, -13, 22, 26, 4);
        } else {
          ctx.rect(-11, -13, 22, 26);
        }
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#f7e19c';
        ctx.fill();
        ctx.restore();
      }

      // Pointer grip handle & crimson needle tip
      ctx.beginPath();
      ctx.arc(halfLen + 14, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = state.inInkBlot ? '#18141c' : state.inAngleZone ? '#40916c' : '#8e1b1e';
      ctx.strokeStyle = '#f7e19c';
      ctx.lineWidth = 1.8;
      ctx.fill();
      ctx.stroke();

      // Left counterweight cap
      ctx.beginPath();
      ctx.arc(-halfLen, 0, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#cfa042';
      ctx.strokeStyle = '#3b250a';
      ctx.lineWidth = 1.6;
      ctx.fill();
      ctx.stroke();

      // Center brass pivot jewel
      if (state.brakeActiveTimer > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, 26 + Math.sin(state.elapsed * 20) * 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(42, 111, 151, 0.72)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#cfa042';
      ctx.strokeStyle = '#3b250a';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#8e1b1e';
      ctx.fill();

      ctx.restore();
    }

    function drawInkDropsAndSplashes(cx, cy, scale, state) {
      ctx.save();
      ctx.translate(cx, cy);

      // Active falling droplets
      for (let i = 0; i < state.drops.length; i += 1) {
        const d = state.drops[i];
        const dx = d.x * scale;
        const dy = d.y * scale;
        const r = d.r * scale;
        const gravRad = physics.degToRad(state.gravityAngle);

        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(-gravRad);

        // Teardrop silhouette
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.5);
        ctx.quadraticCurveTo(r * 1.1, 0, 0, r);
        ctx.quadraticCurveTo(-r * 1.1, 0, 0, -r * 1.5);
        ctx.closePath();
        ctx.fillStyle = '#17121a';
        ctx.strokeStyle = '#53384a';
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();

        // Highlight glint
        ctx.beginPath();
        ctx.arc(-r * 0.28, r * 0.12, r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(230, 220, 240, 0.45)';
        ctx.fill();
        ctx.restore();
      }

      // Splash bursts
      for (let i = 0; i < state.splashes.length; i += 1) {
        const s = state.splashes[i];
        ctx.beginPath();
        ctx.arc(s.x * scale, s.y * scale, (1.3 - s.life) * scale * 0.11, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(25, 18, 28, ${Math.max(0, s.life * 0.75)})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawGravityCompass(state) {
      const gx = width - 58;
      const gy = 56;
      const r = 34;

      ctx.save();
      ctx.translate(gx, gy);

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(36, 24, 14, 0.9)';
      ctx.strokeStyle = '#cfa042';
      ctx.lineWidth = 3;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(247, 225, 156, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Arrow showing downward gravity vector
      const gRad = physics.degToRad(state.gravityAngle);
      ctx.save();
      ctx.rotate(-gRad);
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(0, 18);
      ctx.strokeStyle = '#8ecae6';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.lineTo(-6, 11);
      ctx.lineTo(6, 11);
      ctx.closePath();
      ctx.fillStyle = '#8ecae6';
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#f7e19c';
      ctx.font = '700 9px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('GRAV', 0, -r + 13);

      ctx.restore();
    }

    function drawCanvasPlate(state) {
      const target = physics.getActiveTarget(state);
      const curStr = physics.formatSignedDeg(state.beamAngle);
      const tgtStr = physics.formatSignedDeg(target.angle);
      const hearts = '♥'.repeat(state.lives) + '♡'.repeat(Math.max(0, state.maxLives - state.lives));

      ctx.save();
      ctx.fillStyle = 'rgba(34, 22, 12, 0.88)';
      ctx.strokeStyle = '#cfa042';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(12, 12, 228, 48);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f7e19c';
      ctx.font = '700 11px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(`LVL ${state.folio.id}/8 (${state.folio.roman})  •  ${hearts}`, 22, 30);

      ctx.fillStyle = state.inAngleZone ? '#80ed99' : '#f5ead0';
      ctx.font = '700 12px "Courier New", monospace';
      ctx.fillText(`CUR ${curStr}   TGT ${tgtStr}`, 22, 49);
      ctx.restore();
    }

    function drawFlashes(state) {
      if (state.inkStainFlash > 0) {
        ctx.fillStyle = `rgba(142, 27, 30, ${state.inkStainFlash * 0.18})`;
        ctx.fillRect(0, 0, width, height);
      }
      if (state.phaseFlash > 0) {
        ctx.fillStyle = `rgba(247, 225, 156, ${state.phaseFlash * 0.25})`;
        ctx.fillRect(0, 0, width, height);
      }
      if (state.lifeGraceTimer > 0) {
        ctx.strokeStyle = 'rgba(184, 41, 46, 0.55)';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, width - 8, height - 8);
      }
    }

    function render(state) {
      const { cx, cy, scale } = getMetrics();
      drawManuscriptBackdrop(cx, cy, scale, state);
      drawProtractorArc(cx, cy, scale, state);
      drawPlumbBob(cx, cy, scale, state);
      drawBeamAndSlider(cx, cy, scale, state);
      drawInkDropsAndSplashes(cx, cy, scale, state);
      drawGravityCompass(state);
      drawCanvasPlate(state);
      drawFlashes(state);
    }

    function pointerEventToAngle(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { cx, cy } = getMetrics();
      let dx = x - cx;
      let dy = y - cy;
      // Allow dragging either right or left arm naturally
      if (dx < 0) {
        dx = -dx;
        dy = -dy;
      }
      return physics.clamp(physics.radToDeg(Math.atan2(dy, dx)), physics.BEAM_MIN_ANGLE, physics.BEAM_MAX_ANGLE);
    }

    return {
      resize,
      render,
      pointerEventToAngle
    };
  }

  const api = { createRenderer };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChronicleRenderer = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
