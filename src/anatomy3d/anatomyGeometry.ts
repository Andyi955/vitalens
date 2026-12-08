import type { OrganId } from '@shared/types';
import { type Vec3, vec3Add, vec3Cross, vec3Normalize, vec3Scale, vec3Sub } from './math3d';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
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
// Core Procedural Mesh Utilities
// ---------------------------------------------------------------------------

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

export function mergeMeshes(meshes: MeshData[]): MeshData {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const m of meshes) {
    totalVerts += m.positions.length / 3;
    totalIndices += m.indices.length;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIndices);

  let vertOffset = 0;
  let idxOffset = 0;
  for (const m of meshes) {
    positions.set(m.positions, vertOffset * 3);
    normals.set(m.normals, vertOffset * 3);
    for (let i = 0; i < m.indices.length; i++) {
      indices[idxOffset + i] = m.indices[i] + vertOffset;
    }
    vertOffset += m.positions.length / 3;
    idxOffset += m.indices.length;
  }

  return { positions, normals, indices };
}

function createDeformedSphere(
  latSegments: number,
  lonSegments: number,
  deform: (nx: number, ny: number, nz: number, theta: number, phi: number) => Vec3,
): MeshData {
  const posList: number[] = [];
  const idxList: number[] = [];

  for (let lat = 0; lat <= latSegments; lat++) {
    const theta = (lat * Math.PI) / latSegments;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let lon = 0; lon <= lonSegments; lon++) {
      const phi = (lon * 2 * Math.PI) / lonSegments;
      const nx = sinT * Math.cos(phi);
      const ny = cosT;
      const nz = sinT * Math.sin(phi);
      const [px, py, pz] = deform(nx, ny, nz, theta, phi);
      posList.push(px, py, pz);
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

  const positions = new Float32Array(posList);
  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, indices };
}

function createTubeAlongCurve(
  points: Vec3[],
  radii: number[],
  radialSegments = 12,
): MeshData {
  const posList: number[] = [];
  const idxList: number[] = [];

  const nPts = points.length;
  for (let i = 0; i < nPts; i++) {
    const p = points[i];
    const r = radii[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(nPts - 1, i + 1)];
    const tangent = vec3Normalize(vec3Sub(next, prev));

    const refUp: Vec3 = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const side = vec3Normalize(vec3Cross(tangent, refUp));
    const binorm = vec3Normalize(vec3Cross(side, tangent));

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j * 2 * Math.PI) / radialSegments;
      const ca = Math.cos(angle) * r;
      const sa = Math.sin(angle) * r;
      const offset = vec3Add(vec3Scale(side, ca), vec3Scale(binorm, sa));
      const v = vec3Add(p, offset);
      posList.push(v[0], v[1], v[2]);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < nPts - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idxList.push(a, b, d);
      idxList.push(d, b, c);
    }
  }

  const positions = new Float32Array(posList);
  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, indices };
}

// ---------------------------------------------------------------------------
// Human Torso + Shoulders + Neck + Cranium Fresnel Glass Silhouette
// ---------------------------------------------------------------------------

interface LoftRing {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  zOffset?: number;
  chestNotch?: number;
  shoulderFlatten?: number;
}

