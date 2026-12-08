import type { OrganId } from '@shared/types';
import {
  clamp,
  lerp,
  type Vec3,
  vec3Add,
  vec3Cross,
  vec3Dot,
  vec3Length,
  vec3Normalize,
  vec3Scale,
  vec3Sub,
} from './math3d';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
  /**
   * Optional per-vertex anatomical surface metadata (4 floats per vertex):
   * [cavityAO (0..1), subTint (-1..1), motionWeight (0..1), flowCoord (0..1)]
   */
  detail?: Float32Array;
}

export interface LineGeometryData {
  positions: Float32Array;
}

export interface BoundingSphere {
  center: Vec3;
  radius: number;
}

export interface CameraFocusPreset {
  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;
}

export interface OrganMeshSpec {
  id: OrganId;
  mesh: MeshData;
  center: Vec3;
  pickSpheres: BoundingSphere[];
  focusPreset: CameraFocusPreset;
  isShellOverlay?: boolean;
}

export interface AnatomySceneGeometry {
  torsoShell: MeshData;
  referenceLines: LineGeometryData;
  organs: Record<OrganId, OrganMeshSpec>;
}

// ---------------------------------------------------------------------------
// Core Procedural Mesh, Spline & Smooth Surface Utilities
// ---------------------------------------------------------------------------

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

function computeSmoothNormals(positions: Float32Array, indices: Uint16Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
    const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2];
    const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;

    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;
    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;
    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }

  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-7) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }
  return normals;
}

/**
 * Welds normal vectors along the periodic UV seam (col 0 and col `cols`) and
 * optionally averages degenerate north/south sphere poles to eliminate shading seams.
 */
function weldGridNormals(
  normals: Float32Array,
  rows: number,
  cols: number,
  weldPoles: boolean,
): void {
  const stride = cols + 1;
  for (let r = 0; r <= rows; r++) {
    const a = (r * stride) * 3;
    const b = (r * stride + cols) * 3;
    const nx = normals[a] + normals[b];
    const ny = normals[a + 1] + normals[b + 1];
    const nz = normals[a + 2] + normals[b + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-7) {
      normals[a] = normals[b] = nx / len;
      normals[a + 1] = normals[b + 1] = ny / len;
      normals[a + 2] = normals[b + 2] = nz / len;
    }
  }

  if (weldPoles) {
    for (const poleRow of [0, rows]) {
      let sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < cols; c++) {
        const idx = (poleRow * stride + c) * 3;
        sx += normals[idx];
        sy += normals[idx + 1];
        sz += normals[idx + 2];
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-7) {
        sx /= len;
        sy /= len;
        sz /= len;
        for (let c = 0; c <= cols; c++) {
          const idx = (poleRow * stride + c) * 3;
          normals[idx] = sx;
          normals[idx + 1] = sy;
          normals[idx + 2] = sz;
        }
      }
    }
  }
}

export function mergeMeshes(meshes: MeshData[]): MeshData {
  let totalVerts = 0;
  let totalIndices = 0;
  let hasAnyDetail = false;
  for (const m of meshes) {
    totalVerts += m.positions.length / 3;
    totalIndices += m.indices.length;
    if (m.detail) hasAnyDetail = true;
  }

  if (totalVerts > 65535) {
    throw new Error(`Merged mesh vertex count ${totalVerts} exceeds Uint16 limit (65535)`);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIndices);
  const detail = hasAnyDetail ? new Float32Array(totalVerts * 4) : undefined;

  let vertOffset = 0;
  let idxOffset = 0;
  for (const m of meshes) {
    const vCount = m.positions.length / 3;
    positions.set(m.positions, vertOffset * 3);
    normals.set(m.normals, vertOffset * 3);
    if (detail) {
      if (m.detail) {
        detail.set(m.detail, vertOffset * 4);
      } else {
        for (let v = 0; v < vCount; v++) {
          const o = (vertOffset + v) * 4;
          detail[o] = 0.55;
          detail[o + 1] = 0.0;
          detail[o + 2] = 1.0;
          detail[o + 3] = 0.5;
        }
      }
    }
    for (let i = 0; i < m.indices.length; i++) {
      indices[idxOffset + i] = m.indices[i] + vertOffset;
    }
    vertOffset += vCount;
    idxOffset += m.indices.length;
  }

  return detail ? { positions, normals, indices, detail } : { positions, normals, indices };
}

type DetailVec4 = [number, number, number, number];

interface DeformedVertex {
  pos: Vec3;
  detail?: DetailVec4;
}

function createSculptedSphere(
  latSegments: number,
  lonSegments: number,
  deform: (nx: number, ny: number, nz: number, theta: number, phi: number) => DeformedVertex,
): MeshData {
  const vertCount = (latSegments + 1) * (lonSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const detail = new Float32Array(vertCount * 4);
  const idxList: number[] = [];

  let vIdx = 0;
  for (let lat = 0; lat <= latSegments; lat++) {
    const theta = (lat * Math.PI) / latSegments;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let lon = 0; lon <= lonSegments; lon++) {
      const phi = (lon * 2 * Math.PI) / lonSegments;
      const nx = sinT * Math.cos(phi);
      const ny = cosT;
      const nz = sinT * Math.sin(phi);
      const out = deform(nx, ny, nz, theta, phi);
      positions[vIdx * 3] = out.pos[0];
      positions[vIdx * 3 + 1] = out.pos[1];
      positions[vIdx * 3 + 2] = out.pos[2];

      const d = out.detail ?? [0.55, 0.0, 1.0, 0.5];
      detail[vIdx * 4] = d[0];
      detail[vIdx * 4 + 1] = d[1];
      detail[vIdx * 4 + 2] = d[2];
      detail[vIdx * 4 + 3] = d[3];
      vIdx++;
    }
  }

  const stride = lonSegments + 1;
  for (let lat = 0; lat < latSegments; lat++) {
    for (let lon = 0; lon < lonSegments; lon++) {
      const a = lat * stride + lon;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idxList.push(a, d, b);
      idxList.push(d, c, b);
    }
  }

  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  weldGridNormals(normals, latSegments, lonSegments, true);
  return { positions, normals, indices, detail };
}

/**
 * Evaluates a centripetal-like Catmull-Rom spline with clamped endpoint tangents
 * for silky organic vessel and airway paths.
 */
function sampleCatmullRomCurve(
  controlPoints: Vec3[],
  controlRadii: number[],
  samplesPerSegment = 6,
): { points: Vec3[]; radii: number[]; tValues: number[] } {
  const n = controlPoints.length;
  if (n < 2) {
    return { points: [...controlPoints], radii: [...controlRadii], tValues: [0] };
  }

  const points: Vec3[] = [];
  const radii: number[] = [];
  const tValues: number[] = [];
  const totalSegs = n - 1;

  for (let seg = 0; seg < totalSegs; seg++) {
    const p0 = controlPoints[Math.max(0, seg - 1)];
    const p1 = controlPoints[seg];
    const p2 = controlPoints[seg + 1];
    const p3 = controlPoints[Math.min(n - 1, seg + 2)];

    const r0 = controlRadii[Math.max(0, seg - 1)];
    const r1 = controlRadii[seg];
    const r2 = controlRadii[seg + 1];
    const r3 = controlRadii[Math.min(n - 1, seg + 2)];

    const steps = seg === totalSegs - 1 ? samplesPerSegment + 1 : samplesPerSegment;
    for (let s = 0; s < steps; s++) {
      const u = s / samplesPerSegment;
      const u2 = u * u;
      const u3 = u2 * u;

      const evalCR = (v0: number, v1: number, v2: number, v3: number) =>
        0.5 *
        (2 * v1 +
          (-v0 + v2) * u +
          (2 * v0 - 5 * v1 + 4 * v2 - v3) * u2 +
          (-v0 + 3 * v1 - 3 * v2 + v3) * u3);

      points.push([
        evalCR(p0[0], p1[0], p2[0], p3[0]),
        evalCR(p0[1], p1[1], p2[1], p3[1]),
        evalCR(p0[2], p1[2], p2[2], p3[2]),
      ]);
      radii.push(Math.max(0.002, evalCR(r0, r1, r2, r3)));
      tValues.push((seg + u) / totalSegs);
    }
  }

  return { points, radii, tValues };
}

function rotateVectorAroundAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dot = vec3Dot(axis, v);
  const cross = vec3Cross(axis, v);
  return [
    v[0] * c + cross[0] * s + axis[0] * dot * (1 - c),
    v[1] * c + cross[1] * s + axis[1] * dot * (1 - c),
    v[2] * c + cross[2] * s + axis[2] * dot * (1 - c),
  ];
}

interface SmoothTubeOptions {
  radialSegments?: number;
  samplesPerSegment?: number;
  subTint?: number;
  motionStart?: number;
  motionEnd?: number;
  flowStart?: number;
  flowEnd?: number;
  capStart?: boolean;
  capEnd?: boolean;
  /** Optional custom ring modulation: returns { radiusScale, cavity, offsetZ? } */
  ringMod?: (t: number, angle: number, localNormal: Vec3) => { radiusScale: number; cavity: number };
}

/**
 * Rotation-minimizing (parallel-transport) smooth spline tube with rounded end-caps,
 * zero twist discontinuities, and welded seam normals.
 */
