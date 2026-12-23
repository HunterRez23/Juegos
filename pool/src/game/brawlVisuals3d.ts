import * as THREE from 'three';
import {
  BrawlEnemyRole,
  BrawlEnemyState,
  BrawlEvent,
  BrawlSessionState,
} from './brawl';
import { BrawlWeaponKind } from './types';

interface FighterRig3D {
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

interface BrawlParticle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
  gravity: number;
}

/**
 * Self-contained Three.js visual layer for the 3D Bar Brawl minigame:
 * - Articulated stylized 3D bar fighters (Hustler & Rowdy Patron) with animated boxing stances,
 *   telegraphed haymaker windups, chalk-blinded clouds, and comic knockout stars
 * - First-person boxing hands + dynamically swapped held bar weapons (Pool Cue, Bar Stool,
 *   Beer Bottle, Chalk Cube) attached cleanly to the player camera
 * - Glowing 3D bar weapon pickups around the room & spinning thrown projectiles
 * - Comic hit sparks, amber glass shards, wood splinters, blue chalk bursts & dramatic pub lighting
 */
export class BrawlVisuals3D {
  private readonly worldGroup = new THREE.Group();
  private readonly fpGroup = new THREE.Group();
  private readonly alarmLight: THREE.PointLight;

  private fighterRigs = new Map<number, FighterRig3D>();
  private pickupMeshes = new Map<number, { group: THREE.Group; ring: THREE.Mesh }>();
  private projectileMeshes = new Map<number, THREE.Group>();
  private particles: BrawlParticle3D[] = [];

  // First-person viewmodel parts
  private fpLeftArm!: THREE.Group;
  private fpRightArm!: THREE.Group;
  private fpWeapons: Record<Exclude<BrawlWeaponKind, 'fists'>, THREE.Group>;

  // Shared particle geometries
  private sparkGeo = new THREE.OctahedronGeometry(0.028, 0);
  private shardGeo = new THREE.TetrahedronGeometry(0.024, 0);
  private chalkPuffGeo = new THREE.SphereGeometry(0.065, 8, 8);

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.worldGroup.visible = false;
    scene.add(this.worldGroup);

    // Subtle pulsing amber/crimson fight-night bar accent light
    this.alarmLight = new THREE.PointLight(0xff5232, 0, 11, 1.4);
    this.alarmLight.position.set(0, 2.55, 0);
    this.worldGroup.add(this.alarmLight);

    // Attach camera to scene so first-person arms & held bar weapons render cleanly!
    if (!camera.parent) {
      scene.add(camera);
    }
    this.fpGroup.visible = false;
    camera.add(this.fpGroup);

