import * as THREE from 'three';
import { BallSkinDef, WorldThemeDef } from './types';

const skinTextureCache = new Map<string, THREE.CanvasTexture>();
const turfTextureCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();
const wallTextureCache = new Map<string, THREE.CanvasTexture>();
const sandTextureCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();
const waterTextureCache = new Map<string, THREE.CanvasTexture>();
const skyTextureCache = new Map<string, THREE.CanvasTexture>();
const flagTextureCache = new Map<string, THREE.CanvasTexture>();
const cupLinerTextureCache = new Map<string, THREE.CanvasTexture>();
const cupFloorTextureCache = new Map<string, THREE.CanvasTexture>();

export function getBallSkinTexture(skin: BallSkinDef): THREE.CanvasTexture {
  const existing = skinTextureCache.get(skin.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rich radial shading base + glossy micro-dimples
  ctx.fillStyle = skin.baseColor;
  ctx.fillRect(0, 0, 512, 256);

  for (let y = 10; y < 256; y += 16) {
    const offset = ((y / 16) % 2) * 8;
    for (let x = offset; x < 512; x += 16) {
      const grad = ctx.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, 4.4);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.08)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = skin.accentColor;
  ctx.strokeStyle = skin.accentColor;

  if (skin.pattern === 'stripe') {
    ctx.fillRect(0, 108, 512, 40);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 122, 512, 12);
  } else if (skin.pattern === 'rings') {
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.lineTo(512, 84);
    ctx.moveTo(0, 172);
    ctx.lineTo(512, 172);
    ctx.stroke();
    for (let x = 64; x < 512; x += 128) {
      ctx.beginPath();
      ctx.arc(x, 128, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (skin.pattern === 'swirl') {
    ctx.lineWidth = 18;
    for (let band = -1; band <= 2; band += 1) {
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 10) {
        const y = 128 + Math.sin((x / 512) * Math.PI * 4 + band * 1.4) * 66;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (skin.pattern === 'star') {
    for (const cx of [128, 384]) {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? 44 : 18;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(a) * r;
        const py = 128 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else if (skin.pattern === 'skull') {
    ctx.fillRect(0, 114, 512, 28);
    for (const cx of [128, 384]) {
      ctx.beginPath();
      ctx.arc(cx, 128, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin.baseColor;
      ctx.beginPath();
      ctx.arc(cx - 10, 122, 6.5, 0, Math.PI * 2);
      ctx.arc(cx + 10, 122, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin.accentColor;
    }
  } else {
    // Classic Pro Tour alignment arrows & number mark
    ctx.fillRect(102, 121, 52, 14);
    ctx.fillRect(358, 121, 52, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  skinTextureCache.set(skin.id, tex);
  return tex;
}

/**
 * Generates high-res mowed turf albedo + matching micro-blade bump map tailored to each world!
 */
export function getWorldTurfMaterials(
  theme: WorldThemeDef,
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const existing = turfTextureCache.get(theme.id);
  if (existing) return existing;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = size;
  bc.height = size;
  const bctx = bc.getContext('2d')!;

  ctx.fillStyle = theme.turfPrimary;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  if (theme.isNeon) {
    // Cyberputt: sleek dark holographic tiles with glowing cyan sub-grid & circuit nodes
    ctx.fillStyle = theme.turfStripe;
    ctx.fillRect(0, 0, size / 2, size / 2);
    ctx.fillRect(size / 2, size / 2, size / 2, size / 2);

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= size; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    // Glowing intersection diamonds
    ctx.fillStyle = 'rgba(244, 63, 94, 0.55)';
    for (const px of [0, size / 2]) {
      for (const py of [0, size / 2]) {
        ctx.fillRect(px - 4, py - 4, 8, 8);
      }
    }
  } else {
    // Realistic manicured diagonal/checker fairway mower bands!
    ctx.fillStyle = theme.turfStripe;
    ctx.fillRect(0, 0, size / 2, size / 2);
    ctx.fillRect(size / 2, size / 2, size / 2, size / 2);

    // Soft mower edge feathering
    const gradH = ctx.createLinearGradient(0, 0, size / 2, 0);
    gradH.addColorStop(0, 'rgba(255,255,255,0.06)');
    gradH.addColorStop(0.5, 'rgba(255,255,255,0)');
    gradH.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = gradH;
    ctx.fillRect(0, 0, size, size);

    // Thousands of fine organic turf blades for albedo + bump map
    let seed = theme.id.charCodeAt(0) * 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 6500; i += 1) {
      const gx = rand() * size;
      const gy = rand() * size;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(255, 255, 220, 0.06)' : 'rgba(5, 20, 10, 0.07)';
      ctx.fillRect(gx, gy, 2, 5);

      const bv = bright ? 168 : 96;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(gx, gy, 2, 4);
    }

    if (theme.id === 'sahara') {
      // Subtle sun-baked sandstone tile seams underneath the arid turf
      ctx.strokeStyle = 'rgba(120, 72, 24, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, size - 4, size - 4);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  const bundle = { map, bump };
  turfTextureCache.set(theme.id, bundle);
  return bundle;
}

/**
 * Generates themed border-rail texture: cedar woodgrain, carved sandstone blocks,
 * cyber carbon LED panels, or bolted pirate harbor timber!
 */
export function getWorldWallTexture(theme: WorldThemeDef): THREE.CanvasTexture {
  const existing = wallTextureCache.get(theme.id);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = theme.wallColor;
  ctx.fillRect(0, 0, 256, 128);

  if (theme.id === 'sahara') {
    // Carved sandstone ashlar blocks with warm bevels & recessed mortar
    ctx.strokeStyle = 'rgba(65, 32, 12, 0.42)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 128; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const shift = (y / 32) % 2 === 0 ? 0 : 32;
      for (let x = shift; x < 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 226, 175, 0.1)';
        ctx.fillRect(x + 3, y + 3, 58, 6);
      }
    }
  } else if (theme.isNeon) {
    // Carbon tech rail with glowing cyan telemetry strip
    ctx.fillStyle = '#0c1226';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.fillRect(0, 56, 256, 10);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.55)';
    ctx.fillRect(0, 74, 256, 4);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
  } else {
    // Rich cedar / driftwood timber planks with grain lines & bolt accents
    for (let y = 0; y < 128; y += 4) {
      const shade = Math.sin(y * 0.35) * 14;
      ctx.fillStyle = shade > 0 ? 'rgba(255, 230, 190, 0.08)' : 'rgba(20, 8, 0, 0.11)';
      ctx.fillRect(0, y, 256, 2);
    }
    ctx.strokeStyle = 'rgba(25, 10, 2, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(256, 64);
    ctx.stroke();

    if (theme.id === 'pirates') {
      // Brass rivet heads along harbor planks
      ctx.fillStyle = '#d97706';
      for (const bx of [24, 152]) {
        ctx.beginPath();
        ctx.arc(bx, 32, 4, 0, Math.PI * 2);
        ctx.arc(bx, 96, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  wallTextureCache.set(theme.id, tex);
  return tex;
}

/**
 * Generates realistic raked golf-bunker sand texture + bump map.
 */
export function getSandMaterials(
  theme: WorldThemeDef,
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const existing = sandTextureCache.get(theme.id);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = 256;
  bc.height = 256;
  const bctx = bc.getContext('2d')!;

  ctx.fillStyle = theme.sandColor;
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Raked golf bunker ripple waves!
  for (let y = 0; y < 256; y += 10) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + Math.sin(x * 0.05) * 3;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(110, 74, 24, 0.14)';
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + 4 + Math.sin(x * 0.05) * 3;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    bctx.strokeStyle = '#c8c8c8';
    bctx.lineWidth = 4;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(256, y);
    bctx.stroke();
  }

  for (let i = 0; i < 1800; i += 1) {
    const sx = (i * 97) % 256;
    const sy = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(90,60,20,0.12)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  const bundle = { map, bump };
  sandTextureCache.set(theme.id, bundle);
  return bundle;
}

/**
 * Generates animated shimmering water caustic texture tailored to each world!
 */
export function getWaterCausticTexture(theme: WorldThemeDef): THREE.CanvasTexture {
  const existing = waterTextureCache.get(theme.id);
  if (existing) return existing;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = theme.waterColor;
  ctx.fillRect(0, 0, size, size);

  if (theme.isNeon) {
    // Glowing synthwave water grid
    ctx.fillStyle = '#12052b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(236, 72, 153, 0.34)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 16; i < size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
  } else {
    // Organic sunlit ocean/lake caustic cell rings & wave highlights
    for (let i = 0; i < 95; i += 1) {
      const cx = ((i * 157) % size);
      const cy = ((i * 233) % size);
      const r = 18 + (i % 5) * 9;
      ctx.strokeStyle = 'rgba(224, 247, 255, 0.16)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.35, r * 0.72, (i % 6) * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let y = 0; y < size; y += 24) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = y + Math.sin((x / size) * Math.PI * 4 + y) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  waterTextureCache.set(theme.id, tex);
  return tex;
}

/**
 * Generates an atmospheric 360-degree painted Sky Dome texture (clouds, golden horizon, stars/sun!).
 */
export function getWorldSkyTexture(theme: WorldThemeDef): THREE.CanvasTexture {
  const existing = skyTextureCache.get(theme.id);
  if (existing) return existing;

  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (theme.id === 'meadows') {
    grad.addColorStop(0, '#0f365c');
    grad.addColorStop(0.32, '#2d7fb3');
    grad.addColorStop(0.5, '#9ed7e6');
    grad.addColorStop(0.58, '#fde2b8');
    grad.addColorStop(0.68, '#1a4c5e');
    grad.addColorStop(1, '#092330');
  } else if (theme.id === 'sahara') {
    grad.addColorStop(0, '#1e1030');
    grad.addColorStop(0.3, '#6b2737');
    grad.addColorStop(0.48, '#d96b27');
    grad.addColorStop(0.56, '#fcd34d');
    grad.addColorStop(0.66, '#7c3f1d');
    grad.addColorStop(1, '#2d140a');
  } else if (theme.id === 'cyberputt') {
    grad.addColorStop(0, '#03040f');
    grad.addColorStop(0.35, '#120836');
    grad.addColorStop(0.5, '#4c1059');
    grad.addColorStop(0.56, '#ec4899');
    grad.addColorStop(0.63, '#1e0b3a');
    grad.addColorStop(1, '#060312');
  } else {
    grad.addColorStop(0, '#0c3a5e');
    grad.addColorStop(0.34, '#1b7fa3');
    grad.addColorStop(0.52, '#a7e8ee');
    grad.addColorStop(0.59, '#fef0c7');
    grad.addColorStop(0.68, '#0c4a6e');
    grad.addColorStop(1, '#052236');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (theme.id === 'cyberputt') {
    // Crisp starfield + iconic retro striped synthwave sun!
    for (let i = 0; i < 240; i += 1) {
      const sx = (i * 197) % w;
      const sy = (i * 73) % (h * 0.46);
      ctx.fillStyle = i % 5 === 0 ? '#22d3ee' : '#ffffff';
      ctx.globalAlpha = 0.35 + (i % 4) * 0.16;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;

    const sunX = w * 0.5;
    const sunY = h * 0.51;
    const sunGrad = ctx.createLinearGradient(0, sunY - 58, 0, sunY + 46);
    sunGrad.addColorStop(0, '#fde047');
    sunGrad.addColorStop(0.5, '#f97316');
    sunGrad.addColorStop(1, '#ec4899');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
    ctx.fill();
    // Retro scanline slices across lower half of synth sun
    ctx.fillStyle = '#3b0c4b';
    for (let sy = sunY + 4; sy < sunY + 52; sy += 9) {
      ctx.fillRect(sunX - 58, sy, 116, 3.2);
    }
  } else {
    // Warm sunlit halo on the horizon + soft painted clouds
    const sunX = w * 0.28;
    const sunY = h * 0.44;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 120);
    sunGlow.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
    sunGlow.addColorStop(0.25, 'rgba(254, 226, 150, 0.45)');
    sunGlow.addColorStop(1, 'rgba(254, 226, 150, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 120, 0, Math.PI * 2);
    ctx.fill();

    // Soft stylized clouds across upper horizon
    ctx.fillStyle = theme.id === 'sahara' ? 'rgba(255, 214, 165, 0.22)' : 'rgba(255, 255, 255, 0.26)';
    for (let i = 0; i < 16; i += 1) {
      const cx = (i * 137 + 40) % w;
      const cy = h * (0.28 + (i % 4) * 0.045);
      const rw = 42 + (i % 3) * 26;
      const rh = 11 + (i % 2) * 6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + rw * 0.4, cy - rh * 0.35, rw * 0.6, rh * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  skyTextureCache.set(theme.id, tex);
  return tex;
}

export function getFlagNumberTexture(holeNum: number, flagHex: string): THREE.CanvasTexture {
  const key = `${holeNum}-${flagHex}`;
  const existing = flagTextureCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = flagHex;
  ctx.fillRect(0, 0, 128, 96);

  // Subtle vertical pennant stripe
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 0, 16, 96);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Outfit, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(holeNum), 48, 50);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  flagTextureCache.set(key, tex);
  return tex;
}

export function getCupLinerTexture(isNeon: boolean): THREE.CanvasTexture {
  const key = isNeon ? 'neon' : 'classic';
  const existing = cupLinerTextureCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  if (isNeon) {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.16, '#22d3ee');
    g.addColorStop(0.24, '#1e293b');
    g.addColorStop(0.85, '#0f172a');
    g.addColorStop(1, '#020617');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  } else {
    // Authentic USGA golf cup: thin cut-turf soil lip at top, crisp sunlit white PVC liner below!
    ctx.fillStyle = '#233b22';
    ctx.fillRect(0, 0, 256, 16);
    ctx.fillStyle = '#3f2e1d';
    ctx.fillRect(0, 14, 256, 7);

    const g = ctx.createLinearGradient(0, 21, 0, 128);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.22, '#f8fafc');
    g.addColorStop(0.68, '#dbe4ee');
    g.addColorStop(1, '#94a3b8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 21, 256, 107);

    // Subtle molded vertical structural ribs inside white plastic cup liner
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.09)';
      ctx.fillRect(x, 22, 3, 106);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(x + 3, 22, 2, 106);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cupLinerTextureCache.set(key, tex);
  return tex;
}

export function getCupFloorTexture(isNeon: boolean): THREE.CanvasTexture {
  const key = isNeon ? 'neon' : 'classic';
  const existing = cupFloorTextureCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 128);
  if (isNeon) {
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.35, '#1e293b');
    grad.addColorStop(1, '#090d1a');
  } else {
    grad.addColorStop(0, '#e2e8f0');
    grad.addColorStop(0.65, '#cbd5e1');
    grad.addColorStop(1, '#64748b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Authentic molded radial cup-bottom drainage cutouts & ribs
  ctx.strokeStyle = isNeon ? 'rgba(34, 211, 238, 0.4)' : 'rgba(51, 65, 85, 0.25)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 28, 128 + Math.sin(a) * 28);
    ctx.lineTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116);
    ctx.stroke();
  }

  ctx.fillStyle = isNeon ? '#020617' : '#475569';
  for (let i = 0; i < 6; i += 1) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * 74, 128 + Math.sin(a) * 74, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cupFloorTextureCache.set(key, tex);
  return tex;
}

export function createBoostArrowTexture(accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(6, 12, 24, 0.92)');
  grad.addColorStop(0.5, 'rgba(14, 28, 48, 0.88)');
  grad.addColorStop(1, 'rgba(6, 12, 24, 0.92)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Glowing side rails
  ctx.fillStyle = accentColor;
  ctx.fillRect(4, 0, 6, 128);
  ctx.fillRect(118, 0, 6, 128);

  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const yOff of [34, 92]) {
    ctx.beginPath();
    ctx.moveTo(28, yOff + 22);
    ctx.lineTo(64, yOff - 14);
    ctx.lineTo(100, yOff + 22);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