function createSmoothTube(
  controlPoints: Vec3[],
  controlRadii: number[],
  opts: SmoothTubeOptions = {},
): MeshData {
  const radialSegments = opts.radialSegments ?? 14;
  const samplesPerSegment = opts.samplesPerSegment ?? 5;
  const subTint = opts.subTint ?? 0.0;
  const motionStart = opts.motionStart ?? 0.25;
  const motionEnd = opts.motionEnd ?? 0.25;
  const flowStart = opts.flowStart ?? 0.0;
  const flowEnd = opts.flowEnd ?? 1.0;
  const capStart = opts.capStart ?? true;
  const capEnd = opts.capEnd ?? true;

  const sampled = sampleCatmullRomCurve(controlPoints, controlRadii, samplesPerSegment);
  const rawPoints = sampled.points;
  const rawRadii = sampled.radii;
  const rawT = sampled.tValues;

  // Optionally add rounded hemispherical end-cap rings at start/end
  const points: Vec3[] = [];
  const radii: number[] = [];
  const tVals: number[] = [];

  if (capStart && rawPoints.length >= 2) {
    const t0 = vec3Normalize(vec3Sub(rawPoints[1], rawPoints[0]));
    const r0 = rawRadii[0];
    points.push(vec3Sub(rawPoints[0], vec3Scale(t0, r0 * 0.72)));
    radii.push(r0 * 0.08);
    tVals.push(0);
    points.push(vec3Sub(rawPoints[0], vec3Scale(t0, r0 * 0.42)));
    radii.push(r0 * 0.68);
    tVals.push(0);
  }

  for (let i = 0; i < rawPoints.length; i++) {
    points.push(rawPoints[i]);
    radii.push(rawRadii[i]);
    tVals.push(rawT[i]);
  }

  if (capEnd && rawPoints.length >= 2) {
    const last = rawPoints.length - 1;
    const tEnd = vec3Normalize(vec3Sub(rawPoints[last], rawPoints[last - 1]));
    const rEnd = rawRadii[last];
    points.push(vec3Add(rawPoints[last], vec3Scale(tEnd, rEnd * 0.42)));
    radii.push(rEnd * 0.68);
    tVals.push(1);
    points.push(vec3Add(rawPoints[last], vec3Scale(tEnd, rEnd * 0.72)));
    radii.push(rEnd * 0.08);
    tVals.push(1);
  }

  const nPts = points.length;
  const tangents: Vec3[] = [];
  for (let i = 0; i < nPts; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(nPts - 1, i + 1)];
    const diff = vec3Sub(next, prev);
    tangents.push(vec3Length(diff) > 1e-7 ? vec3Normalize(diff) : [0, 1, 0]);
  }

  // Parallel transport Bishop frame (T, U, V) with right-handed T x U = V -> V x T = U
  const uFrames: Vec3[] = [];
  const vFrames: Vec3[] = [];

  const t0 = tangents[0];
  const seedRef: Vec3 = Math.abs(t0[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  let uCurr = vec3Normalize(vec3Cross(seedRef, t0));
  let vCurr = vec3Normalize(vec3Cross(t0, uCurr));
  uFrames.push(uCurr);
  vFrames.push(vCurr);

  for (let i = 1; i < nPts; i++) {
    const tPrev = tangents[i - 1];
    const tCur = tangents[i];
    const axis = vec3Cross(tPrev, tCur);
    const axisLen = vec3Length(axis);
    if (axisLen > 1e-6) {
      const unitAxis = vec3Scale(axis, 1 / axisLen);
      const angle = Math.acos(clamp(vec3Dot(tPrev, tCur), -1, 1));
      uCurr = rotateVectorAroundAxis(uCurr, unitAxis, angle);
    }
    // Re-orthogonalize to prevent numerical drift
    uCurr = vec3Normalize(vec3Sub(uCurr, vec3Scale(tCur, vec3Dot(uCurr, tCur))));
    vCurr = vec3Normalize(vec3Cross(tCur, uCurr));
    uFrames.push(uCurr);
    vFrames.push(vCurr);
  }

  const stride = radialSegments + 1;
  const vertCount = nPts * stride;
  const positions = new Float32Array(vertCount * 3);
  const detail = new Float32Array(vertCount * 4);
  const idxList: number[] = [];

  let vIdx = 0;
  for (let i = 0; i < nPts; i++) {
    const p = points[i];
    const r = radii[i];
    const t = tVals[i];
    const U = uFrames[i];
    const V = vFrames[i];
    const motion = lerp(motionStart, motionEnd, t);
    const flow = lerp(flowStart, flowEnd, t);

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j * 2 * Math.PI) / radialSegments;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const dir: Vec3 = [U[0] * ca + V[0] * sa, U[1] * ca + V[1] * sa, U[2] * ca + V[2] * sa];

      let rad = r;
      let cavity = 0.62;
      if (opts.ringMod) {
        const mod = opts.ringMod(t, angle, dir);
        rad *= mod.radiusScale;
        cavity = mod.cavity;
      }

      positions[vIdx * 3] = p[0] + dir[0] * rad;
      positions[vIdx * 3 + 1] = p[1] + dir[1] * rad;
      positions[vIdx * 3 + 2] = p[2] + dir[2] * rad;

      detail[vIdx * 4] = cavity;
      detail[vIdx * 4 + 1] = subTint;
      detail[vIdx * 4 + 2] = motion;
      detail[vIdx * 4 + 3] = flow;
      vIdx++;
    }
  }

  // Right-handed (T, U, V): d = a + d_angle (+V), b = a + d_i (+T), (d-a)x(b-a) = V x T = +U (OUTWARD CCW)
  for (let i = 0; i < nPts - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idxList.push(a, d, b);
      idxList.push(d, c, b);
    }
  }

  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  weldGridNormals(normals, nPts - 1, radialSegments, false);
  if (capStart) {
    // Orient start cap tip smoothly outward along -tangents[0]
    const nStart = vec3Scale(tangents[0], -1);
    for (let j = 0; j <= radialSegments; j++) {
      const idx = j * 3;
      normals[idx] = nStart[0];
      normals[idx + 1] = nStart[1];
      normals[idx + 2] = nStart[2];
    }
  }
  if (capEnd) {
    const nEnd = tangents[nPts - 1];
    const rowOff = (nPts - 1) * stride;
    for (let j = 0; j <= radialSegments; j++) {
      const idx = (rowOff + j) * 3;
      normals[idx] = nEnd[0];
      normals[idx + 1] = nEnd[1];
      normals[idx + 2] = nEnd[2];
    }
  }
  return { positions, normals, indices, detail };
}

// ---------------------------------------------------------------------------
// Museum-Grade Translucent Fresnel Glass Human Bust Silhouette
// ---------------------------------------------------------------------------

interface LoftRing {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  zOffset?: number;
  chestNotch?: number;
  pectoralSculpt?: number;
  shoulderSculpt?: number;
  jawSculpt?: number;
  iliacSculpt?: number;
}

const TORSO_PROFILE: LoftRing[] = [
  // Smooth sculptural pelvis/hip base
  { y: -1.06, rx: 0.025, rzFront: 0.02, rzBack: 0.02 },
  { y: -1.04, rx: 0.28, rzFront: 0.16, rzBack: 0.17 },
  { y: -1.00, rx: 0.42, rzFront: 0.24, rzBack: 0.25 },
  { y: -0.92, rx: 0.475, rzFront: 0.268, rzBack: 0.282, iliacSculpt: 0.022 },
  { y: -0.82, rx: 0.472, rzFront: 0.262, rzBack: 0.272, iliacSculpt: 0.026 },
  { y: -0.72, rx: 0.445, rzFront: 0.252, rzBack: 0.252 },
  // Natural anatomical waist taper
  { y: -0.58, rx: 0.402, rzFront: 0.240, rzBack: 0.232 },
  { y: -0.45, rx: 0.415, rzFront: 0.248, rzBack: 0.238 },
  // Lower costal margin & abdomen transition
  { y: -0.30, rx: 0.452, rzFront: 0.264, rzBack: 0.246 },
  { y: -0.14, rx: 0.488, rzFront: 0.280, rzBack: 0.256 },
  { y: 0.02, rx: 0.515, rzFront: 0.292, rzBack: 0.262, chestNotch: 0.014 },
  // Mid-chest & subtle pectoral relief
  { y: 0.18, rx: 0.542, rzFront: 0.302, rzBack: 0.264, chestNotch: 0.024, pectoralSculpt: 0.018 },
  { y: 0.32, rx: 0.582, rzFront: 0.298, rzBack: 0.264, chestNotch: 0.024, pectoralSculpt: 0.022 },
  { y: 0.43, rx: 0.655, rzFront: 0.272, rzBack: 0.255, chestNotch: 0.016, shoulderSculpt: 0.05 },
  // Deltoid shoulder sweep
  { y: 0.52, rx: 0.722, rzFront: 0.242, rzBack: 0.238, shoulderSculpt: 0.085 },
  { y: 0.59, rx: 0.695, rzFront: 0.214, rzBack: 0.218, shoulderSculpt: 0.065 },
  // Graceful trapezius incline to neck base
  { y: 0.65, rx: 0.555, rzFront: 0.188, rzBack: 0.198 },
  { y: 0.70, rx: 0.385, rzFront: 0.172, rzBack: 0.180 },
  { y: 0.76, rx: 0.215, rzFront: 0.158, rzBack: 0.162, zOffset: 0.004 },
  // Sculpted cervical neck column
  { y: 0.84, rx: 0.172, rzFront: 0.152, rzBack: 0.158, zOffset: 0.009 },
  { y: 0.92, rx: 0.168, rzFront: 0.156, rzBack: 0.162, zOffset: 0.014 },
  // Submental transition & sculpted jawline / chin
  { y: 0.985, rx: 0.195, rzFront: 0.232, rzBack: 0.182, zOffset: 0.024, jawSculpt: 0.026 },
  { y: 1.045, rx: 0.228, rzFront: 0.258, rzBack: 0.212, zOffset: 0.024, jawSculpt: 0.018 },
  { y: 1.115, rx: 0.250, rzFront: 0.272, rzBack: 0.248, zOffset: 0.016 },
  // Zygomatic / brow & cranial vault
  { y: 1.195, rx: 0.262, rzFront: 0.280, rzBack: 0.274, zOffset: 0.008 },
  { y: 1.285, rx: 0.258, rzFront: 0.270, rzBack: 0.282, zOffset: -0.002 },
  { y: 1.365, rx: 0.218, rzFront: 0.232, rzBack: 0.240, zOffset: -0.006 },
  { y: 1.425, rx: 0.145, rzFront: 0.156, rzBack: 0.160, zOffset: -0.006 },
  { y: 1.458, rx: 0.068, rzFront: 0.072, rzBack: 0.074, zOffset: -0.006 },
  { y: 1.468, rx: 0.010, rzFront: 0.010, rzBack: 0.010, zOffset: -0.006 },
];

