import { MOUSE_STICK_DEADZONE, MOUSE_STICK_MAX_LENGTH } from './input';
import { RaceEngine } from './physics';
import { BuiltTrack, CarId, GhostFrame, RacerState, SceneryProp, Vec2 } from './types';

interface CameraState {
  x: number;
  y: number;
  zoom: number;
  shake: number;
}

export interface MouseGuideOverlay {
  worldX: number;
  worldY: number;
  drifting: boolean;
  braking: boolean;
  nitro: boolean;
  holdGas: boolean;
  gassing: boolean;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Generates a tileable procedural asphalt tarmac pattern with fine mineral grain
 * so road velocity is vividly perceptible and tarmac looks rich & textured.
 */
function createAsphaltPattern(
  ctx: CanvasRenderingContext2D,
  baseHex: string,
  isNight: boolean,
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.fillStyle = baseHex;
  tctx.fillRect(0, 0, 128, 128);

  // Subtle asphalt blotch tonal variation
  for (let i = 0; i < 36; i += 1) {
    const x = (i * 53 + 17) % 128;
    const y = (i * 89 + 31) % 128;
    const r = 8 + (i % 4) * 6;
    tctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.035)';
    tctx.beginPath();
    tctx.arc(x, y, r, 0, Math.PI * 2);
    tctx.fill();
  }

  // Fine aggregate mineral grain
  let seed = isNight ? 9187 : 4321;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 520; i += 1) {
    const x = nextRand() * 128;
    const y = nextRand() * 128;
    const bright = nextRand() > 0.55;
    tctx.fillStyle = bright
      ? isNight
        ? 'rgba(148, 163, 184, 0.09)'
        : 'rgba(255, 255, 255, 0.065)'
      : 'rgba(0, 0, 0, 0.16)';
    tctx.fillRect(x, y, 1.8, 1.8);
  }

  return ctx.createPattern(tile, 'repeat');
}

/**
 * Generates a tileable biome terrain texture (mowed turf, canyon dust, alpine snow-meadow, harbor grid).
 */
function createBiomePattern(
  ctx: CanvasRenderingContext2D,
  track: BuiltTrack,
): CanvasPattern | null {
  const { theme } = track.def;
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.fillStyle = theme.background;
  tctx.fillRect(0, 0, 160, 160);

  if (theme.id === 'sunset') {
    // Sunlit stadium mowed grass checker-stripes + subtle clover grain
    tctx.fillStyle = theme.backgroundSecondary;
    tctx.fillRect(0, 0, 80, 160);
    tctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    tctx.fillRect(0, 0, 160, 80);
    for (let i = 0; i < 160; i += 1) {
      const x = (i * 67) % 160;
      const y = (i * 113) % 160;
      tctx.fillStyle = i % 2 === 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(0, 0, 0, 0.08)';
      tctx.fillRect(x, y, 3, 2);
    }
  } else if (theme.id === 'canyon') {
    // Wind-swept terracotta desert strata & warm ochre pebble speckle
    tctx.strokeStyle = 'rgba(255, 224, 178, 0.08)';
    tctx.lineWidth = 10;
    for (let y = 16; y < 160; y += 36) {
      tctx.beginPath();
      tctx.moveTo(0, y);
      tctx.bezierCurveTo(50, y - 10, 110, y + 10, 160, y);
      tctx.stroke();
    }
    for (let i = 0; i < 200; i += 1) {
      const x = (i * 73) % 160;
      const y = (i * 127) % 160;
      tctx.fillStyle = i % 3 === 0 ? 'rgba(253, 230, 138, 0.12)' : 'rgba(67, 20, 7, 0.14)';
      tctx.fillRect(x, y, 2.5, 2.5);
    }
  } else if (theme.id === 'alpine') {
    // Crisp evergreen alpine meadow with soft frost patches
    tctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
    tctx.beginPath();
    tctx.ellipse(45, 50, 44, 24, 0.3, 0, Math.PI * 2);
    tctx.ellipse(125, 125, 40, 20, -0.4, 0, Math.PI * 2);
    tctx.fill();
    for (let i = 0; i < 150; i += 1) {
      const x = (i * 59) % 160;
      const y = (i * 97) % 160;
      tctx.fillStyle = i % 2 === 0 ? 'rgba(241, 245, 249, 0.14)' : 'rgba(15, 23, 42, 0.12)';
      tctx.fillRect(x, y, 2.4, 2.4);
    }
  } else {
    // Neon Harbor night dock/water grid with subtle cyan shimmer
    tctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    tctx.lineWidth = 1;
    for (let k = 0; k < 160; k += 32) {
      tctx.beginPath();
      tctx.moveTo(k, 0);
      tctx.lineTo(k, 160);
      tctx.moveTo(0, k);
      tctx.lineTo(160, k);
      tctx.stroke();
    }
    for (let i = 0; i < 40; i += 1) {
      const x = (i * 83) % 160;
      const y = (i * 131) % 160;
      tctx.fillStyle = i % 2 === 0 ? 'rgba(34, 211, 238, 0.08)' : 'rgba(236, 72, 153, 0.06)';
      tctx.fillRect(x, y, 10, 2);
    }
  }

  return ctx.createPattern(tile, 'repeat');
}

/**
 * High-DPI HTML5 2D Canvas renderer with textured pre-baked circuits,
 * corner chevron signs, tire barriers, pit paddock, persistent skidmarks,
 * sculpted multi-layer GT/drift/LMP/aero cars, clamped Mouse Joystick reticle,
 * speed lines, night headlight beams, and 2P split-screen support.
 */
export class RaceRenderer {
  private track: BuiltTrack;
  private bakedTrackCanvas: HTMLCanvasElement;
  private skidCanvas: HTMLCanvasElement;
  private skidCtx: CanvasRenderingContext2D;
  private bakeScale = 0.82;

  private cam1: CameraState = { x: 0, y: 0, zoom: 1.0, shake: 0 };
  private cam2: CameraState = { x: 0, y: 0, zoom: 0.9, shake: 0 };
  private initializedCams = false;