const TORSO_PROFILE: LoftRing[] = [
  // Pelvis / hips base (closed gently at bottom)
  { y: -1.06, rx: 0.04, rzFront: 0.03, rzBack: 0.03 },
  { y: -1.02, rx: 0.41, rzFront: 0.24, rzBack: 0.25 },
  { y: -0.92, rx: 0.47, rzFront: 0.27, rzBack: 0.28 },
  { y: -0.78, rx: 0.46, rzFront: 0.26, rzBack: 0.26 },
  // Natural waist
  { y: -0.60, rx: 0.40, rzFront: 0.24, rzBack: 0.23 },
  { y: -0.44, rx: 0.42, rzFront: 0.25, rzBack: 0.24 },
  // Lower ribcage / abdomen transition
  { y: -0.24, rx: 0.47, rzFront: 0.27, rzBack: 0.25 },
  { y: -0.02, rx: 0.51, rzFront: 0.29, rzBack: 0.26 },
  // Mid-chest & pectoral sweep
  { y: 0.18, rx: 0.54, rzFront: 0.30, rzBack: 0.26, chestNotch: 0.02 },
  { y: 0.36, rx: 0.60, rzFront: 0.29, rzBack: 0.26, chestNotch: 0.022 },
  // Broad anatomical shoulders / deltoid curve
  { y: 0.50, rx: 0.72, rzFront: 0.25, rzBack: 0.24, shoulderFlatten: 0.08 },
  { y: 0.60, rx: 0.70, rzFront: 0.22, rzBack: 0.22, shoulderFlatten: 0.06 },
  // Trapezius slope to neck base
  { y: 0.68, rx: 0.46, rzFront: 0.18, rzBack: 0.19 },
  { y: 0.75, rx: 0.23, rzFront: 0.16, rzBack: 0.16 },
  // Neck column
  { y: 0.84, rx: 0.175, rzFront: 0.155, rzBack: 0.16, zOffset: 0.01 },
  { y: 0.93, rx: 0.17, rzFront: 0.16, rzBack: 0.16, zOffset: 0.015 },
  // Jawline & chin contour
  { y: 1.00, rx: 0.21, rzFront: 0.24, rzBack: 0.19, zOffset: 0.025 },
  { y: 1.08, rx: 0.245, rzFront: 0.265, rzBack: 0.23, zOffset: 0.02 },
  // Mid-cranium / cheekbones / brow
  { y: 1.18, rx: 0.26, rzFront: 0.275, rzBack: 0.27, zOffset: 0.01 },
  { y: 1.29, rx: 0.255, rzFront: 0.265, rzBack: 0.275, zOffset: 0.0 },
  { y: 1.38, rx: 0.20, rzFront: 0.215, rzBack: 0.22, zOffset: -0.005 },
  { y: 1.44, rx: 0.11, rzFront: 0.12, rzBack: 0.12, zOffset: -0.005 },
  { y: 1.465, rx: 0.012, rzFront: 0.012, rzBack: 0.012, zOffset: -0.005 },
];

function buildTorsoLoft(scaleFactor = 1.0, radialSegments = 48): MeshData {
  const posList: number[] = [];
  const idxList: number[] = [];

  for (let rIdx = 0; rIdx < TORSO_PROFILE.length; rIdx++) {
    const ring = TORSO_PROFILE[rIdx];
    const zOff = ring.zOffset ?? 0;

    for (let s = 0; s <= radialSegments; s++) {
      const phi = (s * 2 * Math.PI) / radialSegments;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const rzBase = sinP >= 0 ? ring.rzFront : ring.rzBack;
      let rx = ring.rx * scaleFactor;
      let rz = rzBase * scaleFactor;

      // Subtle sternum midline depression & spinal groove for crisp anatomical silhouette
      const midlineFactor = Math.pow(Math.abs(sinP), 4);
      if (ring.chestNotch && sinP > 0) {
        rz -= ring.chestNotch * midlineFactor * scaleFactor;
      }
      if (sinP < 0 && ring.y > -0.7 && ring.y < 0.65) {
        rz -= 0.024 * midlineFactor * scaleFactor;
      }
      // Slight deltoid sculpting at shoulder level
      if (ring.shoulderFlatten) {
        rx *= 1 + ring.shoulderFlatten * Math.pow(Math.abs(cosP), 3) * 0.45;
      }

      const x = cosP * rx;
      const y = ring.y * (1 + (scaleFactor - 1) * 0.45);
      const z = sinP * rz + zOff;
      posList.push(x, y, z);
    }
  }

  const stride = radialSegments + 1;
  for (let rIdx = 0; rIdx < TORSO_PROFILE.length - 1; rIdx++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = rIdx * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idxList.push(a, b, d);
      idxList.push(d, b, c);
    }
  }

  const positions = new Float32Array(posList);
  const indices = new Uint16Array(idxList);
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, indices };
}

/**
 * Precision anatomical calibration overlay: ribcage arcs, sternum midline,
 * clavicles, spine trace, and cranial reference meridian.
 */
