import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Sparkles } from 'lucide-react';
import type { OrganId, OrganStatusLink } from '@shared/types';
import { AnatomyEngine } from '@/anatomy3d/AnatomyEngine';
import {
  ORGAN_META,
  ORGAN_ORDER,
  severityBadgeClass,
  severityDotClass,
} from '@/lib/clinicalHelpers';

interface AnatomyCanvasProps {
  organStatuses: OrganStatusLink[];
  selectedOrgan: OrganId | null;
  onSelectOrgan: (organ: OrganId | null) => void;
  focusRequest?: { organ: OrganId; nonce: number } | null;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

export function AnatomyCanvas({
  organStatuses,
  selectedOrgan,
  onSelectOrgan,
  focusRequest,
  isExpanded,
  onToggleExpand,
}: AnatomyCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AnatomyEngine | null>(null);

  const [webglAvailable, setWebglAvailable] = useState(true);
  const [skinVisible, setSkinVisible] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<{
    organ: OrganId;
    x: number;
    y: number;
  } | null>(null);

  const onSelectRef = useRef(onSelectOrgan);
  onSelectRef.current = onSelectOrgan;

  const statusMap = useMemo(() => {
    const map = new Map<OrganId, OrganStatusLink>();
    for (const st of organStatuses) {
      map.set(st.organ, st);
    }
    return map;
  }, [organStatuses]);

  // Initialize raw WebGL2 engine once on mount and cleanly dispose on unmount
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const engine = new AnatomyEngine(canvas, {
      onHoverChange: ({ organ, clientX, clientY }) => {
        if (!organ) {
          setHoverInfo(null);
          return;
        }
        const rect = container.getBoundingClientRect();
        setHoverInfo({
          organ,
          x: Math.min(Math.max(clientX - rect.left, 16), Math.max(16, rect.width - 190)),
          y: Math.min(Math.max(clientY - rect.top - 12, 16), Math.max(16, rect.height - 96)),
        });
      },
      onSelectOrgan: (organ) => {
        onSelectRef.current(organ);
      },
    });

    engineRef.current = engine;
    setWebglAvailable(engine.isReady());

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => engine.resize())
        : null;
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync dynamic organ statuses from active FHIR patient
  useEffect(() => {
    engineRef.current?.setOrganStatuses(organStatuses);
  }, [organStatuses]);

  const prevSelectedOrganRef = useRef<OrganId | null>(selectedOrgan);

  // Sync selected organ; smoothly glide back to full-body default pose when cleared ("All Systems")
  useEffect(() => {
    const wasSelected = prevSelectedOrganRef.current !== null;
    prevSelectedOrganRef.current = selectedOrgan;
    if (selectedOrgan === null && wasSelected) {
      engineRef.current?.setSelectedOrgan(null, true);
    } else {
      engineRef.current?.setSelectedOrgan(selectedOrgan, false);
    }
  }, [selectedOrgan]);

  // Sync dermal shell visibility
  useEffect(() => {
    engineRef.current?.setSkinVisible(skinVisible);
  }, [skinVisible]);

  // Smooth auto-focus camera when organ is clicked from MedGemma 2 report or chip
  useEffect(() => {
    if (focusRequest?.organ) {
      engineRef.current?.focusOrgan(focusRequest.organ);
    }
  }, [focusRequest]);

  const handleChipClick = (organ: OrganId) => {
    const next = selectedOrgan === organ ? null : organ;
    onSelectOrgan(next);
    if (next) {
      engineRef.current?.focusOrgan(next);
    } else {
      engineRef.current?.resetView();
    }
  };

  const handleReset = () => {
    onSelectOrgan(null);
    engineRef.current?.resetView();
  };

  const activeOrgan = hoverInfo?.organ ?? selectedOrgan;
  const activeStatus = activeOrgan ? statusMap.get(activeOrgan) : undefined;

