import { BookOpen, CheckCircle2, X } from 'lucide-react';
import type { ClinicalGuidelineChunk, OrganId } from '@shared/types';
import { ORGAN_META } from '@/lib/clinicalHelpers';

interface CitationDrawerProps {
  openCitationId: number | null;
  guidelines: ClinicalGuidelineChunk[];
  onSelectCitation: (id: number) => void;
  onClose: () => void;
  onJumpToOrgan: (organ: OrganId) => void;
}

export function CitationDrawer({
  openCitationId,
  guidelines,
  onSelectCitation,
  onClose,
  onJumpToOrgan,
}: CitationDrawerProps) {
  if (openCitationId === null) return null;

  const active =
    guidelines.find((g) => g.id === openCitationId) ?? guidelines[0] ?? null;

  return (
    <div
      data-testid="citation-drawer"
      className="vl-no-print fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Clinical Guideline Citation Drawer"
        className="flex h-full w-full max-w-md flex-col border-l border-[#1B263B] bg-[#0B1220] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1B263B] px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-teal-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Clinical Guideline Reference
              </h2>
              <p className="text-[10.5px] text-slate-400">
                Local offline verified medical corpus ({guidelines.length} guidelines)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close citation drawer"
            className="rounded-lg border border-[#1B263B] bg-[#080C14] p-1.5 text-slate-400 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Citation Full Detail */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {active && (
            <div className="rounded-xl border border-teal-500/45 bg-[#0E1728] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <span className="rounded border border-teal-400/50 bg-teal-500/20 px-2 py-0.5 font-mono-tabular text-xs font-bold text-teal-200">
                  [{active.id}]
                </span>
                <span className="rounded border border-[#1B263B] bg-[#080C14] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
                  {active.category} · {active.year}
                </span>
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-50">{active.shortTitle}</h3>
                <p className="mt-0.5 text-xs font-medium text-teal-300">{active.source}</p>
              </div>

              <div className="rounded-lg border border-[#1B263B] bg-[#080C14] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Guideline Excerpt
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-200">{active.summary}</p>
              </div>

              {active.keyThresholds.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Key Clinical Thresholds
                  </div>
                  <ul className="space-y-1">
                    {active.keyThresholds.map((thr, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 rounded-md border border-[#1B263B]/70 bg-[#080C14]/70 px-2.5 py-1.5 text-[11px] text-slate-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{thr}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {active.organs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-400">Related Systems:</span>
                  {active.organs.map((org) => (
                    <button
                      key={org}
                      type="button"
                      onClick={() => {
                        onJumpToOrgan(org);
                        onClose();
                      }}
                      className="rounded-full border border-teal-500/40 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/25"
                    >
                      Focus {ORGAN_META[org].shortLabel} in 3D
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Quick Jump Index of All 12 Corpus Guidelines */}
          <div className="space-y-1.5">
            <h4 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              All Verified Local Guidelines
            </h4>
            <div className="space-y-1">
              {guidelines.map((g) => {
                const isSelected = g.id === active?.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectCitation(g.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                      isSelected
                        ? 'border-teal-400/60 bg-teal-500/15 text-teal-100'
                        : 'border-[#1B263B] bg-[#080C14] text-slate-300 hover:border-[#2C3E5E]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 font-mono-tabular text-[10.5px] font-bold text-teal-400">
                        [{g.id}]
                      </span>
                      <span className="truncate text-[11px] font-medium">{g.shortTitle}</span>
                    </div>
                    <span className="shrink-0 font-mono-tabular text-[10px] text-slate-500">
                      {g.year}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
