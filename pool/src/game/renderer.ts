import { rotateVecByQuat } from './quaternion';
import { CueSkinDef, getCueSkin } from './progression';
import {
  BALL_COLORS,
  BALL_R,
  CORNER_GAP,
  CUSHION_DEPTH,
  FOOT_SPOT_X,
  FOOT_SPOT_Y,
  HEAD_STRING_X,
  PLAY_H,
  PLAY_W,
  POCKETS,
  RAIL_FRAME_PAD,
  SIDE_GAP,
} from './table';
import {
  AimGuideLevel,
  AimPrediction,
  BallState,
  Quat,
  TableTheme,
  Vec2,
} from './types';

export const TOTAL_W = PLAY_W + RAIL_FRAME_PAD * 2;
export const TOTAL_H = PLAY_H + RAIL_FRAME_PAD * 2;

export interface CueRenderState {
  visible: boolean;
  angle: number;
  pullPower: number; // 0..1 drawn back
  strokeOffsetPx: number; // animated forward stroke / follow-through offset
  opacity: number; // smooth fade out after strike
  aimGuide: AimPrediction | null;
  aimGuideLevel: AimGuideLevel;
}

export interface BallInHandOverlay {
  active: boolean;
  behindHeadString: boolean;
  previewX: number;
  previewY: number;
  valid: boolean;
  /** True on the break shot before dragging, showing a subtle cue-ball draggable indicator */
  breakMoveHint?: boolean;
}

export interface VisualFxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'chalk' | 'ring';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Precomputed per-pixel lookup table for a 48x48 ray-traced 3D sphere sprite.
 * Computing sphere normals & Blinn-Phong studio lighting once makes every rolling ball
 * render with zero polygon flickering and genuine 3D curvature at 60-144fps!
 */
const SPRITE_SIZE = 48;
const SPRITE_HALF = SPRITE_SIZE / 2;
const SPHERE_RADIUS_PX = 21.5;

interface SpherePixelLut {
  idx: number; // byte offset in ImageData
  nx: number;
  ny: number;
  nz: number;
  diffuse: number;
  spec: number;
  rimBounce: number;
  alpha: number; // anti-aliased silhouette coverage 0..255
}

const SPHERE_LUT: SpherePixelLut[] = (() => {
  const list: SpherePixelLut[] = [];
  // Primary overhead chandelier light slightly top-left, plus gentle overhead fill
  const lx = -0.34;
  const ly = -0.38;
  const lz = 0.86;
  const lLen = Math.hypot(lx, ly, lz);
  const Lx = lx / lLen;
  const Ly = ly / lLen;
  const Lz = lz / lLen;

  // Blinn-Phong half-vector toward camera (0, 0, 1)
  const hx = Lx;
  const hy = Ly;
  const hz = Lz + 1;
  const hLen = Math.hypot(hx, hy, hz);
  const Hx = hx / hLen;
  const Hy = hy / hLen;
  const Hz = hz / hLen;

  for (let py = 0; py < SPRITE_SIZE; py += 1) {
    for (let px = 0; px < SPRITE_SIZE; px += 1) {
      const dx = px + 0.5 - SPRITE_HALF;
      const dy = py + 0.5 - SPRITE_HALF;
      const distPx = Math.hypot(dx, dy);
      if (distPx > SPHERE_RADIUS_PX + 1.0) continue;

      const edgeAlpha = clamp(SPHERE_RADIUS_PX + 0.65 - distPx, 0, 1);
      if (edgeAlpha <= 0) continue;

      const rNorm = Math.min(0.999, distPx / SPHERE_RADIUS_PX);
      const scale = distPx > 1e-5 ? rNorm / distPx : 0;
      const nx = dx * scale;
      const ny = dy * scale;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      const ndotl = Math.max(0, nx * Lx + ny * Ly + nz * Lz);
      const diffuse = 0.34 + 0.7 * Math.pow(ndotl, 0.85);
      const ndoth = Math.max(0, nx * Hx + ny * Hy + nz * Hz);
      const spec = Math.pow(ndoth, 42) * 0.92 + Math.pow(ndoth, 10) * 0.14;
      const rimBounce = Math.pow(1 - nz, 2.6) * 0.18;

      list.push({
        idx: (py * SPRITE_SIZE + px) * 4,
        nx,
        ny,
        nz,
        diffuse,
        spec,
        rimBounce,
        alpha: Math.round(edgeAlpha * 255),
      });
    }
  }
  return list;
})();

interface CachedBallSprite {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
  lastQuat: Quat | null;
}

function createFloorPlankPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const fctx = tile.getContext('2d');
  if (!fctx) return null;

  // Warm honey-oak billiards bar floorboards matching our 3D room!
  fctx.fillStyle = '#5a3b24';
  fctx.fillRect(0, 0, 256, 256);

  const rows = 6;
  const rowH = 256 / rows;
  const plankShades = ['#5f3f26', '#523520', '#66452b', '#4d311d', '#5c3d25', '#553721'];
  for (let r = 0; r < rows; r += 1) {
    const y0 = r * rowH;
    fctx.fillStyle = plankShades[r % plankShades.length];
    fctx.fillRect(0, y0, 256, rowH);

    // Subtle organic wood grain fibers across each oak plank
    fctx.strokeStyle = 'rgba(28, 15, 7, 0.2)';
    fctx.lineWidth = 1;
    for (let g = 0; g < 6; g += 1) {
      const gy = y0 + 5 + g * ((rowH - 10) / 5);
      fctx.beginPath();
      fctx.moveTo(0, gy);
      fctx.bezierCurveTo(85, gy + Math.sin(r + g) * 2.2, 170, gy - Math.cos(r + g) * 2.2, 256, gy);
      fctx.stroke();
    }

    // Horizontal & staggered vertical plank groove seams
    fctx.fillStyle = 'rgba(20, 10, 5, 0.55)';
    fctx.fillRect(0, y0, 256, 2);
    fctx.fillStyle = 'rgba(255, 224, 185, 0.06)';
    fctx.fillRect(0, y0 + 2, 256, 1);

    const jointX = (r * 97 + 42) % 256;
    fctx.fillStyle = 'rgba(20, 10, 5, 0.55)';
    fctx.fillRect(jointX, y0, 2, rowH);
  }

  return ctx.createPattern(tile, 'repeat');
}

function createFeltPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 64;
  tile.height = 64;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  let seed = 8819;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < 64; y += 2) {
    for (let x = 0; x < 64; x += 2) {
      const v = rand();
      tctx.fillStyle =
        v > 0.52 ? 'rgba(255, 255, 255, 0.026)' : 'rgba(0, 0, 0, 0.038)';
      tctx.fillRect(x, y, 2, 2);
    }
  }
  return ctx.createPattern(tile, 'repeat');
}

/**
 * High-DPI realistic billiard renderer featuring:
 * - Flush mitered pockets carved seamlessly into slate, cushion bevels, and metal liners
 * - True 3D ray-traced quaternion-rotated pool balls (zero stripe flicker or popping!)
 * - Pocket-clipped drop animations, animated cue forward-stroke, chalk puffs & impact rings
 */
export class PoolRenderer {
  private theme: TableTheme;
  private tableCanvas: HTMLCanvasElement;
  private tableScale = 2;
  private floorPattern: CanvasPattern | null = null;
  private ballSprites = new Map<number, CachedBallSprite>();
  private feltRgb: [number, number, number] = [27, 122, 83];
  private cueSkin: CueSkinDef = getCueSkin('house');

  constructor(theme: TableTheme) {
    this.theme = theme;
    this.feltRgb = hexToRgb(theme.feltCenter);
    this.tableCanvas = document.createElement('canvas');
    this.tableCanvas.width = Math.ceil(TOTAL_W * this.tableScale);
    this.tableCanvas.height = Math.ceil(TOTAL_H * this.tableScale);
    this.bakeTable();
  }

  public setCueSkin(skin: CueSkinDef): void {
    this.cueSkin = skin;
  }

  public setTheme(theme: TableTheme): void {
    if (this.theme.id === theme.id) return;
    this.theme = theme;
    this.feltRgb = hexToRgb(theme.feltCenter);
    // Invalidate ball sprites so subtle felt bounce reflection tint updates cleanly
    for (const s of this.ballSprites.values()) {
      s.lastQuat = null;
    }
    this.bakeTable();
  }

