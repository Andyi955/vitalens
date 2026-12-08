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

function assertValidMesh(mesh: MeshData, label: string) {
  expect(mesh.positions.length, `${label} positions length`).toBeGreaterThan(0);
  expect(mesh.positions.length % 3, `${label} positions multiple of 3`).toBe(0);
  expect(mesh.normals.length, `${label} normals match positions`).toBe(mesh.positions.length);
  expect(mesh.indices.length, `${label} indices length`).toBeGreaterThan(0);
  expect(mesh.indices.length % 3, `${label} indices multiple of 3`).toBe(0);

  const vertCount = mesh.positions.length / 3;
  for (let i = 0; i < mesh.indices.length; i++) {
    expect(mesh.indices[i], `${label} index ${i} in bounds`).toBeLessThan(vertCount);
  }

  for (let i = 0; i < mesh.positions.length; i++) {
    expect(Number.isFinite(mesh.positions[i]), `${label} finite position`).toBe(true);
  }

  for (let i = 0; i < mesh.normals.length; i += 3) {
    const len = Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]);
    expect(len, `${label} unit normal at ${i / 3}`).toBeCloseTo(1.0, 2);
  }
}

describe('VitaLens Pure WebGL2 3D Anatomy Geometry & Ray Picking', () => {
  it('generates valid smooth-shaded torso shell, anatomical lines, and all 7 organs', () => {
    const scene = buildAnatomySceneGeometry();

    assertValidMesh(scene.torsoShell, 'torsoShell');
    expect(scene.referenceLines.positions.length).toBeGreaterThan(100);
    expect(scene.referenceLines.positions.length % 6).toBe(0);

    for (const organ of ALL_ORGANS) {
      const spec = scene.organs[organ];
      expect(spec, `organ ${organ} present`).toBeDefined();
      expect(spec.id).toBe(organ);
      assertValidMesh(spec.mesh, organ);
      expect(spec.pickSpheres.length).toBeGreaterThan(0);
      for (const sphere of spec.pickSpheres) {
        expect(sphere.radius).toBeGreaterThan(0.05);
      }
      expect(spec.focusPreset.distance).toBeGreaterThan(1.0);
    }
  });

  it('inverts view-projection matrix accurately and picks heart with center ray', () => {
    const scene = buildAnatomySceneGeometry();
    const heartCenter = scene.organs.heart.center;

    const proj = mat4Perspective((40 * Math.PI) / 180, 1.0, 0.1, 20.0);
    const view = mat4LookAt([heartCenter[0], heartCenter[1], 3.0], heartCenter, [0, 1, 0]);
    const vp = mat4Multiply(proj, view);
    const inv = mat4Invert(vp);
    expect(inv).not.toBeNull();

    // Identity check: vp * inv ≈ I
    const prod = mat4Multiply(vp, inv!);
    expect(prod[0]).toBeCloseTo(1, 4);
    expect(prod[5]).toBeCloseTo(1, 4);
    expect(prod[10]).toBeCloseTo(1, 4);
    expect(prod[15]).toBeCloseTo(1, 4);

    // Center screen ray (0, 0) aimed directly at heartCenter hits heart sphere
    const ray = unprojectRay(0, 0, inv!);
    const hitDist = raySphereIntersect(
      ray,
      scene.organs.heart.pickSpheres[0].center,
      scene.organs.heart.pickSpheres[0].radius,
    );
    expect(hitDist).not.toBeNull();
    expect(hitDist!).toBeGreaterThan(0);
  });
});
