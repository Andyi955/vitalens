import type { OrganId, OrganStatusLink, SeverityLevel } from '@shared/types';
import {
  type AnatomySceneGeometry,
  buildAnatomySceneGeometry,
  type MeshData,
  type OrganMeshSpec,
} from './anatomyGeometry';
import {
  GLASS_TORSO_FRAGMENT_SHADER,
  GLASS_TORSO_VERTEX_SHADER,
  LINE_FRAGMENT_SHADER,
  LINE_VERTEX_SHADER,
  ORGAN_FRAGMENT_SHADER,
  ORGAN_VERTEX_SHADER,
} from './anatomyShader';
import {
  clamp,
  lerp,
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  raySphereIntersect,
  unprojectRay,
  type Vec3,
} from './math3d';

interface GpuMesh {
  vao: WebGLVertexArrayObject;
  posBuffer: WebGLBuffer;
  normBuffer: WebGLBuffer;
  detailBuffer: WebGLBuffer | null;
  idxBuffer: WebGLBuffer;
  indexCount: number;
}

interface GpuLines {
  vao: WebGLVertexArrayObject;
  posBuffer: WebGLBuffer;
  vertexCount: number;
}

export interface AnatomyHoverEvent {
  organ: OrganId | null;
  clientX: number;
  clientY: number;
}

export interface AnatomyEngineCallbacks {
  onHoverChange?: (event: AnatomyHoverEvent) => void;
  onSelectOrgan?: (organ: OrganId | null) => void;
}

const DEFAULT_CAMERA = {
  yaw: 0.24,
  pitch: 0.07,
  distance: 3.95,
  targetY: 0.2,
};

const INTERNAL_ORGANS: OrganId[] = ['heart', 'brain', 'lungs', 'liver', 'kidneys', 'vascular'];

function organKindCode(id: OrganId): number {
  switch (id) {
    case 'liver':
      return 0.0;
    case 'brain':
      return 1.0;
    case 'lungs':
      return 2.0;
    case 'heart':
      return 3.0;
    case 'vascular':
      return 4.0;
    case 'kidneys':
      return 5.0;
    case 'skin':
      return 6.0;
  }
}

function severityBaseColor(severity: SeverityLevel): Vec3 {
  switch (severity) {
    case 'alert':
      return [0.957, 0.247, 0.369]; // #F43F5E
    case 'watch':
      return [0.961, 0.62, 0.043]; // #F59E0B
    default:
      return [0.063, 0.725, 0.506]; // #10B981
  }
}