function buildTorsoLoft(scaleFactor = 1.0, radialSegments = 60): MeshData {
  const ringCount = TORSO_PROFILE.length;
  const stride = radialSegments + 1;
  const positions = new Float32Array(ringCount * stride * 3);
  const idxList: number[] = [];

  let vIdx = 0;
  for (let rIdx = 0; rIdx < ringCount; rIdx++) {
    const ring = TORSO_PROFILE[rIdx];
    const zOff = ring.zOffset ?? 0;

    for (let s = 0; s <= radialSegments; s++) {
      const phi = (s * 2 * Math.PI) / radialSegments;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const rzBase = sinP >= 0 ? ring.rzFront : ring.rzBack;
      let rx = ring.rx * scaleFactor;
      let rz = rzBase * scaleFactor;

      const midlineFactor = Math.pow(Math.abs(sinP), 4);
      // Sternum depression anteriorly
      if (ring.chestNotch && sinP > 0) {
        rz -= ring.chestNotch * midlineFactor * scaleFactor;
      }
      // Subtle pectoral contour bilaterally
      if (ring.pectoralSculpt && sinP > 0.15) {
        const pecBell = Math.exp(-Math.pow((Math.abs(cosP) - 0.52) / 0.28, 2)) * sinP;
        rz += ring.pectoralSculpt * pecBell * scaleFactor;
      }
      // Subtle posterior vertebral furrow
      if (sinP < 0 && ring.y > -0.78 && ring.y < 0.66) {
        rz -= 0.025 * midlineFactor * scaleFactor;
      }
      // Athletic deltoid rounding at shoulder cap
      if (ring.shoulderSculpt) {
        rx *= 1 + ring.shoulderSculpt * Math.pow(Math.abs(cosP), 3) * 0.42;
      }
      // Sculpted chin prominence & tapered jaw angles
      if (ring.jawSculpt && sinP > 0) {
        const chinPeak = Math.pow(sinP, 5);
        rz += ring.jawSculpt * chinPeak * scaleFactor;
        rx *= 1 - 0.07 * sinP * Math.abs(cosP);
      }
      // Subtle iliac crest lateral fullness
      if (ring.iliacSculpt) {
        rx += ring.iliacSculpt * Math.pow(Math.abs(cosP), 3) * scaleFactor;
      }

      positions[vIdx * 3] = cosP * rx;
      positions[vIdx * 3 + 1] = ring.y * (1 + (scaleFactor - 1) * 0.42);
      positions[vIdx * 3 + 2] = sinP * rz + zOff;
      vIdx++;
    }
  }

  for (let rIdx = 0; rIdx < ringCount - 1; rIdx++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = rIdx * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idxList.push(a, b, d);
      idxList.push(d, b, c);
    }
  }

  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  weldGridNormals(normals, ringCount - 1, radialSegments, true);
  return { positions, normals, indices };
}

/**
 * Precision skeletal landmarks: 9 pairs of curved thoracic ribs + costal arch,
 * sculpted sternum manubrium/body outline, clavicles, S-curved vertebral column,
 * pelvic iliac crest arcs, and subtle cranial meridian.
 */
function buildAnatomicalReferenceLines(): LineGeometryData {
  const segs: number[] = [];
  const pushLine = (a: Vec3, b: Vec3) => {
    segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  };
  const pushPolyline = (pts: Vec3[]) => {
    for (let i = 0; i < pts.length - 1; i++) {
      pushLine(pts[i], pts[i + 1]);
    }
  };

  // 8 pairs of anatomical ribcage arcs (ribs 1-8 sweeping from posterior spine to costal margin)
  const ribLevels = [
    { y: 0.50, rx: 0.37, rz: 0.195, frontStop: 0.24, drop: 0.055 },
    { y: 0.43, rx: 0.44, rz: 0.225, frontStop: 0.19, drop: 0.062 },
    { y: 0.35, rx: 0.475, rz: 0.248, frontStop: 0.16, drop: 0.068 },
    { y: 0.27, rx: 0.488, rz: 0.258, frontStop: 0.16, drop: 0.070 },
    { y: 0.19, rx: 0.486, rz: 0.260, frontStop: 0.20, drop: 0.072 },
    { y: 0.11, rx: 0.472, rz: 0.252, frontStop: 0.28, drop: 0.074 },
    { y: 0.02, rx: 0.450, rz: 0.238, frontStop: 0.42, drop: 0.070 },
    { y: -0.07, rx: 0.422, rz: 0.218, frontStop: 0.58, drop: 0.062 },
  ];

  const arcSteps = 22;
  const costalMarginPts: Record<number, Vec3[]> = { [-1]: [], [1]: [] };
  for (let r = 0; r < ribLevels.length; r++) {
    const rib = ribLevels[r];
    for (const side of [-1, 1]) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= arcSteps; k++) {
        const t = k / arcSteps;
        const angle = -Math.PI * 0.47 + t * (Math.PI * 0.94 - rib.frontStop);
        const x = side * Math.cos(angle) * rib.rx;
        const z = Math.sin(angle) * rib.rz;
        // Authentic downward anterior slope, then gentle upward costal cartilage hook at end
        const slope = -Math.pow(clamp((angle + Math.PI * 0.47) / (Math.PI * 0.94), 0, 1), 1.2) * rib.drop;
        const cartilageLift = t > 0.78 && r >= 4 ? (t - 0.78) * 0.16 : 0;
        pts.push([x, rib.y + slope + cartilageLift, z]);
      }
      pushPolyline(pts);
      if (r >= 4) {
        costalMarginPts[side].push(pts[pts.length - 1]);
      }
    }
  }

  // Graceful bilateral costal arch connecting lower anterior rib ends toward xiphoid
  for (const side of [-1, 1]) {
    const arch: Vec3[] = [[side * 0.028, 0.105, 0.255], ...costalMarginPts[side]];
    pushPolyline(arch);
  }

  // Sculpted Sternum (manubrium + sternal body bilateral contour + xiphoid tip)
  const sternumProfile: Array<{ y: number; hw: number; z: number }> = [
    { y: 0.545, hw: 0.048, z: 0.212 },
    { y: 0.485, hw: 0.036, z: 0.236 },
    { y: 0.405, hw: 0.028, z: 0.252 },
    { y: 0.305, hw: 0.031, z: 0.264 },
    { y: 0.205, hw: 0.029, z: 0.266 },
    { y: 0.125, hw: 0.021, z: 0.258 },
    { y: 0.075, hw: 0.004, z: 0.246 },
  ];
  for (const side of [-1, 1]) {
    pushPolyline(sternumProfile.map((p) => [side * p.hw, p.y, p.z]));
  }
  // Jugular notch top curve & xiphoid sternal midline
  pushLine([-0.048, 0.545, 0.212], [0, 0.532, 0.216]);
  pushLine([0, 0.532, 0.216], [0.048, 0.545, 0.212]);
  pushPolyline(sternumProfile.map((p) => [0, p.y - 0.01, p.z + 0.002]));

  // Clavicle graceful S-curves (left & right)
  for (const side of [-1, 1]) {
    const pts: Vec3[] = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const x = side * (0.045 + t * 0.555);
      const y = 0.552 + Math.sin(t * Math.PI) * 0.034 - t * 0.010;
      const z = 0.206 - t * 0.165 + Math.sin(t * Math.PI * 1.45) * 0.038;
      pts.push([x, y, z]);
    }
    pushPolyline(pts);
  }

  // Anatomical S-curved Vertebral Column (cervical -> thoracic -> lumbar -> sacrum)
  const spinePts: Vec3[] = [];
  const spineSteps = 26;
  for (let k = 0; k <= spineSteps; k++) {
    const t = k / spineSteps;
    const y = 0.89 - t * 1.72;
    // Cervical lordosis (+z), thoracic kyphosis (-z), lumbar lordosis (+z), sacral curve (-z)
    const z =
      -0.165 +
      Math.sin(t * Math.PI * 2.15 - 0.35) * 0.038 -
      Math.sin(t * Math.PI) * 0.045;
    spinePts.push([0, y, z]);
  }
  pushPolyline(spinePts);
  for (let k = 1; k < spinePts.length - 1; k++) {
    const [sx, sy, sz] = spinePts[k];
    const halfSpan = k < 5 ? 0.026 : k < 17 ? 0.036 : 0.044;
    pushLine([sx - halfSpan, sy, sz + 0.006], [sx + halfSpan, sy, sz + 0.006]);
  }

  // Iliac Crest pelvic reference curves (left & right)
  for (const side of [-1, 1]) {
    const iliacPts: Vec3[] = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const angle = -Math.PI * 0.42 + t * Math.PI * 0.82;
      const x = side * (0.14 + Math.cos(angle) * 0.295);
      const y = -0.785 - Math.pow(t - 0.42, 2) * 0.26 - (1 - t) * 0.04;
      const z = Math.sin(angle) * 0.205 - 0.015;
      iliacPts.push([x, y, z]);
    }
    pushPolyline(iliacPts);
  }

  // Subtle cranial horizontal calibration halo
  const haloSegs = 36;
  for (let k = 0; k < haloSegs; k++) {
    const a0 = (k * 2 * Math.PI) / haloSegs;
    const a1 = ((k + 1) * 2 * Math.PI) / haloSegs;
    pushLine(
      [Math.cos(a0) * 0.265, 1.225, Math.sin(a0) * 0.278 + 0.006],
      [Math.cos(a1) * 0.265, 1.225, Math.sin(a1) * 0.278 + 0.006],
    );
  }

  return { positions: new Float32Array(segs) };
}

// ---------------------------------------------------------------------------
// 7 Individually Sculpted, Museum-Grade Procedural 3D Organs
// ---------------------------------------------------------------------------

/**
 * Domain-warped multi-frequency ridged cerebral gyri/sulci heightfield.
 * Returns a value in [0, 1]: 0 = crisp narrow sulcus crease, 1 = rounded gyrus crown.
 */
function corticalGyriField(x: number, y: number, z: number, side: number): number {
  const sx = x * side;
  // Organic 3D domain warp so cortical folds meander like real gyri instead of a regular grid
  const wx =
    sx * 1.15 +
    0.34 * Math.sin(y * 5.6 + z * 4.4) +
    0.22 * Math.cos(z * 7.8 - y * 3.8) +
    0.11 * Math.sin(sx * 9.5 + z * 8.2);
  const wy =
    y * 1.15 +
    0.34 * Math.cos(z * 5.4 - sx * 4.8) +
    0.20 * Math.sin(sx * 7.4 + y * 5.2) +
    0.11 * Math.cos(y * 9.2 - z * 7.6);
  const wz =
    z * 1.15 +
    0.36 * Math.sin(sx * 5.2 + y * 5.8) +
    0.20 * Math.cos(y * 7.6 + sx * 4.2) +
    0.10 * Math.sin(z * 9.8 + sx * 6.5);

  // Two non-orthogonal meandering ridge families merged with smooth-min for branching sulci
  const w1 = Math.sin(wx * 9.8 + wy * 5.6 - wz * 4.2);
  const w2 = Math.sin(wz * 9.2 - wx * 4.8 + wy * 6.4 + 1.3);
  const w3 = Math.sin(wy * 11.4 + wz * 6.2 + wx * 5.1 + 2.4);

  const g1 = Math.pow(Math.abs(w1), 0.52);
  const g2 = Math.pow(Math.abs(w2), 0.55);
  const g3 = Math.pow(Math.abs(w3), 0.6);

  const primary = smin(g1, g2, 0.24);
  return clamp(primary * 0.78 + g3 * 0.22, 0, 1);
}