function buildAnatomicalReferenceLines(): LineGeometryData {
  const segs: number[] = [];
  const pushLine = (a: Vec3, b: Vec3) => {
    segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  };

  // 6 pairs of curved ribcage reference arcs
  const ribLevels = [
    { y: 0.44, rx: 0.45, rz: 0.23, frontStop: 0.24 },
    { y: 0.35, rx: 0.47, rz: 0.25, frontStop: 0.20 },
    { y: 0.26, rx: 0.48, rz: 0.26, frontStop: 0.18 },
    { y: 0.16, rx: 0.47, rz: 0.26, frontStop: 0.22 },
    { y: 0.06, rx: 0.45, rz: 0.245, frontStop: 0.32 },
    { y: -0.04, rx: 0.42, rz: 0.225, frontStop: 0.46 },
  ];

  const arcSteps = 18;
  for (const rib of ribLevels) {
    for (const side of [-1, 1]) {
      let prev: Vec3 | null = null;
      for (let k = 0; k <= arcSteps; k++) {
        const t = k / arcSteps;
        // Angle sweeps from posterior spine to anterior costal margin
        const angle = -Math.PI * 0.46 + t * (Math.PI * 0.92 - rib.frontStop);
        const x = side * Math.cos(angle) * rib.rx;
        const z = Math.sin(angle) * rib.rz;
        const yDrop = -Math.max(0, Math.sin(angle)) * 0.045;
        const pt: Vec3 = [x, rib.y + yDrop, z];
        if (prev) pushLine(prev, pt);
        prev = pt;
      }
    }
  }

  // Clavicle graceful S-curves (left & right)
  for (const side of [-1, 1]) {
    let prev: Vec3 | null = null;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const x = side * (0.04 + t * 0.56);
      const y = 0.57 + Math.sin(t * Math.PI) * 0.032 - t * 0.015;
      const z = 0.185 - t * 0.14 + Math.sin(t * Math.PI) * 0.035;
      const pt: Vec3 = [x, y, z];
      if (prev) pushLine(prev, pt);
      prev = pt;
    }
  }

  // Anterior sternum vertical trace
  for (let k = 0; k < 10; k++) {
    const t0 = k / 10;
    const t1 = (k + 1) / 10;
    const y0 = 0.55 - t0 * 0.46;
    const y1 = 0.55 - t1 * 0.46;
    const z0 = 0.21 + Math.sin(t0 * Math.PI) * 0.055;
    const z1 = 0.21 + Math.sin(t1 * Math.PI) * 0.055;
    pushLine([0, y0, z0], [0, y1, z1]);
  }

  // Posterior spinal alignment trace + vertebral ticks
  for (let k = 0; k < 18; k++) {
    const t0 = k / 18;
    const t1 = (k + 1) / 18;
    const y0 = 0.86 - t0 * 1.62;
    const y1 = 0.86 - t1 * 1.62;
    const z0 = -0.17 - Math.sin(t0 * Math.PI) * 0.06;
    const z1 = -0.17 - Math.sin(t1 * Math.PI) * 0.06;
    pushLine([0, y0, z0], [0, y1, z1]);
    if (k % 2 === 0) {
      pushLine([-0.03, y0, z0], [0.03, y0, z0]);
    }
  }

  // Subtle cranial horizontal calibration halo
  const haloSegs = 28;
  for (let k = 0; k < haloSegs; k++) {
    const a0 = (k * 2 * Math.PI) / haloSegs;
    const a1 = ((k + 1) * 2 * Math.PI) / haloSegs;
    pushLine(
      [Math.cos(a0) * 0.268, 1.22, Math.sin(a0) * 0.278],
      [Math.cos(a1) * 0.268, 1.22, Math.sin(a1) * 0.278],
    );
  }

  return { positions: new Float32Array(segs) };
}

// ---------------------------------------------------------------------------
// 7 Individually Sculpted, Smooth-Shaded, Clickable 3D Organs
// ---------------------------------------------------------------------------

