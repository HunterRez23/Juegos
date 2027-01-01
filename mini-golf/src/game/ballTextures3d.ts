import * as THREE from 'three';
import { BallSkinDef, WorldThemeDef } from './types';

const skinTextureCache = new Map<string, THREE.CanvasTexture>();
const turfTextureCache = new Map<string, THREE.CanvasTexture>();

export function getBallSkinTexture(skin: BallSkinDef): THREE.CanvasTexture {
  const existing = skinTextureCache.get(skin.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skin.baseColor;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle authentic golf-ball dimple grid
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  for (let y = 8; y < 128; y += 12) {
    const offset = (y / 12) % 2 === 0 ? 0 : 6;
    for (let x = offset; x < 256; x += 12) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distinct skin markings so rolling rotation is clearly visible!
  ctx.fillStyle = skin.accentColor;
  ctx.strokeStyle = skin.accentColor;

  if (skin.pattern === 'stripe') {
    ctx.fillRect(0, 54, 256, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 61, 256, 6);
  } else if (skin.pattern === 'rings') {
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 42);
    ctx.lineTo(256, 42);
    ctx.moveTo(0, 86);
    ctx.lineTo(256, 86);
    ctx.stroke();
    for (let x = 32; x < 256; x += 64) {
      ctx.beginPath();
      ctx.arc(x, 64, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (skin.pattern === 'swirl') {
    ctx.lineWidth = 10;
    for (let band = -1; band <= 2; band += 1) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 8) {
        const y = 64 + Math.sin((x / 256) * Math.PI * 4 + band * 1.4) * 34;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (skin.pattern === 'star') {
    for (const cx of [64, 192]) {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? 22 : 9;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(a) * r;
        const py = 64 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else if (skin.pattern === 'skull') {
    ctx.fillRect(0, 56, 256, 16);
    for (const cx of [64, 192]) {
      ctx.beginPath();
      ctx.arc(cx, 64, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin.baseColor;
      ctx.beginPath();
      ctx.arc(cx - 5, 61, 3.5, 0, Math.PI * 2);
      ctx.arc(cx + 5, 61, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin.accentColor;
    }
  } else {
    // Classic subtle Pro Tour equatorial alignment ticks
    ctx.fillRect(52, 60, 24, 8);
    ctx.fillRect(180, 60, 24, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  skinTextureCache.set(skin.id, tex);
  return tex;
}

export function getWorldTurfTexture(theme: WorldThemeDef): THREE.CanvasTexture {
  const existing = turfTextureCache.get(theme.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = theme.turfPrimary;
  ctx.fillRect(0, 0, 256, 256);

  // Authentic mowed checkerboard/stripe pattern
  ctx.fillStyle = theme.turfStripe;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);

  if (theme.isNeon) {
    // Crisp glowing neon grid lines for Cyberputt
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();
  } else {
    // Subtle micro turf grain
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let i = 0; i < 420; i += 1) {
      const gx = (i * 73) % 256;
      const gy = (i * 137) % 256;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  turfTextureCache.set(theme.id, tex);
  return tex;
}

export function createBoostArrowTexture(accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(8, 14, 28, 0.85)';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const yOff of [34, 88]) {
    ctx.beginPath();
    ctx.moveTo(26, yOff + 22);
    ctx.lineTo(64, yOff - 14);
    ctx.lineTo(102, yOff + 22);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
