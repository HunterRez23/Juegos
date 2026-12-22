import {
  BoostPadInstance,
  BuiltTrack,
  SceneryProp,
  SurfaceQuery,
  TrackDefinition,
  TrackSample,
  Vec2,
} from './types';

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Evaluates one segment of a centripetal Catmull-Rom spline (alpha = 0.5),
 * guaranteeing zero cusps or self-loops on tight corners.
 */
function evalCentripetalCatmullRom(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  u: number,
): Vec2 {
  const alpha = 0.5;
  const t0 = 0;
  const t1 = t0 + Math.max(0.001, Math.pow(dist(p0, p1), alpha));
  const t2 = t1 + Math.max(0.001, Math.pow(dist(p1, p2), alpha));
  const t3 = t2 + Math.max(0.001, Math.pow(dist(p2, p3), alpha));

  const t = t1 + (t2 - t1) * u;

  const lerpPt = (a: Vec2, b: Vec2, ta: number, tb: number): Vec2 => {
    const w = (t - ta) / (tb - ta);
    return {
      x: a.x + (b.x - a.x) * w,
      y: a.y + (b.y - a.y) * w,
    };
  };

  const a1 = lerpPt(p0, p1, t0, t1);
  const a2 = lerpPt(p1, p2, t1, t2);
  const a3 = lerpPt(p2, p3, t2, t3);

  const b1 = lerpPt(a1, a2, t0, t2);
  const b2 = lerpPt(a2, a3, t1, t3);

  return lerpPt(b1, b2, t1, t2);
}

function deterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashId(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Samples a closed spline densely, resamples at uniform arc length (~26px),
 * computes tangents, normals, curvatures, apex curbs, AI racing line, boost pads,
 * spatial lookup buckets, and collision-free scenery props.
 */
export function buildTrack(def: TrackDefinition): BuiltTrack {
  const pts = def.controlPoints;
  const n = pts.length;
  const dense: Vec2[] = [];
  const subSteps = 26;

  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < subSteps; s += 1) {
      dense.push(evalCentripetalCatmullRom(p0, p1, p2, p3, s / subSteps));
    }
  }

  // Compute cumulative arc length of dense polyline
  const cum: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i <= dense.length; i += 1) {
    const prev = dense[i - 1];
    const curr = dense[i % dense.length];
    totalLength += dist(prev, curr);
    cum.push(totalLength);
  }

  // Resample uniformly every ~32px for smooth grand circuits
  const sampleCount = Math.max(240, Math.round(totalLength / 32));
  const stepDist = totalLength / sampleCount;
  const uniformPts: Vec2[] = [];

  let denseIdx = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const target = i * stepDist;
    while (denseIdx < dense.length - 1 && cum[denseIdx + 1] < target) {
      denseIdx += 1;
    }
    const segStart = cum[denseIdx];
    const segLen = Math.max(0.0001, cum[denseIdx + 1] - segStart);
    const frac = Math.min(1, Math.max(0, (target - segStart) / segLen));
    const a = dense[denseIdx];
    const b = dense[(denseIdx + 1) % dense.length];
    uniformPts.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }

  const samples: TrackSample[] = [];
  const rawCurvature: number[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const prev = uniformPts[(i - 1 + sampleCount) % sampleCount];
    const curr = uniformPts[i];
    const next = uniformPts[(i + 1) % sampleCount];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(0.0001, Math.hypot(dx, dy));
    const tx = dx / len;
    const ty = dy / len;
    // Right-hand normal in screen coordinates (x right, y down)
    const nx = -ty;
    const ny = tx;

    // Signed curvature from angle turn across +-2 samples
    const prev2 = uniformPts[(i - 2 + sampleCount) % sampleCount];
    const next2 = uniformPts[(i + 2) % sampleCount];
    const v1x = curr.x - prev2.x;
    const v1y = curr.y - prev2.y;
    const v2x = next2.x - curr.x;
    const v2y = next2.y - curr.y;
    const a1 = Math.atan2(v1y, v1x);
    const a2 = Math.atan2(v2y, v2x);
    let dAngle = a2 - a1;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    const curvature = dAngle / (stepDist * 2);
    rawCurvature.push(curvature);

    samples.push({
      index: i,
      x: curr.x,
      y: curr.y,
      tx,
      ty,
      nx,
      ny,
      halfWidth: def.halfWidth,
      curvature,
      cumDist: i * stepDist,
      progress: i / sampleCount,
      racingOffset: 0,
      hasLeftCurb: false,
      hasRightCurb: false,
    });
  }

  // Smooth curvature & compute apex curbs + AI optimal racing line (hugs inside of bends)
  for (let i = 0; i < sampleCount; i += 1) {
    let avgCurv = 0;
    const window = 4;
    for (let k = -window; k <= window; k += 1) {
      avgCurv += rawCurvature[(i + k + sampleCount) % sampleCount];
    }
    avgCurv /= window * 2 + 1;
    samples[i].curvature = avgCurv;

    // Positive curvature = turning right (clockwise in Y-down) -> inside is +normal (right)
    const curbThreshold = 0.00145;
    samples[i].hasRightCurb = avgCurv > curbThreshold;
    samples[i].hasLeftCurb = avgCurv < -curbThreshold;

    // AI hugs apex cleanly without clipping offroad
    const apexTarget = Math.max(-1, Math.min(1, avgCurv * 230)) * (def.halfWidth * 0.56);
    samples[i].racingOffset = apexTarget;
  }

  // Compute world bounds with generous scenery margin
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y);
    maxY = Math.max(maxY, s.y);
  }
  const margin = def.halfWidth + def.runoffWidth + 320;
  minX -= margin;
  maxX += margin;
  minY -= margin;
  maxY += margin;

  // Spatial bucket index for O(1) track surface queries
  const spatialCellSize = 220;
  const spatialBuckets = new Map<string, number[]>();
  const bucketPad = Math.ceil((def.halfWidth + def.runoffWidth + 80) / spatialCellSize);

  for (const s of samples) {
    const gx = Math.floor(s.x / spatialCellSize);
    const gy = Math.floor(s.y / spatialCellSize);
    for (let dx = -bucketPad; dx <= bucketPad; dx += 1) {
      for (let dy = -bucketPad; dy <= bucketPad; dy += 1) {
        const key = `${gx + dx}:${gy + dy}`;
        let list = spatialBuckets.get(key);
        if (!list) {
          list = [];
          spatialBuckets.set(key, list);
        }
        list.push(s.index);
      }
    }
  }

  // Place boost pads
  const boostPads: BoostPadInstance[] = def.boostPads.map((bp) => {
    const idx = Math.floor(((bp.progress % 1) + 1) % 1 * sampleCount) % sampleCount;
    const s = samples[idx];
    const lat = bp.offsetRatio * s.halfWidth;
    return {
      x: s.x + s.nx * lat,
      y: s.y + s.ny * lat,
      angle: Math.atan2(s.ty, s.tx),
      length: 92,
      width: 44,
      sampleIndex: idx,
    };
  });

  const built: BuiltTrack = {
    def,
    samples,
    totalLength,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    boostPads,
    props: [],
    spatialCellSize,
    spatialBuckets,
  };

  // Generate scenery props safely outside the barrier corridor
  const rng = deterministicRng(hashId(def.id) ^ 0x9e3779b9);
  const props: SceneryProp[] = [];
  const minClearance = def.halfWidth + def.runoffWidth + 68;

  // Add grandstands & pit garages along start/finish straight on both sides if clear
  for (const sampleOff of [0, 12]) {
    const refSample = samples[sampleOff % sampleCount];
    for (const side of [-1, 1]) {
      const gx = refSample.x + refSample.nx * side * (def.halfWidth + def.runoffWidth + 110);
      const gy = refSample.y + refSample.ny * side * (def.halfWidth + def.runoffWidth + 110);
      const q = queryTrackSurface(built, gx, gy);
      if (q.distance > minClearance + 25) {
        const overlapsExisting = props.some((p) => Math.hypot(p.x - gx, p.y - gy) < 260);
        if (!overlapsExisting) {
          props.push({
            x: gx,
            y: gy,
            radius: 105,
            rotation: Math.atan2(refSample.ty, refSample.tx) + (side > 0 ? Math.PI : 0),
            variant: side > 0 ? 0 : 1,
            kind: 'grandstand',
          });
        }
      }
    }
  }

  // Add roadside floodlights on Neon Harbor & perimeter trees/rocks elsewhere
  if (def.theme.isNight) {
    for (let i = 0; i < sampleCount; i += 14) {
      const s = samples[i];
      const side = (i / 14) % 2 === 0 ? 1 : -1;
      const lx = s.x + s.nx * side * (def.halfWidth + def.runoffWidth + 32);
      const ly = s.y + s.ny * side * (def.halfWidth + def.runoffWidth + 32);
      const q = queryTrackSurface(built, lx, ly);
      if (q.distance >= def.halfWidth + def.runoffWidth + 18) {
        props.push({
          x: lx,
          y: ly,
          radius: 18,
          rotation: Math.atan2(s.ny * -side, s.nx * -side),
          variant: i % 3,
          kind: 'light',
        });
      }
    }
  }

  // Scatter abundant natural props around the expanded grand circuit
  const targetProps = def.theme.isNight ? 95 : 230;
  for (let attempt = 0; attempt < targetProps * 7 && props.length < targetProps; attempt += 1) {
    const px = minX + 80 + rng() * (maxX - minX - 160);
    const py = minY + 80 + rng() * (maxY - minY - 160);
    const q = queryTrackSurface(built, px, py);
    if (q.distance < minClearance || q.distance > minClearance + 780) {
      continue;
    }
    const radius = 26 + rng() * 30;
    const tooClose = props.some((p) => Math.hypot(p.x - px, p.y - py) < p.radius + radius + 18);
    if (tooClose) continue;

    props.push({
      x: px,
      y: py,
      radius,
      rotation: rng() * Math.PI * 2,
      variant: Math.floor(rng() * 3),
      kind: def.theme.propType === 'canyon' && rng() < 0.55 ? 'rock' : 'tree',
    });
  }

  built.props = props;
  return built;
}

