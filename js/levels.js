(function (global) {
  'use strict';

  const FOLIOS = [
    {
      id: 1,
      roman: 'I',
      title: 'First Calibration',
      lore: 'Align the brass arm to the gilded sector and let the plumb bob settle before the sandglass empties.',
      tutorial: {
        enabled: true,
        title: 'Folio I Tutorial',
        target: 'Target +15°',
        beam: 'Move Right / Left with A, D, Arrow keys, or drag the dial.',
        bobs: 'Center the counterweight with Q / E. Keep the plumb bob steady.',
        confirmation: 'When Matched, keep both bobs stable for 2.2s or press the Steady Brake / Space to damp sway.'
      },
      timeLimit: 55,
      tolerance: 3.8,
      holdDuration: 2.2,
      initialBeamAngle: -22,
      targets: [
        { angle: 15, label: 'Eastward Alignment' }
      ],
      hasSliderBob: true,
      initialBobOffset: -0.14,
      bobSafeHalfWidth: 0.16,
      pendulumSafeDeg: 10,
      gravity: {
        enabled: false,
        cycleSeconds: 0,
        states: [{ angleDeg: 0, strength: 1.0, label: 'True Plumb' }]
      },
      inkBlots: [],
      inkDrops: { enabled: false, intervalSeconds: 0, speed: 0, radius: 0.04 },
      sealThresholds: [900, 1550, 2100]
    },
    {
      id: 2,
      roman: 'II',
      title: 'Counterpoise Trial',
      lore: 'A sliding brass counterpoise now rides the beam. Trim it near center with Q / E as you visit two target angles.',
      timeLimit: 70,
      tolerance: 3.4,
      holdDuration: 2.4,
      initialBeamAngle: 12,
      targets: [
        { angle: -22, label: 'Westward Seal' },
        { angle: 24, label: 'Eastward Seal' }
      ],
      hasSliderBob: true,
      initialBobOffset: 0.18,
      bobSafeHalfWidth: 0.15,
      pendulumSafeDeg: 9.5,
      gravity: {
        enabled: false,
        cycleSeconds: 0,
        states: [{ angleDeg: 0, strength: 1.0, label: 'True Plumb' }]
      },
      inkBlots: [],
      inkDrops: { enabled: false, intervalSeconds: 0, speed: 0, radius: 0.04 },
      sealThresholds: [1800, 2700, 3450]
    },
    {
      id: 3,
      roman: 'III',
      title: 'Iron-Gall Stains',
      lore: 'Careless scribes spilled iron-gall ink across the brass arc. Steer cleanly around dark blots to preserve vellum purity.',
      timeLimit: 75,
      tolerance: 3.2,
      holdDuration: 2.5,
      initialBeamAngle: -32,
      targets: [
        { angle: 28, label: 'Upper Script' },
        { angle: -18, label: 'Lower Rubric' }
      ],
      hasSliderBob: true,
      initialBobOffset: -0.18,
      bobSafeHalfWidth: 0.14,
      pendulumSafeDeg: 9,
      gravity: {
        enabled: false,
        cycleSeconds: 0,
        states: [{ angleDeg: 0, strength: 1.0, label: 'True Plumb' }]
      },
      inkBlots: [
        { angleDeg: 4, radiusDeg: 6.5, pulseSpeed: 1.4, pulseAmp: 1.0 },
        { angleDeg: -38, radiusDeg: 5.5, pulseSpeed: 1.1, pulseAmp: 0.8 }
      ],
      inkDrops: { enabled: false, intervalSeconds: 0, speed: 0, radius: 0.04 },
      sealThresholds: [2500, 3600, 4500]
    },
    {
      id: 4,
      roman: 'IV',
      title: 'Aetherial Drift',
      lore: 'Celestial tides bend downward pull eastward and westward. Watch the Gravity Compass and compensate with the counterpoise.',
      timeLimit: 80,
      tolerance: 3.0,
      holdDuration: 2.6,
      initialBeamAngle: 0,
      targets: [
        { angle: -25, label: 'Lunar Declination' },
        { angle: 20, label: 'Solar Ascent' }
      ],
      hasSliderBob: true,
      initialBobOffset: 0.16,
      bobSafeHalfWidth: 0.14,
      pendulumSafeDeg: 8.5,
      gravity: {
        enabled: true,
        cycleSeconds: 9.0,
        states: [
          { angleDeg: 0, strength: 1.0, label: 'Zenith' },
          { angleDeg: 16, strength: 1.12, label: 'East Drift' },
          { angleDeg: -16, strength: 1.12, label: 'West Drift' }
        ]
      },
      inkBlots: [
        { angleDeg: 0, radiusDeg: 5.0, pulseSpeed: 1.5, pulseAmp: 0.8 }
      ],
      inkDrops: { enabled: false, intervalSeconds: 0, speed: 0, radius: 0.04 },
      sealThresholds: [3200, 4500, 5600]
    },
    {
      id: 5,
      roman: 'V',
      title: 'Dripping Quill',
      lore: 'Quills above the folio drip heavy ink along gravity’s vector. Tilt away from falling drops and engage the Steady Brake when struck.',
      timeLimit: 85,
      tolerance: 2.8,
      holdDuration: 2.6,
      initialBeamAngle: 18,
      targets: [
        { angle: -30, label: 'Margin Seal' },
        { angle: 32, label: 'Colophon Seal' }
      ],
      hasSliderBob: true,
      initialBobOffset: -0.20,
      bobSafeHalfWidth: 0.13,
      pendulumSafeDeg: 8.5,
      gravity: {
        enabled: true,
        cycleSeconds: 10.5,
        states: [
          { angleDeg: -12, strength: 1.05, label: 'West Pull' },
          { angleDeg: 12, strength: 1.05, label: 'East Pull' }
        ]
      },
      inkBlots: [
        { angleDeg: -6, radiusDeg: 5.5, pulseSpeed: 1.6, pulseAmp: 1.0 }
      ],
      inkDrops: { enabled: true, intervalSeconds: 2.6, speed: 0.44, radius: 0.045 },
      sealThresholds: [3900, 5400, 6700]
    },
    {
      id: 6,
      roman: 'VI',
      title: 'Tidal Astrolabe',
      lore: 'Stronger gravitational surges strain the brass pivot while twin ink stains guard the center line.',
      timeLimit: 90,
      tolerance: 2.5,
      holdDuration: 2.8,
      initialBeamAngle: -10,
      targets: [
        { angle: 36, label: 'Apogee' },
        { angle: -34, label: 'Perigee' }
      ],
      hasSliderBob: true,
      initialBobOffset: 0.20,
      bobSafeHalfWidth: 0.125,
      pendulumSafeDeg: 8,
      gravity: {
        enabled: true,
        cycleSeconds: 8.0,
        states: [
          { angleDeg: 22, strength: 1.25, label: 'Heavy East' },
          { angleDeg: 0, strength: 0.82, label: 'Light Zenith' },
          { angleDeg: -22, strength: 1.25, label: 'Heavy West' }
        ]
      },
      inkBlots: [
        { angleDeg: 10, radiusDeg: 5.5, pulseSpeed: 1.8, pulseAmp: 1.2 },
        { angleDeg: -12, radiusDeg: 5.5, pulseSpeed: 1.8, pulseAmp: 1.2 }
      ],
      inkDrops: { enabled: true, intervalSeconds: 2.3, speed: 0.48, radius: 0.046 },
      sealThresholds: [4600, 6200, 7700]
    },
    {
      id: 7,
      roman: 'VII',
      title: 'Crimson Pendulum',
      lore: 'Precision narrows to vernier tolerances. Use Shift for Fine Trim and balance the counterpoise amid steady inkfall.',
      timeLimit: 95,
      tolerance: 2.2,
      holdDuration: 3.0,
      initialBeamAngle: 40,
      targets: [
        { angle: -26, label: 'First Rubric' },
        { angle: 14, label: 'Second Rubric' },
        { angle: -42, label: 'Third Rubric' }
      ],
      hasSliderBob: true,
      initialBobOffset: -0.22,
      bobSafeHalfWidth: 0.12,
      pendulumSafeDeg: 7.5,
      gravity: {
        enabled: true,
        cycleSeconds: 7.5,
        states: [
          { angleDeg: -18, strength: 1.2, label: 'West Surge' },
          { angleDeg: 18, strength: 1.3, label: 'East Surge' }
        ]
      },
      inkBlots: [
        { angleDeg: -4, radiusDeg: 5.5, pulseSpeed: 2.0, pulseAmp: 1.2 },
        { angleDeg: 30, radiusDeg: 5.0, pulseSpeed: 1.7, pulseAmp: 1.0 }
      ],
      inkDrops: { enabled: true, intervalSeconds: 2.0, speed: 0.52, radius: 0.048 },
      sealThresholds: [5800, 7800, 9600]
    },
    {
      id: 8,
      roman: 'VIII',
      title: 'Royal Astrolabe',
      lore: 'Three vernier seals amid oscillating celestial gravity, pulsing ink pools, and relentless quill drops.',
      timeLimit: 105,
      tolerance: 1.9,
      holdDuration: 3.0,
      initialBeamAngle: -45,
      targets: [
        { angle: 21, label: 'Alpha Calibration' },
        { angle: -29, label: 'Beta Calibration' },
        { angle: 40, label: 'Omega Seal' }
      ],
      hasSliderBob: true,
      initialBobOffset: 0.22,
      bobSafeHalfWidth: 0.115,
      pendulumSafeDeg: 7.0,
      gravity: {
        enabled: true,
        cycleSeconds: 6.8,
        states: [
          { angleDeg: 24, strength: 1.35, label: 'East Gale' },
          { angleDeg: -24, strength: 1.35, label: 'West Gale' },
          { angleDeg: 0, strength: 0.78, label: 'Aether Calm' }
        ]
      },
      inkBlots: [
        { angleDeg: 0, radiusDeg: 5.5, pulseSpeed: 2.2, pulseAmp: 1.3 },
        { angleDeg: -14, radiusDeg: 4.8, pulseSpeed: 1.9, pulseAmp: 1.1 },
        { angleDeg: 52, radiusDeg: 5.0, pulseSpeed: 1.6, pulseAmp: 1.0 }
      ],
      inkDrops: { enabled: true, intervalSeconds: 1.75, speed: 0.55, radius: 0.05 },
      sealThresholds: [7000, 9400, 11400]
    },
    {
      id: 9,
      roman: 'IX',
      title: 'Void Chronicle',
      lore: 'The ultimate four-phase calibration: extreme vernier tolerances, violent aether tides, a nearly centered counterweight, and overlapping ink hazards.',
      timeLimit: 115,
      tolerance: 1.5,
      holdDuration: 3.5,
      initialBeamAngle: -55,
      targets: [
        { angle: 54, label: 'Zenith Crown' },
        { angle: -48, label: 'Obsidian Declination' },
        { angle: 12, label: 'Aether Meridian' },
        { angle: -36, label: 'Final Eclipse' }
      ],
      hasSliderBob: true,
      initialBobOffset: 0.24,
      bobSafeHalfWidth: 0.09,
      pendulumSafeDeg: 5.8,
      gravity: {
        enabled: true,
        cycleSeconds: 5.8,
        states: [
          { angleDeg: 27, strength: 1.45, label: 'Void East' },
          { angleDeg: -27, strength: 1.45, label: 'Void West' },
          { angleDeg: 0, strength: 0.68, label: 'Aether Null' }
        ]
      },
      inkBlots: [
        { angleDeg: 0, radiusDeg: 6.0, pulseSpeed: 2.4, pulseAmp: 1.5 },
        { angleDeg: 24, radiusDeg: 4.8, pulseSpeed: 2.2, pulseAmp: 1.3 },
        { angleDeg: -24, radiusDeg: 4.8, pulseSpeed: 2.2, pulseAmp: 1.3 }
      ],
      inkDrops: { enabled: true, intervalSeconds: 1.55, speed: 0.58, radius: 0.052 },
      sealThresholds: [8200, 10800, 13200]
    }
  ];

  const api = { FOLIOS };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChronicleLevels = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
