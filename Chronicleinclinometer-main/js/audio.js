(function (global) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let enabled = true;

    function ensureContext() {
      if (!enabled) return null;
      if (typeof window === 'undefined') return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) {
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function playTone(freq, duration, type, gainVal, slideToFreq) {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideToFreq) {
        osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + duration);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal || 0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      isEnabled: function () {
        return enabled;
      },
      setEnabled: function (val) {
        enabled = Boolean(val);
      },
      playClick: function () {
        playTone(640, 0.06, 'triangle', 0.045, 420);
      },
      playBrake: function () {
        playTone(210, 0.18, 'sawtooth', 0.04, 120);
      },
      playGravityShift: function () {
        playTone(260, 0.35, 'sine', 0.07, 390);
      },
      playInkHit: function () {
        playTone(150, 0.22, 'square', 0.055, 82);
      },
      playPhaseSeal: function () {
        playTone(523.25, 0.18, 'triangle', 0.08);
        setTimeout(function () {
          playTone(659.25, 0.24, 'triangle', 0.08);
        }, 90);
      },
      playVictory: function () {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (note, idx) {
          setTimeout(function () {
            playTone(note, 0.28, 'triangle', 0.075);
          }, idx * 95);
        });
      },
      playFail: function () {
        [280, 220, 165].forEach(function (note, idx) {
          setTimeout(function () {
            playTone(note, 0.25, 'sawtooth', 0.045);
          }, idx * 120);
        });
      }
    };
  }

  const api = { createAudioEngine };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChronicleAudio = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