/**
 * Constant-time spatial query returning nearest spline sample, signed lateral offset,
 * surface classification (asphalt, curb, offroad, wall), and wall slide normal.
 */
export function queryTrackSurface(track: BuiltTrack, x: number, y: number): SurfaceQuery {
  const gx = Math.floor(x / track.spatialCellSize);
  const gy = Math.floor(y / track.spatialCellSize);
  const bucket = track.spatialBuckets.get(`${gx}:${gy}`);

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (bucket && bucket.length > 0) {
    for (let i = 0; i < bucket.length; i += 1) {
      const idx = bucket[i];
      const s = track.samples[idx];
      const dx = x - s.x;
      const dy = y - s.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  } else {
    // Fallback global scan if far away from track corridor
    for (let i = 0; i < track.samples.length; i += 1) {
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const sample = track.samples[bestIdx];
  const dx = x - sample.x;
  const dy = y - sample.y;
  const signedOffset = dx * sample.nx + dy * sample.ny;
  const distance = Math.sqrt(bestDistSq);
  const absOff = Math.abs(signedOffset);

  const hw = sample.halfWidth;
  const curbWidth = 18;
  const wallLimit = hw + track.def.runoffWidth;

  let surface: SurfaceQuery['surface'] = 'asphalt';
  let wallPenetration = 0;
  let wallNormalX = 0;
  let wallNormalY = 0;

  if (absOff <= hw - 3) {
    surface = 'asphalt';
  } else if (
    absOff <= hw + curbWidth &&
    ((signedOffset > 0 && sample.hasRightCurb) || (signedOffset < 0 && sample.hasLeftCurb))
  ) {
    surface = 'curb';
  } else if (absOff < wallLimit) {
    surface = 'offroad';
  } else {
    surface = 'wall';
    wallPenetration = absOff - wallLimit;
    const sign = signedOffset >= 0 ? -1 : 1;
    wallNormalX = sample.nx * sign;
    wallNormalY = sample.ny * sign;
  }

  return {
    surface,
    sample,
    signedOffset,
    distance,
    wallPenetration,
    wallNormalX,
    wallNormalY,
  };
}