function buildBrainMesh(): OrganMeshSpec {
  const buildHemisphere = (side: -1 | 1): MeshData =>
    createSculptedSphere(42, 50, (nx, ny, nz) => {
      // Base hemisphere envelope with authentic frontal, parietal, occipital & temporal lobe silhouettes
      const medialSigned = side * nx; // >0 = lateral wall, <0 = medial longitudinal fissure wall

      // Frontal pole fullness anteriorly (+Z), occipital taper posteriorly (-Z), parietal dome (+Y)
      const frontalFullness = 1 + 0.08 * smoothstep(0.15, 0.85, nz) * (1 - Math.abs(ny) * 0.4);
      const occipitalTaper = 1 - 0.14 * smoothstep(0.35, 0.95, -nz);
      const superiorCrown = 1 - 0.08 * smoothstep(0.55, 1.0, ny);

      let lx = nx * 0.096 * frontalFullness * occipitalTaper * superiorCrown;
      let ly = ny * 0.116;
      let lz = nz * 0.172;

      // Temporal lobe lateral-inferior protrusion (side*nx > 0.25, ny in [-0.7, 0.05], nz in [-0.3, 0.5])
      const tempLateral = smoothstep(0.18, 0.72, medialSigned);
      const tempVert = Math.exp(-Math.pow((ny + 0.34) / 0.32, 2));
      const tempAP = Math.exp(-Math.pow((nz - 0.06) / 0.44, 2));
      const temporalBulge = tempLateral * tempVert * tempAP;
      lx += side * temporalBulge * 0.022;
      ly -= temporalBulge * 0.018;
      lz += temporalBulge * 0.012;

      // Sculpted Lateral (Sylvian) Fissure above the temporal lobe
      const sylvianLine = ny - (0.04 - 0.28 * nz);
      const sylvianMask = smoothstep(0.30, 0.78, medialSigned) * smoothstep(-0.45, 0.55, nz);
      const sylvianGroove = Math.exp(-Math.pow(sylvianLine / 0.095, 2)) * sylvianMask;

      // Sculpted Central Sulcus (Rolando) curving obliquely across lateral-superior convexity
      const centralLine = nz - (-0.06 + 0.24 * (1 - ny));
      const centralMask = smoothstep(0.08, 0.65, medialSigned) * smoothstep(-0.08, 0.75, ny);
      const centralGroove = Math.exp(-Math.pow(centralLine / 0.085, 2)) * centralMask * 0.65;

      // Flatten orbital frontal floor & tentorial occipital underside (makes space above cerebellum!)
      if (ny < -0.15) {
        const bottomWeight = smoothstep(-0.15, -0.78, ny);
        if (nz > 0.05) {
          // Orbital surface slightly concave-flat
          ly += bottomWeight * smoothstep(0.05, 0.65, nz) * 0.024;
        } else {
          // Tentorial shelf curving up over posterior cerebellum
          ly += bottomWeight * smoothstep(-0.05, -0.75, nz) * 0.044;
        }
      }

      // True Longitudinal Interhemispheric Fissure: flat falx-cerebri medial wall leaving a crisp ~0.016 cleft
      let fissureShadow = 1.0;
      if (medialSigned < 0) {
        const mDepth = -medialSigned; // 0..1 going deeper into medial wall
        const flatSpan = 0.057 * Math.tanh(Math.abs(lx) / 0.044);
        lx = -side * flatSpan;
        fissureShadow = 1.0 - 0.80 * smoothstep(0.05, 0.65, mDepth);
      } else {
        // Gentle bevel approaching the superior midline fissure edge
        fissureShadow = 0.52 + 0.48 * smoothstep(0.0, 0.24, medialSigned);
      }

      // Real 3D vertex-displaced cortical gyri & sulci
      const gyri = corticalGyriField(nx * 1.18, ny * 1.12, nz * 1.48, side);
      const corticalMask =
        smoothstep(-0.20, 0.16, medialSigned) *
        (1 - 0.55 * smoothstep(-0.68, -0.95, ny)); // keep deep medial wall & base smooth
      const majorSulcus = clamp(sylvianGroove * 0.95 + centralGroove * 0.65, 0, 1);

      // Displacement along outward local direction: gyri bulge slightly out, sulci carve cleanly in
      const foldDisp = ((gyri - 0.52) * 0.016 - majorSulcus * 0.012) * corticalMask;
      const outDir = vec3Normalize([nx, ny, nz]);
      lx += outDir[0] * foldDisp;
      ly += outDir[1] * foldDisp;
      lz += outDir[2] * foldDisp;

      const x = side * 0.065 + lx;
      const y = 1.242 + ly;
      const z = 0.008 + lz;

      // Cavity AO encodes both cortical sulci valleys, major fissures, and interhemispheric cleft
      const corticalCavity = lerp(0.58, 0.14 + gyri * 0.84, corticalMask);
      const cavity = clamp((corticalCavity - majorSulcus * 0.36) * fissureShadow, 0.06, 0.98);

      return {
        pos: [x, y, z],
        detail: [cavity, 0.0, 0.85, clamp((ny + 1) * 0.5, 0, 1)],
      };
    });

  // Distinct posterior-inferior bilobed Cerebellum with fine horizontal folia ridges
  const cerebellum = createSculptedSphere(28, 38, (nx, ny, nz) => {
    // Bilobed cerebellar hemispheres with central vermis notch
    const vermisNotch = 1 - 0.22 * Math.exp(-Math.pow(nx / 0.22, 2)) * smoothstep(-0.3, 0.7, -nz);
    const lateralFlare = 1 + 0.12 * Math.pow(Math.abs(nx), 1.4);

    // Fine horizontal parallel folia grooves
    const foliaPhase = ny * 26.0 + Math.sin(nx * 5.2) * 0.55 - nz * 2.2;
    const folia = Math.pow(Math.abs(Math.sin(foliaPhase)), 0.58);
    const foliaAmp = (folia - 0.5) * 0.0046 * (1 - 0.35 * Math.abs(ny));

    const rx = 0.112 * lateralFlare;
    const ry = 0.056 * (0.94 + 0.10 * Math.abs(nx));
    const rz = 0.068 * vermisNotch;

    const x = nx * rx + nx * foliaAmp;
    const y = 1.098 + ny * ry + ny * foliaAmp * 0.6;
    const z = -0.104 + nz * rz + nz * foliaAmp;

    const cavity = clamp(0.24 + folia * 0.68 - (1 - vermisNotch) * 0.65, 0.10, 0.92);
    return {
      pos: [x, y, z],
      detail: [cavity, -0.32, 0.5, 0.3],
    };
  });

  // Sculpted Brainstem: Midbrain -> Ventral Pons bulge -> Tapered Medulla descending cleanly into cervical spine
  const brainstem = createSmoothTube(
    [
      [0, 1.168, -0.022],
      [0, 1.112, -0.015], // Pons level
      [0, 1.045, -0.028], // Pontomedullary junction
      [0, 0.975, -0.038], // Medulla
      [0, 0.905, -0.044], // Cervical spinal transition
    ],
    [0.036, 0.043, 0.030, 0.024, 0.019],
    {
      radialSegments: 16,
      samplesPerSegment: 4,
      subTint: -0.52,
      motionStart: 0.2,
      motionEnd: 0.05,
      ringMod: (t, _angle, dir) => {
        // Prominent rounded anterior pontine bulge around t = 0.25, subtle anterior median fissure below
        const ponsBulge = Math.exp(-Math.pow((t - 0.26) / 0.16, 2)) * smoothstep(-0.1, 0.85, dir[2]);
        const medGroove =
          smoothstep(0.45, 0.72, t) *
          smoothstep(0.55, 0.95, dir[2]) *
          Math.exp(-Math.pow(dir[0] / 0.22, 2));
        const radiusScale = 1 + ponsBulge * 0.26 - medGroove * 0.08;
        const cavity = clamp(0.66 + ponsBulge * 0.18 - medGroove * 0.28, 0.25, 0.9);
        return { radiusScale, cavity };
      },
    },
  );

  return {
    id: 'brain',
    mesh: mergeMeshes([buildHemisphere(-1), buildHemisphere(1), cerebellum, brainstem]),
    center: [0, 1.21, -0.005],
    pickSpheres: [
      { center: [0, 1.24, 0.0], radius: 0.205 },
      { center: [0, 1.095, -0.095], radius: 0.115 },
    ],
    focusPreset: { yaw: 0.34, pitch: 0.14, distance: 1.80, targetY: 1.20 },
  };
}

