import { Fragment, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cpu,
  Crosshair,
  FileText,
  RefreshCw,
  Ruler,
  Send,
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AnalyzeResponse,
  AudienceMode,
  OrganId,
  PatientCaseBundle,
  ToolExecutionStep,
} from '@shared/types';
import type { ActiveRoiPin } from '@/components/MedicalImageViewer';
import { ORGAN_META, severityBadgeClass, severityDotClass } from '@/lib/clinicalHelpers';

interface AgentCoPilotProps {
  bundle: PatientCaseBundle | null;
  mode: AudienceMode;
  analysis: AnalyzeResponse | null;
  analyzing: boolean;
  error: string | null;
  roiPin: ActiveRoiPin | null;
  caliperMm: number | null;
  onClearRoiPin: () => void;
  onClearCaliper: () => void;
  onRunAnalysis: (prompt: string) => void;
  onJumpToOrgan: (organ: OrganId) => void;
  onOpenCitation: (citationId: number) => void;
  onOpenPrepBrief: () => void;
}

/**
 * Renders inline bold (**text**), inline code (`code`), and interactive [1]..[12] citation badges.
 */
function renderInlineTokens(
  text: string,
  onOpenCitation: (id: number) => void,
  keyPrefix: string,
) {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,2}\])/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    const k = `${keyPrefix}-${idx}`;
    const citeMatch = /^\[(\d{1,2})\]$/.exec(part);
    if (citeMatch) {
      const cid = Number.parseInt(citeMatch[1], 10);
      return (
        <button
          key={k}
          type="button"
          data-testid={`inline-citation-${cid}`}
          onClick={() => onOpenCitation(cid)}
          className="mx-0.5 inline-flex items-center rounded border border-teal-500/45 bg-teal-500/15 px-1 py-0 font-mono-tabular text-[10px] font-semibold text-teal-300 align-baseline transition-colors hover:bg-teal-500/30 hover:text-teal-100"
        >
          [{cid}]
        </button>
      );
    }

    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={k} className="font-semibold text-slate-50">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={k}
          className="rounded bg-[#080C14] px-1 py-0.5 font-mono-tabular text-[10.5px] text-teal-200 border border-[#1B263B]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <Fragment key={k}>{part}</Fragment>;
  });
}

