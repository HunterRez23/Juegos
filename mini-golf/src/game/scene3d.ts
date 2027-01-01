import * as THREE from 'three';
import {
  createBoostArrowTexture,
  getBallSkinTexture,
  getWorldTurfTexture,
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
}

interface PortalVisual {
  vortexA: THREE.Mesh;
  vortexB: THREE.Mesh;
}

function buildSlopedDeckGeometry(deck: DeckRect): THREE.BufferGeometry {
  const hw = deck.w / 2;
  const hd = deck.d / 2;
  const y0 = deck.yStart ?? 0;
  const y1 = deck.yEnd ?? y0;
  const baseBot = -0.58;

  // Top 4 corners: NW (-x, -z), NE (+x, -z), SE (+x, +z), SW (-x, +z)
  let yNW = y0;
  let yNE = y0;
  let ySE = y0;
  let ySW = y0;

  if (deck.slopeDir === '+x') {
    yNW = y0;
    ySW = y0;
    yNE = y1;
    ySE = y1;
  } else if (deck.slopeDir === '-x') {
    yNE = y0;
    ySE = y0;
    yNW = y1;
    ySW = y1;
  } else if (deck.slopeDir === '+z') {
    yNW = y0;
    yNE = y0;
    ySW = y1;
    ySE = y1;
  } else if (deck.slopeDir === '-z') {
    ySW = y0;
    ySE = y0;
    yNW = y1;
    yNE = y1;
  }

  const xL = -hw;
  const xR = hw;
  const zN = -hd;
  const zS = hd;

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

  // Top surface (counter-clockwise looking down +Y)
  pushQuad([xL, yNW, zN], [xL, ySW, zS], [xR, ySE, zS], [xR, yNE, zN], deck.w * 0.45, deck.d * 0.45);
  // 4 outer skirt sides
  pushQuad([xL, baseBot, zS], [xR, baseBot, zS], [xR, ySE, zS], [xL, ySW, zS], 1, 1);
  pushQuad([xR, baseBot, zN], [xL, baseBot, zN], [xL, yNW, zN], [xR, yNE, zN], 1, 1);
  pushQuad([xL, baseBot, zN], [xL, baseBot, zS], [xL, ySW, zS], [xL, yNW, zN], 1, 1);
  pushQuad([xR, baseBot, zS], [xR, baseBot, zN], [xR, yNE, zN], [xR, ySE, zS], 1, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export class MiniGolfScene3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private ambientLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private waterMesh: THREE.Mesh;

  private holeGroup = new THREE.Group();
  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballShadows = new Map<number, THREE.Mesh>();
  private moverVisuals: MoverVisual[] = [];
  private portalVisuals: PortalVisual[] = [];
  private boostTextures: THREE.CanvasTexture[] = [];
  private flagGroup: THREE.Group | null = null;
  private flagCloth: THREE.Mesh | null = null;

  // Aim preview dots + putter club + ball rolling trail
  private aimDots: THREE.Mesh[] = [];
  private trailDots: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private putterGroup = new THREE.Group();
  private particles: Particle3D[] = [];
  private particleGeo = new THREE.SphereGeometry(0.055, 6, 6);

  private holeBounds = { minX: -4, maxX: 4, minZ: -6, maxZ: 6, cx: 0, cz: 0 };

  // Smooth camera rig state
  public camYaw = Math.PI * 0.5;
  public camPitch = 0.56;
  public camDist = 6.2;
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
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f2838');
    this.scene.fog = new THREE.Fog('#163d47', 20, 56);

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 140);

    this.ambientLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.75);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6dc, 1.35);
    this.sunLight.position.set(10, 18, 9);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 48;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // Wide surrounding ocean / horizon water surface
    const waterGeo = new THREE.PlaneGeometry(140, 140);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0a4b63,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = -0.34;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    this.scene.add(this.holeGroup);
    this.buildAimAndPutter();
  }

  private buildAimAndPutter(): void {
    // 26 dotted aim preview spheres
    const dotGeo = new THREE.SphereGeometry(0.055, 10, 10);
    for (let i = 0; i < 26; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(dotGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.aimDots.push(mesh);
    }

    // 18 ball rolling ribbon spheres
    const trailGeo = new THREE.SphereGeometry(0.065, 8, 8);
    for (let i = 0; i < 18; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.5,
      });
      const mesh = new THREE.Mesh(trailGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.trailDots.push(mesh);
    }

    // Sleek 3D metallic golf putter!
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.85,
      roughness: 0.2,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.28,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.85,
    });

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.32), headMat);
    head.position.set(0, 0.07, 0);
    head.castShadow = true;

    const faceAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.05, 0.22),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    faceAccent.position.set(0.05, 0.07, 0);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 1.35, 10), shaftMat);
    shaft.position.set(0, 0.74, -0.05);
    shaft.rotation.x = 0.09;
    shaft.castShadow = true;

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.021, 0.36, 10), gripMat);
    grip.position.set(0, 1.26, -0.1);
    grip.rotation.x = 0.09;

    this.putterGroup.add(head, faceAccent, shaft, grip);
    this.putterGroup.visible = false;
    this.scene.add(this.putterGroup);
  }

  public resize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(0.2, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  /**
   * Rebuilds the complete 3D diorama for a given hole (decks, ramps, extruded walls,
   * windmills, sliders, portals, bumpers, sand, water, boost strips, cup/flag, and scenery!).
   */
  public loadHole(hole: HoleDef): void {
    this.trailHistory = [];

    // Clear previous hole geometry cleanly
    while (this.holeGroup.children.length > 0) {
      const child = this.holeGroup.children[0];
      this.holeGroup.remove(child);
    }
    this.moverVisuals = [];
    this.portalVisuals = [];
    this.boostTextures = [];
    this.flagGroup = null;
    this.flagCloth = null;

    const theme = WORLD_THEMES[hole.worldId];
    this.scene.background = new THREE.Color(theme.skyTop);
    this.scene.fog = new THREE.Fog(theme.fogColor, 22, 60);
    this.ambientLight.intensity = theme.ambientLight;
    this.sunLight.color.setHex(theme.sunColor);
    (this.waterMesh.material as THREE.MeshStandardMaterial).color.set(theme.waterDeep);

    // Compute hole bounding box for overview camera & exterior prop placement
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

    // 1. Playable Decks & Sloped Ramps
    const turfTex = getWorldTurfTexture(theme);
    const turfMat = new THREE.MeshStandardMaterial({
      map: turfTex,
      roughness: theme.isNeon ? 0.35 : 0.78,
      metalness: theme.isNeon ? 0.25 : 0.02,
    });
    for (const deck of hole.decks) {
      const geo = buildSlopedDeckGeometry(deck);
      const mesh = new THREE.Mesh(geo, turfMat);
      mesh.position.set(deck.x, 0, deck.z);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.holeGroup.add(mesh);
    }

    // 2. Extruded Walls & Angled Bank Deflectors (ride smoothly along ramp heights!)
    const wallMat = new THREE.MeshStandardMaterial({
      color: theme.wallColor,
      roughness: theme.isNeon ? 0.3 : 0.62,
      metalness: theme.isNeon ? 0.35 : 0.08,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: theme.wallCapColor,
      emissive: theme.isNeon ? new THREE.Color(theme.wallCapColor) : new THREE.Color(0x000000),
      emissiveIntensity: theme.isNeon ? 0.55 : 0,
      roughness: 0.32,
      metalness: 0.2,
    });
    const bankMat = new THREE.MeshStandardMaterial({
      color: theme.bankAccent,
      emissive: new THREE.Color(theme.bankAccent),
      emissiveIntensity: theme.isNeon ? 0.65 : 0.16,
      roughness: 0.28,
      metalness: 0.3,
    });

    for (const w of hole.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.02) continue;

      const s1 = sampleDeck(hole, w.x1, w.z1);
      const s2 = sampleDeck(hole, w.x2, w.z2);
      const y1 = s1.onDeck ? s1.y : 0;
      const y2 = s2.onDeck ? s2.y : 0;
      const wallH = w.height ?? 0.32;
      const avgY = (y1 + y2) * 0.5;
      const slopeAngle = Math.atan2(y2 - y1, len);
      const yaw = -Math.atan2(dz, dx);

      const group = new THREE.Group();
      group.position.set((w.x1 + w.x2) * 0.5, avgY, (w.z1 + w.z2) * 0.5);
      group.rotation.y = yaw;
      group.rotation.z = slopeAngle;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.14, wallH, 0.16),
        w.isBank ? bankMat : wallMat,
      );
      body.position.y = wallH * 0.5 - 0.02;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.16, 0.045, 0.19),
        w.isBank ? bankMat : capMat,
      );
      cap.position.y = wallH;
      group.add(cap);

      this.holeGroup.add(group);
    }

    // 3. Tee Pad Mat
    const teeDeck = sampleDeck(hole, hole.tee.x, hole.tee.z);
    const teeY = (teeDeck.onDeck ? teeDeck.y : 0) + 0.008;
    const teeMat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.014, 0.52),
      new THREE.MeshStandardMaterial({
        color: theme.isNeon ? 0x1e293b : 0x14532d,
        roughness: 0.9,
      }),
    );
    teeMat.position.set(hole.tee.x, teeY, hole.tee.z);
    teeMat.receiveShadow = true;
    this.holeGroup.add(teeMat);

    // 4. Sand Bunkers
    const sandMat = new THREE.MeshStandardMaterial({
      color: theme.sandColor,
      roughness: 0.96,
      metalness: 0,
    });
    for (const sz of hole.sandZones) {
      const sd = sampleDeck(hole, sz.x, sz.z);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sz.w, 0.024, sz.d), sandMat);
      mesh.position.set(sz.x, (sd.onDeck ? sd.y : 0) + 0.005, sz.z);
      mesh.receiveShadow = true;
      this.holeGroup.add(mesh);
    }

    // 5. Explicit Water Pools
    const poolWaterMat = new THREE.MeshStandardMaterial({
      color: theme.waterColor,
      emissive: theme.isNeon ? new THREE.Color(theme.waterColor) : new THREE.Color(0x000000),
      emissiveIntensity: theme.isNeon ? 0.35 : 0,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.92,
    });
    for (const wz of hole.waterZones) {
      const wd = sampleDeck(hole, wz.x, wz.z);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(wz.w, 0.03, wz.d), poolWaterMat);
      mesh.position.set(wz.x, (wd.onDeck ? wd.y : 0) + 0.006, wz.z);
      this.holeGroup.add(mesh);
    }

    // 6. Glowing Animated Boost Pads
    for (const bz of hole.boostZones) {
      const bd = sampleDeck(hole, bz.x, bz.z);
      const tex = createBoostArrowTexture(theme.isNeon ? '#22d3ee' : '#34d399');
      tex.repeat.set(1, Math.max(1, Math.round(Math.max(bz.w, bz.d))));
      this.boostTextures.push(tex);
      const padMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.92,
      });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(bz.w, bz.d), padMat);
      pad.rotation.x = -Math.PI / 2;
      // Rotate pad so chevron points cleanly along (dirX, dirZ)
      pad.rotation.z = Math.atan2(-bz.dirX, -bz.dirZ);
      pad.position.set(bz.x, (bd.onDeck ? bd.y : 0) + 0.016, bz.z);
      this.holeGroup.add(pad);
    }

    // 7. Pinball / Cannon Round Bumpers
    for (const b of hole.bumpers) {
      const bd = sampleDeck(hole, b.x, b.z);
      const by = bd.onDeck ? bd.y : 0;
      const col = b.color ?? theme.bankAccent;
      const group = new THREE.Group();
      group.position.set(b.x, by, b.z);

      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r, b.r * 1.04, 0.28, 24),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: new THREE.Color(col),
          emissiveIntensity: theme.isNeon ? 0.55 : 0.14,
          roughness: 0.22,
          metalness: 0.28,
        }),
      );
      cyl.position.y = 0.14;
      cyl.castShadow = true;
      group.add(cyl);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(b.r * 0.78, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.3 }),
      );
      cap.position.y = 0.26;
      group.add(cap);

      this.holeGroup.add(group);
    }

    // 8. Animated Movers (Windmills, Sliders, Spinners)
    for (const m of hole.movers) {
      const md = sampleDeck(hole, m.x, m.z);
      const my = md.onDeck ? md.y : 0;
      const group = new THREE.Group();
      group.position.set(m.x, my, m.z);

      if (m.kind === 'windmill') {
        // Charming 3D Windmill Tower straddling the tunnel + 4 spinning blades!
        const towerMat = new THREE.MeshStandardMaterial({
          color: theme.id === 'pirates' ? 0x78350f : 0xd97706,
          roughness: 0.65,
        });
        const roofMat = new THREE.MeshStandardMaterial({
          color: theme.id === 'pirates' ? 0x991b1b : 0xb91c1c,
          roughness: 0.55,
        });
        // Two side arch piers leaving a clean doorway right at center!
        for (const sx of [-m.halfW - 0.24, m.halfW + 0.24]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.3, 0.56), towerMat);
          pier.position.set(sx, 0.65, -0.15);
          pier.castShadow = true;
          group.add(pier);
        }
        const upperTower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.62, 0.95, 1.55, 8),
          towerMat,
        );
        upperTower.position.set(0, 1.95, -0.15);
        upperTower.castShadow = true;
        group.add(upperTower);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.85, 8), roofMat);
        roof.position.set(0, 3.12, -0.15);
        roof.castShadow = true;
        group.add(roof);

        const bladeHub = new THREE.Group();
        bladeHub.position.set(0, 1.58, 0.28);
        const sailMat = new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          roughness: 0.4,
        });
        const sparMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 });
        for (let i = 0; i < 4; i += 1) {
          const arm = new THREE.Group();
          arm.rotation.z = (i * Math.PI) / 2;
          const spar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.45, 0.08), sparMat);
          spar.position.y = 0.72;
          const sail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 0.03), sailMat);
          sail.position.set(0.14, 0.86, 0);
          sail.castShadow = true;
          arm.add(spar, sail);
          bladeHub.add(arm);
        }
        group.add(bladeHub);

        // Moving floor blocker paddle synced cleanly to physics!
        const paddle = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 0.88, 0.34, m.halfD * 2),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0x78350f,
            emissiveIntensity: 0.15,
            roughness: 0.35,
          }),
        );
        paddle.name = 'windmillPaddle';
        paddle.position.set(0, 0.17, 0);
        paddle.castShadow = true;
        group.add(paddle);

        this.holeGroup.add(group);
        this.moverVisuals.push({ id: m.id, kind: m.kind, group, bladeHub });
      } else {
        const barColor = theme.isNeon ? 0xf43f5e : 0xe11d48;
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(m.halfW * 2, 0.3, m.halfD * 2),
          new THREE.MeshStandardMaterial({
            color: barColor,
            emissive: new THREE.Color(barColor),
            emissiveIntensity: theme.isNeon ? 0.55 : 0.12,
            roughness: 0.3,
            metalness: 0.25,
          }),
        );
        bar.position.y = 0.16;
        bar.castShadow = true;
        group.add(bar);

        if (m.kind === 'spinner') {
          const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.24, 0.4, 16),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6, roughness: 0.25 }),
          );
          hub.position.y = 0.2;
          group.add(hub);
        }

        this.holeGroup.add(group);
        this.moverVisuals.push({ id: m.id, kind: m.kind, group });
      }
    }

    // 9. Quantum / Cave Portals
    for (const p of hole.portals) {
      const dA = sampleDeck(hole, p.ax, p.az);
      const dB = sampleDeck(hole, p.bx, p.bz);
      const makePortal = (x: number, y: number, z: number) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(p.r, 0.065, 12, 28),
          new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: new THREE.Color(p.color),
            emissiveIntensity: 0.8,
            roughness: 0.2,
          }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, y + 0.04, z);
        this.holeGroup.add(ring);

        const vortex = new THREE.Mesh(
          new THREE.CircleGeometry(p.r * 0.86, 24),
          new THREE.MeshBasicMaterial({
            color: p.color,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
          }),
        );
        vortex.rotation.x = -Math.PI / 2;
        vortex.position.set(x, y + 0.02, z);
        this.holeGroup.add(vortex);
        return vortex;
      };

      const vortexA = makePortal(p.ax, dA.onDeck ? dA.y : 0, p.az);
      const vortexB = makePortal(p.bx, dB.onDeck ? dB.y : 0, p.bz);
      this.portalVisuals.push({ vortexA, vortexB });
    }

    // 10. Recessed Golf Cup + Animated Waving Flagstick!
    const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
    const cupY = cupDeck.onDeck ? cupDeck.y : 0;

    const cupWell = new THREE.Mesh(
      new THREE.CylinderGeometry(CUP_R, CUP_R, 0.06, 28),
      new THREE.MeshBasicMaterial({ color: 0x05080f }),
    );
    cupWell.position.set(hole.cup.x, cupY - 0.015, hole.cup.z);
    this.holeGroup.add(cupWell);

    const cupRim = new THREE.Mesh(
      new THREE.RingGeometry(CUP_R * 0.92, CUP_R * 1.12, 32),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }),
    );
    cupRim.rotation.x = -Math.PI / 2;
    cupRim.position.set(hole.cup.x, cupY + 0.012, hole.cup.z);
    this.holeGroup.add(cupRim);

    const flagGroup = new THREE.Group();
    flagGroup.position.set(hole.cup.x, cupY, hole.cup.z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 2.05, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.5, roughness: 0.25 }),
    );
    pole.position.y = 1.02;
    pole.castShadow = true;
    flagGroup.add(pole);

    const flagGeo = new THREE.BufferGeometry();
    flagGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0.24, 0, 0.72, 0.08, 0, 0, -0.14, 0], 3),
    );
    flagGeo.computeVertexNormals();
    const flagCloth = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({
        color: theme.id === 'cyberputt' ? 0x22d3ee : 0xf43f5e,
        emissive: theme.isNeon ? new THREE.Color(0x22d3ee) : new THREE.Color(0x000000),
        emissiveIntensity: theme.isNeon ? 0.5 : 0,
        side: THREE.DoubleSide,
        roughness: 0.45,
      }),
    );
    flagCloth.position.set(0.015, 1.78, 0);
    flagGroup.add(flagCloth);

    this.flagGroup = flagGroup;
    this.flagCloth = flagCloth;
    this.holeGroup.add(flagGroup);

    // 11. Thematic Exterior Scenery Props (strictly outside course bounds!)
    this.buildWorldScenery(theme);

    // Snap camera cleanly behind the tee looking straight toward the cup
    const startAim = Math.atan2(hole.cup.z - hole.tee.z, hole.cup.x - hole.tee.x);
    this.camYaw = startAim + Math.PI;
    this.camTarget.set(hole.tee.x, teeY + 0.15, hole.tee.z);
  }

  private buildWorldScenery(theme: WorldThemeDef): void {
    const { minX, maxX, minZ, maxZ } = this.holeBounds;
    const spots: { x: number; z: number; s: number }[] = [
      { x: minX - 2.6, z: minZ - 1.4, s: 1.0 },
      { x: maxX + 2.8, z: minZ - 1.6, s: 1.15 },
      { x: minX - 3.1, z: (minZ + maxZ) * 0.5, s: 0.95 },
      { x: maxX + 3.0, z: (minZ + maxZ) * 0.5 + 1.2, s: 1.05 },
      { x: minX - 2.5, z: maxZ + 1.6, s: 1.1 },
      { x: maxX + 2.6, z: maxZ + 1.8, s: 0.9 },
      { x: (minX + maxX) * 0.5 - 3.4, z: minZ - 3.6, s: 1.25 },
      { x: (minX + maxX) * 0.5 + 3.6, z: minZ - 3.4, s: 1.2 },
    ];

    for (let i = 0; i < spots.length; i += 1) {
      const sp = spots[i];
      const prop = new THREE.Group();
      prop.position.set(sp.x, -0.34, sp.z);
      prop.scale.setScalar(sp.s);

      if (theme.propStyle === 'meadows') {
        const island = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.35, 0.35, 12),
          new THREE.MeshStandardMaterial({ color: 0x1e6b3e, roughness: 0.9 }),
        );
        island.position.y = 0.12;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.2, 0.9, 8),
          new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.9 }),
        );
        trunk.position.y = 0.7;
        const crown1 = new THREE.Mesh(
          new THREE.ConeGeometry(0.85, 1.5, 8),
          new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 }),
        );
        crown1.position.y = 1.65;
        crown1.castShadow = true;
        const crown2 = new THREE.Mesh(
          new THREE.ConeGeometry(0.62, 1.15, 8),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 }),
        );
        crown2.position.y = 2.45;
        prop.add(island, trunk, crown1, crown2);
      } else if (theme.propStyle === 'sahara') {
        const dune = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2, 1.5, 0.4, 10),
          new THREE.MeshStandardMaterial({ color: 0xd9a05b, roughness: 0.95 }),
        );
        dune.position.y = 0.15;
        if (i % 3 === 0) {
          // Mini desert pyramid
          const pyr = new THREE.Mesh(
            new THREE.ConeGeometry(1.15, 1.65, 4),
            new THREE.MeshStandardMaterial({ color: 0xc28446, roughness: 0.85 }),
          );
          pyr.position.y = 1.1;
          pyr.rotation.y = Math.PI / 4;
          pyr.castShadow = true;
          prop.add(dune, pyr);
        } else {
          // Stylized saguaro cactus
          const cMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.8 });
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.7, 10), cMat);
          body.position.y = 1.15;
          const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.7, 8), cMat);
          armL.position.set(-0.28, 1.35, 0);
          armL.rotation.z = 0.3;
          const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.6, 8), cMat);
          armR.position.set(0.28, 1.15, 0);
          armR.rotation.z = -0.3;
          prop.add(dune, body, armL, armR);
        }
      } else if (theme.propStyle === 'cyberputt') {
        const col = i % 2 === 0 ? 0x22d3ee : 0xf43f5e;
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 2.6 + (i % 3) * 0.8, 0.45),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.6 }),
        );
        pillar.position.y = 1.3;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.48, 0.04, 8, 20),
          new THREE.MeshBasicMaterial({ color: col }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 2.4 + (i % 3) * 0.5;
        prop.add(pillar, ring);
      } else {
        // Pirate's Cove: Tropical palm trees & harbor dock pilings!
        const sandBank = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.4, 0.36, 12),
          new THREE.MeshStandardMaterial({ color: 0xe6c88a, roughness: 0.92 }),
        );
        sandBank.position.y = 0.14;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.19, 2.1, 8),
          new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.88 }),
        );
        trunk.position.y = 1.25;
        trunk.rotation.z = i % 2 === 0 ? 0.14 : -0.14;
        prop.add(sandBank, trunk);

        const frondMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
        for (let f = 0; f < 5; f += 1) {
          const frond = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 1.15), frondMat);
          const a = (f / 5) * Math.PI * 2;
          frond.position.set(
            Math.sin(a) * 0.45 + (i % 2 === 0 ? -0.15 : 0.15),
            2.28,
            Math.cos(a) * 0.45,
          );
          frond.rotation.y = a;
          frond.rotation.x = 0.35;
          prop.add(frond);
        }
      }

      this.holeGroup.add(prop);
    }
  }

  public spawnEventVfx(events: GolfEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'wall' || ev.type === 'bumper') {
        const col = ev.type === 'bumper' ? ev.color : '#f8fafc';
        const count = ev.type === 'bumper' ? 12 : 6;
        for (let i = 0; i < count; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.14, ev.z, col, 2.5, 0.35, 6);
        }
      } else if (ev.type === 'sand') {
        for (let i = 0; i < 4; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.08, ev.z, '#f3cb85', 1.4, 0.32, 5);
        }
      } else if (ev.type === 'water') {
        for (let i = 0; i < 18; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.12, ev.z, '#38bdf8', 3.4, 0.65, 9);
        }
      } else if (ev.type === 'portal') {
        for (let i = 0; i < 14; i += 1) {
          this.spawnParticle(ev.x, ev.y + 0.2, ev.z, ev.color, 2.8, 0.45, 2);
          this.spawnParticle(ev.destX, ev.y + 0.2, ev.destZ, ev.color, 2.8, 0.45, 2);
        }
      } else if (ev.type === 'cup') {
        const colors = ['#34d399', '#fbbf24', '#38bdf8', '#f43f5e', '#ffffff'];
        for (let i = 0; i < 36; i += 1) {
          this.spawnParticle(
            ev.x,
            ev.y + 0.22,
            ev.z,
            colors[i % colors.length],
            4.2,
            1.1,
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
      vy: speed * (0.5 + Math.random() * 0.7),
      vz: Math.sin(a) * hSpd,
      life: maxLife,
      maxLife,
      gravity,
    });
  }

  public projectWorldToScreen(x: number, y: number, z: number, rect: DOMRect): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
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

    // 1. Animate boost pads, portals, flag & movers
    for (const tex of this.boostTextures) {
      tex.offset.y -= dt * 1.8;
    }
    for (const pv of this.portalVisuals) {
      pv.vortexA.rotation.z = timeSec * 2.6;
      pv.vortexB.rotation.z = -timeSec * 2.6;
    }
    if (this.flagCloth) {
      this.flagCloth.rotation.y = Math.sin(timeSec * 4.2) * 0.24;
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

    // 2. Sync 3D Golf Balls & Drop Shadows
    const activePlayer = players[activePlayerIndex] ?? players[0];
    const activeIds = new Set<number>();

    for (let i = 0; i < players.length; i += 1) {
      const pl = players[i];
      activeIds.add(pl.id);
      let mesh = this.ballMeshes.get(pl.id);
      let shadow = this.ballShadows.get(pl.id);
      const isPrimaryHuman = i === 0 && !pl.isAi;

      if (!mesh) {
        const mat = new THREE.MeshStandardMaterial({
          map: isPrimaryHuman ? getBallSkinTexture(playerSkin) : null,
          color: isPrimaryHuman ? 0xffffff : new THREE.Color(pl.color),
          roughness: 0.22,
          metalness: 0.08,
        });
        mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 22, 18), mat);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.ballMeshes.set(pl.id, mesh);

        const sGeo = new THREE.CircleGeometry(BALL_R * 1.08, 16);
        sGeo.rotateX(-Math.PI / 2);
        shadow = new THREE.Mesh(
          sGeo,
          new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
          }),
        );
        this.scene.add(shadow);
        this.ballShadows.set(pl.id, shadow);
      } else if (isPrimaryHuman) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const desiredTex = getBallSkinTexture(playerSkin);
        if (mat.map !== desiredTex) {
          mat.map = desiredTex;
          mat.color.setHex(0xffffff);
          mat.needsUpdate = true;
        }
      }

      const b = pl.ball;
      const hidden = pl.finishedHole && b.cupDropProgress >= 1;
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

    // Gently lift flagstick out of the way when active ball approaches the cup!
    if (this.flagGroup && activePlayer) {
      const dCup = Math.hypot(
        activePlayer.ball.x - hole.cup.x,
        activePlayer.ball.z - hole.cup.z,
      );
      const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
      const baseY = cupDeck.onDeck ? cupDeck.y : 0;
      const targetLift = dCup < 1.35 ? 1.15 : 0;
      this.flagGroup.position.y += (baseY + targetLift - this.flagGroup.position.y) * Math.min(1, dt * 8);
    }

    // 3. Ball Motion Trail
    if (activePlayer && isRolling && !activePlayer.ball.inCup) {
      const b = activePlayer.ball;
      const last = this.trailHistory[0];
      if (!last || last.distanceToSquared(new THREE.Vector3(b.x, b.y + BALL_R, b.z)) > 0.018) {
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
        dot.scale.setScalar(0.35 + frac * 0.72);
        const mat = dot.material as THREE.MeshBasicMaterial;
        mat.color.set(
          trailStyle.secondary && i % 2 === 1 ? trailStyle.secondary : trailStyle.color,
        );
        mat.opacity = frac * 0.55;
      } else {
        dot.visible = false;
      }
    }

    // 4. Dotted 3D Aim Preview & Animated Golf Putter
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
          dot.scale.setScalar(0.6 + fade * 0.55);
          const mat = dot.material as THREE.MeshBasicMaterial;
          mat.color.setHex(pColor);
          mat.opacity = 0.35 + fade * 0.6;
        } else {
          dot.visible = false;
        }
      }

      // Position 3D golf putter cleanly behind ball along aim line, pulling back with power!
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

    // 6. Smooth Camera Tracking (Follow 3D vs Overhead Eagle Overview)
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
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.renderer.dispose();
  }
}