function buildHeartMesh(): OrganMeshSpec {
  // 1. Sculpted Biventricular Myocardium (Left & Right Ventricles + Interventricular & Coronary Sulci)
  const ventricles = createSculptedSphere(36, 42, (nx, ny, nz) => {
    // Taper inferiorly toward rounded anatomical cardiac apex
    const apexTaper = ny < 0 ? 1 - 0.48 * Math.pow(Math.abs(ny), 1.15) : 1 - 0.12 * Math.pow(ny, 1.8);
    // Left ventricle (+nx side) fuller & rounder; right ventricle (-nx, +nz) slightly flatter anteriorly
    const lvFullness = 1 + 0.12 * smoothstep(-0.1, 0.75, nx);
    let x = nx * 0.112 * apexTaper * lvFullness;
    let y = ny * 0.138;
    let z = nz * 0.096 * apexTaper;

    // Slight right-ventricular conus arteriosus fullness superior-anteriorly
    const conus =
      Math.exp(-Math.pow((nx + 0.15) / 0.42, 2)) *
      Math.exp(-Math.pow((ny - 0.58) / 0.34, 2)) *
      smoothstep(0.15, 0.85, nz);
    z += conus * 0.018;

    // Distinct Anterior Interventricular Sulcus (LAD groove) & Posterior Interventricular Sulcus
    const antSulcusCenter = 0.08 - ny * 0.22;
    const antSulcus =
      Math.exp(-Math.pow((nx - antSulcusCenter) / 0.14, 2)) *
      smoothstep(0.15, 0.75, nz) *
      (1 - 0.35 * Math.pow(ny, 2));
    const postSulcus =
      Math.exp(-Math.pow((nx + 0.08) / 0.15, 2)) *
      smoothstep(0.25, 0.85, -nz) *
      (1 - 0.35 * Math.pow(ny, 2));

    // Atrioventricular (coronary) collar indentation near superior base
    const avGroove = Math.exp(-Math.pow((ny - 0.62) / 0.14, 2)) * 0.65;

    const grooveDepth = clamp(antSulcus * 0.95 + postSulcus * 0.7 + avGroove * 0.45, 0, 1);
    x -= nx * grooveDepth * 0.010;
    z -= nz * grooveDepth * 0.014;

    // Subtle myocardial surface undulation so the heart feels muscular, not geometric
    const fiberRipple = 0.0022 * Math.sin(nx * 14 + ny * 9 + nz * 8);
    x += nx * fiberRipple;
    z += nz * fiberRipple;

    // Rotate 28 deg around Z and -14 deg around X so apex points inferior-left-anterior (+X, -Y, +Z)
    const cosZ = Math.cos(0.49);
    const sinZ = Math.sin(0.49);
    const rx = x * cosZ - y * sinZ;
    const ry0 = x * sinZ + y * cosZ;

    const cosX = Math.cos(-0.24);
    const sinX = Math.sin(-0.24);
    const ry = ry0 * cosX - z * sinX;
    const rz = ry0 * sinX + z * cosX;

    const cavity = clamp(0.76 - grooveDepth * 0.56 + fiberRipple * 25, 0.14, 0.94);
    const flowCoord = clamp((ny + 1) * 0.5, 0, 1);

    return {
      pos: [0.056 + rx, 0.174 + ry, 0.080 + rz],
      detail: [cavity, 0.0, 1.0, flowCoord],
    };
  });

  // 2. Sculpted Right Atrium + Right Auricular Appendage (superior-right)
  const rightAtrium = createSculptedSphere(20, 24, (nx, ny, nz) => {
    const pectinate = 0.0024 * Math.sin(ny * 16 + nz * 12) * smoothstep(0.1, 0.8, nz);
    // Ear-like auricle ear hugging anteriorly-medially
    const auricle =
      smoothstep(0.2, 0.9, nz) *
      smoothstep(-0.1, 0.65, nx) *
      Math.exp(-Math.pow((ny - 0.15) / 0.42, 2));
    const x = -0.016 + nx * 0.054 + auricle * 0.018;
    const y = 0.244 + ny * 0.064 + pectinate;
    const z = 0.056 + nz * 0.056 + auricle * 0.016;
    const cavity = clamp(0.68 - auricle * 0.14 + pectinate * 35, 0.25, 0.9);
    return { pos: [x, y, z], detail: [cavity, -0.18, 0.58, 0.85] };
  });

  // 3. Sculpted Left Atrium + Left Auricle peeking on superior-left cardiac border
  const leftAtrium = createSculptedSphere(18, 22, (nx, ny, nz) => {
    const auricle =
      smoothstep(0.15, 0.85, nx) *
      smoothstep(0.15, 0.85, nz) *
      Math.exp(-Math.pow((ny - 0.05) / 0.45, 2));
    const x = 0.060 + nx * 0.054 + auricle * 0.024;
    const y = 0.264 + ny * 0.048 - auricle * 0.008;
    const z = 0.026 + nz * 0.048 + auricle * 0.022;
    const cavity = clamp(0.64 + auricle * 0.16, 0.25, 0.88);
    return { pos: [x, y, z], detail: [cavity, -0.10, 0.55, 0.88] };
  });

  // 4. Sweeping Ascending Aorta & Aortic Arch crowning the heart
  const aorticArch = createSmoothTube(
    [
      [0.032, 0.232, 0.068],
      [0.016, 0.318, 0.068],
      [0.006, 0.398, 0.044],
      [0.018, 0.434, 0.002],
      [0.038, 0.415, -0.040],
      [0.036, 0.335, -0.062],
    ],
    [0.028, 0.029, 0.028, 0.027, 0.026, 0.025],
    {
      radialSegments: 16,
      samplesPerSegment: 5,
      subTint: 0.34,
      motionStart: 0.42,
      motionEnd: 0.08,
      flowStart: 0.0,
      flowEnd: 0.22,
    },
  );

  // 4a. Three Superior Aortic Arch Branches (Brachiocephalic, Left Common Carotid, Left Subclavian)
  const brachiocephalicTrunk = createSmoothTube(
    [
      [0.006, 0.414, 0.034],
      [-0.024, 0.478, 0.028],
      [-0.046, 0.538, 0.022],
    ],
    [0.0155, 0.0135, 0.0125],
    { radialSegments: 12, samplesPerSegment: 4, subTint: 0.36, motionStart: 0.14, motionEnd: 0.04 },
  );

  const leftCommonCarotidRoot = createSmoothTube(
    [
      [0.020, 0.432, 0.002],
      [0.034, 0.492, 0.002],
      [0.044, 0.548, 0.002],
    ],
    [0.0115, 0.0105, 0.010],
    { radialSegments: 10, samplesPerSegment: 4, subTint: 0.36, motionStart: 0.12, motionEnd: 0.04 },
  );

  const leftSubclavianRoot = createSmoothTube(
    [
      [0.035, 0.422, -0.028],
      [0.064, 0.484, -0.030],
      [0.096, 0.534, -0.026],
    ],
    [0.0125, 0.0115, 0.0105],
    { radialSegments: 10, samplesPerSegment: 4, subTint: 0.36, motionStart: 0.12, motionEnd: 0.04 },
  );

  // 5. Pulmonary Trunk curving up anteriorly & bifurcating into Left & Right Pulmonary Arteries
  const pulmonaryTrunk = createSmoothTube(
    [
      [0.056, 0.242, 0.114],
      [0.064, 0.312, 0.092],
      [0.054, 0.358, 0.046],
    ],
    [0.025, 0.023, 0.022],
    { radialSegments: 14, samplesPerSegment: 4, subTint: -0.34, motionStart: 0.45, motionEnd: 0.12 },
  );

  const leftPulmonaryArtery = createSmoothTube(
    [
      [0.054, 0.358, 0.046],
      [0.106, 0.354, 0.024],
      [0.156, 0.338, 0.004],
    ],
    [0.019, 0.017, 0.015],
    { radialSegments: 12, samplesPerSegment: 4, subTint: -0.36, motionStart: 0.12, motionEnd: 0.04 },
  );

  const rightPulmonaryArtery = createSmoothTube(
    [
      [0.054, 0.358, 0.046],
      [-0.018, 0.345, 0.022],
      [-0.092, 0.332, 0.008],
      [-0.148, 0.320, -0.002],
    ],
    [0.019, 0.017, 0.016, 0.014],
    { radialSegments: 12, samplesPerSegment: 4, subTint: -0.36, motionStart: 0.12, motionEnd: 0.04 },
  );

  // 6. Superior Vena Cava entering the Right Atrium
  const superiorVenaCava = createSmoothTube(
    [
      [-0.048, 0.440, 0.030],
      [-0.044, 0.362, 0.040],
      [-0.032, 0.282, 0.048],
    ],
    [0.021, 0.022, 0.023],
    { radialSegments: 14, samplesPerSegment: 4, subTint: -0.54, motionStart: 0.06, motionEnd: 0.25 },
  );

  return {
    id: 'heart',
    mesh: mergeMeshes([
      ventricles,
      rightAtrium,
      leftAtrium,
      aorticArch,
      brachiocephalicTrunk,
      leftCommonCarotidRoot,
      leftSubclavianRoot,
      pulmonaryTrunk,
      leftPulmonaryArtery,
      rightPulmonaryArtery,
      superiorVenaCava,
    ]),
    center: [0.056, 0.195, 0.078],
    pickSpheres: [
      { center: [0.060, 0.185, 0.084], radius: 0.145 },
      { center: [0.022, 0.335, 0.035], radius: 0.095 },
    ],
    focusPreset: { yaw: 0.26, pitch: 0.06, distance: 1.75, targetY: 0.22 },
  };
}

