import * as THREE from 'three';
import { BALL_COLORS } from './table';
import { TableTheme } from './types';

export interface WoodPbrMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates an HD 1024x512 equirectangular texture for any pool ball
 * (0 = Aramith Pro-Cup cue ball with 6 crimson spin dots; 1..8 = solids; 9..15 = stripes).
 */
export function createBallTexture(id: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const meta = BALL_COLORS[id];

  // Rich ivory phenolic base or saturated solid pigment
  ctx.fillStyle = id === 0 || meta.stripe ? '#f7f3e6' : meta.color;
  ctx.fillRect(0, 0, w, h);

  // Subtle phenolic depth variation along latitude so solid balls look organically cast
  if (id !== 0 && !meta.stripe) {
    const latGrad = ctx.createLinearGradient(0, 0, 0, h);
    latGrad.addColorStop(0, 'rgba(0,0,0,0.1)');
    latGrad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    latGrad.addColorStop(1, 'rgba(0,0,0,0.1)');
    ctx.fillStyle = latGrad;
    ctx.fillRect(0, 0, w, h);
  }

  if (id === 0) {
    // Authentic Aramith Pro-Cup cue ball: 6 crimson spin dots on +-X, +-Y, +-Z
    ctx.fillStyle = '#c81e30';
    for (const uFrac of [0, 0.25, 0.5, 0.75, 1.0]) {
      ctx.beginPath();
      ctx.arc(uFrac * w, h * 0.5, 21, 0, Math.PI * 2);
      ctx.fill();
    }
    // North & South pole crimson dots
    ctx.fillRect(0, 0, w, 25);
    ctx.fillRect(0, h - 25, w, 25);
  } else {
    if (meta.stripe) {
      const bandTop = h * 0.235;
      const bandH = h * 0.53;
      ctx.fillStyle = meta.color;
      ctx.fillRect(0, bandTop, w, bandH);

      // Subtle glossy phenolic edge bevel
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, bandTop, w, 3);
      ctx.fillRect(0, bandTop + bandH - 3, w, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(0, bandTop + 3, w, 2);
      ctx.fillRect(0, bandTop + bandH - 5, w, 2);
    }

    // Two opposite crisp white number medallions along equator
    for (const uFrac of [0.25, 0.75]) {
      const cx = w * uFrac;
      const cy = h * 0.5;
      const r = 68;

      ctx.fillStyle = '#fcfaf2';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Delicate inner championship ring
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#0d1321';
      ctx.font = '800 74px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.label, cx, cy + 4);

      // Underline 6 and 9
      if (id === 6 || id === 9) {
        ctx.fillRect(cx - 24, cy + 38, 48, 7);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an HD 2048x1024 Simonis worsted wool billiard cloth texture with soft
 * overhead light-pool falloff, woven fibers, head string, head spot, and foot spot.
 */
export function createFeltClothTexture(theme: TableTheme): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich radial tonal vignette mimicking overhead 3-lamp pool table falloff
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 90, w * 0.5, h * 0.5, w * 0.62);
  grad.addColorStop(0, theme.feltCenter);
  grad.addColorStop(0.55, theme.feltMid);
  grad.addColorStop(1, theme.feltEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient shadow darkening near the four cushion skirts
  const edgeShade = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
  };
  edgeShade(0, 0, 0, 56);
  ctx.fillRect(0, 0, w, 56);
  edgeShade(0, h, 0, h - 56);
  ctx.fillRect(0, h - 56, w, 56);
  edgeShade(0, 0, 56, 0);
  ctx.fillRect(0, 0, 56, h);
  edgeShade(w, 0, w - 56, 0);
  ctx.fillRect(w - 56, 0, 56, h);

  // Fine directional worsted wool nap + subtle chalk break-line wear
  let seed = 4291;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 65000; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(x, y, 3, 2);
  }

  // Faint authentic diagonal wool twill lines
  ctx.strokeStyle = 'rgba(255,255,255,0.014)';
  ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }

  // Head-string baulk line (x = 25% of slate)
  ctx.strokeStyle = theme.lineColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, 0);
  ctx.lineTo(w * 0.25, h);
  ctx.stroke();

  // Head spot
  ctx.fillStyle = theme.lineColor;
  ctx.beginPath();
  ctx.arc(w * 0.25, h * 0.5, 7, 0, Math.PI * 2);
  ctx.fill();

  // Official woven foot spot sticker (x = 75%)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.65)';
  ctx.beginPath();
  ctx.arc(w * 0.75, h * 0.5, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(w * 0.75, h * 0.5, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a subtle worsted wool cloth bump texture so overhead lights catch micro-weave!
 */
export function createFeltBumpTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 9187;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = (seed >>> 24) & 0xff;
      const twill = ((x + y) % 4 === 0 ? 18 : 0) + ((x - y + 512) % 6 === 0 ? -12 : 0);
      const val = Math.max(0, Math.min(255, 118 + (n - 128) * 0.35 + twill));
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 4);
  return tex;
}

