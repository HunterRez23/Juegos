import * as THREE from 'three';
import { getJukeboxTrack, JukeboxTrackId } from './progression';
import { BALL_R, HEAD_STRING_X, PLAY_H, PLAY_W, POCKETS } from './table';

export const JUKEBOX_POS = { x: -5.55, z: -6.18 } as const;

const WORLD_SCALE_BG = 1 / 400;
const TABLE_Y_BG = 0.82;
const BALL_R_3D_BG = BALL_R * WORLD_SCALE_BG;

export interface AmbientPoolBall {
  id: number;
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  pocketed: boolean;
  dropping: boolean;
  dropT: number;
  pocketIdx: number;
}

interface AmbientPersonRig {
  root: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cueMesh: THREE.Group | null;
  pintMesh: THREE.Group | null;
  role: 'bartender' | 'stool' | 'player';
  baseX: number;
  baseZ: number;
  baseYaw: number;
  phase: number;
  // Live walking state for table players
  curX: number;
  curZ: number;
  curYaw: number;
  walkPhase: number;
}

interface AmbientLiveTable {
  tableX: number;
  tableZ: number;
  balls: AmbientPoolBall[];
  players: [AmbientPersonRig, AmbientPersonRig];
  activeIdx: 0 | 1;
  phase: 'walk' | 'aim' | 'strike' | 'rolling';
  timer: number;
  shotAngle: number;
  shotPower: number;
  targetStanceX: number;
  targetStanceZ: number;
  watchSpotX: number;
  watchSpotZ: number;
  pottedThisTurn: boolean;
  shotsSinceRack: number;
  seed: number;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Brings the Breakpoint 3D Bar Lounge to life at 60+ FPS:
 * - Animated bartender behind the craft bar pacing between taps & mixing drinks
 * - 2 patrons seated on bar stools enjoying frothy pints
 * - 4 patrons ACTUALLY playing real casual turn-based pool games on the left & right wing tables
 *   (walking around the rails, aiming & stroking cues, launching balls, collisions, rebounds,
 *    pocket drops & auto re-racking — and pausing to cheer whenever you get into a Bar Brawl!)
 * - Glowing vintage Wurlitzer-style 3D Jukebox with audio-reactive neon tube arches
 */
export class LoungeLife3D {
  private readonly group = new THREE.Group();
  private readonly people: AmbientPersonRig[] = [];
  private readonly liveTables: AmbientLiveTable[] = [];
  private readonly tablePlayers: [AmbientPersonRig, AmbientPersonRig][] = [];

  private jukeboxArchMat!: THREE.MeshBasicMaterial;
  private jukeboxHaloMat!: THREE.MeshBasicMaterial;
  private jukeboxLight!: THREE.PointLight;
  private jukeboxScreenCtx!: CanvasRenderingContext2D;
  private jukeboxScreenTex!: THREE.CanvasTexture;
  private lastTrackRendered: JukeboxTrackId | null = null;

  constructor(scene: THREE.Scene) {
    this.buildBartender();
    this.buildPatrons();
    this.buildVintageJukebox();
    scene.add(this.group);
  }

  /**
   * Registers a neighboring table's real HD 3D balls so the pair of patrons stationed at that
   * table actually play casual turn-based pool with real rolling balls, collisions & pockets!
   */
  public registerLiveTable(
    tableSlot: 0 | 1,
    tableX: number,
    tableZ: number,
    balls: AmbientPoolBall[],
  ): void {
    const pair = this.tablePlayers[tableSlot];
    if (!pair || balls.length < 2) return;

    const live: AmbientLiveTable = {
      tableX,
      tableZ,
      balls,
      players: pair,
      activeIdx: 0,
      phase: 'walk',
      timer: tableSlot === 0 ? 0.6 : 2.1, // Stagger turns so both tables feel organic!
      shotAngle: 0,
      shotPower: 540,
      targetStanceX: pair[0].baseX,
      targetStanceZ: pair[0].baseZ,
      watchSpotX: pair[1].baseX,
      watchSpotZ: pair[1].baseZ,
      pottedThisTurn: false,
      shotsSinceRack: 0,
      seed: tableSlot === 0 ? 7319 : 2917,
    };
    this.planNextAmbientShot(live);
    this.liveTables.push(live);
  }

  private nextRand(t: AmbientLiveTable): number {
    t.seed = (t.seed * 1664525 + 1013904223) >>> 0;
    return t.seed / 4294967296;
  }