  return (
    <div
      ref={containerRef}
      data-testid="anatomy-atlas"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,rgba(20,184,166,0.11),rgba(8,12,20,0.98)_72%)]"
    >
      {/* Top subtle overlay header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-3 py-2">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-[#1B263B]/90 bg-[#080C14]/80 px-2 py-1 backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-400 shadow-[0_0_6px_#14B8A6]" />
          <span className="text-[11px] font-semibold tracking-wide text-slate-200">
            3D Anatomy Atlas
          </span>
          <span className="text-[10px] font-mono-tabular text-teal-400/90">WebGL2</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSkinVisible((v) => !v)}
            title="Toggle dermal contour halo"
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
              skinVisible
                ? 'border-teal-500/40 bg-teal-500/15 text-teal-200'
                : 'border-[#1B263B] bg-[#0E1522]/85 text-slate-400 hover:text-slate-200'
            }`}
          >
            Dermal
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="Reset 3D camera"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[#1B263B] bg-[#0E1522]/85 text-slate-300 transition-colors hover:border-teal-500/50 hover:text-teal-300"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Return to split view' : 'Expand 3D Anatomy'}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-[#1B263B] bg-[#0E1522]/85 text-slate-300 transition-colors hover:border-teal-500/50 hover:text-teal-300"
            >
              {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
          )}
        </div>
      </div>

      {/* Main WebGL2 Canvas */}
      <div className="relative flex-1 min-h-0">
        <canvas
          ref={canvasRef}
          aria-label="Interactive 3D Anatomy Atlas"
          className={`h-full w-full touch-none select-none ${webglAvailable ? 'block' : 'hidden'}`}
        />

        {/* Graceful Fallback for non-WebGL2 environments (e.g. jsdom tests) */}
        {!webglAvailable && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
            <svg
              viewBox="0 0 180 260"
              className="h-44 w-32 text-teal-400/70"
              aria-hidden="true"
            >
              <ellipse cx="90" cy="36" rx="22" ry="26" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M68 68 C42 74 32 94 36 135 C40 175 52 205 56 244 L124 244 C128 205 140 175 144 135 C148 94 138 74 112 68 Z"
                fill="rgba(20,184,166,0.08)"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle cx="90" cy="34" r="11" fill="#10B981" opacity="0.7" />
              <ellipse cx="70" cy="112" rx="14" ry="22" fill="#10B981" opacity="0.65" />
              <ellipse cx="110" cy="112" rx="14" ry="22" fill="#10B981" opacity="0.65" />
              <circle cx="96" cy="118" r="10" fill="#F59E0B" opacity="0.85" />
              <ellipse cx="74" cy="152" rx="16" ry="9" fill="#10B981" opacity="0.7" />
              <ellipse cx="70" cy="178" rx="8" ry="12" fill="#F43F5E" opacity="0.85" />
              <ellipse cx="110" cy="176" rx="8" ry="12" fill="#F43F5E" opacity="0.85" />
            </svg>
            <span className="text-[11px] text-slate-400">
              Interactive organ map active (use chips below)
            </span>
          </div>
        )}

        {/* Floating hover tooltip */}
        {hoverInfo && (
          <div
            style={{ left: hoverInfo.x, top: hoverInfo.y }}
            className="pointer-events-none absolute z-20 w-48 rounded-lg border border-teal-500/40 bg-[#0B1220]/95 px-2.5 py-2 shadow-xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">
                {ORGAN_META[hoverInfo.organ].shortLabel}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${severityBadgeClass(
                  statusMap.get(hoverInfo.organ)?.severity ?? 'normal',
                )}`}
              >
                {statusMap.get(hoverInfo.organ)?.severity ?? 'normal'}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-300">
              {statusMap.get(hoverInfo.organ)?.summary ?? ORGAN_META[hoverInfo.organ].system}
            </p>
          </div>
        )}

        {/* Selected organ compact callout (bottom-left above chips) */}
        {selectedOrgan && !hoverInfo && activeStatus && (
          <div className="pointer-events-none absolute bottom-11 left-2.5 right-2.5 z-10 rounded-lg border border-[#1B263B] bg-[#0B1220]/90 px-2.5 py-1.5 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="h-3 w-3 shrink-0 text-teal-400" />
                <span className="truncate text-[11px] font-semibold text-slate-100">
                  {ORGAN_META[selectedOrgan].label}
                </span>
              </div>
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${severityBadgeClass(
                  activeStatus.severity,
                )}`}
              >
                {activeStatus.severity}
              </span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-300">
              {activeStatus.summary}
            </p>
          </div>
        )}

        {/* Subtle orbit hint */}
        {!selectedOrgan && !hoverInfo && (
          <div className="pointer-events-none absolute bottom-11 right-2.5 z-10 rounded bg-[#080C14]/70 px-1.5 py-0.5 text-[9px] text-slate-500">
            Drag to orbit · Scroll zoom · Click organ
          </div>
        )}
      </div>

      {/* Bottom Quick-Select Organ Chips */}
      <div className="z-10 flex items-center gap-1 overflow-x-auto border-t border-[#1B263B]/80 bg-[#0A101B]/95 px-2 py-1.5">
        {ORGAN_ORDER.map((organ) => {
          const status = statusMap.get(organ);
          const sev = status?.severity ?? 'normal';
          const isSelected = selectedOrgan === organ;
          return (
            <button
              key={organ}
              type="button"
              data-testid={`organ-chip-${organ}`}
              onClick={() => handleChipClick(organ)}
              className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium transition-all ${
                isSelected
                  ? 'border-teal-400/70 bg-teal-500/20 text-teal-100 shadow-[0_0_12px_rgba(20,184,166,0.22)]'
                  : 'border-[#1B263B] bg-[#0E1522] text-slate-300 hover:border-[#2C3E5E] hover:text-slate-100'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${severityDotClass(sev)} ${
                  sev === 'alert' ? 'vl-pulse-dot' : ''
                }`}
              />
              <span>{ORGAN_META[organ].shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