    this.fpWeapons = this.buildFirstPersonRig();
  }

  private buildFirstPersonRig(): Record<Exclude<BrawlWeaponKind, 'fists'>, THREE.Group> {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb28b, roughness: 0.65 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });

    const makeArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      // Forearm
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.28, 12), sleeveMat);
      sleeve.rotation.x = Math.PI * 0.45;
      sleeve.position.set(0, -0.08, 0.14);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.032, 12), cuffMat);
      cuff.rotation.x = Math.PI * 0.45;
      cuff.position.set(0, -0.02, 0.02);

      // Clenched boxing fist with knuckle wrap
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

    // Held weapon models attached cleanly to right hand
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
      const maple = new THREE.MeshStandardMaterial({ color: 0xe6c79c, roughness: 0.35 });
      const butt = new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.28 });
      const tip = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.7 });

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.014, 0.82, 10), maple);
      shaft.position.y = 0.22;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.45, 10), butt);
      handle.position.y = -0.38;
      const chalkTip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.025, 10), tip);
      chalkTip.position.y = 0.64;
      g.add(shaft, handle, chalkTip);
    } else if (kind === 'stool') {
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.45 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.55 });
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        metalness: 0.75,
        roughness: 0.3,
      });

      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 16), seatMat);
      seat.position.y = 0.34;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 18), brassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      g.add(seat, ring);

      const legGeo = new THREE.CylinderGeometry(0.015, 0.013, 0.56, 8);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(Math.cos(a) * 0.12, 0.06, Math.sin(a) * 0.12);
        leg.rotation.z = -Math.cos(a) * 0.12;
        leg.rotation.x = Math.sin(a) * 0.12;
        g.add(leg);
      }
    } else if (kind === 'bottle') {
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xb45309,
        roughness: 0.12,
        metalness: 0.05,
        transmission: 0.35,
        clearcoat: 1.0,
      });
      const labelMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.044, 0.16, 12), glassMat);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.036, 0.11, 12), glassMat);
      neck.position.y = 0.13;
      const label = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.072, 12), labelMat);
      label.position.y = -0.005;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 10), capMat);
      cap.position.y = 0.19;
      g.add(body, neck, label, cap);
    } else {
      const chalkMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.25,
        roughness: 0.88,
      });
      const paperMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), chalkMat);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.057, 0.038, 0.057), paperMat);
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

    // Contact shadow on pub floor
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    root.add(shadow);

    // Pulsing telegraph danger ring on floor (lights up bright red/gold on counterable haymaker!)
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

    // Legs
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

    // Torso (broad stylized bar-brawler silhouette!)
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(isOpp ? 0.44 : 0.5, 0.58, 0.26),
      vestMat,
    );
    torso.position.y = 1.04;
    torso.castShadow = true;

    // White shirt chest V & gold belt buckle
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

    // Head with angry brows, nose, flat cap (Hustler) or bandana (Rowdy Patron)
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
      // Classic pool-hall flat cap
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), hatMat);
      crown.position.set(0, 0.16, -0.01);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.14), hatMat);
      brim.position.set(0, 0.13, 0.12);
      headGroup.add(crown, brim);
    } else {
      // Rowdy red bandana wrap + tail
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.085, 12), hatMat);
      band.position.set(0, 0.12, 0);
      const hair = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.07, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85 }),
      );
      hair.position.set(0, 0.17, 0);
      headGroup.add(band, hair);
    }

    // Orbiting comic golden knockout / stun stars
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

    // Translucent cyan chalk blind cloud around head when hit by Chalk Cube!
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

    // Hinged Arms + Boxing Fists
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
        this.spawnBurst(ev.x, ev.y, ev.z, 0x38bdf8, 18, 'chalk');
      } else if (ev.type === 'glassShatter') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfbbf24, 16, 'shard');
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfef3c7, 8, 'shard');
      } else if (ev.type === 'woodSnap') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xd97706, 14, 'shard');
      } else if (ev.type === 'counterHit' || ev.type === 'ko') {
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfacc15, 22, 'spark');
        this.spawnBurst(ev.x, ev.y, ev.z, 0xf97316, 12, 'spark');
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
    const geo =
      kind === 'chalk' ? this.chalkPuffGeo : kind === 'shard' ? this.shardGeo : this.sparkGeo;
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: kind === 'chalk' ? 0.65 : 0.95,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      this.worldGroup.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const spd = kind === 'chalk' ? 0.4 + Math.random() * 1.1 : 1.4 + Math.random() * 2.8;
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * spd,
        vy: (kind === 'chalk' ? 0.25 : 0.9) + Math.random() * 1.8,
        vz: Math.sin(theta) * spd,
        rotSpeed: (Math.random() - 0.5) * 14,
        life: kind === 'chalk' ? 0.75 + Math.random() * 0.45 : 0.35 + Math.random() * 0.25,
        maxLife: kind === 'chalk' ? 1.2 : 0.6,
        gravity: kind === 'chalk' ? 0.35 : 5.4,
      });
    }
  }

  public sync(
    brawl: BrawlSessionState | null,
    walkBobPhase: number,
    dt: number,
    timeSec: number,
  ): void {
    if (!brawl) {
      this.worldGroup.visible = false;
      this.fpGroup.visible = false;
      this.alarmLight.intensity = 0;
      this.clearDynamicEntities();
      return;
    }

    this.worldGroup.visible = true;
    this.fpGroup.visible = true;

    // Dramatic warm-red fight-night pulsing tavern glow
    this.alarmLight.intensity = 1.6 + Math.sin(timeSec * 6.5) * 0.65;

    // 1. Sync & Animate 3D Bar Fighters
    const activeEnemyIds = new Set<number>();
    for (const e of brawl.enemies) {
      activeEnemyIds.add(e.id);
      let rig = this.fighterRigs.get(e.id);
      if (!rig) {
        rig = this.createFighterRig(e.role);
        this.fighterRigs.set(e.id, rig);
      }
      this.animateFighter(rig, e, timeSec);
    }
    for (const [id, rig] of this.fighterRigs) {
      if (!activeEnemyIds.has(id)) {
        this.worldGroup.remove(rig.root);
        this.fighterRigs.delete(id);
      }
    }

    // 2. Sync Glowing 3D Bar Weapon Pickups
    const activePickupIds = new Set<number>();
    for (const p of brawl.pickups) {
      activePickupIds.add(p.id);
      let entry = this.pickupMeshes.get(p.id);
      if (!entry) {
        const group = new THREE.Group();
        const mesh = this.createWeaponMesh(p.kind, p.kind === 'chalk' ? 2.1 : p.kind === 'bottle' ? 1.45 : 0.9);
        if (p.kind === 'cue') mesh.rotation.z = 0.55;
        group.add(mesh);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.32, 24),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        this.worldGroup.add(group, ring);
        entry = { group, ring };
        this.pickupMeshes.set(p.id, entry);
      }

      entry.group.visible = !p.taken;
      entry.ring.visible = !p.taken;
      if (!p.taken) {
        const hover = 0.55 + Math.sin(timeSec * 3.4 + p.id) * 0.07;
        entry.group.position.set(p.x, p.kind === 'stool' ? 0.32 + Math.sin(timeSec * 3.4 + p.id) * 0.04 : hover, p.z);
        entry.group.rotation.y = timeSec * 1.35 + p.id;
        entry.ring.position.set(p.x, 0.025, p.z);
        const s = 0.94 + Math.sin(timeSec * 5 + p.id) * 0.1;
        entry.ring.scale.setScalar(s);
      }
    }
    for (const [id, entry] of this.pickupMeshes) {
      if (!activePickupIds.has(id)) {
        this.worldGroup.remove(entry.group, entry.ring);
        this.pickupMeshes.delete(id);
      }
    }

    // 3. Sync Flying Thrown Bar Projectiles
    const activeProjIds = new Set<number>();
    for (const proj of brawl.projectiles) {
      activeProjIds.add(proj.id);
      let mesh = this.projectileMeshes.get(proj.id);
      if (!mesh) {
        mesh = this.createWeaponMesh(
          proj.kind,
          proj.kind === 'chalk' ? 1.85 : proj.kind === 'bottle' ? 1.3 : 0.85,
        );
        this.worldGroup.add(mesh);
        this.projectileMeshes.set(proj.id, mesh);
      }
      mesh.position.set(proj.x, proj.y, proj.z);
      mesh.rotation.set(proj.rotX, 0, proj.rotZ);
    }
    for (const [id, mesh] of this.projectileMeshes) {
      if (!activeProjIds.has(id)) {
        this.worldGroup.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // 4. Animate First-Person Hands & Held Bar Weapon
    this.animateFirstPersonHands(brawl, walkBobPhase, timeSec);

    // 5. Update 3D Brawl FX Particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.worldGroup.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vy -= pt.gravity * dt;
      pt.mesh.rotation.x += pt.rotSpeed * dt;
      pt.mesh.rotation.y += pt.rotSpeed * 0.7 * dt;
      const ratio = Math.max(0, pt.life / pt.maxLife);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.9;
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

    // Base guard positions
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

    // Duck lowers fists slightly & tilts guard
    if (brawl.isDucking) {
      ly -= 0.06;
      ry -= 0.06;
      lRotZ -= 0.16;
      rRotZ += 0.16;
    }

    // Block snaps both forearms tightly up across your center field!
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

    // Active punch / weapon swing / throw animation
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

  private clearDynamicEntities(): void {
    for (const rig of this.fighterRigs.values()) {
      this.worldGroup.remove(rig.root);
    }
    this.fighterRigs.clear();

    for (const entry of this.pickupMeshes.values()) {
      this.worldGroup.remove(entry.group, entry.ring);
    }
    this.pickupMeshes.clear();

    for (const mesh of this.projectileMeshes.values()) {
      this.worldGroup.remove(mesh);
    }
    this.projectileMeshes.clear();

    for (const pt of this.particles) {
      this.worldGroup.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }

  public dispose(): void {
    this.clearDynamicEntities();
    this.sparkGeo.dispose();
    this.shardGeo.dispose();
    this.chalkPuffGeo.dispose();
  }
}