  private getBallSprite(id: number): CachedBallSprite {
    let entry = this.ballSprites.get(id);
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = SPRITE_SIZE;
      canvas.height = SPRITE_SIZE;
      const ctx = canvas.getContext('2d')!;
      const imageData = ctx.createImageData(SPRITE_SIZE, SPRITE_SIZE);
      entry = { canvas, ctx, imageData, lastQuat: null };
      this.ballSprites.set(id, entry);
    }
    return entry;
  }

  private updateBallSprite(ball: BallState): CachedBallSprite {
    const entry = this.getBallSprite(ball.id);
    const q = ball.quat;
    const prev = entry.lastQuat;
    if (
      prev &&
      Math.abs(prev.w - q.w) +
        Math.abs(prev.x - q.x) +
        Math.abs(prev.y - q.y) +
        Math.abs(prev.z - q.z) <
        0.0008
    ) {
      return entry;
    }

    const meta = BALL_COLORS[ball.id];
    const [cr, cg, cb] = hexToRgb(meta.color);
    const [fr, fg, fb] = this.feltRgb;
    const isCue = ball.id === 0;
    const isStripe = meta.stripe;

    // Build transpose of 3x3 rotation matrix from quaternion `q` to map view normal -> ball local space
    const { w, x, y, z } = q;
    const xx = x * x;
    const yy = y * y;
    const zz = z * z;
    const xy = x * y;
    const xz = x * z;
    const yz = y * z;
    const wx = w * x;
    const wy = w * y;
    const wz = w * z;

    // Columns of R (= rows of R^T)
    const r00 = 1 - 2 * (yy + zz);
    const r10 = 2 * (xy + wz);
    const r20 = 2 * (xz - wy);

    const r01 = 2 * (xy - wz);
    const r11 = 1 - 2 * (xx + zz);
    const r21 = 2 * (yz + wx);

    const r02 = 2 * (xz + wy);
    const r12 = 2 * (yz - wx);
    const r22 = 1 - 2 * (xx + yy);

    const data = entry.imageData.data;

    // Warm ivory phenolic resin tone
    const ivR = 247;
    const ivG = 243;
    const ivB = 231;

    for (let i = 0; i < SPHERE_LUT.length; i += 1) {
      const p = SPHERE_LUT[i];
      // Transform sphere surface normal into ball's local 3D coordinate space
      const lx = r00 * p.nx + r10 * p.ny + r20 * p.nz;
      const ly = r01 * p.nx + r11 * p.ny + r21 * p.nz;
      const lz = r02 * p.nx + r12 * p.ny + r22 * p.nz;

      let br = cr;
      let bg = cg;
      let bb = cb;

      if (isCue) {
        br = ivR;
        bg = ivG;
        bb = ivB;
        // 6 authentic Aramith Pro-Cup crimson dots at +-X, +-Y, +-Z poles
        const maxAxis = Math.max(Math.abs(lx), Math.abs(ly), Math.abs(lz));
        if (maxAxis > 0.976) {
          const blend = smoothstep(0.976, 0.986, maxAxis);
          br = br + (208 - br) * blend;
          bg = bg + (30 - bg) * blend;
          bb = bb + (46 - bb) * blend;
        }
      } else {
        if (isStripe) {
          // Smooth anti-aliased equatorial color stripe (|ly| <= 0.56)
          const stripeMask = 1 - smoothstep(0.54, 0.59, Math.abs(ly));
          br = ivR + (cr - ivR) * stripeMask;
          bg = ivG + (cg - ivG) * stripeMask;
          bb = ivB + (cb - ivB) * stripeMask;
        }

        // Smooth 3D curved white number medallion on both +Z and -Z faces
        const radialFromZ = Math.hypot(lx, ly);
        if (radialFromZ < 0.49) {
          const medMask = 1 - smoothstep(0.43, 0.485, radialFromZ);
          br = br + (250 - br) * medMask;
          bg = bg + (248 - bg) * medMask;
          bb = bb + (240 - bb) * medMask;
        }
      }

      // Apply 3D Blinn-Phong studio chandelier lighting + subtle felt bounce rim light
      const specAdd = p.spec * 255;
      const outR = br * p.diffuse + fr * p.rimBounce + specAdd;
      const outG = bg * p.diffuse + fg * p.rimBounce + specAdd;
      const outB = bb * p.diffuse + fb * p.rimBounce + specAdd;

      const idx = p.idx;
      data[idx] = outR > 255 ? 255 : outR;
      data[idx + 1] = outG > 255 ? 255 : outG;
      data[idx + 2] = outB > 255 ? 255 : outB;
      data[idx + 3] = p.alpha;
    }

    entry.ctx.putImageData(entry.imageData, 0, 0);

    // Paint crisp foreshortened digit (`1..15`) smoothly onto visible white medallion
    if (!isCue) {
      const bctx = entry.ctx;
      for (const sign of [1, -1]) {
        const f = rotateVecByQuat(q, 0, 0, sign);
        if (f.z <= 0.22) continue;
        const u = rotateVecByQuat(q, sign, 0, 0);
        const v = rotateVecByQuat(q, 0, 1, 0);
        const digitAlpha = smoothstep(0.22, 0.52, f.z);

        bctx.save();
        bctx.globalAlpha = digitAlpha;
        bctx.beginPath();
        bctx.arc(SPRITE_HALF, SPRITE_HALF, SPHERE_RADIUS_PX - 0.5, 0, Math.PI * 2);
        bctx.clip();

        bctx.translate(
          SPRITE_HALF + f.x * SPHERE_RADIUS_PX,
          SPRITE_HALF + f.y * SPHERE_RADIUS_PX,
        );
        bctx.transform(u.x, u.y, v.x, v.y, 0, 0);

        bctx.fillStyle = '#0f172a';
        bctx.font = `800 13px "Outfit", sans-serif`;
        bctx.textAlign = 'center';
        bctx.textBaseline = 'middle';
        bctx.fillText(meta.label, 0, 0.6);

        if (ball.id === 6 || ball.id === 9) {
          bctx.fillRect(-4.2, 6.2, 8.4, 1.5);
        }
        bctx.restore();
      }
    }

    entry.lastQuat = { ...q };
    return entry;
  }

  private bakeTable(): void {
    const ctx = this.tableCanvas.getContext('2d');
    if (!ctx) return;
    const t = this.theme;
    const pad = RAIL_FRAME_PAD;
    const cD = CUSHION_DEPTH;

    ctx.save();
    ctx.clearRect(0, 0, this.tableCanvas.width, this.tableCanvas.height);
    ctx.scale(this.tableScale, this.tableScale);

    // 1. Deep floor drop shadow under the pool table cabinet
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = t.railWoodDark;
    ctx.beginPath();
    ctx.roundRect(6, 6, TOTAL_W - 12, TOTAL_H - 12, 30);
    ctx.fill();
    ctx.restore();

    // 2. Sculpted Wood Rail Cabinet Frame
    const woodGrad = ctx.createLinearGradient(0, 0, 0, TOTAL_H);
    woodGrad.addColorStop(0, t.railWoodLight);
    woodGrad.addColorStop(0.18, t.railWoodMid);
    woodGrad.addColorStop(0.5, t.railWoodDark);
    woodGrad.addColorStop(0.82, t.railWoodMid);
    woodGrad.addColorStop(1, t.railWoodLight);

    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.roundRect(6, 6, TOTAL_W - 12, TOTAL_H - 12, 30);
    ctx.fill();

    // Fine wood grain texture lines
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(6, 6, TOTAL_W - 12, TOTAL_H - 12, 30);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
    ctx.lineWidth = 1.4;
    for (let y = 10; y < TOTAL_H; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(TOTAL_W * 0.3, y - 3, TOTAL_W * 0.7, y + 3, TOTAL_W, y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(7, 7, TOTAL_W - 14, TOTAL_H - 14, 29);
    ctx.stroke();

    // 3. Integrated Brushed Metal Corner Castings & Side Pocket Castings
    // Drawn seamlessly wrapping the exact recessed pocket arcs!
    const metalGrad = ctx.createLinearGradient(0, 0, TOTAL_W, TOTAL_H);
    metalGrad.addColorStop(0, t.hardwareHighlight);
    metalGrad.addColorStop(0.35, t.hardwareMetal);
    metalGrad.addColorStop(0.7, t.hardwareHighlight);
    metalGrad.addColorStop(1, t.hardwareMetal);

    ctx.fillStyle = metalGrad;
    const corners = [
      { x: 6, y: 6, sx: 1, sy: 1 },
      { x: TOTAL_W - 6, y: 6, sx: -1, sy: 1 },
      { x: 6, y: TOTAL_H - 6, sx: 1, sy: -1 },
      { x: TOTAL_W - 6, y: TOTAL_H - 6, sx: -1, sy: -1 },
    ];
    for (const c of corners) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.sx, c.sy);
      ctx.beginPath();
      ctx.moveTo(0, 28);
      ctx.quadraticCurveTo(0, 0, 28, 0);
      ctx.lineTo(86, 0);
      ctx.lineTo(86, 20);
      ctx.quadraticCurveTo(46, 20, 20, 46);
      ctx.lineTo(20, 86);
      ctx.lineTo(0, 86);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Curved horseshoe side-pocket metal plates integrated tightly into the top & bottom rails
    // Top-Side pocket center in TOTAL coords is (TOTAL_W/2, pad - 21) = (564, 43)
    // Bottom-Side pocket center in TOTAL coords is (TOTAL_W/2, TOTAL_H - pad + 21) = (564, 585)
    for (const isTop of [true, false]) {
      const cx = TOTAL_W / 2;
      const py = isTop ? pad - 21 : TOTAL_H - pad + 21;
      const outerY = isTop ? 6 : TOTAL_H - 6;
      const innerY = isTop ? pad - cD : TOTAL_H - pad + cD;
      const dir = isTop ? -1 : 1;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - 42, outerY);
      ctx.lineTo(cx + 42, outerY);
      ctx.quadraticCurveTo(cx + 42, innerY - dir * 2, cx + 31, innerY);
      ctx.lineTo(cx - 31, innerY);
      ctx.quadraticCurveTo(cx - 42, innerY - dir * 2, cx - 42, outerY);
      ctx.closePath();
      ctx.fillStyle = metalGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Subtle inner metallic lip sheen hugging the leather collar
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, py, 29, isTop ? Math.PI * 1.05 : Math.PI * 0.05, isTop ? Math.PI * 1.95 : Math.PI * 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Mother-of-Pearl Diamond Sights
    const drawDiamond = (dx: number, dy: number, horizontal: boolean) => {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.fillStyle = t.diamondInlay;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 3;
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(0, -4);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 4);
        ctx.lineTo(-6, 0);
      } else {
        ctx.moveTo(0, -6);
        ctx.lineTo(4, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-4, 0);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    for (const f of [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8]) {
      drawDiamond(pad + PLAY_W * f, pad * 0.42, true);
      drawDiamond(pad + PLAY_W * f, TOTAL_H - pad * 0.42, true);
    }
    for (const f of [1 / 4, 2 / 4, 3 / 4]) {
      drawDiamond(pad * 0.42, pad + PLAY_H * f, false);
      drawDiamond(TOTAL_W - pad * 0.42, pad + PLAY_H * f, false);
    }

    // 5. Recessed Slate & Cushion Area (translate to playing slate origin 0..1000 x 0..500)
    ctx.save();
    ctx.translate(pad, pad);

    // Recessed wooden/leather backing around the slate perimeter
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    ctx.roundRect(-cD, -cD, PLAY_W + cD * 2, PLAY_H + cD * 2, 16);
    ctx.fill();

    // Playing Felt extending cleanly into the pocket throat openings
    const feltGrad = ctx.createRadialGradient(
      PLAY_W * 0.5,
      PLAY_H * 0.5,
      40,
      PLAY_W * 0.5,
      PLAY_H * 0.5,
      PLAY_W * 0.62,
    );
    feltGrad.addColorStop(0, t.feltCenter);
    feltGrad.addColorStop(0.55, t.feltMid);
    feltGrad.addColorStop(1, t.feltEdge);

    ctx.save();
    ctx.beginPath();
    ctx.rect(-cD, -cD, PLAY_W + cD * 2, PLAY_H + cD * 2);
    ctx.clip();

    ctx.fillStyle = feltGrad;
    ctx.fillRect(-cD, -cD, PLAY_W + cD * 2, PLAY_H + cD * 2);

    // Twin soft billiard chandelier overhead pools
    for (const lx of [PLAY_W * 0.31, PLAY_W * 0.69]) {
      const spot = ctx.createRadialGradient(lx, PLAY_H * 0.5, 10, lx, PLAY_H * 0.5, 290);
      spot.addColorStop(0, 'rgba(255, 252, 240, 0.1)');
      spot.addColorStop(1, 'rgba(255, 252, 240, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, PLAY_W, PLAY_H);
    }

    // Worsted cloth nap grain
    const feltPattern = createFeltPattern(ctx);
    if (feltPattern) {
      ctx.fillStyle = feltPattern;
      ctx.fillRect(-cD, -cD, PLAY_W + cD * 2, PLAY_H + cD * 2);
    }

    // Head-string baulk line & Head/Foot spots
    ctx.strokeStyle = t.lineColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(HEAD_STRING_X, 4);
    ctx.lineTo(HEAD_STRING_X, PLAY_H - 4);
    ctx.stroke();

    ctx.fillStyle = t.lineColor;
    ctx.beginPath();
    ctx.arc(HEAD_STRING_X, PLAY_H / 2, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.arc(FOOT_SPOT_X, FOOT_SPOT_Y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(FOOT_SPOT_X, FOOT_SPOT_Y, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 6. Six Sculpted Trapezoidal Cushions — drawn cleanly BEFORE pocket wells & stitched leather liners,
    // terminating EXACTLY tangent to each circular pocket well!
    const drawCushionPoly = (pts: Vec2[], noseHighlight: string) => {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = 11;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = t.cushionInner;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = t.cushionInner;
      ctx.fill();

      // Bright nose highlight along playing face
      ctx.strokeStyle = noseHighlight;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();

      // Subtle shaded jaw bevel facings
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.moveTo(pts[3].x, pts[3].y);
      ctx.lineTo(pts[0].x, pts[0].y);
      ctx.stroke();
    };

    // Exact 1:1 match to RAIL_SEGMENTS in table.ts
    drawCushionPoly(
      [
        { x: CORNER_GAP, y: 0 },
        { x: PLAY_W / 2 - SIDE_GAP, y: 0 },
        { x: PLAY_W / 2 - 23, y: -cD },
        { x: 10, y: -cD },
      ],
      'rgba(255, 255, 255, 0.18)',
    );
    drawCushionPoly(
      [
        { x: PLAY_W / 2 + SIDE_GAP, y: 0 },
        { x: PLAY_W - CORNER_GAP, y: 0 },
        { x: PLAY_W - 10, y: -cD },
        { x: PLAY_W / 2 + 23, y: -cD },
      ],
      'rgba(255, 255, 255, 0.18)',
    );
    drawCushionPoly(
      [
        { x: CORNER_GAP, y: PLAY_H },
        { x: PLAY_W / 2 - SIDE_GAP, y: PLAY_H },
        { x: PLAY_W / 2 - 23, y: PLAY_H + cD },
        { x: 10, y: PLAY_H + cD },
      ],
      'rgba(255, 255, 255, 0.25)',
    );
    drawCushionPoly(
      [
        { x: PLAY_W / 2 + SIDE_GAP, y: PLAY_H },
        { x: PLAY_W - CORNER_GAP, y: PLAY_H },
        { x: PLAY_W - 10, y: PLAY_H + cD },
        { x: PLAY_W / 2 + 23, y: PLAY_H + cD },
      ],
      'rgba(255, 255, 255, 0.25)',
    );
    drawCushionPoly(
      [
        { x: 0, y: CORNER_GAP },
        { x: 0, y: PLAY_H - CORNER_GAP },
        { x: -cD, y: PLAY_H - 10 },
        { x: -cD, y: 10 },
      ],
      'rgba(255, 255, 255, 0.2)',
    );
    drawCushionPoly(
      [
        { x: PLAY_W, y: CORNER_GAP },
        { x: PLAY_W, y: PLAY_H - CORNER_GAP },
        { x: PLAY_W + cD, y: PLAY_H - 10 },
        { x: PLAY_W + cD, y: 10 },
      ],
      'rgba(255, 255, 255, 0.2)',
    );

    // 7. Six Flush Recessed Leather Pocket Cups & Stitched Outer Collars!
    // Nestled seamlessly tangent to the cushion jaws with zero protruding bulge onto the felt.
    for (const p of POCKETS) {
      // Dark outer stitched leather pocket flange (strictly on the rail-side back arc)
      const backStart = p.isCorner
        ? p.x < 0 && p.y < 0
          ? Math.PI * 0.72
          : p.x > PLAY_W && p.y < 0
          ? Math.PI * 1.22
          : p.x < 0 && p.y > PLAY_H
          ? Math.PI * 0.22
          : -Math.PI * 0.28
        : p.y < 0
        ? Math.PI * 1.0
        : 0;
      const backSpan = p.isCorner ? Math.PI * 1.06 : Math.PI;

      ctx.save();
      ctx.fillStyle = '#181412';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.visualRadius + 5.5, backStart, backStart + backSpan);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.visualRadius + 4.8, backStart + 0.08, backStart + backSpan - 0.08);
      ctx.stroke();

      // Deep dark recessed pocket well
      const well = ctx.createRadialGradient(p.x, p.y, 3, p.x, p.y, p.visualRadius + 1);
      well.addColorStop(0, '#010203');
      well.addColorStop(0.7, '#06080c');
      well.addColorStop(0.92, '#131822');
      well.addColorStop(1, '#1d2430');
      ctx.fillStyle = well;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.visualRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle inner slate rim bevel on the felt-facing opening
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.visualRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  public render(params: {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    balls: BallState[];
    cue: CueRenderState;
    ballInHand: BallInHandOverlay;
    highlightTargetId: number | null;
    calledPocketId: number | null;
    showPocketCallPrompt: boolean;
    particles: VisualFxParticle[];
    timeSec: number;
  }): { scale: number; offsetX: number; offsetY: number } {
    const {
      ctx,
      width,
      height,
      balls,
      cue,
      ballInHand,
      highlightTargetId,
      calledPocketId,
      showPocketCallPrompt,
      particles,
      timeSec,
    } = params;

    ctx.clearRect(0, 0, width, height);

    // 1. Warm Honey-Oak Hardwood Bar Floor Ground (matching our 3D billiards bar!)
    if (!this.floorPattern) {
      this.floorPattern = createFloorPlankPattern(ctx);
    }
    if (this.floorPattern) {
      ctx.fillStyle = this.floorPattern;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#4e331f';
      ctx.fillRect(0, 0, width, height);
    }

    // Overhead warm chandelier floor glow & cozy vignette toward the far bar edges
    const floorGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.18,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    floorGlow.addColorStop(0, 'rgba(255, 232, 185, 0.14)');
    floorGlow.addColorStop(0.55, 'rgba(18, 10, 5, 0.12)');
    floorGlow.addColorStop(1, 'rgba(10, 6, 4, 0.58)');
    ctx.fillStyle = floorGlow;
    ctx.fillRect(0, 0, width, height);

    // Fit 2D table generously inside full-bleed viewport while showcasing the luxury rug & wood floorboards
    // and keeping corner HUD pills cleanly outside the playing rails!
    const marginX = Math.min(130, width * 0.085);
    const marginY = Math.min(96, height * 0.115);
    const availW = Math.max(200, width - marginX * 2);
    const availH = Math.max(120, height - marginY * 2);
    const scale = Math.min(availW / TOTAL_W, availH / TOTAL_H);
    const offsetX = (width - TOTAL_W * scale) * 0.5;
    const offsetY = (height - TOTAL_H * scale) * 0.5;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // 2. Luxury Art-Deco Woven Area Rug centered beneath the 2D pool table (matching 3D!)
    const rugPadX = 110;
    const rugPadY = 92;
    const rugX = -rugPadX;
    const rugY = -rugPadY;
    const rugW = TOTAL_W + rugPadX * 2;
    const rugH = TOTAL_H + rugPadY * 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#151c27';
    ctx.beginPath();
    ctx.roundRect(rugX, rugY, rugW, rugH, 10);
    ctx.fill();
    ctx.restore();

    // Burgundy & brushed-gold Art-Deco geometric rug border trim
    ctx.save();
    ctx.strokeStyle = '#6e5026';
    ctx.lineWidth = 8;
    ctx.strokeRect(rugX + 12, rugY + 12, rugW - 24, rugH - 24);
    ctx.strokeStyle = '#3c2026';
    ctx.lineWidth = 22;
    ctx.strokeRect(rugX + 30, rugY + 30, rugW - 60, rugH - 60);
    ctx.strokeStyle = '#b08a42';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(rugX + 20, rugY + 20, rugW - 40, rugH - 40);
    ctx.strokeRect(rugX + 41, rugY + 41, rugW - 82, rugH - 82);
    ctx.restore();

    ctx.drawImage(this.tableCanvas, 0, 0, TOTAL_W, TOTAL_H);

    ctx.save();
    ctx.translate(RAIL_FRAME_PAD, RAIL_FRAME_PAD);

    // Ball-in-Hand legal placement area
    if (ballInHand.active) {
      const zoneW = ballInHand.behindHeadString ? HEAD_STRING_X : PLAY_W;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.fillRect(2, 2, zoneW - 4, PLAY_H - 4);
      ctx.strokeRect(2, 2, zoneW - 4, PLAY_H - 4);
      ctx.restore();
    }

    // 8-Ball called pocket highlight rings
    if (showPocketCallPrompt || calledPocketId !== null) {
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5.2);
      for (const p of POCKETS) {
        const isCalled = calledPocketId === p.id;
        if (!isCalled && !showPocketCallPrompt) continue;
        ctx.save();
        ctx.strokeStyle = isCalled
          ? `rgba(250, 204, 21, ${0.75 + pulse * 0.25})`
          : `rgba(248, 250, 252, ${0.32 + pulse * 0.24})`;
        ctx.lineWidth = isCalled ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.visualRadius + (isCalled ? 4 : 2), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9-Ball lowest target indicator halo
    if (highlightTargetId !== null) {
      const tb = balls.find((b) => b.id === highlightTargetId && !b.pocketed && !b.dropping);
      if (tb) {
        const pulse = 0.55 + 0.45 * Math.sin(timeSec * 4.5);
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.48 + pulse * 0.44})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(tb.x, tb.y, BALL_R + 4 + pulse * 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Ghost-ball aiming prediction line
    if (cue.visible && cue.aimGuide && cue.aimGuideLevel !== 'none' && cue.opacity > 0.2) {
      const cueBall = balls.find((b) => b.id === 0);
      if (cueBall && !cueBall.pocketed && !cueBall.dropping) {
        ctx.save();
        ctx.globalAlpha = cue.opacity;
        this.drawAimGuide(ctx, cueBall, cue.aimGuide, cue.aimGuideLevel);
        ctx.restore();
      }
    }

    // Dropping balls clipped smoothly inside their recessed pocket well & darkened into shadow!
    for (const b of balls) {
      if (b.dropping && !b.pocketed) {
        this.drawDroppingBall(ctx, b);
      }
    }

    // Active table balls (3D ray-traced sprites!)
    for (const b of balls) {
      if (!b.pocketed && !b.dropping) {
        this.drawActiveBall(ctx, b);
      }
    }

    // Subtle chalk puffs & impact micro-rings
    this.drawFxParticles(ctx, particles);

    // Ball-in-Hand live placement ring OR subtle break-shot draggable cue ball hint
    if (ballInHand.active) {
      ctx.save();
      ctx.strokeStyle = ballInHand.valid ? '#34d399' : '#fb7185';
      ctx.fillStyle = ballInHand.valid
        ? 'rgba(16, 185, 129, 0.16)'
        : 'rgba(244, 63, 94, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ballInHand.previewX, ballInHand.previewY, BALL_R + 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (ballInHand.breakMoveHint) {
      const cueBall = balls.find((b) => b.id === 0);
      if (cueBall && !cueBall.pocketed && !cueBall.dropping) {
        const pulse = 0.55 + 0.45 * Math.sin(timeSec * 4.2);
        ctx.save();
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + pulse * 0.45})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(cueBall.x, cueBall.y, BALL_R + 6 + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Handcrafted billiard cue stick with smooth stroke & fade-out
    if (cue.visible && cue.opacity > 0.01 && !ballInHand.active) {
      const cueBall = balls.find((b) => b.id === 0);
      if (cueBall && !cueBall.pocketed && !cueBall.dropping) {
        this.drawCueStick(
          ctx,
          cueBall,
          cue.angle,
          cue.pullPower,
          cue.strokeOffsetPx,
          cue.opacity,
        );
      }
    }

    ctx.restore();
    ctx.restore();

    return { scale, offsetX, offsetY };
  }

  private drawActiveBall(ctx: CanvasRenderingContext2D, ball: BallState): void {
    const sprite = this.updateBallSprite(ball);
    const drawSize = (BALL_R / SPHERE_RADIUS_PX) * SPRITE_SIZE;

    // 1. Overhead billiard chandelier directional shadow + contact ambient occlusion
    const lampX = ball.x < PLAY_W * 0.5 ? PLAY_W * 0.31 : PLAY_W * 0.69;
    const lampY = PLAY_H * 0.5;
    const sx = (ball.x - lampX) * 0.02 + 2.2;
    const sy = (ball.y - lampY) * 0.02 + 3.6;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(ball.x + sx, ball.y + sy, BALL_R * 1.05, BALL_R * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.arc(ball.x + 0.7, ball.y + 1.3, BALL_R * 0.94, 0, Math.PI * 2);
    ctx.fill();

    // 2. Blit crisp 3D ray-traced sphere sprite
    ctx.drawImage(
      sprite.canvas,
      ball.x - drawSize * 0.5,
      ball.y - drawSize * 0.5,
      drawSize,
      drawSize,
    );
  }

  private drawDroppingBall(ctx: CanvasRenderingContext2D, ball: BallState): void {
    const sprite = this.updateBallSprite(ball);
    const t = clamp(ball.dropProgress, 0, 1);
    // Smooth gravity ease-in shrink as the ball falls down into the dark pocket cup
    const ease = t * t;
    const scale = Math.max(0.32, 1 - ease * 0.65);
    const alpha = Math.max(0, 1 - Math.pow(t, 2.2));
    const drawSize = (BALL_R / SPHERE_RADIUS_PX) * SPRITE_SIZE * scale;

    ctx.save();
    if (ball.dropPocketIndex !== null) {
      const p = POCKETS[ball.dropPocketIndex];
      // Clip cleanly inside the pocket well + immediate mouth so ball disappears under the rail!
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.visualRadius + 16 * (1 - t), 0, Math.PI * 2);
      ctx.clip();
    }

    ctx.globalAlpha = alpha;
    ctx.drawImage(
      sprite.canvas,
      ball.x - drawSize * 0.5,
      ball.y - drawSize * 0.5,
      drawSize,
      drawSize,
    );

    // Progressive pocket shadow darkening as ball sinks down into the cup
    ctx.fillStyle = `rgba(2, 4, 8, ${ease * 0.85})`;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawFxParticles(ctx: CanvasRenderingContext2D, particles: VisualFxParticle[]): void {
    for (const p of particles) {
      const t = 1 - p.life / p.maxLife;
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = alpha * 0.6;
        ctx.lineWidth = 2 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + t * 18, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.55;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + t * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawAimGuide(
    ctx: CanvasRenderingContext2D,
    cueBall: BallState,
    guide: AimPrediction,
    level: AimGuideLevel,
  ): void {
    const isFoul = guide.isIllegalTarget;
    const isPot = guide.aimedPocketId !== null && !isFoul;
    const lineColor = isFoul
      ? 'rgba(251, 113, 133, 0.88)'
      : isPot
      ? 'rgba(52, 211, 153, 0.94)'
      : 'rgba(248, 250, 252, 0.82)';

    ctx.save();
    ctx.lineCap = 'round';

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.9;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(cueBall.x, cueBall.y);
    ctx.lineTo(guide.impactX, guide.impactY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.fillStyle = isFoul ? 'rgba(244, 63, 94, 0.16)' : 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(guide.impactX, guide.impactY, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isFoul) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(guide.impactX - 6, guide.impactY - 6);
      ctx.lineTo(guide.impactX + 6, guide.impactY + 6);
      ctx.moveTo(guide.impactX + 6, guide.impactY - 6);
      ctx.lineTo(guide.impactX - 6, guide.impactY + 6);
      ctx.stroke();
    }

    if (
      guide.hitType === 'ball' &&
      guide.objectStartX !== null &&
      guide.objectStartY !== null &&
      guide.objectEndX !== null &&
      guide.objectEndY !== null &&
      guide.targetBallId !== null &&
      !isFoul
    ) {
      const maxLen = level === 'short' ? 125 : 600;
      const sx = guide.objectStartX;
      const sy = guide.objectStartY;
      const ox = guide.objectEndX;
      const oy = guide.objectEndY;
      const dx = ox - sx;
      const dy = oy - sy;
      const totalD = Math.hypot(dx, dy);
      if (totalD > 1) {
        const drawD = Math.min(totalD, maxLen);
        const endX = sx + (dx / totalD) * drawD;
        const endY = sy + (dy / totalD) * drawD;

        ctx.strokeStyle = isPot
          ? 'rgba(52, 211, 153, 0.96)'
          : 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = isPot ? 2.6 : 2.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        // Object ball post-rail bank bounce (reflects Gear-Effect spin transfer off rails!)
        if (
          level !== 'short' &&
          guide.objectBounceEndX !== null &&
          guide.objectBounceEndY !== null &&
          drawD >= totalD - 0.5
        ) {
          ctx.strokeStyle = guide.hasSpinEffect
            ? 'rgba(253, 224, 71, 0.78)'
            : 'rgba(255, 255, 255, 0.58)';
          ctx.lineWidth = 1.9;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(endX, endY);
          ctx.lineTo(guide.objectBounceEndX, guide.objectBounceEndY);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (isPot && guide.aimedPocketId !== null) {
          const p = POCKETS[guide.aimedPocketId];
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.visualRadius + 1, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    if (guide.cuePath.length >= 2 && !isFoul) {
      const pts = guide.cuePath;
      const spinTint = guide.hasSpinEffect
        ? 'rgba(34, 211, 238, 0.96)'
        : 'rgba(125, 211, 252, 0.76)';

      // Subtle dark contrast backing so straight Follow/Draw stays unmistakable over white aim lines
      ctx.strokeStyle = 'rgba(6, 13, 22, 0.52)';
      ctx.lineWidth = 4.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();

      ctx.strokeStyle = spinTint;
      ctx.lineWidth = guide.hasSpinEffect ? 2.4 : 1.9;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();

      // Crisp directional arrowhead at tip of cue-ball path (shows Follow/Draw/English clearly!)
      const endPt = pts[pts.length - 1];
      const prevPt = pts[pts.length - 2];
      const adx = endPt.x - prevPt.x;
      const ady = endPt.y - prevPt.y;
      const aLen = Math.hypot(adx, ady);
      if (aLen > 2) {
        const ang = Math.atan2(ady, adx);
        const headLen = guide.hasSpinEffect ? 9.5 : 7.5;
        ctx.fillStyle = spinTint;
        ctx.beginPath();
        ctx.moveTo(endPt.x + Math.cos(ang) * 2.5, endPt.y + Math.sin(ang) * 2.5);
        ctx.lineTo(
          endPt.x - Math.cos(ang - 0.46) * headLen,
          endPt.y - Math.sin(ang - 0.46) * headLen,
        );
        ctx.lineTo(
          endPt.x - Math.cos(ang + 0.46) * headLen,
          endPt.y - Math.sin(ang + 0.46) * headLen,
        );
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawCueStick(
    ctx: CanvasRenderingContext2D,
    cueBall: BallState,
    angle: number,
    pullPower: number,
    strokeOffsetPx: number,
    opacity: number,
  ): void {
    const tipDist = BALL_R + 7 + pullPower * 98 + strokeOffsetPx;
    const cueLen = 365;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(cueBall.x, cueBall.y);
    ctx.rotate(angle + Math.PI);

    // Soft cast shadow on felt
    ctx.save();
    ctx.translate(4, 9);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.moveTo(tipDist, -2.5);
    ctx.lineTo(tipDist + cueLen, -6.5);
    ctx.lineTo(tipDist + cueLen, 6.5);
    ctx.lineTo(tipDist, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const skin = this.cueSkin;

    // Master chalk tip
    ctx.fillStyle = skin.tipHex;
    ctx.beginPath();
    ctx.roundRect(tipDist, -2.5, 5, 5, 1.5);
    ctx.fill();

    // Ivory ferrule
    ctx.fillStyle = skin.ferruleHex;
    ctx.fillRect(tipDist + 4.5, -2.7, 9, 5.4);

    // Tapered custom shaft
    const shaftLen = 175;
    const shaftGrad = ctx.createLinearGradient(0, -5, 0, 5);
    shaftGrad.addColorStop(0, skin.shaftMid);
    shaftGrad.addColorStop(0.42, skin.shaftLight);
    shaftGrad.addColorStop(1, skin.shaftDark);
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(tipDist + 13.5, -2.7);
    ctx.lineTo(tipDist + 13.5 + shaftLen, -4.6);
    ctx.lineTo(tipDist + 13.5 + shaftLen, 4.6);
    ctx.lineTo(tipDist + 13.5, 2.7);
    ctx.closePath();
    ctx.fill();

    // Metallic joint collar
    const jointX = tipDist + 13.5 + shaftLen;
    ctx.fillStyle = skin.jointHex;
    ctx.fillRect(jointX, -4.8, 9, 9.6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(jointX + 3, -4.8, 3, 9.6);

    // Custom butt + inlaid points + leather grip wrap
    const buttX = jointX + 9;
    const buttLen = cueLen - 13.5 - shaftLen - 9;
    const buttGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
    buttGrad.addColorStop(0, skin.buttSecondary);
    buttGrad.addColorStop(0.4, skin.buttPrimary);
    buttGrad.addColorStop(1, skin.buttSecondary);
    ctx.fillStyle = buttGrad;
    ctx.beginPath();
    ctx.moveTo(buttX, -4.8);
    ctx.lineTo(buttX + buttLen, -6.4);
    ctx.lineTo(buttX + buttLen, 6.4);
    ctx.lineTo(buttX, 4.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = skin.inlayHex;
    ctx.beginPath();
    ctx.moveTo(buttX + 4, -2.4);
    ctx.lineTo(buttX + 42, -0.5);
    ctx.lineTo(buttX + 4, 2.4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(buttX + 48, -5.8, 72, 11.6);

    ctx.fillStyle = skin.capHex;
    ctx.fillRect(buttX + buttLen - 9, -6.3, 5, 12.6);
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.roundRect(buttX + buttLen - 4, -6, 6, 12, 2);
    ctx.fill();

    ctx.restore();
  }
}
