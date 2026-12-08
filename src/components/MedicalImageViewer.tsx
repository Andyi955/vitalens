import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Hand,
  Maximize2,
  Minimize2,
  RotateCcw,
  Ruler,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CaseImageMetadata, NormalizedPoint } from '@shared/types';

export type ViewerTool = 'pan' | 'caliper' | 'roi';

export interface ActiveRoiPin {
  x: number;
  y: number;
  label?: string;
}

interface CaliperSegment {
  p1: NormalizedPoint;
  p2: NormalizedPoint;
}

interface PacsPreset {
  id: string;
  label: string;
  shortLabel: string;
  windowWidth: number;
  windowLevel: number;
  invert: boolean;
}

const PACS_PRESETS: PacsPreset[] = [
  { id: 'standard', label: 'Standard', shortLabel: 'Standard', windowWidth: 100, windowLevel: 50, invert: false },
  { id: 'lung', label: 'Lung', shortLabel: 'Lung', windowWidth: 148, windowLevel: 42, invert: false },
  { id: 'bone', label: 'Bone', shortLabel: 'Bone', windowWidth: 182, windowLevel: 60, invert: false },
  { id: 'high-contrast', label: 'High-Contrast', shortLabel: 'Hi-Con', windowWidth: 168, windowLevel: 48, invert: false },
  { id: 'invert', label: 'Invert', shortLabel: 'Invert', windowWidth: 105, windowLevel: 50, invert: true },
];

interface MedicalImageViewerProps {
  images: CaseImageMetadata[];
  activeImageId?: string;
  onSelectImage?: (imageId: string) => void;
  roiPin: ActiveRoiPin | null;
  onRoiPinChange: (pin: ActiveRoiPin | null) => void;
  caliperMm: number | null;
  onCaliperChange: (mm: number | null) => void;
  onQuickFileDrop: (file: File) => void;
  onOpenUploadModal: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

function buildWindowLut(windowWidth: number, windowLevel: number, invert: boolean): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  // windowWidth: 100 = 1.0x contrast, 200 = 2.6x contrast, 40 = 0.45x
  const contrast = Math.max(0.25, Math.pow(windowWidth / 100, 1.35));
  // windowLevel: 50 = neutral midpoint (128), lower = brighter, higher = darker
  const center = (windowLevel / 100) * 255;

  for (let i = 0; i < 256; i++) {
    let v = (i - center) * contrast + 128;
    v = Math.max(0, Math.min(255, v));
    lut[i] = invert ? 255 - Math.round(v) : Math.round(v);
  }
  return lut;
}

