import {
  CENTER_X,
  CENTER_Y,
  CORNER_R,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_HALF_H,
  GOAL_POSTS,
  GOAL_TOP,
  POWERUP_META,
  RAIL_PAD,
  TABLE_H,
  TABLE_W,
} from './table';
import {
  ArenaWorld,
  MalletState,
  ParticleFx,
  PowerUpPickup,
  PuckState,
  RailFlashFx,
  TableTheme,
  Vec2,
} from './types';

export interface CanvasTransform {
  scale: number;
  centerX: number;
  centerY: number;
  rotatedPortrait: boolean;
  flippedForP2: boolean;
}

/**
 * Converts browser client coordinates into canonical horizontal table coordinates (0..TABLE_W, 0..TABLE_H),
 * transparently accounting for portrait rotation AND Online Guest 180° home-side flip!
 */
export function clientToTable(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  xform: CanvasTransform,
): Vec2 {
  const localX = clientX - rect.left - xform.centerX;
  const localY = clientY - rect.top - xform.centerY;

  let totalAngle = 0;
  if (xform.rotatedPortrait) totalAngle -= Math.PI / 2;
  if (xform.flippedForP2) totalAngle += Math.PI;

  // Inverse rotation (-totalAngle)
  const cosA = Math.cos(-totalAngle);
  const sinA = Math.sin(-totalAngle);
  const rx = (localX * cosA - localY * sinA) / Math.max(1e-5, xform.scale);
  const ry = (localX * sinA + localY * cosA) / Math.max(1e-5, xform.scale);

  return {
    x: rx + CENTER_X,
    y: ry + CENTER_Y,
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export class AirHockeyRenderer {
  private theme: TableTheme;
  private tableCache: HTMLCanvasElement | null = null;
  private cacheThemeId: string | null = null;

  constructor(theme: TableTheme) {
    this.theme = theme;
  }

  public setTheme(theme: TableTheme): void {
    this.theme = theme;
    if (this.cacheThemeId !== theme.id) {
      this.tableCache = null;
    }
  }

  private ensureTableCache(): HTMLCanvasElement {
    if (this.tableCache && this.cacheThemeId === this.theme.id) {
      return this.tableCache;
    }

    const pad = RAIL_PAD + 28;
    const totalW = TABLE_W + pad * 2;
    const totalH = TABLE_H + pad * 2;
    const off = document.createElement('canvas');
    off.width = totalW;
    off.height = totalH;
    const ctx = off.getContext('2d')!;
    const t = this.theme;

    ctx.save();
    ctx.translate(pad, pad);

    // 1. Deep outer ambient table drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    roundedRectPath(
      ctx,
      -RAIL_PAD,
      -RAIL_PAD,
      TABLE_W + RAIL_PAD * 2,
      TABLE_H + RAIL_PAD * 2,
      CORNER_R + RAIL_PAD * 0.72,
    );
    ctx.fillStyle = t.railOuter;
    ctx.fill();
    ctx.restore();

    // 2. Outer metallic cabinet frame with brushed bevel gradient
    const frameGrad = ctx.createLinearGradient(0, -RAIL_PAD, 0, TABLE_H + RAIL_PAD);
    frameGrad.addColorStop(0, t.railInner);
    frameGrad.addColorStop(0.5, t.railOuter);
    frameGrad.addColorStop(1, '#090d16');
    roundedRectPath(
      ctx,
      -RAIL_PAD,
      -RAIL_PAD,
      TABLE_W + RAIL_PAD * 2,
      TABLE_H + RAIL_PAD * 2,
      CORNER_R + RAIL_PAD * 0.72,
    );
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = t.railTrim;
    ctx.stroke();

    // Inner bumper lip border
    roundedRectPath(ctx, -6, -6, TABLE_W + 12, TABLE_H + 12, CORNER_R + 6);
    ctx.fillStyle = '#070b14';
    ctx.fill();

    // 3. Recessed Goal Slots (Left & Right)
    const drawGoalPocket = (isLeft: boolean) => {
      const gx = isLeft ? -GOAL_DEPTH + 4 : TABLE_W - 4;
      const gColor = isLeft ? t.p1Color : t.p2Color;
      ctx.save();
      roundedRectPath(ctx, gx, GOAL_TOP - 4, GOAL_DEPTH, GOAL_HALF_H * 2 + 8, 12);
      ctx.fillStyle = '#03060c';
      ctx.fill();
      ctx.strokeStyle = gColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Inner LED glow strip inside back of goal pocket
      const barX = isLeft ? -GOAL_DEPTH + 9 : TABLE_W + GOAL_DEPTH - 13;
      ctx.fillStyle = gColor;
      ctx.shadowColor = gColor;
      ctx.shadowBlur = 14;
      ctx.fillRect(barX, GOAL_TOP + 10, 4, GOAL_HALF_H * 2 - 20);
      ctx.restore();
    };
    drawGoalPocket(true);
    drawGoalPocket(false);

    // 4. Air-Cushion Rink Playing Surface (clipped to rounded inner corners)
    ctx.save();
    roundedRectPath(ctx, 0, 0, TABLE_W, TABLE_H, CORNER_R);
    ctx.clip();

    const surfGrad = ctx.createRadialGradient(
      CENTER_X,
      CENTER_Y,
      40,
      CENTER_X,
      CENTER_Y,
      TABLE_W * 0.65,
    );
    surfGrad.addColorStop(0, t.surfaceCenter);
    surfGrad.addColorStop(1, t.surfaceEdge);
    ctx.fillStyle = surfGrad;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);

    // Subtle colored half-court glow near each goal
    const leftGoalGlow = ctx.createRadialGradient(0, CENTER_Y, 10, 0, CENTER_Y, 240);
    leftGoalGlow.addColorStop(0, `${t.p1Color}26`);
    leftGoalGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = leftGoalGlow;
    ctx.fillRect(0, 0, 260, TABLE_H);

    const rightGoalGlow = ctx.createRadialGradient(TABLE_W, CENTER_Y, 10, TABLE_W, CENTER_Y, 240);
    rightGoalGlow.addColorStop(0, `${t.p2Color}26`);
    rightGoalGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = rightGoalGlow;
    ctx.fillRect(TABLE_W - 260, 0, 260, TABLE_H);

    // Authentic micro air-vent perforation grid across the rink surface!
    ctx.fillStyle = t.ventDotColor;
    const step = 28;
    for (let x = 22; x < TABLE_W - 14; x += step) {
      for (let y = 20; y < TABLE_H - 14; y += step) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    // Rink Lines: Attack Blue Lines, Center Red/Primary Line, Center Face-Off Ring, Creases
    ctx.lineWidth = 4;
    ctx.strokeStyle = t.lineSecondary;
    for (const bx of [TABLE_W * 0.31, TABLE_W * 0.69]) {
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, TABLE_H);
      ctx.stroke();
    }

    // Center dividing line
    ctx.lineWidth = 5;
    ctx.strokeStyle = t.linePrimary;
    ctx.beginPath();
    ctx.moveTo(CENTER_X, 0);
    ctx.lineTo(CENTER_X, TABLE_H);
    ctx.stroke();

    // Center face-off circle + inner ring + center dot
    ctx.lineWidth = 4;
    ctx.strokeStyle = t.linePrimary;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 88, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = t.lineSecondary;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 64, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = t.linePrimary;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 9, 0, Math.PI * 2);
    ctx.fill();

    // 4 Corner Face-Off Circles & Dots
    const faceOffDots = [
      { x: 205, y: 145 },
      { x: 205, y: TABLE_H - 145 },
      { x: TABLE_W - 205, y: 145 },
      { x: TABLE_W - 205, y: TABLE_H - 145 },
    ];
    for (const dot of faceOffDots) {
      ctx.strokeStyle = t.lineSecondary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = t.linePrimary;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Goal Crease Semicircles (Left & Right)
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = t.p1Color;
    ctx.fillStyle = `${t.p1Color}14`;
    ctx.beginPath();
    ctx.arc(0, CENTER_Y, GOAL_HALF_H + 14, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = t.p2Color;
    ctx.fillStyle = `${t.p2Color}14`;
    ctx.beginPath();
    ctx.arc(TABLE_W, CENTER_Y, GOAL_HALF_H + 14, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();
    ctx.stroke();

    // Subtle recessed inner wall shadow along the rink edge
    roundedRectPath(ctx, 0, 0, TABLE_W, TABLE_H, CORNER_R);
    ctx.lineWidth = 10;
    ctx.strokeStyle = t.isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.45)';
    ctx.stroke();

    ctx.restore();

    // 5. Crisp Glowing Inner Rim Accent + Iron Goal Posts
    ctx.save();
    roundedRectPath(ctx, 0, 0, TABLE_W, TABLE_H, CORNER_R);
    ctx.lineWidth = 3;
    ctx.strokeStyle = t.railTrim;
    ctx.stroke();

    // Open the goal mouth visually over the rim stroke
    ctx.fillStyle = '#03060c';
    ctx.fillRect(-10, GOAL_TOP + 2, 12, GOAL_HALF_H * 2 - 4);
    ctx.fillRect(TABLE_W - 2, GOAL_TOP + 2, 12, GOAL_HALF_H * 2 - 4);

    // Brushed metallic Goal Posts
    for (const post of GOAL_POSTS) {
      const isLeft = post.x < CENTER_X;
      ctx.beginPath();
      ctx.arc(post.x, post.y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = isLeft ? t.p1Color : t.p2Color;
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();

    this.tableCache = off;
    this.cacheThemeId = this.theme.id;
    return off;
  }

  public render(params: {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    world: ArenaWorld;
    particles: ParticleFx[];
    railFlashes: RailFlashFx[];
    shakeX: number;
    shakeY: number;
    flippedForP2: boolean;
    timeSec: number;
    overlayBigText: string | null;
    overlaySubText: string | null;
    overlayAccent: string;
  }): CanvasTransform {
    const {
      ctx,
      width,
      height,
      world,
      particles,
      railFlashes,
      shakeX,
      shakeY,
      flippedForP2,
      timeSec,
      overlayBigText,
      overlaySubText,
      overlayAccent,
    } = params;

    const t = this.theme;
    ctx.clearRect(0, 0, width, height);

    const pad = RAIL_PAD + 28;
    const fullW = TABLE_W + pad * 2;
    const fullH = TABLE_H + pad * 2;

    // Auto-rotate 90° on portrait mobile so Player 1 defends BOTTOM and opponent defends TOP!
    const rotatedPortrait = height > width * 1.06;
    const fitW = rotatedPortrait ? fullH : fullW;
    const fitH = rotatedPortrait ? fullW : fullH;
    const scale = Math.min((width - 12) / fitW, (height - 12) / fitH);

    const centerX = width * 0.5;
    const centerY = height * 0.5;

    ctx.save();
    ctx.translate(centerX + shakeX, centerY + shakeY);
    if (rotatedPortrait) ctx.rotate(-Math.PI / 2);
    if (flippedForP2) ctx.rotate(Math.PI);
    ctx.scale(scale, scale);
    ctx.translate(-CENTER_X, -CENTER_Y);

    // 1. Cached crisp table rink
    const cache = this.ensureTableCache();
    ctx.drawImage(cache, -pad, -pad);

    // 2. Active Goal Shields (glowing energy force-field bars)
    for (const m of world.mallets) {
      if (m.shieldHits <= 0) continue;
      const gx = m.side === 1 ? 3 : TABLE_W - 3;
      const pulse = 0.72 + Math.sin(timeSec * 8) * 0.28;
      ctx.save();
      ctx.strokeStyle = '#10b981';
      ctx.shadowColor = '#34d399';
      ctx.shadowBlur = 18 * pulse;
      ctx.lineWidth = 6 + m.shieldHits * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, GOAL_TOP + 6);
      ctx.lineTo(gx, GOAL_BOTTOM - 6);
      ctx.stroke();

      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, GOAL_TOP + 8);
      ctx.lineTo(gx, GOAL_BOTTOM - 8);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Impact Rail Flashes
    for (const rf of railFlashes) {
      const a = Math.max(0, rf.life / rf.maxLife);
      ctx.save();
      const grad = ctx.createRadialGradient(rf.x, rf.y, 2, rf.x, rf.y, 46);
      grad.addColorStop(0, rf.color);
      grad.addColorStop(1, 'transparent');
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rf.x, rf.y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Arcade Power-Up Pickups
    for (const pu of world.pickups) {
      this.drawPowerUp(ctx, pu, timeSec, rotatedPortrait, flippedForP2);
    }

    // 5. Pucks (motion trails + 3D shaded acrylic pucks)
    for (const puck of world.pucks) {
      this.drawPuck(ctx, puck, t, timeSec);
    }

    // 6. Mallets (3D beveled strikers with active buff auras)
    this.drawMallet(ctx, world.mallets[0], t.p1Color, t.p1Glow, timeSec);
    this.drawMallet(ctx, world.mallets[1], t.p2Color, t.p2Glow, timeSec);

    // 7. Sparks, Impact Shockwave Rings & Goal Confetti
    for (const pt of particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.kind === 'ring') {
        const progress = 1 - alpha;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.2, 4 * alpha);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius + progress * 44, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = pt.kind === 'spark' ? 10 : 4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    // 8. Upright Screen-Space Center Overlay (Countdown / GOAL! / Ready)
    if (overlayBigText) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const bigSize = Math.max(30, Math.min(72, width * 0.085));
      ctx.font = `900 ${bigSize}px Outfit, system-ui, sans-serif`;
      ctx.shadowColor = overlayAccent;
      ctx.shadowBlur = 28;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(overlayBigText, centerX, centerY - (overlaySubText ? 14 : 0));

      if (overlaySubText) {
        const subSize = Math.max(13, Math.min(20, width * 0.025));
        ctx.shadowBlur = 10;
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.font = `700 ${subSize}px 'JetBrains Mono', monospace`;
        ctx.fillStyle = overlayAccent;
        ctx.fillText(overlaySubText, centerX, centerY + bigSize * 0.52);
      }
      ctx.restore();
    }

    return {
      scale,
      centerX,
      centerY,
      rotatedPortrait,
      flippedForP2,
    };
  }

  private drawPowerUp(
    ctx: CanvasRenderingContext2D,
    pu: PowerUpPickup,
    timeSec: number,
    rotatedPortrait: boolean,
    flippedForP2: boolean,
  ): void {
    const meta = POWERUP_META[pu.kind];
    const pulse = 1 + Math.sin(timeSec * 6 + pu.id) * 0.08;
    const lifeRatio = Math.max(0, pu.life / pu.maxLife);
    const fade = pu.life < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 12)) : 1;

    ctx.save();
    ctx.translate(pu.x, pu.y);
    ctx.globalAlpha = fade;

    // Glowing orb aura
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = `${meta.color}28`;
    ctx.beginPath();
    ctx.arc(0, 0, pu.radius * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Countdown arc ring
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, pu.radius * pulse, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeRatio);
    ctx.stroke();

    // Keep text upright regardless of portrait/guest table rotation
    if (flippedForP2) ctx.rotate(-Math.PI);
    if (rotatedPortrait) ctx.rotate(Math.PI / 2);

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 9.5px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.short, 0, 0.5);
    ctx.restore();
  }

  private drawPuck(
    ctx: CanvasRenderingContext2D,
    puck: PuckState,
    t: TableTheme,
    timeSec: number,
  ): void {
    const spd = Math.hypot(puck.vx, puck.vy);
    const isHot = puck.turboTimer > 0 || spd > 1250;
    const trailColor = puck.turboTimer > 0 ? '#f59e0b' : isHot ? '#fb7185' : t.puckGlow;

    // Speed-reactive ribbon trail
    if (puck.trail.length >= 2) {
      for (let i = puck.trail.length - 1; i >= 0; i -= 1) {
        const pt = puck.trail[i];
        const frac = 1 - i / puck.trail.length;
        ctx.save();
        ctx.globalAlpha = frac * (isHot ? 0.36 : 0.24);
        ctx.fillStyle = trailColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, puck.radius * (0.42 + 0.52 * frac), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(puck.x, puck.y);

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, puck.radius * 1.02, puck.radius * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing outer puck rim
    ctx.shadowColor = trailColor;
    ctx.shadowBlur = isHot ? 20 : 11;
    ctx.fillStyle = puck.turboTimer > 0 ? '#fef3c7' : t.puckFill;
    ctx.beginPath();
    ctx.arc(0, 0, puck.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = puck.turboTimer > 0 ? '#f59e0b' : t.puckRim;
    ctx.stroke();

    // Inner recessed puck ring & subtle spin indicator marks
    ctx.rotate(puck.angle + (puck.turboTimer > 0 ? timeSec * 10 : 0));
    ctx.strokeStyle = t.isLight ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, puck.radius * 0.58, 0, Math.PI * 2);
    ctx.stroke();

    // Specular highlight dot showing live slice spin rotation
    ctx.fillStyle = puck.turboTimer > 0 ? '#f59e0b' : t.puckRim;
    ctx.beginPath();
    ctx.arc(puck.radius * 0.38, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawMallet(
    ctx: CanvasRenderingContext2D,
    m: MalletState,
    baseColor: string,
    glowColor: string,
    timeSec: number,
  ): void {
    ctx.save();
    ctx.translate(m.x, m.y);

    // Wide Striker or Cryo Freeze status aura
    if (m.wideTimer > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 6, timeSec * 2, timeSec * 2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (m.freezeTimer > 0) {
      ctx.strokeStyle = '#a5b4fc';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Soft elevated drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(3, 6, m.radius * 1.04, m.radius * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer metallic/acrylic mallet shell
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 14 + m.hitFlash * 16;
    const outerGrad = ctx.createRadialGradient(-m.radius * 0.25, -m.radius * 0.25, 4, 0, 0, m.radius);
    outerGrad.addColorStop(0, glowColor);
    outerGrad.addColorStop(0.65, baseColor);
    outerGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Bright bumper edge rim
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = m.hitFlash > 0.2 ? '#ffffff' : 'rgba(255, 255, 255, 0.62)';
    ctx.stroke();

    // Recessed inner dish
    ctx.fillStyle = 'rgba(7, 11, 20, 0.46)';
    ctx.beginPath();
    ctx.arc(0, 0, m.radius * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.stroke();

    // Raised ergonomic center grip knob
    const knobR = m.radius * 0.36;
    const knobGrad = ctx.createRadialGradient(-knobR * 0.3, -knobR * 0.3, 1, 0, 0, knobR);
    knobGrad.addColorStop(0, '#ffffff');
    knobGrad.addColorStop(0.45, glowColor);
    knobGrad.addColorStop(1, baseColor);
    ctx.fillStyle = knobGrad;
    ctx.beginPath();
    ctx.arc(0, 0, knobR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