/**
 * Generates cohesive PBR color, bump, and roughness maps for hardwood rails or lounge plank floors.
 */
export function createWoodMaps(
  baseHex: string,
  darkHex: string,
  planks = false,
): WoodPbrMaps {
  const w = 512;
  const h = 512;

  const colC = document.createElement('canvas');
  colC.width = w;
  colC.height = h;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bctx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rctx = roughC.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);
  rctx.fillStyle = planks ? '#8a8a8a' : '#585858';
  rctx.fillRect(0, 0, w, h);

  // Flowing organic hardwood cathedral fibers
  for (let i = 0; i < 220; i += 1) {
    const y = (i / 220) * h;
    const wave1 = Math.sin(i * 0.42) * 8;
    const wave2 = Math.cos(i * 0.31) * 7;
    const isDark = i % 3 === 0;

    ctx.strokeStyle = isDark ? darkHex : 'rgba(255,255,255,0.05)';
    ctx.globalAlpha = isDark ? 0.32 : 0.42;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.32, y + wave1, w * 0.68, y - wave2, w, y);
    ctx.stroke();

    bctx.strokeStyle = isDark ? '#585858' : '#a4a4a4';
    bctx.globalAlpha = 0.45;
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.bezierCurveTo(w * 0.32, y + wave1, w * 0.68, y - wave2, w, y);
    bctx.stroke();

    rctx.strokeStyle = isDark ? '#a8a8a8' : '#4a4a4a';
    rctx.globalAlpha = 0.25;
    rctx.lineWidth = 2;
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.bezierCurveTo(w * 0.32, y + wave1, w * 0.68, y - wave2, w, y);
    rctx.stroke();
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;
  rctx.globalAlpha = 1;

  if (planks) {
    const rows = 8;
    const rowH = h / rows;
    for (let r = 0; r < rows; r += 1) {
      const shade = ((r * 37) % 5) - 2;
      ctx.fillStyle = shade >= 0 ? `rgba(255,255,255,${0.015 * shade})` : `rgba(0,0,0,${-0.04 * shade})`;
      ctx.fillRect(0, r * rowH, w, rowH);

      // Grooved plank seams
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.fillRect(0, r * rowH, w, 3);
      bctx.fillStyle = '#181818';
      bctx.fillRect(0, r * rowH, w, 3);
      rctx.fillStyle = '#e8e8e8';
      rctx.fillRect(0, r * rowH, w, 3);

      const jointX = (r * 173 + 90) % w;
      ctx.fillRect(jointX, r * rowH, 3, rowH);
      bctx.fillRect(jointX, r * rowH, 3, rowH);
      rctx.fillRect(jointX, r * rowH, 3, rowH);
    }
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: wrap(colC, true),
    bumpMap: wrap(bumpC, false),
    roughnessMap: wrap(roughC, false),
  };
}

/**
 * Generates a soft dark radial ambient-occlusion contact shadow decal to ground every ball & the table.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.38, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.12)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a vertical alpha-fade texture for soft volumetric chandelier light cones.
 */
