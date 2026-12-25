# JUEGOS — Unified Arcade Game Hub

Play live on GitHub Pages: **https://hunterrez23.github.io/Juegos/**

One unified launcher menu to pick and switch between all four games in this workspace:

1. **BREAKPOINT 3D** (`pool/`) — Walkable 3D Billiards Bar + Classic 2D 8-Ball & 9-Ball with 720 Hz physics, realistic planted stance, Bar Brawls, and spin.
2. **APEX VS. 2** (`vs-racing/`) — Top-down 2D arcade drift racer with Mouse Joystick (Auto-Gas / Click-Gas) & Keyboard steering across 4 circuits.
3. **LexiGrid** (`word-search/`) — Modern swipe-and-drag word search puzzle with multiple categories, themes, hints, and best-time tracking.
4. **CLASSIC MAZE** (`maze/`) — Classic newspaper & school-worksheet 2D pen-and-paper mazes with 4 shapes (Classic, Circle, Diamond, Cross), smooth pen drawing, hints, answer key, and printable sheets.

## Quick Start
```bash
# 1. Install dependencies for all four games
npm run install:all

# 2. Build all four games (with relative asset paths for the Hub)
npm run build:all

# 3. Launch the unified Game Hub on http://localhost:5170/
npm start
```

## Shortcuts
- **Home Menu**: Press `1`, `2`, `3`, or `4` (or click any game card) to launch.
- **In-Game**: Use the slim top bar to jump straight between games, hide the bar for pure fullscreen, or press `Alt + M` to return to the menu.
