import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, FileText, Printer, X } from 'lucide-react';
import type { PrepBriefResponse } from '@shared/types';
import { api } from '@/lib/api';
import { severityBadgeClass } from '@/lib/clinicalHelpers';

interface PrepBriefModalProps {
  open: boolean;
  patientId: string;
  onClose: () => void;
}

export function PrepBriefModal({ open, patientId, onClose }: PrepBriefModalProps) {
  const [brief, setBrief] = useState<PrepBriefResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !patientId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPrepBrief(patientId)
      .then((res) => {
        if (!cancelled) setBrief(res);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message || 'Failed to generate prep brief');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, patientId]);

  if (!open) return null;

  const handleCopyMarkdown = async () => {
    if (!brief?.printableMarkdown) return;
    try {
      await navigator.clipboard.writeText(brief.printableMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="prep-brief-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Doctor-Visit Prep Brief"
        className="vl-print-sheet flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#1B263B] bg-[#0B1220] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Controls (Hidden on Print) */}
        <div className="vl-no-print flex items-center justify-between border-b border-[#1B263B] bg-[#0E1522] px-5 py-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold text-slate-100">
              1-Page Doctor-Visit Prep Brief
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              disabled={!brief}
              className="flex items-center gap-1.5 rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 disabled:opacity-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy MD'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!brief}
              className="flex items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Visit Prep modal"
              className="rounded-lg border border-[#1B263B] bg-[#080C14] p-1.5 text-slate-400 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page Clinical Visit Sheet */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading && (
            <div className="py-12 text-center text-xs text-teal-300">
              Generating verified Python + FHIR Doctor-Visit Prep Brief…
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {brief && (
            <>
              {/* Header Banner */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1B263B] pb-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-teal-400">
                    VitaLens · Local Private Clinical Visit Summary
                  </div>
                  <h1 className="mt-0.5 text-lg font-bold text-slate-50">{brief.patientName}</h1>
                  <p className="text-xs text-slate-300">{brief.demographics}</p>
                </div>
                <div className="text-right font-mono-tabular text-[10.5px] text-slate-400">
                  <div>Generated locally</div>
                  <div>{new Date(brief.generatedAt).toLocaleString()}</div>
                </div>
              </div>

              <div className="rounded-xl border border-teal-500/35 bg-teal-500/[0.06] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                  Primary Visit Focus
                </div>
                <p className="mt-0.5 text-xs font-semibold text-slate-100">{brief.headline}</p>
              </div>

              {/* Medication Safety Flags */}
              {brief.urgentAlerts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Medication &amp; Safety Alerts to Discuss</span>
                  </h3>
                  <div className="space-y-1.5">
                    {brief.urgentAlerts.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-rose-500/35 bg-rose-500/[0.08] p-2.5 text-xs"
                      >
                        <div className="font-semibold text-rose-200">{a.title}</div>
                        <p className="mt-0.5 text-[11px] text-slate-200">
                          {a.patientFriendlyExplanation}
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-teal-300">
                          Action: {a.recommendedAction}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Key Lab Trends Table */}
              {brief.keyLabChanges.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Key Longitudinal Lab Trends
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-[#1B263B]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#1B263B] bg-[#080C14] text-[10px] uppercase text-slate-400">
                        <tr>
                          <th className="px-3 py-1.5">Biomarker</th>
                          <th className="px-3 py-1.5">Baseline</th>
                          <th className="px-3 py-1.5">Latest</th>
                          <th className="px-3 py-1.5">Change</th>
                          <th className="px-3 py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1B263B]">
                        {brief.keyLabChanges.map((row) => (
                          <tr key={row.code}>
                            <td className="px-3 py-1.5 font-medium text-slate-100">{row.name}</td>
                            <td className="px-3 py-1.5 font-mono-tabular text-slate-400">
                              {row.firstValue} {row.unit} ({row.firstDate})
                            </td>
                            <td className="px-3 py-1.5 font-mono-tabular font-semibold text-slate-100">
                              {row.latestValue} {row.unit} ({row.latestDate})
                            </td>
                            <td className="px-3 py-1.5 font-mono-tabular text-slate-300">
                              {row.deltaText}
                            </td>
                            <td className="px-3 py-1.5">
                              <span
                                className={`vl-print-badge rounded border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase ${severityBadgeClass(
                                  row.status,
                                )}`}
                              >
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* 2-Column Grid: Active Meds & Verified Python Calculations */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Active Medications
                  </h3>
                  <div className="space-y-1">
                    {brief.activeMedications.map((m, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100">
                            {m.name} {m.dosage}
                          </span>
                          {m.flagged && (
                            <span className="vl-print-badge rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                              Flagged
                            </span>
                          )}
                        </div>
                        {m.timing && (
                          <div className="text-[10.5px] text-slate-400">{m.timing}</div>
                        )}
                        {m.flagNote && (
                          <div className="text-[10.5px] text-amber-300">{m.flagNote}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Python-Verified Clinical Scores
                  </h3>
                  <div className="space-y-1">
                    {brief.verifiedCalculations.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100">{c.name}</span>
                          <span className="font-mono-tabular font-bold text-teal-300">
                            {c.formatted}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10.5px] text-slate-300">{c.interpretation}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Questions for Doctor & Follow-Up Labs */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    Questions for My Clinician
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-200">
                    {brief.questionsForDoctor.map((q, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-0.5 font-mono-tabular text-teal-400">☐</span>
                        <span>{q}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Suggested Follow-Up Discussion Items
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {brief.suggestedFollowUpTests.map((t, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-teal-400">•</span>
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* Footer Disclaimer */}
              <div className="border-t border-[#1B263B] pt-2.5 text-[10px] text-slate-500">
                Prepared 100% locally via VitaLens (zero cloud uploads). For educational visit
                preparation only — not a medical diagnosis or prescription. Review all changes
                with your licensed clinician.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