export function createLightBeamTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255, 240, 200, 0.28)');
  grad.addColorStop(0.35, 'rgba(255, 236, 190, 0.11)');
  grad.addColorStop(0.8, 'rgba(255, 232, 180, 0.03)');
  grad.addColorStop(1, 'rgba(255, 232, 180, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a luxury Art-Deco woven area rug texture placed beneath the pool table.
 */
export function createLuxuryRugTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#141a24';
  ctx.fillRect(0, 0, w, h);

  // Subtle woven fiber texture
  let seed = 7711;
  for (let i = 0; i < 18000; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = (seed / 4294967296) * w;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = (seed / 4294967296) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 3, 2);
  }

  // Deep burgundy-gold outer Art-Deco geometric border
  ctx.strokeStyle = '#6b4f26';
  ctx.lineWidth = 14;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  ctx.strokeStyle = '#382026';
  ctx.lineWidth = 36;
  ctx.strokeRect(58, 58, w - 116, h - 116);

  ctx.strokeStyle = '#a8833e';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, w - 84, h - 84);
  ctx.strokeRect(74, 74, w - 148, h - 148);

  // Corner Art-Deco diamond medallions
  const drawCornerOrn = (cx: number, cy: number) => {
    ctx.fillStyle = '#8b6830';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx + 14, cy);
    ctx.lineTo(cx, cy + 14);
    ctx.lineTo(cx - 14, cy);
    ctx.closePath();
    ctx.fill();
  };
  drawCornerOrn(58, 58);
  drawCornerOrn(w - 58, 58);
  drawCornerOrn(58, h - 58);
  drawCornerOrn(w - 58, h - 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a custom tournament cue butt wrap texture (ebony, 4 maple veneer points,
 * ivory diamond inlays, brass ringwork, and textured black Irish linen grip).
 */
export function createCueButtTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich ebony forearm
  ctx.fillStyle = '#12161f';
  ctx.fillRect(0, 0, w, h);

  // Top gold & maple ringwork near joint
  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 10, w, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 22, w, 6);

  // 4 sharp inlaid maple/emerald splice points wrapping around the circumference
  for (let i = 0; i < 4; i += 1) {
    const cx = (i + 0.5) * (w / 4);
    // Emerald veneer outline
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.moveTo(cx, 38);
    ctx.lineTo(cx + 42, 240);
    ctx.lineTo(cx - 42, 240);
    ctx.closePath();
    ctx.fill();

    // Inner maple flame point
    ctx.fillStyle = '#e6c38d';
    ctx.beginPath();
    ctx.moveTo(cx, 56);
    ctx.lineTo(cx + 30, 240);
    ctx.lineTo(cx - 30, 240);
    ctx.closePath();
    ctx.fill();

    // Mother-of-pearl diamond inlay inside point
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx, 130);
    ctx.lineTo(cx + 10, 152);
    ctx.lineTo(cx, 174);
    ctx.lineTo(cx - 10, 152);
    ctx.closePath();
    ctx.fill();
  }

  // Textured Irish linen grip wrap across lower half
  ctx.fillStyle = '#1c222e';
  ctx.fillRect(0, 244, w, 210);
  for (let y = 246; y < 452; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, w, 1.5);
  }

  // Bottom butt sleeve brass ringwork & diamond inlays
  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 454, w, 8);
  ctx.fillStyle = '#10141c';
  ctx.fillRect(0, 462, w, 50);
  for (let i = 0; i < 4; i += 1) {
    const cx = (i + 0.5) * (w / 4);
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(cx, 474);
    ctx.lineTo(cx + 9, 487);
    ctx.lineTo(cx, 500);
    ctx.lineTo(cx - 9, 487);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates dark pinstripe textured lounge wall paneling for rich architectural depth.
 */
/**
 * Generates warm architectural cream-sand Venetian plaster for upscale bar upper walls.
 */
export function createLoungeWallTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich warm parchment-sand plaster base
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#78624f');
  baseGrad.addColorStop(0.5, '#8a725c');
  baseGrad.addColorStop(1, '#6a5543');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle organic Venetian plaster trowel mottling
  let seed = 6103;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i += 1) {
    const rx = rand() * w;
    const ry = rand() * h;
    const rad = 18 + rand() * 54;
    const g = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(255,244,225,0.05)' : 'rgba(40,24,14,0.045)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx - rad, ry - rad, rad * 2, rad * 2);
  }

  // Fine stone plaster micro-grain
  for (let i = 0; i < 6000; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,236,0.03)' : 'rgba(25,15,8,0.032)';
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates realistic weathered kiln-fired exposed brick color, bump, and roughness maps (1024x1024).
 */
