import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createBoostArrowTexture,
  getBallSkinTexture,
  getFlagNumberTexture,
  getSandMaterials,
  getWaterCausticTexture,
  getWorldSkyTexture,
  getWorldTurfMaterials,
  getWorldWallTexture,
} from './ballTextures3d';
import { WORLD_THEMES } from './courses';
import { BALL_R, CUP_R, getMoverTransform, sampleDeck } from './physics';
import {
  BallSkinDef,
  CameraViewMode,
  DeckRect,
  GolfEvent,
  HoleDef,
  PlayerSlot,
  TrailStyleDef,
  Vec2,
  WorldThemeDef,
} from './types';

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface MoverVisual {
  id: string;
  kind: 'slider' | 'windmill' | 'spinner';
  group: THREE.Group;
  bladeHub?: THREE.Group;
  occluderMats?: THREE.Material[];
  occlusionOpacity?: number;
}

interface PortalVisual {
  ringOuter: THREE.Mesh;
  vortexA: THREE.Mesh;
  vortexB: THREE.Mesh;
}

interface AmbientMote {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
}

interface FloatingProp {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
  rotSpeed: number;
}

function evalLocalDeckY(deck: DeckRect, lx: number, lz: number): number {
  const y0 = deck.yStart ?? 0;
  const y1 = deck.yEnd ?? y0;
  if (!deck.slopeDir || Math.abs(y1 - y0) < 1e-5) return y0;
  let t = 0;
  if (deck.slopeDir === '+x') t = (lx + deck.w / 2) / deck.w;
  else if (deck.slopeDir === '-x') t = (deck.w / 2 - lx) / deck.w;
  else if (deck.slopeDir === '+z') t = (lz + deck.d / 2) / deck.d;
  else t = (deck.d / 2 - lz) / deck.d;
  return y0 + (y1 - y0) * Math.max(0, Math.min(1, t));
}

function buildSlopedDeckGeometry(
  deck: DeckRect,
  cupHoleLocal?: { x: number; z: number; r: number } | null,
): THREE.BufferGeometry {
  const hw = deck.w / 2;
  const hd = deck.d / 2;
  const baseBot = -0.72;

  const xL = -hw;
  const xR = hw;
  const zN = -hd;
  const zS = hd;
  const yNW = evalLocalDeckY(deck, xL, zN);
  const yNE = evalLocalDeckY(deck, xR, zN);
  const ySE = evalLocalDeckY(deck, xR, zS);
  const ySW = evalLocalDeckY(deck, xL, zS);

  let geo: THREE.BufferGeometry;

  if (cupHoleLocal) {
    // Cut an actual physical circular golf hole directly out of the turf mesh!
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hd);
    shape.lineTo(hw, -hd);
    shape.lineTo(hw, hd);
    shape.lineTo(-hw, hd);
    shape.closePath();

    const holePath = new THREE.Path();
    // After rotateX(-PI/2), shape (sx, sy) -> world (x = sx, z = -sy)
    holePath.absarc(cupHoleLocal.x, -cupHoleLocal.z, cupHoleLocal.r, 0, Math.PI * 2, true);
    shape.holes.push(holePath);

    geo = new THREE.ShapeGeometry(shape, 32);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, evalLocalDeckY(deck, vx, vz));
      uv.setXY(i, (vx + hw) * 0.42, (vz + hd) * 0.42);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
  } else {
    const positions: number[] = [];
    const uvs: number[] = [];
    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      uScale: number,
      vScale: number,
    ) => {
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
      uvs.push(0, 0, uScale, 0, uScale, vScale, 0, 0, uScale, vScale, 0, vScale);
    };

    // Top playable fairway surface
    pushQuad([xL, yNW, zN], [xL, ySW, zS], [xR, ySE, zS], [xR, yNE, zN], deck.w * 0.42, deck.d * 0.42);

    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
  }

  // Separate extruded skirt geometry so walls/foundations can have rock/stone/wood material!
  const skirtPos: number[] = [];
  const skirtUvs: number[] = [];
  const pushSkirt = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    uLen: number,
  ) => {
    skirtPos.push(...a, ...b, ...c, ...a, ...c, ...d);
    skirtUvs.push(0, 0, uLen, 0, uLen, 1, 0, 0, uLen, 1, 0, 1);
  };
  pushSkirt([xL, baseBot, zS], [xR, baseBot, zS], [xR, ySE, zS], [xL, ySW, zS], deck.w * 0.5);
  pushSkirt([xR, baseBot, zN], [xL, baseBot, zN], [xL, yNW, zN], [xR, yNE, zN], deck.w * 0.5);
  pushSkirt([xL, baseBot, zN], [xL, baseBot, zS], [xL, ySW, zS], [xL, yNW, zN], deck.d * 0.5);
  pushSkirt([xR, baseBot, zS], [xR, baseBot, zN], [xR, yNE, zN], [xR, ySE, zS], deck.d * 0.5);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUvs, 2));
  skirtGeo.computeVertexNormals();

  geo.userData.skirtGeo = skirtGeo;
  return geo;
}