export function MedicalImageViewer({
  images,
  activeImageId,
  onSelectImage,
  roiPin,
  onRoiPinChange,
  caliperMm,
  onCaliperChange,
  onQuickFileDrop,
  onOpenUploadModal,
  isExpanded,
  onToggleExpand,
}: MedicalImageViewerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Source image & offscreen processed buffer
  const sourceBufferRef = useRef<{
    url: string;
    width: number;
    height: number;
    pixels: Uint8ClampedArray;
  } | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeImage =
    images.find((img) => img.id === activeImageId) ?? images[0] ?? null;

  const [tool, setTool] = useState<ViewerTool>('pan');
  const [activePreset, setActivePreset] = useState<string>('standard');
  const [windowWidth, setWindowWidth] = useState<number>(100);
  const [windowLevel, setWindowLevel] = useState<number>(50);
  const [invert, setInvert] = useState<boolean>(false);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [caliper, setCaliper] = useState<CaliperSegment | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState<boolean>(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [renderTick, setRenderTick] = useState<number>(0);

  // Dragging refs
  const pointerStateRef = useRef<{
    active: boolean;
    mode: ViewerTool;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    caliperStart?: NormalizedPoint;
  }>({
    active: false,
    mode: 'pan',
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  // Reset viewer state cleanly when switching cases / images
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCaliper(null);
    onCaliperChange(null);

    if (activeImage?.windowPreset) {
      setWindowWidth(Math.min(220, Math.max(25, Math.round(activeImage.windowPreset.windowWidth))));
      setWindowLevel(Math.min(90, Math.max(10, Math.round(activeImage.windowPreset.windowCenter))));
      setInvert(Boolean(activeImage.windowPreset.invert));
      setActivePreset('standard');
    } else {
      setWindowWidth(100);
      setWindowLevel(50);
      setInvert(false);
      setActivePreset('standard');
    }
  }, [activeImage?.id]);

  // Load image into raw pixel buffer for real-time W/L processing
  useEffect(() => {
    if (!activeImage?.url) {
      sourceBufferRef.current = null;
      return;
    }

    let cancelled = false;
    setIsLoadingImage(true);
    setImageError(null);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || activeImage.width || 512;
      const h = img.naturalHeight || activeImage.height || 512;
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!octx) {
        setIsLoadingImage(false);
        setImageError('2D canvas context unavailable');
        return;
      }
      octx.drawImage(img, 0, 0, w, h);
      const imgData = octx.getImageData(0, 0, w, h);
      sourceBufferRef.current = {
        url: activeImage.url,
        width: w,
        height: h,
        pixels: imgData.data,
      };

      const proc = document.createElement('canvas');
      proc.width = w;
      proc.height = h;
      processedCanvasRef.current = proc;

      setIsLoadingImage(false);
      setRenderTick((t) => t + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      setIsLoadingImage(false);
      setImageError('Could not load local medical image');
    };
    img.src = activeImage.url;

    return () => {
      cancelled = true;
    };
  }, [activeImage?.url, activeImage?.width, activeImage?.height]);

  // Apply real-time LUT pixel processing whenever W/L/Invert or loaded image changes
  useEffect(() => {
    const src = sourceBufferRef.current;
    const procCanvas = processedCanvasRef.current;
    if (!src || !procCanvas) return;

    const pctx = procCanvas.getContext('2d');
    if (!pctx) return;

    const lut = buildWindowLut(windowWidth, windowLevel, invert);
    const out = pctx.createImageData(src.width, src.height);
    const s = src.pixels;
    const d = out.data;

    for (let i = 0; i < s.length; i += 4) {
      d[i] = lut[s[i]];
      d[i + 1] = lut[s[i + 1]];
      d[i + 2] = lut[s[i + 2]];
      d[i + 3] = s[i + 3];
    }

    pctx.putImageData(out, 0, 0);
    setRenderTick((t) => t + 1);
  }, [windowWidth, windowLevel, invert, isLoadingImage]);

  // Compute draw geometry (fitted image rectangle inside canvas in CSS pixels)
  const computeImageRect = useCallback(
    (viewW: number, viewH: number) => {
      const src = sourceBufferRef.current;
      const imgW = src?.width ?? activeImage?.width ?? 1024;
      const imgH = src?.height ?? activeImage?.height ?? 1024;

      const pad = 12;
      const availW = Math.max(40, viewW - pad * 2);
      const availH = Math.max(40, viewH - pad * 2);
      const baseScale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * baseScale * zoom;
      const drawH = imgH * baseScale * zoom;
      const drawX = (viewW - drawW) / 2 + pan.x;
      const drawY = (viewH - drawH) / 2 + pan.y;

      return { drawX, drawY, drawW, drawH, imgW, imgH };
    },
    [activeImage?.width, activeImage?.height, zoom, pan.x, pan.y],
  );

  // Convert client pointer position to normalized [0..1] image coordinates
  const clientToNormalized = useCallback(
    (clientX: number, clientY: number): NormalizedPoint | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const { drawX, drawY, drawW, drawH } = computeImageRect(rect.width, rect.height);
      if (drawW <= 1 || drawH <= 1) return null;
      const nx = Math.max(0, Math.min(1, (cx - drawX) / drawW));
      const ny = Math.max(0, Math.min(1, (cy - drawY) / drawH));
      return { x: nx, y: ny };
    },
    [computeImageRect],
  );

  const computeCaliperMm = useCallback(
    (seg: CaliperSegment): number => {
      const spacing = activeImage?.pixelSpacingMm ?? 0.25;
      const src = sourceBufferRef.current;
      const w = src?.width ?? activeImage?.width ?? 1024;
      const h = src?.height ?? activeImage?.height ?? 1024;
      const dxMm = (seg.p2.x - seg.p1.x) * w * spacing;
      const dyMm = (seg.p2.y - seg.p1.y) * h * spacing;
      return Math.round(Math.hypot(dxMm, dyMm) * 10) / 10;
    },
    [activeImage?.pixelSpacingMm, activeImage?.width, activeImage?.height],
  );

  // Render composite 2D canvas (processed medical image + default ROI + user ROI pin + mm caliper)
  const drawComposite = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const rect = stage.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Deep radiology dark background
    ctx.fillStyle = '#060911';
    ctx.fillRect(0, 0, cssW, cssH);

    const { drawX, drawY, drawW, drawH } = computeImageRect(cssW, cssH);
    const procCanvas = processedCanvasRef.current;

    if (procCanvas) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(procCanvas, drawX, drawY, drawW, drawH);

      // Subtle hairline image frame
      ctx.strokeStyle = 'rgba(27, 38, 59, 0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(drawX, drawY, drawW, drawH);
    }

    // Draw case default ROI subtle dashed reference guide if present
    const defRoi = activeImage?.defaultRoi;
    if (defRoi && procCanvas) {
      const rx = drawX + defRoi.x * drawW;
      const ry = drawY + defRoi.y * drawH;
      const rRad = (defRoi.radius ?? 0.12) * Math.min(drawW, drawH);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle =
        defRoi.severity === 'alert'
          ? 'rgba(244, 63, 94, 0.72)'
          : 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rx, ry, rRad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
      const label = defRoi.label;
      const tw = ctx.measureText(label).width;
      const lx = Math.min(Math.max(rx - tw / 2, 8), cssW - tw - 16);
      const ly = Math.max(ry - rRad - 10, 18);
      ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
      ctx.fillRect(lx - 4, ly - 10, tw + 8, 14);
      ctx.fillStyle = defRoi.severity === 'alert' ? '#FDA4AF' : '#FCD34D';
      ctx.fillText(label, lx, ly);
      ctx.restore();
    }

    // Draw user interactive ROI Pin crosshair reticle
    if (roiPin && procCanvas) {
      const px = drawX + roiPin.x * drawW;
      const py = drawY + roiPin.y * drawH;
      ctx.save();

      // Outer teal glow ring
      ctx.strokeStyle = 'rgba(20, 184, 166, 0.35)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp inner ring
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.stroke();

      // Precision crosshair ticks
      ctx.beginPath();
      ctx.moveTo(px - 20, py);
      ctx.lineTo(px - 6, py);
      ctx.moveTo(px + 6, py);
      ctx.lineTo(px + 20, py);
      ctx.moveTo(px, py - 20);
      ctx.lineTo(px, py - 6);
      ctx.moveTo(px, py + 6);
      ctx.lineTo(px, py + 20);
      ctx.stroke();

      // Center dot
      ctx.fillStyle = '#2DD4BF';
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // ROI pill
      const pillText = `ROI (${Math.round(roiPin.x * 100)}%, ${Math.round(roiPin.y * 100)}%)`;
      ctx.font = '600 10px ui-monospace, monospace';
      const tw = ctx.measureText(pillText).width;
      const bx = Math.min(px + 16, cssW - tw - 14);
      const by = Math.max(py - 16, 16);
      ctx.fillStyle = 'rgba(8, 12, 20, 0.9)';
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.65)';
      ctx.lineWidth = 1;
      ctx.fillRect(bx - 5, by - 10, tw + 10, 15);
      ctx.strokeRect(bx - 5, by - 10, tw + 10, 15);
      ctx.fillStyle = '#5EEAD4';
      ctx.fillText(pillText, bx, by + 1);
      ctx.restore();
    }

    // Draw interactive Caliper measurement line in millimeters
    if (caliper && procCanvas) {
      const x1 = drawX + caliper.p1.x * drawW;
      const y1 = drawY + caliper.p1.y * drawH;
      const x2 = drawX + caliper.p2.x * drawW;
      const y2 = drawY + caliper.p2.y * drawH;
      const mm = computeCaliperMm(caliper);

      ctx.save();
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Perpendicular end crossbars
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 6;
      const ny = (dx / len) * 6;

      ctx.beginPath();
      ctx.moveTo(x1 - nx, y1 - ny);
      ctx.lineTo(x1 + nx, y1 + ny);
      ctx.moveTo(x2 - nx, y2 - ny);
      ctx.lineTo(x2 + nx, y2 + ny);
      ctx.stroke();

      // Endpoint dots
      ctx.fillStyle = '#5EEAD4';
      for (const [ex, ey] of [
        [x1, y1],
        [x2, y2],
      ]) {
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating mm label
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const text = `${mm.toFixed(1)} mm`;
      ctx.font = '700 11px ui-monospace, monospace';
      const tw = ctx.measureText(text).width;
      const lx = Math.min(Math.max(midX - tw / 2, 10), cssW - tw - 14);
      const ly = Math.max(midY - 12, 18);

      ctx.fillStyle = 'rgba(8, 12, 20, 0.94)';
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 1.2;
      ctx.fillRect(lx - 6, ly - 11, tw + 12, 17);
      ctx.strokeRect(lx - 6, ly - 11, tw + 12, 17);
      ctx.fillStyle = '#5EEAD4';
      ctx.fillText(text, lx, ly + 1);
      ctx.restore();
    }

    ctx.restore();
  }, [activeImage?.defaultRoi, caliper, computeCaliperMm, computeImageRect, roiPin]);

  useEffect(() => {
    drawComposite();
  }, [drawComposite, renderTick]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => drawComposite());
    obs.observe(stage);
    return () => obs.disconnect();
  }, [drawComposite]);

  const applyPreset = (preset: PacsPreset) => {
    setActivePreset(preset.id);
    setWindowWidth(preset.windowWidth);
    setWindowLevel(preset.windowLevel);
    setInvert(preset.invert);
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    applyPreset(PACS_PRESETS[0]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !activeImage) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (tool === 'roi') {
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (pt) {
        onRoiPinChange({
          x: Math.round(pt.x * 1000) / 1000,
          y: Math.round(pt.y * 1000) / 1000,
          label: 'Pinned ROI',
        });
      }
      return;
    }

    if (tool === 'caliper') {
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (pt) {
        pointerStateRef.current = {
          active: true,
          mode: 'caliper',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          caliperStart: pt,
        };
        const seg = { p1: pt, p2: pt };
        setCaliper(seg);
      }
      return;
    }

    pointerStateRef.current = {
      active: true,
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active) return;

    if (ps.mode === 'pan') {
      const dx = e.clientX - ps.startClientX;
      const dy = e.clientY - ps.startClientY;
      setPan({ x: ps.startPanX + dx, y: ps.startPanY + dy });
      return;
    }

    if (ps.mode === 'caliper' && ps.caliperStart) {
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (pt) {
        const seg = { p1: ps.caliperStart, p2: pt };
        setCaliper(seg);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active) return;
    ps.active = false;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (ps.mode === 'caliper' && ps.caliperStart) {
      const pt = clientToNormalized(e.clientX, e.clientY);
      if (pt) {
        const seg = { p1: ps.caliperStart, p2: pt };
        const mm = computeCaliperMm(seg);
        if (mm >= 0.2) {
          setCaliper(seg);
          onCaliperChange(mm);
        } else {
          setCaliper(null);
          onCaliperChange(null);
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.6, Math.min(6, Math.round(z * factor * 100) / 100)));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && /^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      onQuickFileDrop(file);
    }
  };

  const cursorClass =
    tool === 'roi' || tool === 'caliper' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing';

  return (
    <div
      data-testid="medical-image-viewer"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#0A101B]"
    >
      {/* Top Compact PACS Tool Header */}
      <div className="flex items-center justify-between gap-1.5 border-b border-[#1B263B] bg-[#0D1422] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400" />
          <span className="truncate text-[11px] font-semibold text-slate-200">
            {activeImage ? activeImage.title : 'Medical Image Viewer'}
          </span>
          {images.length > 1 && onSelectImage && (
            <select
              aria-label="Select case image"
              value={activeImage?.id ?? ''}
              onChange={(e) => onSelectImage(e.target.value)}
              className="rounded border border-[#1B263B] bg-[#080C14] px-1.5 py-0.5 text-[10px] text-slate-300 outline-none focus:border-teal-500"
            >
              {images.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Interactive Mode Tools */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="viewer-tool-pan"
            onClick={() => setTool('pan')}
            title="Pan & Zoom"
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
              tool === 'pan'
                ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hand className="h-3 w-3" />
            <span className="hidden xl:inline">Pan</span>
          </button>

          <button
            type="button"
            data-testid="viewer-tool-caliper"
            onClick={() => setTool('caliper')}
            title="Measure distance in mm (click & drag)"
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
              tool === 'caliper'
                ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ruler className="h-3 w-3" />
            <span className="hidden xl:inline">mm</span>
          </button>

          <button
            type="button"
            data-testid="viewer-tool-roi"
            onClick={() => setTool('roi')}
            title="Place Region-of-Interest pin for MedGemma 2"
            className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
              tool === 'roi'
                ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span className="hidden xl:inline">ROI</span>
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, Math.round(z * 1.2 * 100) / 100))}
            title="Zoom in"
            className="flex h-6 w-6 items-center justify-center rounded border border-[#1B263B] bg-[#080C14] text-slate-400 hover:border-[#2C3E5E] hover:text-slate-200"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z / 1.2) * 100) / 100))}
            title="Zoom out"
            className="flex h-6 w-6 items-center justify-center rounded border border-[#1B263B] bg-[#080C14] text-slate-400 hover:border-[#2C3E5E] hover:text-slate-200"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Reset zoom, pan & windowing"
            className="flex h-6 w-6 items-center justify-center rounded border border-[#1B263B] bg-[#080C14] text-slate-400 hover:border-teal-500/50 hover:text-teal-300"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onOpenUploadModal}
            title="Upload local PNG/JPG/WebP medical image (100% offline)"
            className="flex h-6 items-center gap-1 rounded border border-teal-500/35 bg-teal-500/10 px-1.5 text-[10px] font-medium text-teal-300 transition-colors hover:bg-teal-500/20"
          >
            <Upload className="h-3 w-3" />
          </button>
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Return to split view' : 'Expand Medical Viewer'}
              className="flex h-6 w-6 items-center justify-center rounded border border-[#1B263B] bg-[#080C14] text-slate-400 hover:border-teal-500/50 hover:text-teal-300"
            >
              {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
          )}
        </div>
      </div>

      {/* Main Interactive 2D Medical Canvas */}
      <div ref={stageRef} className="relative flex-1 min-h-0 overflow-hidden bg-[#060911]">
        {activeImage ? (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            aria-label={`Medical image canvas: ${activeImage.title}`}
            className={`block h-full w-full touch-none select-none ${cursorClass}`}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            <Upload className="h-7 w-7 text-slate-500" />
            <p className="text-xs text-slate-400">
              Drop a local X-ray, skin photo, or lab scan here (100% offline)
            </p>
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="rounded-md border border-teal-500/50 bg-teal-500/15 px-3 py-1 text-xs font-medium text-teal-200 hover:bg-teal-500/25"
            >
              Upload Local Image
            </button>
          </div>
        )}

        {/* Loading / Error Overlays */}
        {isLoadingImage && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#060911]/70">
            <span className="rounded-md border border-[#1B263B] bg-[#0E1522] px-2.5 py-1 text-[11px] text-teal-300">
              Loading DICOM/Image buffer…
            </span>
          </div>
        )}
        {imageError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#060911]/85 p-4 text-center">
            <span className="text-xs text-rose-300">{imageError}</span>
          </div>
        )}

        {/* Top-left Measurement & ROI Telemetry HUD */}
        <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-1.5">
          {activeImage && (
            <span className="rounded bg-[#080C14]/85 px-1.5 py-0.5 font-mono-tabular text-[9px] text-slate-400 border border-[#1B263B]/80">
              {Math.round(zoom * 100)}% · {activeImage.pixelSpacingMm} mm/px
            </span>
          )}

          {caliperMm !== null && (
            <span className="pointer-events-auto flex items-center gap-1 rounded border border-teal-400/50 bg-[#080C14]/90 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-teal-300">
              <Ruler className="h-2.5 w-2.5" />
              {caliperMm.toFixed(1)} mm
              <button
                type="button"
                aria-label="Clear caliper measurement"
                onClick={() => {
                  setCaliper(null);
                  onCaliperChange(null);
                }}
                className="ml-0.5 text-slate-400 hover:text-rose-300"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          )}

          {roiPin && (
            <span className="pointer-events-auto flex items-center gap-1 rounded border border-teal-400/50 bg-[#080C14]/90 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-teal-300">
              <Crosshair className="h-2.5 w-2.5" />
              ROI ({Math.round(roiPin.x * 100)}%, {Math.round(roiPin.y * 100)}%)
              <button
                type="button"
                aria-label="Clear ROI pin"
                onClick={() => onRoiPinChange(null)}
                className="ml-0.5 text-slate-400 hover:text-rose-300"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          )}
        </div>

        {/* Drag-and-Drop Upload Overlay */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-teal-400 bg-[#080C14]/90 backdrop-blur-sm">
            <Upload className="h-7 w-7 text-teal-300" />
            <p className="mt-1.5 text-xs font-semibold text-teal-100">
              Drop Local Medical Image (100% Offline)
            </p>
            <p className="text-[10px] text-slate-400">PNG · JPG · WebP — stays strictly on this PC</p>
          </div>
        )}
      </div>

      {/* Bottom Compact PACS Windowing Bar (Presets + W/L Sliders) */}
      <div className="border-t border-[#1B263B] bg-[#0D1422] px-2.5 py-1.5 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 overflow-x-auto">
            {PACS_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-teal-500/60 bg-teal-500/20 text-teal-200'
                      : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
          {activeImage?.defaultRoi && !roiPin && (
            <button
              type="button"
              onClick={() =>
                onRoiPinChange({
                  x: activeImage.defaultRoi!.x,
                  y: activeImage.defaultRoi!.y,
                  label: activeImage.defaultRoi!.label,
                })
              }
              className="shrink-0 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium text-amber-300 hover:bg-amber-500/20"
            >
              Pin ROI
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="shrink-0 font-mono-tabular text-[9px] uppercase text-slate-400">
              WW
            </span>
            <input
              type="range"
              aria-label="Window Width (Contrast)"
              min={30}
              max={220}
              value={windowWidth}
              onChange={(e) => {
                setActivePreset('custom');
                setWindowWidth(Number(e.target.value));
              }}
              className="vl-slider w-full"
            />
            <span className="w-7 text-right font-mono-tabular text-[9px] text-slate-300">
              {windowWidth}
            </span>
          </label>

          <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="shrink-0 font-mono-tabular text-[9px] uppercase text-slate-400">
              WL
            </span>
            <input
              type="range"
              aria-label="Window Level (Brightness)"
              min={12}
              max={88}
              value={windowLevel}
              onChange={(e) => {
                setActivePreset('custom');
                setWindowLevel(Number(e.target.value));
              }}
              className="vl-slider w-full"
            />
            <span className="w-7 text-right font-mono-tabular text-[9px] text-slate-300">
              {windowLevel}
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
