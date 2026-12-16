# Interactive Solar System

An interactive 3D model of the Solar System built with **Three.js** and **Vite**. You can orbit the camera around the Sun and all eight planets, click any body for facts, or **board a rocket** and fly between worlds. The rocket mode includes autopilot, parking orbits and a planet-discovery checklist.

All Solar System textures (planets, Sun, rings, stars) are **generated procedurally at start-up**, so the project has no external image assets.

## Live demo

Visit the [3D Solar System](https://djahnaf17.github.io/3D-Solar-System/) in your browser. The demo is hosted on GitHub Pages and is redeployed automatically when changes are pushed to `main`.

## Quick start

Requires **Node.js 18+**.

```bash
npm install
npm run dev        # starts http://localhost:5173 and opens the browser
```

Production build:

```bash
npm run build      # outputs to dist/
npm run preview    # serves the production build locally
```

## Deployment

GitHub Actions builds the Vite app and deploys the `dist/` output to GitHub Pages whenever changes are pushed to `main`. The repository's Pages source is configured to **GitHub Actions**. For a fresh repository, open **Settings → Pages** and choose **GitHub Actions** as the build and deployment source. The production build uses the repository subpath; local development and preview continue to use the root path.

## Features

| Area | What you get |
| --- | --- |
| **Sun** | Animated surface texture, two-layer additive glow/corona, a single `PointLight` lighting the system |
| **Planets** | All eight planets with procedural textures (craters, Earth continents + clouds, gas-giant bands, Jupiter's Great Red Spot, Neptune's dark spot), axial tilt, spin and revolution, plus Earth's Moon |
| **Rings** | Saturn (with Cassini division) and faint Uranus rings using `RingGeometry` with radial UV remapping |
| **Small bodies** | Procedural asteroid belt, Halley's Comet, and planetary atmospheres |
| **Orbits** | One shared unit-circle geometry, scaled per planet; the selected planet's orbit is highlighted |
| **Explore mode** | OrbitControls rotate, zoom and pan, with smooth fly-to transitions that then follow the moving planet |
| **Rocket mode** | Flyable rocket with cockpit and chase cameras, boost, brake, banking, exhaust particles, speed-based FOV, collisions, autopilot (avoids the Sun), parking orbits, destination indicator, discovery progress saved in `localStorage` |
| **UI and sound** | Planet menu, info panel, time controls, labels/orbits/asteroid toggles, flight HUD, touch controls, help, toasts, loading screen, and optional synthesized soundscape |
| **Responsive** | Desktop, tablet and phone layouts, with an on-screen touch pad for flying on touch devices |

## Controls

**Explore mode**

| Input | Action |
| --- | --- |
| Left-drag | Rotate |
| Right-drag | Pan |
| Scroll | Zoom |
| Click planet / label / menu item | Show info and focus camera |
| `0`–`9` | Jump to Sun / planets and small bodies |
| `R` | Board the rocket |
| `P` | Pause / resume |
| `H` | Toggle help |

**Rocket mode**

| Input | Action |
| --- | --- |
| `W` / `S` | Thrust / reverse |
| `A` `D` or `←` `→` | Turn |
| `↑` / `↓` | Nose up / down |
| `Shift` | Boost |
| `Space` | Brake |
| `L` | Enter / leave orbit around the nearby planet |
| `T` | Autopilot to the selected planet (or use **🚀 Fly here** in the info panel) |
| `C` / Scroll | Chase-camera distance |
| `V` | Toggle cockpit / chase camera |
| `Esc` | Back to explore mode |

**Deep links:** `?select=saturn`, `?mode=rocket`, `?fly=jupiter`

## Project structure

```
3D-Solar-System/
├── index.html                  # Markup for all UI panels
├── package.json
├── vite.config.js              # Vite config and GitHub Pages base path
├── .github/
│   └── workflows/
│       └── deploy.yml          # Build and deploy to GitHub Pages
└── src/
    ├── main.js                 # SolarSystemApp: bootstrap, main loop, selection, modes, disposal
    ├── config.js               # Scene-wide constants (scale, camera, boundary)
    ├── styles.css              # Space-themed, responsive UI
    ├── data/
    │   └── planets.js          # Planet sizes, orbits, tilt, texture recipes and facts
    ├── core/
    │   ├── AudioEngine.js      # Synthesized soundscape
    │   ├── renderer.js         # WebGLRenderer, CSS2DRenderer (labels), PerspectiveCamera
    │   ├── CameraRig.js        # OrbitControls, fly-to transitions, follow, rocket chase cam
    │   └── Input.js            # Keyboard state, touch-pad virtual keys, one-shot actions
    ├── world/
    │   ├── AsteroidBelt.js     # Procedural asteroid field
    │   ├── Atmosphere.js       # Planetary atmosphere effects
    │   ├── Comet.js            # Halley's Comet and tail
    │   ├── noise.js            # Seeded 3D value noise + fBm
    │   ├── textures.js         # Procedural planet/Sun/ring/glow/star textures
    │   ├── bodyFactory.js      # Shared sphere/orbit geometry, labels, click pickers
    │   ├── Sun.js              # Sun mesh, glow sprites, point light
    │   ├── Planet.js           # Planet class: orbit, tilt, spin, rings, moon
    │   ├── Starfield.js        # Two-layer point starfield with a Milky Way band
    │   ├── Rocket.js           # Rocket model, flame, beacon, pooled exhaust particles
    │   └── TrajectoryLine.js   # Flight trajectory visualization
    ├── rocket/
    │   └── RocketController.js # Flight model: manual / autopilot / orbit, collisions, discovery
    ├── ui/
    │   └── UI.js               # DOM panels, HUD, toasts, target indicator
    └── utils/
        └── math.js             # damp, easing, seeded PRNG
```

## Performance notes

- **No allocation in the render loop.** Every per-frame vector is preallocated, and exhaust particles use a fixed ring buffer.
- **Shared resources.** One `SphereGeometry` serves every planet, the Moon and the click pickers (scaled meshes). One unit circle serves every orbit line. Orbit materials are shared.
- **Cheap lighting.** One `PointLight` with no falloff plus a dim ambient light. The Sun is an unlit `MeshBasicMaterial`, and the glow uses additive sprites instead of a bloom pass.
- **Small textures.** Planet maps are 512×256, the Moon 256×128 and rings a 512×4 strip.
- **Delta time.** `THREE.Clock`, clamped to 50 ms, so motion is frame-rate independent and a backgrounded tab does not "teleport" on return.
- **Fewer DOM writes.** The HUD caches its values and only touches the DOM when one changes.
- **Pixel ratio capped at 2.** Resize updates the renderer, label renderer and camera aspect.
- **Cleanup.** `dispose()` frees geometries, materials, textures, listeners and the renderer. It is wired to Vite HMR.

## Using photographic textures (optional)

To use real planet maps (for example from Solar System Scope), put them in `public/textures/`. Then, in `generateTextures()` in `src/world/textures.js`, replace the procedural job for a planet with `new THREE.TextureLoader().loadAsync('/textures/earth.jpg')`, and set `colorSpace = THREE.SRGBColorSpace` on the loaded texture.
