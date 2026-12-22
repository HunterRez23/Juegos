# BREAKPOINT 3D — Modern 8-Ball & 9-Ball Billiards Lounge

A realistic 3D 8-Ball and 9-Ball billiards game built with **Three.js (WebGL), TypeScript, React 19, Vite, and Web Audio**. Walk freely around an illuminated 3D billiard club room, inspect angles from any side of the table, step up & crouch down over the cue stick to line up shots, or switch to overhead tactical view.

## Highlights
- **Walkable 3D Billiard Lounge (Three.js PBR)**: Hardwood plank floor, rug, brass 3-shade chandelier with soft shadows, wall cue rack, glowing BREAKPOINT lounge sign, and bar stools.
- **Championship 3D Pool Table**: Authentic 9-foot 2:1 proportions with 6 real circular pocket cutouts through the slate, open recessed 3D leather pocket shafts, sculpted curved brass/chrome pocket castings, extruded trapezoidal rubber cushions matching the physics 1:1, and 18 mother-of-pearl rail diamonds.
- **720 Hz Sub-Stepped Rigid-Body Physics**: 12-substep iterative multi-ball break solver, true `2.5:1` solid-sphere Follow / Draw / Stun / Left-Right English spin, reflected rail roll, and clearcoat 3D spheres integrating true 3D rolling & english quaternions.
- **Seamless 3D Lounge + Original 2D Classic Modes**:
  - **Walk 3D (`WASD` + Mouse Drag Look + `C` Crouch)**: Move around the room with smooth table & wall sliding collision to read angles like a real pool hall.
  - **Aim 3D (`F` / Right-Click)**: Step up from wherever you walked and crouch smoothly down behind the cue ball (`W`/`S` adjust lean height, `A`/`D` or `Left-Drag` orbit with sniper precision).
  - **2D View (`V`)**: Instant switch to the original classic crisp 2D top-down billiard canvas — keeping your exact rack, shot telemetry, AI turn, and aim angle 100% synced so you can play in 2D or 3D anytime!
- **Championship 8-Ball & 9-Ball Rules + AI**: Open table group assignment, break-shot cue ball repositioning behind the head string, Ball-in-Hand, 8-Ball pocket calling, 9-Ball lowest-ball-first & combos, Club / Hustler / Pro AI, 2P Local, and Practice Mode.
- **4 Luxury Table Finishes**: Championship Emerald, Pro Tour Blue, Velvet Lounge, and Obsidian Carbon, plus procedural phenolic resin ball-click acoustics.

## Controls
- **Walk Mode**: `W`/`A`/`S`/`D` walk around the table · `Left-Drag` look 360° · `Q`/`E` turn · `C` / `Shift` crouch low to read angles · `F` (or `Right-Click`) step up to aim from your current side of the table.
- **Line Up Shot (Aim) / Top View**: `Left-Drag` or `A`/`D` (hold `Shift` for micro-precision) or `Scroll Wheel` to aim (aim locks when you release!) · `W`/`S` lean lower/higher over the cue · `V` toggle Top View · `F` stand back up to Walk Mode.
- **Move Cue Ball (Break / Ball-in-Hand)**: Click & drag the cue ball directly in 3D behind the break line, or use the **Move Cue Ball** button.
- **Shoot (Aim Stays Locked)**: Drag down & release the vertical **SHOOT** power bar, **Right-Click & pull back**, or hold & release `Space`.
- **Cue Spin**: Adjust Follow, Draw, and Left/Right English on the bottom-right **Cue Spin** dial without disturbing your aim.

## Commands
```bash
npm install
npm run dev
npm test
npm run build
```
