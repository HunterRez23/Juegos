# LexiGrid — Modern Word Search

A modern, tactile Word Search game built with **TypeScript, React 19, and Vite**.

## Why this stack?
- **TypeScript** ensures strict correctness across the procedural grid generator, deterministic Mulberry32 PRNG, and 8-direction ray-snapping geometry.
- **React + Vite** delivers instant reload, clean state management, and fast static builds playable on any desktop or mobile browser.
- **Normalized SVG Overlay + CSS Grid** renders razor-sharp angled capsule highlights at any resolution with zero layout drift.
- **Web Audio API** synthesizes ascending pentatonic drag chimes, found-word chords, and victory arpeggios with zero external audio files.

## Features
- **Daily Challenge** with deterministic date seeds, streak tracking, and clipboard share cards.
- **6 Curated Themes** (Cosmos, Tech & Code, Wild Earth, World Kitchen, Sound & Rhythm, Deep Ocean) + **Custom Word Studio**.
- **3 Difficulty Tiers**: Relaxed (`8×8`), Classic (`10×10`), and Master (`12×12`, all 8 directions including backwards & diagonals).
- **Smooth Controls**: Drag across letters with 45° compass ray snapping, or click start & end letters. Press `H` for progressive hints and `P` to pause.
- **Mystery Mode**: Optional hardcore mode that masks word list letters into dots until found.
- **Dark & Light Themes** + automatic `localStorage` save/resume and personal best stats.

## Running Locally

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```