  constructor(track: BuiltTrack) {
    this.track = track;
    // Dynamically cap offscreen bitmap cleanly within safe 4K GPU texture limits
    const maxDim = Math.max(track.bounds.width, track.bounds.height);
    this.bakeScale = Math.min(0.8, 3840 / Math.max(1, maxDim));
    const w = Math.ceil(track.bounds.width * this.bakeScale);
    const h = Math.ceil(track.bounds.height * this.bakeScale);

    this.bakedTrackCanvas = document.createElement('canvas');
    this.bakedTrackCanvas.width = w;
    this.bakedTrackCanvas.height = h;

    this.skidCanvas = document.createElement('canvas');
    this.skidCanvas.width = w;
    this.skidCanvas.height = h;
    const sctx = this.skidCanvas.getContext('2d');
    if (!sctx) {
      throw new Error('Could not acquire skidmark canvas context');
    }
    this.skidCtx = sctx;

    this.bakeTrack();
  }

  public clearSkids(): void {
    this.skidCtx.clearRect(0, 0, this.skidCanvas.width, this.skidCanvas.height);
  }

  public addCameraShake(slot: 1 | 2, intensity: number): void {
    const cam = slot === 1 ? this.cam1 : this.cam2;
    cam.shake = Math.min(12, Math.max(cam.shake, intensity * 10));
  }

  public screenToWorldP1(
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
    splitScreen: boolean,
  ): Vec2 | null {
    if (!this.initializedCams) return null;
    const vw = splitScreen ? Math.floor(viewportWidth / 2) : viewportWidth;
    const vh = viewportHeight;
    return {
      x: this.cam1.x + (screenX - vw / 2) / this.cam1.zoom,
      y: this.cam1.y + (screenY - vh / 2) / this.cam1.zoom,
    };
  }

  private bakeTrack(): void {
    const ctx = this.bakedTrackCanvas.getContext('2d');
    if (!ctx) return;

    const { bounds, samples, def, props } = this.track;
    const theme = def.theme;
    const scale = this.bakeScale;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-bounds.minX, -bounds.minY);

    // 1. Textured biome backdrop
    const biomePattern = createBiomePattern(ctx, this.track);
    ctx.fillStyle = biomePattern ?? theme.background;
    ctx.fillRect(bounds.minX, bounds.minY, bounds.width, bounds.height);

    // Biome-specific environmental landmarks around outer margins
    this.drawBiomeBackdropFeatures(ctx);

