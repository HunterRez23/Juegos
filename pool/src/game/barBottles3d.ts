import * as THREE from 'three';
import { createBottleLabelTexture } from './ballTextures3d';

export type BottleStyleKind = 'whiskey' | 'wine' | 'tequila' | 'beer' | 'decanter';

export interface BottleSpec {
  style: BottleStyleKind;
  glassHex: number;
  liquidHex: number;
  foilHex: number;
  capHex: number;
  labelIdx: number;
  fillRatio?: number;
}

/**
 * Shared sculpted LatheGeometry glass bottle & foamy pint builder:
 * Reuses smooth 22-segment glass profiles, translucent liquid cores, foil neck capsules,
 * cork/crown caps, and crisp vintage spirit labels across all 42+ bar bottles & brawl props!
 */
export class BarBottleLibrary {
  private readonly outerGeos: Record<BottleStyleKind, THREE.LatheGeometry>;
  private readonly liquidGeos: Record<BottleStyleKind, THREE.LatheGeometry>;
  private readonly labelGeos: Record<BottleStyleKind, THREE.CylinderGeometry>;
  private readonly labelY: Record<BottleStyleKind, number>;
  private readonly foilGeos: Record<BottleStyleKind, THREE.CylinderGeometry>;
  private readonly foilY: Record<BottleStyleKind, number>;
  private readonly capY: Record<BottleStyleKind, number>;
  private readonly labelMats: THREE.MeshStandardMaterial[];

