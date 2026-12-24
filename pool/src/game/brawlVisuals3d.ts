import * as THREE from 'three';
import { BarBottleLibrary } from './barBottles3d';
import {
  BrawlEnemyRole,
  BrawlEnemyState,
  BrawlEvent,
  BrawlSessionState,
} from './brawl';
import { BrawlWeaponKind } from './types';

interface FighterRig3D {
  role: BrawlEnemyRole;
  assignedEnemyId: number | null;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  starsGroup: THREE.Group;
  chalkCloudMesh: THREE.Mesh;
  dangerRing: THREE.Mesh;
  hitMats: THREE.MeshStandardMaterial[];
}

interface PooledPickupEntry {
  kind: Exclude<BrawlWeaponKind, 'fists'>;
  assignedPickupId: number | null;
  group: THREE.Group;
  ring: THREE.Mesh;
}

interface PooledProjectileEntry {
  kind: 'bottle' | 'chalk' | 'stool';
  assignedProjId: number | null;
  mesh: THREE.Group;
}

interface PooledParticle3D {
  kind: 'spark' | 'shard' | 'chalk';
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
  gravity: number;
}

/**
 * Self-contained Three.js visual layer for the 3D Bar Brawl minigame — engineered for
 * ZERO frame freezes when a fight erupts:
 * - `alarmLight` is attached permanently to the root `scene` (intensity 0 when idle) so
 *   Three.js's `NUM_POINT_LIGHTS` shader define NEVER changes & NEVER triggers a full-room
 *   ANGLE/WebGL shader recompile on fight start!
 * - Fighter rigs, pickup weapon meshes, thrown projectiles, and FX particles are pre-allocated
 *   in reusable pools during startup and pre-compiled up front via `setPrecompileVisible()`.
 */
export class BrawlVisuals3D {
  private readonly worldGroup = new THREE.Group();
  private readonly fpGroup = new THREE.Group();
  private readonly alarmLight: THREE.PointLight;
  private readonly bottleLib: BarBottleLibrary;

  // Pre-allocated reusable object pools (zero runtime mesh/material construction or GC!)
  private readonly fighterPool: FighterRig3D[] = [];
  private readonly pickupPool: PooledPickupEntry[] = [];
  private readonly projectilePool: PooledProjectileEntry[] = [];
  private readonly particlePool: PooledParticle3D[] = [];

  // First-person viewmodel parts
  private fpLeftArm!: THREE.Group;
  private fpRightArm!: THREE.Group;
  private fpWeapons: Record<Exclude<BrawlWeaponKind, 'fists'>, THREE.Group>;