export function createBrickWallMaps(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const colC = document.createElement('canvas');
  colC.width = w;
  colC.height = h;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bctx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rctx = roughC.getContext('2d')!;

  // Deeply recessed warm aged mortar base
  ctx.fillStyle = '#6f6154';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#181818';
  bctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#f0f0f0';
  rctx.fillRect(0, 0, w, h);

  const rows = 16;
  const cols = 8;
  const rowH = h / rows;
  const colW = w / cols;
  const mortar = 7;

  // Authentic reclaimed loft brick palette (terracotta, burnt sienna, toasted umber, warm ochre)
  const palette = [
    '#8b4432',
    '#9a503a',
    '#793b2c',
    '#a35a40',
    '#6c3528',
    '#924c38',
    '#80402f',
    '#a86448',
    '#5e3127',
  ];
  let seed = 3319;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const bx = c * colW + offset + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      const base = palette[Math.floor(nextRand() * palette.length)];

      // Recessed mortar ambient shadow around each brick
      ctx.fillStyle = 'rgba(20, 12, 8, 0.35)';
      ctx.beginPath();
      ctx.roundRect(bx - 1.5, by + 2, bw + 3, bh + 2, 4);
      ctx.fill();

      // Main brick face with subtle rounded weathered corners
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();

      // Organic horizontal kiln-bake gradient across each brick
      const bGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      bGrad.addColorStop(0, nextRand() > 0.45 ? 'rgba(255,225,190,0.12)' : 'rgba(25,12,8,0.12)');
      bGrad.addColorStop(0.55, 'rgba(0,0,0,0)');
      bGrad.addColorStop(1, 'rgba(18,8,5,0.22)');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();

      // Top light bevel & bottom underside shadow for real 3D relief
      ctx.fillStyle = 'rgba(255, 232, 204, 0.14)';
      ctx.fillRect(bx + 3, by + 1, bw - 6, 3);
      ctx.fillStyle = 'rgba(15, 7, 4, 0.28)';
      ctx.fillRect(bx + 3, by + bh - 4, bw - 6, 4);

      // Matching bump & roughness face
      const bShade = 195 + Math.floor(nextRand() * 48);
      bctx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bctx.beginPath();
      bctx.roundRect(bx + 1, by + 1, bw - 2, bh - 2, 4);
      bctx.fill();

      const rShade = 165 + Math.floor(nextRand() * 55);
      rctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
      rctx.fillRect(bx, by, bw, bh);
    }
  }

  // Natural brick pores & mineral speckle across color + bump
  for (let i = 0; i < 22000; i += 1) {
    const x = nextRand() * w;
    const y = nextRand() * h;
    const light = nextRand() > 0.52;
    ctx.fillStyle = light ? 'rgba(255,236,210,0.045)' : 'rgba(18,8,4,0.065)';
    ctx.fillRect(x, y, 3, 2);
    bctx.fillStyle = light ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    bctx.fillRect(x, y, 2, 2);
  }

  const setup = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5.5, 1.9);
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: setup(colC, true),
    bumpMap: setup(bumpC, false),
    roughnessMap: setup(roughC, false),
  };
}

/**
 * Generates an atmospheric evening twilight city-skyline window view behind black iron bar mullions.
 */
