import * as THREE from 'three';
import {
  createBallTexture,
  createBarTvTexture,
  createBrickWallMaps,
  createChalkboardMenuTexture,
  createClubPosterTexture,
  createContactShadowTexture,
  createCueButtTexture,
  createDartboardTexture,
  createFeltBumpTexture,
  createFeltClothTexture,
  createLoungeWallTexture,
  createLuxuryRugTexture,
  createTwilightWindowTexture,
  createWoodMaps,
  WoodPbrMaps,
} from './ballTextures3d';
import { BarBottleLibrary, BottleSpec } from './barBottles3d';
import { BrawlEvent, BrawlSessionState } from './brawl';
import { BrawlVisuals3D } from './brawlVisuals3d';
import { resolveLoungeFloorPos } from './loungeBounds';
import { AmbientPoolBall, LoungeLife3D } from './loungeLife3d';
import { CueSkinDef, JukeboxTrackId } from './progression';
import {
  BALL_R,
  CORNER_GAP,
  CUSHION_DEPTH,
  getTableTheme,
  HEAD_STRING_X,
  PLAY_H,
  PLAY_W,
  POCKETS,
  SIDE_GAP,
} from './table';
import {
  AimGuideLevel,
  AimPrediction,
  BallState,
  TableTheme,
  Vec2,
} from './types';

export const WORLD_SCALE = 1 / 400; // 1000 slate units = 2.50m (authentic 9ft championship table)
export const TABLE_Y = 0.82; // Official WPA felt height above floor (meters)
export const BALL_R_3D = BALL_R * WORLD_SCALE;
export const MAX_TABLE_STAND_DIST_M = 1.1; // Max distance from the table rail to step into a shot (meters)

/**
 * Realistic human stance half-angle around the player's body-to-cue line:
 * - Standing close beside a rail (<= 1.05m): +-55 deg so you can naturally lean over the cushion
 *   for rail-parallel shots while still preventing impossible backward/opposite-side shots!
 * - Standing back on an end rail using a bridge/rest (>= 1.85m): narrows naturally to +-22 deg!
 */
export function getStanceHalfArcRad(distToCueM: number): number {
  const t = Math.max(0, Math.min(1, (distToCueM - 1.05) / 0.8));
  const deg = 55 - t * (55 - 22);
  return (deg * Math.PI) / 180;
}

export type CameraMode3D = 'walk' | 'aim' | 'top';

export interface Cue3DVisualState {
  visible: boolean;
  angle: number;
  pullPower: number;
  strokeOffsetPx: number;
  opacity: number;
  aimGuide: AimPrediction | null;
  aimGuideLevel: AimGuideLevel;
  stanceCenterAngle: number;
  stanceHalfArcRad: number;
  showStanceArc: boolean;
  atStanceLimit: boolean;
  walkPreviewAngle: number | null;
}

export interface Overlay3DState {
  bihActive: boolean;
  bihBehindHeadString: boolean;
  bihPreviewX: number;
  bihPreviewY: number;
  bihValid: boolean;
  breakMoveHint: boolean;
  highlightTargetId: number | null;
  calledPocketId: number | null;
  showPocketCallPrompt: boolean;
}

export interface CameraRigState {
  mode: CameraMode3D;
  walkPos: THREE.Vector3;
  walkYaw: number;
  walkPitch: number;
  walkBobPhase: number;
  walkCrouch: number;
  aimHeight: number;
  currentPos: THREE.Vector3;
  currentLook: THREE.Vector3;
  initialized: boolean;
}

interface ChalkParticle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export function slateToWorld(x: number, y: number, yOffset = 0): THREE.Vector3 {
  return new THREE.Vector3(
    (x - PLAY_W * 0.5) * WORLD_SCALE,
    TABLE_Y + yOffset,
    (y - PLAY_H * 0.5) * WORLD_SCALE,
  );
}

export function worldToSlate(pos: THREE.Vector3): Vec2 {
  return {
    x: pos.x / WORLD_SCALE + PLAY_W * 0.5,
    y: pos.z / WORLD_SCALE + PLAY_H * 0.5,
  };
}

/**
 * Photorealistic Three.js WebGL 3D Billiard Lounge:
 * - Procedural PMREM HDR reflection environment so glossy phenolic balls & brass hardware gleam
 * - Volumetric 3-shade brass chandelier light cones, soft shadows, dust motes & warm wall sconces
 * - Sculpted 9ft championship pool table with 6 true slate pocket cutouts, curved brass castings,
 *   leather drop-pocket baskets, fluted turned legs, beveled lacquered rails & 3D chalk cube
 * - 16 HD clearcoat PBR pool balls with contact AO shadows & genuine 3D rolling + english spin
 * - Custom spliced 3D cue stick, translucent 3D glass ghost-ball, glowing cylinder aiming beams
 */