function buildBrainMesh(): OrganMeshSpec {
  const buildHemisphere = (side: -1 | 1): MeshData =>
    createDeformedSphere(18, 22, (nx, ny, nz, _theta, phi) => {
      // Subtle cortical gyri undulation
      const gyri =
        1 +
        0.045 * Math.sin(nx * 13 + ny * 9) * Math.cos(nz * 11) +
        0.025 * Math.sin(phi * 6 + ny * 12);

      // Medial longitudinal fissure flattening near x=0
      let lx = nx * 0.095;
      if (side * nx < 0) {
        lx *= 0.38;
      }
      const x = side * 0.066 + lx * gyri;
      const y = 1.225 + ny * 0.115 * gyri - (nz > 0.3 ? 0.012 * nz : 0);
      const z = 0.005 + nz * 0.165 * gyri;
      return [x, y, z];
    });

  const cerebellum = createDeformedSphere(12, 16, (nx, ny, nz) => [
    nx * 0.115,
    1.095 + ny * 0.052,
    -0.095 + nz * 0.065,
  ]);

  const brainstem = createTubeAlongCurve(
    [
      [0, 1.13, -0.025],
      [0, 1.05, -0.032],
      [0, 0.96, -0.038],
    ],
    [0.038, 0.031, 0.026],
    10,
  );

  return {
    id: 'brain',
    mesh: mergeMeshes([buildHemisphere(-1), buildHemisphere(1), cerebellum, brainstem]),
    center: [0, 1.2, 0],
    pickSpheres: [{ center: [0, 1.21, 0], radius: 0.21 }],
    focusPreset: { yaw: 0.28, pitch: 0.14, distance: 1.85, targetY: 1.18 },
  };
}

function buildLungsMesh(): OrganMeshSpec {
  const buildLung = (side: -1 | 1): MeshData =>
    createDeformedSphere(20, 22, (nx, ny, nz) => {
      // Taper upper apex, flare diaphragmatic base
      const apexTaper = ny > 0 ? 1 - 0.56 * Math.pow(ny, 1.5) : 1 + 0.18 * Math.abs(ny);
      const widthBase = side === 1 ? 0.165 : 0.182; // Left lung (+X) slightly narrower for cardiac notch
      let lx = nx * widthBase * apexTaper;

      // Medial concavity (especially pronounced on anatomical left lung for the heart)
      if (side * nx < 0) {
        lx *= side === 1 ? 0.52 : 0.72;
        if (side === 1 && ny < 0.1 && ny > -0.65 && nz > -0.2) {
          lx += 0.055 * (1 - Math.abs(ny + 0.25));
        }
      }

      // Concave diaphragmatic floor
      let ly = ny * 0.275;
      if (ny < -0.55) {
        ly += 0.042 * (1 - nx * nx - nz * nz);
      }

      const lz = nz * 0.145 * (ny > 0 ? 1 - 0.35 * ny : 1.05);
      const xCenter = side * 0.235;
      return [xCenter + lx, 0.24 + ly, -0.015 + lz];
    });

  // Trachea & mainstem bronchi fork
  const trachea = createTubeAlongCurve(
    [
      [0, 0.65, -0.02],
      [0, 0.48, -0.025],
      [0, 0.39, -0.03],
    ],
    [0.026, 0.025, 0.024],
    10,
  );
  const rightBronchus = createTubeAlongCurve(
    [
      [0, 0.39, -0.03],
      [-0.08, 0.34, -0.025],
      [-0.15, 0.30, -0.02],
    ],
    [0.021, 0.018, 0.015],
    8,
  );
  const leftBronchus = createTubeAlongCurve(
    [
      [0, 0.39, -0.03],
      [0.085, 0.345, -0.025],
      [0.16, 0.305, -0.02],
    ],
    [0.021, 0.018, 0.015],
    8,
  );

  return {
    id: 'lungs',
    mesh: mergeMeshes([buildLung(-1), buildLung(1), trachea, rightBronchus, leftBronchus]),
    center: [0, 0.24, -0.01],
    pickSpheres: [
      { center: [-0.24, 0.23, -0.01], radius: 0.23 },
      { center: [0.25, 0.23, -0.01], radius: 0.22 },
    ],
    focusPreset: { yaw: -0.22, pitch: 0.08, distance: 2.25, targetY: 0.24 },
  };
}