export function createTwilightWindowTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich dusk sky gradient (deep indigo -> violet -> warm sunset amber horizon)
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0f1c36');
  sky.addColorStop(0.45, '#1e2c4a');
  sky.addColorStop(0.76, '#5c3c44');
  sky.addColorStop(1, '#c87c4b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Distant warm horizon glow
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.92, 20, w * 0.5, h * 0.92, w * 0.65);
  glow.addColorStop(0, 'rgba(255, 198, 120, 0.45)');
  glow.addColorStop(1, 'rgba(255, 198, 120, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Layered evening city skyline silhouettes + glowing warm apartment & street bokeh lights
  const buildings = [
    [0, 170, 62],
    [56, 130, 58],
    [108, 190, 66],
    [168, 115, 70],
    [232, 155, 62],
    [288, 95, 76],
    [358, 145, 68],
    [420, 125, 92],
  ];
  let seed = 4127;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const [bx, by, bw] of buildings) {
    ctx.fillStyle = '#121828';
    ctx.fillRect(bx, by, bw, h - by);
    // Warm lit distant building windows
    for (let wy = by + 12; wy < h - 18; wy += 16) {
      for (let wx = bx + 9; wx < bx + bw - 12; wx += 14) {
        if (rand() < 0.48) {
          ctx.fillStyle = rand() > 0.25 ? 'rgba(255, 224, 150, 0.72)' : 'rgba(186, 230, 253, 0.55)';
          ctx.fillRect(wx, wy, 7, 9);
        }
      }
    }
  }

  // Soft warm streetlamp bokeh orbs near lower pane
  for (let i = 0; i < 16; i += 1) {
    const ox = rand() * w;
    const oy = h * 0.72 + rand() * (h * 0.26);
    const r = 8 + rand() * 14;
    const bg = ctx.createRadialGradient(ox, oy, 1, ox, oy, r);
    bg.addColorStop(0, rand() > 0.3 ? 'rgba(255, 205, 115, 0.42)' : 'rgba(251, 113, 133, 0.28)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle diagonal glass reflection sheen
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.01)');
  sheen.addColorStop(1, 'rgba(255, 230, 190, 0.06)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a craft bar chalkboard menu & house tournament board texture.
 */
export function createChalkboardMenuTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181e24';
  ctx.fillRect(0, 0, w, h);

  // Subtle dusty chalk smudge texture
  const smudge = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, 280);
  smudge.addColorStop(0, 'rgba(255,255,255,0.05)');
  smudge.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = smudge;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = '800 30px "Outfit", sans-serif';
  ctx.fillText('HOUSE DRAFTS & COCKTAILS', w * 0.5, 64);

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 82);
  ctx.lineTo(w - 64, 82);
  ctx.stroke();

  const items: [string, string][] = [
    ['GOLDEN BREAK LAGER', '$7'],
    ['SMOKED OLD FASHIONED', '$13'],
    ['EMERALD FELT SOUR', '$12'],
    ['CRAFT AMBER IPA', '$8'],
    ['ESPRESSO MARTINI', '$14'],
  ];
  ctx.font = '600 20px "Outfit", sans-serif';
  items.forEach(([name, price], i) => {
    const y = 128 + i * 42;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(name, 48, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399';
    ctx.fillText(price, w - 48, y);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '700 14px "Outfit", sans-serif';
  ctx.fillText('FRIDAY NIGHT 8-BALL OPEN · WINNER STAYS ON TABLE 1', w * 0.5, h - 38);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an illuminated flat-screen sports-bar TV display mounted behind the bar.
 */
export function createBarTvTexture(channelLabel: string, matchLabel: string): THREE.CanvasTexture {
  const w = 512;
  const h = 288;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0c273d');
  grad.addColorStop(0.55, '#124e40');
  grad.addColorStop(1, '#0c1f30');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stylized broadcast table graphic on TV screen
  ctx.fillStyle = '#146b48';
  ctx.fillRect(88, 66, 336, 152);
  ctx.strokeStyle = '#7a4827';
  ctx.lineWidth = 10;
  ctx.strokeRect(88, 66, 336, 152);

  // Mini broadcast balls on TV screen
  const miniBalls: [number, number, string][] = [
    [170, 142, '#f8fafc'],
    [290, 128, '#f5c518'],
    [322, 152, '#1d4ed8'],
    [352, 134, '#dc2626'],
    [310, 112, '#111318'],
  ];
  for (const [mx, my, col] of miniBalls) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Broadcast live ticker bar
  ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
  ctx.fillRect(0, h - 46, w, 46);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(16, h - 34, 54, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', 43, h - 23);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 16px "Outfit", sans-serif';
  ctx.fillText(matchLabel, 84, h - 23);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 14px "Outfit", sans-serif';
  ctx.fillText(channelLabel, w - 16, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a classic pub bristle dartboard texture for the side bar wall.
 */
export function createDartboardTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  ctx.fillStyle = '#121316';
  ctx.beginPath();
  ctx.arc(c, c, c - 2, 0, Math.PI * 2);
  ctx.fill();

  const slices = 20;
  for (let i = 0; i < slices; i += 1) {
    const a0 = (i / slices) * Math.PI * 2;
    const a1 = ((i + 1) / slices) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#181a1f' : '#efe3c6';
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, c * 0.78, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Outer double ring
    ctx.strokeStyle = i % 2 === 0 ? '#dc2626' : '#16a34a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.74, a0, a1);
    ctx.stroke();

    // Inner triple ring
    ctx.beginPath();
    ctx.arc(c, c, c * 0.45, a0, a1);
    ctx.stroke();
  }

  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(c, c, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(c, c, 6, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a framed vintage billiard club poster / house rules artwork canvas.
 */
export function createClubPosterTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  ballNum: string,
): THREE.CanvasTexture {
  const w = 384;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d131d';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, w - 40, h - 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(30, 30, w - 60, h - 60);

  // Art-Deco sunburst circle
  const g = ctx.createRadialGradient(w * 0.5, h * 0.44, 20, w * 0.5, h * 0.44, 120);
  g.addColorStop(0, accentHex);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.44, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Stylized emblem ball
  ctx.fillStyle = ballNum === '8' ? '#11151d' : '#f5c518';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.44, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#f8f6ee';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.44, 32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0d1321';
  ctx.font = '800 38px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ballNum, w * 0.5, h * 0.44 + 2);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 34px "Outfit", sans-serif';
  ctx.fillText(title, w * 0.5, 96);

  ctx.fillStyle = accentHex;
  ctx.font = '700 18px "Outfit", sans-serif';
  ctx.fillText(subtitle, w * 0.5, h - 86);

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '600 13px "Outfit", sans-serif';
  ctx.fillText('EST. CHAMPIONSHIP ROOM · 9FT TOURNAMENT', w * 0.5, h - 54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


/**
 * Generates crisp vintage craft spirit & beer bottle label textures wrapped onto sculpted glass bottles.
 */
export function createBottleLabelTexture(opts: {
  brand: string;
  sub: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  accentHex: string;
}): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = opts.bgHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle vintage paper grain
  for (let i = 0; i < 160; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect((i * 47) % w, (i * 31) % h, 4, 2);
  }

  // Ornate double-line label border
  ctx.strokeStyle = opts.borderHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Small vintage crest diamond at top center
  ctx.fillStyle = opts.accentHex;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 24);
  ctx.lineTo(w * 0.5 + 11, 35);
  ctx.lineTo(w * 0.5, 46);
  ctx.lineTo(w * 0.5 - 11, 35);
  ctx.closePath();
  ctx.fill();

  // Brand headline + spirit subtitle
  ctx.fillStyle = opts.textHex;
  ctx.font = '800 28px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.brand, w * 0.5, 82);

  ctx.fillStyle = opts.accentHex;
  ctx.fillRect(w * 0.25, 102, w * 0.5, 2);

  ctx.fillStyle = opts.textHex;
  ctx.font = '700 14px "Outfit", sans-serif';
  ctx.fillText(opts.sub, w * 0.5, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