  // Shared geometries & weapon materials
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.028, 0);
  private readonly shardGeo = new THREE.TetrahedronGeometry(0.024, 0);
  private readonly chalkPuffGeo = new THREE.SphereGeometry(0.065, 8, 8);
  private readonly pickupRingGeo = new THREE.RingGeometry(0.24, 0.32, 24);
  private readonly pickupRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
  });

  // Shared weapon materials so pickups, projectiles & FP weapons reuse shader state cleanly
  private readonly cueMapleMat = new THREE.MeshStandardMaterial({ color: 0xe6c79c, roughness: 0.35 });
  private readonly cueButtMat = new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.28 });
  private readonly cueTipMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.7 });
  private readonly stoolSeatMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.45 });
  private readonly stoolWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.55 });
  private readonly stoolBrassMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    metalness: 0.75,
    roughness: 0.3,
  });
  private readonly chalkCubeMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.25,
    roughness: 0.88,
  });
  private readonly chalkPaperMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    bottleLib: BarBottleLibrary,
  ) {
    this.bottleLib = bottleLib;

    this.worldGroup.visible = false;
    scene.add(this.worldGroup);

    // CRITICAL: Attach alarmLight directly to `scene` (NOT hidden `worldGroup`) with intensity 0
    // so Three.js NEVER changes `NUM_POINT_LIGHTS` when a fight starts or ends!
    this.alarmLight = new THREE.PointLight(0xff5232, 0, 11, 1.4);
    this.alarmLight.position.set(0, 2.55, 0);
    scene.add(this.alarmLight);

    // Attach camera to scene so first-person arms & held bar weapons render cleanly!
    if (!camera.parent) {
      scene.add(camera);
    }
    this.fpGroup.visible = false;
    camera.add(this.fpGroup);

    this.fpWeapons = this.buildFirstPersonRig();
    this.prewarmPools();
  }

  /**
   * Pre-builds fighter rigs, pickup slots, projectile meshes, and FX particle pool up front
   * so Frame 1 of any Bar Brawl allocates ZERO meshes and compiles ZERO new WebGL shaders!
   */
  private prewarmPools(): void {
    // 1. Pre-warm both brawler roles (Hustler Opponent + Rowdy Patron)
    for (const role of ['opponent', 'patron'] as const) {
      const rig = this.createFighterRig(role);
      rig.root.visible = false;
      this.fighterPool.push(rig);
    }

    // 2. Pre-warm all 6 bar weapon pickup meshes matching PICKUP_SPAWN_SLOTS
    const pickupKinds: Exclude<BrawlWeaponKind, 'fists'>[] = [
      'bottle',
      'stool',
      'cue',
      'chalk',
      'bottle',
      'stool',
    ];
    for (const kind of pickupKinds) {
      this.pickupPool.push(this.createPooledPickup(kind));
    }

    // 3. Pre-warm flying thrown projectile meshes
    const projKinds: ('bottle' | 'chalk' | 'stool')[] = [
      'bottle',
      'bottle',
      'bottle',
      'bottle',
      'chalk',
      'chalk',
      'chalk',
      'stool',
      'stool',
    ];
    for (const kind of projKinds) {
      this.projectilePool.push(this.createPooledProjectile(kind));
    }

    // 4. Pre-warm reusable comic FX particle pool (sparks, glass/wood shards, blue chalk puffs)
    const addParticles = (kind: 'spark' | 'shard' | 'chalk', count: number) => {
      const geo =
        kind === 'chalk' ? this.chalkPuffGeo : kind === 'shard' ? this.shardGeo : this.sparkGeo;
      for (let i = 0; i < count; i += 1) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.visible = false;
        this.worldGroup.add(mesh);
        this.particlePool.push({
          kind,
          active: false,
          mesh,
          mat,
          vx: 0,
          vy: 0,
          vz: 0,
          rotSpeed: 0,
          life: 0,
          maxLife: 1,
          gravity: 5.4,
        });
      }
    };
    addParticles('spark', 38);
    addParticles('shard', 28);
    addParticles('chalk', 20);
  }

  private createPooledPickup(kind: Exclude<BrawlWeaponKind, 'fists'>): PooledPickupEntry {
    const group = new THREE.Group();
    const mesh = this.createWeaponMesh(
      kind,
      kind === 'chalk' ? 2.1 : kind === 'bottle' ? 1.45 : 0.9,
    );
    if (kind === 'cue') mesh.rotation.z = 0.55;
    group.add(mesh);
    group.visible = false;

    const ring = new THREE.Mesh(this.pickupRingGeo, this.pickupRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.visible = false;

    this.worldGroup.add(group, ring);
    return { kind, assignedPickupId: null, group, ring };
  }

  private createPooledProjectile(kind: 'bottle' | 'chalk' | 'stool'): PooledProjectileEntry {
    const mesh = this.createWeaponMesh(
      kind,
      kind === 'chalk' ? 1.85 : kind === 'bottle' ? 1.3 : 0.85,
    );
    mesh.visible = false;
    this.worldGroup.add(mesh);
    return { kind, assignedProjId: null, mesh };
  }

  /**
   * Temporarily toggles all brawl groups & pooled meshes visible during startup
   * `renderer.compile(scene, camera)` so every fighter, weapon, FP hand, and FX shader is
   * compiled ONCE during page load instead of stalling mid-match!
   */
  public setPrecompileVisible(visible: boolean): void {
    this.worldGroup.visible = visible;
    this.fpGroup.visible = visible;
    this.fpWeapons.cue.visible = visible;
    this.fpWeapons.stool.visible = visible;
    this.fpWeapons.bottle.visible = visible;
    this.fpWeapons.chalk.visible = visible;

    for (const rig of this.fighterPool) {
      rig.root.visible = visible;
      rig.starsGroup.visible = visible;
      rig.chalkCloudMesh.visible = visible;
      rig.dangerRing.visible = visible;
    }
    for (const p of this.pickupPool) {
      p.group.visible = visible;
      p.ring.visible = visible;
    }
    for (const proj of this.projectilePool) {
      proj.mesh.visible = visible;
    }
    // Make one sample of each particle geometry visible during compile
    let sawSpark = false;
    let sawShard = false;
    let sawChalk = false;
    for (const pt of this.particlePool) {
      if (!visible) {
        pt.mesh.visible = pt.active;
      } else if (pt.kind === 'spark' && !sawSpark) {
        pt.mesh.visible = true;
        sawSpark = true;
      } else if (pt.kind === 'shard' && !sawShard) {
        pt.mesh.visible = true;
        sawShard = true;
      } else if (pt.kind === 'chalk' && !sawChalk) {
        pt.mesh.visible = true;
        sawChalk = true;
      }
    }
  }

  private buildFirstPersonRig(): Record<Exclude<BrawlWeaponKind, 'fists'>, THREE.Group> {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb28b, roughness: 0.65 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });

    const makeArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.28, 12), sleeveMat);
      sleeve.rotation.x = Math.PI * 0.45;
      sleeve.position.set(0, -0.08, 0.14);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.032, 12), cuffMat);
      cuff.rotation.x = Math.PI * 0.45;
      cuff.position.set(0, -0.02, 0.02);

      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.1), skinMat);
      fist.position.set(0, 0.01, -0.04);
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.101, 0.052, 0.075), wrapMat);
      wrap.position.set(0, 0.012, -0.046);
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 0.065), skinMat);
      thumb.position.set(-side * 0.048, 0.025, -0.035);

      arm.add(sleeve, cuff, fist, wrap, thumb);
      return arm;
    };

    this.fpLeftArm = makeArm(-1);
    this.fpRightArm = makeArm(1);
    this.fpLeftArm.position.set(-0.27, -0.27, -0.45);
    this.fpRightArm.position.set(0.27, -0.27, -0.45);
    this.fpGroup.add(this.fpLeftArm, this.fpRightArm);

    const cue = this.createWeaponMesh('cue', 0.72);
    cue.rotation.set(Math.PI * 0.14, 0, -Math.PI * 0.18);
    cue.position.set(0.02, 0.14, -0.22);
    cue.visible = false;

    const stool = this.createWeaponMesh('stool', 0.62);
    stool.rotation.set(0.32, 0.2, -0.35);
    stool.position.set(0.08, 0.08, -0.22);
    stool.visible = false;

    const bottle = this.createWeaponMesh('bottle', 1.0);
    bottle.rotation.set(-0.18, 0, 0.18);
    bottle.position.set(-0.01, 0.09, -0.06);
    bottle.visible = false;

    const chalk = this.createWeaponMesh('chalk', 1.5);
    chalk.position.set(-0.01, 0.06, -0.07);
    chalk.visible = false;

    this.fpRightArm.add(cue, stool, bottle, chalk);
    return { cue, stool, bottle, chalk };
  }

  private createWeaponMesh(kind: Exclude<BrawlWeaponKind, 'fists'>, scale = 1): THREE.Group {
    const g = new THREE.Group();

    if (kind === 'cue') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.014, 0.82, 10), this.cueMapleMat);
      shaft.position.y = 0.22;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.45, 10), this.cueButtMat);
      handle.position.y = -0.38;
      const chalkTip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.025, 10), this.cueTipMat);
      chalkTip.position.y = 0.64;
      g.add(shaft, handle, chalkTip);
    } else if (kind === 'stool') {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 16), this.stoolSeatMat);
      seat.position.y = 0.34;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 18), this.stoolBrassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      g.add(seat, ring);

      const legGeo = new THREE.CylinderGeometry(0.015, 0.013, 0.56, 8);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const leg = new THREE.Mesh(legGeo, this.stoolWoodMat);
        leg.position.set(Math.cos(a) * 0.12, 0.06, Math.sin(a) * 0.12);
        leg.rotation.z = -Math.cos(a) * 0.12;
        leg.rotation.x = Math.sin(a) * 0.12;
        g.add(leg);
      }
    } else if (kind === 'bottle') {
      const b = this.bottleLib.createBottle({
        style: 'beer',
        glassHex: 0x92400e,
        liquidHex: 0xd97706,
        foilHex: 0xd4a64a,
        capHex: 0xfacc15,
        labelIdx: 5,
      });
      b.position.y = -0.11;
      g.add(b);
    } else {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), this.chalkCubeMat);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.057, 0.038, 0.057), this.chalkPaperMat);
      g.add(cube, band);
    }

    g.scale.setScalar(scale);
    return g;
  }

  private createFighterRig(role: BrawlEnemyRole): FighterRig3D {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const isOpp = role === 'opponent';
    const vestMat = new THREE.MeshStandardMaterial({
      color: isOpp ? 0x7f1d1d : 0x1d4ed8,
      roughness: 0.55,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: isOpp ? 0xf8fafc : 0xe2e8f0,
      roughness: 0.75,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: isOpp ? 0xe0ac82 : 0xd69f78,
      roughness: 0.65,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: isOpp ? 0x1e293b : 0x292524,
      roughness: 0.8,
    });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });
    const hatMat = new THREE.MeshStandardMaterial({
      color: isOpp ? 0x292524 : 0xdc2626,
      roughness: 0.65,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    const hitMats = [vestMat, shirtMat, skinMat];

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    root.add(shadow);

    const dangerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    dangerRing.rotation.x = -Math.PI / 2;
    dangerRing.position.y = 0.025;
    dangerRing.visible = false;
    root.add(dangerRing);

    const makeLeg = (sx: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.12, 0.72, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.66, 10), pantsMat);
      thigh.position.y = -0.33;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), bootMat);
      boot.position.set(0, -0.66, 0.04);
      leg.add(thigh, boot);
      return leg;
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    bodyGroup.add(leftLeg, rightLeg);

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(isOpp ? 0.44 : 0.5, 0.58, 0.26),
      vestMat,
    );
    torso.position.y = 1.04;
    torso.castShadow = true;

    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.275), shirtMat);
    shirtFront.position.set(0, 1.12, 0.005);
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(isOpp ? 0.46 : 0.52, 0.075, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x3f2314, roughness: 0.5 }),
    );
    belt.position.y = 0.77;
    const buckle = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.06, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 }),
    );
    buckle.position.set(0, 0.77, 0.145);
    bodyGroup.add(torso, shirtFront, belt, buckle);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.48, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.3, 0.26), skinMat);
    head.castShadow = true;

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, 0.02), eyeMat);
    eyeL.position.set(-0.06, 0.02, 0.13);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.06;

    const browMat = new THREE.MeshBasicMaterial({ color: 0x1c1917 });
    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.024, 0.025), browMat);
    browL.position.set(-0.062, 0.062, 0.135);
    browL.rotation.z = -0.25;
    const browR = browL.clone();
    browR.position.x = 0.062;
    browR.rotation.z = 0.25;

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.05), skinMat);
    nose.position.set(0, -0.02, 0.145);

    const beard = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.1, 0.08),
      new THREE.MeshStandardMaterial({ color: isOpp ? 0x292524 : 0x573b26, roughness: 0.9 }),
    );
    beard.position.set(0, -0.1, 0.11);

    headGroup.add(head, eyeL, eyeR, browL, browR, nose, beard);

    if (isOpp) {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), hatMat);
      crown.position.set(0, 0.16, -0.01);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.14), hatMat);
      brim.position.set(0, 0.13, 0.12);
      headGroup.add(crown, brim);
    } else {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.085, 12), hatMat);
      band.position.set(0, 0.12, 0);
      const hair = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.07, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85 }),
      );
      hair.position.set(0, 0.17, 0);
      headGroup.add(band, hair);
    }

    const starsGroup = new THREE.Group();
    starsGroup.position.set(0, 0.34, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), starMat);
      star.position.set(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
      starsGroup.add(star);
    }
    starsGroup.visible = false;
    headGroup.add(starsGroup);

    const chalkCloudMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.26, 1),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48,
        wireframe: false,
      }),
    );
    chalkCloudMesh.visible = false;
    headGroup.add(chalkCloudMesh);

    bodyGroup.add(headGroup);

    const makeArm = (sx: number): THREE.Group => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sx * (isOpp ? 0.28 : 0.32), 1.24, 0);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.3, 10), shirtMat);
      upper.position.set(0, -0.14, 0.04);
      upper.rotation.x = -0.35;

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.28, 10), skinMat);
      forearm.position.set(0, -0.22, 0.24);
      forearm.rotation.x = Math.PI * 0.45;

      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.11, 0.12), skinMat);
      fist.position.set(0, -0.19, 0.4);
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(0.122, 0.065, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 }),
      );
      tape.position.set(0, -0.19, 0.41);

      shoulder.add(upper, forearm, fist, tape);
      return shoulder;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    bodyGroup.add(leftArm, rightArm);

    this.worldGroup.add(root);
    return {
      role,
      assignedEnemyId: null,
      root,
      bodyGroup,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      starsGroup,
      chalkCloudMesh,
      dangerRing,
      hitMats,
    };
  }

  public spawnEvents(events: BrawlEvent[]): void {
    for (const ev of events) {
      if (ev.x === undefined || ev.y === undefined || ev.z === undefined) continue;
      if (ev.type === 'chalkPoof') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0x38bdf8, 16, 'chalk');
      } else if (ev.type === 'glassShatter') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfbbf24, 14, 'shard');
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfef3c7, 6, 'shard');
      } else if (ev.type === 'woodSnap') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xd97706, 12, 'shard');
      } else if (ev.type === 'counterHit' || ev.type === 'ko') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfacc15, 18, 'spark');
        this.spawnBurst(ev.x, ev.y, ev.z, 0xf97316, 10, 'spark');
      } else if (ev.type === 'punch' || ev.type === 'heavy' || ev.type === 'parry') {
        this.spawnBurst(ev.x, ev.y, ev.z, ev.color ?? 0xfb923c, 12, 'spark');
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    kind: 'spark' | 'shard' | 'chalk',
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i += 1) {
      const pt = this.particlePool[i];
      if (pt.kind !== kind || pt.active) continue;

      pt.active = true;
      pt.mat.color.setHex(hexColor);
      pt.mat.opacity = kind === 'chalk' ? 0.65 : 0.95;
      pt.mesh.position.set(x, y, z);
      pt.mesh.rotation.set(0, 0, 0);
      pt.mesh.visible = true;

      const theta = Math.random() * Math.PI * 2;
      const spd = kind === 'chalk' ? 0.4 + Math.random() * 1.1 : 1.4 + Math.random() * 2.8;
      pt.vx = Math.cos(theta) * spd;
      pt.vy = (kind === 'chalk' ? 0.25 : 0.9) + Math.random() * 1.8;
      pt.vz = Math.sin(theta) * spd;
      pt.rotSpeed = (Math.random() - 0.5) * 14;
      pt.life = kind === 'chalk' ? 0.75 + Math.random() * 0.45 : 0.35 + Math.random() * 0.25;
      pt.maxLife = kind === 'chalk' ? 1.2 : 0.6;
      pt.gravity = kind === 'chalk' ? 0.35 : 5.4;
      spawned += 1;
    }
  }

  public sync(
    brawl: BrawlSessionState | null,
    walkBobPhase: number,
    dt: number,
    timeSec: number,
  ): void {
    if (!brawl) {
      if (this.worldGroup.visible) {
        this.worldGroup.visible = false;
        this.fpGroup.visible = false;
        this.alarmLight.intensity = 0;
        this.hidePooledEntities();
      }
      return;
    }

    this.worldGroup.visible = true;
    this.fpGroup.visible = true;

    // Dramatic warm-red fight-night pulsing tavern glow (no scene light count mutation!)
    this.alarmLight.intensity = 1.6 + Math.sin(timeSec * 6.5) * 0.65;

    // 1. Sync & Animate Pre-Warmed 3D Bar Fighters
    const activeEnemyIds = new Set<number>();
    for (const e of brawl.enemies) activeEnemyIds.add(e.id);
    for (const rig of this.fighterPool) {
      if (rig.assignedEnemyId !== null && !activeEnemyIds.has(rig.assignedEnemyId)) {
        rig.assignedEnemyId = null;
        rig.root.visible = false;
      }
    }
    for (const e of brawl.enemies) {
      let rig = this.fighterPool.find((r) => r.assignedEnemyId === e.id);
      if (!rig) {
        rig = this.fighterPool.find((r) => r.role === e.role && r.assignedEnemyId === null);
        if (!rig) {
          rig = this.createFighterRig(e.role);
          this.fighterPool.push(rig);
        }
        rig.assignedEnemyId = e.id;
      }
      rig.root.visible = true;
      this.animateFighter(rig, e, timeSec);
    }

    // 2. Sync Pre-Warmed Glowing 3D Bar Weapon Pickups
    const activePickupIds = new Set<number>();
    for (const p of brawl.pickups) activePickupIds.add(p.id);
    for (const entry of this.pickupPool) {
      if (entry.assignedPickupId !== null && !activePickupIds.has(entry.assignedPickupId)) {
        entry.assignedPickupId = null;
        entry.group.visible = false;
        entry.ring.visible = false;
      }
    }
    for (const p of brawl.pickups) {
      let entry = this.pickupPool.find((e) => e.assignedPickupId === p.id);
      if (!entry) {
        entry = this.pickupPool.find((e) => e.kind === p.kind && e.assignedPickupId === null);
        if (!entry) {
          entry = this.createPooledPickup(p.kind);
          this.pickupPool.push(entry);
        }
        entry.assignedPickupId = p.id;
      }

      entry.group.visible = !p.taken;
      entry.ring.visible = !p.taken;
      if (!p.taken) {
        const hover = 0.55 + Math.sin(timeSec * 3.4 + p.id) * 0.07;
        entry.group.position.set(
          p.x,
          p.kind === 'stool' ? 0.32 + Math.sin(timeSec * 3.4 + p.id) * 0.04 : hover,
          p.z,
        );
        entry.group.rotation.y = timeSec * 1.35 + p.id;
        entry.ring.position.set(p.x, 0.025, p.z);
        const s = 0.94 + Math.sin(timeSec * 5 + p.id) * 0.1;
        entry.ring.scale.setScalar(s);
      }
    }

    // 3. Sync Pre-Warmed Flying Thrown Bar Projectiles
    const activeProjIds = new Set<number>();
    for (const proj of brawl.projectiles) activeProjIds.add(proj.id);
    for (const entry of this.projectilePool) {
      if (entry.assignedProjId !== null && !activeProjIds.has(entry.assignedProjId)) {
        entry.assignedProjId = null;
        entry.mesh.visible = false;
      }
    }
    for (const proj of brawl.projectiles) {
      let entry = this.projectilePool.find((e) => e.assignedProjId === proj.id);
      if (!entry) {
        entry = this.projectilePool.find(
          (e) => e.kind === proj.kind && e.assignedProjId === null,
        );
        if (!entry) {
          entry = this.createPooledProjectile(proj.kind);
          this.projectilePool.push(entry);
        }
        entry.assignedProjId = proj.id;
      }
      entry.mesh.visible = true;
      entry.mesh.position.set(proj.x, proj.y, proj.z);
      entry.mesh.rotation.set(proj.rotX, 0, proj.rotZ);
    }

    // 4. Animate First-Person Hands & Held Bar Weapon
    this.animateFirstPersonHands(brawl, walkBobPhase, timeSec);

    // 5. Update Pooled 3D Brawl FX Particles (zero runtime allocations!)
    for (let i = 0; i < this.particlePool.length; i += 1) {
      const pt = this.particlePool[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        pt.mesh.visible = false;
        continue;
      }
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vy -= pt.gravity * dt;
      pt.mesh.rotation.x += pt.rotSpeed * dt;
      pt.mesh.rotation.y += pt.rotSpeed * 0.7 * dt;
      const ratio = Math.max(0, pt.life / pt.maxLife);
      pt.mat.opacity = ratio * 0.9;
    }
  }

  private animateFighter(rig: FighterRig3D, e: BrawlEnemyState, timeSec: number): void {
    rig.root.position.set(e.x, 0, e.z);
    rig.root.rotation.y = e.yaw;

    // Hit flash tint
    for (const mat of rig.hitMats) {
      mat.emissive.setHex(e.hitFlash > 0.05 ? 0xff4500 : 0x000000);
      mat.emissiveIntensity = e.hitFlash * 0.65;
    }

    // Reset default pose
    rig.bodyGroup.position.set(0, 0, 0);
    rig.bodyGroup.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(-0.22, 0.16, 0.08);
    rig.rightArm.rotation.set(-0.22, -0.16, -0.08);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.dangerRing.visible = false;

    const showStars = e.action === 'stunned' || e.action === 'knockedDown';
    rig.starsGroup.visible = showStars;
    if (showStars) {
      rig.starsGroup.rotation.y = timeSec * 4.5;
    }

    rig.chalkCloudMesh.visible = e.blindedTimer > 0;
    if (e.blindedTimer > 0) {
      rig.chalkCloudMesh.rotation.y = timeSec * 2.2;
      rig.chalkCloudMesh.scale.setScalar(1 + Math.sin(timeSec * 8) * 0.12);
    }

    if (e.action === 'knockedDown') {
      rig.bodyGroup.rotation.x = -Math.PI * 0.48;
      rig.bodyGroup.position.set(0, 0.15, -0.55);
      rig.leftArm.rotation.set(-1.1, 0, 0.65);
      rig.rightArm.rotation.set(-1.1, 0, -0.65);
      return;
    }

    if (e.action === 'stunned') {
      const wobble = Math.sin(timeSec * 12) * 0.18;
      rig.bodyGroup.rotation.z = wobble;
      rig.bodyGroup.rotation.x = -0.14;
      rig.leftArm.rotation.set(-0.5, 0.3, 0.45);
      rig.rightArm.rotation.set(-0.5, -0.3, -0.45);
      return;
    }

    if (e.action === 'windup') {
      const t = 1 - e.actionTimer / Math.max(0.01, e.actionDuration);
      const isBig = e.attackKind === 'haymaker' || e.attackKind === 'bottleThrow';
      rig.bodyGroup.rotation.y = -0.55 * t;
      rig.bodyGroup.rotation.x = -0.12 * t;
      rig.rightArm.rotation.set(isBig ? -1.95 * t : -0.85 * t, -0.55 * t, -0.5 * t);
      rig.leftArm.rotation.set(-0.4, 0.35, 0.25);

      if (isBig) {
        rig.dangerRing.visible = true;
        const pulse = 1 + Math.sin(timeSec * 22) * 0.12;
        rig.dangerRing.scale.setScalar(pulse);
        (rig.dangerRing.material as THREE.MeshBasicMaterial).color.setHex(
          e.attackKind === 'bottleThrow' ? 0xf59e0b : 0xf43f5e,
        );
      }
      return;
    }

    if (e.action === 'attack') {
      const t = 1 - e.actionTimer / Math.max(0.01, e.actionDuration);
      const punchCurve = Math.sin(t * Math.PI);
      rig.bodyGroup.rotation.y = 0.55 * punchCurve;
      rig.bodyGroup.position.z = 0.24 * punchCurve;
      rig.rightArm.rotation.set(-1.35 * punchCurve - 0.15, 0.25 * punchCurve, -0.1);
      return;
    }

    // Boxing bounce & walking stride
    const stride = e.action === 'approach' ? Math.sin(e.animPhase) * 0.42 : 0;
    const bounce = Math.abs(Math.sin(e.animPhase)) * 0.045;
    rig.bodyGroup.position.y = bounce;
    rig.leftLeg.rotation.x = stride;
    rig.rightLeg.rotation.x = -stride;
    rig.leftArm.rotation.x = -0.35 + Math.sin(e.animPhase) * 0.15;
    rig.rightArm.rotation.x = -0.35 - Math.sin(e.animPhase) * 0.15;
  }

  private animateFirstPersonHands(
    brawl: BrawlSessionState,
    walkBobPhase: number,
    timeSec: number,
  ): void {
    const w = brawl.playerWeapon;
    this.fpWeapons.cue.visible = w === 'cue';
    this.fpWeapons.stool.visible = w === 'stool';
    this.fpWeapons.bottle.visible = w === 'bottle';
    this.fpWeapons.chalk.visible = w === 'chalk';

    const idleX = Math.sin(timeSec * 3.1) * 0.008;
    const idleY = Math.cos(timeSec * 6.2) * 0.009 + Math.sin(walkBobPhase) * 0.014;

    let lx = -0.26 + idleX;
    let ly = -0.27 + idleY;
    let lz = -0.45;
    let lRotX = 0;
    let lRotZ = -0.14;

    let rx = 0.26 - idleX;
    let ry = -0.27 - idleY;
    let rz = -0.45;
    let rRotX = 0;
    let rRotZ = 0.14;

    if (brawl.isDucking) {
      ly -= 0.06;
      ry -= 0.06;
      lRotZ -= 0.16;
      rRotZ += 0.16;
    }

    if (brawl.isBlocking) {
      lx = -0.12;
      ly = -0.13;
      lz = -0.37;
      lRotX = 0.25;
      lRotZ = -0.42;

      rx = 0.12;
      ry = -0.13;
      rz = -0.37;
      rRotX = 0.25;
      rRotZ = 0.42;
    }

    if (brawl.playerAttackTimer > 0) {
      const t = 1 - brawl.playerAttackTimer / Math.max(0.01, brawl.playerAttackDuration);
      const thrust = Math.sin(t * Math.PI);

      if (brawl.playerAttackKind === 'jab') {
        lx += 0.14 * thrust;
        ly += 0.08 * thrust;
        lz -= 0.34 * thrust;
        lRotX -= 0.28 * thrust;
      } else if (brawl.playerAttackKind === 'hook' || brawl.playerAttackKind === 'heavy') {
        const mult = brawl.playerAttackKind === 'heavy' ? 1.35 : 1.0;
        rx -= 0.22 * thrust * mult;
        ry += 0.09 * thrust * mult;
        lz -= 0.04 * thrust;
        rz -= 0.34 * thrust * mult;
        rRotX -= 0.45 * thrust * mult;
        rRotZ += 0.55 * thrust * mult;
      } else if (brawl.playerAttackKind === 'weaponSwing') {
        rx -= 0.32 * thrust;
        ry += 0.14 * thrust;
        rz -= 0.24 * thrust;
        rRotX -= 0.72 * thrust;
        rRotZ += 0.85 * thrust;
      } else if (brawl.playerAttackKind === 'throw') {
        ry += 0.15 * thrust;
        rz -= 0.32 * thrust;
        rRotX -= 0.65 * thrust;
      }
    }

    this.fpLeftArm.position.set(lx, ly, lz);
    this.fpLeftArm.rotation.set(lRotX, 0.18, lRotZ);
    this.fpRightArm.position.set(rx, ry, rz);
    this.fpRightArm.rotation.set(rRotX, -0.18, rRotZ);
  }

  private hidePooledEntities(): void {
    for (const rig of this.fighterPool) {
      rig.assignedEnemyId = null;
      rig.root.visible = false;
    }
    for (const entry of this.pickupPool) {
      entry.assignedPickupId = null;
      entry.group.visible = false;
      entry.ring.visible = false;
    }
    for (const entry of this.projectilePool) {
      entry.assignedProjId = null;
      entry.mesh.visible = false;
    }
    for (const pt of this.particlePool) {
      pt.active = false;
      pt.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.hidePooledEntities();
    this.sparkGeo.dispose();
    this.shardGeo.dispose();
    this.chalkPuffGeo.dispose();
    this.pickupRingGeo.dispose();
    this.pickupRingMat.dispose();
    for (const pt of this.particlePool) {
      pt.mat.dispose();
    }
  }
}