  private createStylizedPerson(opts: {
    shirtHex: number;
    vestHex?: number;
    apronHex?: number;
    pantsHex: number;
    skinHex: number;
    hairHex: number;
    seated?: boolean;
    hasShaker?: boolean;
    hasPint?: boolean;
    hasCue?: boolean;
  }): Omit<
    AmbientPersonRig,
    'role' | 'baseX' | 'baseZ' | 'baseYaw' | 'phase' | 'curX' | 'curZ' | 'curYaw' | 'walkPhase'
  > {
    const root = new THREE.Group();
    const upperBody = new THREE.Group();
    root.add(upperBody);

    const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtHex, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinHex, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsHex, roughness: 0.82 });
    const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairHex, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });

    const yBase = opts.seated ? 0.56 : 0;

    // Articulated Legs
    const makeLeg = (sx: number): THREE.Group => {
      const leg = new THREE.Group();
      if (opts.seated) {
        leg.position.set(sx * 0.11, yBase + 0.16, 0);
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.065, 0.36, 10), pantsMat);
        thigh.rotation.x = Math.PI / 2;
        thigh.position.set(0, 0, 0.16);
        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.48, 10), pantsMat);
        shin.position.set(0, -0.24, 0.32);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.2), shoeMat);
        shoe.position.set(0, -0.48, 0.36);
        leg.add(thigh, shin, shoe);
      } else {
        leg.position.set(sx * 0.11, 0.76, 0);
        const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.064, 0.74, 10), pantsMat);
        limb.position.y = -0.37;
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.22), shoeMat);
        shoe.position.set(0, -0.715, 0.03);
        leg.add(limb, shoe);
      }
      return leg;
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    root.add(leftLeg, rightLeg);

    // Upper body pivot at waist (allows natural forward lean when lining up a pool shot!)
    const waistY = opts.seated ? yBase + 0.24 : 0.78;
    upperBody.position.y = waistY;

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.54, 0.23),
      opts.vestHex !== undefined
        ? new THREE.MeshStandardMaterial({ color: opts.vestHex, roughness: 0.6 })
        : shirtMat,
    );
    torso.position.y = 0.27;
    upperBody.add(torso);

    if (opts.apronHex !== undefined) {
      const apronMat = new THREE.MeshStandardMaterial({ color: opts.apronHex, roughness: 0.78 });
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.66, 0.03), apronMat);
      apron.position.set(0, 0.13, 0.125);
      const bow = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.042, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 }),
      );
      bow.position.set(0, 0.5, 0.125);
      upperBody.add(apron, bow);
    }

    // Head
    const head = new THREE.Group();
    head.position.set(0, 0.69, 0);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.23), skinMat);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.095, 0.245), hairMat);
    hair.position.set(0, 0.12, -0.01);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.015), eyeMat);
    eL.position.set(-0.055, 0.015, 0.118);
    const eR = eL.clone();
    eR.position.x = 0.055;
    head.add(skull, hair, eL, eR);
    upperBody.add(head);

    // Arms
    const makeArm = (sx: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.25, 0.47, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.28, 10), shirtMat);
      upper.position.set(0, -0.14, 0.02);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.04, 0.25, 10), skinMat);
      fore.position.set(0, -0.25, 0.16);
      fore.rotation.x = Math.PI * 0.36;
      arm.add(upper, fore);
      return arm;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    let cueMesh: THREE.Group | null = null;
    let pintMesh: THREE.Group | null = null;

    if (opts.hasShaker) {
      const shaker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.028, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 }),
      );
      shaker.position.set(0, -0.24, 0.3);
      rightArm.add(shaker);
    }

    if (opts.hasPint) {
      pintMesh = new THREE.Group();
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.026, 0.13, 12),
        new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          roughness: 0.14,
          transparent: true,
          opacity: 0.88,
          clearcoat: 1,
        }),
      );
      const foam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.037, 0.035, 0.022, 12),
        new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.9 }),
      );
      foam.position.y = 0.068;
      pintMesh.add(glass, foam);
      pintMesh.position.set(0, -0.24, 0.3);
      rightArm.add(pintMesh);
    }

    if (opts.hasCue) {
      cueMesh = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0065, 0.0105, 0.72, 8),
        new THREE.MeshStandardMaterial({ color: 0xe8c896, roughness: 0.28 }),
      );
      shaft.position.y = 0.36;
      const butt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0105, 0.015, 0.62, 8),
        new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.26 }),
      );
      butt.position.y = -0.31;
      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0065, 0.0065, 0.015, 8),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.85 }),
      );
      tip.position.y = 0.725;
      cueMesh.add(shaft, butt, tip);
      cueMesh.rotation.x = Math.PI * 0.48;
      cueMesh.position.set(-0.08, -0.25, 0.52);
      rightArm.add(cueMesh);
    }

    upperBody.add(leftArm, rightArm);
    return { root, upperBody, head, leftArm, rightArm, leftLeg, rightLeg, cueMesh, pintMesh };
  }

  private buildBartender(): void {
    const rig = this.createStylizedPerson({
      shirtHex: 0xf8fafc,
      apronHex: 0x18181b,
      pantsHex: 0x0f172a,
      skinHex: 0xe0b08a,
      hairHex: 0x292524,
      hasShaker: true,
    });
    rig.root.position.set(0.3, 0, -5.65);
    this.group.add(rig.root);
    this.people.push({
      ...rig,
      role: 'bartender',
      baseX: 0.3,
      baseZ: -5.65,
      baseYaw: 0,
      curX: 0.3,
      curZ: -5.65,
      curYaw: 0,
      walkPhase: 0,
      phase: 0,
    });
  }

  private buildPatrons(): void {
    // 2 Patrons relaxing at the craft bar stools
    const stoolSpecs = [
      { x: -2.0, z: -4.2, shirtHex: 0x1e3a5f, pantsHex: 0x1e293b, skinHex: 0xd9a27c, hairHex: 0x451a03, phase: 0.4 },
      { x: 2.0, z: -4.2, shirtHex: 0x7c2d12, pantsHex: 0x27272a, skinHex: 0xe8bc96, hairHex: 0x1c1917, phase: 2.1 },
    ];
    for (const s of stoolSpecs) {
      const rig = this.createStylizedPerson({
        ...s,
        seated: true,
        hasPint: true,
      });
      rig.root.position.set(s.x, 0, s.z);
      rig.root.rotation.y = Math.PI;
      this.group.add(rig.root);
      this.people.push({
        ...rig,
        role: 'stool',
        baseX: s.x,
        baseZ: s.z,
        baseYaw: Math.PI,
        curX: s.x,
        curZ: s.z,
        curYaw: Math.PI,
        walkPhase: 0,
        phase: s.phase,
      });
    }

    // 2 Active Pairs of Pool Players (Table 0 = Left Wing Blue, Table 1 = Right Wing Emerald)
    // Every player has BOTH a cue stick & a pint glass so they swap cleanly on each turn!
    const pairConfigs: {
      a: { x: number; z: number; yaw: number; shirtHex: number; vestHex?: number; pantsHex: number; skinHex: number; hairHex: number; phase: number };
      b: { x: number; z: number; yaw: number; shirtHex: number; vestHex?: number; pantsHex: number; skinHex: number; hairHex: number; phase: number };
    }[] = [
      {
        a: { x: -5.45, z: 0.85, yaw: Math.PI, shirtHex: 0x0f766e, vestHex: 0x1e293b, pantsHex: 0x1e293b, skinHex: 0xd49b72, hairHex: 0x292524, phase: 1.0 },
        b: { x: -3.55, z: -0.35, yaw: -Math.PI * 0.5, shirtHex: 0x991b1b, pantsHex: 0x1f2937, skinHex: 0xe5b892, hairHex: 0x713f12, phase: 3.3 },
      },
      {
        a: { x: 5.45, z: 0.85, yaw: Math.PI, shirtHex: 0x4338ca, pantsHex: 0x18181b, skinHex: 0xc68b5f, hairHex: 0x18181b, phase: 4.5 },
        b: { x: 3.55, z: -0.45, yaw: Math.PI * 0.5, shirtHex: 0x065f46, vestHex: 0x3f2314, pantsHex: 0x27272a, skinHex: 0xe2b28b, hairHex: 0x3b2314, phase: 5.2 },
      },
    ];

    for (const pair of pairConfigs) {
      const makePlayer = (spec: typeof pair.a): AmbientPersonRig => {
        const rig = this.createStylizedPerson({
          shirtHex: spec.shirtHex,
          vestHex: spec.vestHex,
          pantsHex: spec.pantsHex,
          skinHex: spec.skinHex,
          hairHex: spec.hairHex,
          hasCue: true,
          hasPint: true,
        });
        rig.root.position.set(spec.x, 0, spec.z);
        rig.root.rotation.y = spec.yaw;
        this.group.add(rig.root);
        const full: AmbientPersonRig = {
          ...rig,
          role: 'player',
          baseX: spec.x,
          baseZ: spec.z,
          baseYaw: spec.yaw,
          curX: spec.x,
          curZ: spec.z,
          curYaw: spec.yaw,
          walkPhase: 0,
          phase: spec.phase,
        };
        this.people.push(full);
        return full;
      };
      this.tablePlayers.push([makePlayer(pair.a), makePlayer(pair.b)]);
    }
  }

  private buildVintageJukebox(): void {
    const jb = new THREE.Group();
    jb.position.set(JUKEBOX_POS.x, 0, JUKEBOX_POS.z);

    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x4a2614,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 1.35,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.16,
    });
    const goldGrilleMat = new THREE.MeshStandardMaterial({
      color: 0xd9a843,
      metalness: 0.82,
      roughness: 0.28,
    });

    const lowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.18, 0.56), walnutMat);
    lowerBox.position.y = 0.59;
    const archTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.56, 24, 1, false, 0, Math.PI),
      walnutMat,
    );
    archTop.rotation.x = Math.PI / 2;
    archTop.rotation.z = Math.PI / 2;
    archTop.position.y = 1.18;

    this.jukeboxArchMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const neonArch = new THREE.Mesh(
      new THREE.TorusGeometry(0.425, 0.028, 12, 28, Math.PI),
      this.jukeboxArchMat,
    );
    neonArch.position.set(0, 1.18, 0.285);

    for (const sx of [-0.425, 0.425]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.05, 10), this.jukeboxArchMat);
      tube.position.set(sx, 0.65, 0.285);
      jb.add(tube);
    }

    const speakerBox = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.04), goldGrilleMat);
    speakerBox.position.set(0, 0.42, 0.28);
    for (let i = -2; i <= 2; i += 1) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.5, 0.055), chromeMat);
      bar.position.set(i * 0.12, 0.42, 0.286);
      jb.add(bar);
    }

    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 128;
    this.jukeboxScreenCtx = sc.getContext('2d')!;
    this.jukeboxScreenTex = new THREE.CanvasTexture(sc);
    this.jukeboxScreenTex.colorSpace = THREE.SRGBColorSpace;
    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.34),
      new THREE.MeshBasicMaterial({ map: this.jukeboxScreenTex }),
    );
    screenMesh.position.set(0, 1.02, 0.292);

    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const hctx = haloCanvas.getContext('2d')!;
    const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 128, 128);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    this.jukeboxHaloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), this.jukeboxHaloMat);
    haloPlane.position.set(0, 1.15, 0.33);

    this.jukeboxLight = new THREE.PointLight(0xf59e0b, 1.9, 5.2, 1.5);
    this.jukeboxLight.position.set(0, 1.25, 0.65);

    jb.add(lowerBox, archTop, neonArch, speakerBox, screenMesh, haloPlane, this.jukeboxLight);
    this.group.add(jb);
    this.drawJukeboxScreen('jazz');
  }

  private drawJukeboxScreen(trackId: JukeboxTrackId): void {
    const t = getJukeboxTrack(trackId);
    const ctx = this.jukeboxScreenCtx;
    ctx.fillStyle = '#120d16';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = t.accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 244, 116);

    ctx.fillStyle = t.accentHex;
    ctx.font = '800 18px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(trackId === 'off' ? 'JUKEBOX STANDBY' : '♪ NOW PLAYING ♪', 128, 36);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px "Outfit", sans-serif';
    ctx.fillText(t.title, 128, 72);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 14px "Inter", sans-serif';
    ctx.fillText('Press [J] to switch track', 128, 102);

    this.jukeboxScreenTex.needsUpdate = true;
    this.lastTrackRendered = trackId;
  }

  public getDistanceToJukebox(x: number, z: number): number {
    return Math.hypot(x - JUKEBOX_POS.x, z - JUKEBOX_POS.z);
  }

  /**
   * Computes a realistic casual shot (picking an object ball + cut angle toward a pocket!)
   * and places the active shooter cleanly outside the table rail behind the cue ball.
   */
  private planNextAmbientShot(t: AmbientLiveTable): void {
    const cue = t.balls.find((b) => b.id === 0);
    const objs = t.balls.filter((b) => b.id !== 0 && !b.pocketed && !b.dropping);

    if (!cue || objs.length === 0 || t.shotsSinceRack >= 14) {
      this.reRackAmbientTable(t);
    }

    const cueNow = t.balls.find((b) => b.id === 0)!;
    if (cueNow.pocketed || cueNow.dropping) {
      cueNow.pocketed = false;
      cueNow.dropping = false;
      cueNow.dropT = 0;
      cueNow.x = HEAD_STRING_X - 28;
      cueNow.y = PLAY_H * (0.32 + this.nextRand(t) * 0.36);
      cueNow.vx = 0;
      cueNow.vy = 0;
      this.syncAmbientBallMesh(cueNow);
    }

    const activeObjs = t.balls.filter((b) => b.id !== 0 && !b.pocketed && !b.dropping);
    if (activeObjs.length === 0) return;

    // Pick a crisp casual shot aimed at a ghost-ball point toward a favorable pocket!
    let bestAngle = 0;
    let bestScore = -Infinity;
    let chosenObj = activeObjs[0];

    for (const ob of activeObjs) {
      for (const p of POCKETS) {
        const pdx = p.x - ob.x;
        const pdy = p.y - ob.y;
        const pDist = Math.hypot(pdx, pdy);
        if (pDist < 10) continue;
        const gx = ob.x - (pdx / pDist) * (BALL_R * 2);
        const gy = ob.y - (pdy / pDist) * (BALL_R * 2);
        const cdx = gx - cueNow.x;
        const cdy = gy - cueNow.y;
        const cDist = Math.hypot(cdx, cdy);
        if (cDist < BALL_R * 2.2) continue;
        const dot = (cdx / cDist) * (pdx / pDist) + (cdy / cDist) * (pdy / pDist);
        if (dot < 0.38) continue;
        const score = dot * 120 - (cDist + pDist) * 0.08 + (this.nextRand(t) - 0.5) * 28;
        if (score > bestScore) {
          bestScore = score;
          bestAngle = Math.atan2(cdy, cdx);
          chosenObj = ob;
        }
      }
    }

    if (bestScore === -Infinity) {
      chosenObj = activeObjs[Math.floor(this.nextRand(t) * activeObjs.length)];
      bestAngle = Math.atan2(chosenObj.y - cueNow.y, chosenObj.x - cueNow.x);
    }

    // Add natural slight casual pub inaccuracy (+-3.2 deg) so games feel genuinely human!
    t.shotAngle = bestAngle + (this.nextRand(t) - 0.5) * 0.11;
    t.shotPower = 480 + this.nextRand(t) * 270;

    // Compute clean standing spot just outside the rail behind the cue ball
    const cbLocalX = (cueNow.x - PLAY_W * 0.5) * WORLD_SCALE_BG;
    const cbLocalZ = (cueNow.y - PLAY_H * 0.5) * WORLD_SCALE_BG;
    const backX = -Math.cos(t.shotAngle);
    const backZ = -Math.sin(t.shotAngle);

    let dist = 0.78;
    let lx = cbLocalX + backX * dist;
    let lz = cbLocalZ + backZ * dist;
    while (Math.abs(lx) < 1.66 && Math.abs(lz) < 1.06 && dist < 2.2) {
      dist += 0.12;
      lx = cbLocalX + backX * dist;
      lz = cbLocalZ + backZ * dist;
    }

    // Keep players neatly inside the brick wall bounds (`|worldX| <= 7.55`)
    let wx = t.tableX + lx;
    let wz = t.tableZ + lz;
    if (Math.abs(wx) > 7.52) {
      wx = Math.sign(wx) * 7.52;
      // Step to the north or south long rail instead so they don't press into the brick wall
      wz = t.tableZ + (lz >= 0 ? 1.12 : -1.12);
    }
    t.targetStanceX = wx;
    t.targetStanceZ = wz;

    // Waiting buddy stands comfortably on the aisle side watching!
    const aisleSide = t.tableX < 0 ? 1 : -1;
    t.watchSpotX = t.tableX + aisleSide * 1.92;
    t.watchSpotZ = t.tableZ + (lz >= 0 ? -0.55 : 0.55);

    t.phase = 'walk';
    t.timer = 1.65;
    t.pottedThisTurn = false;
  }

  private reRackAmbientTable(t: AmbientLiveTable): void {
    t.shotsSinceRack = 0;
    for (const b of t.balls) {
      b.x = b.homeX;
      b.y = b.homeY;
      b.vx = 0;
      b.vy = 0;
      b.pocketed = false;
      b.dropping = false;
      b.dropT = 0;
      this.syncAmbientBallMesh(b);
    }
  }

  private syncAmbientBallMesh(b: AmbientPoolBall): void {
    if (b.pocketed) {
      b.mesh.visible = false;
      b.shadow.visible = false;
      return;
    }
    b.mesh.visible = true;
    const lx = (b.x - PLAY_W * 0.5) * WORLD_SCALE_BG;
    const lz = (b.y - PLAY_H * 0.5) * WORLD_SCALE_BG;
    const dropY = b.dropping ? -(b.dropT * b.dropT) * 0.13 : 0;
    b.mesh.position.set(lx, TABLE_Y_BG + BALL_R_3D_BG + dropY, lz);
    b.shadow.visible = !b.dropping || b.dropT < 0.35;
    b.shadow.position.set(lx, TABLE_Y_BG + 0.0022, lz);
  }

  private stepAmbientTablePhysics(t: AmbientLiveTable, dt: number): boolean {
    const subSteps = 3;
    const sdt = dt / subSteps;
    let moving = false;

    for (let s = 0; s < subSteps; s += 1) {
      for (const b of t.balls) {
        if (b.pocketed) continue;
        if (b.dropping) {
          b.dropT += sdt * 3.8;
          const p = POCKETS[b.pocketIdx];
          b.x += (p.x - b.x) * Math.min(1, sdt * 10);
          b.y += (p.y - b.y) * Math.min(1, sdt * 10);
          if (b.dropT >= 1) {
            b.pocketed = true;
            b.vx = 0;
            b.vy = 0;
          } else {
            moving = true;
          }
          continue;
        }

        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 2.5) {
          moving = true;
          b.x += b.vx * sdt;
          b.y += b.vy * sdt;

          // Authentic 3D ball rolling tumble!
          b.mesh.rotation.z -= (b.vx * sdt) / BALL_R;
          b.mesh.rotation.x += (b.vy * sdt) / BALL_R;

          // Smooth cloth drag
          const decel = Math.max(0, spd - 145 * sdt) / spd;
          b.vx *= decel;
          b.vy *= decel;
        } else {
          b.vx = 0;
          b.vy = 0;
        }

        // Check 6 pocket drops!
        let dropped = false;
        for (let pi = 0; pi < POCKETS.length; pi += 1) {
          const p = POCKETS[pi];
          if (Math.hypot(b.x - p.x, b.y - p.y) < p.dropRadius + 5) {
            b.dropping = true;
            b.dropT = 0;
            b.pocketIdx = pi;
            if (b.id !== 0) t.pottedThisTurn = true;
            dropped = true;
            moving = true;
            break;
          }
        }
        if (dropped) continue;

        // Cushion rebounds
        if (b.x < BALL_R) {
          b.x = BALL_R;
          b.vx = Math.abs(b.vx) * 0.82;
        } else if (b.x > PLAY_W - BALL_R) {
          b.x = PLAY_W - BALL_R;
          b.vx = -Math.abs(b.vx) * 0.82;
        }
        if (b.y < BALL_R) {
          b.y = BALL_R;
          b.vy = Math.abs(b.vy) * 0.82;
        } else if (b.y > PLAY_H - BALL_R) {
          b.y = PLAY_H - BALL_R;
          b.vy = -Math.abs(b.vy) * 0.82;
        }
      }

      // Elastic ball-to-ball collisions
      const minD = BALL_R * 2;
      for (let i = 0; i < t.balls.length; i += 1) {
        const a = t.balls[i];
        if (a.pocketed || a.dropping) continue;
        for (let j = i + 1; j < t.balls.length; j += 1) {
          const b = t.balls[j];
          if (b.pocketed || b.dropping) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < minD * minD && distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minD - dist) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;

            const rvx = a.vx - b.vx;
            const rvy = a.vy - b.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn > 0) {
              const imp = vn * 0.94;
              a.vx -= imp * nx;
              a.vy -= imp * ny;
              b.vx += imp * nx;
              b.vy += imp * ny;
              moving = true;
            }
          }
        }
      }
    }

    for (const b of t.balls) {
      this.syncAmbientBallMesh(b);
    }
    return moving;
  }

  /**
   * Moves an ambient patron smoothly around the outside of their pool table (never walking through the felt!).
   */
  private walkPatronAroundTable(
    p: AmbientPersonRig,
    targetX: number,
    targetZ: number,
    tableX: number,
    tableZ: number,
    dt: number,
  ): boolean {
    const dx = targetX - p.curX;
    const dz = targetZ - p.curZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.06) {
      p.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
      p.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
      return true;
    }

    const speed = 1.45;
    let mx = dx / dist;
    let mz = dz / dist;

    // Steer gently around the table rail if the midpoint crosses the felt
    const midX = (p.curX + targetX) * 0.5 - tableX;
    const midZ = (p.curZ + targetZ) * 0.5 - tableZ;
    if (Math.abs(midX) < 1.5 && Math.abs(midZ) < 0.9) {
      const sideSign = p.curZ - tableZ >= 0 ? 1 : -1;
      mx = mx * 0.55 + (tableX < 0 ? 0.5 : -0.5);
      mz = mz * 0.45 + sideSign * 0.85;
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml;
      mz /= ml;
    }

    let nx = p.curX + mx * Math.min(dist, speed * dt);
    let nz = p.curZ + mz * Math.min(dist, speed * dt);

    // Keep strictly outside their own pool table rails & brick walls
    const relX = nx - tableX;
    const relZ = nz - tableZ;
    if (Math.abs(relX) < 1.62 && Math.abs(relZ) < 1.02) {
      const px = 1.62 - Math.abs(relX);
      const pz = 1.02 - Math.abs(relZ);
      if (px < pz) nx = tableX + Math.sign(relX || 1) * 1.62;
      else nz = tableZ + Math.sign(relZ || 1) * 1.02;
    }
    nx = Math.max(-7.55, Math.min(7.55, nx));

    const moveYaw = Math.atan2(nx - p.curX, nz - p.curZ);
    p.curYaw = normalizeAngle(p.curYaw + normalizeAngle(moveYaw - p.curYaw) * Math.min(1, dt * 8));
    p.curX = nx;
    p.curZ = nz;
    p.walkPhase += dt * 8.5;

    const stride = Math.sin(p.walkPhase) * 0.42;
    p.leftLeg.rotation.x = stride;
    p.rightLeg.rotation.x = -stride;
    p.root.position.set(p.curX, Math.abs(Math.sin(p.walkPhase)) * 0.025, p.curZ);
    p.root.rotation.y = p.curYaw;
    return false;
  }

  private updateLiveTable(t: AmbientLiveTable, dt: number, timeSec: number, isBrawling: boolean, playerX: number, playerZ: number): void {
    const shooter = t.players[t.activeIdx];
    const watcher = t.players[t.activeIdx === 0 ? 1 : 0];

    // Toggle held props: shooter holds Cue Stick, watcher holds Foamy Pint!
    if (shooter.cueMesh) shooter.cueMesh.visible = true;
    if (shooter.pintMesh) shooter.pintMesh.visible = false;
    if (watcher.cueMesh) watcher.cueMesh.visible = false;
    if (watcher.pintMesh) watcher.pintMesh.visible = true;

    // During a Bar Brawl, both players pause their game and cheer wildly toward YOU!
    if (isBrawling) {
      for (const p of t.players) {
        p.upperBody.rotation.x = 0;
        p.leftLeg.rotation.x = 0;
        p.rightLeg.rotation.x = 0;
        const lookY = Math.atan2(playerX - p.curX, playerZ - p.curZ);
        p.curYaw = normalizeAngle(p.curYaw + normalizeAngle(lookY - p.curYaw) * Math.min(1, dt * 7));
        p.root.rotation.y = p.curYaw;
        const cheer = timeSec * 9.5 + p.phase;
        p.leftArm.rotation.x = -2.1 + Math.sin(cheer) * 0.28;
        p.rightArm.rotation.x = -1.75 + Math.cos(cheer) * 0.25;
      }
      return;
    }

    // Watcher casually steps to watching spot & sips pint while tracking the table
    const watcherArrived = this.walkPatronAroundTable(
      watcher,
      t.watchSpotX,
      t.watchSpotZ,
      t.tableX,
      t.tableZ,
      dt,
    );
    watcher.upperBody.rotation.x *= Math.max(0, 1 - dt * 8);
    if (watcherArrived) {
      const watchYaw = Math.atan2(t.tableX - watcher.curX, t.tableZ - watcher.curZ);
      watcher.curYaw = normalizeAngle(
        watcher.curYaw + normalizeAngle(watchYaw - watcher.curYaw) * Math.min(1, dt * 6),
      );
      watcher.root.rotation.y = watcher.curYaw;
      watcher.head.rotation.y = Math.sin(timeSec * 0.9 + watcher.phase) * 0.24;
      const sip = Math.max(0, Math.sin(timeSec * 0.5 + watcher.phase) - 0.65) * 2.5;
      watcher.rightArm.rotation.x = -0.2 - sip * 0.85;
      watcher.leftArm.rotation.x = -0.12;
    }

    // Active shooter turn state machine
    const cue = t.balls.find((b) => b.id === 0);
    const cueWorldX = cue ? t.tableX + (cue.x - PLAY_W * 0.5) * WORLD_SCALE_BG : t.tableX;
    const cueWorldZ = cue ? t.tableZ + (cue.y - PLAY_H * 0.5) * WORLD_SCALE_BG : t.tableZ;

    if (t.phase === 'walk') {
      shooter.upperBody.rotation.x *= Math.max(0, 1 - dt * 8);
      shooter.rightArm.rotation.x = -0.25;
      shooter.leftArm.rotation.x = -0.2;
      const arrived = this.walkPatronAroundTable(
        shooter,
        t.targetStanceX,
        t.targetStanceZ,
        t.tableX,
        t.tableZ,
        dt,
      );
      t.timer -= dt;
      if (arrived || t.timer <= 0) {
        t.phase = 'aim';
        t.timer = 1.45;
      }
    } else if (t.phase === 'aim') {
      const aimYaw = Math.atan2(cueWorldX - shooter.curX, cueWorldZ - shooter.curZ);
      shooter.curYaw = normalizeAngle(
        shooter.curYaw + normalizeAngle(aimYaw - shooter.curYaw) * Math.min(1, dt * 8),
      );
      shooter.root.rotation.y = shooter.curYaw;
      shooter.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
      shooter.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);

      // Lean naturally over the rail & perform 2 realistic warm-up cue strokes!
      shooter.upperBody.rotation.x += (0.42 - shooter.upperBody.rotation.x) * Math.min(1, dt * 7);
      const practiceStroke = Math.sin((1.45 - t.timer) * 8.2) * 0.16;
      shooter.rightArm.rotation.x = -0.78 + practiceStroke;
      shooter.leftArm.rotation.x = -0.92;
      shooter.head.rotation.x = -0.18;

      t.timer -= dt;
      if (t.timer <= 0) {
        t.phase = 'strike';
        t.timer = 0.18;
      }
    } else if (t.phase === 'strike') {
      const prog = 1 - t.timer / 0.18;
      // Snappy forward cue drive!
      shooter.rightArm.rotation.x = -0.62 - prog * 0.45;
      shooter.leftArm.rotation.x = -0.92;
      t.timer -= dt;
      if (t.timer <= 0) {
        if (cue && !cue.pocketed && !cue.dropping) {
          cue.vx = Math.cos(t.shotAngle) * t.shotPower;
          cue.vy = Math.sin(t.shotAngle) * t.shotPower;
        }
        t.shotsSinceRack += 1;
        t.phase = 'rolling';
        t.timer = 0.55;
      }
    } else if (t.phase === 'rolling') {
      // Stand back up watching the balls roll & bounce!
      shooter.upperBody.rotation.x *= Math.max(0, 1 - dt * 5);
      shooter.head.rotation.x *= Math.max(0, 1 - dt * 6);
      shooter.rightArm.rotation.x += (-0.32 - shooter.rightArm.rotation.x) * Math.min(1, dt * 6);
      shooter.leftArm.rotation.x += (-0.2 - shooter.leftArm.rotation.x) * Math.min(1, dt * 6);

      const stillMoving = this.stepAmbientTablePhysics(t, dt);
      if (!stillMoving) {
        t.timer -= dt;
        if (t.timer <= 0) {
          // Keep turn on a pot, otherwise swap to buddy!
          if (!t.pottedThisTurn) {
            t.activeIdx = t.activeIdx === 0 ? 1 : 0;
          }
          this.planNextAmbientShot(t);
        }
      }
    }
  }

  public update(params: {
    timeSec: number;
    dt: number;
    playerX: number;
    playerZ: number;
    trackId: JukeboxTrackId;
    isBrawling: boolean;
  }): void {
    const { timeSec, dt, playerX, playerZ, trackId, isBrawling } = params;

    if (trackId !== this.lastTrackRendered) {
      this.drawJukeboxScreen(trackId);
    }

    // Jukebox neon glow pulse
    const trackDef = getJukeboxTrack(trackId);
    const isPlaying = trackId !== 'off' || isBrawling;
    const glowHex = isBrawling ? '#f43f5e' : trackDef.accentHex;
    this.jukeboxArchMat.color.set(glowHex);
    this.jukeboxHaloMat.color.set(glowHex);
    this.jukeboxLight.color.set(glowHex);
    const pulse = isPlaying ? 0.8 + Math.sin(timeSec * (isBrawling ? 7.5 : 3.8)) * 0.25 : 0.3;
    this.jukeboxHaloMat.opacity = isPlaying ? 0.34 * pulse : 0.1;
    this.jukeboxLight.intensity = isPlaying ? 2.1 * pulse : 0.45;

    // 1. Animate bartender & seated bar-stool patrons
    for (const p of this.people) {
      const t = timeSec + p.phase;
      if (p.role === 'bartender') {
        const walkX = Math.sin(t * 0.32) * 1.65;
        p.root.position.x = p.baseX + walkX;
        const distPlayer = Math.hypot(playerX - p.root.position.x, playerZ - p.baseZ);
        if (distPlayer < 3.6) {
          p.root.rotation.y = Math.atan2(playerX - p.root.position.x, playerZ - p.baseZ);
          p.head.rotation.x = Math.sin(t * 2.4) * 0.08;
        } else {
          p.root.rotation.y = Math.cos(t * 0.32) * 0.25;
          p.head.rotation.x = 0;
        }
        p.rightArm.rotation.x = isBrawling
          ? -1.4 + Math.sin(t * 9) * 0.2
          : -0.55 + Math.sin(t * 5.2) * 0.22;
        p.leftArm.rotation.x = isBrawling ? -1.2 : -0.25 + Math.cos(t * 2.1) * 0.12;
      } else if (p.role === 'stool') {
        p.head.rotation.y = Math.sin(t * 0.8) * 0.22;
        const sipWave = Math.max(0, Math.sin(t * 0.55) - 0.6) * 2.5;
        p.rightArm.rotation.x = isBrawling
          ? -2.2 + Math.sin(t * 10) * 0.28
          : -0.2 - sipWave * 0.85;
        p.leftArm.rotation.x = isBrawling ? -1.8 + Math.cos(t * 9) * 0.25 : -0.15;
      }
    }

    // 2. Step live casual turn-based pool games on the neighboring tables!
    for (const lt of this.liveTables) {
      this.updateLiveTable(lt, Math.min(0.05, dt), timeSec, isBrawling, playerX, playerZ);
    }
  }
}
