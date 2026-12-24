import * as THREE from 'three';
import { getJukeboxTrack, JukeboxTrackId } from './progression';

export const JUKEBOX_POS = { x: -5.55, z: -6.18 } as const;

interface AmbientPersonRig {
  root: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  role: 'bartender' | 'stool' | 'cuePlayer' | 'watcher';
  baseX: number;
  baseZ: number;
  baseYaw: number;
  phase: number;
}

/**
 * Brings the Breakpoint 3D Bar Lounge to life at 60+ FPS:
 * - Animated bartender behind the craft bar counter pacing between taps & polishing pint glasses
 * - 6 lively patrons seated on bar stools & casually playing/chatting at neighboring pool tables
 *   (and raising their arms / cheering dynamically whenever a 3D Bar Brawl erupts!)
 * - Glowing vintage Wurlitzer-style 3D Jukebox with audio-reactive neon tube arches
 */
export class LoungeLife3D {
  private readonly group = new THREE.Group();
  private readonly people: AmbientPersonRig[] = [];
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

  private createStylizedPerson(opts: {
    shirtHex: number;
    vestHex?: number;
    apronHex?: number;
    pantsHex: number;
    skinHex: number;
    hairHex: number;
    seated?: boolean;
    prop?: 'shaker' | 'pint' | 'cue' | 'none';
  }): Omit<AmbientPersonRig, 'role' | 'baseX' | 'baseZ' | 'baseYaw' | 'phase'> {
    const root = new THREE.Group();
    const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtHex, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinHex, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsHex, roughness: 0.82 });
    const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairHex, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });

    const yBase = opts.seated ? 0.56 : 0;

    // Legs (standing or seated bent knees!)
    for (const sx of [-1, 1]) {
      if (opts.seated) {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.065, 0.36, 10), pantsMat);
        thigh.rotation.x = Math.PI / 2;
        thigh.position.set(sx * 0.11, yBase + 0.16, 0.16);
        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.48, 10), pantsMat);
        shin.position.set(sx * 0.11, yBase - 0.08, 0.32);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.2), shoeMat);
        shoe.position.set(sx * 0.11, yBase - 0.32, 0.36);
        root.add(thigh, shin, shoe);
      } else {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.064, 0.74, 10), pantsMat);
        leg.position.set(sx * 0.11, 0.39, 0);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.22), shoeMat);
        shoe.position.set(sx * 0.11, 0.045, 0.03);
        root.add(leg, shoe);
      }
    }

    // Torso + optional vest or bartender apron + bowtie
    const torsoY = opts.seated ? yBase + 0.48 : 1.05;
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.54, 0.23),
      opts.vestHex !== undefined
        ? new THREE.MeshStandardMaterial({ color: opts.vestHex, roughness: 0.6 })
        : shirtMat,
    );
    torso.position.y = torsoY;
    root.add(torso);

    if (opts.apronHex !== undefined) {
      const apronMat = new THREE.MeshStandardMaterial({ color: opts.apronHex, roughness: 0.78 });
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.66, 0.03), apronMat);
      apron.position.set(0, torsoY - 0.14, 0.125);
      const bow = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.042, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 }),
      );
      bow.position.set(0, torsoY + 0.23, 0.125);
      root.add(apron, bow);
    }

    // Head
    const head = new THREE.Group();
    head.position.set(0, torsoY + 0.42, 0);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.23), skinMat);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.095, 0.245), hairMat);
    hair.position.set(0, 0.12, -0.01);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.015), eyeMat);
    eL.position.set(-0.055, 0.015, 0.118);
    const eR = eL.clone();
    eR.position.x = 0.055;
    head.add(skull, hair, eL, eR);
    root.add(head);

    // Arms
    const makeArm = (sx: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.25, torsoY + 0.2, 0);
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

    // Handheld lounge props!
    if (opts.prop === 'shaker') {
      const shaker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.028, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 }),
      );
      shaker.position.set(0, -0.24, 0.3);
      rightArm.add(shaker);
    } else if (opts.prop === 'pint') {
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.028, 0.13, 12),
        new THREE.MeshPhysicalMaterial({
          color: 0xf59e0b,
          roughness: 0.15,
          transparent: true,
          opacity: 0.85,
          clearcoat: 1,
        }),
      );
      glass.position.set(0, -0.24, 0.3);
      rightArm.add(glass);
    } else if (opts.prop === 'cue') {
      const cue = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.015, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: 0xdfb982, roughness: 0.3 }),
      );
      cue.rotation.x = Math.PI * 0.45;
      cue.position.set(0, -0.22, 0.48);
      rightArm.add(cue);
    }

    root.add(leftArm, rightArm);
    return { root, head, leftArm, rightArm };
  }

  private buildBartender(): void {
    const rig = this.createStylizedPerson({
      shirtHex: 0xf8fafc,
      apronHex: 0x18181b,
      pantsHex: 0x0f172a,
      skinHex: 0xe0b08a,
      hairHex: 0x292524,
      prop: 'shaker',
    });
    rig.root.position.set(0.3, 0, -5.65);
    this.group.add(rig.root);
    this.people.push({
      ...rig,
      role: 'bartender',
      baseX: 0.3,
      baseZ: -5.65,
      baseYaw: 0,
      phase: 0,
    });
  }

  private buildPatrons(): void {
    const specs: {
      role: AmbientPersonRig['role'];
      x: number;
      z: number;
      yaw: number;
      shirtHex: number;
      vestHex?: number;
      pantsHex: number;
      skinHex: number;
      hairHex: number;
      seated?: boolean;
      prop?: 'pint' | 'cue' | 'none';
      phase: number;
    }[] = [
      // 2 Patrons seated at the craft bar stools facing the bartender!
      {
        role: 'stool',
        x: -2.0,
        z: -4.2,
        yaw: Math.PI,
        shirtHex: 0x1e3a5f,
        pantsHex: 0x1e293b,
        skinHex: 0xd9a27c,
        hairHex: 0x451a03,
        seated: true,
        prop: 'pint',
        phase: 0.4,
      },
      {
        role: 'stool',
        x: 2.0,
        z: -4.2,
        yaw: Math.PI,
        shirtHex: 0x7c2d12,
        pantsHex: 0x27272a,
        skinHex: 0xe8bc96,
        hairHex: 0x1c1917,
        seated: true,
        prop: 'pint',
        phase: 2.1,
      },
      // 2 Patrons playing casual 9-Ball at the Left-Wing Tournament Blue table (-5.45, -0.35)
      {
        role: 'cuePlayer',
        x: -5.45,
        z: 0.92,
        yaw: Math.PI,
        shirtHex: 0x0f766e,
        vestHex: 0x1e293b,
        pantsHex: 0x1e293b,
        skinHex: 0xd49b72,
        hairHex: 0x292524,
        prop: 'cue',
        phase: 1.0,
      },
      {
        role: 'watcher',
        x: -3.52,
        z: -0.35,
        yaw: -Math.PI * 0.5,
        shirtHex: 0x991b1b,
        pantsHex: 0x1f2937,
        skinHex: 0xe5b892,
        hairHex: 0x713f12,
        prop: 'pint',
        phase: 3.3,
      },
      // 2 Patrons chatting beside the Right-Wing Emerald table (+5.45, -0.35)
      {
        role: 'cuePlayer',
        x: 5.45,
        z: 0.92,
        yaw: Math.PI,
        shirtHex: 0x4338ca,
        pantsHex: 0x18181b,
        skinHex: 0xc68b5f,
        hairHex: 0x18181b,
        prop: 'cue',
        phase: 4.5,
      },
      {
        role: 'watcher',
        x: 3.55,
        z: -0.45,
        yaw: Math.PI * 0.5,
        shirtHex: 0x065f46,
        vestHex: 0x3f2314,
        pantsHex: 0x27272a,
        skinHex: 0xe2b28b,
        hairHex: 0x3b2314,
        prop: 'pint',
        phase: 5.2,
      },
    ];

    for (const s of specs) {
      const rig = this.createStylizedPerson(s);
      rig.root.position.set(s.x, 0, s.z);
      rig.root.rotation.y = s.yaw;
      this.group.add(rig.root);
      this.people.push({
        ...rig,
        role: s.role,
        baseX: s.x,
        baseZ: s.z,
        baseYaw: s.yaw,
        phase: s.phase,
      });
    }
  }

  private buildVintageJukebox(): void {
    const jb = new THREE.Group();
    jb.position.set(JUKEBOX_POS.x, 0, JUKEBOX_POS.z);

    const walnutMat = new THREE.MeshPhysicalMaterial({
      color: 0x4a2614,
      roughness: 0.28,
      clearcoat: 0.72,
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

    // Cabinet base & arched top housing
    const lowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.18, 0.56), walnutMat);
    lowerBox.position.y = 0.59;
    const archTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.56, 24, 1, false, 0, Math.PI),
      walnutMat,
    );
    archTop.rotation.x = Math.PI / 2;
    archTop.rotation.z = Math.PI / 2;
    archTop.position.y = 1.18;

    // Glowing neon tube arch trim!
    this.jukeboxArchMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const neonArch = new THREE.Mesh(
      new THREE.TorusGeometry(0.425, 0.028, 12, 28, Math.PI),
      this.jukeboxArchMat,
    );
    neonArch.position.set(0, 1.18, 0.285);

    // Side glowing pilasters
    for (const sx of [-0.425, 0.425]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.05, 10), this.jukeboxArchMat);
      tube.position.set(sx, 0.65, 0.285);
      jb.add(tube);
    }

    // Golden Art-Deco speaker grille + chrome trim bars
    const speakerBox = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.04), goldGrilleMat);
    speakerBox.position.set(0, 0.42, 0.28);
    for (let i = -2; i <= 2; i += 1) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.5, 0.055), chromeMat);
      bar.position.set(i * 0.12, 0.42, 0.286);
      jb.add(bar);
    }

    // Illuminated Now-Playing Title Screen Canvas!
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

    // Soft additive bloom halo floating right in front of the Jukebox neon arch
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

  public update(params: {
    timeSec: number;
    playerX: number;
    playerZ: number;
    trackId: JukeboxTrackId;
    isBrawling: boolean;
  }): void {
    const { timeSec, playerX, playerZ, trackId, isBrawling } = params;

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

    // Animate bartender & all 6 bar patrons naturally!
    for (const p of this.people) {
      const t = timeSec + p.phase;
      if (p.role === 'bartender') {
        // Bartender slides gently along the craft bar, shaking drinks & nodding if you walk up!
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
        // Cocktail shaker / glass polish arm motion
        p.rightArm.rotation.x = isBrawling ? -1.4 + Math.sin(t * 9) * 0.2 : -0.55 + Math.sin(t * 5.2) * 0.22;
        p.leftArm.rotation.x = isBrawling ? -1.2 : -0.25 + Math.cos(t * 2.1) * 0.12;
      } else if (p.role === 'stool') {
        p.head.rotation.y = Math.sin(t * 0.8) * 0.22;
        // Raise pint glass for an occasional sip / cheer during brawls!
        const sipWave = Math.max(0, Math.sin(t * 0.55) - 0.6) * 2.5;
        p.rightArm.rotation.x = isBrawling ? -2.2 + Math.sin(t * 10) * 0.28 : -0.2 - sipWave * 0.85;
        p.leftArm.rotation.x = isBrawling ? -1.8 + Math.cos(t * 9) * 0.25 : -0.15;
      } else if (p.role === 'cuePlayer') {
        if (isBrawling) {
          p.root.rotation.y = Math.atan2(playerX - p.baseX, playerZ - p.baseZ);
          p.leftArm.rotation.x = -2.1 + Math.sin(t * 9) * 0.25;
          p.rightArm.rotation.x = -1.6 + Math.cos(t * 8) * 0.2;
        } else {
          p.root.rotation.y = p.baseYaw;
          // Gentle cue practice stroke motion
          const stroke = Math.sin(t * 2.6) * 0.14;
          p.rightArm.rotation.x = -0.35 + stroke;
          p.leftArm.rotation.x = -0.45;
          p.head.rotation.x = 0.16;
        }
      } else {
        // Watching patron sipping & turning head toward table or brawl!
        if (isBrawling) {
          p.root.rotation.y = Math.atan2(playerX - p.baseX, playerZ - p.baseZ);
          p.leftArm.rotation.x = -2.2 + Math.sin(t * 10) * 0.26;
          p.rightArm.rotation.x = -1.9 + Math.cos(t * 9) * 0.26;
        } else {
          p.root.rotation.y = p.baseYaw;
          p.head.rotation.y = Math.sin(t * 0.9) * 0.26;
          const sip = Math.max(0, Math.sin(t * 0.45) - 0.65) * 2.6;
          p.rightArm.rotation.x = -0.2 - sip * 0.75;
          p.leftArm.rotation.x = -0.1;
        }
      }
    }
  }
}