function buildHeartMesh(): OrganMeshSpec {
  // Anatomically tilted conical-ovoid heart pointing inferior-left-anterior (+X, -Y, +Z)
  const heartBody = createDeformedSphere(20, 22, (nx, ny, nz) => {
    // Taper inferiorly toward cardiac apex
    const apexFactor = ny < 0 ? 1 - 0.42 * Math.abs(ny) : 1 + 0.08 * ny;
    let x = nx * 0.118 * apexFactor;
    let y = ny * 0.145;
    let z = nz * 0.105 * apexFactor;

    // Subtle interventricular sulcus indentation
    if (nz > 0.2) {
      z -= 0.014 * Math.exp(-Math.pow((nx - 0.15) * 4, 2));
    }

    // Rotate 28 deg around Z and 16 deg around X so apex points left-down-forward
    const cosZ = Math.cos(0.46);
    const sinZ = Math.sin(0.46);
    const rx = x * cosZ - y * sinZ;
    const ry = x * sinZ + y * cosZ;

    return [0.068 + rx, 0.175 + ry, 0.082 + z];
  });

  // Superior atrial/great-vessel crown
  const rightAtrium = createDeformedSphere(12, 14, (nx, ny, nz) => [
    -0.012 + nx * 0.062,
    0.255 + ny * 0.068,
    0.068 + nz * 0.062,
  ]);

  return {
    id: 'heart',
    mesh: mergeMeshes([heartBody, rightAtrium]),
    center: [0.065, 0.185, 0.08],
    pickSpheres: [{ center: [0.065, 0.185, 0.085], radius: 0.155 }],
    focusPreset: { yaw: 0.24, pitch: 0.05, distance: 1.9, targetY: 0.19 },
  };
}

function buildLiverMesh(): OrganMeshSpec {
  // Anatomical right upper quadrant wedge (-X = right side of body), tapering toward midline (+X)
  const liver = createDeformedSphere(18, 22, (nx, ny, nz) => {
    // Map nx in [-1, 1] -> right lobe thick (-X), left lobe thin wedge (+X)
    const t = (nx + 1) * 0.5; // 0 = far right lateral, 1 = medial left tip
    const thicknessY = 0.135 * (1 - 0.62 * Math.pow(t, 1.35));
    const thicknessZ = 0.125 * (1 - 0.42 * Math.pow(t, 1.2));

    const x = -0.155 + nx * 0.235;
    // Rounded superior dome matching diaphragm, angled visceral inferior border
    let y = -0.105 + ny * thicknessY + (1 - t) * 0.035;
    if (ny < 0) {
      y += t * 0.055;
    }
    const z = 0.072 + nz * thicknessZ - Math.pow(t, 2) * 0.025;
    return [x, y, z];
  });

  return {
    id: 'liver',
    mesh: liver,
    center: [-0.16, -0.095, 0.075],
    pickSpheres: [
      { center: [-0.21, -0.09, 0.08], radius: 0.175 },
      { center: [-0.04, -0.06, 0.085], radius: 0.11 },
    ],
    focusPreset: { yaw: -0.45, pitch: 0.06, distance: 2.05, targetY: -0.1 },
  };
}

function buildKidneysMesh(): OrganMeshSpec {
  const buildBean = (side: -1 | 1, yCenter: number): MeshData =>
    createDeformedSphere(16, 18, (nx, ny, nz) => {
      // Classic retroperitoneal bean curve with medial hilum indentation
      const hilumIndent = side * nx < 0 ? 0.036 * Math.exp(-ny * ny * 3.8) : 0;
      const curveX = (1 - ny * ny) * -side * 0.022;
      const x = side * 0.215 + nx * 0.064 + curveX + side * hilumIndent;
      const y = yCenter + ny * 0.105;
      const z = -0.115 + nz * 0.048;
      return [x, y, z];
    });

  // Right kidney (-X) sits slightly inferior to left kidney (+X) due to the liver
  const rightKidney = buildBean(-1, -0.355);
  const leftKidney = buildBean(1, -0.305);

  return {
    id: 'kidneys',
    mesh: mergeMeshes([rightKidney, leftKidney]),
    center: [0, -0.33, -0.11],
    pickSpheres: [
      { center: [-0.215, -0.355, -0.115], radius: 0.125 },
      { center: [0.215, -0.305, -0.115], radius: 0.125 },
    ],
    focusPreset: { yaw: 2.72, pitch: 0.1, distance: 2.1, targetY: -0.32 },
  };
}