    const traceCenterline = () => {
      ctx.beginPath();
      samples.forEach((s, idx) => {
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
    };

    const totalBarrierWidth = (def.halfWidth + def.runoffWidth) * 2;
    const asphaltTotalWidth = def.halfWidth * 2;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 2. Outer safety barrier embankment shadow & crisp striped Tecpro/concrete wall
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.lineWidth = totalBarrierWidth + 36;
    traceCenterline();
    ctx.stroke();

    ctx.strokeStyle = theme.isNight ? '#0f172a' : '#334155';
    ctx.lineWidth = totalBarrierWidth + 20;
    traceCenterline();
    ctx.stroke();

    ctx.strokeStyle = theme.barrierOuter;
    ctx.lineWidth = totalBarrierWidth + 12;
    traceCenterline();
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = theme.barrierInner;
    ctx.lineWidth = totalBarrierWidth + 10;
    ctx.setLineDash([44, 44]);
    traceCenterline();
    ctx.stroke();
    ctx.restore();

    // 3. Runoff apron + gravel/turf safety traps
    ctx.strokeStyle = theme.isNight ? '#0e1526' : theme.backgroundSecondary;
    ctx.lineWidth = totalBarrierWidth - 6;
    traceCenterline();
    ctx.stroke();

    // Raked gravel / sand / snow shoulder strip just outside asphalt
    ctx.save();
    ctx.strokeStyle =
      theme.id === 'canyon'
        ? '#d48d59'
        : theme.id === 'alpine'
        ? '#cbd5e1'
        : theme.id === 'neon'
        ? '#172542'
        : '#a89f81';
    ctx.globalAlpha = theme.isNight ? 0.45 : 0.6;
    ctx.lineWidth = asphaltTotalWidth + def.runoffWidth * 0.95;
    traceCenterline();
    ctx.stroke();

    // Subtle raked lines inside gravel trap
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = asphaltTotalWidth + def.runoffWidth * 0.72;
    ctx.setLineDash([12, 16]);
    traceCenterline();
    ctx.stroke();
    ctx.restore();

    // 4. Layered Asphalt Tarmac with real micro-grain texture
    // Raised asphalt curb bed shadow
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.lineWidth = asphaltTotalWidth + 16;
    traceCenterline();
    ctx.stroke();

    // Dark shoulder lip
    ctx.strokeStyle = shadeHex(theme.asphalt, 0.72);
    ctx.lineWidth = asphaltTotalWidth + 6;
    traceCenterline();
    ctx.stroke();

    // Procedural grained tarmac surface
    const asphaltPattern = createAsphaltPattern(ctx, theme.asphalt, theme.isNight);
    ctx.strokeStyle = asphaltPattern ?? theme.asphalt;
    ctx.lineWidth = asphaltTotalWidth;
    traceCenterline();
    ctx.stroke();

    // Subtle crown highlight down center of tarmac (gives 3D road depth)
    ctx.strokeStyle = theme.isNight
      ? 'rgba(56, 189, 248, 0.045)'
      : 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = asphaltTotalWidth * 0.46;
    traceCenterline();
    ctx.stroke();

    // 5. Rubberized optimal racing-line groove & heavy braking zones before turns
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const rx = s.x + s.nx * s.racingOffset;
      const ry = s.y + s.ny * s.racingOffset;
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.strokeStyle = theme.isNight ? 'rgba(0, 0, 0, 0.36)' : 'rgba(8, 12, 18, 0.28)';
    ctx.lineWidth = 46;
    ctx.stroke();

    // Dark rubber braking smudges leading into sharp bends
    for (let i = 0; i < samples.length; i += 1) {
      const upcoming = samples[(i + 6) % samples.length];
      if (Math.abs(upcoming.curvature) > 0.0021) {
        const s = samples[i];
        const next = samples[(i + 1) % samples.length];
        for (const tireOff of [-12, 12]) {
          const lat = s.racingOffset + tireOff;
          ctx.strokeStyle = 'rgba(5, 8, 14, 0.22)';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(s.x + s.nx * lat, s.y + s.ny * lat);
          ctx.lineTo(next.x + next.nx * lat, next.y + next.ny * lat);
          ctx.stroke();
        }
      }
    }

    // 6. Crisp painted road boundary stripes (with neon glow on Neon Harbor!)
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      samples.forEach((s, idx) => {
        const px = s.x + s.nx * side * (s.halfWidth - 7);
        const py = s.y + s.ny * side * (s.halfWidth - 7);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.strokeStyle = theme.asphaltEdge;
      ctx.globalAlpha = theme.isNight ? 0.92 : 0.82;
      ctx.lineWidth = 4.5;
      if (theme.isNight) {
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 12;
      }
      ctx.stroke();
      ctx.restore();
    }

    // Crisp motorsport center lane dashes (gives strong speed sensation!)
    ctx.save();
    ctx.strokeStyle = theme.asphaltLane;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([26, 36]);
    traceCenterline();
    ctx.stroke();
    ctx.restore();

    // 7. Layered 3D-beveled Apex Rumble Curbs
    const drawCurbSegment = (idx: number, side: -1 | 1) => {
      const s0 = samples[idx];
      const s1 = samples[(idx + 1) % samples.length];
      const innerR = s0.halfWidth - 3;
      const outerR = s0.halfWidth + 19;

      ctx.beginPath();
      ctx.moveTo(s0.x + s0.nx * side * innerR, s0.y + s0.ny * side * innerR);
      ctx.lineTo(s0.x + s0.nx * side * outerR, s0.y + s0.ny * side * outerR);
      ctx.lineTo(s1.x + s1.nx * side * outerR, s1.y + s1.ny * side * outerR);
      ctx.lineTo(s1.x + s1.nx * side * innerR, s1.y + s1.ny * side * innerR);
      ctx.closePath();
      ctx.fillStyle = idx % 2 === 0 ? theme.curbA : theme.curbB;
      ctx.fill();

      // Crisp bevel edge highlight
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    for (let i = 0; i < samples.length; i += 1) {
      if (samples[i].hasRightCurb) drawCurbSegment(i, 1);
      if (samples[i].hasLeftCurb) drawCurbSegment(i, -1);
    }

    // 8. Corner Outside Stacked Tire Walls & Reflective Directional Chevron Boards (`>>>`)
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      if (Math.abs(s.curvature) < 0.0018) continue;
      // Outside of turn is opposite to apex side
      const outsideSide = s.curvature > 0 ? -1 : 1;
      const wallDist = s.halfWidth + def.runoffWidth - 10;
      const wx = s.x + s.nx * outsideSide * wallDist;
      const wy = s.y + s.ny * outsideSide * wallDist;

      // Stacked tire bundle on outer barrier
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(wx, wy, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = i % 4 === 0 ? theme.curbA : theme.curbB;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(wx, wy, 7.2, 0, Math.PI * 2);
      ctx.stroke();

      // Reflective corner chevron signage every 6 samples along outer wall
      if (i % 6 === 0) {
        const signDist = s.halfWidth + def.runoffWidth + 18;
        const sx = s.x + s.nx * outsideSide * signDist;
        const sy = s.y + s.ny * outsideSide * signDist;
        const tangentAngle = Math.atan2(s.ty, s.tx);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(tangentAngle);
        ctx.fillStyle = theme.isNight ? '#0f172a' : '#18181b';
        ctx.fillRect(-16, -7, 32, 14);
        ctx.strokeStyle = theme.isNight ? '#22d3ee' : '#facc15';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const ox of [-7, 3]) {
          ctx.beginPath();
          ctx.moveTo(ox - 3, -4);
          ctx.lineTo(ox + 3, 0);
          ctx.lineTo(ox - 3, 4);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 9. Start / Finish Checkered Line, Tarmac Stencil & Starting Grid Boxes
    const s0 = samples[0];
    const startAngle = Math.atan2(s0.ty, s0.tx);
    ctx.save();
    ctx.translate(s0.x, s0.y);
    ctx.rotate(startAngle);

    // Subtle painted "APEX VS. 2" asphalt branding ahead of start line
    ctx.save();
    ctx.translate(92, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = theme.isNight ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.16)';
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('APEX VS. 2', 0, 0);
    ctx.restore();

    // Crisp 3-row checkered start/finish strip
    const rows = 3;
    const cols = 14;
    const cellW = 11;
    const cellH = (def.halfWidth * 2 - 14) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(
          -cellW * 1.5 + r * cellW,
          -def.halfWidth + 7 + c * cellH,
          cellW,
          cellH + 0.5,
        );
      }
    }
    ctx.restore();

    // Painted motorsport starting grid boxes with position numbers
    for (let slot = 0; slot < 6; slot += 1) {
      const gridRow = Math.floor(slot / 2);
      const gridCol = slot % 2 === 0 ? -1 : 1;
      const samplesBack = 3 + gridRow * 3 + (slot % 2);
      const gs = samples[(samples.length - samplesBack) % samples.length];
      const lat = gridCol * (gs.halfWidth * 0.38);
      const gx = gs.x + gs.nx * lat;
      const gy = gs.y + gs.ny * lat;

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.atan2(gs.ty, gs.tx));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(16, -18);
      ctx.lineTo(28, -18);
      ctx.lineTo(28, 18);
      ctx.lineTo(16, 18);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`P${slot + 1}`, 8, 0);
      ctx.restore();
    }

    // 10. Detailed Scenery Props (grandstands, pit garages, trees, rocks, floodlights)
    for (const prop of props) {
      this.drawProp(ctx, prop, theme.propType, theme.isNight);
    }

    ctx.restore();
  }

  private drawBiomeBackdropFeatures(ctx: CanvasRenderingContext2D): void {
    const { bounds, def } = this.track;
    const id = def.theme.id;

    ctx.save();
    if (id === 'sunset') {
      // Sparkling coastal Mediterranean bay along top-right & bottom-right coast
      const waterGrad = ctx.createLinearGradient(bounds.maxX - 950, bounds.minY, bounds.maxX, bounds.maxY);
      waterGrad.addColorStop(0, 'rgba(14, 165, 233, 0)');
      waterGrad.addColorStop(0.45, 'rgba(14, 165, 233, 0.22)');
      waterGrad.addColorStop(1, 'rgba(2, 132, 199, 0.48)');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(bounds.maxX - 950, bounds.minY, 950, bounds.height);
    } else if (id === 'canyon') {
      // Layered desert mesa contour rings in outer canyon corners
      ctx.fillStyle = 'rgba(124, 45, 18, 0.24)';
      ctx.beginPath();
      ctx.ellipse(bounds.minX + 340, bounds.minY + 340, 320, 210, 0.2, 0, Math.PI * 2);
      ctx.ellipse(bounds.maxX - 320, bounds.maxY - 300, 360, 220, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'alpine') {
      // Bright alpine snowdrift sweeps around upper peaks
      ctx.fillStyle = 'rgba(241, 245, 249, 0.16)';
      ctx.beginPath();
      ctx.ellipse(bounds.minX + 420, bounds.minY + 260, 460, 210, 0.15, 0, Math.PI * 2);
      ctx.ellipse(bounds.maxX - 420, bounds.minY + 280, 420, 240, -0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'neon') {
      // Glowing midnight bay horizon aura
      const glow = ctx.createRadialGradient(
        bounds.minX + bounds.width * 0.5,
        bounds.minY + bounds.height * 0.5,
        200,
        bounds.minX + bounds.width * 0.5,
        bounds.minY + bounds.height * 0.5,
        bounds.width * 0.65,
      );
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      glow.addColorStop(0.6, 'rgba(139, 92, 246, 0.05)');
      glow.addColorStop(1, 'rgba(2, 6, 23, 0.55)');
      ctx.fillStyle = glow;
      ctx.fillRect(bounds.minX, bounds.minY, bounds.width, bounds.height);
    }
    ctx.restore();
  }

  private drawProp(
    ctx: CanvasRenderingContext2D,
    prop: SceneryProp,
    propType: 'palm' | 'canyon' | 'pine' | 'neon',
    isNight: boolean,
  ): void {
    ctx.save();
    ctx.translate(prop.x, prop.y);

    if (prop.kind === 'grandstand') {
      ctx.rotate(prop.rotation);
      // Deep shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.roundRect(-124, -26, 256, 70, 8);
      ctx.fill();

      if (prop.variant === 0) {
        // Pit lane garage complex with team canopies & roof AC units
        ctx.fillStyle = isNight ? '#1e293b' : '#cbd5e1';
        ctx.beginPath();
        ctx.roundRect(-130, -34, 260, 64, 7);
        ctx.fill();
        ctx.strokeStyle = isNight ? '#38bdf8' : '#475569';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Colored team awning stripes along front edge
        const teamColors = ['#f43f5e', '#06b6d4', '#f59e0b', '#10b981', '#8b5cf6'];
        for (let b = 0; b < 5; b += 1) {
          ctx.fillStyle = teamColors[b];
          ctx.fillRect(-120 + b * 49, 22, 42, 8);
          ctx.fillStyle = isNight ? '#0f172a' : '#94a3b8';
          ctx.fillRect(-114 + b * 49, -18, 28, 24);
        }
      } else {
        // Main spectator grandstand with tiered crowd & roof struts
        ctx.fillStyle = isNight ? '#1e293b' : '#e2e8f0';
        ctx.beginPath();
        ctx.roundRect(-130, -34, 260, 66, 7);
        ctx.fill();

        const seatColors = ['#f43f5e', '#38bdf8', '#f59e0b', '#10b981', '#e2e8f0'];
        for (let row = 0; row < 4; row += 1) {
          ctx.fillStyle = isNight ? '#0f172a' : '#334155';
          ctx.fillRect(-120, -24 + row * 13, 240, 9);
          for (let dot = 0; dot < 26; dot += 1) {
            ctx.fillStyle = seatColors[(dot * 3 + row) % seatColors.length];
            ctx.beginPath();
            ctx.arc(-114 + dot * 9.1, -19.5 + row * 13, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
      return;
    }

    if (prop.kind === 'light') {
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 175);
      grad.addColorStop(
        0,
        prop.variant === 0 ? 'rgba(56, 189, 248, 0.36)' : 'rgba(244, 63, 94, 0.28)',
      );
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 175, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (prop.kind === 'rock') {
      ctx.rotate(prop.rotation);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(9, 11, prop.radius * 1.04, prop.radius * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.variant === 0 ? '#7c371c' : '#9a4626';
      ctx.beginPath();
      ctx.ellipse(0, 0, prop.radius, prop.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c46a42';
      ctx.beginPath();
      ctx.ellipse(
        -prop.radius * 0.18,
        -prop.radius * 0.16,
        prop.radius * 0.6,
        prop.radius * 0.44,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = '#e08b5f';
      ctx.beginPath();
      ctx.ellipse(
        -prop.radius * 0.26,
        -prop.radius * 0.22,
        prop.radius * 0.28,
        prop.radius * 0.18,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.rotate(prop.rotation);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.arc(10, 12, prop.radius * 0.94, 0, Math.PI * 2);
    ctx.fill();

    if (propType === 'palm') {
      const fronds = 8;
      for (let i = 0; i < fronds; i += 1) {
        const a = (i / fronds) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#22c55e';
        ctx.beginPath();
        ctx.ellipse(prop.radius * 0.56, 0, prop.radius * 0.6, prop.radius * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(prop.radius * 0.9, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(0, 0, prop.radius * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (propType === 'pine') {
      const layers = [
        { r: prop.radius, color: '#0f3f26' },
        { r: prop.radius * 0.75, color: '#166534' },
        { r: prop.radius * 0.46, color: '#e2e8f0' },
      ];
      for (const layer of layers) {
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        for (let k = 0; k < 12; k += 1) {
          const a = (k / 12) * Math.PI * 2;
          const rad = k % 2 === 0 ? layer.r : layer.r * 0.64;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else if (propType === 'neon') {
      ctx.fillStyle = '#111827';
      ctx.fillRect(-prop.radius * 0.72, -prop.radius * 0.72, prop.radius * 1.44, prop.radius * 1.44);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-prop.radius * 0.52, -prop.radius * 0.52, prop.radius * 1.04, prop.radius * 1.04);
      ctx.strokeStyle =
        prop.variant === 0 ? '#22d3ee' : prop.variant === 1 ? '#ec4899' : '#818cf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(
        -prop.radius * 0.7,
        -prop.radius * 0.7,
        prop.radius * 1.4,
        prop.radius * 1.4,
      );
    } else {
      ctx.fillStyle = '#3f6212';
      ctx.beginPath();
      ctx.arc(0, 0, prop.radius * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#65a30d';
      ctx.beginPath();
      ctx.arc(-4, -4, prop.radius * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private flushSkids(engine: RaceEngine): void {
    if (engine.pendingSkids.length === 0) return;
    const { bounds } = this.track;
    const sctx = this.skidCtx;

    sctx.save();
    sctx.scale(this.bakeScale, this.bakeScale);
    sctx.translate(-bounds.minX, -bounds.minY);
    sctx.lineCap = 'round';

    for (const seg of engine.pendingSkids) {
      sctx.strokeStyle = seg.color;
      sctx.globalAlpha = seg.alpha;
      sctx.lineWidth = seg.width;
      sctx.beginPath();
      sctx.moveTo(seg.x1, seg.y1);
      sctx.lineTo(seg.x2, seg.y2);
      sctx.stroke();
    }

    sctx.restore();
    engine.pendingSkids.length = 0;
  }

  private updateCamera(
    cam: CameraState,
    target: RacerState,
    dt: number,
    zoomScale: number,
    snap: boolean,
  ): void {
    const lookAheadX = target.vx * 0.2;
    const lookAheadY = target.vy * 0.2;
    const goalX = target.x + lookAheadX;
    const goalY = target.y + lookAheadY;
    const speedFrac = Math.min(1, target.speed / 1050);
    // Tighter, more kinetic zoom range so velocity feels fast & visceral
    const goalZoom = (1.08 - speedFrac * 0.16) * zoomScale;

    if (snap) {
      cam.x = goalX;
      cam.y = goalY;
      cam.zoom = goalZoom;
    } else {
      const follow = 1 - Math.exp(-8.5 * dt);
      cam.x += (goalX - cam.x) * follow;
      cam.y += (goalY - cam.y) * follow;
      cam.zoom += (goalZoom - cam.zoom) * (1 - Math.exp(-4.5 * dt));
    }

    cam.shake = Math.max(0, cam.shake - dt * 28);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    viewportWidth: number,
    viewportHeight: number,
    engine: RaceEngine,
    dt: number,
    mouseGuide?: MouseGuideOverlay | null,
  ): void {
    this.flushSkids(engine);

    const p1 = engine.racers.find((r) => r.playerSlot === 1) ?? engine.racers[0];
    const p2 = engine.racers.find((r) => r.playerSlot === 2) ?? null;
    const splitScreen = p2 !== null;

    // Responsive camera zoom: keeps desktop sharp while zooming out cleanly on mobile phones
    // (both portrait and landscape) so upcoming hairpins are always visible well in advance!
    const isCompactViewport = viewportWidth < 920 || viewportHeight < 540;
    const baseZoomScale = isCompactViewport
      ? Math.min(viewportWidth / 820, viewportHeight / 620)
      : Math.min(viewportWidth / 1280, viewportHeight / 740);
    const clampedScale = Math.max(0.46, Math.min(1.24, baseZoomScale));

    this.updateCamera(
      this.cam1,
      p1,
      dt,
      splitScreen ? clampedScale * 0.9 : clampedScale,
      !this.initializedCams,
    );
    if (p2) {
      this.updateCamera(this.cam2, p2, dt, clampedScale * 0.9, !this.initializedCams);
    }
    this.initializedCams = true;

    const ghostPose = engine.getGhostPose();

    if (!splitScreen) {
      this.renderViewport(
        ctx,
        0,
        0,
        viewportWidth,
        viewportHeight,
        this.cam1,
        engine,
        ghostPose,
        mouseGuide ?? null,
        p1,
      );
    } else {
      const halfW = Math.floor(viewportWidth / 2);
      this.renderViewport(
        ctx,
        0,
        0,
        halfW,
        viewportHeight,
        this.cam1,
        engine,
        null,
        mouseGuide ?? null,
        p1,
      );
      this.renderViewport(
        ctx,
        halfW,
        0,
        viewportWidth - halfW,
        viewportHeight,
        this.cam2,
        engine,
        null,
        null,
        p2,
      );

      ctx.save();
      ctx.fillStyle = '#090d16';
      ctx.fillRect(halfW - 2, 0, 4, viewportHeight);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.fillRect(halfW - 0.5, 0, 1, viewportHeight);
      ctx.restore();
    }
  }

  private renderViewport(
    ctx: CanvasRenderingContext2D,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
    cam: CameraState,
    engine: RaceEngine,
    ghostPose: GhostFrame | null,
    mouseGuide: MouseGuideOverlay | null,
    focusRacer: RacerState,
  ): void {
    const { bounds, def } = this.track;
    const isNight = def.theme.isNight;

    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    ctx.fillStyle = def.theme.background;
    ctx.fillRect(vx, vy, vw, vh);

    const shakeX = cam.shake > 0.1 ? (Math.random() - 0.5) * cam.shake : 0;
    const shakeY = cam.shake > 0.1 ? (Math.random() - 0.5) * cam.shake : 0;

    ctx.translate(vx + vw / 2 + shakeX, vy + vh / 2 + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    ctx.drawImage(this.bakedTrackCanvas, bounds.minX, bounds.minY, bounds.width, bounds.height);
    ctx.drawImage(this.skidCanvas, bounds.minX, bounds.minY, bounds.width, bounds.height);

    this.drawBoostPads(ctx, engine.raceTime);
    this.drawParticles(ctx, engine, false);

    if (mouseGuide && !focusRacer.finished) {
      this.drawMouseJoystickGuide(ctx, focusRacer, mouseGuide);
    }

    if (isNight) {
      for (const racer of engine.racers) {
        this.drawHeadlightBeams(ctx, racer);
      }
    }

    if (ghostPose) {
      this.drawGhostCar(ctx, ghostPose);
    }

    for (const racer of engine.racers) {
      this.drawCar(ctx, racer, isNight);
    }

    this.drawParticles(ctx, engine, true);
    this.drawStartGantry(ctx);

    ctx.restore();

    // Screen-space peripheral speed lines for unmistakable high-speed rush!
    this.drawSpeedLines(ctx, vx, vy, vw, vh, focusRacer, engine.raceTime);
  }

  private drawSpeedLines(
    ctx: CanvasRenderingContext2D,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
    car: RacerState,
    time: number,
  ): void {
    const ratio = car.speed / car.effectiveStats.topSpeed;
    const isBoost = car.nitroActive || car.boostPadTimer > 0 || car.driftExitBoostTimer > 0;
    if (ratio < 0.78 && !isBoost) return;

    const intensity = Math.min(1, (ratio - 0.74) * 2.2 + (isBoost ? 0.45 : 0));
    const cx = vx + vw / 2;
    const cy = vy + vh / 2;
    const maxR = Math.hypot(vw, vh) * 0.54;

    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    const lineCount = isBoost ? 22 : 12;
    ctx.strokeStyle = isBoost
      ? `rgba(125, 211, 252, ${0.14 * intensity})`
      : `rgba(248, 250, 252, ${0.1 * intensity})`;
    ctx.lineWidth = isBoost ? 2.4 : 1.6;
    ctx.lineCap = 'round';

    for (let i = 0; i < lineCount; i += 1) {
      const a = (i / lineCount) * Math.PI * 2 + Math.sin(time * 9 + i * 3.1) * 0.04;
      const pulse = ((time * 4.5 + i * 0.37) % 1);
      const rStart = maxR * (0.64 + pulse * 0.14);
      const rEnd = rStart + 55 + intensity * 65;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart);
      ctx.lineTo(cx + Math.cos(a) * rEnd, cy + Math.sin(a) * rEnd);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Clamped virtual analog joystick reticle around the car:
   * - Tether & directional knob NEVER stretch past MOUSE_STICK_MAX_LENGTH (135 world px).
   * - Length directly represents throttle (deadzone -> full gas).
   */
  private drawMouseJoystickGuide(
    ctx: CanvasRenderingContext2D,
    car: RacerState,
    guide: MouseGuideOverlay,
  ): void {
    const dx = guide.worldX - car.x;
    const dy = guide.worldY - car.y;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    const clampedDist = Math.min(dist, MOUSE_STICK_MAX_LENGTH);
    const tipX = car.x + Math.cos(angle) * clampedDist;
    const tipY = car.y + Math.sin(angle) * clampedDist;

    const throttleRatio = guide.holdGas
      ? guide.gassing
        ? 1
        : 0
      : Math.max(
          0,
          Math.min(
            1,
            (clampedDist - MOUSE_STICK_DEADZONE) /
              (MOUSE_STICK_MAX_LENGTH - MOUSE_STICK_DEADZONE),
          ),
        );
    const accent = guide.nitro
      ? '#38bdf8'
      : guide.braking || guide.drifting
      ? '#f59e0b'
      : '#f43f5e';

    ctx.save();

    // Subtle max-stick outer ring & brake deadzone ring centered on car
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.1)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(car.x, car.y, MOUSE_STICK_MAX_LENGTH, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(car.x, car.y, MOUSE_STICK_DEADZONE, 0, Math.PI * 2);
    ctx.stroke();

    // Clamped directional speed tether bar
    if (clampedDist > MOUSE_STICK_DEADZONE) {
      const startX = car.x + Math.cos(angle) * (MOUSE_STICK_DEADZONE + 2);
      const startY = car.y + Math.sin(angle) * (MOUSE_STICK_DEADZONE + 2);
      const grad = ctx.createLinearGradient(startX, startY, tipX, tipY);
      grad.addColorStop(0, `${accent}44`);
      grad.addColorStop(1, `${accent}ee`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // Crisp clamped analog joystick knob + forward chevron at tipX, tipY
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);

    ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (throttleRatio > 0.05) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * throttleRatio);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(5, -5.5);
    ctx.lineTo(11, 0);
    ctx.lineTo(5, 5.5);
    ctx.stroke();
    ctx.restore();

    // Subtle minimal pointer pip when cursor rests outside the clamped max-stick ring
    if (dist > MOUSE_STICK_MAX_LENGTH + 18) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.42)';
      ctx.beginPath();
      ctx.arc(guide.worldX, guide.worldY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBoostPads(ctx: CanvasRenderingContext2D, time: number): void {
    const pulse = (time * 3.8) % 1;
    for (const pad of this.track.boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);

      ctx.fillStyle = 'rgba(14, 165, 233, 0.24)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pad.length / 2, -pad.width / 2, pad.length, pad.width, 8);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 3; i += 1) {
        const phase = (i / 3 + pulse) % 1;
        const cx = -pad.length * 0.36 + phase * pad.length * 0.72;
        const alpha = Math.sin(phase * Math.PI);
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.35 + alpha * 0.65})`;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 8, -11);
        ctx.lineTo(cx + 6, 0);
        ctx.lineTo(cx - 8, 11);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawHeadlightBeams(ctx: CanvasRenderingContext2D, racer: RacerState): void {
    ctx.save();
    ctx.translate(racer.x, racer.y);
    ctx.rotate(racer.angle);
    ctx.globalCompositeOperation = 'lighter';

    for (const yOff of [-8.5, 8.5]) {
      const grad = ctx.createLinearGradient(22, yOff, 245, yOff);
      grad.addColorStop(0, 'rgba(254, 249, 195, 0.38)');
      grad.addColorStop(0.5, 'rgba(186, 230, 253, 0.14)');
      grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(22, yOff - 3);
      ctx.lineTo(245, yOff - 36);
      ctx.lineTo(245, yOff + 36);
      ctx.lineTo(22, yOff + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGhostCar(ctx: CanvasRenderingContext2D, pose: GhostFrame): void {
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    ctx.globalAlpha = 0.45;

    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;
    this.traceCarSilhouette(ctx, 'vipera');
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.roundRect(-8, -7.5, 18, 15, 5);
    ctx.fill();

    ctx.restore();
  }

  private traceCarSilhouette(ctx: CanvasRenderingContext2D, carId: CarId): void {
    ctx.beginPath();
    if (carId === 'titan') {
      ctx.moveTo(-26, -12);
      ctx.lineTo(-14, -14.2);
      ctx.quadraticCurveTo(-2, -11.2, 8, -14.2);
      ctx.quadraticCurveTo(22, -13.8, 28, -5.5);
      ctx.quadraticCurveTo(30, 0, 28, 5.5);
      ctx.quadraticCurveTo(22, 13.8, 8, 14.2);
      ctx.quadraticCurveTo(-2, 11.2, -14, 14.2);
      ctx.lineTo(-26, 12);
      ctx.quadraticCurveTo(-28, 0, -26, -12);
    } else if (carId === 'kaze') {
      ctx.moveTo(-25, -13.5);
      ctx.lineTo(-10, -14);
      ctx.quadraticCurveTo(2, -12.5, 11, -13);
      ctx.quadraticCurveTo(22, -11, 29, -3.5);
      ctx.quadraticCurveTo(30, 0, 29, 3.5);
      ctx.quadraticCurveTo(22, 11, 11, 13);
      ctx.quadraticCurveTo(2, 12.5, -10, 14);
      ctx.lineTo(-25, 13.5);
      ctx.quadraticCurveTo(-27, 0, -25, -13.5);
    } else if (carId === 'apex') {
      ctx.moveTo(-25, -13);
      ctx.lineTo(-17, -14.2);
      ctx.lineTo(-8, -13.6);
      ctx.lineTo(8, -13.2);
      ctx.lineTo(18, -13.8);
      ctx.quadraticCurveTo(27, -11.5, 27.5, -4);
      ctx.lineTo(27.5, 4);
      ctx.quadraticCurveTo(27, 11.5, 18, 13.8);
      ctx.lineTo(8, 13.2);
      ctx.lineTo(-8, 13.6);
      ctx.lineTo(-17, 14.2);
      ctx.lineTo(-25, 13);
      ctx.quadraticCurveTo(-27, 0, -25, -13);
    } else {
      ctx.moveTo(-25, -12.8);
      ctx.quadraticCurveTo(-15, -14.6, -5, -12.8);
      ctx.quadraticCurveTo(6, -12.5, 16, -13.6);
      ctx.quadraticCurveTo(26, -11.8, 28, -4.5);
      ctx.quadraticCurveTo(29, 0, 28, 4.5);
      ctx.quadraticCurveTo(26, 11.8, 16, 13.6);
      ctx.quadraticCurveTo(6, 12.5, -5, 12.8);
      ctx.quadraticCurveTo(-15, 14.6, -25, 12.8);
      ctx.quadraticCurveTo(-27.5, 0, -25, -12.8);
    }
    ctx.closePath();
  }

  private drawCar(ctx: CanvasRenderingContext2D, racer: RacerState, isNight: boolean): void {
    const spec = racer.carSpec;
    const base = spec.primaryColor;
    const dark = shadeHex(base, 0.56);
    const bright = shadeHex(base, 1.24);

    ctx.save();
    ctx.translate(racer.x, racer.y);
    ctx.rotate(racer.angle);

    // 1. Dual-layer grounded shadow
    ctx.save();
    ctx.translate(4, 6);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    this.traceCarSilhouette(ctx, spec.id);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.scale(1.05, 1.08);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    this.traceCarSilhouette(ctx, spec.id);
    ctx.fill();
    ctx.restore();

    // 2. Subtle neon underglow on Neon Harbor GP for players
    if (isNight && racer.isPlayer) {
      ctx.save();
      ctx.shadowColor = spec.accentColor;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = `${spec.accentColor}66`;
      ctx.lineWidth = 3;
      this.traceCarSilhouette(ctx, spec.id);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Carbon front splitter & rear diffuser + chrome exhausts
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(22, -12.5, 8.5, 25, 3);
    ctx.fill();
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(29, -10.5, 1.5, 21);

    ctx.fillStyle = '#0b1120';
    ctx.fillRect(-29, -9.5, 5, 19);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-29.5, -6.2, 3, 2.8);
    ctx.fillRect(-29.5, 3.4, 3, 2.8);

    // 4. Four treaded tires (front wheels pivot into turns)
    const drawWheel = (wx: number, wy: number, steerAngle: number) => {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(steerAngle);
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(-6.5, -3.4, 13, 6.8, 2.2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(-2, -3, 4, 6);
      ctx.restore();
    };
    const frontSteer = racer.steerVisual * 0.38;
    drawWheel(15, -13.4, frontSteer);
    drawWheel(15, 13.4, frontSteer);
    drawWheel(-14.5, -13.8, 0);
    drawWheel(-14.5, 13.8, 0);

    // 5. Metallic shaded chassis
    const bodyGrad = ctx.createLinearGradient(0, -14.5, 0, 14.5);
    bodyGrad.addColorStop(0, dark);
    bodyGrad.addColorStop(0.24, base);
    bodyGrad.addColorStop(0.48, bright);
    bodyGrad.addColorStop(0.76, base);
    bodyGrad.addColorStop(1, dark);

    this.traceCarSilhouette(ctx, spec.id);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 6. Clipped livery & vents
    ctx.save();
    this.traceCarSilhouette(ctx, spec.id);
    ctx.clip();

    if (spec.id === 'apex') {
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.moveTo(8, -9);
      ctx.lineTo(26, -7.5);
      ctx.lineTo(26, 7.5);
      ctx.lineTo(8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      for (const yOff of [-4.2, 2.2]) {
        ctx.fillRect(14, yOff, 6.5, 2);
      }
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(-24, -14.5, 50, 2.2);
      ctx.fillRect(-24, 12.3, 50, 2.2);
    } else if (spec.id === 'titan') {
      ctx.fillStyle = spec.secondaryColor;
      ctx.fillRect(-26, -4.6, 54, 2.8);
      ctx.fillRect(-26, 1.8, 54, 2.8);
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(-26, -0.7, 54, 1.4);
    } else if (spec.id === 'kaze') {
      ctx.fillStyle = spec.secondaryColor;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(-26, -2.2, 54, 4.4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(-8, -13.5, 13, 3.6, 2);
      ctx.roundRect(-8, 9.9, 13, 3.6, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = spec.secondaryColor;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(-26, -4.2, 54, 2.8);
      ctx.fillRect(-26, 1.4, 54, 2.8);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(10, 15, 26, 0.65)';
      ctx.beginPath();
      ctx.roundRect(13, -8.5, 6.5, 2.6, 1.2);
      ctx.roundRect(13, 5.9, 6.5, 2.6, 1.2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
    ctx.beginPath();
    ctx.moveTo(-4, -12.6);
    ctx.lineTo(3, -11.4);
    ctx.lineTo(-4, -10.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, 12.6);
    ctx.lineTo(3, 11.4);
    ctx.lineTo(-4, 10.2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // 7. Side-view wing mirrors
    ctx.fillStyle = base;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(6.5, -13.6, 2.4, 3.8, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(6.5, 13.6, 2.4, 3.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 8. Panoramic curved cockpit & glossy sky reflection
    const cabinW = spec.id === 'titan' ? 14 : 17.5;
    ctx.fillStyle = '#070c17';
    ctx.beginPath();
    ctx.moveTo(-14, -7.2);
    ctx.quadraticCurveTo(-2, -9.8, 11.5, -7.8);
    ctx.quadraticCurveTo(15.5, 0, 11.5, 7.8);
    ctx.quadraticCurveTo(-2, 9.8, -14, 7.2);
    ctx.quadraticCurveTo(-16.5, 0, -14, -7.2);
    ctx.closePath();
    ctx.fill();

    const glassGrad = ctx.createLinearGradient(12, -8, 2, 8);
    glassGrad.addColorStop(0, 'rgba(224, 242, 254, 0.58)');
    glassGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.24)');
    glassGrad.addColorStop(1, 'rgba(15, 23, 42, 0.1)');
    ctx.fillStyle = glassGrad;
    ctx.beginPath();
    ctx.moveTo(4, -7.4);
    ctx.quadraticCurveTo(10, -7.4, 12.2, -5.6);
    ctx.quadraticCurveTo(14.5, 0, 12.2, 5.6);
    ctx.quadraticCurveTo(10, 7.4, 4, 7.4);
    ctx.quadraticCurveTo(6.5, 0, 4, -7.4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-8.5, -5.8, cabinW * 0.65, 11.6, 3.5);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-6, -4.5, cabinW * 0.45, 2.2);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    for (let lv = 0; lv < 3; lv += 1) {
      ctx.fillRect(-14.5 - lv * 2.4, -4.8 + lv * 0.4, 1.3, 9.6 - lv * 0.8);
    }

    if (spec.id === 'titan') {
      ctx.fillStyle = spec.secondaryColor;
      ctx.fillRect(-23, -1, 14, 2);
    }

    // 9. Carbon GT Rear Spoiler Wing
    ctx.fillStyle = '#090d16';
    ctx.fillRect(-23.5, -7, 4, 2);
    ctx.fillRect(-23.5, 5, 4, 2);
    ctx.beginPath();
    ctx.roundRect(-27.2, -13.8, 5.8, 27.6, 2);
    ctx.fill();
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-27.2, -14.2, 6.2, 1.8);
    ctx.fillRect(-27.2, 12.4, 6.2, 1.8);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-23, -12, 1.4, 24);

    // 10. LED Headlights & Taillight Bar
    ctx.fillStyle = isNight ? '#fef08a' : '#f8fafc';
    ctx.shadowColor = isNight ? '#fef08a' : 'transparent';
    ctx.shadowBlur = isNight ? 10 : 0;
    ctx.beginPath();
    ctx.roundRect(21.5, -10.8, 5.2, 3.2, 1.4);
    ctx.roundRect(21.5, 7.6, 5.2, 3.2, 1.4);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = racer.braking ? '#ff2442' : '#7f1d1d';
    if (racer.braking) {
      ctx.shadowColor = '#ff2442';
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.roundRect(-26.8, -10.5, 2.4, 6.4, 1);
    ctx.roundRect(-26.8, 4.1, 2.4, 6.4, 1);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 11. Twin Layered Nitro / Drift-Boost Exhaust Plasma Cones
    if (racer.nitroActive || racer.boostPadTimer > 0 || racer.driftExitBoostTimer > 0) {
      const jetLen = 18 + Math.random() * 18;
      const isBlue = racer.nitroActive || racer.boostPadTimer > 0;
      for (const yOff of [-4.8, 4.8]) {
        ctx.fillStyle = isBlue ? '#38bdf8' : '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(-28.5, yOff - 3);
        ctx.lineTo(-28.5 - jetLen, yOff);
        ctx.lineTo(-28.5, yOff + 3);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-28.5, yOff - 1.4);
        ctx.lineTo(-28.5 - jetLen * 0.55, yOff);
        ctx.lineTo(-28.5, yOff + 1.4);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();

    if (racer.playerSlot !== null) {
      ctx.save();
      ctx.translate(racer.x, racer.y - 31);
      const label = racer.playerSlot === 1 ? 'P1' : 'P2';
      const pillColor = racer.playerSlot === 1 ? '#f43f5e' : '#06b6d4';
      ctx.fillStyle = 'rgba(8, 12, 20, 0.8)';
      ctx.beginPath();
      ctx.roundRect(-14, -9, 28, 16, 8);
      ctx.fill();
      ctx.strokeStyle = pillColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -0.5);
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: RaceEngine, foreground: boolean): void {
    for (const p of engine.particles) {
      const isFg = p.kind === 'spark' || p.kind === 'flame';
      if (isFg !== foreground) continue;

      const t = 1 - p.life / p.maxLife;
      const radius = p.size + (p.maxSize - p.size) * t;
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, radius), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawStartGantry(ctx: CanvasRenderingContext2D): void {
    const s0 = this.track.samples[0];
    const angle = Math.atan2(s0.ty, s0.tx);
    const hw = this.track.def.halfWidth + 28;

    ctx.save();
    ctx.translate(s0.x, s0.y);
    ctx.rotate(angle);

    // Gantry ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(-8, -hw, 34, hw * 2);

    // Steel support pillars
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-16, -hw - 12, 32, 22);
    ctx.fillRect(-16, hw - 10, 32, 22);

    // Overhead bridge span
    const grad = ctx.createLinearGradient(0, -hw, 0, hw);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(-13, -hw, 26, hw * 2);

    // Diagonal truss pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let y = -hw + 12; y < hw - 12; y += 22) {
      ctx.moveTo(-11, y);
      ctx.lineTo(11, y + 11);
      ctx.lineTo(-11, y + 22);
    }
    ctx.stroke();

    // Glowing accent banner & start light pods
    ctx.fillStyle = this.track.def.theme.isNight ? '#22d3ee' : '#f43f5e';
    ctx.fillRect(-3.5, -hw + 10, 7, hw * 2 - 20);

    for (const ly of [-52, 0, 52]) {
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(-7, ly - 9, 14, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(0, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