export class MiniGolfScene3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private skyDome: THREE.Mesh;
  private ambientLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private ballGlowLight: THREE.PointLight;
  private waterMesh: THREE.Mesh;
  private waterTex: THREE.CanvasTexture | null = null;

  private holeGroup = new THREE.Group();
  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballShadows = new Map<number, THREE.Mesh>();
  private moverVisuals: MoverVisual[] = [];
  private portalVisuals: PortalVisual[] = [];
  private boostTextures: THREE.CanvasTexture[] = [];
  private poolWaterTextures: THREE.CanvasTexture[] = [];
  private ambientMotes: AmbientMote[] = [];
  private floatingProps: FloatingProp[] = [];
  private flagGroup: THREE.Group | null = null;
  private flagClothGeo: THREE.PlaneGeometry | null = null;
  private flagBasePositions: Float32Array | null = null;

  // Aim preview beads + bank-bounce ring + pro putter + rolling trail
  private aimDots: THREE.Mesh[] = [];
  private trailDots: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private putterGroup = new THREE.Group();
  private particles: Particle3D[] = [];
  private particleGeo = new THREE.SphereGeometry(0.052, 6, 6);

  private holeBounds = { minX: -4, maxX: 4, minZ: -6, maxZ: 6, cx: 0, cz: 0 };

  public camYaw = Math.PI * 0.5;
  public camPitch = 0.54;
  public camDist = 6.0;
  private camPos = new THREE.Vector3(0, 6, 10);
  private camTarget = new THREE.Vector3(0, 0, 0);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#163d47', 26, 72);

    // Real PBR studio reflections on golf balls, chrome putter, brass bollards & water!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 180);

    // 360° Painted Sky Dome
    const skyGeo = new THREE.SphereGeometry(92, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // 3-Point Championship Lighting Rig (Sky/Ground Hemisphere + Sun Key + Accent Rim)
    this.ambientLight = new THREE.HemisphereLight(0xfff7ed, 0x1e3a5f, 0.78);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5db, 1.55);
    this.sunLight.position.set(11, 20, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 52;
    const d = 15;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.42);
    this.rimLight.position.set(-12, 8, -12);
    this.scene.add(this.rimLight);

    this.ballGlowLight = new THREE.PointLight(0x22d3ee, 0, 5.5);
    this.scene.add(this.ballGlowLight);

    // Wide Animated Shimmering Water / Synth Horizon Floor
    const waterGeo = new THREE.PlaneGeometry(165, 165);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.28,
      envMapIntensity: 1.25,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = -0.34;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    this.scene.add(this.holeGroup);
    this.buildAimAndPutter();
  }

  private buildAimAndPutter(): void {
    // 26 sleek glowing aim beads
    const dotGeo = new THREE.SphereGeometry(0.052, 12, 10);
    for (let i = 0; i < 26; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(dotGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.aimDots.push(mesh);
    }

    // 18 smooth rolling ribbon spheres
    const trailGeo = new THREE.SphereGeometry(0.064, 10, 8);
    for (let i = 0; i < 18; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
      });
      const mesh = new THREE.Mesh(trailGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.trailDots.push(mesh);
    }

    // Sculpted Pro Tour Milled Blade Putter (Chrome Head + Copper Face + Hosel + Stepped Shaft + Leather Grip)
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.14,
      envMapIntensity: 1.5,
    });
    const milledBodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.78,
      roughness: 0.24,
      envMapIntensity: 1.3,
    });
    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.85,
      roughness: 0.22,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.82,
    });

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.088, 0.34), milledBodyMat);
    head.position.set(0, 0.068, 0);
    head.castShadow = true;

    const solePlate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.345), chromeMat);
    solePlate.position.set(0, 0.026, 0);

    const copperInsert = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.056, 0.24), copperMat);
    copperInsert.position.set(0.054, 0.068, 0);

    const sightLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.01, 0.018),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    sightLine.position.set(0, 0.115, 0);

    const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 10), chromeMat);
    hosel.position.set(-0.01, 0.14, -0.045);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 1.36, 12), chromeMat);
    shaft.position.set(-0.01, 0.78, -0.08);
    shaft.rotation.x = 0.085;
    shaft.castShadow = true;

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.38, 12), gripMat);
    grip.position.set(-0.01, 1.3, -0.125);
    grip.rotation.x = 0.085;

    const gripCap = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), copperMat);
    gripCap.position.set(-0.01, 1.49, -0.142);

    this.putterGroup.add(head, solePlate, copperInsert, sightLine, hosel, shaft, grip, gripCap);
    this.putterGroup.visible = false;
    this.scene.add(this.putterGroup);
  }

  public resize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(0.2, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  public loadHole(hole: HoleDef): void {
    this.trailHistory = [];

    while (this.holeGroup.children.length > 0) {
      this.holeGroup.remove(this.holeGroup.children[0]);
    }
    this.moverVisuals = [];
    this.portalVisuals = [];
    this.boostTextures = [];
    this.poolWaterTextures = [];
    this.ambientMotes = [];
    this.floatingProps = [];
    this.flagGroup = null;
    this.flagClothGeo = null;
    this.flagBasePositions = null;

    const theme = WORLD_THEMES[hole.worldId];

    // Update 360° Sky Dome, Fog, Lights & Shimmering Caustic Water
    const skyMat = this.skyDome.material as THREE.MeshBasicMaterial;
    skyMat.map = getWorldSkyTexture(theme);
    skyMat.needsUpdate = true;

    this.scene.fog = new THREE.Fog(
      theme.fogColor,
      theme.isNeon ? 24 : 30,
      theme.isNeon ? 68 : 88,
    );
    this.ambientLight.intensity = theme.ambientLight;
    this.ambientLight.color.set(theme.isNeon ? 0xa5f3fc : 0xfff8e7);
    this.ambientLight.groundColor.set(theme.isNeon ? 0x1e0936 : 0x1b3a2e);

    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.intensity = theme.isNeon ? 1.1 : 1.65;
    this.rimLight.color.set(theme.accentHex);
    this.rimLight.intensity = theme.isNeon ? 0.95 : 0.42;
    this.ballGlowLight.color.set(theme.accentHex);
    this.ballGlowLight.intensity = theme.isNeon ? 1.6 : 0;

    const waterTex = getWaterCausticTexture(theme);
    this.waterTex = waterTex;
    const wMat = this.waterMesh.material as THREE.MeshStandardMaterial;
    wMat.map = waterTex;
    wMat.emissive.set(theme.isNeon ? '#3b0764' : '#000000');
    wMat.emissiveIntensity = theme.isNeon ? 0.45 : 0;
    wMat.roughness = theme.isNeon ? 0.25 : 0.16;
    wMat.needsUpdate = true;

    // Bounding box of hole
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const d of hole.decks) {
      minX = Math.min(minX, d.x - d.w / 2);
      maxX = Math.max(maxX, d.x + d.w / 2);
      minZ = Math.min(minZ, d.z - d.d / 2);
      maxZ = Math.max(maxZ, d.z + d.d / 2);
    }
    this.holeBounds = {
      minX,
      maxX,
      minZ,
      maxZ,
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
    };

    // 1. Playable Decks & Sloped Ramps with PBR Turf + Bump Map + Architectural Stone/Wood Skirts!
    const turfBundle = getWorldTurfMaterials(theme);
    const wallTex = getWorldWallTexture(theme);

    const turfMat = new THREE.MeshStandardMaterial({
      map: turfBundle.map,
      bumpMap: turfBundle.bump,
      bumpScale: theme.isNeon ? 0.008 : 0.025,
      roughness: theme.isNeon ? 0.34 : 0.84,
      metalness: theme.isNeon ? 0.22 : 0.02,
      envMapIntensity: theme.isNeon ? 0.9 : 0.45,
    });
    const skirtMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      color: theme.id === 'meadows' ? 0x6b7280 : theme.isNeon ? 0x1e1b4b : 0xa38262,
      roughness: 0.78,
      metalness: theme.isNeon ? 0.45 : 0.08,
    });

    const cupDeckSample = sampleDeck(hole, hole.cup.x, hole.cup.z);
    for (let dIdx = 0; dIdx < hole.decks.length; dIdx += 1) {
      const deck = hole.decks[dIdx];
      const hasCup =
        cupDeckSample.onDeck &&
        cupDeckSample.deckIndex === dIdx &&
        Math.abs(hole.cup.x - deck.x) < deck.w / 2 - CUP_R - 0.04 &&
        Math.abs(hole.cup.z - deck.z) < deck.d / 2 - CUP_R - 0.04;
      const topGeo = buildSlopedDeckGeometry(
        deck,
        hasCup
          ? { x: hole.cup.x - deck.x, z: hole.cup.z - deck.z, r: CUP_R }
          : null,
      );
      const topMesh = new THREE.Mesh(topGeo, turfMat);
      topMesh.position.set(deck.x, 0, deck.z);
      topMesh.receiveShadow = true;
      topMesh.castShadow = true;
      this.holeGroup.add(topMesh);

      const skirtGeo = topGeo.userData.skirtGeo as THREE.BufferGeometry;
      if (skirtGeo) {
        const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
        skirtMesh.position.set(deck.x, 0, deck.z);
        skirtMesh.receiveShadow = true;
        skirtMesh.castShadow = true;
        this.holeGroup.add(skirtMesh);
      }

      // Glowing under-deck cyber accent frame for Neon Cyberputt!
      if (theme.isNeon) {
        const edgeY = Math.min(deck.yStart ?? 0, deck.yEnd ?? 0) - 0.06;
        const glowRim = new THREE.Mesh(
          new THREE.BoxGeometry(deck.w + 0.06, 0.05, deck.d + 0.06),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.5 }),
        );
        glowRim.position.set(deck.x, edgeY, deck.z);
        this.holeGroup.add(glowRim);
      }
    }

    // 2. Extruded Beveled Walls + Turned Cylindrical Corner Bollards (Zero raw box corners!)
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: theme.isNeon ? 0.25 : 0.54,
      metalness: theme.isNeon ? 0.55 : 0.08,
      envMapIntensity: 1.0,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: theme.wallCapColor,
      emissive: theme.isNeon ? new THREE.Color(theme.wallCapColor) : new THREE.Color(0x000000),
      emissiveIntensity: theme.isNeon ? 0.72 : 0,
      roughness: 0.26,
      metalness: theme.isNeon ? 0.4 : 0.16,
      envMapIntensity: 1.2,
    });
    const bankMat = new THREE.MeshStandardMaterial({
      color: theme.bankAccent,
      emissive: new THREE.Color(theme.bankAccent),
      emissiveIntensity: theme.isNeon ? 0.85 : 0.22,
      roughness: 0.22,
      metalness: 0.42,
      envMapIntensity: 1.4,
    });
    const postCapMat = new THREE.MeshStandardMaterial({
      color: theme.isNeon ? 0x22d3ee : 0xfbbf24,
      emissive: theme.isNeon ? new THREE.Color(0x22d3ee) : new THREE.Color(0x000000),
      emissiveIntensity: theme.isNeon ? 0.7 : 0,
      metalness: 0.78,
      roughness: 0.22,
    });

    const postSet = new Set<string>();
    const addCornerPost = (px: number, pz: number, py: number, h: number) => {
      const key = `${Math.round(px * 20)},${Math.round(pz * 20)}`;
      if (postSet.has(key)) return;
      postSet.add(key);

      const postGroup = new THREE.Group();
      postGroup.position.set(px, py, pz);

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.125, h + 0.07, 14),
        wallMat,
      );
      shaft.position.y = (h + 0.05) * 0.5 - 0.02;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      postGroup.add(shaft);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), postCapMat);
      finial.position.y = h + 0.075;
      finial.castShadow = true;
      postGroup.add(finial);

      this.holeGroup.add(postGroup);
    };

    for (const w of hole.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.02) continue;

      const s1 = sampleDeck(hole, w.x1, w.z1);
      const s2 = sampleDeck(hole, w.x2, w.z2);
      const y1 = s1.onDeck ? s1.y : 0;
      const y2 = s2.onDeck ? s2.y : 0;
      const wallH = w.height ?? 0.34;
      const avgY = (y1 + y2) * 0.5;
      const slopeAngle = Math.atan2(y2 - y1, len);
      const yaw = -Math.atan2(dz, dx);

      const group = new THREE.Group();
      group.position.set((w.x1 + w.x2) * 0.5, avgY, (w.z1 + w.z2) * 0.5);
      group.rotation.y = yaw;
      group.rotation.z = slopeAngle;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(len, wallH, 0.17),
        w.isBank ? bankMat : wallMat,
      );
      body.position.y = wallH * 0.5 - 0.02;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.04, 0.052, 0.215),
        w.isBank ? bankMat : capMat,
      );
      cap.position.y = wallH;
      cap.castShadow = true;
      group.add(cap);

      // Subtle glowing/metallic inner bumper strip
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.045, 0.19),
        w.isBank ? bankMat : postCapMat,
      );
      trim.position.y = wallH * 0.45;
      group.add(trim);

      this.holeGroup.add(group);

      addCornerPost(w.x1, w.z1, y1, wallH);
      addCornerPost(w.x2, w.z2, y2, wallH);
    }

    // 3. Pro Tee Box Mat + Twin Spherical Tee Markers!
    const teeDeck = sampleDeck(hole, hole.tee.x, hole.tee.z);
    const teeY = (teeDeck.onDeck ? teeDeck.y : 0) + 0.008;
    const teeMat = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.018, 0.56),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x0f172a : 0x134e2a,
        roughness: 0.9,
      }),
    );
    teeMat.position.set(hole.tee.x, teeY, hole.tee.z);
    teeMat.receiveShadow = true;
    this.holeGroup.add(teeMat);

    const teeBorder = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.012, 0.62),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x22d3ee : 0xe2e8f0,
        emissive: theme.isNeon ? new THREE.Color(0x22d3ee) : new THREE.Color(0x000000),
        emissiveIntensity: theme.isNeon ? 0.5 : 0,
        roughness: 0.5,
      }),
    );
    teeBorder.position.set(hole.tee.x, teeY - 0.002, hole.tee.z);
    this.holeGroup.add(teeBorder);

    const markerMat = new THREE.MeshStandardMaterial({
      color: theme.accentHex,
      roughness: 0.22,
      metalness: 0.2,
    });
    for (const sx of [-0.46, 0.46]) {
      const mBall = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), markerMat);
      mBall.position.set(hole.tee.x + sx, teeY + 0.07, hole.tee.z + 0.14);
      mBall.castShadow = true;
      this.holeGroup.add(mBall);
    }

    // 4. Recessed Raked Sand Bunkers with Beveled Lip Rim
    const sandBundle = getSandMaterials(theme);
    const sandMat = new THREE.MeshStandardMaterial({
      map: sandBundle.map,
      bumpMap: sandBundle.bump,
      bumpScale: 0.035,
      roughness: 0.94,
    });
    const bunkerLipMat = new THREE.MeshStandardMaterial({
      color: theme.isNeon ? 0x6d28d9 : 0x9c7b4b,
      roughness: 0.88,
    });
    for (const sz of hole.sandZones) {
      const sd = sampleDeck(hole, sz.x, sz.z);
      const sy = sd.onDeck ? sd.y : 0;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(sz.w + 0.12, 0.022, sz.d + 0.12), bunkerLipMat);
      lip.position.set(sz.x, sy + 0.003, sz.z);
      lip.receiveShadow = true;
      const sandMesh = new THREE.Mesh(new THREE.BoxGeometry(sz.w, 0.028, sz.d), sandMat);
      sandMesh.position.set(sz.x, sy + 0.007, sz.z);
      sandMesh.receiveShadow = true;
      this.holeGroup.add(lip, sandMesh);
    }

    // 5. Recessed Shimmering Water Pools with Coping Stone Trim
    for (const wz of hole.waterZones) {
      const wd = sampleDeck(hole, wz.x, wz.z);
      const wy = wd.onDeck ? wd.y : 0;
      const poolTex = waterTex.clone();
      poolTex.needsUpdate = true;
      poolTex.repeat.set(Math.max(1, wz.w * 0.65), Math.max(1, wz.d * 0.65));
      this.poolWaterTextures.push(poolTex);

      const coping = new THREE.Mesh(
        new THREE.BoxGeometry(wz.w + 0.14, 0.035, wz.d + 0.14),
        new THREE.MeshStandardMaterial({ color: theme.wallCapColor, roughness: 0.55 }),
      );
      coping.position.set(wz.x, wy + 0.006, wz.z);

      const pool = new THREE.Mesh(
        new THREE.BoxGeometry(wz.w, 0.04, wz.d),
        new THREE.MeshStandardMaterial({
          map: poolTex,
          roughness: 0.12,
          metalness: 0.25,
          envMapIntensity: 1.4,
        }),
      );
      pool.position.set(wz.x, wy + 0.008, wz.z);
      this.holeGroup.add(coping, pool);
    }

    // 6. Glowing Animated Boost Pads
    for (const bz of hole.boostZones) {
      const bd = sampleDeck(hole, bz.x, bz.z);
      const tex = createBoostArrowTexture(theme.isNeon ? '#22d3ee' : '#34d399');
      tex.repeat.set(1, Math.max(1, Math.round(Math.max(bz.w, bz.d))));
      this.boostTextures.push(tex);
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(bz.w, bz.d),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.96 }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = Math.atan2(-bz.dirX, -bz.dirZ);
      pad.position.set(bz.x, (bd.onDeck ? bd.y : 0) + 0.018, bz.z);
      this.holeGroup.add(pad);
    }

    // 7. Chrome & Clearcoat Pinball / Cannon Bumpers
    const chromeBumperMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.88,
      roughness: 0.15,
      envMapIntensity: 1.5,
    });
    for (const b of hole.bumpers) {
      const bd = sampleDeck(hole, b.x, b.z);
      const by = bd.onDeck ? bd.y : 0;
      const col = b.color ?? theme.bankAccent;
      const group = new THREE.Group();
      group.position.set(b.x, by, b.z);

      // Chrome rubber bumper base collar
      const baseRing = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 1.05, b.r * 1.09, 0.12, 24),
        chromeBumperMat,
      );
      baseRing.position.y = 0.06;
      baseRing.castShadow = true;

      // Glowing emissive middle bumper band
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 0.98, b.r * 1.02, 0.16, 24),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: new THREE.Color(col),
          emissiveIntensity: theme.isNeon ? 0.85 : 0.28,
          roughness: 0.2,
          metalness: 0.3,
        }),
      );
      band.position.y = 0.19;
      band.castShadow = true;

      // Glossy clearcoat dome cap
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(b.r * 0.88, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.12,
          metalness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.1,
        }),
      );
      cap.position.y = 0.26;

      // Inner accent crown jewel
      const jewel = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 0.38, b.r * 0.44, 0.05, 16),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      jewel.position.y = 0.26 + b.r * 0.72;

      group.add(baseRing, band, cap, jewel);
      this.holeGroup.add(group);
    }

    // 8. Detailed Animated Movers (Charming 3D Windmills, Tracked Sliders, Chrome Spinners!)
    for (const m of hole.movers) {
      const md = sampleDeck(hole, m.x, m.z);
      const my = md.onDeck ? md.y : 0;
      const group = new THREE.Group();
      group.position.set(m.x, my, m.z);

      if (m.kind === 'windmill') {
        // Every upper windmill material supports smooth ghost fade when camera looks through it!
        const stoneMat = new THREE.MeshStandardMaterial({
          color: 0x64748b,
          roughness: 0.85,
          transparent: true,
          opacity: 1,
        });
        const stuccoMat = new THREE.MeshStandardMaterial({
          color: theme.id === 'pirates' ? 0x92400e : 0xfef3c7,
          roughness: 0.72,
          transparent: true,
          opacity: 1,
        });
        const timberMat = new THREE.MeshStandardMaterial({
          color: 0x5c3417,
          roughness: 0.78,
          transparent: true,
          opacity: 1,
        });
        const roofMat = new THREE.MeshStandardMaterial({
          color: theme.id === 'pirates' ? 0x991b1b : 0xdc2626,
          roughness: 0.5,
          transparent: true,
          opacity: 1,
        });
        const winMat = new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 1,
        });
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          metalness: 0.78,
          roughness: 0.22,
          transparent: true,
          opacity: 1,
        });
        const sailMat = new THREE.MeshStandardMaterial({
          color: 0xfffbeb,
          roughness: 0.45,
          transparent: true,
          opacity: 1,
        });

        // Compact, well-proportioned archway & tower so it frames the fairway cleanly
        for (const sx of [-m.halfW - 0.22, m.halfW + 0.22]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.6), stoneMat);
          pier.position.set(sx, 0.48, -0.15);
          pier.castShadow = true;
          pier.receiveShadow = true;
          group.add(pier);
        }
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 2 + 0.88, 0.22, 0.64),
          timberMat,
        );
        lintel.position.set(0, 0.96, -0.15);
        lintel.castShadow = true;
        group.add(lintel);

        const upperTower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.5, 0.78, 1.24, 8),
          stuccoMat,
        );
        upperTower.position.set(0, 1.62, -0.15);
        upperTower.castShadow = true;
        group.add(upperTower);

        const winGlow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.07), winMat);
        winGlow.position.set(0, 1.72, 0.48);
        group.add(winGlow);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.72, 8), roofMat);
        roof.position.set(0, 2.58, -0.15);
        roof.castShadow = true;
        group.add(roof);

        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), brassMat);
        finial.position.set(0, 2.96, -0.15);
        group.add(finial);

        // Spinning 4-blade timber & lattice sail hub
        const bladeHub = new THREE.Group();
        bladeHub.position.set(0, 1.38, 0.36);
        const noseCone = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), brassMat);
        bladeHub.add(noseCone);

        for (let i = 0; i < 4; i += 1) {
          const arm = new THREE.Group();
          arm.rotation.z = (i * Math.PI) / 2;
          const spar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.26, 0.065), timberMat);
          spar.position.y = 0.63;
          const sail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.022), sailMat);
          sail.position.set(0.14, 0.76, 0);
          sail.castShadow = true;
          arm.add(spar, sail);
          bladeHub.add(arm);
        }
        group.add(bladeHub);

        const paddle = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 0.88, 0.34, m.halfD * 2),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            roughness: 0.35,
            metalness: 0.15,
          }),
        );
        paddle.name = 'windmillPaddle';
        paddle.position.set(0, 0.17, 0);
        paddle.castShadow = true;
        group.add(paddle);

        this.holeGroup.add(group);
        this.moverVisuals.push({
          id: m.id,
          kind: m.kind,
          group,
          bladeHub,
          occluderMats: [stoneMat, stuccoMat, timberMat, roofMat, winMat, brassMat, sailMat],
          occlusionOpacity: 1,
        });
      } else {
        // Subtle recessed track groove for sliders so players can read its exact travel path!
        if (m.kind === 'slider') {
          const trackLen = Math.hypot((m.moveX ?? 0) * 2, (m.moveZ ?? 0) * 2) + m.halfW * 2;
          const track = new THREE.Mesh(
            new THREE.BoxGeometry(
              Math.abs(m.moveX ?? 0) >= Math.abs(m.moveZ ?? 0) ? trackLen : 0.18,
              0.016,
              Math.abs(m.moveZ ?? 0) > Math.abs(m.moveX ?? 0) ? trackLen : 0.18,
            ),
            new THREE.MeshBasicMaterial({ color: 0x090d16, transparent: true, opacity: 0.55 }),
          );
          track.position.set(m.x, my + 0.012, m.z);
          this.holeGroup.add(track);
        }

        const barColor = theme.isNeon ? 0xf43f5e : 0xe11d48;
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 2, 0.32, m.halfD * 2),
          new THREE.MeshStandardMaterial({
            color: barColor,
            emissive: new THREE.Color(barColor),
            emissiveIntensity: theme.isNeon ? 0.65 : 0.14,
            roughness: 0.25,
            metalness: 0.32,
          }),
        );
        bar.position.y = 0.17;
        bar.castShadow = true;
        group.add(bar);

        const barCap = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 2 + 0.03, 0.04, m.halfD * 2 + 0.03),
          chromeBumperMat,
        );
        barCap.position.y = 0.34;
        group.add(barCap);

        if (m.kind === 'spinner') {
          const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.28, 0.44, 18),
            chromeBumperMat,
          );
          hub.position.y = 0.22;
          hub.castShadow = true;
          group.add(hub);
        }

        this.holeGroup.add(group);
        this.moverVisuals.push({ id: m.id, kind: m.kind, group });
      }
    }

    // 9. Double-Ring Glowing Portals
    for (const p of hole.portals) {
      const dA = sampleDeck(hole, p.ax, p.az);
      const dB = sampleDeck(hole, p.bx, p.bz);
      const makePortal = (x: number, y: number, z: number) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(p.r, 0.068, 14, 32),
          new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: new THREE.Color(p.color),
            emissiveIntensity: 0.95,
            roughness: 0.18,
            metalness: 0.3,
          }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, y + 0.055, z);
        this.holeGroup.add(ring);

        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(p.r * 0.72, 0.025, 10, 28),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(x, y + 0.11, z);
        this.holeGroup.add(halo);

        const vortex = new THREE.Mesh(
          new THREE.CircleGeometry(p.r * 0.88, 28),
          new THREE.MeshBasicMaterial({
            color: p.color,
            transparent: true,
            opacity: 0.48,
            side: THREE.DoubleSide,
          }),
        );
        vortex.rotation.x = -Math.PI / 2;
        vortex.position.set(x, y + 0.025, z);
        this.holeGroup.add(vortex);
        return { ring, vortex };
      };

      const pA = makePortal(p.ax, dA.onDeck ? dA.y : 0, p.az);
      const pB = makePortal(p.bx, dB.onDeck ? dB.y : 0, p.bz);
      this.portalVisuals.push({
        ringOuter: pA.ring,
        vortexA: pA.vortex,
        vortexB: pB.vortex,
      });
    }

    // 10. REAL Physical Recessed 3D Golf Cup (Cut directly into the turf!) + Waving Numbered Flag!
    const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
    const cupY = cupDeck.onDeck ? cupDeck.y : 0;

    const cupGroup = new THREE.Group();
    cupGroup.position.set(hole.cup.x, cupY, hole.cup.z);

    // Top freshly-punched dark turf / soil rim (0.042m deep)
    const soilRim = new THREE.Mesh(
      new THREE.CylinderGeometry(CUP_R, CUP_R, 0.044, 32, 1, true),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x0f172a : 0x1e2c1a,
        roughness: 0.95,
        side: THREE.BackSide,
      }),
    );
    soilRim.position.y = -0.022;
    cupGroup.add(soilRim);

    // Authentic recessed matte-white PVC pro golf cup liner wall (look right down inside it!)
    const cupLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(CUP_R * 0.985, CUP_R * 0.985, 0.31, 32, 1, true),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x1e293b : 0xe8edf2,
        emissive: theme.isNeon ? new THREE.Color(0x22d3ee) : new THREE.Color(0x000000),
        emissiveIntensity: theme.isNeon ? 0.22 : 0,
        roughness: 0.48,
        metalness: 0.06,
        side: THREE.BackSide,
      }),
    );
    cupLiner.position.y = -0.195;
    cupLiner.receiveShadow = true;
    cupGroup.add(cupLiner);

    // Recessed cup bottom floor + aluminum center flagstick socket ferrule
    const cupFloor = new THREE.Mesh(
      new THREE.CircleGeometry(CUP_R * 0.985, 32),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x090f1d : 0x94a3b8,
        roughness: 0.65,
      }),
    );
    cupFloor.rotation.x = -Math.PI / 2;
    cupFloor.position.y = -0.345;
    cupFloor.receiveShadow = true;
    cupGroup.add(cupFloor);

    const cupSocket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.068, 0.075, 16),
      chromeBumperMat,
    );
    cupSocket.position.y = -0.31;
    cupGroup.add(cupSocket);

    // Subtle crisp inner beveled cup collar ring right beneath the turf edge
    const cupInnerCollar = new THREE.Mesh(
      new THREE.TorusGeometry(CUP_R * 0.985, 0.012, 10, 32),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x22d3ee : 0xf8fafc,
        emissive: theme.isNeon ? new THREE.Color(0x22d3ee) : new THREE.Color(0x000000),
        emissiveIntensity: theme.isNeon ? 0.6 : 0,
        roughness: 0.35,
      }),
    );
    cupInnerCollar.rotation.x = Math.PI / 2;
    cupInnerCollar.position.y = -0.042;
    cupGroup.add(cupInnerCollar);

    // Subtle soft ambient occlusion shadow ring around the punched turf lip
    const lipShadow = new THREE.Mesh(
      new THREE.RingGeometry(CUP_R, CUP_R + 0.042, 32),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );
    lipShadow.rotation.x = -Math.PI / 2;
    lipShadow.position.y = 0.004;
    cupGroup.add(lipShadow);

    this.holeGroup.add(cupGroup);

    // Flagstick planted all the way down into the recessed cup ferrule!
    const flagGroup = new THREE.Group();
    flagGroup.position.set(hole.cup.x, cupY, hole.cup.z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 2.55, 12),
      chromeBumperMat,
    );
    pole.position.y = 0.96; // Extends from -0.315 inside the cup bottom up to +2.235!
    pole.castShadow = true;
    flagGroup.add(pole);

    const poleTop = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), postCapMat);
    poleTop.position.y = 2.25;
    flagGroup.add(poleTop);

    // Multi-segment PlaneGeometry for smooth real cloth-wave flag animation + hole number!
    const flagHex = theme.id === 'cyberputt' ? '#06b6d4' : '#e11d48';
    const flagGeo = new THREE.PlaneGeometry(0.84, 0.52, 10, 2);
    flagGeo.translate(0.42, 0, 0);
    this.flagClothGeo = flagGeo;
    this.flagBasePositions = new Float32Array(flagGeo.attributes.position.array);

    const flagCloth = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({
        map: getFlagNumberTexture(hole.index + 1, flagHex),
        emissive: theme.isNeon ? new THREE.Color(flagHex) : new THREE.Color(0x000000),
        emissiveIntensity: theme.isNeon ? 0.45 : 0,
        side: THREE.DoubleSide,
        roughness: 0.5,
      }),
    );
    flagCloth.position.set(0.015, 1.94, 0);
    flagCloth.castShadow = true;
    flagGroup.add(flagCloth);

    this.flagGroup = flagGroup;
    this.holeGroup.add(flagGroup);

    // 11. Rich World Landmarks & Floating Atmosphere Motes
    this.buildWorldScenery(theme);
    this.buildAmbientMotes(theme);

    const startAim = Math.atan2(hole.cup.z - hole.tee.z, hole.cup.x - hole.tee.x);
    this.camYaw = startAim + Math.PI;
    this.camTarget.set(hole.tee.x, teeY + 0.15, hole.tee.z);
  }

  private buildWorldScenery(theme: WorldThemeDef): void {
    const { minX, maxX, minZ, maxZ, cx, cz } = this.holeBounds;
    const spots: { x: number; z: number; s: number }[] = [
      { x: minX - 3.0, z: minZ - 1.8, s: 1.05 },
      { x: maxX + 3.2, z: minZ - 2.0, s: 1.2 },
      { x: minX - 3.6, z: cz - 0.6, s: 0.98 },
      { x: maxX + 3.5, z: cz + 1.4, s: 1.12 },
      { x: minX - 2.9, z: maxZ + 2.0, s: 1.08 },
      { x: maxX + 3.0, z: maxZ + 2.2, s: 0.95 },
      { x: cx - 4.4, z: minZ - 4.5, s: 1.35 },
      { x: cx + 4.6, z: minZ - 4.2, s: 1.3 },
      { x: minX - 5.5, z: cz + 3.2, s: 1.25 },
      { x: maxX + 5.4, z: cz - 3.4, s: 1.22 },
    ];

    // Stylized floating 3D sky clouds for sunlit outdoor worlds!
    if (!theme.isNeon) {
      const cloudMat = new THREE.MeshStandardMaterial({
        color: theme.id === 'sahara' ? 0xfed7aa : 0xffffff,
        roughness: 0.95,
        transparent: true,
        opacity: 0.86,
      });
      for (let c = 0; c < 6; c += 1) {
        const cloud = new THREE.Group();
        const angle = (c / 6) * Math.PI * 2;
        const rad = 18 + (c % 2) * 7;
        const baseY = 9.5 + (c % 3) * 2.2;
        cloud.position.set(cx + Math.cos(angle) * rad, baseY, cz + Math.sin(angle) * rad);
        for (let p = 0; p < 4; p += 1) {
          const puff = new THREE.Mesh(
            new THREE.SphereGeometry(1.1 + (p === 1 ? 0.55 : 0), 10, 8),
            cloudMat,
          );
          puff.position.set((p - 1.5) * 0.95, (p % 2) * 0.32, (p % 3 - 1) * 0.35);
          puff.scale.set(1.2, 0.72, 0.95);
          cloud.add(puff);
        }
        this.holeGroup.add(cloud);
        this.floatingProps.push({ obj: cloud, baseY, phase: c * 1.1, rotSpeed: 0.04 });
      }
    }

    for (let i = 0; i < spots.length; i += 1) {
      const sp = spots[i];
      const prop = new THREE.Group();
      prop.position.set(sp.x, -0.34, sp.z);
      prop.scale.setScalar(sp.s);

      if (theme.propStyle === 'meadows') {
        // Layered rocky moss island + rich multi-tier pine & oak trees + boulders + glowing park lamps!
        const island = new THREE.Mesh(
          new THREE.CylinderGeometry(1.35, 1.65, 0.44, 14),
          new THREE.MeshStandardMaterial({ color: 0x1e6b3e, roughness: 0.88 }),
        );
        island.position.y = 0.14;
        island.receiveShadow = true;
        prop.add(island);

        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.45, 0),
          new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
        );
        rock.position.set(0.65, 0.44, 0.42);
        rock.scale.set(1.2, 0.7, 0.9);
        prop.add(rock);

        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.22, 1.1, 8),
          new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.9 }),
        );
        trunk.position.y = 0.82;
        trunk.castShadow = true;
        prop.add(trunk);

        const greens = [0x14532d, 0x15803d, 0x22c55e];
        for (let tier = 0; tier < 3; tier += 1) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.96 - tier * 0.22, 1.3 - tier * 0.16, 9),
            new THREE.MeshStandardMaterial({ color: greens[tier], roughness: 0.78 }),
          );
          cone.position.y = 1.55 + tier * 0.72;
          cone.castShadow = true;
          prop.add(cone);
        }

        if (i % 3 === 0) {
          // Warm resort garden lantern post
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.04, 0.055, 1.4, 8),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 }),
          );
          post.position.set(-0.72, 1.0, 0.55);
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xfef08a }),
          );
          bulb.position.set(-0.72, 1.75, 0.55);
          prop.add(post, bulb);
        }
      } else if (theme.propStyle === 'sahara') {
        const dune = new THREE.Mesh(
          new THREE.CylinderGeometry(1.4, 1.8, 0.48, 12),
          new THREE.MeshStandardMaterial({ color: 0xd9a05b, roughness: 0.94 }),
        );
        dune.position.y = 0.16;
        prop.add(dune);

        if (i % 3 === 0) {
          // Stepped sandstone pyramid landmark!
          const sandStone = new THREE.MeshStandardMaterial({ color: 0xc28446, roughness: 0.85 });
          for (let s = 0; s < 4; s += 1) {
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(1.75 - s * 0.38, 0.42, 1.75 - s * 0.38),
              sandStone,
            );
            box.position.y = 0.55 + s * 0.4;
            box.castShadow = true;
            prop.add(box);
          }
          const goldTip = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.42, 4),
            new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.2 }),
          );
          goldTip.position.y = 2.15;
          goldTip.rotation.y = Math.PI / 4;
          prop.add(goldTip);
        } else if (i % 3 === 1) {
          // Ancient sandstone column ruin + glowing temple brazier
          const colMat = new THREE.MeshStandardMaterial({ color: 0xd6a671, roughness: 0.82 });
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 2.0, 10), colMat);
          pillar.position.set(-0.35, 1.35, 0);
          pillar.castShadow = true;
          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.18, 0.42, 8),
            new THREE.MeshBasicMaterial({ color: 0xfb923c }),
          );
          flame.position.set(-0.35, 2.55, 0);
          prop.add(pillar, flame);
        } else {
          // Saguaro cactus cluster
          const cMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.8 });
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 1.85, 10), cMat);
          body.position.y = 1.25;
          body.castShadow = true;
          const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.72, 8), cMat);
          armL.position.set(-0.3, 1.48, 0);
          armL.rotation.z = 0.35;
          const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.65, 8), cMat);
          armR.position.set(0.3, 1.22, 0);
          armR.rotation.z = -0.35;
          prop.add(body, armL, armR);
        }
      } else if (theme.propStyle === 'cyberputt') {
        // Towering cyberpunk neon monolith + floating rotating wireframe diamond!
        const col = i % 2 === 0 ? 0x22d3ee : 0xf43f5e;
        const h = 2.8 + (i % 3) * 1.1;
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, h, 0.62),
          new THREE.MeshStandardMaterial({ color: 0x0b1024, roughness: 0.22, metalness: 0.75 }),
        );
        pillar.position.y = h * 0.5;
        pillar.castShadow = true;
        prop.add(pillar);

        for (let b = 0; b < 3; b += 1) {
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(0.66, 0.08, 0.66),
            new THREE.MeshBasicMaterial({ color: col }),
          );
          band.position.y = 0.8 + b * 0.85;
          prop.add(band);
        }

        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshBasicMaterial({ color: col, wireframe: true }),
        );
        gem.position.set(sp.x, h + 0.75, sp.z);
        this.holeGroup.add(gem);
        this.floatingProps.push({ obj: gem, baseY: h + 0.75, phase: i * 0.9, rotSpeed: 0.85 });
      } else {
        // Pirate's Cove: Tropical palm islands, rum barrels & glowing harbor lanterns!
        const sandBank = new THREE.Mesh(
          new THREE.CylinderGeometry(1.3, 1.65, 0.44, 14),
          new THREE.MeshStandardMaterial({ color: 0xe6c88a, roughness: 0.9 }),
        );
        sandBank.position.y = 0.14;
        prop.add(sandBank);

        // Curved segmented palm trunk + coconut cluster + lush curved fronds
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.88 });
        const leanDir = i % 2 === 0 ? 1 : -1;
        let topX = 0;
        for (let seg = 0; seg < 4; seg += 1) {
          const sMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14 - seg * 0.018, 0.18 - seg * 0.018, 0.62, 8),
            trunkMat,
          );
          sMesh.position.set(leanDir * seg * 0.13, 0.55 + seg * 0.54, 0);
          sMesh.rotation.z = -leanDir * (0.1 + seg * 0.06);
          sMesh.castShadow = true;
          prop.add(sMesh);
          topX = leanDir * (seg + 0.5) * 0.13;
        }
        const topY = 2.68;

        const frondMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.68 });
        for (let f = 0; f < 6; f += 1) {
          const a = (f / 6) * Math.PI * 2;
          const frond = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 1.35), frondMat);
          frond.position.set(topX + Math.sin(a) * 0.58, topY - 0.06, Math.cos(a) * 0.58);
          frond.rotation.y = a;
          frond.rotation.x = 0.42;
          frond.castShadow = true;
          prop.add(frond);
        }

        // Wooden rum barrel + glowing harbor lantern on alternate islands
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.2, 0.48, 10),
          new THREE.MeshStandardMaterial({ color: 0x5c3417, roughness: 0.82 }),
        );
        barrel.position.set(-leanDir * 0.65, 0.54, 0.45);
        prop.add(barrel);

        if (i % 2 === 0) {
          const lantern = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xfde047 }),
          );
          lantern.position.set(-leanDir * 0.65, 0.9, 0.45);
          prop.add(lantern);
        }
      }

      this.holeGroup.add(prop);
    }

    // Distant iconic miniature Pirate Galleon anchored peacefully in the bay for Pirate's Cove!
    if (theme.propStyle === 'pirates') {
      const ship = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x4a2c16, roughness: 0.82 });
      const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.85, 1.25), hullMat);
      hull.position.y = 0.35;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.2, 4), hullMat);
      bow.rotation.z = -Math.PI / 2;
      bow.position.set(2.05, 0.45, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.0, 8), hullMat);
      mast.position.set(0.1, 1.85, 0);
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 1.6), sailMat);
      sail.position.set(0.15, 2.05, 0);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.28, 0.04),
        new THREE.MeshBasicMaterial({ color: 0x111827 }),
      );
      flag.position.set(-0.15, 3.25, 0);
      ship.add(hull, bow, mast, sail, flag);
      ship.position.set(maxX + 8.5, -0.32, minZ - 4.5);
      ship.rotation.y = -0.65;
      this.holeGroup.add(ship);
      this.floatingProps.push({ obj: ship, baseY: -0.32, phase: 0.4, rotSpeed: 0 });
    }
  }

  private buildAmbientMotes(theme: WorldThemeDef): void {
    const { minX, maxX, minZ, maxZ } = this.holeBounds;
    const moteColor =
      theme.id === 'cyberputt'
        ? 0x22d3ee
        : theme.id === 'sahara'
        ? 0xfde047
        : theme.id === 'pirates'
        ? 0xa5f3fc
        : 0xfef08a;
    const moteGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const moteMat = new THREE.MeshBasicMaterial({
      color: moteColor,
      transparent: true,
      opacity: 0.65,
    });

    for (let i = 0; i < 24; i += 1) {
      const mx = minX - 2 + Math.random() * (maxX - minX + 4);
      const mz = minZ - 2 + Math.random() * (maxZ - minZ + 4);
      const my = 0.6 + Math.random() * 2.8;
      const mesh = new THREE.Mesh(moteGeo, moteMat);
      mesh.position.set(mx, my, mz);
      this.holeGroup.add(mesh);
      this.ambientMotes.push({
        mesh,
        baseX: mx,
        baseY: my,
        baseZ: mz,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 0.9,
      });
    }
  }

  public spawnEventVfx(events: GolfEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'wall' || ev.type === 'bumper') {
        const col = ev.type === 'bumper' ? ev.color : '#fef08a';
        const count = ev.type === 'bumper' ? 14 : 7;
        for (let i = 0; i < count; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.14, ev.z, col, 2.7, 0.38, 6.2);
        }
      } else if (ev.type === 'sand') {
        for (let i = 0; i < 5; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.08, ev.z, '#f3cb85', 1.5, 0.35, 5);
        }
      } else if (ev.type === 'water') {
        for (let i = 0; i < 22; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.12, ev.z, i % 3 === 0 ? '#ffffff' : '#38bdf8', 3.6, 0.7, 9);
        }
      } else if (ev.type === 'portal') {
        for (let i = 0; i < 16; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.2, ev.z, ev.color, 3.0, 0.48, 2);
          this.spawnParticle(ev.destX, ev.y + 0.2, ev.destZ, ev.color, 3.0, 0.48, 2);
        }
      } else if (ev.type === 'cup') {
        const colors = ['#34d399', '#fbbf24', '#38bdf8', '#f43f5e', '#ffffff'];
        for (let i = 0; i < 42; i += 1) {
          this.spawnParticle(
            ev.x,
            ev.y + 0.24,
            ev.z,
            colors[i % colors.length],
            4.5,
            1.15,
            7.5,
          );
        }
      }
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    color: string,
    speed: number,
    maxLife: number,
    gravity: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.position.set(x, y, z);
    const a = Math.random() * Math.PI * 2;
    const hSpd = speed * (0.35 + Math.random() * 0.65);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx: Math.cos(a) * hSpd,
      vy: speed * (0.5 + Math.random() * 0.72),
      vz: Math.sin(a) * hSpd,
      life: maxLife,
      maxLife,
      gravity,
    });
  }

  public renderFrame(params: {
    hole: HoleDef;
    players: PlayerSlot[];
    activePlayerIndex: number;
    playerSkin: BallSkinDef;
    trailStyle: TrailStyleDef;
    cameraMode: CameraViewMode;
    showAim: boolean;
    aimAngle: number;
    pullPower: number;
    putterSwing: number;
    aimPoints: Vec2[];
    isRolling: boolean;
    dt: number;
    timeSec: number;
  }): void {
    const {
      hole,
      players,
      activePlayerIndex,
      playerSkin,
      trailStyle,
      cameraMode,
      showAim,
      aimAngle,
      pullPower,
      putterSwing,
      aimPoints,
      isRolling,
      dt,
      timeSec,
    } = params;

    // 1. Living World Animations: scrolling water caustics, waving cloth flag, boost strips, portals, clouds & motes!
    if (this.waterTex) {
      this.waterTex.offset.x = (timeSec * 0.04) % 1;
      this.waterTex.offset.y = (timeSec * 0.025) % 1;
    }
    for (const pt of this.poolWaterTextures) {
      pt.offset.x = (timeSec * 0.09) % 1;
      pt.offset.y = (timeSec * 0.06) % 1;
    }
    for (const tex of this.boostTextures) {
      tex.offset.y -= dt * 2.1;
    }
    for (const pv of this.portalVisuals) {
      pv.vortexA.rotation.z = timeSec * 2.8;
      pv.vortexB.rotation.z = -timeSec * 2.8;
      const pulse = 1 + Math.sin(timeSec * 5) * 0.04;
      pv.ringOuter.scale.setScalar(pulse);
    }

    // Real multi-vertex billowing flag cloth wave!
    if (this.flagClothGeo && this.flagBasePositions) {
      const posAttr = this.flagClothGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i += 1) {
        const bx = this.flagBasePositions[i * 3];
        const by = this.flagBasePositions[i * 3 + 1];
        const wave = Math.sin(bx * 6.5 - timeSec * 5.8) * bx * 0.14;
        posAttr.setXYZ(i, bx, by, wave);
      }
      posAttr.needsUpdate = true;
    }

    for (const fp of this.floatingProps) {
      fp.obj.position.y = fp.baseY + Math.sin(timeSec * 1.4 + fp.phase) * 0.14;
      if (fp.rotSpeed > 0) {
        fp.obj.rotation.y += fp.rotSpeed * dt;
      }
    }

    for (const am of this.ambientMotes) {
      am.mesh.position.x = am.baseX + Math.sin(timeSec * am.speed + am.phase) * 0.45;
      am.mesh.position.y = am.baseY + Math.cos(timeSec * am.speed * 0.8 + am.phase) * 0.28;
      am.mesh.position.z = am.baseZ + Math.cos(timeSec * am.speed * 0.6 + am.phase) * 0.45;
    }

    for (let i = 0; i < hole.movers.length; i += 1) {
      const m = hole.movers[i];
      const vis = this.moverVisuals[i];
      if (!vis) continue;
      const tf = getMoverTransform(m, timeSec);
      const md = sampleDeck(hole, m.x, m.z);
      const my = md.onDeck ? md.y : 0;

      if (m.kind === 'windmill') {
        if (vis.bladeHub) {
          vis.bladeHub.rotation.z = timeSec * m.speed + (m.phase ?? 0);
        }
        const paddle = vis.group.getObjectByName('windmillPaddle');
        if (paddle) {
          paddle.position.x = tf.cx - m.x;
        }
      } else {
        vis.group.position.set(tf.cx, my, tf.cz);
        vis.group.rotation.y = -tf.angle;
      }
    }

    // 2. Glossy Clearcoat 3D Golf Balls & Contact AO Shadows
    const activePlayer = players[activePlayerIndex] ?? players[0];
    const activeIds = new Set<number>();

    for (let i = 0; i < players.length; i += 1) {
      const pl = players[i];
      activeIds.add(pl.id);
      let mesh = this.ballMeshes.get(pl.id);
      let shadow = this.ballShadows.get(pl.id);
      const isPrimaryHuman = i === 0 && !pl.isAi;

      if (!mesh) {
        const mat = new THREE.MeshPhysicalMaterial({
          map: isPrimaryHuman ? getBallSkinTexture(playerSkin) : null,
          color: isPrimaryHuman ? 0xffffff : new THREE.Color(pl.color),
          roughness: 0.16,
          metalness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.35,
        });
        mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 26, 22), mat);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.ballMeshes.set(pl.id, mesh);

        const sGeo = new THREE.CircleGeometry(BALL_R * 1.15, 20);
        sGeo.rotateX(-Math.PI / 2);
        shadow = new THREE.Mesh(
          sGeo,
          new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
          }),
        );
        this.scene.add(shadow);
        this.ballShadows.set(pl.id, shadow);
      } else if (isPrimaryHuman) {
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        const desiredTex = getBallSkinTexture(playerSkin);
        if (mat.map !== desiredTex) {
          mat.map = desiredTex;
          mat.color.setHex(0xffffff);
          mat.needsUpdate = true;
        }
      }

      const b = pl.ball;
      // Keep active player's ball visibly resting inside the deep recessed white cup!
      const hidden = pl.finishedHole && b.cupDropProgress >= 1 && i !== activePlayerIndex;
      mesh.visible = !hidden;
      mesh.position.set(b.x, b.y + BALL_R, b.z);
      mesh.quaternion.set(b.quat.x, b.quat.y, b.quat.z, b.quat.w);

      if (shadow) {
        shadow.visible = !hidden && !b.inCup && b.outOfBoundsTimer <= 0;
        shadow.position.set(b.x, b.y + 0.015, b.z);
      }
    }

    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.ballMeshes.delete(id);
        const s = this.ballShadows.get(id);
        if (s) {
          this.scene.remove(s);
          this.ballShadows.delete(id);
        }
      }
    }

    if (activePlayer) {
      this.ballGlowLight.position.set(
        activePlayer.ball.x,
        activePlayer.ball.y + 0.6,
        activePlayer.ball.z,
      );
    }

    // Lift flagstick smoothly when ball approaches the hole!
    if (this.flagGroup && activePlayer) {
      const dCup = Math.hypot(
        activePlayer.ball.x - hole.cup.x,
        activePlayer.ball.z - hole.cup.z,
      );
      const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
      const baseY = cupDeck.onDeck ? cupDeck.y : 0;
      const targetLift = dCup < 1.35 ? 1.25 : 0;
      this.flagGroup.position.y +=
        (baseY + targetLift - this.flagGroup.position.y) * Math.min(1, dt * 8);
    }

    // 3. Ball Motion Trail
    if (activePlayer && isRolling && !activePlayer.ball.inCup) {
      const b = activePlayer.ball;
      const last = this.trailHistory[0];
      if (!last || last.distanceToSquared(new THREE.Vector3(b.x, b.y + BALL_R, b.z)) > 0.016) {
        this.trailHistory.unshift(new THREE.Vector3(b.x, b.y + BALL_R, b.z));
        if (this.trailHistory.length > this.trailDots.length) {
          this.trailHistory.pop();
        }
      }
    } else if (this.trailHistory.length > 0) {
      this.trailHistory.pop();
    }

    for (let i = 0; i < this.trailDots.length; i += 1) {
      const dot = this.trailDots[i];
      const pt = this.trailHistory[i];
      if (pt) {
        const frac = 1 - i / this.trailDots.length;
        dot.visible = true;
        dot.position.copy(pt);
        dot.scale.setScalar(0.32 + frac * 0.74);
        const mat = dot.material as THREE.MeshBasicMaterial;
        mat.color.set(
          trailStyle.secondary && i % 2 === 1 ? trailStyle.secondary : trailStyle.color,
        );
        mat.opacity = frac * 0.58;
      } else {
        dot.visible = false;
      }
    }

    // 4. Aim Preview Beads & Animated Milled Putter
    if (showAim && activePlayer && !activePlayer.ball.inCup) {
      const b = activePlayer.ball;
      const pColor =
        pullPower > 0.76 ? 0xf43f5e : pullPower > 0.42 ? 0xfbbf24 : 0x34d399;

      for (let i = 0; i < this.aimDots.length; i += 1) {
        const dot = this.aimDots[i];
        if (i < aimPoints.length - 1) {
          const pt = aimPoints[i + 1];
          const d = sampleDeck(hole, pt.x, pt.z);
          dot.visible = true;
          dot.position.set(pt.x, (d.onDeck ? d.y : b.y) + 0.075, pt.z);
          const fade = 1 - i / Math.max(1, aimPoints.length);
          dot.scale.setScalar(0.58 + fade * 0.58);
          const mat = dot.material as THREE.MeshBasicMaterial;
          mat.color.setHex(pColor);
          mat.opacity = 0.38 + fade * 0.58;
        } else {
          dot.visible = false;
        }
      }

      const backOffset = 0.24 + pullPower * 0.65 - putterSwing * 0.42;
      this.putterGroup.visible = true;
      this.putterGroup.position.set(
        b.x - Math.cos(aimAngle) * backOffset,
        b.y + 0.02,
        b.z - Math.sin(aimAngle) * backOffset,
      );
      this.putterGroup.rotation.y = -aimAngle;
      this.putterGroup.rotation.z = pullPower * 0.32 - putterSwing * 0.45;
    } else {
      for (const dot of this.aimDots) dot.visible = false;
      this.putterGroup.visible = false;
    }

    // 5. Update 3D Particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const frac = p.life / p.maxLife;
      p.mesh.scale.setScalar(0.3 + frac * 0.8);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
    }

    // 6. Smooth Camera Tracking (Follow 3D vs Eagle Eye Top-Down Map)
    if (cameraMode === 'overview') {
      const spanX = this.holeBounds.maxX - this.holeBounds.minX + 3.2;
      const spanZ = this.holeBounds.maxZ - this.holeBounds.minZ + 3.2;
      const desiredH = Math.max(12.5, Math.max(spanX, spanZ) * 1.18);
      const goalPos = new THREE.Vector3(this.holeBounds.cx, desiredH, this.holeBounds.cz + 1.8);
      const goalTgt = new THREE.Vector3(this.holeBounds.cx, 0, this.holeBounds.cz);
      const k = 1 - Math.exp(-7 * dt);
      this.camPos.lerp(goalPos, k);
      this.camTarget.lerp(goalTgt, k);
    } else if (activePlayer) {
      const b = activePlayer.ball;
      const goalTgt = new THREE.Vector3(b.x, b.y + 0.25, b.z);
      const horiz = Math.cos(this.camPitch) * this.camDist;
      const vert = Math.sin(this.camPitch) * this.camDist;
      const goalPos = new THREE.Vector3(
        goalTgt.x + Math.cos(this.camYaw) * horiz,
        goalTgt.y + vert,
        goalTgt.z + Math.sin(this.camYaw) * horiz,
      );
      const k = 1 - Math.exp(-9 * dt);
      this.camPos.lerp(goalPos, k);
      this.camTarget.lerp(goalTgt, k);
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // 7. Automatic Camera Occlusion Transparency for Tall Windmills!
    // Whenever the camera passes behind or looks through a windmill toward your ball, smoothly
    // ghost-fade the tower & roof so your view of the ball and cup is NEVER obstructed!
    if (activePlayer) {
      const ax = this.camPos.x;
      const az = this.camPos.z;
      const bx = activePlayer.ball.x;
      const bz = activePlayer.ball.z;
      const abx = bx - ax;
      const abz = bz - az;
      const abLenSq = Math.max(1e-4, abx * abx + abz * abz);

      for (let i = 0; i < hole.movers.length; i += 1) {
        const m = hole.movers[i];
        const vis = this.moverVisuals[i];
        if (!vis || !vis.occluderMats) continue;

        const t = Math.max(0, Math.min(1, ((m.x - ax) * abx + (m.z - az) * abz) / abLenSq));
        const px = ax + abx * t;
        const pz = az + abz * t;
        const distToRay = Math.hypot(m.x - px, m.z - pz);
        const distToCam = Math.hypot(m.x - ax, m.z - az);

        const blocking =
          cameraMode === 'follow' &&
          ((t > 0.02 && t < 0.96 && distToRay < 1.95) || distToCam < 2.6);

        const targetOp = blocking ? 0.12 : 1.0;
        const curOp = vis.occlusionOpacity ?? 1;
        const nextOp = curOp + (targetOp - curOp) * Math.min(1, dt * 12);
        vis.occlusionOpacity = nextOp;

        for (const mat of vis.occluderMats) {
          mat.opacity = nextOp;
          mat.depthWrite = nextOp > 0.65;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.envRenderTarget.dispose();
    this.renderer.dispose();
  }
}