function ClinicalMarkdown({
  markdown,
  onOpenCitation,
}: {
  markdown: string;
  onOpenCitation: (id: number) => void;
}) {
  const lines = markdown.split(/\r?\n/);

  return (
    <div className="space-y-1.5 text-[12px] leading-relaxed text-slate-200">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;

        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-1 text-[12px] font-semibold text-teal-300">
              {renderInlineTokens(line.slice(4), onOpenCitation, `h3-${idx}`)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-1.5 text-[12.5px] font-bold text-slate-100">
              {renderInlineTokens(line.slice(3), onOpenCitation, `h2-${idx}`)}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400/80" />
              <p className="flex-1 text-slate-200">
                {renderInlineTokens(line.slice(2), onOpenCitation, `li-${idx}`)}
              </p>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          const match = /^(\d+\.)\s+(.*)$/.exec(line)!;
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-teal-400">
                {match[1]}
              </span>
              <p className="flex-1 text-slate-200">
                {renderInlineTokens(match[2], onOpenCitation, `ol-${idx}`)}
              </p>
            </div>
          );
        }

        return (
          <p key={idx} className="text-slate-200">
            {renderInlineTokens(line, onOpenCitation, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

function ToolTraceRow({ step }: { step: ToolExecutionStep }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg border border-[#1B263B] bg-[#080C14]/90">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[#0F1828]/80"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <CheckCircle2
            className={`h-3 w-3 shrink-0 ${
              step.status === 'completed' ? 'text-emerald-400' : 'text-amber-400'
            }`}
          />
          <span className="shrink-0 font-mono-tabular text-[10.5px] font-semibold text-teal-300">
            {step.tool}
          </span>
          <span className="min-w-0 truncate text-[10.5px] text-slate-400">
            — {step.outputSummary}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="font-mono-tabular text-[9.5px] text-slate-500">
            {step.durationMs}ms
          </span>
          {expanded ? (
            <ChevronDown className="h-3 w-3 text-slate-500" />
          ) : (
            <ChevronRight className="h-3 w-3 text-slate-500" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-[#1B263B] px-2.5 py-2 space-y-1">
          <div className="text-[10px] text-slate-400">
            <span className="font-semibold text-slate-300">Input:</span> {step.inputSummary}
          </div>
          {step.payload !== undefined && (
            <pre className="max-h-36 overflow-auto rounded border border-[#1B263B] bg-[#05080F] p-2 font-mono-tabular text-[9.5px] leading-relaxed text-slate-300">
              {typeof step.payload === 'string'
                ? step.payload
                : JSON.stringify(step.payload, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export function AgentCoPilot({
  bundle,
  mode,
  analysis,
  analyzing,
  error,
  roiPin,
  caliperMm,
  onClearRoiPin,
  onClearCaliper,
  onRunAnalysis,
  onJumpToOrgan,
  onOpenCitation,
  onOpenPrepBrief,
}: AgentCoPilotProps) {
  const [promptInput, setPromptInput] = useState('');
  const [traceOpen, setTraceOpen] = useState(true);
  const [showPatientDiffs, setShowPatientDiffs] = useState(false);
  const [checkedQuestions, setCheckedQuestions] = useState<Record<string, boolean>>({});

  const suggestedChips = useMemo(() => {
    const base = bundle?.suggestedPrompts[mode] ?? [];
    const dynamic: string[] = [];
    if (roiPin && caliperMm !== null) {
      dynamic.push(
        `Evaluate the pinned ROI (${Math.round(roiPin.x * 100)}%, ${Math.round(
          roiPin.y * 100,
        )}%) measuring ${caliperMm.toFixed(1)} mm in clinical context`,
      );
    } else if (roiPin) {
      dynamic.push(
        `Inspect the pinned ROI at (${Math.round(roiPin.x * 100)}%, ${Math.round(
          roiPin.y * 100,
        )}%) on this study`,
      );
    } else if (caliperMm !== null) {
      dynamic.push(
        `Interpret the ${caliperMm.toFixed(1)} mm caliper measurement with clinical guidelines`,
      );
    }
    return [...dynamic, ...base].slice(0, 4);
  }, [bundle, mode, roiPin, caliperMm]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = promptInput.trim();
    if (!text || analyzing) return;
    onRunAnalysis(text);
    setPromptInput('');
  };

  const toggleQuestion = (q: string) => {
    const key = `${bundle?.patient.id ?? 'case'}::${q}`;
    setCheckedQuestions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isLiveGpu = analysis?.engineMode === 'live-medgemma' || analysis?.engineMode === 'live-local-llm';

  return (
    <aside
      data-testid="agent-copilot"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#1B263B] bg-[#0E1522]"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#1B263B] bg-[#0B1220] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 shrink-0 text-teal-400" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-xs font-bold tracking-wide text-slate-100">
                MedGemma 2 Co-Pilot
              </h2>
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                  mode === 'patient'
                    ? 'border-teal-500/40 bg-teal-500/15 text-teal-200'
                    : 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                }`}
              >
                {mode === 'patient' ? 'Plain-English' : 'Clinician'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <Cpu className="h-2.5 w-2.5 text-teal-400" />
              <span className="truncate">
                {analysis
                  ? isLiveGpu
                    ? `${analysis.modelUsed} · GPU`
                    : 'Offline Clinical Engine · Real Python & FHIR'
                  : 'Initializing local tools…'}
              </span>
              {analysis && (
                <span className="shrink-0 font-mono-tabular text-slate-500">
                  · {analysis.latencyMs}ms
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={analyzing || !bundle}
          onClick={() =>
            onRunAnalysis(
              bundle?.suggestedPrompts[mode]?.[0] ??
                'Provide a comprehensive grounded clinical analysis for this patient.',
            )
          }
          title="Re-run grounded agentic analysis"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#1B263B] bg-[#080C14] text-slate-300 transition-colors hover:border-teal-500/50 hover:text-teal-300 disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin text-teal-400' : ''}`} />
        </button>
      </div>

      {/* Prompt Input & Smart Case-Aware Chips (Strictly Zero-Voice!) */}
      <div className="border-b border-[#1B263B] bg-[#0B1220]/70 px-3 py-2 space-y-2">
        {/* Active Spatial Viewer Context Banner */}
        {(roiPin || caliperMm !== null) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="text-slate-400">Attached to analysis:</span>
            {roiPin && (
              <span className="inline-flex items-center gap-1 rounded border border-teal-500/45 bg-teal-500/15 px-1.5 py-0.5 font-mono-tabular text-teal-200">
                <Crosshair className="h-2.5 w-2.5" />
                ROI ({Math.round(roiPin.x * 100)}%, {Math.round(roiPin.y * 100)}%)
                <button type="button" onClick={onClearRoiPin} aria-label="Remove ROI context">
                  <X className="h-2.5 w-2.5 text-teal-300 hover:text-rose-300" />
                </button>
              </span>
            )}
            {caliperMm !== null && (
              <span className="inline-flex items-center gap-1 rounded border border-teal-500/45 bg-teal-500/15 px-1.5 py-0.5 font-mono-tabular text-teal-200">
                <Ruler className="h-2.5 w-2.5" />
                {caliperMm.toFixed(1)} mm
                <button type="button" onClick={onClearCaliper} aria-label="Remove caliper context">
                  <X className="h-2.5 w-2.5 text-teal-300 hover:text-rose-300" />
                </button>
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            data-testid="copilot-input"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder={
              mode === 'patient'
                ? 'Ask about labs, medications, or imaging in plain English…'
                : 'Query differentials, KDIGO/CURB-65 staging, or ROI findings…'
            }
            className="min-w-0 flex-1 rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none transition-colors focus:border-teal-500"
          />
          <button
            type="submit"
            data-testid="copilot-submit"
            disabled={analyzing || !promptInput.trim()}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:opacity-45"
          >
            <Send className="h-3 w-3" />
            <span>Analyze</span>
          </button>
        </form>

        {/* Suggested Prompt Chips */}
        {suggestedChips.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {suggestedChips.map((chip, idx) => (
              <button
                key={`${idx}-${chip.slice(0, 20)}`}
                type="button"
                disabled={analyzing}
                onClick={() => onRunAnalysis(chip)}
                className="max-w-full truncate rounded-md border border-[#1B263B] bg-[#0E1522] px-2 py-0.5 text-[10px] text-slate-300 transition-colors hover:border-teal-500/50 hover:bg-teal-500/10 hover:text-teal-100 disabled:opacity-45"
              >
                {chip}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Grounded Clinical Analysis Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-3">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {analyzing && !analysis && (
          <div className="space-y-2 py-6 text-center">
            <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-teal-500/30 border-t-teal-400" />
            <p className="text-xs font-medium text-teal-300">
              Executing local FHIR lookup, Python sandbox &amp; clinical guidelines…
            </p>
          </div>
        )}

        {analysis && (
          <>
            {/* Collapsible Agentic Tool-Call Execution Timeline */}
            <div
              data-testid="tool-trace-panel"
              className="rounded-xl border border-[#1B263B] bg-[#0B1220] p-2"
            >
              <button
                type="button"
                onClick={() => setTraceOpen((o) => !o)}
                className="flex w-full items-center justify-between text-left"
              >
                <div className="flex items-center gap-1.5">
                  <Wrench className="h-3 w-3 text-teal-400" />
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-300">
                    Verified Tool Execution ({analysis.toolTrace.length})
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-emerald-400">
                  {analyzing ? (
                    <span className="text-teal-300">Updating…</span>
                  ) : (
                    <span className="font-mono-tabular">100% grounded</span>
                  )}
                  {traceOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </div>
              </button>

              {traceOpen && (
                <div className="mt-2 space-y-1.5">
                  {analysis.toolTrace.map((step) => (
                    <ToolTraceRow key={step.id} step={step} />
                  ))}
                </div>
              )}
            </div>

            {/* Clinical Headline + Organ Jump Badges */}
            <div className="space-y-2">
              <h3 className="text-[13px] font-bold leading-snug text-slate-50">
                {analysis.headline}
              </h3>

              {analysis.highlightedOrgans.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">3D Focus:</span>
                  {analysis.highlightedOrgans.map((orgRef) => (
                    <button
                      key={orgRef.organ}
                      type="button"
                      data-testid={`organ-jump-${orgRef.organ}`}
                      onClick={() => onJumpToOrgan(orgRef.organ)}
                      title={orgRef.reason}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-all hover:brightness-125 ${severityBadgeClass(
                        orgRef.severity,
                      )}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${severityDotClass(orgRef.severity)}`} />
                      <span>{ORGAN_META[orgRef.organ].shortLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Key Findings Cards */}
            {analysis.keyFindings.length > 0 && (
              <div className="space-y-1.5">
                {analysis.keyFindings.map((finding, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[#1B263B] bg-[#0A111D] p-2.5 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${severityDotClass(
                            finding.severity,
                          )}`}
                        />
                        <span className="text-[11.5px] font-semibold text-slate-100">
                          {finding.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {finding.organ && (
                          <button
                            type="button"
                            onClick={() => onJumpToOrgan(finding.organ!)}
                            className="rounded border border-[#1B263B] bg-[#0E1522] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-teal-500/50 hover:text-teal-300"
                          >
                            {ORGAN_META[finding.organ].shortLabel}
                          </button>
                        )}
                        {finding.citationIds.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => onOpenCitation(cid)}
                            className="rounded border border-teal-500/40 bg-teal-500/15 px-1 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-teal-300 hover:bg-teal-500/25"
                          >
                            [{cid}]
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-300">{finding.detail}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Grounded Markdown Synthesis with Clickable Inline Citations */}
            <div className="rounded-xl border border-[#1B263B] bg-[#0B1220]/90 p-3">
              <ClinicalMarkdown
                markdown={analysis.summaryMarkdown}
                onOpenCitation={onOpenCitation}
              />
            </div>

            {/* Differential Considerations (Primary in Clinician Mode, Optional in Patient Mode) */}
            {analysis.differentials.length > 0 && (
              <div className="rounded-xl border border-[#1B263B] bg-[#0A111D] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-300">
                    Clinical Differentials ({analysis.differentials.length})
                  </span>
                  {mode === 'patient' && (
                    <button
                      type="button"
                      onClick={() => setShowPatientDiffs((v) => !v)}
                      className="text-[10px] text-teal-300 hover:text-teal-200"
                    >
                      {showPatientDiffs ? 'Hide clinician view' : 'Show for clinician'}
                    </button>
                  )}
                </div>

                {(mode === 'clinician' || showPatientDiffs) && (
                  <div className="space-y-1.5">
                    {analysis.differentials.map((diff, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#1B263B] bg-[#0E1522] p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-semibold text-slate-100">
                            {diff.condition}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                diff.likelihood === 'high'
                                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                  : diff.likelihood === 'moderate'
                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                    : 'border-slate-600 bg-slate-800 text-slate-300'
                              }`}
                            >
                              {diff.likelihood}
                            </span>
                            {diff.citationIds.map((cid) => (
                              <button
                                key={cid}
                                type="button"
                                onClick={() => onOpenCitation(cid)}
                                className="rounded border border-teal-500/40 bg-teal-500/15 px-1 py-0.5 font-mono-tabular text-[9px] font-semibold text-teal-300"
                              >
                                [{cid}]
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-[10.5px] text-slate-300">{diff.supportingEvidence}</p>
                        <p className="text-[10px] text-teal-300/90">
                          Next: {diff.nextDiagnosticStep}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Next Steps */}
            {analysis.nextSteps.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                  Recommended Follow-Up Actions
                </h4>
                {analysis.nextSteps.map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#1B263B] bg-[#0A111D] p-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            step.priority === 'urgent'
                              ? 'bg-rose-500/20 text-rose-300'
                              : step.priority === 'soon'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {step.priority}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-100">
                          {step.title}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-300">{step.detail}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {step.citationIds.map((cid) => (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => onOpenCitation(cid)}
                          className="rounded border border-teal-500/40 bg-teal-500/15 px-1 py-0.5 font-mono-tabular text-[9px] font-semibold text-teal-300"
                        >
                          [{cid}]
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Interactive Checkable "Questions to Ask Your Doctor" */}
            {analysis.doctorQuestions.length > 0 && (
              <div
                data-testid="doctor-questions-panel"
                className="rounded-xl border border-teal-500/35 bg-teal-500/[0.06] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">
                    Questions to Ask Your Doctor
                  </h4>
                  <button
                    type="button"
                    onClick={onOpenPrepBrief}
                    className="inline-flex items-center gap-1 rounded border border-teal-500/45 bg-[#080C14]/80 px-2 py-0.5 text-[10px] font-medium text-teal-300 hover:bg-teal-500/20"
                  >
                    <FileText className="h-2.5 w-2.5" />
                    <span>Print Sheet</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {analysis.doctorQuestions.map((q, idx) => {
                    const key = `${bundle?.patient.id ?? 'case'}::${q}`;
                    const checked = Boolean(checkedQuestions[key]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleQuestion(q)}
                        className="flex w-full items-start gap-2 rounded-lg border border-[#1B263B]/80 bg-[#080C14]/70 px-2.5 py-1.5 text-left transition-colors hover:border-teal-500/40"
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                        ) : (
                          <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                        <span
                          className={`text-[11px] leading-snug ${
                            checked ? 'line-through text-slate-500' : 'text-slate-200'
                          }`}
                        >
                          {q}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reference Citation Chips Footer */}
            {analysis.citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] font-medium text-slate-400">Sources:</span>
                {analysis.citations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenCitation(c.id)}
                    className="rounded border border-[#1B263B] bg-[#080C14] px-2 py-0.5 text-[10px] text-teal-300 hover:border-teal-500/50 hover:bg-teal-500/15"
                  >
                    [{c.id}] {c.shortTitle}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Calm, Pinned Safety Disclaimer Footer */}
      <footer className="border-t border-[#1B263B] bg-[#090E18] px-3 py-1.5 text-center text-[9.5px] leading-tight text-slate-500">
        100% Local &amp; Offline · Zero Cloud Uploads · Educational &amp; Visit-Prep Tool
        (HAI-DEF) — Not a Medical Diagnosis
      </footer>
    </aside>
  );
}