function buildLungsMesh(): OrganMeshSpec {
  const buildLung = (side: -1 | 1): MeshData => {
    const isLeft = side === 1; // +X = anatomical Left Lung; -X = anatomical Right Lung
    return createSculptedSphere(38, 44, (nx, ny, nz) => {
      const medialSigned = side * nx; // >0 = lateral costal wall, <0 = medial mediastinal face

      // Smooth conical apex narrowing behind clavicle & broad flared diaphragmatic base
      const apexTaper = ny > 0 ? 1 - 0.56 * Math.pow(ny, 1.48) : 1 + 0.12 * Math.abs(ny);
      const widthBase = isLeft ? 0.148 : 0.168;
      let lx = nx * widthBase * apexTaper;

      // Right lung is slightly shorter inferiorly over the liver dome; Left lung extends slightly lower
      const heightHalf = isLeft ? 0.268 : 0.248;
      const yCenter = isLeft ? 0.282 : 0.302;
      let ly = ny * heightHalf;

      // Full ribcage-hugging costal curvature posteriorly & laterally
      const depthScale = ny > 0 ? 1 - 0.36 * Math.pow(ny, 1.35) : 1.04 - 0.08 * Math.abs(ny);
      let lz = nz * 0.154 * depthScale;

      // Concave diaphragmatic dome floor
      if (ny < -0.52) {
        const floorMask = smoothstep(-0.52, -0.96, ny);
        const rimFactor = clamp(1 - (nx * nx * 0.85 + nz * nz * 0.85), 0, 1);
        ly += floorMask * rimFactor * (isLeft ? 0.042 : 0.052);
      }

      // Flattened mediastinal face + authentic deep Cardiac Notch on the Left Lung (+X) cradling the tilted heart!
      let notchShadow = 0;
      if (medialSigned < 0.08) {
        const medMask = smoothstep(0.08, -0.82, medialSigned);
        lx *= isLeft ? 0.44 : 0.64;

        if (isLeft) {
          // Deep anterior-inferior cardiac notch carved cleanly outside heart's left border (+0.155)
          const notchVert = smoothstep(0.32, -0.10, ny) * smoothstep(-0.92, -0.45, ny);
          const notchAnt = smoothstep(-0.28, 0.55, nz);
          const cardiacNotch = medMask * notchVert * notchAnt;
          lx += cardiacNotch * 0.088;
          lz -= cardiacNotch * 0.022;
          notchShadow = cardiacNotch * 0.32;

          // Subtle lingula tongue below cardiac notch
          const lingula =
            medMask *
            Math.exp(-Math.pow((ny + 0.72) / 0.18, 2)) *
            smoothstep(0.15, 0.78, nz);
          lx -= lingula * 0.022;
        } else {
          // Subtle right-atrial cardiac impression on lower anterior right lung
          const rightImp = medMask * smoothstep(0.15, -0.45, ny) * smoothstep(-0.1, 0.65, nz);
          lx -= rightImp * 0.024;
          notchShadow = rightImp * 0.18;
        }
      }

      // Sculpted Oblique Interlobar Fissure (both lungs: posterior-superior to anterior-inferior!)
      // Line: ny ≈ -0.20 - 0.54 * nz
      const obliqueTargetY = (isLeft ? -0.16 : -0.22) - 0.56 * nz;
      const obliqueDist = Math.abs(ny - obliqueTargetY);
      const obliqueMask = smoothstep(-0.45, 0.25, medialSigned) * (1 - 0.2 * smoothstep(0.85, 1.0, Math.abs(ny)));
      const obliqueFissure = Math.exp(-Math.pow(obliqueDist / 0.058, 2)) * obliqueMask;

      // Sculpted Horizontal Fissure (RIGHT lung ONLY: separates Superior & Middle Lobes anteriorly!)
      let horizontalFissure = 0;
      if (!isLeft) {
        const horizDist = Math.abs(ny - (-0.06 + 0.05 * nz));
        const horizMask =
          smoothstep(-0.20, 0.25, nz) * // anterior & lateral aspect from oblique fissure forward
          smoothstep(-0.55, 0.25, medialSigned);
        horizontalFissure = Math.exp(-Math.pow(horizDist / 0.052, 2)) * horizMask;
      }

      const fissureGroove = clamp(obliqueFissure * 0.95 + horizontalFissure * 0.85, 0, 1);

      // Carve crisp anatomical lobar fissures inward along surface radial direction
      const rLen = Math.hypot(lx, ly, lz) || 1;
      const carve = fissureGroove * 0.0155;
      lx -= (lx / rLen) * carve;
      ly -= (ly / rLen) * carve * 0.45;
      lz -= (lz / rLen) * carve;

      // Subtle rib impression grooves laterally for anatomical realism
      const ribWave =
        Math.sin(ny * 19.0 + nz * 2.5) *
        0.0022 *
        smoothstep(0.35, 0.88, medialSigned) *
        (1 - fissureGroove);
      lx += side * ribWave;

      // Position laterally with clean mediastinal clearance around heart & great vessels
      const xCenter = isLeft ? 0.244 : -0.242;
      const x = xCenter + lx;
      const y = yCenter + ly;
      const z = -0.012 + lz;

      const cavity = clamp(0.76 - fissureGroove * 0.62 - notchShadow + ribWave * 18, 0.08, 0.94);
      // Motion weight: stronger diaphragmatic/lateral expansion inferiorly, gentler at apex
      const breathWeight = clamp(0.35 + (1 - (ny + 1) * 0.5) * 0.65, 0.28, 1.0);
      const heightCoord = clamp((ny + 1) * 0.5, 0, 1);

      return {
        pos: [x, y, z],
        detail: [cavity, 0.0, breathWeight, heightCoord],
      };
    });
  };

  // Cartilaginous Ringed Trachea (14 smooth C-shaped hyaline rings, flat posterior trachealis wall)
  const trachea = createSmoothTube(
    [
      [0, 0.785, -0.022],
      [0, 0.650, -0.026],
      [0, 0.505, -0.030],
      [0, 0.382, -0.034],
    ],
    [0.0245, 0.024, 0.0235, 0.024],
    {
      radialSegments: 16,
      samplesPerSegment: 14, // fine axial resolution for crisp cartilaginous tracheal rings
      subTint: -0.56,
      motionStart: 0.02,
      motionEnd: 0.06,
      ringMod: (t, _angle, dir) => {
        const anteriorArc = smoothstep(-0.65, -0.15, dir[2]); // C-shaped anteriorly & laterally
        const ringWave = Math.pow(0.5 + 0.5 * Math.sin(t * 14 * Math.PI * 2), 1.35);
        const radiusScale = 1 + (ringWave - 0.35) * 0.13 * anteriorArc - (1 - anteriorArc) * 0.10;
        const cavity = clamp(0.42 + ringWave * 0.48 * anteriorArc, 0.20, 0.94);
        return { radiusScale, cavity };
      },
    },
  );

  // Right Mainstem Bronchus (shorter, wider, steeper) + superior/inferior lobar branches
  const rightBronchus = createSmoothTube(
    [
      [0, 0.382, -0.034],
      [-0.062, 0.342, -0.032],
      [-0.128, 0.302, -0.026],
      [-0.178, 0.278, -0.020],
    ],
    [0.020, 0.018, 0.0155, 0.012],
    {
      radialSegments: 12,
      samplesPerSegment: 7,
      subTint: -0.56,
      motionStart: 0.06,
      motionEnd: 0.16,
      ringMod: (t) => {
        const ring = Math.pow(0.5 + 0.5 * Math.sin(t * 7 * Math.PI * 2), 1.3);
        return { radiusScale: 1 + (ring - 0.4) * 0.09, cavity: 0.46 + ring * 0.40 };
      },
    },
  );
  const rightUpperBronchus = createSmoothTube(
    [
      [-0.105, 0.318, -0.028],
      [-0.155, 0.352, -0.022],
      [-0.192, 0.378, -0.016],
    ],
    [0.012, 0.010, 0.008],
    { radialSegments: 10, samplesPerSegment: 4, subTint: -0.56, motionStart: 0.12, motionEnd: 0.22 },
  );

  // Left Mainstem Bronchus (longer, slightly narrower, more horizontal under aortic arch) + lobar fork
  const leftBronchus = createSmoothTube(
    [
      [0, 0.382, -0.034],
      [0.072, 0.348, -0.035],
      [0.146, 0.312, -0.030],
      [0.196, 0.286, -0.022],
    ],
    [0.0185, 0.0165, 0.0145, 0.0115],
    {
      radialSegments: 12,
      samplesPerSegment: 7,
      subTint: -0.56,
      motionStart: 0.06,
      motionEnd: 0.16,
      ringMod: (t) => {
        const ring = Math.pow(0.5 + 0.5 * Math.sin(t * 8 * Math.PI * 2), 1.3);
        return { radiusScale: 1 + (ring - 0.4) * 0.09, cavity: 0.46 + ring * 0.40 };
      },
    },
  );
  const leftUpperBronchus = createSmoothTube(
    [
      [0.132, 0.320, -0.031],
      [0.175, 0.356, -0.024],
      [0.210, 0.382, -0.018],
    ],
    [0.011, 0.0095, 0.0075],
    { radialSegments: 10, samplesPerSegment: 4, subTint: -0.56, motionStart: 0.12, motionEnd: 0.22 },
  );

  return {
    id: 'lungs',
    mesh: mergeMeshes([
      buildLung(-1),
      buildLung(1),
      trachea,
      rightBronchus,
      rightUpperBronchus,
      leftBronchus,
      leftUpperBronchus,
    ]),
    center: [0, 0.29, -0.012],
    pickSpheres: [
      { center: [-0.255, 0.30, -0.012], radius: 0.20 },
      { center: [0.265, 0.285, -0.012], radius: 0.195 },
    ],
    focusPreset: { yaw: -0.22, pitch: 0.08, distance: 2.20, targetY: 0.29 },
  };
}