  constructor() {
    const lathe = (pts: [number, number][]) =>
      new THREE.LatheGeometry(
        pts.map(([r, y]) => new THREE.Vector2(r, y)),
        22,
      );

    // 1. Broad-shouldered Kentucky Bourbon / Whiskey Bottle
    this.outerGeos = {
      whiskey: lathe([
        [0.0, 0.0],
        [0.044, 0.0],
        [0.046, 0.018],
        [0.045, 0.145],
        [0.042, 0.168],
        [0.025, 0.192],
        [0.016, 0.205],
        [0.015, 0.255],
        [0.0185, 0.264],
        [0.014, 0.268],
      ]),
      // 2. Tall Bordeaux Wine / Reserve Spirit Bottle
      wine: lathe([
        [0.0, 0.0],
        [0.036, 0.0],
        [0.038, 0.015],
        [0.038, 0.185],
        [0.034, 0.215],
        [0.019, 0.245],
        [0.014, 0.265],
        [0.0135, 0.315],
        [0.0165, 0.324],
        [0.013, 0.328],
      ]),
      // 3. Rounded Teardrop Agave Tequila / Craft Gin Bottle
      tequila: lathe([
        [0.0, 0.0],
        [0.041, 0.0],
        [0.047, 0.045],
        [0.048, 0.115],
        [0.042, 0.165],
        [0.022, 0.205],
        [0.0155, 0.228],
        [0.015, 0.274],
        [0.019, 0.282],
        [0.014, 0.286],
      ]),
      // 4. Classic Long-Neck Craft Beer Bottle
      beer: lathe([
        [0.0, 0.0],
        [0.032, 0.0],
        [0.0335, 0.014],
        [0.0335, 0.125],
        [0.029, 0.155],
        [0.0165, 0.192],
        [0.0125, 0.238],
        [0.015, 0.246],
        [0.012, 0.25],
      ]),
      // 5. Heavy Faceted Crystal Decanter
      decanter: lathe([
        [0.0, 0.0],
        [0.048, 0.0],
        [0.052, 0.024],
        [0.05, 0.132],
        [0.038, 0.162],
        [0.018, 0.184],
        [0.017, 0.218],
        [0.022, 0.226],
        [0.016, 0.23],
      ]),
    };

    // Inner spirit liquid volumes sitting slightly inside the thick glass wall!
    this.liquidGeos = {
      whiskey: lathe([
        [0.0, 0.014],
        [0.039, 0.014],
        [0.04, 0.132],
        [0.036, 0.145],
        [0.0, 0.145],
      ]),
      wine: lathe([
        [0.0, 0.012],
        [0.033, 0.012],
        [0.033, 0.185],
        [0.028, 0.205],
        [0.0, 0.205],
      ]),
      tequila: lathe([
        [0.0, 0.014],
        [0.038, 0.014],
        [0.043, 0.055],
        [0.043, 0.118],
        [0.037, 0.15],
        [0.0, 0.15],
      ]),
      beer: lathe([
        [0.0, 0.01],
        [0.029, 0.01],
        [0.029, 0.122],
        [0.024, 0.148],
        [0.0, 0.148],
      ]),
      decanter: lathe([
        [0.0, 0.018],
        [0.044, 0.018],
        [0.044, 0.115],
        [0.038, 0.125],
        [0.0, 0.125],
      ]),
    };

    // Curved front parchment/foil bottle labels hugging each silhouette cleanly
    const labelArc = Math.PI * 1.15;
    this.labelGeos = {
      whiskey: new THREE.CylinderGeometry(0.0468, 0.0468, 0.088, 16, 1, true, -labelArc * 0.5, labelArc),
      wine: new THREE.CylinderGeometry(0.0392, 0.0392, 0.105, 16, 1, true, -labelArc * 0.5, labelArc),
      tequila: new THREE.CylinderGeometry(0.0488, 0.0488, 0.072, 16, 1, true, -labelArc * 0.5, labelArc),
      beer: new THREE.CylinderGeometry(0.0346, 0.0346, 0.076, 16, 1, true, -labelArc * 0.5, labelArc),
      decanter: new THREE.CylinderGeometry(0.0522, 0.0522, 0.068, 16, 1, true, -labelArc * 0.5, labelArc),
    };
    this.labelY = { whiskey: 0.084, wine: 0.112, tequila: 0.088, beer: 0.072, decanter: 0.078 };

    // Metallic neck foil capsules
    this.foilGeos = {
      whiskey: new THREE.CylinderGeometry(0.0172, 0.0168, 0.042, 14),
      wine: new THREE.CylinderGeometry(0.0155, 0.0152, 0.056, 14),
      tequila: new THREE.CylinderGeometry(0.017, 0.0165, 0.04, 14),
      beer: new THREE.CylinderGeometry(0.014, 0.0158, 0.036, 14),
      decanter: new THREE.CylinderGeometry(0.019, 0.0185, 0.024, 14),
    };
    this.foilY = { whiskey: 0.246, wine: 0.3, tequila: 0.264, beer: 0.228, decanter: 0.215 };
    this.capY = { whiskey: 0.275, wine: 0.33, tequila: 0.294, beer: 0.252, decanter: 0.246 };

    const labelSpecs = [
      { brand: 'OLD OAK', sub: 'KENTUCKY BOURBON', bgHex: '#f6ebd6', borderHex: '#854d0e', textHex: '#23160c', accentHex: '#b45309' },
      { brand: 'HIGHLAND', sub: '18 YR SINGLE MALT', bgHex: '#18181b', borderHex: '#d4a64a', textHex: '#fef3c7', accentHex: '#eab308' },
      { brand: 'RESERVA', sub: 'ANEJO TEQUILA', bgHex: '#faf4e6', borderHex: '#991b1b', textHex: '#29150e', accentHex: '#b91c1c' },
      { brand: 'CHATEAU', sub: 'GRAND RESERVE', bgHex: '#f5efe2', borderHex: '#14532d', textHex: '#14261a', accentHex: '#15803d' },
      { brand: 'VELVET', sub: 'LONDON DRY GIN', bgHex: '#0f172a', borderHex: '#38bdf8', textHex: '#f1f5f9', accentHex: '#38bdf8' },
      { brand: 'BREAKPOINT', sub: 'CRAFT AMBER IPA', bgHex: '#fef3c7', borderHex: '#92400e', textHex: '#1c1917', accentHex: '#d97706' },
    ];

    this.labelMats = labelSpecs.map(
      (spec) =>
        new THREE.MeshStandardMaterial({
          map: createBottleLabelTexture(spec),
          roughness: 0.58,
          metalness: 0.08,
        }),
    );
  }