function buildVascularMesh(): OrganMeshSpec {
  // Ascending aorta -> aortic arch -> descending thoracic & abdominal aorta
  const mainAorta = createTubeAlongCurve(
    [
      [0.035, 0.24, 0.065],
      [0.015, 0.35, 0.055],
      [-0.01, 0.43, 0.015],
      [0.028, 0.42, -0.045],
      [0.025, 0.26, -0.065],
      [0.018, 0.02, -0.055],
      [0.012, -0.24, -0.042],
      [0.008, -0.46, -0.03],
      [0.0, -0.60, -0.02],
    ],
    [0.03, 0.032, 0.031, 0.029, 0.028, 0.027, 0.026, 0.024, 0.023],
    12,
  );

  // Left & right common iliac arteries
  const rightIliac = createTubeAlongCurve(
    [
      [0.0, -0.59, -0.02],
      [-0.075, -0.72, -0.015],
      [-0.145, -0.87, -0.005],
      [-0.175, -0.98, 0.005],
    ],
    [0.021, 0.018, 0.016, 0.014],
    10,
  );
  const leftIliac = createTubeAlongCurve(
    [
      [0.0, -0.59, -0.02],
      [0.075, -0.72, -0.015],
      [0.145, -0.87, -0.005],
      [0.175, -0.98, 0.005],
    ],
    [0.021, 0.018, 0.016, 0.014],
    10,
  );

  // Renal arteries connecting aorta to kidney hila
  const rightRenalArtery = createTubeAlongCurve(
    [
      [0.01, -0.34, -0.04],
      [-0.09, -0.35, -0.08],
      [-0.18, -0.355, -0.11],
    ],
    [0.014, 0.012, 0.01],
    8,
  );
  const leftRenalArtery = createTubeAlongCurve(
    [
      [0.01, -0.31, -0.04],
      [0.10, -0.31, -0.08],
      [0.18, -0.305, -0.11],
    ],
    [0.014, 0.012, 0.01],
    8,
  );

  // Carotid ascending branches from aortic arch into neck
  const rightCarotid = createTubeAlongCurve(
    [
      [-0.005, 0.43, 0.01],
      [-0.055, 0.58, 0.005],
      [-0.068, 0.78, 0.0],
      [-0.065, 0.94, 0.0],
    ],
    [0.014, 0.012, 0.011, 0.009],
    8,
  );
  const leftCarotid = createTubeAlongCurve(
    [
      [0.022, 0.43, -0.01],
      [0.062, 0.59, 0.0],
      [0.07, 0.78, 0.0],
      [0.065, 0.94, 0.0],
    ],
    [0.014, 0.012, 0.011, 0.009],
    8,
  );

  return {
    id: 'vascular',
    mesh: mergeMeshes([
      mainAorta,
      rightIliac,
      leftIliac,
      rightRenalArtery,
      leftRenalArtery,
      rightCarotid,
      leftCarotid,
    ]),
    center: [0.01, -0.25, -0.03],
    pickSpheres: [
      { center: [0.01, -0.18, -0.04], radius: 0.11 },
      { center: [0.0, -0.58, -0.02], radius: 0.13 },
      { center: [-0.12, -0.82, -0.01], radius: 0.11 },
      { center: [0.12, -0.82, -0.01], radius: 0.11 },
    ],
    focusPreset: { yaw: 0.42, pitch: 0.06, distance: 2.35, targetY: -0.24 },
  };
}

function buildSkinMesh(): OrganMeshSpec {
  // Subtle translucent dermal contour shell slightly offset outside the torso
  const dermalHalo = buildTorsoLoft(1.045, 42);
  return {
    id: 'skin',
    mesh: dermalHalo,
    center: [-0.46, 0.44, 0.16],
    // Clickable upper-right shoulder/scapular dermal surface zone (never blocks central internal organs)
    pickSpheres: [
      { center: [-0.56, 0.51, 0.05], radius: 0.19 },
      { center: [0.56, 0.51, 0.05], radius: 0.19 },
    ],
    focusPreset: { yaw: -0.68, pitch: 0.16, distance: 2.65, targetY: 0.34 },
    isShellOverlay: true,
  };
}

export function buildAnatomySceneGeometry(): AnatomySceneGeometry {
  const torsoShell = buildTorsoLoft(1.0, 48);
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