function buildLiverMesh(): OrganMeshSpec {
  // 1. Anatomically wedged Right-Upper-Quadrant Liver (dominant dome Right Lobe + tapered Left Lobe + Falciform Cleft)
  const liverBody = createSculptedSphere(36, 44, (nx, ny, nz) => {
    // t = 0 at far anatomical right lateral dome (-X), t = 1 at medial left lobe tip (+X)
    const t = (nx + 1) * 0.5;

    // Thick right dome tapering smoothly into a triangular anterior wedge across the midline
    const thicknessY = 0.132 * (1 - 0.68 * Math.pow(t, 1.28));
    const thicknessZ = 0.106 * (1 - 0.46 * Math.pow(t, 1.25));

    const x = -0.158 + nx * 0.236; // spans ~[-0.394, +0.078]

    // Rounded superior diaphragmatic dome peaking cleanly at y ~ +0.014 (below right lung floor at +0.045!)
    let y = -0.118 + ny * thicknessY + (1 - t) * 0.022;
    // Oblique sharp anterior-inferior costal margin & concave visceral underside
    if (ny < 0) {
      y += Math.pow(t, 0.92) * 0.082 * (-ny);
      // Concave renal/visceral impression posteriorly underneath right lobe
      const visceralScoop =
        smoothstep(0.05, 0.78, -nz) *
        smoothstep(0.75, 0.12, t) *
        Math.pow(-ny, 0.85);
      y += visceralScoop * 0.042;
    }

    // Smooth anterior diaphragmatic convexity; flatten posterior caval bed slightly
    let z = 0.078 + nz * thicknessZ - Math.pow(t, 1.7) * 0.016;
    if (nz < -0.35 && t > 0.25 && t < 0.75) {
      // Gentle posterior IVC groove so liver hugs the vena cava cleanly without clipping
      z += smoothstep(-0.35, -0.95, nz) * 0.018;
    }

    // Sculpted Falciform Ligament Cleft dividing Right Lobe (-X) and Left Lobe (+X) near t = 0.68 (x ≈ -0.055)
    const falciformDist = Math.abs(t - 0.68);
    const falciformAnt = smoothstep(-0.1, 0.65, nz) * smoothstep(-0.75, 0.65, ny);
    const falciformGroove = Math.exp(-Math.pow(falciformDist / 0.055, 2)) * falciformAnt;
    z -= falciformGroove * 0.016;
    y -= falciformGroove * 0.004;

    // Subtle crisp lower border bevel
    const sharpEdge = Math.exp(-Math.pow((ny + 0.55) / 0.22, 2)) * smoothstep(0.2, 0.85, nz);
    z += sharpEdge * 0.008;

    const cavity = clamp(0.78 - falciformGroove * 0.62 - (ny < -0.35 && nz < 0 ? 0.22 : 0), 0.10, 0.94);
    const subTint = falciformGroove > 0.48 ? 0.24 : 0.0;

    return {
      pos: [x, y, z],
      detail: [cavity, subTint, 0.8, t],
    };
  });

  // 2. Distinct Pear-Shaped Gallbladder nestled along the inferior visceral border of the Right Lobe
  const gallbladder = createSculptedSphere(18, 22, (nx, ny, nz) => {
    // Pear profile: wider rounded fundus anteriorly-inferiorly (ny < 0), tapering to cystic neck superior-posteriorly (ny > 0)
    const pearProfile = ny < 0 ? 1 + 0.28 * Math.abs(ny) : 1 - 0.58 * Math.pow(ny, 1.15);
    const lx = nx * 0.024 * pearProfile;
    const ly = ny * 0.048;
    const lz = nz * 0.023 * pearProfile;

    // Tilt neck upward-posteriorly-medially toward porta hepatis
    const cosA = Math.cos(-0.62);
    const sinA = Math.sin(-0.62);
    const rx = lx * cosA - ly * sinA;
    const ry0 = lx * sinA + ly * cosA;
    const cosB = Math.cos(0.48);
    const sinB = Math.sin(0.48);
    const ry = ry0 * cosB - lz * sinB;
    const rz = ry0 * sinB + lz * cosB;

    return {
      pos: [-0.148 + rx, -0.208 + ry, 0.108 + rz],
      detail: [0.82, -0.74, 0.7, 0.5],
    };
  });

  // Delicate falciform ligament membrane fold peeking on anterior cleft
  const falciformCrest = createSmoothTube(
    [
      [-0.072, -0.012, 0.132],
      [-0.072, -0.072, 0.152],
      [-0.072, -0.142, 0.140],
    ],
    [0.0055, 0.006, 0.005],
    { radialSegments: 8, samplesPerSegment: 3, subTint: 0.34, motionStart: 0.7, motionEnd: 0.7 },
  );

  return {
    id: 'liver',
    mesh: mergeMeshes([liverBody, gallbladder, falciformCrest]),
    center: [-0.175, -0.112, 0.082],
    pickSpheres: [
      { center: [-0.225, -0.118, 0.082], radius: 0.165 },
      { center: [-0.045, -0.068, 0.092], radius: 0.105 },
    ],
    focusPreset: { yaw: -0.46, pitch: 0.06, distance: 1.95, targetY: -0.11 },
  };
}

function buildKidneysMesh(): OrganMeshSpec {
  const buildKidneyUnit = (side: -1 | 1, yCenter: number): MeshData[] => {
    // 1. Authentic Reniform (Bean-Shaped) Retroperitoneal Kidney with concave medial Hilum
    const bean = createSculptedSphere(28, 34, (nx, ny, nz) => {
      const medialSigned = side * nx; // <0 = medial hilum side, >0 = lateral convex border
      // Deep medial hilum recess centered at mid-height
      const hilumMask = smoothstep(0.08, -0.82, medialSigned) * Math.exp(-ny * ny * 3.6);
      const hilumIndent = hilumMask * 0.042;
      // Classic gentle bean arc curving medially at superior & inferior poles
      const poleCurve = -side * (1 - ny * ny) * 0.022;
      // Subtle smooth cortical lobulation
      const lobule = 0.0020 * Math.sin(ny * 10.5 + nz * 4.0) * smoothstep(-0.2, 0.7, medialSigned);

      let lx = nx * 0.064 + poleCurve + side * hilumIndent + side * lobule;
      let ly = ny * 0.104;
      let lz = nz * 0.046 * (1 - hilumMask * 0.22);

      // Authentic slight anatomical tilt: upper pole angled slightly medially (~11 deg)
      const tilt = side * 0.19;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const rx = lx * cosT - ly * sinT;
      const ry = lx * sinT + ly * cosT;

      // Slight coronal rotation so medial hilum faces anterior-medially (~18 deg)
      const yaw = side * 0.30;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const fx = rx * cosY + lz * sinY;
      const fz = -rx * sinY + lz * cosY;

      const cavity = clamp(0.76 - hilumMask * 0.58 + lobule * 30, 0.12, 0.94);
      return {
        pos: [side * 0.215 + fx, yCenter + ry, -0.112 + fz],
        detail: [cavity, 0.0, 0.85, (ny + 1) * 0.5],
      };
    });

    // 2. Sculpted Triangular / Crescentic Suprarenal (Adrenal) Gland capping the upper-medial pole
    const adrenal = createSculptedSphere(16, 20, (nx, ny, nz) => {
      // Right adrenal (-1) is pyramidal/triangular; Left adrenal (+1) is semilunar/crescentic
      const apexPinch = ny > 0 ? 1 - 0.68 * Math.pow(ny, 1.1) : 1 + 0.16 * Math.abs(ny);
      const lx = nx * 0.042 * apexPinch;
      let ly = ny * (side === -1 ? 0.032 : 0.028);
      // Concave base hugging kidney's rounded upper pole
      if (ny < -0.2) {
        ly += smoothstep(-0.2, -0.95, ny) * (1 - nx * nx * 0.7) * 0.012;
      }
      const lz = nz * 0.025 * (ny > 0 ? 1 - 0.45 * ny : 1.0);
      return {
        pos: [side * 0.190 + lx, yCenter + 0.112 + ly, -0.106 + lz],
        detail: [0.80, 0.64, 0.6, 0.9],
      };
    });

    // 3. Funnel-shaped Renal Pelvis transitioning into a graceful curved Ureter descending toward pelvis
    const ureter = createSmoothTube(
      [
        [side * 0.172, yCenter - 0.002, -0.104], // Renal pelvis emerging from hilum
        [side * 0.145, yCenter - 0.048, -0.095],
        [side * 0.132, yCenter - 0.165, -0.082],
        [side * 0.120, -0.68, -0.056],
        [side * 0.096, -0.87, -0.024], // Pelvic brim toward bladder
      ],
      [0.017, 0.011, 0.0085, 0.008, 0.0075],
      {
        radialSegments: 10,
        samplesPerSegment: 5,
        subTint: -0.46,
        motionStart: 0.4,
        motionEnd: 0.15,
      },
    );

    // 4. Short Renal Artery & Renal Vein bridging horizontally from hilum to central great vessels
    const aortaX = 0.016;
    const ivcX = -0.044;
    const renalArtery = createSmoothTube(
      [
        [aortaX, yCenter + 0.012, -0.042],
        [lerp(aortaX, side * 0.165, 0.55), yCenter + 0.010, -0.078],
        [side * 0.172, yCenter + 0.008, -0.106],
      ],
      [0.0115, 0.0105, 0.0095],
      { radialSegments: 10, samplesPerSegment: 4, subTint: 0.78, motionStart: 0.35, motionEnd: 0.25 },
    );
    const renalVein = createSmoothTube(
      [
        [ivcX, yCenter - 0.008, -0.030],
        [lerp(ivcX, side * 0.165, 0.52), yCenter - 0.010, -0.068],
        [side * 0.172, yCenter - 0.010, -0.098],
      ],
      [0.013, 0.0115, 0.0105],
      { radialSegments: 10, samplesPerSegment: 4, subTint: -0.78, motionStart: 0.2, motionEnd: 0.2 },
    );

    return [bean, adrenal, ureter, renalArtery, renalVein];
  };

  // Right kidney (-X) authentically sits slightly inferior to Left kidney (+X) beneath the liver
  const rightUnit = buildKidneyUnit(-1, -0.378);
  const leftUnit = buildKidneyUnit(1, -0.316);

  return {
    id: 'kidneys',
    mesh: mergeMeshes([...rightUnit, ...leftUnit]),
    center: [0, -0.345, -0.11],
    pickSpheres: [
      { center: [-0.215, -0.378, -0.112], radius: 0.128 },
      { center: [0.215, -0.316, -0.112], radius: 0.128 },
    ],
    focusPreset: { yaw: 2.74, pitch: 0.10, distance: 2.05, targetY: -0.34 },
  };
}