function severityRimColor(severity: SeverityLevel): Vec3 {
  switch (severity) {
    case 'alert':
      return [1.0, 0.52, 0.62];
    case 'watch':
      return [1.0, 0.82, 0.38];
    default:
      return [0.35, 0.94, 0.76];
  }
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown compile error';
    gl.deleteShader(shader);
    throw new Error(`WebGL2 shader compile failed: ${info}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to create WebGL2 program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown link error';
    gl.deleteProgram(program);
    throw new Error(`WebGL2 program link failed: ${info}`);
  }
  return program;
}

function uploadMesh(gl: WebGL2RenderingContext, mesh: MeshData, includeDetail = false): GpuMesh {
  const vao = gl.createVertexArray();
  const posBuffer = gl.createBuffer();
  const normBuffer = gl.createBuffer();
  const idxBuffer = gl.createBuffer();
  if (!vao || !posBuffer || !normBuffer || !idxBuffer) {
    throw new Error('Failed to allocate WebGL2 mesh buffers');
  }

  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, normBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  let detailBuffer: WebGLBuffer | null = null;
  if (includeDetail || mesh.detail) {
    detailBuffer = gl.createBuffer();
    if (!detailBuffer) {
      throw new Error('Failed to allocate WebGL2 detail buffer');
    }
    let detailData = mesh.detail;
    if (!detailData) {
      const vCount = mesh.positions.length / 3;
      detailData = new Float32Array(vCount * 4);
      for (let i = 0; i < vCount; i++) {
        detailData[i * 4] = 0.65;
        detailData[i * 4 + 1] = 0.0;
        detailData[i * 4 + 2] = 1.0;
        detailData[i * 4 + 3] = 0.5;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, detailBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, detailData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
  }

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, posBuffer, normBuffer, detailBuffer, idxBuffer, indexCount: mesh.indices.length };
}

function uploadLines(gl: WebGL2RenderingContext, positions: Float32Array): GpuLines {
  const vao = gl.createVertexArray();
  const posBuffer = gl.createBuffer();
  if (!vao || !posBuffer) {
    throw new Error('Failed to allocate WebGL2 line buffers');
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return { vao, posBuffer, vertexCount: positions.length / 3 };
}

export class AnatomyEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private callbacks: AnatomyEngineCallbacks;
  private scene: AnatomySceneGeometry;

  private organProgram: WebGLProgram | null = null;
  private glassProgram: WebGLProgram | null = null;
  private lineProgram: WebGLProgram | null = null;

  private torsoGpu: GpuMesh | null = null;
  private linesGpu: GpuLines | null = null;
  private organGpus = new Map<OrganId, GpuMesh>();

  // Uniform locations cached once
  private organUniforms: Record<string, WebGLUniformLocation | null> = {};
  private glassUniforms: Record<string, WebGLUniformLocation | null> = {};
  private lineUniforms: Record<string, WebGLUniformLocation | null> = {};

  // Camera state
  private yaw = DEFAULT_CAMERA.yaw;
  private pitch = DEFAULT_CAMERA.pitch;
  private distance = DEFAULT_CAMERA.distance;
  private targetY = DEFAULT_CAMERA.targetY;

  private goalYaw = DEFAULT_CAMERA.yaw;
  private goalPitch = DEFAULT_CAMERA.pitch;
  private goalDistance = DEFAULT_CAMERA.distance;
  private goalTargetY = DEFAULT_CAMERA.targetY;

  private autoRotate = true;
  private invViewProj: Float32Array | null = null;

  // Interaction state
  private isDragging = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private hoveredOrgan: OrganId | null = null;
  private selectedOrgan: OrganId | null = null;
  private skinOverlayVisible = true;

  private organSeverities: Record<OrganId, SeverityLevel> = {
    brain: 'normal',
    lungs: 'normal',
    heart: 'normal',
    liver: 'normal',
    kidneys: 'normal',
    vascular: 'normal',
    skin: 'normal',
  };

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private disposed = false;

  // Bound event listeners for clean teardown
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handlePointerLeaveBound: () => void;
  private readonly handleWheelBound: (e: WheelEvent) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: AnatomyEngineCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.scene = buildAnatomySceneGeometry();

    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handlePointerLeaveBound = this.onPointerLeave.bind(this);
    this.handleWheelBound = this.onWheel.bind(this);

    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      return;
    }

    this.gl = gl;
    this.initResources(gl);
    this.attachEvents();
    this.resize();
    this.lastTimeMs = performance.now();
    this.loop(this.lastTimeMs);
  }

  public isReady(): boolean {
    return this.gl !== null && !this.disposed;
  }

  private initResources(gl: WebGL2RenderingContext): void {
    this.organProgram = createProgram(gl, ORGAN_VERTEX_SHADER, ORGAN_FRAGMENT_SHADER);
    this.glassProgram = createProgram(gl, GLASS_TORSO_VERTEX_SHADER, GLASS_TORSO_FRAGMENT_SHADER);
    this.lineProgram = createProgram(gl, LINE_VERTEX_SHADER, LINE_FRAGMENT_SHADER);

    this.organUniforms = {
      uViewProj: gl.getUniformLocation(this.organProgram, 'uViewProj'),
      uPulseCenter: gl.getUniformLocation(this.organProgram, 'uPulseCenter'),
      uPulseAmount: gl.getUniformLocation(this.organProgram, 'uPulseAmount'),
      uBreathAmount: gl.getUniformLocation(this.organProgram, 'uBreathAmount'),
      uTime: gl.getUniformLocation(this.organProgram, 'uTime'),
      uOrganKind: gl.getUniformLocation(this.organProgram, 'uOrganKind'),
      uCameraPos: gl.getUniformLocation(this.organProgram, 'uCameraPos'),
      uBaseColor: gl.getUniformLocation(this.organProgram, 'uBaseColor'),
      uRimColor: gl.getUniformLocation(this.organProgram, 'uRimColor'),
      uAlpha: gl.getUniformLocation(this.organProgram, 'uAlpha'),
      uHighlight: gl.getUniformLocation(this.organProgram, 'uHighlight'),
      uDimFactor: gl.getUniformLocation(this.organProgram, 'uDimFactor'),
      uAlertPulse: gl.getUniformLocation(this.organProgram, 'uAlertPulse'),
      uIsDermalShell: gl.getUniformLocation(this.organProgram, 'uIsDermalShell'),
    };

    this.glassUniforms = {
      uViewProj: gl.getUniformLocation(this.glassProgram, 'uViewProj'),
      uCameraPos: gl.getUniformLocation(this.glassProgram, 'uCameraPos'),
      uTime: gl.getUniformLocation(this.glassProgram, 'uTime'),
    };

    this.lineUniforms = {
      uViewProj: gl.getUniformLocation(this.lineProgram, 'uViewProj'),
      uColor: gl.getUniformLocation(this.lineProgram, 'uColor'),
      uAlpha: gl.getUniformLocation(this.lineProgram, 'uAlpha'),
    };

    this.torsoGpu = uploadMesh(gl, this.scene.torsoShell, false);
    this.linesGpu = uploadLines(gl, this.scene.referenceLines.positions);

    for (const organId of Object.keys(this.scene.organs) as OrganId[]) {
      const spec = this.scene.organs[organId];
      this.organGpus.set(organId, uploadMesh(gl, spec.mesh, true));
    }
  }

  private attachEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeaveBound);
    this.canvas.addEventListener('wheel', this.handleWheelBound, { passive: false });
  }

  public resize(): void {
    if (!this.gl || this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  public setOrganStatuses(statuses: OrganStatusLink[]): void {
    const next: Record<OrganId, SeverityLevel> = {
      brain: 'normal',
      lungs: 'normal',
      heart: 'normal',
      liver: 'normal',
      kidneys: 'normal',
      vascular: 'normal',
      skin: 'normal',
    };
    for (const s of statuses) {
      next[s.organ] = s.severity;
    }
    this.organSeverities = next;
  }

  public setSelectedOrgan(organ: OrganId | null, autoFocus = false): void {
    this.selectedOrgan = organ;
    if (autoFocus && organ) {
      this.focusOrgan(organ);
    } else if (autoFocus && organ === null) {
      this.resetView();
    }
  }

  public setSkinVisible(visible: boolean): void {
    this.skinOverlayVisible = visible;
  }

  public focusOrgan(organ: OrganId): void {
    const spec = this.scene.organs[organ];
    if (!spec) return;
    this.autoRotate = false;
    this.goalYaw = spec.focusPreset.yaw;
    this.goalPitch = spec.focusPreset.pitch;
    this.goalDistance = spec.focusPreset.distance;
    this.goalTargetY = spec.focusPreset.targetY;
  }

  public resetView(): void {
    this.autoRotate = true;
    this.goalYaw = DEFAULT_CAMERA.yaw;
    this.goalPitch = DEFAULT_CAMERA.pitch;
    this.goalDistance = DEFAULT_CAMERA.distance;
    this.goalTargetY = DEFAULT_CAMERA.targetY;
  }

  private pickOrganAtClient(clientX: number, clientY: number): OrganId | null {
    if (!this.invViewProj) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const ray = unprojectRay(ndcX, ndcY, this.invViewProj);

    let bestOrgan: OrganId | null = null;
    let bestDist = Infinity;

    for (const id of INTERNAL_ORGANS) {
      const spec: OrganMeshSpec = this.scene.organs[id];
      for (const sphere of spec.pickSpheres) {
        const hit = raySphereIntersect(ray, sphere.center, sphere.radius);
        if (hit !== null && hit < bestDist) {
          bestDist = hit;
          bestOrgan = id;
        }
      }
    }

    // Fallback to outer dermal shoulder zones if no internal organ was hit
    if (!bestOrgan && this.skinOverlayVisible) {
      const skinSpec = this.scene.organs.skin;
      for (const sphere of skinSpec.pickSpheres) {
        const hit = raySphereIntersect(ray, sphere.center, sphere.radius);
        if (hit !== null && hit < bestDist) {
          bestDist = hit;
          bestOrgan = 'skin';
        }
      }
    }

    return bestOrgan;
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.autoRotate = false;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.canvas.setPointerCapture?.(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.disposed) return;

    if (this.isDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.hypot(dx, dy) > 2.5) {
        this.dragMoved = true;
      }
      this.goalYaw -= dx * 0.0085;
      this.goalPitch = clamp(this.goalPitch + dy * 0.0065, -0.75, 0.92);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    const picked = this.pickOrganAtClient(e.clientX, e.clientY);
    if (picked !== this.hoveredOrgan || picked !== null) {
      this.hoveredOrgan = picked;
      this.canvas.style.cursor = picked ? 'pointer' : 'grab';
      this.callbacks.onHoverChange?.({
        organ: picked,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.canvas.hasPointerCapture?.(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }

    if (!this.dragMoved) {
      const picked = this.pickOrganAtClient(e.clientX, e.clientY);
      if (picked) {
        const next = this.selectedOrgan === picked ? null : picked;
        this.selectedOrgan = next;
        if (next) {
          this.focusOrgan(next);
        } else {
          this.resetView();
        }
        this.callbacks.onSelectOrgan?.(next);
      } else if (this.selectedOrgan !== null) {
        this.selectedOrgan = null;
        this.resetView();
        this.callbacks.onSelectOrgan?.(null);
      }
    }
  }

  private onPointerLeave(): void {
    if (!this.isDragging && this.hoveredOrgan !== null) {
      this.hoveredOrgan = null;
      this.callbacks.onHoverChange?.({ organ: null, clientX: 0, clientY: 0 });
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.autoRotate = false;
    const zoomStep = e.deltaY * 0.0022;
    this.goalDistance = clamp(this.goalDistance + zoomStep, 1.45, 5.2);
  }

  private loop = (nowMs: number): void => {
    if (this.disposed || !this.gl) return;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.elapsedSec += dt;

    if (this.autoRotate && !this.isDragging) {
      this.goalYaw += dt * 0.14;
    }

    const smooth = 1 - Math.exp(-8.5 * dt);
    this.yaw = lerp(this.yaw, this.goalYaw, smooth);
    this.pitch = lerp(this.pitch, this.goalPitch, smooth);
    this.distance = lerp(this.distance, this.goalDistance, smooth);
    this.targetY = lerp(this.targetY, this.goalTargetY, smooth);

    this.render(this.gl);
    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private render(gl: WebGL2RenderingContext): void {
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (width <= 0 || height <= 0) return;

    gl.viewport(0, 0, width, height);
    gl.clearColor(0.031, 0.047, 0.078, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = width / height;
    const proj = mat4Perspective((39 * Math.PI) / 180, aspect, 0.1, 30.0);

    const cosP = Math.cos(this.pitch);
    const camPos: Vec3 = [
      Math.sin(this.yaw) * cosP * this.distance,
      this.targetY + Math.sin(this.pitch) * this.distance,
      Math.cos(this.yaw) * cosP * this.distance,
    ];
    const view = mat4LookAt(camPos, [0, this.targetY, 0], [0, 1, 0]);
    const viewProj = mat4Multiply(proj, view);
    this.invViewProj = mat4Invert(viewProj);

    // 72 BPM physiological double-peak systolic/diastolic cardiac pulse (1.2 beats/sec)
    const beatPhase = (this.elapsedSec * 1.2) % 1.0;
    const lub = Math.exp(-Math.pow((beatPhase - 0.14) / 0.052, 2));
    const dub = 0.44 * Math.exp(-Math.pow((beatPhase - 0.34) / 0.058, 2));
    const heartPulse = (lub + dub) * 0.048;

    // Calm physiological tidal respiratory breathing (~14 breaths/min = 0.2333 Hz)
    const breathCycle = 0.5 + 0.5 * Math.sin(this.elapsedSec * (14 / 60) * Math.PI * 2 - Math.PI * 0.5);
    const breathAmount = Math.pow(breathCycle, 1.25);

    // Alert beacon pulse (smooth 0..1)
    const alertWave = 0.5 + 0.5 * Math.sin(this.elapsedSec * 3.6);

    // 1. Render solid internal organs (depth write ON)
    if (this.organProgram) {
      gl.useProgram(this.organProgram);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      gl.uniformMatrix4fv(this.organUniforms.uViewProj, false, viewProj);
      gl.uniform3f(this.organUniforms.uCameraPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(this.organUniforms.uTime, this.elapsedSec);
      gl.uniform1f(this.organUniforms.uBreathAmount, breathAmount);
      gl.uniform1f(this.organUniforms.uIsDermalShell, 0.0);

      for (const id of INTERNAL_ORGANS) {
        const gpu = this.organGpus.get(id);
        const spec = this.scene.organs[id];
        if (!gpu || !spec) continue;

        const severity = this.organSeverities[id];
        const base = severityBaseColor(severity);
        const rim = severityRimColor(severity);
        const isSelected = this.selectedOrgan === id;
        const isHovered = this.hoveredOrgan === id;
        const highlight = isSelected ? 1.0 : isHovered ? 0.65 : 0.0;
        const dimFactor = this.selectedOrgan && !isSelected && !isHovered ? 0.46 : 1.0;
        const alertPulse = severity === 'alert' ? alertWave : severity === 'watch' ? alertWave * 0.25 : 0.0;

        const pulseAmt = id === 'heart' ? heartPulse : severity === 'alert' ? alertWave * 0.014 : 0.0;
        gl.uniform1f(this.organUniforms.uOrganKind, organKindCode(id));
        gl.uniform3f(this.organUniforms.uPulseCenter, spec.center[0], spec.center[1], spec.center[2]);
        gl.uniform1f(this.organUniforms.uPulseAmount, pulseAmt);
        gl.uniform3f(this.organUniforms.uBaseColor, base[0], base[1], base[2]);
        gl.uniform3f(this.organUniforms.uRimColor, rim[0], rim[1], rim[2]);
        gl.uniform1f(this.organUniforms.uAlpha, 0.98);
        gl.uniform1f(this.organUniforms.uHighlight, highlight);
        gl.uniform1f(this.organUniforms.uDimFactor, dimFactor);
        gl.uniform1f(this.organUniforms.uAlertPulse, alertPulse);

        gl.bindVertexArray(gpu.vao);
        gl.drawElements(gl.TRIANGLES, gpu.indexCount, gl.UNSIGNED_SHORT, 0);
      }
    }

    // 2. Render precision anatomical reference lines (ribcage / midline / clavicles / spine)
    if (this.lineProgram && this.linesGpu) {
      gl.useProgram(this.lineProgram);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.uniformMatrix4fv(this.lineUniforms.uViewProj, false, viewProj);
      gl.uniform3f(this.lineUniforms.uColor, 0.30, 0.78, 0.84);
      gl.uniform1f(this.lineUniforms.uAlpha, 0.28);

      gl.bindVertexArray(this.linesGpu.vao);
      gl.drawArrays(gl.LINES, 0, this.linesGpu.vertexCount);
    }

    // 3. Render translucent Fresnel Glass Human Torso Silhouette
    if (this.glassProgram && this.torsoGpu) {
      gl.useProgram(this.glassProgram);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      gl.uniformMatrix4fv(this.glassUniforms.uViewProj, false, viewProj);
      gl.uniform3f(this.glassUniforms.uCameraPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(this.glassUniforms.uTime, this.elapsedSec);

      gl.bindVertexArray(this.torsoGpu.vao);
      gl.drawElements(gl.TRIANGLES, this.torsoGpu.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    // 4. Render outer Skin / Dermal Halo system (especially luminous when skin is watch/alert/selected)
    const skinGpu = this.organGpus.get('skin');
    if (this.organProgram && skinGpu && this.skinOverlayVisible) {
      const skinSev = this.organSeverities.skin;
      const skinSelected = this.selectedOrgan === 'skin';
      const skinHovered = this.hoveredOrgan === 'skin';
      const skinBaseAlpha =
        skinSelected
          ? 0.42
          : skinHovered
            ? 0.32
            : skinSev === 'alert'
              ? 0.24 + alertWave * 0.12
              : skinSev === 'watch'
                ? 0.18 + alertWave * 0.05
                : 0.045;

      const base = severityBaseColor(skinSev);
      const rim = severityRimColor(skinSev);

      gl.useProgram(this.organProgram);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      gl.uniformMatrix4fv(this.organUniforms.uViewProj, false, viewProj);
      gl.uniform3f(this.organUniforms.uCameraPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(this.organUniforms.uTime, this.elapsedSec);
      gl.uniform1f(this.organUniforms.uBreathAmount, 0.0);
      gl.uniform1f(this.organUniforms.uOrganKind, organKindCode('skin'));
      gl.uniform3f(this.organUniforms.uPulseCenter, 0, 0.2, 0);
      gl.uniform1f(this.organUniforms.uPulseAmount, 0.0);
      gl.uniform3f(this.organUniforms.uBaseColor, base[0], base[1], base[2]);
      gl.uniform3f(this.organUniforms.uRimColor, rim[0], rim[1], rim[2]);
      gl.uniform1f(this.organUniforms.uAlpha, skinBaseAlpha);
      gl.uniform1f(this.organUniforms.uHighlight, skinSelected ? 1.0 : skinHovered ? 0.65 : 0.0);
      gl.uniform1f(this.organUniforms.uDimFactor, 1.0);
      gl.uniform1f(this.organUniforms.uAlertPulse, skinSev === 'alert' ? alertWave : 0.0);
      gl.uniform1f(this.organUniforms.uIsDermalShell, 1.0);

      gl.bindVertexArray(skinGpu.vao);
      gl.drawElements(gl.TRIANGLES, skinGpu.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeaveBound);
    this.canvas.removeEventListener('wheel', this.handleWheelBound);

    const gl = this.gl;
    if (gl) {
      const deleteGpuMesh = (m: GpuMesh | null) => {
        if (!m) return;
        gl.deleteBuffer(m.posBuffer);
        gl.deleteBuffer(m.normBuffer);
        if (m.detailBuffer) gl.deleteBuffer(m.detailBuffer);
        gl.deleteBuffer(m.idxBuffer);
        gl.deleteVertexArray(m.vao);
      };

      deleteGpuMesh(this.torsoGpu);
      this.torsoGpu = null;

      if (this.linesGpu) {
        gl.deleteBuffer(this.linesGpu.posBuffer);
        gl.deleteVertexArray(this.linesGpu.vao);
        this.linesGpu = null;
      }

      for (const m of this.organGpus.values()) {
        deleteGpuMesh(m);
      }
      this.organGpus.clear();

      if (this.organProgram) gl.deleteProgram(this.organProgram);
      if (this.glassProgram) gl.deleteProgram(this.glassProgram);
      if (this.lineProgram) gl.deleteProgram(this.lineProgram);
      this.organProgram = null;
      this.glassProgram = null;
      this.lineProgram = null;
    }
    this.gl = null;
  }
}