  public createBottle(spec: BottleSpec): THREE.Group {
    const g = new THREE.Group();
    const { style } = spec;

    // 1. Rich glowing inner spirit liquid (shows through translucent glass!)
    const liquidMat = new THREE.MeshPhysicalMaterial({
      color: spec.liquidHex,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      emissive: spec.liquidHex,
      emissiveIntensity: 0.08,
    });
    const liquid = new THREE.Mesh(this.liquidGeos[style], liquidMat);
    if (spec.fillRatio && spec.fillRatio < 1) {
      liquid.scale.y = Math.max(0.35, spec.fillRatio);
    }
    g.add(liquid);

    // 2. Sculpted glossy outer glass shell with crisp specular highlights!
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: spec.glassHex,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.035,
      transparent: true,
      opacity: 0.62,
      reflectivity: 1.0,
      envMapIntensity: 1.85,
    });
    const glass = new THREE.Mesh(this.outerGeos[style], glassMat);
    g.add(glass);

    // 3. Vintage wrapped spirit label facing forward (+Z)
    const label = new THREE.Mesh(
      this.labelGeos[style],
      this.labelMats[spec.labelIdx % this.labelMats.length],
    );
    label.position.y = this.labelY[style];
    g.add(label);

    // 4. Metallic neck foil sleeve + stopper/cork/crown cap
    const foilMat = new THREE.MeshStandardMaterial({
      color: spec.foilHex,
      metalness: 0.82,
      roughness: 0.24,
    });
    const foil = new THREE.Mesh(this.foilGeos[style], foilMat);
    foil.position.y = this.foilY[style];
    g.add(foil);

    if (style === 'decanter') {
      // Crystal sphere stopper
      const stopper = new THREE.Mesh(
        new THREE.SphereGeometry(0.02, 12, 10),
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.04,
          clearcoat: 1,
          transparent: true,
          opacity: 0.85,
          envMapIntensity: 2.0,
        }),
      );
      stopper.position.y = this.capY[style];
      g.add(stopper);
    } else if (style === 'beer') {
      // Crimped metallic crown cap
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0155, 0.016, 0.009, 14),
        new THREE.MeshStandardMaterial({ color: spec.capHex, metalness: 0.88, roughness: 0.22 }),
      );
      cap.position.y = this.capY[style];
      g.add(cap);
    } else {
      // Wooden bar-top cork stopper
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.019, 0.017, 0.02, 14),
        new THREE.MeshStandardMaterial({ color: spec.capHex, roughness: 0.48, metalness: 0.08 }),
      );
      cap.position.y = this.capY[style];
      g.add(cap);
    }

    return g;
  }

  /**
   * Sculpted craft pub pint glass with rich amber beer, frothy cream foam head & walnut coaster!
   */
  public createFoamyPint(): THREE.Group {
    const g = new THREE.Group();
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.004, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.8 }),
    );
    coaster.position.y = 0.002;

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.028, 0.145, 16, 1, true),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.06,
        clearcoat: 1,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        envMapIntensity: 1.8,
      }),
    );
    glass.position.y = 0.076;

    const beer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0355, 0.0255, 0.106, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.14,
        clearcoat: 0.9,
        emissive: 0xb45309,
        emissiveIntensity: 0.14,
      }),
    );
    beer.position.y = 0.058;

    const foam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.037, 0.0355, 0.024, 16),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.88 }),
    );
    foam.position.y = 0.123;

    g.add(coaster, glass, beer, foam);
    return g;
  }
}
