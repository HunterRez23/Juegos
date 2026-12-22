# APEX VS. 2 — Top-Down PC Arcade Drift Racing

A modern PC top-down 2D arcade drift racer inspired by **Vs. Racing 2**, built with **TypeScript, React 19, Vite, HTML5 2D Canvas, and Web Audio**.

## Features
- **Tactile Arcade Drift Physics**: Fixed 60Hz physics loop with velocity-sensitive steering, handbrake power-slides, persistent rubber skidmarks baked onto the circuit, off-road surface traction & dust, and drift-exit mini-boosts.
- **4 Distinct Spline Circuits**:
  - **Sunset Speedway** (Coastal asphalt sweepers & stadium hairpin)
  - **Redrock Canyon** (Dusty desert shoulders & fast switchbacks)
  - **Alpine Switchback** (Technical pine & snow-lined mountain hairpins)
  - **Neon Harbor GP** (Midnight street circuit with dynamic headlight beams & glowing barriers)
- **4 Game Modes**:
  - **Quick Race** (6 cars, 3 laps)
  - **Grand Prix** (4-round Championship Cup with points standings)
  - **Time Trial** (Personal Best **Ghost Car** replay saved locally)
  - **2P Split-Screen** (Two players on one PC keyboard + 4 AI rivals!)
- **Garage & Upgrades**: Earn credits from podium finishes to upgrade Engine, Tires, and Turbo tiers across 4 distinct cars.
- **Procedural Web Audio**: RPM-reactive engine synth with simulated gear shifts, drift tire screech, nitro roar, countdown tones, and bumper impacts.

## Controls
- **Mouse Joystick (Default — Classic Vs. Racing 2 Style)**: `Move Mouse` to steer 360° & modulate throttle (pull cursor near car to brake) · `Left-Click` (or `Space`) Handbrake Drift · `Right-Click` (or `Shift`) Nitro · `R` Restart · `Esc` / `P` Pause
- **Keyboard Mode**: `WASD` or `Arrow Keys` to drive · `Space` Handbrake Drift · `Shift` / `E` Nitro
- **2-Player Split-Screen**:
  - **P1 (Left)**: `Mouse Joystick` or `WASD` · `L-Click`/`Space` Drift · `R-Click`/`Left Shift` Nitro
  - **P2 (Right)**: `Arrow Keys` Drive · `/` Drift · `Right Shift` / `Enter` Nitro

## Commands
```bash
npm install
npm run dev
npm test
npm run build
```
