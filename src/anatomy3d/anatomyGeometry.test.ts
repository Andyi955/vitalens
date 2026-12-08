import { describe, expect, it } from 'vitest';
import type { OrganId } from '@shared/types';
import { buildAnatomySceneGeometry, type MeshData } from './anatomyGeometry';
import {
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  raySphereIntersect,
  unprojectRay,
  type Vec3,
} from './math3d';

const ALL_ORGANS: OrganId[] = [
  'brain',
  'lungs',
  'heart',
  'liver',
  'kidneys',
  'vascular',
  'skin',
];

const INTERNAL_ORGANS: OrganId[] = ['brain', 'lungs', 'heart', 'liver', 'kidneys', 'vascular'];

interface MeshBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function getBounds(
  mesh: MeshData,
  predicate?: (x: number, y: number, z: number, idx: number) => boolean,
): MeshBounds {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const vCount = mesh.positions.length / 3;
  for (let i = 0; i < vCount; i++) {
    const x = mesh.positions[i * 3];
    const y = mesh.positions[i * 3 + 1];
    const z = mesh.positions[i * 3 + 2];
    if (predicate && !predicate(x, y, z, i)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function assertValidMesh(mesh: MeshData, label: string, requireDetail = false) {
  expect(mesh.positions.length, `${label} positions length`).toBeGreaterThan(0);
  expect(mesh.positions.length % 3, `${label} positions multiple of 3`).toBe(0);
  expect(mesh.normals.length, `${label} normals match positions`).toBe(mesh.positions.length);
  expect(mesh.indices.length, `${label} indices length`).toBeGreaterThan(0);
  expect(mesh.indices.length % 3, `${label} indices multiple of 3`).toBe(0);

  const vertCount = mesh.positions.length / 3;
  expect(vertCount, `${label} fits Uint16 index buffer`).toBeLessThanOrEqual(65535);

  for (let i = 0; i < mesh.indices.length; i++) {
    expect(mesh.indices[i], `${label} index ${i} in bounds`).toBeLessThan(vertCount);
  }

  for (let i = 0; i < mesh.positions.length; i++) {
    expect(Number.isFinite(mesh.positions[i]), `${label} finite position`).toBe(true);
  }

  for (let i = 0; i < mesh.normals.length; i += 3) {
    const nx = mesh.normals[i];
    const ny = mesh.normals[i + 1];
    const nz = mesh.normals[i + 2];
    expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz), `${label} finite normal`).toBe(true);
    const len = Math.hypot(nx, ny, nz);
    expect(len, `${label} unit normal at ${i / 3}`).toBeCloseTo(1.0, 2);
  }

  if (requireDetail) {
    expect(mesh.detail, `${label} has detail attribute`).toBeDefined();
    expect(mesh.detail!.length, `${label} detail length matches vertCount * 4`).toBe(vertCount * 4);
    for (let i = 0; i < mesh.detail!.length; i += 4) {
      const cavity = mesh.detail![i];
      const subTint = mesh.detail![i + 1];
      const motion = mesh.detail![i + 2];
      const flow = mesh.detail![i + 3];
      expect(Number.isFinite(cavity) && cavity >= 0 && cavity <= 1, `${label} cavity in [0,1]`).toBe(true);
      expect(Number.isFinite(subTint) && subTint >= -1 && subTint <= 1, `${label} subTint in [-1,1]`).toBe(true);
      expect(Number.isFinite(motion) && motion >= 0 && motion <= 1, `${label} motion in [0,1]`).toBe(true);
      expect(Number.isFinite(flow) && flow >= 0 && flow <= 1, `${label} flow in [0,1]`).toBe(true);
    }
  }
}

describe('VitaLens Pure WebGL2 3D Anatomy Geometry & Ray Picking', () => {
  it('generates high-detail valid smooth-shaded torso shell, anatomical lines, and all 7 organs', () => {
    const scene = buildAnatomySceneGeometry();

    assertValidMesh(scene.torsoShell, 'torsoShell', false);
    expect(scene.referenceLines.positions.length).toBeGreaterThan(400);
    expect(scene.referenceLines.positions.length % 6).toBe(0);
    for (let i = 0; i < scene.referenceLines.positions.length; i++) {
      expect(Number.isFinite(scene.referenceLines.positions[i])).toBe(true);
    }

    for (const organ of ALL_ORGANS) {
      const spec = scene.organs[organ];
      expect(spec, `organ ${organ} present`).toBeDefined();
      expect(spec.id).toBe(organ);
      assertValidMesh(spec.mesh, organ, organ !== 'skin');
      expect(spec.pickSpheres.length).toBeGreaterThan(0);
      for (const sphere of spec.pickSpheres) {
        expect(sphere.radius).toBeGreaterThan(0.05);
      }
      expect(spec.focusPreset.distance).toBeGreaterThan(1.0);
    }

    // Verify museum-grade sculpted geometric resolution across major organs
    expect(scene.organs.brain.mesh.positions.length / 3).toBeGreaterThan(4000);
    expect(scene.organs.lungs.mesh.positions.length / 3).toBeGreaterThan(3500);
    expect(scene.organs.heart.mesh.positions.length / 3).toBeGreaterThan(2500);
    expect(scene.organs.liver.mesh.positions.length / 3).toBeGreaterThan(1500);
    expect(scene.organs.kidneys.mesh.positions.length / 3).toBeGreaterThan(2000);
    expect(scene.organs.vascular.mesh.positions.length / 3).toBeGreaterThan(2500);
  });

  it('sculpts brain inside cranial cavity with true cortical gyri/sulci contrast and brainstem', () => {
    const scene = buildAnatomySceneGeometry();
    const brain = scene.organs.brain.mesh;
    const torsoBounds = getBounds(scene.torsoShell);
    const brainBounds = getBounds(brain);

    // Strictly inside cranium vertically and laterally
    expect(brainBounds.maxY).toBeLessThan(torsoBounds.maxY - 0.06);
    expect(brainBounds.minY).toBeGreaterThan(0.85);
    expect(brainBounds.minY).toBeLessThan(0.95); // Brainstem reaches upper cervical spine
    expect(Math.max(Math.abs(brainBounds.minX), Math.abs(brainBounds.maxX))).toBeLessThan(0.21);
    expect(brainBounds.maxZ).toBeLessThan(0.22);
    expect(brainBounds.minZ).toBeGreaterThan(-0.22);

    // Verify real cortical gyri/sulci cavity relief and cerebellum/brainstem sub-regions
    let minCavity = 1;
    let maxCavity = 0;
    let hasCerebellum = false;
    let hasBrainstem = false;
    const d = brain.detail!;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] < minCavity) minCavity = d[i];
      if (d[i] > maxCavity) maxCavity = d[i];
      if (d[i + 1] < -0.25 && d[i + 1] > -0.40) hasCerebellum = true;
      if (d[i + 1] < -0.45) hasBrainstem = true;
    }
    expect(minCavity).toBeLessThan(0.25);
    expect(maxCavity).toBeGreaterThan(0.85);
    expect(hasCerebellum).toBe(true);
    expect(hasBrainstem).toBe(true);
  });

  it('maintains valid anatomical clearances between heart, lungs, liver, kidneys, and glass torso', () => {
    const scene = buildAnatomySceneGeometry();
    const torsoBounds = getBounds(scene.torsoShell);

    // Every internal organ stays cleanly inside vertical torso envelope
    for (const id of INTERNAL_ORGANS) {
      const b = getBounds(scene.organs[id].mesh);
      expect(b.minY, `${id} above pelvis bottom`).toBeGreaterThan(torsoBounds.minY + 0.03);
      expect(b.maxY, `${id} below cranial crown`).toBeLessThan(torsoBounds.maxY - 0.05);
    }

    // Heart ventricles (subTint === 0) cradled cleanly inside Left Lung cardiac notch without clipping
    const heartMyoBounds = getBounds(
      scene.organs.heart.mesh,
      (_x, _y, _z, i) => Math.abs(scene.organs.heart.mesh.detail![i * 4 + 1]) < 0.05,
    );
    // Heart apex points anterior-inferior-left (+X, +Z)
    expect(heartMyoBounds.maxX).toBeGreaterThan(0.11);
    expect(heartMyoBounds.maxZ).toBeGreaterThan(0.13);
    expect(heartMyoBounds.minY).toBeGreaterThan(0.02);

    // Left lung anterior-inferior cardiac notch stays clear of the heart's left ventricular border
    const leftLungNotchZone = getBounds(
      scene.organs.lungs.mesh,
      (x, y, z, i) =>
        x > 0.05 &&
        Math.abs(scene.organs.lungs.mesh.detail![i * 4 + 1]) < 0.1 && // parenchyma only
        y >= heartMyoBounds.minY &&
        y <= heartMyoBounds.maxY - 0.04 &&
        z >= 0.04,
    );
    expect(leftLungNotchZone.minX).toBeGreaterThan(heartMyoBounds.maxX - 0.008);

    // Right lung diaphragmatic floor stays cleanly above liver dome (zero clipping)
    const rightLungBounds = getBounds(
      scene.organs.lungs.mesh,
      (x, _y, _z, i) => x < -0.09 && Math.abs(scene.organs.lungs.mesh.detail![i * 4 + 1]) < 0.1,
    );
    const liverBounds = getBounds(scene.organs.liver.mesh);
    expect(rightLungBounds.minY).toBeGreaterThan(liverBounds.maxY + 0.01);
    // Liver right lobe dominant in -X, left lobe tapering slightly across midline into +X
    expect(liverBounds.minX).toBeLessThan(-0.32);
    expect(liverBounds.maxX).toBeGreaterThan(0.02);

    // Right kidney sits authentically inferior to Left kidney due to the liver, and retroperitoneally behind liver
    const rightKidneyBean = getBounds(
      scene.organs.kidneys.mesh,
      (x, _y, _z, i) => x < -0.10 && Math.abs(scene.organs.kidneys.mesh.detail![i * 4 + 1]) < 0.05,
    );
    const leftKidneyBean = getBounds(
      scene.organs.kidneys.mesh,
      (x, _y, _z, i) => x > 0.10 && Math.abs(scene.organs.kidneys.mesh.detail![i * 4 + 1]) < 0.05,
    );
    const rightKidneyMidY = (rightKidneyBean.minY + rightKidneyBean.maxY) * 0.5;
    const leftKidneyMidY = (leftKidneyBean.minY + leftKidneyBean.maxY) * 0.5;
    expect(rightKidneyMidY).toBeLessThan(leftKidneyMidY - 0.04);
    expect(rightKidneyBean.maxZ).toBeLessThan(liverBounds.minZ - 0.01);

    // Vascular tree contains both arterial (+subTint) and venous (-subTint) channels
    const vDetail = scene.organs.vascular.mesh.detail!;
    let arterialVerts = 0;
    let venousVerts = 0;
    for (let i = 0; i < vDetail.length; i += 4) {
      if (vDetail[i + 1] > 0.5) arterialVerts++;
      if (vDetail[i + 1] < -0.5) venousVerts++;
    }
    expect(arterialVerts).toBeGreaterThan(500);
    expect(venousVerts).toBeGreaterThan(500);
  });

  it('inverts view-projection matrix accurately and picks every organ accurately via center ray', () => {
    const scene = buildAnatomySceneGeometry();

    const proj = mat4Perspective((39 * Math.PI) / 180, 1.0, 0.1, 30.0);

    for (const organ of ALL_ORGANS) {
      const targetSphere = scene.organs[organ].pickSpheres[0];
      const target: Vec3 = targetSphere.center;
      const eye: Vec3 = [target[0], target[1], target[2] + 3.0];
      const view = mat4LookAt(eye, target, [0, 1, 0]);
      const vp = mat4Multiply(proj, view);
      const inv = mat4Invert(vp);
      expect(inv, `${organ} invViewProj`).not.toBeNull();

      // Identity check: vp * inv ≈ I
      const prod = mat4Multiply(vp, inv!);
      expect(prod[0]).toBeCloseTo(1, 4);
      expect(prod[5]).toBeCloseTo(1, 4);
      expect(prod[10]).toBeCloseTo(1, 4);
      expect(prod[15]).toBeCloseTo(1, 4);

      const ray = unprojectRay(0, 0, inv!);
      const hitDist = raySphereIntersect(ray, targetSphere.center, targetSphere.radius);
      expect(hitDist, `${organ} primary pickSphere hit`).not.toBeNull();
      expect(hitDist!).toBeGreaterThan(0);
    }
  });
});
