# Chronicle Inclinometer

An interactive **illuminated manuscript & antique brass** inclinometer balance game built with vanilla **HTML, CSS, and JavaScript**—designed for zero-dependency static hosting and **GitHub Pages** compatibility.

## Features

- **Interactive Beam Rotation:** Steer the engraved brass inclinometer arm between `-60°` and `+60°` by dragging directly on the dial, using keyboard keys (`A` / `D` or `←` / `→`), or holding the on-screen brass tilt controls. Toggle **Fine Trim (`Shift`)** for vernier precision.
- **Balancing Bobs:**
  - A suspended **Plumb Bob** swings dynamically with rotational acceleration and gravity changes.
  - From Folio II onward, a **Sliding Counterpoise Bob** (`Q` / `E` or on-screen buttons) rides along the beam rail and exerts real torque when off-center.
- **Target Angles & Equilibrium Seal:** Align the needle into the gilded target sector while keeping the bobs steady and clear of ink to fill the Equilibrium Seal meter.
- **Gravity Shifts:** Celestial gravity shifts direction and intensity (`g`) on timed cycles, visualized on the canvas Gravity Compass and drifting aether motes.
- **Ink Obstacles:** Steer clear of pulsing **Iron-Gall Ink Blots** on the arc and falling **Ink Droplets** that stain vellum integrity and knock the balance off equilibrium.
- **Scoring, Timers & Progression:** Eight handcrafted Folio chapters (`I`–`VIII`) with countdown sandglasses, phase streaks, accuracy/purity/time bonuses, 1–3 Wax Seals per level, and `localStorage` persistence.
- **Synthesized Web Audio Chimes:** Procedural brass clicks, brake hums, gravity shift chimes, ink splashes, and victory fanfares (toggleable).

## Project Structure

```text
Chronicle/
├── index.html                  # Main manuscript layout & modals
├── .nojekyll                   # Clean GitHub Pages static serving
├── .gitignore
├── assets/
│   ├── icons/favicon.svg       # Brass astrolabe icon
│   └── textures/
│       ├── parchment-corner.svg
│       └── brass-seal.svg
├── css/
│   ├── theme.css               # Illuminated manuscript & brass tokens
│   ├── layout.css              # Responsive spread & canvas staging
│   └── components.css          # Brass buttons, telemetry meters, modals
├── js/
│   ├── levels.js               # 8 progressive Folio definitions
│   ├── physics.js              # Beam, plumb, slider, gravity & ink simulation
│   ├── audio.js                # Web Audio API sound synthesizer
│   ├── storage.js              # LocalStorage progress & high scores
│   ├── renderer.js             # High-DPI HTML5 Canvas manuscript renderer
│   ├── state.js                # Centralized game state store & transitions
│   └── main.js                 # Single-instance UI bindings & RAF controller
└── tests/
    └── game.test.js            # Automated Node verification suite
```

## Controls

| Action | Keyboard | Pointer / UI |
| --- | --- | --- |
| Rotate Beam | `A` / `D` or `←` / `→` | Drag directly on canvas or hold `Tilt Left` / `Tilt Right` |
| Fine Vernier Trim | Hold `Shift` | Click `Fine Trim` |
| Slide Counterweight Bob | `Q` / `E` | Hold `Bob ◀` / `Bob ▶` |
| Steady Brake | `Space` | Click `Steady Brake` |
| Pause / Resume | `P` or `Esc` | Click `Pause` |
| Restart Folio | `R` | Click `Reset` |

## Running Locally & Testing

- **Play directly:** Open `index.html` in any modern browser, or serve locally:
  ```bash
  npx serve .
  # or: python -m http.server 8080
  ```
- **Run automated tests (Node.js):**
  ```bash
  node tests/game.test.js
  ```

## GitHub Pages Deployment

All asset, stylesheet, and script references use relative `./` paths, and `.nojekyll` is included at the root. To publish on GitHub Pages:
1. Push the `main` branch to GitHub.
2. In your repository **Settings → Pages**, set **Source** to **Deploy from a branch** (`main`, `/ (root)`).