function buildVascularMesh(): OrganMeshSpec {
  const vessels: MeshData[] = [];

  // -------------------- ARTERIAL TREE (subTint = +0.85, systolic pulse wave!) --------------------
  // 1. Thoracic & Abdominal Aorta (slightly left of midline, curving organically along spine)
  vessels.push(
    createSmoothTube(
      [
        [0.036, 0.345, -0.060],
        [0.034, 0.190, -0.068],
        [0.026, 0.010, -0.060],
        [0.020, -0.200, -0.048],
        [0.015, -0.420, -0.036],
        [0.008, -0.598, -0.026],
      ],
      [0.025, 0.024, 0.023, 0.022, 0.0205, 0.019],
      {
        radialSegments: 14,
        samplesPerSegment: 5,
        subTint: 0.85,
        motionStart: 1.0,
        motionEnd: 1.0,
        flowStart: 0.12,
        flowEnd: 0.72,
      },
    ),
  );

  // 2. Right & Left Common -> External Iliac Arteries + Internal Iliac branches
  vessels.push(
    createSmoothTube(
      [
        [0.008, -0.595, -0.026],
        [-0.062, -0.705, -0.018],
        [-0.142, -0.838, -0.002],
        [-0.192, -0.968, 0.016],
      ],
      [0.0165, 0.0145, 0.013, 0.0115],
      { radialSegments: 12, samplesPerSegment: 5, subTint: 0.85, motionStart: 1.0, motionEnd: 0.9, flowStart: 0.72, flowEnd: 1.0 },
    ),
    createSmoothTube(
      [
        [-0.088, -0.745, -0.014],
        [-0.095, -0.835, -0.038],
        [-0.082, -0.915, -0.052],
      ],
      [0.0095, 0.008, 0.0065],
      { radialSegments: 8, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.85, motionEnd: 0.7, flowStart: 0.82, flowEnd: 0.98 },
    ),
    createSmoothTube(
      [
        [0.008, -0.595, -0.026],
        [0.074, -0.705, -0.018],
        [0.152, -0.838, -0.002],
        [0.200, -0.968, 0.016],
      ],
      [0.0165, 0.0145, 0.013, 0.0115],
      { radialSegments: 12, samplesPerSegment: 5, subTint: 0.85, motionStart: 1.0, motionEnd: 0.9, flowStart: 0.72, flowEnd: 1.0 },
    ),
    createSmoothTube(
      [
        [0.098, -0.745, -0.014],
        [0.102, -0.835, -0.038],
        [0.088, -0.915, -0.052],
      ],
      [0.0095, 0.008, 0.0065],
      { radialSegments: 8, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.85, motionEnd: 0.7, flowStart: 0.82, flowEnd: 0.98 },
    ),
  );

  // 3. Ascending Right & Left Carotid Arteries curving smoothly up the neck toward skull base
  vessels.push(
    createSmoothTube(
      [
        [-0.046, 0.532, 0.022],
        [-0.064, 0.675, 0.012],
        [-0.068, 0.835, 0.002],
        [-0.056, 0.985, -0.006],
        [-0.042, 1.095, 0.004],
      ],
      [0.0115, 0.0105, 0.0095, 0.0085, 0.007],
      { radialSegments: 10, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.95, motionEnd: 0.75, flowStart: 0.16, flowEnd: 0.54 },
    ),
    createSmoothTube(
      [
        [0.044, 0.542, 0.002],
        [0.062, 0.680, 0.006],
        [0.068, 0.835, 0.002],
        [0.056, 0.985, -0.006],
        [0.042, 1.095, 0.004],
      ],
      [0.011, 0.010, 0.0095, 0.0085, 0.007],
      { radialSegments: 10, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.95, motionEnd: 0.75, flowStart: 0.16, flowEnd: 0.54 },
    ),
  );

  // 4. Right & Left Subclavian -> Axillary Arterial Arches sweeping over upper thorax into shoulders
  vessels.push(
    createSmoothTube(
      [
        [-0.046, 0.532, 0.022],
        [-0.145, 0.578, 0.010],
        [-0.285, 0.558, -0.002],
        [-0.435, 0.492, -0.008],
      ],
      [0.012, 0.011, 0.010, 0.0085],
      { radialSegments: 10, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.9, motionEnd: 0.7, flowStart: 0.16, flowEnd: 0.52 },
    ),
    createSmoothTube(
      [
        [0.094, 0.528, -0.026],
        [0.185, 0.574, -0.010],
        [0.305, 0.554, -0.002],
        [0.435, 0.492, -0.008],
      ],
      [0.0115, 0.0105, 0.0098, 0.0085],
      { radialSegments: 10, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.9, motionEnd: 0.7, flowStart: 0.16, flowEnd: 0.52 },
    ),
  );

  // 5. Celiac & Superior Mesenteric Visceral Branches (short anterior abdominal arterial trunks)
  vessels.push(
    createSmoothTube(
      [
        [0.022, -0.145, -0.048],
        [0.008, -0.155, -0.008],
        [-0.065, -0.142, 0.022], // Hepatic branch
      ],
      [0.0105, 0.009, 0.007],
      { radialSegments: 8, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.9, motionEnd: 0.7, flowStart: 0.45, flowEnd: 0.62 },
    ),
    createSmoothTube(
      [
        [0.018, -0.225, -0.044],
        [0.022, -0.285, -0.002],
        [0.012, -0.375, 0.020], // Superior mesenteric arc
      ],
      [0.0105, 0.009, 0.007],
      { radialSegments: 8, samplesPerSegment: 4, subTint: 0.85, motionStart: 0.9, motionEnd: 0.7, flowStart: 0.50, flowEnd: 0.68 },
    ),
  );

  // -------------------- VENOUS TREE (subTint = -0.85, calm laminar venous return) --------------------
  // 6. Inferior Vena Cava (IVC) ascending parallel to aorta on patient's right (-X) into Right Atrium
  vessels.push(
    createSmoothTube(
      [
        [-0.038, -0.628, -0.024],
        [-0.044, -0.445, -0.028],
        [-0.048, -0.245, -0.032],
        [-0.046, -0.045, -0.018],
        [-0.036, 0.115, 0.016],
        [-0.022, 0.192, 0.044],
      ],
      [0.0205, 0.0215, 0.0225, 0.0235, 0.024, 0.0245],
      { radialSegments: 14, samplesPerSegment: 5, subTint: -0.85, motionStart: 0.1, motionEnd: 0.15, flowStart: 0.5, flowEnd: 0.5 },
    ),
  );

  // 7. Right & Left Common -> External Iliac Veins paired with iliac arteries
  vessels.push(
    createSmoothTube(
      [
        [-0.038, -0.628, -0.024],
        [-0.106, -0.745, -0.024],
        [-0.172, -0.875, -0.012],
        [-0.216, -0.978, 0.006],
      ],
      [0.016, 0.014, 0.0125, 0.011],
      { radialSegments: 11, samplesPerSegment: 5, subTint: -0.85, motionStart: 0.1, motionEnd: 0.1 },
    ),
    createSmoothTube(
      [
        [-0.038, -0.628, -0.024],
        [0.045, -0.728, -0.028],
        [0.125, -0.858, -0.014],
        [0.178, -0.978, 0.005],
      ],
      [0.016, 0.014, 0.0125, 0.011],
      { radialSegments: 11, samplesPerSegment: 5, subTint: -0.85, motionStart: 0.1, motionEnd: 0.1 },
    ),
  );

  // 8. Right & Left Brachiocephalic Veins converging into Superior Vena Cava
  vessels.push(
    createSmoothTube(
      [
        [-0.048, 0.432, 0.030],
        [-0.078, 0.502, 0.032],
        [-0.105, 0.548, 0.028],
      ],
      [0.0175, 0.016, 0.015],
      { radialSegments: 12, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.1, motionEnd: 0.1 },
    ),
    createSmoothTube(
      [
        [-0.048, 0.432, 0.030],
        [0.012, 0.486, 0.054], // Sweeps anteriorly across aortic arch branches!
        [0.070, 0.526, 0.042],
        [0.106, 0.548, 0.026],
      ],
      [0.0165, 0.0155, 0.0145, 0.014],
      { radialSegments: 12, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.1, motionEnd: 0.1 },
    ),
  );

  // 9. Right & Left Internal Jugular Veins flanking the carotid arteries
  vessels.push(
    createSmoothTube(
      [
        [-0.080, 1.025, -0.010],
        [-0.095, 0.848, 0.002],
        [-0.104, 0.678, 0.018],
        [-0.105, 0.548, 0.028],
      ],
      [0.0085, 0.010, 0.0115, 0.013],
      { radialSegments: 10, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.08, motionEnd: 0.1 },
    ),
    createSmoothTube(
      [
        [0.080, 1.025, -0.010],
        [0.095, 0.848, 0.002],
        [0.104, 0.678, 0.018],
        [0.106, 0.548, 0.026],
      ],
      [0.0085, 0.010, 0.0115, 0.013],
      { radialSegments: 10, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.08, motionEnd: 0.1 },
    ),
  );

  // 10. Right & Left Subclavian Veins sweeping gracefully out toward shoulders
  vessels.push(
    createSmoothTube(
      [
        [-0.105, 0.548, 0.028],
        [-0.225, 0.552, 0.028],
        [-0.358, 0.514, 0.016],
        [-0.452, 0.464, 0.006],
      ],
      [0.0135, 0.012, 0.0105, 0.0085],
      { radialSegments: 10, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.1, motionEnd: 0.08 },
    ),
    createSmoothTube(
      [
        [0.106, 0.548, 0.026],
        [0.225, 0.552, 0.028],
        [0.358, 0.514, 0.016],
        [0.452, 0.464, 0.006],
      ],
      [0.0135, 0.012, 0.0105, 0.0085],
      { radialSegments: 10, samplesPerSegment: 4, subTint: -0.85, motionStart: 0.1, motionEnd: 0.08 },
    ),
  );

  return {
    id: 'vascular',
    mesh: mergeMeshes(vessels),
    center: [-0.01, -0.25, -0.03],
    pickSpheres: [
      { center: [-0.01, -0.18, -0.04], radius: 0.115 },
      { center: [-0.01, -0.58, -0.025], radius: 0.135 },
      { center: [-0.145, -0.83, -0.006], radius: 0.115 },
      { center: [0.145, -0.83, -0.006], radius: 0.115 },
      { center: [-0.082, 0.78, 0.005], radius: 0.075 },
      { center: [0.082, 0.78, 0.005], radius: 0.075 },
    ],
    focusPreset: { yaw: 0.38, pitch: 0.05, distance: 2.35, targetY: -0.22 },
  };
}

function buildSkinMesh(): OrganMeshSpec {
  // Subtle translucent dermal contour shell slightly offset outside the sculpted torso
  const dermalHalo = buildTorsoLoft(1.042, 52);
  return {
    id: 'skin',
    mesh: dermalHalo,
    center: [-0.46, 0.44, 0.16],
    // Clickable upper shoulder/scapular dermal zones (never blocks central internal organs)
    pickSpheres: [
      { center: [-0.56, 0.52, 0.04], radius: 0.185 },
      { center: [0.56, 0.52, 0.04], radius: 0.185 },
    ],
    focusPreset: { yaw: -0.68, pitch: 0.16, distance: 2.65, targetY: 0.34 },
    isShellOverlay: true,
  };
}

export function buildAnatomySceneGeometry(): AnatomySceneGeometry {
  const torsoShell = buildTorsoLoft(1.0, 60);
  const referenceLines = buildAnatomicalReferenceLines();

  const organs: Record<OrganId, OrganMeshSpec> = {
    brain: buildBrainMesh(),
    lungs: buildLungsMesh(),
    heart: buildHeartMesh(),
    liver: buildLiverMesh(),
    kidneys: buildKidneysMesh(),
    vascular: buildVascularMesh(),
    skin: buildSkinMesh(),
  };

  return {
    torsoShell,
    referenceLines,
    organs,
  };
}