export class PoolScene3D {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly raycaster = new THREE.Raycaster();
  public readonly feltPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE_Y);

  private theme: TableTheme;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // Theme-reactive table materials & shared championship geometry references
  private heroTableGroup!: THREE.Group;
  private feltMat!: THREE.MeshStandardMaterial;
  private feltBumpTex!: THREE.CanvasTexture;
  private cushionMat!: THREE.MeshStandardMaterial;
  private railWoodMat!: THREE.MeshPhysicalMaterial;
  private railWoodMaps!: WoodPbrMaps;
  private hardwareMat!: THREE.MeshStandardMaterial;
  private diamondMat!: THREE.MeshStandardMaterial;
  private ballSphereGeo!: THREE.SphereGeometry;
  private ballMaterials = new Map<number, THREE.MeshPhysicalMaterial>();

  // Dynamic gameplay meshes
  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballShadows = new Map<number, THREE.Mesh>();
  private ballQuats = new Map<number, THREE.Quaternion>();
  private cueGroup!: THREE.Group;
  private cueMaterials: THREE.Material[] = [];
  private cueTipMat!: THREE.MeshStandardMaterial;
  private cueFerruleMat!: THREE.MeshPhysicalMaterial;
  private cueShaftMat!: THREE.MeshPhysicalMaterial;
  private cueJointMat!: THREE.MeshStandardMaterial;
  private cueButtMat!: THREE.MeshPhysicalMaterial;
  private cueCapMat!: THREE.MeshStandardMaterial;
  private defaultCueButtTex!: THREE.CanvasTexture;

  // 3D Aiming Beams (real 3D cylinders instead of 1px WebGL lines!) & 3D Glass Ghost Ball
  private aimCueBeam!: THREE.Mesh;
  private aimObjBeam!: THREE.Mesh;
  private aimObjBounceBeam!: THREE.Mesh;
  private aimCuePathBeams: THREE.Mesh[] = [];
  private aimCueArrowMesh!: THREE.Mesh;
  private ghostBallMesh!: THREE.Mesh;
  private ghostRing!: THREE.Mesh;
  private ghostCrossGroup!: THREE.Group;
  private targetHalo!: THREE.Mesh;
  private bihZoneMesh!: THREE.Mesh;
  private bihRing!: THREE.Mesh;
  private breakCueHintRing!: THREE.Mesh;
  private pocketRings: THREE.Mesh[] = [];
  private stanceArcGroup!: THREE.Group;
  private stanceArcMesh!: THREE.Mesh;
  private stanceTickL!: THREE.Mesh;
  private stanceTickR!: THREE.Mesh;
  private stanceArcMat!: THREE.MeshBasicMaterial;
  private cachedStanceHalfArc = -1;
  private walkPreviewBeam!: THREE.Mesh;

  // 3D Chalk particles, subtle break impact camera punch, smooth post-shot rise & Bar Brawl visuals
  private chalkParticles: ChalkParticle3D[] = [];
  private chalkGeo = new THREE.SphereGeometry(0.0048, 6, 6);
  private shakeStrength = 0;
  private shotStandBlend = 0;
  private brawlVisuals!: BrawlVisuals3D;
  private loungeLife!: LoungeLife3D;
  private bottleLib = new BarBottleLibrary();
  private pendingLiveTables: {
    slot: 0 | 1;
    x: number;
    z: number;
    balls: AmbientPoolBall[];
  }[] = [];

  public readonly camRig: CameraRigState = {
    mode: 'walk',
    // Start standing squared up behind the break line looking down the cue ball toward the rack!
    walkPos: new THREE.Vector3(-2.05, 1.56, 0.0),
    walkYaw: -Math.PI * 0.5,
    walkPitch: -0.32,
    walkBobPhase: 0,
    walkCrouch: 0,
    aimHeight: 0.28,
    currentPos: new THREE.Vector3(-2.05, 1.56, 0.0),
    currentLook: new THREE.Vector3(0.35, TABLE_Y, 0),
    initialized: false,
  };

  constructor(canvas: HTMLCanvasElement, initialTheme: TableTheme) {
    this.theme = initialTheme;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.26;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#241c17');
    this.scene.fog = new THREE.FogExp2('#241c17', 0.014);

    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.05, 45);

    this.buildEnvironmentReflections();
    this.buildLighting();
    this.buildPoolTable();
    this.buildBalls();
    this.buildLoungeRoom();
    this.buildCueStick();
    this.buildAimAndOverlays();
    this.brawlVisuals = new BrawlVisuals3D(this.scene, this.camera, this.bottleLib);
    this.loungeLife = new LoungeLife3D(this.scene);
    for (const lt of this.pendingLiveTables) {
      this.loungeLife.registerLiveTable(lt.slot, lt.x, lt.z, lt.balls);
    }

    // Pre-compile every WebGL shader program (room + balls + brawl fighters, weapons & FX)
    // once up front so starting a Bar Brawl NEVER freezes the browser mid-game!
    this.prewarmShaders();
  }

  private prewarmShaders(): void {
    const prevBallVis: boolean[] = [];
    for (const mesh of this.ballMeshes.values()) {
      prevBallVis.push(mesh.visible);
      mesh.visible = true;
    }
    this.ghostBallMesh.visible = true;
    this.aimCueBeam.visible = true;
    this.brawlVisuals.setPrecompileVisible(true);

    this.renderer.compile(this.scene, this.camera);

    this.brawlVisuals.setPrecompileVisible(false);
    this.ghostBallMesh.visible = false;
    this.aimCueBeam.visible = false;

    let idx = 0;
    for (const mesh of this.ballMeshes.values()) {
      mesh.visible = prevBallVis[idx++] ?? false;
    }
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public triggerImpactShake(intensity01: number): void {
    this.shakeStrength = Math.max(this.shakeStrength, Math.min(1, intensity01) * 0.018);
  }

  public setCueSkin(skin: CueSkinDef): void {
    this.cueTipMat.color.set(skin.tipHex);
    this.cueFerruleMat.color.set(skin.ferruleHex);
    this.cueShaftMat.color.set(skin.shaftMid);
    this.cueShaftMat.metalness = skin.metalness ? skin.metalness * 0.45 : 0.04;
    this.cueJointMat.color.set(skin.jointHex);
    this.cueCapMat.color.set(skin.capHex);

    if (skin.id === 'house') {
      this.cueButtMat.map = this.defaultCueButtTex;
      this.cueButtMat.color.set('#ffffff');
      this.cueButtMat.metalness = 0.05;
      this.cueButtMat.emissive.setHex(0x000000);
      this.cueButtMat.emissiveIntensity = 0;
    } else {
      // Procedural sleek spliced custom butt canvas matching this skin's exact finish & inlays!
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      const bg = ctx.createLinearGradient(0, 0, 0, 512);
      bg.addColorStop(0, skin.buttSecondary);
      bg.addColorStop(0.5, skin.buttPrimary);
      bg.addColorStop(1, skin.buttSecondary);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 512);

      // 4 crisp spliced spear points around circumference
      ctx.fillStyle = skin.inlayHex;
      for (let i = 0; i < 4; i += 1) {
        const cx = 32 + i * 64;
        ctx.beginPath();
        ctx.moveTo(cx - 18, 0);
        ctx.lineTo(cx, 165);
        ctx.lineTo(cx + 18, 0);
        ctx.closePath();
        ctx.fill();
      }
      // Accent ring trims & textured sport wrap zone
      ctx.fillStyle = skin.inlayHex;
      ctx.fillRect(0, 198, 256, 8);
      ctx.fillRect(0, 412, 256, 8);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(0, 208, 256, 202);
      for (let y = 212; y < 408; y += 6) {
        ctx.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(0, y, 256, 3);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      if (this.cueButtMat.map && this.cueButtMat.map !== this.defaultCueButtTex) {
        this.cueButtMat.map.dispose();
      }
      this.cueButtMat.map = tex;
      this.cueButtMat.color.set('#ffffff');
      this.cueButtMat.metalness = skin.metalness ?? 0.12;
      if (skin.emissiveHex) {
        this.cueButtMat.emissive.set(skin.emissiveHex);
        this.cueButtMat.emissiveIntensity = 0.35;
      } else {
        this.cueButtMat.emissive.setHex(0x000000);
        this.cueButtMat.emissiveIntensity = 0;
      }
    }
    this.cueButtMat.needsUpdate = true;
  }

  public getDistanceToJukebox(): number {
    return this.loungeLife.getDistanceToJukebox(this.camRig.walkPos.x, this.camRig.walkPos.z);
  }

  public setTheme(theme: TableTheme): void {
    if (this.theme.id === theme.id) return;
    this.theme = theme;

    const newFelt = createFeltClothTexture(theme);
    this.feltMat.map?.dispose();
    this.feltMat.map = newFelt;
    this.feltMat.needsUpdate = true;

    this.cushionMat.color.set(theme.cushionInner);

    this.railWoodMaps.map.dispose();
    this.railWoodMaps.bumpMap.dispose();
    this.railWoodMaps.roughnessMap.dispose();
    this.railWoodMaps = createWoodMaps(theme.railWoodMid, theme.railWoodDark, false);
    this.railWoodMat.map = this.railWoodMaps.map;
    this.railWoodMat.bumpMap = this.railWoodMaps.bumpMap;
    this.railWoodMat.roughnessMap = this.railWoodMaps.roughnessMap;
    this.railWoodMat.needsUpdate = true;

    this.hardwareMat.color.set(theme.hardwareMetal);
    this.diamondMat.color.set(theme.diamondInlay);
  }

  public resetBallOrientations(balls: BallState[]): void {
    for (const b of balls) {
      const q = new THREE.Quaternion();
      if (b.id !== 0) {
        q.setFromEuler(
          new THREE.Euler(
            Math.sin(b.id * 1.9) * 0.45,
            b.id * 0.7,
            Math.cos(b.id * 1.3) * 0.4,
          ),
        );
      }
      this.ballQuats.set(b.id, q);
    }
  }

  public spawnChalkPuff(slateX: number, slateY: number, angle: number, power: number): void {
    const origin = slateToWorld(slateX, slateY, BALL_R_3D * 1.05);
    const count = 10 + Math.round(power * 10);
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: Math.random() < 0.58 ? 0x93c5fd : 0xf8fafc,
        transparent: true,
        opacity: 0.78,
      });
      const mesh = new THREE.Mesh(this.chalkGeo, mat);
      mesh.position.copy(origin);
      this.scene.add(mesh);

      const spread = angle + Math.PI + (Math.random() - 0.5) * 1.5;
      const spd = (0.16 + Math.random() * 0.42) * Math.max(0.35, power);
      this.chalkParticles.push({
        mesh,
        vx: Math.cos(spread) * spd,
        vy: 0.08 + Math.random() * 0.2,
        vz: Math.sin(spread) * spd,
        life: 0.36 + Math.random() * 0.24,
        maxLife: 0.6,
      });
    }
  }

  public screenToSlate(
    clientX: number,
    clientY: number,
    canvasRect: DOMRect,
  ): Vec2 | null {
    const ndcX = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    const ndcY = -(((clientY - canvasRect.top) / canvasRect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.feltPlane, hit);
    if (!ok) return null;
    return worldToSlate(hit);
  }

  public hitsCueBall(
    clientX: number,
    clientY: number,
    canvasRect: DOMRect,
    slateHitMult = 1.65,
  ): boolean {
    const cueMesh = this.ballMeshes.get(0);
    if (!cueMesh || !cueMesh.visible) return false;
    const ndcX = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    const ndcY = -(((clientY - canvasRect.top) / canvasRect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    if (this.raycaster.intersectObject(cueMesh, false).length > 0) return true;

    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.feltPlane, hit)) return false;
    const slateHit = worldToSlate(hit);
    const cueSlate = worldToSlate(cueMesh.position);
    return Math.hypot(slateHit.x - cueSlate.x, slateHit.y - cueSlate.y) < BALL_R * slateHitMult;
  }

  public moveWalkPlayer(
    forwardInput: number,
    strafeInput: number,
    crouchHeld: boolean,
    runHeld: boolean,
    dt: number,
  ): void {
    const rig = this.camRig;
    const isRunning = runHeld && !crouchHeld;
    const targetCrouch = crouchHeld ? 1 : 0;
    rig.walkCrouch += (targetCrouch - rig.walkCrouch) * Math.min(1, dt * 10);

    const moveMag = Math.hypot(forwardInput, strafeInput);
    if (moveMag > 0.01) {
      const fNorm = forwardInput / Math.max(1, moveMag);
      const sNorm = strafeInput / Math.max(1, moveMag);
      const speed = crouchHeld ? 1.35 : isRunning ? 4.3 : 2.35;

      const fwdX = -Math.sin(rig.walkYaw);
      const fwdZ = -Math.cos(rig.walkYaw);
      const rightX = Math.cos(rig.walkYaw);
      const rightZ = -Math.sin(rig.walkYaw);

      const resolved = resolveLoungeFloorPos(
        rig.walkPos.x + (fwdX * fNorm + rightX * sNorm) * speed * dt,
        rig.walkPos.z + (fwdZ * fNorm + rightZ * sNorm) * speed * dt,
        0.24,
      );

      rig.walkPos.x = resolved.x;
      rig.walkPos.z = resolved.z;
      rig.walkBobPhase += dt * (crouchHeld ? 6.5 : isRunning ? 13.8 : 9.4);
    }

    const baseEyeY = 1.62 - rig.walkCrouch * 0.42;
    const bobAmp = crouchHeld ? 0.011 : isRunning ? 0.024 : 0.015;
    const bob = moveMag > 0.01 ? Math.sin(rig.walkBobPhase) * bobAmp : 0;
    rig.walkPos.y = baseEyeY + bob;
  }

  public getDistanceToCue(cueBall: BallState): number {
    const cbW = slateToWorld(cueBall.x, cueBall.y, 0);
    return Math.hypot(cbW.x - this.camRig.walkPos.x, cbW.z - this.camRig.walkPos.z);
  }

  /**
   * Shortest distance from the walking player's feet to the outer pool table rail perimeter.
   * Allows taking a bridge/end-rail shot from ANY side of the table regardless of how far down
   * the slate the cue ball sits, as long as you actually walked up to the table!
   */
  public getDistanceToTableRail(): number {
    const tableOuterHalfX = 1.42;
    const tableOuterHalfZ = 0.8;
    const dx = Math.max(0, Math.abs(this.camRig.walkPos.x) - tableOuterHalfX);
    const dz = Math.max(0, Math.abs(this.camRig.walkPos.z) - tableOuterHalfZ);
    return Math.hypot(dx, dz);
  }

  public getApproachAngleToCue(cueBall: BallState): number {
    const cbW = slateToWorld(cueBall.x, cueBall.y, 0);
    return Math.atan2(cbW.z - this.camRig.walkPos.z, cbW.x - this.camRig.walkPos.x);
  }

  /**
   * Horizontal world angle (matching slate cue angle) that the walking player is currently looking toward.
   */
  public getWalkLookAngle(): number {
    const fwdX = -Math.sin(this.camRig.walkYaw);
    const fwdZ = -Math.cos(this.camRig.walkYaw);
    return Math.atan2(fwdZ, fwdX);
  }

  public resetWalkForBreak(): void {
    this.camRig.walkPos.set(-2.05, 1.56, 0.0);
    this.camRig.walkYaw = -Math.PI * 0.5;
    this.camRig.walkPitch = -0.32;
    this.camRig.walkCrouch = 0;
  }

  public faceCueBallInWalk(cueBall: BallState): void {
    const cbW = slateToWorld(cueBall.x, cueBall.y, 0);
    const dx = cbW.x - this.camRig.walkPos.x;
    const dz = cbW.z - this.camRig.walkPos.z;
    if (Math.hypot(dx, dz) > 0.1) {
      this.camRig.walkYaw = Math.atan2(-dx, -dz);
      this.camRig.walkPitch = -0.32;
    }
  }

  /**
   * Smoothly stands the player up right where they took the shot (taking a natural step back
   * if needed so all 6 pockets & the entire 9ft table fit cleanly in frame) and switches into
   * free Walk 3D so they can either watch the panoramic view hands-free OR freely move the
   * camera (Drag) and walk around (WASD) while the balls are still rolling!
   */
  public riseToFullTableView(aimAngle: number): void {
    const rig = this.camRig;
    let ux = rig.walkPos.x;
    let uz = rig.walkPos.z;
    const curDist = Math.hypot(ux, uz);
    if (curDist < 0.25) {
      ux = -Math.cos(aimAngle);
      uz = -Math.sin(aimAngle);
    } else {
      ux /= curDist;
      uz /= curDist;
    }

    const aspectScale = Math.max(1, Math.min(1.18, 1.62 / Math.max(0.85, this.camera.aspect)));
    const rx = 2.58 * aspectScale;
    const rz = 2.28 * aspectScale;
    const minDist = 1 / Math.hypot(ux / rx, uz / rz);
    const targetDist = Math.max(curDist, minDist);

    const nx = Math.max(-3.1, Math.min(3.1, ux * targetDist));
    const nz = Math.max(-2.55, Math.min(2.55, uz * targetDist));

    rig.walkCrouch = 0;
    rig.walkPos.set(nx, 1.62, nz);

    const dx = -nx;
    const dz = -nz;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist > 0.1) {
      rig.walkYaw = Math.atan2(-dx, -dz);
      const dy = TABLE_Y - rig.walkPos.y;
      rig.walkPitch = Math.max(-0.56, Math.min(-0.22, Math.atan2(dy, horizDist)));
    }
    this.shotStandBlend = 0.72;
  }

  public cancelShotStandBlend(): void {
    this.shotStandBlend = 0;
  }

  public faceWorldPointInWalk(wx: number, wz: number): void {
    const dx = wx - this.camRig.walkPos.x;
    const dz = wz - this.camRig.walkPos.z;
    if (Math.hypot(dx, dz) > 0.1) {
      this.camRig.walkYaw = Math.atan2(-dx, -dz);
      this.camRig.walkPitch = -0.06;
    }
  }

  public getWalkForward3D(): THREE.Vector3 {
    const rig = this.camRig;
    return new THREE.Vector3(
      -Math.sin(rig.walkYaw) * Math.cos(rig.walkPitch),
      Math.sin(rig.walkPitch),
      -Math.cos(rig.walkYaw) * Math.cos(rig.walkPitch),
    ).normalize();
  }

  public spawnBrawlEvents(events: BrawlEvent[]): void {
    this.brawlVisuals.spawnEvents(events);
  }

  public syncWalkBehindCue(cueBall: BallState, aimAngle: number): void {
    const cueW = slateToWorld(cueBall.x, cueBall.y, 0);
    const backX = -Math.cos(aimAngle);
    const backZ = -Math.sin(aimAngle);

    let dist = 1.05;
    let px = cueW.x + backX * dist;
    let pz = cueW.z + backZ * dist;
    while (Math.abs(px) < 1.66 && Math.abs(pz) < 1.06 && dist < 2.6) {
      dist += 0.14;
      px = cueW.x + backX * dist;
      pz = cueW.z + backZ * dist;
    }

    this.camRig.walkPos.set(
      Math.max(-3.1, Math.min(3.1, px)),
      1.58,
      Math.max(-2.55, Math.min(2.55, pz)),
    );
    const dx = cueW.x - this.camRig.walkPos.x;
    const dz = cueW.z - this.camRig.walkPos.z;
    this.camRig.walkYaw = Math.atan2(-dx, -dz);
    this.camRig.walkPitch = -0.34;
  }

  /**
   * Builds a procedural HDR studio/lounge PMREM environment map so every glossy clearcoat ball
   * reflects the 3 overhead billiard lamps and all brushed brass/steel hardware gleams realistically!
   */
  private buildEnvironmentReflections(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#30241c');

    // Warm bright pub wood & brick enclosure
    const roomBox = new THREE.Mesh(
      new THREE.BoxGeometry(12, 7, 10),
      new THREE.MeshBasicMaterial({ color: 0x453224, side: THREE.BackSide }),
    );
    envScene.add(roomBox);

    // 3 bright warm chandelier reflection lightboxes overhead (crisp specular catchlights on every ball!)
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 4.3, 3.4) });
    for (const lx of [-1.45, 0, 1.45]) {
      const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), lampMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(lx, 2.75, 0);
      envScene.add(bulb);
    }

    // Long warm overhead reflection strip for sleek specular sheen across brass rails
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.5) });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.7), stripMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(0, 3.0, 0);
    envScene.add(strip);

    // Warm golden back-bar & wall sconce reflection bands around the room
    const sconceGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.95, 1.05) });
    for (const [sx, sz, ry] of [
      [-2.8, -4.6, 0],
      [0, -4.6, 0],
      [2.8, -4.6, 0],
      [-2.8, 4.6, Math.PI],
      [2.8, 4.6, Math.PI],
      [-5.6, 0, Math.PI / 2],
      [5.6, 0, -Math.PI / 2],
    ]) {
      const patch = new THREE.Mesh(new THREE.CircleGeometry(0.65, 16), sconceGlow);
      patch.position.set(sx, 0.9, sz);
      patch.rotation.y = ry;
      envScene.add(patch);
    }

    // Warm honey-oak floor bounce
    const floorBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 10),
      new THREE.MeshBasicMaterial({ color: 0x5c3f28 }),
    );
    floorBounce.rotation.x = -Math.PI / 2;
    floorBounce.position.y = -2.8;
    envScene.add(floorBounce);

    this.envRenderTarget = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();
  }

  private buildLighting(): void {
    // Bright, warm, inviting billiards bar ambient lighting (eliminates dark void!)
    const hemi = new THREE.HemisphereLight(0xfff6e5, 0x6c4f39, 1.25);
    this.scene.add(hemi);

    // Primary shadow-casting overhead key light across the playable 9ft table
    const keyLight = new THREE.DirectionalLight(0xfff6e4, 1.25);
    keyLight.position.set(0.22, 3.7, 0.16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 6.8;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 1.6;
    keyLight.shadow.camera.bottom = -1.6;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.004;
    this.scene.add(keyLight);

    // 2 wide overlapping chandelier SpotLights casting even natural light over your playable table
    for (const lx of [-0.58, 0.58]) {
      const spot = new THREE.SpotLight(0xfff3dc, 4.3, 6.2, Math.PI * 0.44, 0.78, 1.3);
      spot.position.set(lx, 2.38, 0);
      spot.target.position.set(lx, TABLE_Y, 0);
      this.scene.add(spot);
      this.scene.add(spot.target);
    }

    // Warm lively bar & neighboring hall illumination so every background table & the bar glow warmly!
    const barLight = new THREE.PointLight(0xffcf82, 5.6, 14.5, 1.25);
    barLight.position.set(0, 2.75, -4.75);

    const leftWingLight = new THREE.PointLight(0xfff2d6, 4.8, 10.5, 1.35);
    leftWingLight.position.set(-5.45, 2.26, -0.35);
    const rightWingLight = new THREE.PointLight(0xfff2d6, 4.8, 10.5, 1.35);
    rightWingLight.position.set(5.45, 2.26, -0.35);

    const frontHallLeft = new THREE.PointLight(0xffe6bc, 4.4, 11.0, 1.35);
    frontHallLeft.position.set(-4.15, 2.28, 4.45);
    const frontHallRight = new THREE.PointLight(0xffe6bc, 4.4, 11.0, 1.35);
    frontHallRight.position.set(4.15, 2.28, 4.45);

    this.scene.add(
      barLight,
      leftWingLight,
      rightWingLight,
      frontHallLeft,
      frontHallRight,
    );
  }

  /**
   * Builds a championship-grade scenic neighboring pool table sharing the exact sculpted
   * slate cutouts, beveled cushions/rails, arched brass castings, leather drop baskets,
   * turned mahogany legs, HD numbered/striped phenolic balls, spliced cue stick, chalk,
   * wooden triangle rack & Tiffany-glass 3-dome chandelier as the playable hero table!
   */
  private buildBackgroundPoolTable(opts: {
    x: number;
    z: number;
    themeId: TableTheme['id'];
    shadeColor: number;
    layout: 'nineMid' | 'racked8' | 'endgame8' | 'scatter8';
    liveSlot?: 0 | 1;
    roomH: number;
    brassMat: THREE.Material;
    shadowMat: THREE.Material;
    rugTex: THREE.Texture;
    cueButtTex: THREE.Texture;
  }): THREE.Group {
    const g = new THREE.Group();
    const theme = getTableTheme(opts.themeId);

    // Full PBR materials matching the hero championship table's craftsmanship!
    const bgFeltMat = new THREE.MeshStandardMaterial({
      map: createFeltClothTexture(theme),
      bumpMap: this.feltBumpTex,
      bumpScale: 0.0018,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.35,
    });
    const bgCushionMat = new THREE.MeshStandardMaterial({
      color: theme.cushionInner,
      bumpMap: this.feltBumpTex,
      bumpScale: 0.0014,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    const bgWoodMaps = createWoodMaps(theme.railWoodMid, theme.railWoodDark, false);
    const bgRailWoodMat = new THREE.MeshStandardMaterial({
      map: bgWoodMaps.map,
      bumpMap: bgWoodMaps.bumpMap,
      bumpScale: 0.0045,
      roughnessMap: bgWoodMaps.roughnessMap,
      roughness: 0.3,
      metalness: 0.06,
      envMapIntensity: 1.15,
    });
    const bgHardwareMat = new THREE.MeshStandardMaterial({
      color: theme.hardwareMetal,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.4,
    });
    const bgDiamondMat = new THREE.MeshStandardMaterial({
      color: theme.diamondInlay,
      roughness: 0.14,
      metalness: 0.35,
      envMapIntensity: 1.2,
    });

    // Woven Art-Deco area rug + contact AO shadow grounding the table onto the oak floor
    const bgRug = new THREE.Mesh(
      new THREE.BoxGeometry(3.85, 0.007, 2.55),
      new THREE.MeshStandardMaterial({
        map: opts.rugTex,
        roughness: 0.92,
        metalness: 0.02,
        envMapIntensity: 0.3,
      }),
    );
    bgRug.position.y = 0.0035;
    g.add(bgRug);

    const floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.42, 2.18), opts.shadowMat);
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.y = 0.008;
    g.add(floorShadow);

    // Clone the hero championship table shell (shares all extruded/lathed geometry buffers!)
    // and re-skin with this table's own luxury felt, cushions, mahogany wood & hardware finish
    const clonedShell = this.heroTableGroup.clone(true);
    clonedShell.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = false;
      if (obj.material === this.feltMat) obj.material = bgFeltMat;
      else if (obj.material === this.cushionMat) obj.material = bgCushionMat;
      else if (obj.material === this.railWoodMat) obj.material = bgRailWoodMat;
      else if (obj.material === this.hardwareMat) obj.material = bgHardwareMat;
      else if (obj.material === this.diamondMat) obj.material = bgDiamondMat;
    });
    g.add(clonedShell);

    // Helper: place authentic HD numbered/striped phenolic pool balls with contact AO shadows!
    const bShGeo = new THREE.PlaneGeometry(BALL_R_3D * 2.5, BALL_R_3D * 2.5);
    bShGeo.rotateX(-Math.PI / 2);
    const ambientBalls: AmbientPoolBall[] = [];
    const placeBgBall = (id: number, slateX: number, slateY: number, rotSeed: number) => {
      const mat = this.ballMaterials.get(id);
      if (!mat) return;
      const wPos = slateToWorld(slateX, slateY, BALL_R_3D);
      const mesh = new THREE.Mesh(this.ballSphereGeo, mat);
      mesh.position.copy(wPos);
      mesh.rotation.set(
        Math.sin(rotSeed * 2.1) * 1.2,
        rotSeed * 1.7,
        Math.cos(rotSeed * 1.4) * 1.1,
      );
      const bsh = new THREE.Mesh(bShGeo, opts.shadowMat);
      bsh.position.set(wPos.x, TABLE_Y + 0.0022, wPos.z);
      g.add(mesh, bsh);
      ambientBalls.push({
        id,
        mesh,
        shadow: bsh,
        x: slateX,
        y: slateY,
        homeX: slateX,
        homeY: slateY,
        vx: 0,
        vy: 0,
        pocketed: false,
        dropping: false,
        dropT: 0,
        pocketIdx: 0,
      });
    };

    // Helper: sculpted 3D wooden triangle rack frame
    const buildWoodTriangleRack = () => {
      const rack = new THREE.Group();
      const sideLen = BALL_R_3D * 10.6;
      const h = (Math.sqrt(3) / 2) * sideLen;
      const barMat = new THREE.MeshStandardMaterial({ color: 0x5c331c, roughness: 0.36 });
      const barGeo = new THREE.BoxGeometry(0.016, 0.036, sideLen + 0.02);

      // 3 sides of an equilateral triangle pointing toward -X (matching rack apex)
      const v0 = new THREE.Vector2(-h * (2 / 3), 0);
      const v1 = new THREE.Vector2(h * (1 / 3), -sideLen * 0.5);
      const v2 = new THREE.Vector2(h * (1 / 3), sideLen * 0.5);
      for (const [a, b] of [
        [v0, v1],
        [v1, v2],
        [v2, v0],
      ]) {
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set((a.x + b.x) * 0.5, TABLE_Y + 0.018, (a.y + b.y) * 0.5);
        bar.rotation.y = Math.atan2(b.x - a.x, b.y - a.y);
        rack.add(bar);
      }
      return rack;
    };

    // Handcrafted realistic billiards storytelling layouts (zero overlaps, real numbered balls!)
    if (opts.layout === 'racked8') {
      // Lively active 8-Ball match with scattered solids & stripes so the wing patrons can shoot for real!
      const spots: [number, number, number][] = [
        [0, 250, 260],
        [1, 515, 195],
        [2, 695, 130],
        [4, 780, 325],
        [5, 435, 375],
        [8, 635, 255],
        [10, 845, 195],
        [11, 565, 365],
        [13, 355, 145],
        [15, 745, 405],
      ];
      spots.forEach(([id, sx, sy], i) => placeBgBall(id, sx, sy, i + 2.4));
    } else if (opts.layout === 'nineMid') {
      // Tense mid-game 9-Ball layout (#3-#9 + cue ball lined up on #3!)
      const spots: [number, number, number][] = [
        [0, 325, 290],
        [3, 520, 210],
        [4, 745, 360],
        [5, 845, 165],
        [6, 610, 405],
        [7, 420, 110],
        [8, 885, 310],
        [9, 690, 245],
      ];
      spots.forEach(([id, sx, sy], i) => placeBgBall(id, sx, sy, i + 1.3));
    } else if (opts.layout === 'endgame8') {
      // Classic late-game 8-ball battle with 8-ball near center pocket
      const spots: [number, number, number][] = [
        [0, 270, 185],
        [8, 535, 130],
        [2, 790, 125],
        [5, 650, 390],
        [11, 390, 355],
        [14, 865, 350],
      ];
      spots.forEach(([id, sx, sy], i) => placeBgBall(id, sx, sy, i + 4.1));

      // Resting wooden triangle rack placed casually on the far corner felt
      const rackMesh = buildWoodTriangleRack();
      const restW = slateToWorld(150, 395, 0);
      rackMesh.position.set(restW.x, 0, restW.z);
      rackMesh.rotation.y = 0.42;
      g.add(rackMesh);
    } else {
      // Lively post-break 8-Ball scatter across the slate
      const spots: [number, number, number][] = [
        [0, 185, 330],
        [1, 610, 175],
        [3, 765, 290],
        [4, 470, 385],
        [6, 865, 140],
        [7, 350, 125],
        [8, 680, 255],
        [9, 540, 260],
        [10, 815, 395],
        [12, 415, 225],
        [13, 910, 245],
        [15, 725, 115],
      ];
      spots.forEach(([id, sx, sy], i) => placeBgBall(id, sx, sy, i + 7.2));
    }

    // Authentic 2-tone spliced cue stick resting across the beveled rail
    const cueGroup = new THREE.Group();
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0xe6c79c,
      roughness: 0.24,
      metalness: 0.05,
      envMapIntensity: 1.1,
    });
    const buttMat = new THREE.MeshStandardMaterial({
      map: opts.cueButtTex,
      roughness: 0.22,
      metalness: 0.08,
      envMapIntensity: 1.15,
    });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.85 });
    const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0108, 0.78, 12), shaftMat);
    shaft.position.y = 0.39;
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0155, 0.68, 12), buttMat);
    butt.position.y = -0.34;
    const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.0112, 0.0112, 0.022, 12), opts.brassMat);
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.018, 10), ferruleMat);
    ferrule.position.y = 0.788;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0065, 0.009, 10), tipMat);
    tip.position.y = 0.801;
    cueGroup.add(shaft, butt, joint, ferrule, tip);
    cueGroup.rotation.z = Math.PI / 2;
    cueGroup.rotation.y = opts.layout === 'racked8' ? 0.08 : -0.06;
    cueGroup.position.set(
      opts.layout === 'racked8' ? -0.35 : 0.28,
      TABLE_Y + 0.068,
      opts.layout === 'endgame8' ? -0.73 : 0.73,
    );
    g.add(cueGroup);

    // Matching 3-Dome Glossy Tiffany-Glass & Brushed-Brass Billiard Chandelier (hero quality!)
    const shadeMat = new THREE.MeshStandardMaterial({
      color: opts.shadeColor,
      roughness: 0.14,
      metalness: 0.18,
      envMapIntensity: 1.5,
      side: THREE.FrontSide,
    });
    const shadeInnerMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4, side: THREE.BackSide });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });

    const barY = 2.52;
    const lampBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.72, 16), opts.brassMat);
    lampBar.rotation.z = Math.PI / 2;
    lampBar.position.y = barY;
    g.add(lampBar);

    for (const rx of [-0.52, 0.52]) {
      const rodH = opts.roomH - barY;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, rodH, 12), opts.brassMat);
      rod.position.set(rx, barY + rodH * 0.5, 0);
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.04, 16), opts.brassMat);
      canopy.position.set(rx, opts.roomH - 0.02, 0);
      g.add(rod, canopy);
    }

    const bgDomePts = [
      new THREE.Vector2(0.036, 0.15),
      new THREE.Vector2(0.088, 0.135),
      new THREE.Vector2(0.155, 0.095),
      new THREE.Vector2(0.205, 0.04),
      new THREE.Vector2(0.22, 0),
    ];
    const bgDomeGeo = new THREE.LatheGeometry(bgDomePts, 28);
    for (const sx of [-0.74, 0, 0.74]) {
      const sh = new THREE.Mesh(bgDomeGeo, shadeMat);
      sh.position.set(sx, barY - 0.17, 0);
      const inner = new THREE.Mesh(bgDomeGeo, shadeInnerMat);
      inner.scale.setScalar(0.985);
      inner.position.set(sx, barY - 0.17, 0);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.048, 0.05, 16), opts.brassMat);
      collar.position.set(sx, barY - 0.015, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.008, 10, 28), opts.brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(sx, barY - 0.17, 0);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 14), bulbMat);
      b.position.set(sx, barY - 0.1, 0);
      g.add(sh, inner, collar, rim, b);
    }

    g.position.set(opts.x, 0, opts.z);
    if (opts.liveSlot !== undefined) {
      this.pendingLiveTables.push({
        slot: opts.liveSlot,
        x: opts.x,
        z: opts.z,
        balls: ambientBalls,
      });
    }
    return g;
  }

  private buildLoungeRoom(): void {
    const roomW = 16.4;
    const roomD = 13.6;
    const roomH = 3.85;

    // Shared soft ambient-occlusion contact shadow material to ground EVERY prop & piece of furniture!
    const contactShadowTex = createContactShadowTexture();
    const furnShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const addFloorShadow = (parent: THREE.Object3D, w: number, d: number, x = 0, z = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), furnShadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.008, z);
      parent.add(m);
    };

    // 1. Warm Honey-Oak Hardwood Plank Floor spanning the entire billiards bar hall
    const floorMaps = createWoodMaps('#5c3c24', '#331e11', true);
    for (const tex of [floorMaps.map, floorMaps.bumpMap, floorMaps.roughnessMap]) {
      tex.repeat.set(10, 8);
    }
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMaps.map,
      bumpMap: floorMaps.bumpMap,
      bumpScale: 0.012,
      roughnessMap: floorMaps.roughnessMap,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.78,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW + 1, roomD + 1), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Luxury Art-Deco Woven Area Rug framing your playable championship table
    const rugTex = createLuxuryRugTexture();
    const rugMat = new THREE.MeshStandardMaterial({
      map: rugTex,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.3,
    });
    const rug = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.008, 2.9), rugMat);
    rug.position.y = 0.004;
    rug.receiveShadow = true;
    this.scene.add(rug);
    addFloorShadow(this.scene, 3.45, 2.2, 0, 0);

    // 2. Weathered Loft Brick, Warm Venetian Plaster, 3D Recessed Wainscoting & Walnut Pilasters!
    const brickMaps = createBrickWallMaps();
    const brickMat = new THREE.MeshStandardMaterial({
      map: brickMaps.map,
      bumpMap: brickMaps.bumpMap,
      bumpScale: 0.026,
      roughnessMap: brickMaps.roughnessMap,
      roughness: 0.88,
      envMapIntensity: 0.32,
    });
    const plasterMat = new THREE.MeshStandardMaterial({
      map: createLoungeWallTexture(),
      roughness: 0.84,
      envMapIntensity: 0.35,
    });
    const wainscotMaps = createWoodMaps('#4b2e1b', '#27150b', false);
    for (const tex of [wainscotMaps.map, wainscotMaps.bumpMap, wainscotMaps.roughnessMap]) {
      tex.repeat.set(12, 1);
    }
    const wainscotMat = new THREE.MeshStandardMaterial({
      map: wainscotMaps.map,
      bumpMap: wainscotMaps.bumpMap,
      bumpScale: 0.008,
      roughnessMap: wainscotMaps.roughnessMap,
      roughness: 0.48,
    });
    const moldingMat = new THREE.MeshStandardMaterial({
      color: 0x432615,
      roughness: 0.36,
      metalness: 0.05,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1d232c,
      roughness: 0.38,
      metalness: 0.78,
    });

    const wallSpecs: { x: number; z: number; ry: number; len: number; useBrick: boolean }[] = [
      { x: 0, z: -roomD / 2, ry: 0, len: roomW, useBrick: true },
      { x: 0, z: roomD / 2, ry: Math.PI, len: roomW, useBrick: false },
      { x: -roomW / 2, z: 0, ry: Math.PI / 2, len: roomD, useBrick: true },
      { x: roomW / 2, z: 0, ry: -Math.PI / 2, len: roomD, useBrick: true },
    ];

    for (const ws of wallSpecs) {
      const wallGroup = new THREE.Group();
      wallGroup.position.set(ws.x, 0, ws.z);
      wallGroup.rotation.y = ws.ry;

      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(ws.len, roomH),
        ws.useBrick ? brickMat : plasterMat,
      );
      wall.position.y = roomH / 2;
      wallGroup.add(wall);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(ws.len, 1.08, 0.05), wainscotMat);
      panel.position.set(0, 0.54, 0.025);
      const chairRail = new THREE.Mesh(new THREE.BoxGeometry(ws.len, 0.065, 0.095), moldingMat);
      chairRail.position.set(0, 1.09, 0.042);
      const baseboard = new THREE.Mesh(new THREE.BoxGeometry(ws.len, 0.14, 0.08), moldingMat);
      baseboard.position.set(0, 0.07, 0.036);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(ws.len, 0.12, 0.12), moldingMat);
      crown.position.set(0, roomH - 0.06, 0.05);
      wallGroup.add(panel, chairRail, baseboard, crown);

      // 3D Recessed Wainscoting Stiles (gives rich architectural panel depth!)
      const stileStep = 1.6;
      const halfLen = ws.len * 0.5;
      for (let x = -halfLen + 0.8; x <= halfLen - 0.8; x += stileStep) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.82, 0.035), moldingMat);
        stile.position.set(x, 0.58, 0.058);
        wallGroup.add(stile);
      }

      // Sculpted Vertical Walnut Wall Pilasters breaking up large flat walls every ~4m!
      const pilasterCount = Math.round(ws.len / 4.1);
      for (let i = 0; i <= pilasterCount; i += 1) {
        const px = -halfLen + (i / pilasterCount) * ws.len;
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, roomH - 0.1, 0.14), moldingMat);
        col.position.set(px, roomH * 0.5, 0.065);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.19), moldingMat);
        cap.position.set(px, roomH - 0.14, 0.08);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.18, 0.18), moldingMat);
        plinth.position.set(px, 0.09, 0.08);
        wallGroup.add(col, cap, plinth);
      }

      this.scene.add(wallGroup);
    }

    // 2b. THREE TALL INDUSTRIAL TWILIGHT CITY-VIEW BAR WINDOWS along the Front Plaster Wall (z = +roomD/2)!
    const windowTex = createTwilightWindowTexture();
    const windowGlassMat = new THREE.MeshBasicMaterial({ map: windowTex });
    for (const wx of [-4.1, 0, 4.1]) {
      const win = new THREE.Group();
      const winW = 2.65;
      const winH = 1.82;
      // Outer walnut casing & deep windowsill ledge
      const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.2, winH + 0.2, 0.12), moldingMat);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.34, 0.075, 0.2), moldingMat);
      sill.position.set(0, -winH * 0.5 - 0.08, 0.04);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), windowGlassMat);
      glass.position.z = 0.065;
      win.add(frame, sill, glass);

      // Black wrought-iron industrial window mullions (3x2 grid)
      for (const mx of [-winW / 6, winW / 6]) {
        const barV = new THREE.Mesh(new THREE.BoxGeometry(0.042, winH, 0.04), ironMat);
        barV.position.set(mx, 0, 0.08);
        win.add(barV);
      }
      const barH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.042, 0.04), ironMat);
      barH.position.set(0, 0.12, 0.08);
      win.add(barH);

      win.position.set(wx, 2.25, roomD / 2 - 0.06);
      win.rotation.y = Math.PI;
      this.scene.add(win);
    }

    // 3. Warm Stained-Timber Coffered Bar Ceiling with Recessed Brass Downlights!
    const ceilMaps = createWoodMaps('#3e281b', '#22140c', true);
    ceilMaps.map.repeat.set(8, 6);
    const ceilingMat = new THREE.MeshStandardMaterial({
      map: ceilMaps.map,
      roughness: 0.8,
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = roomH;
    this.scene.add(ceiling);

    for (const bx of [-5.4, -2.7, 0, 2.7, 5.4]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, roomD), moldingMat);
      beam.position.set(bx, roomH - 0.1, 0);
      this.scene.add(beam);
    }
    for (const bz of [-4.2, -1.5, 1.5, 4.2]) {
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.17, 0.2), moldingMat);
      crossBeam.position.set(0, roomH - 0.085, bz);
      this.scene.add(crossBeam);
    }

    // Shared bar hardware & upholstery materials
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9ac4e,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 1.4,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2d3542,
      metalness: 0.82,
      roughness: 0.28,
    });
    const amberGlassMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
    const frostedLampMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
    const leatherCaramelMat = new THREE.MeshPhysicalMaterial({
      color: 0x824022,
      roughness: 0.44,
      clearcoat: 0.18,
    });
    const leatherBurgundyMat = new THREE.MeshPhysicalMaterial({
      color: 0x691e26,
      roughness: 0.46,
      clearcoat: 0.2,
    });

    // Recessed warm brass downlights embedded in the ceiling coffers
    const dlRimGeo = new THREE.TorusGeometry(0.085, 0.015, 8, 18);
    dlRimGeo.rotateX(Math.PI / 2);
    const dlBulbGeo = new THREE.CircleGeometry(0.075, 16);
    dlBulbGeo.rotateX(Math.PI / 2);
    for (const cx of [-6.75, -4.05, -1.35, 1.35, 4.05, 6.75]) {
      for (const cz of [-5.5, -2.85, 2.85, 5.5]) {
        const rim = new THREE.Mesh(dlRimGeo, brassMat);
        rim.position.set(cx, roomH - 0.01, cz);
        const bulb = new THREE.Mesh(dlBulbGeo, frostedLampMat);
        bulb.position.set(cx, roomH - 0.015, cz);
        this.scene.add(rim, bulb);
      }
    }

    // Helper: Miniature sculpted brushed-brass & frosted-amber-glass dome table lamp!
    const miniDomePts = [
      new THREE.Vector2(0.018, 0.095),
      new THREE.Vector2(0.062, 0.08),
      new THREE.Vector2(0.088, 0.03),
      new THREE.Vector2(0.094, 0),
    ];
    const miniDomeGeo = new THREE.LatheGeometry(miniDomePts, 20);
    const makeTableLamp = () => {
      const lamp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.018, 16), brassMat);
      base.position.y = 0.009;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.14, 10), brassMat);
      stem.position.y = 0.08;
      const glowCore = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), frostedLampMat);
      glowCore.position.y = 0.155;
      const dome = new THREE.Mesh(miniDomeGeo, brassMat);
      dome.position.y = 0.135;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.005, 8, 20), brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.135;
      lamp.add(base, stem, glowCore, dome, rim);
      return lamp;
    };

    // 4. FULL CRAFT BAR COUNTER, SUSPENDED GLASS RACK & BACK-BAR DISPLAY (z = -4.85 .. -6.8)
    const barGroup = new THREE.Group();
    const barWoodMat = new THREE.MeshStandardMaterial({
      map: wainscotMaps.map,
      roughness: 0.26,
      metalness: 0.06,
      envMapIntensity: 1.15,
    });
    const barTopMat = new THREE.MeshStandardMaterial({
      color: 0xe6dbc9,
      roughness: 0.14,
      metalness: 0.08,
      envMapIntensity: 1.45,
    });

    // Main 7.8m walnut front bar counter + cream-stone top + brass foot rail + floor contact shadow
    const barBody = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.04, 0.62), barWoodMat);
    barBody.position.set(0, 0.52, -4.9);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(8.05, 0.068, 0.8), barTopMat);
    barTop.position.set(0, 1.07, -4.86);
    const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 7.6, 12), brassMat);
    footRail.rotation.z = Math.PI / 2;
    footRail.position.set(0, 0.22, -4.46);
    addFloorShadow(barGroup, 8.2, 1.3, 0, -4.85);
    barGroup.add(barBody, barTop, footRail);

    // Sculpted recessed panel columns along front bar facade
    for (let rx = -3.4; rx <= 3.41; rx += 0.85) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.88, 0.045), moldingMat);
      rib.position.set(rx, 0.54, -4.58);
      barGroup.add(rib);
    }

    // Suspended Overhead Brass & Walnut Wine-Glass Rack hanging above the bar counter!
    const glassRackY = 2.68;
    const glassRackFrame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.58), moldingMat);
    glassRackFrame.position.set(0, glassRackY, -4.86);
    const glassRackRim = new THREE.Mesh(new THREE.BoxGeometry(6.86, 0.02, 0.62), brassMat);
    glassRackRim.position.set(0, glassRackY - 0.03, -4.86);
    barGroup.add(glassRackFrame, glassRackRim);
    for (const rx of [-3.1, -1.05, 1.05, 3.1]) {
      const rodH = roomH - glassRackY;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, rodH, 10), brassMat);
      rod.position.set(rx, glassRackY + rodH * 0.5, -4.86);
      barGroup.add(rod);
    }

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e7,
      transparent: true,
      opacity: 0.55,
      roughness: 0.06,
      metalness: 0.14,
      envMapIntensity: 2.0,
    });
    const stemBowlGeo = new THREE.CylinderGeometry(0.028, 0.014, 0.08, 10);
    for (let gx = -2.9; gx <= 2.91; gx += 0.26) {
      for (const gz of [-4.72, -5.0]) {
        const wg = new THREE.Mesh(stemBowlGeo, glassMat);
        wg.position.set(gx, glassRackY - 0.09, gz);
        barGroup.add(wg);
      }
    }

    // Brass 3-tap draft beer tower + pint glasses & coasters on the bar top
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.08, 0.36, 16), brassMat);
    towerBase.position.set(-1.1, 1.28, -4.92);
    const towerCross = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.34, 14), brassMat);
    towerCross.rotation.z = Math.PI / 2;
    towerCross.position.set(-1.1, 1.44, -4.92);
    barGroup.add(towerBase, towerCross);
    for (const tx of [-1.22, -1.1, -0.98]) {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.14, 8), leatherCaramelMat);
      handle.position.set(tx, 1.54, -4.92);
      barGroup.add(handle);
    }

    // Frothy craft beer pints on coasters + chilled long-neck amber beer bottles on the bar top!
    for (const [gx, gz] of [
      [-2.4, -4.74],
      [-0.2, -4.72],
      [1.85, -4.72],
    ]) {
      const pint = this.bottleLib.createFoamyPint();
      pint.position.set(gx, 1.104, gz);
      barGroup.add(pint);
    }
    for (const [bx, bz, ry] of [
      [0.45, -4.78, 0.35],
      [2.6, -4.75, -0.4],
      [-1.72, -4.76, 0.15],
    ]) {
      const barBeer = this.bottleLib.createBottle({
        style: 'beer',
        glassHex: 0x78350f,
        liquidHex: 0xd97706,
        foilHex: 0xd4a64a,
        capHex: 0xfacc15,
        labelIdx: 5,
      });
      barBeer.position.set(bx, 1.104, bz);
      barBeer.rotation.y = ry;
      barGroup.add(barBeer);
    }

    // 7 Sculpted Caramel-Leather Bar Stools with Curved Low Backrests & Floor Contact Shadows!
    const stoolBackGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.14, 18, 1, true, Math.PI * 0.72, Math.PI * 0.56);
    const leatherCaramelDoubleMat = leatherCaramelMat.clone();
    leatherCaramelDoubleMat.side = THREE.DoubleSide;
    for (let i = 0; i < 7; i += 1) {
      const sx = -3.0 + i * 1.0;
      const stool = new THREE.Group();
      addFloorShadow(stool, 0.62, 0.62);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.028, 18), brassMat);
      base.position.y = 0.014;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.72, 12), darkMetalMat);
      post.position.y = 0.36;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.009, 8, 18), brassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.185, 0.085, 20), leatherCaramelMat);
      seat.position.y = 0.74;
      const back = new THREE.Mesh(stoolBackGeo, leatherCaramelDoubleMat);
      back.position.y = 0.86;
      back.rotation.y = Math.PI;
      stool.add(base, post, ring, seat, back);
      stool.position.set(sx, 0, -4.2);
      barGroup.add(stool);
    }

    // 4 Sculpted Warm Amber Pendant Globes below the glass rack
    for (const px of [-2.6, -0.88, 0.88, 2.6]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 8), darkMetalMat);
      cord.position.set(px, 2.48, -4.86);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), amberGlassMat);
      shade.scale.set(1, 1.18, 1);
      shade.position.set(px, 2.24, -4.86);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.075, 0.05, 14), brassMat);
      cap.position.set(px, 2.36, -4.86);
      barGroup.add(cord, shade, cap);
    }

    // Illuminated Back-Bar Cabinet, Beveled Brass-Mullioned Mirror & 3 Lit Shelves Stocked with 42 Varied Bottles!
    const backCabinet = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.96, 0.48), barWoodMat);
    backCabinet.position.set(0, 0.48, -6.52);
    const backMirror = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.42),
      new THREE.MeshStandardMaterial({ color: 0x3b3129, roughness: 0.1, metalness: 0.88 }),
    );
    backMirror.position.set(0, 1.72, -6.73);
    barGroup.add(backCabinet, backMirror);

    for (const mx of [-3.6, -1.2, 1.2, 3.6]) {
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.45, 0.03), brassMat);
      mull.position.set(mx, 1.72, -6.71);
      barGroup.add(mull);
    }

    // Realistic Sculpted LatheGeometry Glass Liquor, Wine, Bourbon, Tequila & Decanter Catalog!
    const bottleCatalog: BottleSpec[] = [
      // Kentucky Bourbon (rich amber spirit inside thick crystal glass, wood cork)
      { style: 'whiskey', glassHex: 0xf5ead6, liquidHex: 0xb45309, foilHex: 0x92400e, capHex: 0x451a03, labelIdx: 0 },
      // Highland 18yr Single Malt (smoked dark amber glass + gold foil)
      { style: 'whiskey', glassHex: 0x45220c, liquidHex: 0x9a3412, foilHex: 0xd4a64a, capHex: 0x29150b, labelIdx: 1 },
      // Bordeaux Reserve Wine (deep emerald glass + crimson foil)
      { style: 'wine', glassHex: 0x0f3d23, liquidHex: 0x450a0a, foilHex: 0x991b1b, capHex: 0x7f1d1d, labelIdx: 3 },
      // Reserva Anejo Tequila (honey gold spirit inside rounded clear glass + crimson/gold collar)
      { style: 'tequila', glassHex: 0xf8f4ea, liquidHex: 0xd97706, foilHex: 0xd4a64a, capHex: 0x5c331c, labelIdx: 2 },
      // Crystal Whiskey Decanter (heavy faceted crystal + glowing copper-amber bourbon)
      { style: 'decanter', glassHex: 0xf8fafc, liquidHex: 0xc2410c, foilHex: 0xd4a64a, capHex: 0xf8fafc, labelIdx: 1 },
      // Velvet London Gin (cool sapphire-tinted glass + clear spirit + silver foil)
      { style: 'tequila', glassHex: 0x38bdf8, liquidHex: 0xe0f2fe, foilHex: 0xe2e8f0, capHex: 0x0f172a, labelIdx: 4 },
      // Breakpoint Craft Amber IPA (long-neck brown glass + gold crown cap)
      { style: 'beer', glassHex: 0x78350f, liquidHex: 0xd97706, foilHex: 0xd4a64a, capHex: 0xfacc15, labelIdx: 5 },
      // Vintage Ruby Port / Aperitif (dark burgundy glass + gold foil)
      { style: 'wine', glassHex: 0x4c0519, liquidHex: 0x881337, foilHex: 0xd4a64a, capHex: 0x451a03, labelIdx: 3 },
    ];

    for (let row = 0; row < 3; row += 1) {
      const sy = 1.22 + row * 0.35;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.032, 0.28), moldingMat);
      shelf.position.set(0, sy, -6.57);
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(7.0, 0.016, 0.035),
        new THREE.MeshBasicMaterial({ color: 0xffe6ad }),
      );
      ledStrip.position.set(0, sy + 0.024, -6.68);
      barGroup.add(shelf, ledStrip);

      for (let b = 0; b < 14; b += 1) {
        const bx = -3.22 + b * 0.495 + ((row * 17) % 5) * 0.022;
        const spec = bottleCatalog[(b + row * 3) % bottleCatalog.length];
        const fill = 0.65 + (((b * 13 + row * 7) % 10) / 10) * 0.35;
        const bottleMesh = this.bottleLib.createBottle({ ...spec, fillRatio: fill });
        bottleMesh.position.set(bx, sy + 0.016, -6.56);
        bottleMesh.rotation.y = (((b * 7 + row * 5) % 9) - 4) * 0.07;
        barGroup.add(bottleMesh);
      }
    }

    // 2 Glowing Sports-Bar Flat-Screen TVs flanking the back bar
    const tvConfigs: [number, string, string][] = [
      [-2.75, 'BILLIARDS TV', 'WORLD 9-BALL OPEN · SEMI-FINAL'],
      [2.75, 'CLUB SPORTS', 'CHAMPIONSHIP 8-BALL · LIVE TABLE 1'],
    ];
    for (const [tx, ch, txt] of tvConfigs) {
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.88, 0.055), darkMetalMat);
      bezel.position.set(tx, 2.82, -6.72);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.44, 0.8),
        new THREE.MeshBasicMaterial({ map: createBarTvTexture(ch, txt) }),
      );
      screen.position.set(tx, 2.82, -6.688);
      barGroup.add(bezel, screen);
    }

    // Framed Chalkboard Craft Menu mounted right next to the back bar on the right brick expanse!
    const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.24, 0.055), moldingMat);
    menuFrame.position.set(5.4, 2.15, -6.74);
    const menuBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.12),
      new THREE.MeshStandardMaterial({ map: createChalkboardMenuTexture(), roughness: 0.82 }),
    );
    menuBoard.position.set(5.4, 2.15, -6.708);
    barGroup.add(menuFrame, menuBoard);

    // Warm Neon Bar Crest ("BREAKPOINT BAR & BILLIARDS") centered high over the back bar!
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 768;
    signCanvas.height = 192;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#1b130e';
    sctx.fillRect(0, 0, 768, 192);
    sctx.strokeStyle = '#f59e0b';
    sctx.lineWidth = 6;
    sctx.strokeRect(12, 12, 744, 168);
    sctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
    sctx.lineWidth = 2;
    sctx.strokeRect(22, 22, 724, 148);
    sctx.fillStyle = '#fde68a';
    sctx.shadowColor = '#f59e0b';
    sctx.shadowBlur = 22;
    sctx.font = '800 72px "Outfit", sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('BREAKPOINT', 384, 82);
    sctx.shadowBlur = 0;
    sctx.fillStyle = '#34d399';
    sctx.font = '700 24px "Outfit", sans-serif';
    sctx.fillText('CRAFT BAR & CHAMPIONSHIP BILLIARDS', 384, 146);

    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.56, 0.05), brassMat);
    signFrame.position.set(0, 2.86, -6.72);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.5),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    signMesh.position.set(0, 2.86, -6.69);

    // Subtle soft additive neon bloom halo radiating warm amber glow across the brick wall!
    const bloomC = document.createElement('canvas');
    bloomC.width = 256;
    bloomC.height = 128;
    const bctx = bloomC.getContext('2d')!;
    const bgrad = bctx.createRadialGradient(128, 64, 12, 128, 64, 124);
    bgrad.addColorStop(0, 'rgba(251, 191, 36, 0.62)');
    bgrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.16)');
    bgrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, 0, 256, 128);
    const bloomTex = new THREE.CanvasTexture(bloomC);
    const signHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(3.55, 1.35),
      new THREE.MeshBasicMaterial({
        map: bloomTex,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    signHalo.position.set(0, 2.86, -6.67);
    barGroup.add(signFrame, signMesh, signHalo);

    this.scene.add(barGroup);

    // 5. FOUR CHAMPIONSHIP-GRADE NEIGHBORING POOL TABLES AROUND THE BAR HALL!
    const bgCueButtTex = createCueButtTexture();
    const bgTables: {
      x: number;
      z: number;
      themeId: TableTheme['id'];
      shadeColor: number;
      layout: 'nineMid' | 'racked8' | 'endgame8' | 'scatter8';
      liveSlot?: 0 | 1;
    }[] = [
      { x: -5.45, z: -0.35, themeId: 'tourBlue', shadeColor: 0x0f5132, layout: 'nineMid', liveSlot: 0 },
      { x: 5.45, z: -0.35, themeId: 'emerald', shadeColor: 0x7c2d12, layout: 'racked8', liveSlot: 1 },
      { x: -4.15, z: 4.45, themeId: 'burgundy', shadeColor: 0x0f5132, layout: 'endgame8' },
      { x: 4.15, z: 4.45, themeId: 'obsidian', shadeColor: 0x854d0e, layout: 'scatter8' },
    ];
    for (const bt of bgTables) {
      this.scene.add(
        this.buildBackgroundPoolTable({
          ...bt,
          roomH,
          brassMat,
          shadowMat: furnShadowMat,
          rugTex,
          cueButtTex: bgCueButtTex,
        }),
      );
    }

    // 6. Sleek Sculpted 3-Dome Tiffany-Glass & Brushed-Brass Billiard Chandelier over YOUR Table
    const lampGroup = new THREE.Group();
    const shadeOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f5132,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      side: THREE.FrontSide,
    });
    const shadeInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d4,
      side: THREE.BackSide,
    });
    const diffuserMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });

    const domePts = [
      new THREE.Vector2(0.036, 0.15),
      new THREE.Vector2(0.088, 0.135),
      new THREE.Vector2(0.155, 0.095),
      new THREE.Vector2(0.205, 0.04),
      new THREE.Vector2(0.22, 0),
    ];
    const domeGeo = new THREE.LatheGeometry(domePts, 32);

    const barY = 2.52;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.72, 16), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = barY;
    lampGroup.add(bar);

    for (const rx of [-0.52, 0.52]) {
      const rodH = roomH - barY;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, rodH, 12), brassMat);
      rod.position.set(rx, barY + rodH * 0.5, 0);
      lampGroup.add(rod);
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.04, 16), brassMat);
      canopy.position.set(rx, roomH - 0.02, 0);
      lampGroup.add(canopy);
    }

    for (const sx of [-0.74, 0, 0.74]) {
      const outerDome = new THREE.Mesh(domeGeo, shadeOuterMat);
      outerDome.position.set(sx, barY - 0.17, 0);
      lampGroup.add(outerDome);

      const innerGlow = new THREE.Mesh(domeGeo, shadeInnerMat);
      innerGlow.scale.setScalar(0.985);
      innerGlow.position.set(sx, barY - 0.17, 0);
      lampGroup.add(innerGlow);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.048, 0.05, 16), brassMat);
      collar.position.set(sx, barY - 0.015, 0);
      lampGroup.add(collar);

      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.008, 10, 32), brassMat);
      rimRing.rotation.x = Math.PI / 2;
      rimRing.position.set(sx, barY - 0.17, 0);
      lampGroup.add(rimRing);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 14), diffuserMat);
      bulb.position.set(sx, barY - 0.1, 0);
      lampGroup.add(bulb);
    }
    this.scene.add(lampGroup);

    // 7. Architectural Brass & Frosted Hurricane Wall Sconces around the Bar Hall
    const sconcePositions: [number, number, number][] = [
      [-6.0, -roomD / 2 + 0.06, 0],
      [6.0, -roomD / 2 + 0.06, 0],
      [-2.05, roomD / 2 - 0.06, Math.PI],
      [2.05, roomD / 2 - 0.06, Math.PI],
      [-roomW / 2 + 0.06, -3.5, Math.PI / 2],
      [-roomW / 2 + 0.06, 0, Math.PI / 2],
      [-roomW / 2 + 0.06, 3.5, Math.PI / 2],
      [roomW / 2 - 0.06, -3.5, -Math.PI / 2],
      [roomW / 2 - 0.06, 0, -Math.PI / 2],
      [roomW / 2 - 0.06, 3.5, -Math.PI / 2],
    ];
    for (const [sx, sz, ry] of sconcePositions) {
      const sc = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 16), brassMat);
      plate.rotation.x = Math.PI / 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.1), brassMat);
      arm.position.set(0, -0.02, 0.05);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.028, 0.04, 14), brassMat);
      cup.position.set(0, 0.0, 0.095);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), amberGlassMat);
      globe.scale.set(0.86, 1.35, 0.86);
      globe.position.set(0, 0.095, 0.095);
      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.007, 8, 16), brassMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(0, 0.175, 0.095);
      sc.add(plate, arm, cup, globe, cap);
      sc.position.set(sx, 2.25, sz);
      sc.rotation.y = ry;
      this.scene.add(sc);
    }

    // 8. High-Top Cocktail Tables with Sculpted Brass Dome Lamps, Drinks & Floor Shadows
    const bistroTopMat = new THREE.MeshStandardMaterial({
      color: 0x4b2e1b,
      roughness: 0.2,
      metalness: 0.08,
      envMapIntensity: 1.3,
    });
    for (const [tx, tz] of [
      [-3.45, -2.5],
      [3.45, -2.5],
      [-3.45, 2.4],
      [3.45, 2.4],
    ]) {
      const tbl = new THREE.Group();
      addFloorShadow(tbl, 0.85, 0.85);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.036, 22), brassMat);
      base.position.y = 0.018;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.96, 14), darkMetalMat);
      stem.position.y = 0.5;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.32, 0.038, 28), bistroTopMat);
      top.position.y = 0.99;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.009, 8, 32), brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.99;
      const lamp = makeTableLamp();
      lamp.position.set(0, 1.008, 0);
      const drink = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.1, 12), glassMat);
      drink.position.set(0.16, 1.06, 0.09);
      tbl.add(base, stem, top, rim, lamp, drink);
      tbl.position.set(tx, 0, tz);
      this.scene.add(tbl);
    }

    // 9. Sculpted Channel-Tufted Leather Bar Booths with Walnut Dividers, Table Lamps & Floor Shadows!
    const cushionRollGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.72, 14);
    cushionRollGeo.rotateZ(Math.PI / 2);
    const tuftRibGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.68, 12);
    for (const [bx, bz, ry] of [
      [-7.42, -4.1, Math.PI / 2],
      [-7.42, 3.6, Math.PI / 2],
      [7.42, -4.1, -Math.PI / 2],
      [7.42, 3.6, -Math.PI / 2],
    ]) {
      const booth = new THREE.Group();
      addFloorShadow(booth, 2.1, 1.9, 0, 0.32);

      // Wooden plinth + cushioned seat + rounded leather seat lip
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 0.62), moldingMat);
      plinth.position.set(0, 0.12, 0);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.19, 0.56), leatherBurgundyMat);
      seat.position.set(0, 0.33, -0.02);
      const frontRoll = new THREE.Mesh(cushionRollGeo, leatherBurgundyMat);
      frontRoll.position.set(0, 0.34, 0.25);

      // Sculpted walnut frame backing + 6 channel-tufted vertical leather bolsters!
      const backFrame = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.92, 0.12), moldingMat);
      backFrame.position.set(0, 0.74, -0.28);
      booth.add(plinth, seat, frontRoll, backFrame);
      for (let t = 0; t < 6; t += 1) {
        const tx = -0.68 + t * 0.272;
        const rib = new THREE.Mesh(tuftRibGeo, leatherBurgundyMat);
        rib.scale.set(1.2, 1, 0.68);
        rib.position.set(tx, 0.72, -0.19);
        booth.add(rib);
      }

      // Sculpted walnut side armrests with brass top rails
      for (const sx of [-0.9, 0.9]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.72), moldingMat);
        sideWall.position.set(sx, 0.44, 0.02);
        const railTop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.68, 8), brassMat);
        railTop.rotation.x = Math.PI / 2;
        railTop.position.set(sx, 0.92, 0.02);
        booth.add(sideWall, railTop);
      }

      // Booth walnut table, pedestal base, mini brass dome lamp & cocktail glass
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.055, 0.7), bistroTopMat);
      table.position.set(0, 0.75, 0.72);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.72, 14), darkMetalMat);
      leg.position.set(0, 0.36, 0.72);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.032, 18), brassMat);
      foot.position.set(0, 0.016, 0.72);
      const tblLamp = makeTableLamp();
      tblLamp.position.set(-0.36, 0.778, 0.68);
      const drink = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.11, 10), glassMat);
      drink.position.set(0.24, 0.83, 0.76);
      booth.add(table, leg, foot, tblLamp, drink);

      booth.position.set(bx, 0, bz);
      booth.rotation.y = ry;
      this.scene.add(booth);
    }

    // 10. Four Lush Potted Botanical Bar Plants in Terracotta & Brass Planters!
    const potMat = new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.62 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x1e1611, roughness: 0.96 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x1c5933, roughness: 0.52, side: THREE.DoubleSide });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x2d7a47, roughness: 0.48, side: THREE.DoubleSide });
    const frondGeo = new THREE.ConeGeometry(0.14, 0.68, 6);
    frondGeo.scale(1, 1, 0.16);

    for (const [px, pz] of [
      [-4.6, -5.1],
      [4.6, -5.1],
      [-7.25, 5.85],
      [7.25, 5.85],
    ]) {
      const plant = new THREE.Group();
      addFloorShadow(plant, 0.95, 0.95);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.17, 0.44, 18), potMat);
      pot.position.y = 0.22;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.012, 8, 20), brassMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.41;
      const soil = new THREE.Mesh(new THREE.CircleGeometry(0.21, 16), soilMat);
      soil.rotation.x = -Math.PI / 2;
      soil.position.y = 0.43;
      plant.add(pot, band, soil);

      // Layered arching botanical palm fronds
      for (let i = 0; i < 11; i += 1) {
        const ang = (i / 11) * Math.PI * 2 + (px * 0.4);
        const tier = i % 2 === 0 ? 0 : 1;
        const frond = new THREE.Mesh(frondGeo, tier === 0 ? leafDarkMat : leafLightMat);
        frond.position.set(
          Math.cos(ang) * (tier === 0 ? 0.18 : 0.11),
          tier === 0 ? 0.68 : 0.88,
          Math.sin(ang) * (tier === 0 ? 0.18 : 0.11),
        );
        frond.rotation.order = 'YXZ';
        frond.rotation.y = -ang + Math.PI / 2;
        frond.rotation.x = tier === 0 ? 0.72 : 0.42;
        frond.scale.setScalar(tier === 0 ? 1.1 : 0.92);
        plant.add(frond);
      }

      plant.position.set(px, 0, pz);
      this.scene.add(plant);
    }

    // 11. Wall Cue Rack, Bristle Dartboard & Framed Club Posters on the Warm Brick Walls
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-roomW / 2 + 0.06, 1.65, -1.8);
    rackGroup.rotation.y = Math.PI / 2;
    const rackWood = new THREE.MeshStandardMaterial({ color: 0x4c2c18, roughness: 0.4 });
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.075, 0.09), rackWood);
    topBar.position.y = 0.56;
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.11), rackWood);
    botBar.position.y = -0.56;
    rackGroup.add(topBar, botBar);
    const spareShaftMat = new THREE.MeshStandardMaterial({ color: 0xe8c896, roughness: 0.3 });
    const spareButtMat = new THREE.MeshStandardMaterial({ map: createCueButtTexture(), roughness: 0.28 });
    for (let i = 0; i < 5; i += 1) {
      const cx = -0.32 + i * 0.16;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0108, 0.72, 8), spareShaftMat);
      shaft.position.set(cx, 0.24, 0.01);
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.015, 0.62, 8), spareButtMat);
      butt.position.set(cx, -0.3, 0.01);
      rackGroup.add(shaft, butt);
    }
    this.scene.add(rackGroup);

    const dartCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.06), rackWood);
    dartCabinet.position.set(roomW / 2 - 0.05, 1.85, -1.8);
    dartCabinet.rotation.y = -Math.PI / 2;
    const dartBoard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.04, 24),
      new THREE.MeshStandardMaterial({ map: createDartboardTexture(), roughness: 0.8 }),
    );
    dartBoard.rotation.z = Math.PI / 2;
    dartBoard.position.set(roomW / 2 - 0.09, 1.85, -1.8);
    this.scene.add(dartCabinet, dartBoard);

    const posterLoader = new THREE.TextureLoader();
    const addFramedPoster = (
      x: number,
      z: number,
      ry: number,
      title: string,
      subtitle: string,
      accent: string,
      ballNum: string,
      artUrl: string,
    ) => {
      const g = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.28, 0.045), brassMat);
      const artMat = new THREE.MeshStandardMaterial({
        map: createClubPosterTexture(title, subtitle, accent, ballNum),
        roughness: 0.34,
        metalness: 0.04,
      });
      // Load bespoke high-res vintage Art-Deco poster artwork cleanly over fallback!
      posterLoader.load(
        artUrl,
        (loadedTex) => {
          loadedTex.colorSpace = THREE.SRGBColorSpace;
          loadedTex.anisotropy = 4;
          artMat.map = loadedTex;
          artMat.needsUpdate = true;
        },
        undefined,
        () => {
          // Keep procedural club poster fallback if offline or asset unavailable
        },
      );
      const art = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.18), artMat);
      art.position.z = 0.025;
      g.add(frame, art);
      g.position.set(x, 2.08, z);
      g.rotation.y = ry;
      this.scene.add(g);
    };
    addFramedPoster(
      -roomW / 2 + 0.05,
      1.35,
      Math.PI / 2,
      '8-BALL',
      'CALL POCKET · PRO RULES',
      '#34d399',
      '8',
      './art/poster-8ball.jpg',
    );
    addFramedPoster(
      roomW / 2 - 0.05,
      1.35,
      -Math.PI / 2,
      '9-BALL',
      'LOWEST BALL · GOLDEN BREAK',
      '#facc15',
      '9',
      './art/poster-9ball.jpg',
    );
  }

  private buildPoolTable(): void {
    const t = this.theme;
    const S = WORLD_SCALE;
    const playW3 = PLAY_W * S; // 2.50m
    const playH3 = PLAY_H * S; // 1.25m
    const cD3 = CUSHION_DEPTH * S; // 0.055m
    const railW3 = 0.11;
    const cushionH3 = 0.044;

    const tableGroup = new THREE.Group();

    // High-Res PBR Theme-Reactive Materials
    this.feltBumpTex = createFeltBumpTexture();
    this.feltMat = new THREE.MeshStandardMaterial({
      map: createFeltClothTexture(t),
      bumpMap: this.feltBumpTex,
      bumpScale: 0.0018,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.35,
    });
    this.cushionMat = new THREE.MeshStandardMaterial({
      color: t.cushionInner,
      bumpMap: this.feltBumpTex,
      bumpScale: 0.0014,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    this.railWoodMaps = createWoodMaps(t.railWoodMid, t.railWoodDark, false);
    this.railWoodMat = new THREE.MeshPhysicalMaterial({
      map: this.railWoodMaps.map,
      bumpMap: this.railWoodMaps.bumpMap,
      bumpScale: 0.0045,
      roughnessMap: this.railWoodMaps.roughnessMap,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.62,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.05,
    });
    this.hardwareMat = new THREE.MeshStandardMaterial({
      color: t.hardwareMetal,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.4,
    });
    this.diamondMat = new THREE.MeshStandardMaterial({
      color: t.diamondInlay,
      roughness: 0.14,
      metalness: 0.35,
      envMapIntensity: 1.2,
    });

    // 1. Playing Slate Surface with 6 REAL Circular Pocket Cutouts!
    const halfW = playW3 * 0.5;
    const halfH = playH3 * 0.5;
    const feltOuterW = halfW + cD3 + 0.08;
    const feltOuterH = halfH + cD3 + 0.08;

    const feltShape = new THREE.Shape();
    feltShape.moveTo(-feltOuterW, -feltOuterH);
    feltShape.lineTo(feltOuterW, -feltOuterH);
    feltShape.lineTo(feltOuterW, feltOuterH);
    feltShape.lineTo(-feltOuterW, feltOuterH);
    feltShape.closePath();

    for (const p of POCKETS) {
      const pw = slateToWorld(p.x, p.y, 0);
      const r3 = p.visualRadius * S;
      const hole = new THREE.Path();
      hole.absarc(pw.x, -pw.z, r3, 0, Math.PI * 2, true);
      feltShape.holes.push(hole);
    }

    const feltGeo = new THREE.ShapeGeometry(feltShape, 28);
    const feltPos = feltGeo.attributes.position as THREE.BufferAttribute;
    const feltUv = feltGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < feltPos.count; i += 1) {
      const sx = feltPos.getX(i);
      const sy = feltPos.getY(i);
      feltUv.setXY(i, (sx + halfW) / playW3, (sy + halfH) / playH3);
    }
    feltUv.needsUpdate = true;
    feltGeo.rotateX(-Math.PI / 2);

    const feltMesh = new THREE.Mesh(feltGeo, this.feltMat);
    feltMesh.position.set(0, TABLE_Y, 0);
    feltMesh.receiveShadow = true;
    tableGroup.add(feltMesh);

    // 2. Six Extruded Trapezoidal 3D Cushions matching RAIL_SEGMENTS 1:1
    const makeExtrudedCushion = (slatePts: Vec2[]) => {
      const shape = new THREE.Shape();
      slatePts.forEach((p, i) => {
        const wx = (p.x - PLAY_W * 0.5) * S;
        const wz = (p.y - PLAY_H * 0.5) * S;
        if (i === 0) shape.moveTo(wx, -wz);
        else shape.lineTo(wx, -wz);
      });
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: cushionH3,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 3,
      });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.cushionMat);
      mesh.position.y = TABLE_Y;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const cD = CUSHION_DEPTH;
    const cushionPolys: Vec2[][] = [
      [
        { x: CORNER_GAP, y: 0 },
        { x: PLAY_W / 2 - SIDE_GAP, y: 0 },
        { x: PLAY_W / 2 - 23, y: -cD },
        { x: 10, y: -cD },
      ],
      [
        { x: PLAY_W / 2 + SIDE_GAP, y: 0 },
        { x: PLAY_W - CORNER_GAP, y: 0 },
        { x: PLAY_W - 10, y: -cD },
        { x: PLAY_W / 2 + 23, y: -cD },
      ],
      [
        { x: CORNER_GAP, y: PLAY_H },
        { x: 10, y: PLAY_H + cD },
        { x: PLAY_W / 2 - 23, y: PLAY_H + cD },
        { x: PLAY_W / 2 - SIDE_GAP, y: PLAY_H },
      ],
      [
        { x: PLAY_W / 2 + SIDE_GAP, y: PLAY_H },
        { x: PLAY_W / 2 + 23, y: PLAY_H + cD },
        { x: PLAY_W - 10, y: PLAY_H + cD },
        { x: PLAY_W - CORNER_GAP, y: PLAY_H },
      ],
      [
        { x: 0, y: CORNER_GAP },
        { x: -cD, y: 10 },
        { x: -cD, y: PLAY_H - 10 },
        { x: 0, y: PLAY_H - CORNER_GAP },
      ],
      [
        { x: PLAY_W, y: CORNER_GAP },
        { x: PLAY_W, y: PLAY_H - CORNER_GAP },
        { x: PLAY_W + cD, y: PLAY_H - 10 },
        { x: PLAY_W + cD, y: 10 },
      ],
    ];
    for (const poly of cushionPolys) {
      tableGroup.add(makeExtrudedCushion(poly));
    }

    // 3. Sculpted Beveled Hardwood Outer Rail Beams (glossy chamfered profiles!)
    const railTopH = 0.054;
    const addBeveledWoodRail = (x1: number, x2: number, z1: number, z2: number) => {
      const rw = Math.abs(x2 - x1);
      const rd = Math.abs(z2 - z1);
      const s = new THREE.Shape();
      s.moveTo(-rw * 0.5, -rd * 0.5);
      s.lineTo(rw * 0.5, -rd * 0.5);
      s.lineTo(rw * 0.5, rd * 0.5);
      s.lineTo(-rw * 0.5, rd * 0.5);
      s.closePath();

      const geo = new THREE.ExtrudeGeometry(s, {
        depth: railTopH - 0.008,
        bevelEnabled: true,
        bevelThickness: 0.0055,
        bevelSize: 0.0045,
        bevelSegments: 3,
      });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.railWoodMat);
      mesh.position.set((x1 + x2) * 0.5, TABLE_Y + 0.001, (z1 + z2) * 0.5);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tableGroup.add(mesh);
    };

    const cornerCut = 0.04;
    const sideCut = 0.075;
    addBeveledWoodRail(-halfW + cornerCut, -sideCut, -halfH - cD3 - railW3, -halfH - cD3);
    addBeveledWoodRail(sideCut, halfW - cornerCut, -halfH - cD3 - railW3, -halfH - cD3);
    addBeveledWoodRail(-halfW + cornerCut, -sideCut, halfH + cD3, halfH + cD3 + railW3);
    addBeveledWoodRail(sideCut, halfW - cornerCut, halfH + cD3, halfH + cD3 + railW3);
    addBeveledWoodRail(-halfW - cD3 - railW3, -halfW - cD3, -halfH + cornerCut, halfH - cornerCut);
    addBeveledWoodRail(halfW + cD3, halfW + cD3 + railW3, -halfH + cornerCut, halfH - cornerCut);

    // 4. 18 Mother-of-Pearl Diamond Sights inlaid cleanly flush on the rails
    const diaGeo = new THREE.BoxGeometry(0.017, 0.003, 0.017);
    const placeDiamond = (wx: number, wz: number) => {
      const m = new THREE.Mesh(diaGeo, this.diamondMat);
      m.position.set(wx, TABLE_Y + railTopH + 0.001, wz);
      m.rotation.y = Math.PI / 4;
      tableGroup.add(m);
    };
    for (const f of [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8]) {
      const wx = (PLAY_W * f - PLAY_W * 0.5) * S;
      placeDiamond(wx, -halfH - cD3 - railW3 * 0.5);
      placeDiamond(wx, halfH + cD3 + railW3 * 0.5);
    }
    for (const f of [1 / 4, 2 / 4, 3 / 4]) {
      const wz = (PLAY_H * f - PLAY_H * 0.5) * S;
      placeDiamond(-halfW - cD3 - railW3 * 0.5, wz);
      placeDiamond(halfW + cD3 + railW3 * 0.5, wz);
    }

    // Authentic Blue Master Billiard Chalk Cube resting on the near-right rail corner!
    const chalkGroup = new THREE.Group();
    const chalkPaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.023, 0.024),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.72 }),
    );
    const chalkTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.021, 0.002, 0.021),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.92 }),
    );
    chalkTop.position.y = 0.0115;
    chalkGroup.add(chalkPaper, chalkTop);
    chalkGroup.position.set(0.84, TABLE_Y + railTopH + 0.014, halfH + cD3 + railW3 * 0.52);
    chalkGroup.rotation.y = 0.34;
    tableGroup.add(chalkGroup);

    // 5. Six Open Recessed 3D Leather Pocket Shafts, Drop Baskets & Sculpted Arched Brass Castings!
    const wellMat = new THREE.MeshStandardMaterial({
      color: 0x030407,
      roughness: 0.98,
      side: THREE.DoubleSide,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x1c1411,
      roughness: 0.58,
      metalness: 0.05,
    });

    for (const p of POCKETS) {
      const pw = slateToWorld(p.x, p.y, 0);
      const r3 = p.visualRadius * S;

      // Deep open-topped circular drop shaft
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(r3, r3 * 0.85, 0.16, 28, 1, true),
        wellMat,
      );
      shaft.position.set(pw.x, TABLE_Y - 0.08, pw.z);
      tableGroup.add(shaft);

      // Dark bottom of shaft
      const floorDisc = new THREE.Mesh(new THREE.CircleGeometry(r3 * 0.86, 24), wellMat);
      floorDisc.rotation.x = -Math.PI / 2;
      floorDisc.position.set(pw.x, TABLE_Y - 0.159, pw.z);
      tableGroup.add(floorDisc);

      // Visible stitched leather drop-pocket basket cup hanging subtly below the apron
      const basket = new THREE.Mesh(
        new THREE.SphereGeometry(r3 * 0.95, 18, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
        leatherMat,
      );
      basket.position.set(pw.x, TABLE_Y - 0.185, pw.z);
      tableGroup.add(basket);
    }

    const extrudeRailPart = (shape: THREE.Shape, height: number, mat: THREE.Material, bevel = true) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: bevel,
        bevelThickness: bevel ? 0.0035 : 0,
        bevelSize: bevel ? 0.0025 : 0,
        bevelSegments: bevel ? 3 : 1,
        curveSegments: 28,
      });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = TABLE_Y - 0.004;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const castYIn = halfH + cD3;
    const castYOut = halfH + cD3 + railW3 + 0.005;
    const castXIn = halfW + cD3;
    const castXOut = halfW + cD3 + railW3 + 0.005;
    const castH = railTopH + 0.005;

    // 5a. Sculpted Horseshoe Side Pocket Castings + Leather Arch Liners
    {
      const sideP = POCKETS[1];
      const sideR = sideP.visualRadius * S;
      const sideCy = -((sideP.y - PLAY_H * 0.5) * S);
      const rCut = sideR + 0.005;
      const dy = castYIn - sideCy;
      const a0 = Math.asin(Math.min(0.95, Math.max(-0.95, dy / rCut)));
      const xSpan = 0.088;

      const sideShape = new THREE.Shape();
      sideShape.moveTo(xSpan, castYIn);
      sideShape.lineTo(xSpan, castYOut);
      sideShape.lineTo(-xSpan, castYOut);
      sideShape.lineTo(-xSpan, castYIn);
      sideShape.absarc(0, sideCy, rCut, Math.PI - a0, a0, true);
      sideShape.closePath();

      const leatherSideShape = new THREE.Shape();
      const a0In = Math.asin(Math.min(0.95, Math.max(-0.95, dy / sideR)));
      leatherSideShape.absarc(0, sideCy, rCut + 0.001, a0, Math.PI - a0, false);
      leatherSideShape.absarc(0, sideCy, sideR, Math.PI - a0In, a0In, true);
      leatherSideShape.closePath();

      const topSideCasting = extrudeRailPart(sideShape, castH, this.hardwareMat, true);
      const topSideLeather = extrudeRailPart(leatherSideShape, castH + 0.002, leatherMat, false);
      const botSideCasting = topSideCasting.clone();
      botSideCasting.rotation.y = Math.PI;
      const botSideLeather = topSideLeather.clone();
      botSideLeather.rotation.y = Math.PI;
      tableGroup.add(topSideCasting, topSideLeather, botSideCasting, botSideLeather);
    }

    // 5b. Sculpted Corner Pocket Castings + Leather Liners (TL/BR + TR/BL)
    {
      const cornerP = POCKETS[0];
      const cornerR = cornerP.visualRadius * S;
      const rCut = cornerR + 0.005;
      const cxAbs = Math.abs((cornerP.x - PLAY_W * 0.5) * S);
      const cyAbs = Math.abs((cornerP.y - PLAY_H * 0.5) * S);
      const xEndAbs = halfW - 0.052;
      const yEndAbs = halfH - 0.052;

      const dyT = castYIn - cyAbs;
      const dxT = Math.sqrt(Math.max(1e-6, rCut * rCut - dyT * dyT));
      const dxL = castXIn - cxAbs;
      const dyL = Math.sqrt(Math.max(1e-6, rCut * rCut - dxL * dxL));

      const aTopTL = Math.atan2(dyT, dxT);
      const aLeftTL = Math.atan2(-dyL, -dxL);
      const tlShape = new THREE.Shape();
      tlShape.moveTo(-xEndAbs, castYIn);
      tlShape.lineTo(-xEndAbs, castYOut);
      tlShape.lineTo(-castXOut + 0.042, castYOut);
      tlShape.quadraticCurveTo(-castXOut, castYOut, -castXOut, castYOut - 0.042);
      tlShape.lineTo(-castXOut, yEndAbs);
      tlShape.lineTo(-castXIn, yEndAbs);
      tlShape.absarc(-cxAbs, cyAbs, rCut, aLeftTL, aTopTL, true);
      tlShape.closePath();

      const dxTIn = Math.sqrt(Math.max(1e-6, cornerR * cornerR - dyT * dyT));
      const dyLIn = Math.sqrt(Math.max(1e-6, cornerR * cornerR - dxL * dxL));
      const aTopTLIn = Math.atan2(dyT, dxTIn);
      const aLeftTLIn = Math.atan2(-dyLIn, -dxL);
      const tlLeather = new THREE.Shape();
      tlLeather.absarc(-cxAbs, cyAbs, rCut + 0.001, aTopTL, aLeftTL + Math.PI * 2, false);
      tlLeather.absarc(-cxAbs, cyAbs, cornerR, aLeftTLIn + Math.PI * 2, aTopTLIn, true);
      tlLeather.closePath();

      const tlCastMesh = extrudeRailPart(tlShape, castH, this.hardwareMat, true);
      const tlLthMesh = extrudeRailPart(tlLeather, castH + 0.002, leatherMat, false);
      const brCastMesh = tlCastMesh.clone();
      brCastMesh.rotation.y = Math.PI;
      const brLthMesh = tlLthMesh.clone();
      brLthMesh.rotation.y = Math.PI;
      tableGroup.add(tlCastMesh, tlLthMesh, brCastMesh, brLthMesh);

      const aTopTR = Math.atan2(dyT, -dxT);
      const aRightTR = Math.atan2(-dyL, dxL);
      const trShape = new THREE.Shape();
      trShape.moveTo(castXIn, yEndAbs);
      trShape.lineTo(castXOut, yEndAbs);
      trShape.lineTo(castXOut, castYOut - 0.042);
      trShape.quadraticCurveTo(castXOut, castYOut, castXOut - 0.042, castYOut);
      trShape.lineTo(xEndAbs, castYOut);
      trShape.lineTo(xEndAbs, castYIn);
      trShape.absarc(cxAbs, cyAbs, rCut, aTopTR, aRightTR, true);
      trShape.closePath();

      const aTopTRIn = Math.atan2(dyT, -dxTIn);
      const aRightTRIn = Math.atan2(-dyLIn, dxL);
      const trLeather = new THREE.Shape();
      trLeather.absarc(cxAbs, cyAbs, rCut + 0.001, aRightTR, aTopTR, false);
      trLeather.absarc(cxAbs, cyAbs, cornerR, aTopTRIn, aRightTRIn, true);
      trLeather.closePath();

      const trCastMesh = extrudeRailPart(trShape, castH, this.hardwareMat, true);
      const trLthMesh = extrudeRailPart(trLeather, castH + 0.002, leatherMat, false);
      const blCastMesh = trCastMesh.clone();
      blCastMesh.rotation.y = Math.PI;
      const blLthMesh = trLthMesh.clone();
      blLthMesh.rotation.y = Math.PI;
      tableGroup.add(trCastMesh, trLthMesh, blCastMesh, blLthMesh);
    }

    // 6. Sculpted Hollow Cabinet Apron & Turned Mahogany Legs (`LatheGeometry`)
    const outerW = playW3 + (cD3 + railW3) * 2;
    const outerD = playH3 + (cD3 + railW3) * 2;
    const skirtH = 0.2;
    const skirtY = TABLE_Y - 0.11;
    const skirtT = 0.028;
    const skirtHalfW = outerW * 0.5 - 0.022;
    const skirtHalfD = outerD * 0.5 - 0.022;

    const addSkirt = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, skirtH, d), this.railWoodMat);
      m.position.set(x, skirtY, z);
      m.castShadow = true;
      m.receiveShadow = true;
      tableGroup.add(m);
    };
    addSkirt(skirtHalfW * 2, skirtT, 0, -(skirtHalfD - skirtT * 0.5));
    addSkirt(skirtHalfW * 2, skirtT, 0, skirtHalfD - skirtT * 0.5);
    addSkirt(skirtT, skirtHalfD * 2 - skirtT * 2, -(skirtHalfW - skirtT * 0.5), 0);
    addSkirt(skirtT, skirtHalfD * 2 - skirtT * 2, skirtHalfW - skirtT * 0.5, 0);

    const underTray = new THREE.Mesh(
      new THREE.BoxGeometry(skirtHalfW * 2 - 0.02, 0.028, skirtHalfD * 2 - 0.02),
      this.railWoodMat,
    );
    underTray.position.set(0, TABLE_Y - 0.196, 0);
    underTray.castShadow = true;
    tableGroup.add(underTray);

    const trimH = 0.012;
    const trimY = TABLE_Y - 0.19;
    const addTrim = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, trimH, d), this.hardwareMat);
      m.position.set(x, trimY, z);
      tableGroup.add(m);
    };
    addTrim(skirtHalfW * 2 + 0.008, 0.006, 0, -(skirtHalfD + 0.001));
    addTrim(skirtHalfW * 2 + 0.008, 0.006, 0, skirtHalfD + 0.001);
    addTrim(0.006, skirtHalfD * 2 + 0.008, -(skirtHalfW + 0.001), 0);
    addTrim(0.006, skirtHalfD * 2 + 0.008, skirtHalfW + 0.001, 0);

    // Sculpted turned-wood championship table legs via LatheGeometry
    const legH = TABLE_Y - 0.2;
    const legPts = [
      new THREE.Vector2(0.052, 0.05),
      new THREE.Vector2(0.068, 0.12),
      new THREE.Vector2(0.058, 0.22),
      new THREE.Vector2(0.078, 0.42),
      new THREE.Vector2(0.095, 0.52),
      new THREE.Vector2(0.088, legH),
    ];
    const legGeo = new THREE.LatheGeometry(legPts, 22);
    const footGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.055, 20);
    const collarGeo = new THREE.TorusGeometry(0.062, 0.007, 8, 22);
    collarGeo.rotateX(Math.PI / 2);

    for (const lx of [-(outerW * 0.42), outerW * 0.42]) {
      for (const lz of [-(outerD * 0.39), outerD * 0.39]) {
        const leg = new THREE.Mesh(legGeo, this.railWoodMat);
        leg.position.set(lx, 0, lz);
        leg.castShadow = true;
        tableGroup.add(leg);

        const foot = new THREE.Mesh(footGeo, this.hardwareMat);
        foot.position.set(lx, 0.028, lz);
        tableGroup.add(foot);

        const collar = new THREE.Mesh(collarGeo, this.hardwareMat);
        collar.position.set(lx, 0.06, lz);
        tableGroup.add(collar);
      }
    }

    this.heroTableGroup = tableGroup;
    this.scene.add(tableGroup);
  }

  private buildBalls(): void {
    const sphereGeo = new THREE.SphereGeometry(BALL_R_3D, 36, 28);
    this.ballSphereGeo = sphereGeo;
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(BALL_R_3D * 2.55, BALL_R_3D * 2.55);
    shadowGeo.rotateX(-Math.PI / 2);

    for (let id = 0; id <= 15; id += 1) {
      const tex = createBallTexture(id);
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.06,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.035,
        reflectivity: 0.95,
        envMapIntensity: 1.35,
      });
      this.ballMaterials.set(id, mat);
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);
      this.ballMeshes.set(id, mesh);
      this.ballQuats.set(id, new THREE.Quaternion());

      // Dedicated crisp contact AO shadow disc right where the ball rests on the cloth!
      const shMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const shMesh = new THREE.Mesh(shadowGeo, shMat);
      shMesh.position.y = TABLE_Y + 0.0012;
      shMesh.visible = false;
      this.scene.add(shMesh);
      this.ballShadows.set(id, shMesh);
    }
  }

  private buildCueStick(): void {
    const group = new THREE.Group();
    const addPart = (
      rFront: number,
      rBack: number,
      len: number,
      offsetFromTip: number,
      mat: THREE.Material,
    ) => {
      this.cueMaterials.push(mat);
      const geo = new THREE.CylinderGeometry(rFront, rBack, len, 20);
      geo.rotateZ(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mat);
      m.position.x = -(offsetFromTip + len * 0.5);
      m.castShadow = true;
      group.add(m);
    };

    // Blue Master chalk tip
    this.cueTipMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.88, transparent: true });
    addPart(0.0062, 0.0065, 0.012, 0, this.cueTipMat);

    // Ivory linen ferrule
    this.cueFerruleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.18,
      clearcoat: 0.6,
      transparent: true,
    });
    addPart(0.0065, 0.0068, 0.026, 0.012, this.cueFerruleMat);

    // Tapered kiln-dried maple shaft
    this.cueShaftMat = new THREE.MeshPhysicalMaterial({
      color: 0xeac994,
      roughness: 0.24,
      clearcoat: 0.45,
      transparent: true,
    });
    addPart(0.0068, 0.0108, 0.68, 0.038, this.cueShaftMat);

    // Polished steel & brass joint collar
    this.cueJointMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.18,
      metalness: 0.92,
      envMapIntensity: 1.4,
      transparent: true,
    });
    addPart(0.0108, 0.0112, 0.03, 0.718, this.cueJointMat);

    // Custom 4-point spliced ebony/maple/emerald butt + linen grip wrap!
    this.defaultCueButtTex = createCueButtTexture();
    this.cueButtMat = new THREE.MeshPhysicalMaterial({
      map: this.defaultCueButtTex,
      roughness: 0.26,
      clearcoat: 0.8,
      clearcoatRoughness: 0.14,
      transparent: true,
    });
    addPart(0.0112, 0.0156, 0.62, 0.748, this.cueButtMat);

    // Brushed brass butt cap & rubber bumper
    this.cueCapMat = new THREE.MeshStandardMaterial({
      color: 0xd4a64a,
      roughness: 0.22,
      metalness: 0.9,
      transparent: true,
    });
    addPart(0.0156, 0.016, 0.025, 1.368, this.cueCapMat);
    addPart(
      0.015,
      0.0142,
      0.022,
      1.393,
      new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.92, transparent: true }),
    );

    this.cueGroup = group;
    this.scene.add(group);
  }

  private buildAimAndOverlays(): void {
    // 3D Glowing Cylindrical Laser Tubes (crisp uniform thickness at every resolution & angle!)
    const makeBeam = (radius: number, color: number, opacity: number) => {
      const geo = new THREE.CylinderGeometry(radius, radius, 1, 10);
      geo.rotateX(Math.PI / 2); // align unit cylinder along +Z so lookAt() points straight down beam!
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    };

    this.aimCueBeam = makeBeam(0.0028, 0xf8fafc, 0.85);
    this.aimObjBeam = makeBeam(0.0031, 0x34d399, 0.92);
    this.aimObjBounceBeam = makeBeam(0.0025, 0xfde047, 0.78);
    this.aimCuePathBeams = [];
    for (let i = 0; i < 14; i += 1) {
      this.aimCuePathBeams.push(makeBeam(0.0028, 0x38bdf8, 0.9));
    }

    const arrowGeo = new THREE.ConeGeometry(0.0085, 0.026, 10);
    arrowGeo.rotateX(Math.PI / 2); // Tip aligned along +Z so lookAt() points straight forward
    this.aimCueArrowMesh = new THREE.Mesh(
      arrowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }),
    );
    this.aimCueArrowMesh.visible = false;
    this.scene.add(this.aimCueArrowMesh);

    // Translucent 3D Frosted Glass Ghost-Ball Sphere at exact contact point!
    this.ghostBallMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R_3D * 0.98, 24, 18),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        roughness: 0.1,
        metalness: 0.1,
        envMapIntensity: 1.6,
        depthWrite: false,
      }),
    );
    this.ghostBallMesh.visible = false;
    this.scene.add(this.ghostBallMesh);

    const ringGeo = new THREE.RingGeometry(BALL_R_3D * 0.86, BALL_R_3D * 1.08, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.ghostRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.ghostRing.visible = false;
    this.scene.add(this.ghostRing);

    this.ghostCrossGroup = new THREE.Group();
    const xMat = new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide });
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R_3D * 1.25, 0.006), xMat);
      bar.rotation.x = -Math.PI / 2;
      bar.rotation.z = rot;
      this.ghostCrossGroup.add(bar);
    }
    this.ghostCrossGroup.visible = false;
    this.scene.add(this.ghostCrossGroup);

    const haloGeo = new THREE.RingGeometry(BALL_R_3D * 1.16, BALL_R_3D * 1.44, 36);
    haloGeo.rotateX(-Math.PI / 2);
    this.targetHalo = new THREE.Mesh(
      haloGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.targetHalo.visible = false;
    this.scene.add(this.targetHalo);

    this.bihZoneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, PLAY_H * WORLD_SCALE - 0.02),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.bihZoneMesh.rotation.x = -Math.PI / 2;
    this.bihZoneMesh.position.y = TABLE_Y + 0.002;
    this.bihZoneMesh.visible = false;
    this.scene.add(this.bihZoneMesh);

    const bihRingGeo = new THREE.RingGeometry(BALL_R_3D * 1.25, BALL_R_3D * 1.5, 36);
    bihRingGeo.rotateX(-Math.PI / 2);
    this.bihRing = new THREE.Mesh(
      bihRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.bihRing.visible = false;
    this.scene.add(this.bihRing);

    const hintRingGeo = new THREE.RingGeometry(BALL_R_3D * 1.25, BALL_R_3D * 1.48, 36);
    hintRingGeo.rotateX(-Math.PI / 2);
    this.breakCueHintRing = new THREE.Mesh(
      hintRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.breakCueHintRing.visible = false;
    this.scene.add(this.breakCueHintRing);

    for (const p of POCKETS) {
      const pr = p.visualRadius * WORLD_SCALE;
      const g = new THREE.RingGeometry(pr * 0.94, pr * 1.15, 32);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      m.position.copy(slateToWorld(p.x, p.y, 0.006));
      m.visible = false;
      this.scene.add(m);
      this.pocketRings.push(m);
    }

    // Physical planted-stance reach arc rendered subtly behind cue ball when aiming in 3D!
    this.stanceArcGroup = new THREE.Group();
    this.stanceArcMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.stanceArcMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.stanceArcMat);
    const tickGeo = new THREE.PlaneGeometry(BALL_R_3D * 1.15, 0.0045);
    tickGeo.rotateX(-Math.PI / 2);
    this.stanceTickL = new THREE.Mesh(tickGeo, this.stanceArcMat);
    this.stanceTickR = new THREE.Mesh(tickGeo, this.stanceArcMat);
    this.stanceArcGroup.add(this.stanceArcMesh, this.stanceTickL, this.stanceTickR);
    this.updateStanceArcGeometry((24 * Math.PI) / 180);
    this.stanceArcGroup.visible = false;
    this.scene.add(this.stanceArcGroup);

    // Subtle body-alignment preview line shown while walking at the table!
    this.walkPreviewBeam = makeBeam(0.0022, 0x38bdf8, 0.42);
  }

  private updateStanceArcGeometry(halfArcRad: number): void {
    if (Math.abs(halfArcRad - this.cachedStanceHalfArc) < 0.015) return;
    this.cachedStanceHalfArc = halfArcRad;

    const newGeo = new THREE.RingGeometry(
      BALL_R_3D * 2.55,
      BALL_R_3D * 2.9,
      36,
      1,
      Math.PI - halfArcRad,
      halfArcRad * 2,
    );
    newGeo.rotateX(-Math.PI / 2);
    this.stanceArcMesh.geometry.dispose();
    this.stanceArcMesh.geometry = newGeo;

    const midR = BALL_R_3D * 2.4;
    const placeTick = (tick: THREE.Mesh, sign: number) => {
      const a = Math.PI + sign * halfArcRad;
      tick.position.set(Math.cos(a) * midR, 0.0005, -Math.sin(a) * midR);
      tick.rotation.y = a;
    };
    placeTick(this.stanceTickL, -1);
    placeTick(this.stanceTickR, 1);
  }

  private placeBeam(beam: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const dist = a.distanceTo(b);
    if (dist < 0.004) {
      beam.visible = false;
      return;
    }
    beam.visible = true;
    beam.position.copy(a).lerp(b, 0.5);
    beam.scale.set(1, 1, dist);
    beam.lookAt(b);
  }

  public renderFrame(params: {
    balls: BallState[];
    cue: Cue3DVisualState;
    overlay: Overlay3DState;
    brawl?: BrawlSessionState | null;
    jukeboxTrack?: JukeboxTrackId;
    isShooting: boolean;
    dt: number;
    timeSec: number;
  }): void {
    const { balls, cue, overlay, brawl = null, jukeboxTrack = 'off', isShooting, dt, timeSec } =
      params;

    // 1. Update all 3D pool balls, contact AO shadows & 3D rolling + english quaternions
    const activeIds = new Set<number>();
    const rotAxis = new THREE.Vector3();
    const dq = new THREE.Quaternion();

    for (const b of balls) {
      activeIds.add(b.id);
      const mesh = this.ballMeshes.get(b.id);
      const sh = this.ballShadows.get(b.id);
      if (!mesh || !sh) continue;

      if (b.pocketed) {
        mesh.visible = false;
        sh.visible = false;
        continue;
      }

      mesh.visible = true;
      const dropDepth = b.dropping ? -(b.dropProgress * b.dropProgress) * 0.14 : 0;
      const wPos = slateToWorld(b.x, b.y, BALL_R_3D + dropDepth);
      mesh.position.copy(wPos);

      // Ground ball cleanly with contact AO shadow (fades out naturally as ball drops into pocket)
      sh.visible = !b.dropping || b.dropProgress < 0.35;
      if (sh.visible) {
        sh.position.set(wPos.x, TABLE_Y + 0.0012, wPos.z);
        (sh.material as THREE.MeshBasicMaterial).opacity = b.dropping
          ? Math.max(0, (1 - b.dropProgress / 0.35) * 0.72)
          : 0.72;
      }

      const q = this.ballQuats.get(b.id)!;
      const wx = b.rollVy / BALL_R;
      const wy = b.sideSpin;
      const wz = -b.rollVx / BALL_R;
      const omega = Math.hypot(wx, wy, wz);
      if (omega > 1e-4) {
        rotAxis.set(wx / omega, wy / omega, wz / omega);
        dq.setFromAxisAngle(rotAxis, omega * dt);
        q.premultiply(dq).normalize();
      }
      mesh.quaternion.copy(q);
    }
    for (const [id, mesh] of this.ballMeshes) {
      if (!activeIds.has(id)) {
        mesh.visible = false;
        const sh = this.ballShadows.get(id);
        if (sh) sh.visible = false;
      }
    }

    // 2. Update 3D Chalk Dust Particles
    for (let i = this.chalkParticles.length - 1; i >= 0; i -= 1) {
      const p = this.chalkParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.chalkParticles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vx *= 0.92;
      p.vy -= 0.45 * dt;
      p.vz *= 0.92;
      const ratio = Math.max(0, p.life / p.maxLife);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.72;
      p.mesh.scale.setScalar(1 + (1 - ratio) * 1.45);
    }

    // 4. Update 3D Tapered Cue Stick
    const cueBall = balls.find((b) => b.id === 0);
    if (cue.visible && cue.opacity > 0.01 && cueBall && !cueBall.pocketed && !cueBall.dropping) {
      this.cueGroup.visible = true;
      const pullMeters = (BALL_R + 7 + cue.pullPower * 112 + cue.strokeOffsetPx) * WORLD_SCALE;
      const dx = Math.cos(cue.angle);
      const dz = Math.sin(cue.angle);

      const cbPos = slateToWorld(cueBall.x, cueBall.y, BALL_R_3D * 1.05);
      this.cueGroup.position.set(
        cbPos.x - dx * pullMeters,
        cbPos.y + pullMeters * 0.095,
        cbPos.z - dz * pullMeters,
      );
      this.cueGroup.rotation.order = 'YXZ';
      this.cueGroup.rotation.y = -cue.angle;
      this.cueGroup.rotation.z = -0.092;

      for (const m of this.cueMaterials) {
        m.opacity = cue.opacity;
      }
    } else {
      this.cueGroup.visible = false;
    }

    // 5. Update 3D Glowing Laser Aiming Beams & 3D Glass Ghost Ball
    const guide = cue.aimGuide;
    const showGuide =
      cue.visible &&
      guide !== null &&
      cue.aimGuideLevel !== 'none' &&
      cue.opacity > 0.2 &&
      cueBall !== undefined &&
      !cueBall.pocketed &&
      !cueBall.dropping;

    const beamY = 0.0055;
    if (showGuide && guide && cueBall) {
      const isFoul = guide.isIllegalTarget;
      const isPot = guide.aimedPocketId !== null && !isFoul;
      const mainHex = isFoul ? 0xfb7185 : isPot ? 0x34d399 : 0xf8fafc;

      (this.aimCueBeam.material as THREE.MeshBasicMaterial).color.setHex(mainHex);
      this.placeBeam(
        this.aimCueBeam,
        slateToWorld(cueBall.x, cueBall.y, beamY),
        slateToWorld(guide.impactX, guide.impactY, beamY),
      );

      this.ghostBallMesh.visible = true;
      this.ghostBallMesh.position.copy(slateToWorld(guide.impactX, guide.impactY, BALL_R_3D));
      (this.ghostBallMesh.material as THREE.MeshPhysicalMaterial).color.setHex(mainHex);

      this.ghostRing.visible = true;
      this.ghostRing.position.copy(slateToWorld(guide.impactX, guide.impactY, beamY));
      (this.ghostRing.material as THREE.MeshBasicMaterial).color.setHex(mainHex);

      this.ghostCrossGroup.visible = isFoul;
      this.ghostCrossGroup.position.copy(slateToWorld(guide.impactX, guide.impactY, beamY + 0.001));

      if (
        guide.hitType === 'ball' &&
        guide.objectStartX !== null &&
        guide.objectStartY !== null &&
        guide.objectEndX !== null &&
        guide.objectEndY !== null &&
        !isFoul
      ) {
        const maxLen = cue.aimGuideLevel === 'short' ? 125 : 620;
        const sx = guide.objectStartX;
        const sy = guide.objectStartY;
        const dx = guide.objectEndX - sx;
        const dy = guide.objectEndY - sy;
        const totalD = Math.hypot(dx, dy);
        if (totalD > 1) {
          const drawD = Math.min(totalD, maxLen);
          const ex = sx + (dx / totalD) * drawD;
          const ey = sy + (dy / totalD) * drawD;

          (this.aimObjBeam.material as THREE.MeshBasicMaterial).color.setHex(
            isPot ? 0x34d399 : 0xf8fafc,
          );
          this.placeBeam(
            this.aimObjBeam,
            slateToWorld(sx, sy, beamY),
            slateToWorld(ex, ey, beamY),
          );

          // Object ball post-rail bank bounce (Gear-Effect spin transfer off rails!)
          if (
            cue.aimGuideLevel !== 'short' &&
            guide.objectBounceEndX !== null &&
            guide.objectBounceEndY !== null &&
            drawD >= totalD - 0.5
          ) {
            (this.aimObjBounceBeam.material as THREE.MeshBasicMaterial).color.setHex(
              guide.hasSpinEffect ? 0xfde047 : 0xe2e8f0,
            );
            this.placeBeam(
              this.aimObjBounceBeam,
              slateToWorld(ex, ey, beamY),
              slateToWorld(guide.objectBounceEndX, guide.objectBounceEndY, beamY),
            );
          } else {
            this.aimObjBounceBeam.visible = false;
          }
        } else {
          this.aimObjBeam.visible = false;
          this.aimObjBounceBeam.visible = false;
        }
      } else {
        this.aimObjBeam.visible = false;
        this.aimObjBounceBeam.visible = false;
      }

      // Render curved post-contact cue path (lifted cleanly above white aim beam so Follow/Draw is NEVER hidden!)
      const cuePathY = beamY + 0.0042;
      const cuePathColor = guide.hasSpinEffect ? 0x22d3ee : 0x7dd3fc;
      const cuePathOpacity = guide.hasSpinEffect ? 0.94 : 0.72;
      const pts = !isFoul ? guide.cuePath : [];
      const segCount = Math.min(this.aimCuePathBeams.length, Math.max(0, pts.length - 1));
      for (let i = 0; i < this.aimCuePathBeams.length; i += 1) {
        const beam = this.aimCuePathBeams[i];
        if (i < segCount) {
          const mat = beam.material as THREE.MeshBasicMaterial;
          mat.color.setHex(cuePathColor);
          mat.opacity = cuePathOpacity;
          this.placeBeam(
            beam,
            slateToWorld(pts[i].x, pts[i].y, cuePathY),
            slateToWorld(pts[i + 1].x, pts[i + 1].y, cuePathY),
          );
        } else {
          beam.visible = false;
        }
      }

      if (segCount > 0) {
        const endW = slateToWorld(pts[segCount].x, pts[segCount].y, cuePathY + 0.0005);
        const prevW = slateToWorld(pts[segCount - 1].x, pts[segCount - 1].y, cuePathY + 0.0005);
        const dirW = endW.clone().sub(prevW);
        if (dirW.lengthSq() > 1e-6) {
          dirW.normalize();
          const arrowMat = this.aimCueArrowMesh.material as THREE.MeshBasicMaterial;
          arrowMat.color.setHex(cuePathColor);
          arrowMat.opacity = cuePathOpacity;
          this.aimCueArrowMesh.visible = true;
          this.aimCueArrowMesh.position.copy(endW);
          this.aimCueArrowMesh.lookAt(endW.clone().add(dirW));
        } else {
          this.aimCueArrowMesh.visible = false;
        }
      } else {
        this.aimCueArrowMesh.visible = false;
      }
    } else {
      this.aimCueBeam.visible = false;
      this.aimObjBeam.visible = false;
      this.aimObjBounceBeam.visible = false;
      for (const beam of this.aimCuePathBeams) {
        beam.visible = false;
      }
      this.aimCueArrowMesh.visible = false;
      this.ghostBallMesh.visible = false;
      this.ghostRing.visible = false;
      this.ghostCrossGroup.visible = false;
    }

    // 5b. Physical Stance Cone Arc (in Aim 3D) & Live Walk Alignment Preview Ray (in Walk 3D)
    if (cue.showStanceArc && cueBall && !cueBall.pocketed && !cueBall.dropping) {
      this.updateStanceArcGeometry(cue.stanceHalfArcRad);
      this.stanceArcGroup.visible = true;
      this.stanceArcGroup.position.copy(slateToWorld(cueBall.x, cueBall.y, 0.0035));
      this.stanceArcGroup.rotation.y = -cue.stanceCenterAngle;
      this.stanceArcMat.color.setHex(cue.atStanceLimit ? 0xf59e0b : 0x38bdf8);
      this.stanceArcMat.opacity = cue.atStanceLimit ? 0.62 : 0.3;
    } else {
      this.stanceArcGroup.visible = false;
    }

    if (
      cue.walkPreviewAngle !== null &&
      cueBall &&
      !cueBall.pocketed &&
      !cueBall.dropping &&
      !overlay.bihActive
    ) {
      const startW = slateToWorld(cueBall.x, cueBall.y, beamY);
      const endW = new THREE.Vector3(
        startW.x + Math.cos(cue.walkPreviewAngle) * 0.48,
        startW.y,
        startW.z + Math.sin(cue.walkPreviewAngle) * 0.48,
      );
      this.placeBeam(this.walkPreviewBeam, startW, endW);
    } else {
      this.walkPreviewBeam.visible = false;
    }

    // 6. Update 9-Ball Halo, Ball-in-Hand Zone & Pocket Call Rings
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 4.5);

    if (overlay.highlightTargetId !== null) {
      const tb = balls.find((b) => b.id === overlay.highlightTargetId && !b.pocketed && !b.dropping);
      if (tb) {
        this.targetHalo.visible = true;
        this.targetHalo.position.copy(slateToWorld(tb.x, tb.y, 0.0032));
        this.targetHalo.scale.setScalar(0.95 + pulse * 0.14);
      } else {
        this.targetHalo.visible = false;
      }
    } else {
      this.targetHalo.visible = false;
    }

    if (overlay.bihActive) {
      const zoneWSlate = overlay.bihBehindHeadString ? HEAD_STRING_X : PLAY_W;
      const zoneW3 = zoneWSlate * WORLD_SCALE - 0.02;
      this.bihZoneMesh.visible = true;
      this.bihZoneMesh.scale.set(zoneW3, 1, 1);
      this.bihZoneMesh.position.x = (-PLAY_W * 0.5 + zoneWSlate * 0.5) * WORLD_SCALE;

      this.bihRing.visible = true;
      this.bihRing.position.copy(slateToWorld(overlay.bihPreviewX, overlay.bihPreviewY, 0.004));
      (this.bihRing.material as THREE.MeshBasicMaterial).color.setHex(
        overlay.bihValid ? 0x34d399 : 0xfb7185,
      );
      this.breakCueHintRing.visible = false;
    } else {
      this.bihZoneMesh.visible = false;
      this.bihRing.visible = false;
      if (overlay.breakMoveHint && cueBall && !cueBall.pocketed) {
        this.breakCueHintRing.visible = true;
        this.breakCueHintRing.position.copy(slateToWorld(cueBall.x, cueBall.y, 0.0035));
        this.breakCueHintRing.scale.setScalar(0.96 + pulse * 0.12);
      } else {
        this.breakCueHintRing.visible = false;
      }
    }

    const aimedPotId = showGuide && guide && !guide.isIllegalTarget ? guide.aimedPocketId : null;
    for (let i = 0; i < this.pocketRings.length; i += 1) {
      const ring = this.pocketRings[i];
      const isCalled = overlay.calledPocketId === i;
      const isAimedPot = aimedPotId === i;
      const show = isCalled || isAimedPot || overlay.showPocketCallPrompt;
      ring.visible = show;
      if (show) {
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.color.setHex(isCalled ? 0xfacc15 : isAimedPot ? 0x34d399 : 0xf8fafc);
        mat.opacity = isCalled || isAimedPot ? 0.72 + pulse * 0.25 : 0.25 + pulse * 0.2;
      }
    }

    // 6b. Sync 3D Bar Brawl Fighters & Living Lounge (Bartender, Patrons & Vintage Jukebox)!
    this.brawlVisuals.sync(brawl, this.camRig.walkBobPhase, dt, timeSec);
    this.loungeLife.update({
      timeSec,
      dt,
      playerX: this.camRig.walkPos.x,
      playerZ: this.camRig.walkPos.z,
      trackId: jukeboxTrack,
      isBrawling: brawl !== null,
    });

    // 7. Smooth Cinematic 3D Camera + Micro Impact Shake
    this.updateCamera(cueBall, cue.angle, isShooting, dt);

    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(
    cueBall: BallState | undefined,
    aimAngle: number,
    isShooting: boolean,
    dt: number,
  ): void {
    const rig = this.camRig;
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (rig.mode === 'top') {
      desiredPos.set(0, 3.05, 0.01);
      desiredLook.set(0, TABLE_Y, 0);
    } else if (rig.mode === 'walk') {
      desiredPos.copy(rig.walkPos);
      const fwdX = -Math.sin(rig.walkYaw) * Math.cos(rig.walkPitch);
      const fwdY = Math.sin(rig.walkPitch);
      const fwdZ = -Math.cos(rig.walkYaw) * Math.cos(rig.walkPitch);
      desiredLook.set(
        desiredPos.x + fwdX * 2.0,
        desiredPos.y + fwdY * 2.0,
        desiredPos.z + fwdZ * 2.0,
      );
    } else {
      const cb =
        cueBall && !cueBall.pocketed
          ? slateToWorld(cueBall.x, cueBall.y, BALL_R_3D)
          : new THREE.Vector3(0, TABLE_Y, 0);
      const dx = Math.cos(aimAngle);
      const dz = Math.sin(aimAngle);

      const shotLift = isShooting ? 0.44 : 0;
      const distBack = 0.92 + rig.aimHeight * 0.55 + (isShooting ? 0.35 : 0);
      const camY = TABLE_Y + 0.22 + rig.aimHeight * 0.56 + shotLift;

      desiredPos.set(cb.x - dx * distBack, camY, cb.z - dz * distBack);
      desiredPos.x = Math.max(-4.8, Math.min(4.8, desiredPos.x));
      desiredPos.z = Math.max(-3.8, Math.min(3.8, desiredPos.z));

      const lookAhead = isShooting ? 0.72 : 0.95;
      desiredLook.set(cb.x + dx * lookAhead, TABLE_Y + 0.01, cb.z + dz * lookAhead);
    }

    if (!rig.initialized) {
      rig.currentPos.copy(desiredPos);
      rig.currentLook.copy(desiredLook);
      rig.initialized = true;
    } else {
      let lerpRate = rig.mode === 'walk' ? 16 : 9.5;
      if (rig.mode === 'walk' && this.shotStandBlend > 0) {
        this.shotStandBlend = Math.max(0, this.shotStandBlend - dt);
        const t = 1 - this.shotStandBlend / 0.72;
        lerpRate = 5.8 + t * (16 - 5.8);
      }
      const factor = 1 - Math.exp(-lerpRate * dt);
      rig.currentPos.lerp(desiredPos, factor);
      rig.currentLook.lerp(desiredLook, factor);
    }

    this.camera.position.copy(rig.currentPos);

    // Subtle tactile camera punch on high-power breaks
    if (this.shakeStrength > 0.0004) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeStrength;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeStrength;
      this.shakeStrength *= Math.exp(-14 * dt);
    } else {
      this.shakeStrength = 0;
    }

    this.camera.lookAt(rig.currentLook);
  }

  public dispose(): void {
    this.brawlVisuals.dispose();
    this.envRenderTarget?.dispose();
    this.renderer.dispose();
  }
}
