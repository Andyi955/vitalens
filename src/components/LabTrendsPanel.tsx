import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Pill,
  Plus,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AddObservationRequest,
  AudienceMode,
  LabTrendSeries,
  OrganId,
  PatientCaseBundle,
} from '@shared/types';
import {
  interactionSeverityClass,
  ORGAN_META,
  QUICK_LAB_PRESETS,
  severityBadgeClass,
  severityHex,
} from '@/lib/clinicalHelpers';

interface LabTrendsPanelProps {
  bundle: PatientCaseBundle;
  mode: AudienceMode;
  selectedOrgan: OrganId | null;
  onSelectOrgan: (organ: OrganId | null) => void;
  onOpenCitation: (citationId: number) => void;
  onAddObservation: (payload: AddObservationRequest) => Promise<void>;
}

interface TrendChartCardProps {
  series: LabTrendSeries;
  onSelectOrgan: (organ: OrganId) => void;
}

function TrendChartCard({ series, onSelectOrgan }: TrendChartCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const points = series.points;

  const {
    pathD,
    areaD,
    coords,
    bandTop,
    bandBottom,
    hasNormalBand,
  } = useMemo(() => {
    const W = 280;
    const H = 82;
    const padL = 8;
    const padR = 8;
    const padT = 10;
    const padB = 12;

    const vals = points.map((p) => p.value);
    if (series.referenceLow !== undefined) vals.push(series.referenceLow);
    if (series.referenceHigh !== undefined) vals.push(series.referenceHigh);

    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const span = Math.max(rawMax - rawMin, Math.abs(rawMax) * 0.15, 1);
    const yMin = rawMin - span * 0.14;
    const yMax = rawMax + span * 0.14;

    const toY = (v: number) =>
      padT + ((yMax - v) / Math.max(yMax - yMin, 1e-6)) * (H - padT - padB);
    const toX = (i: number) =>
      points.length <= 1
        ? W / 2
        : padL + (i / (points.length - 1)) * (W - padL - padR);

    const ptCoords = points.map((pt, i) => ({
      x: toX(i),
      y: toY(pt.value),
      ...pt,
    }));

    const linePath = ptCoords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const baselineY = H - padB;
    const areaPath =
      ptCoords.length > 1
        ? `${linePath} L ${ptCoords[ptCoords.length - 1].x.toFixed(1)} ${baselineY} L ${ptCoords[0].x.toFixed(1)} ${baselineY} Z`
        : '';

    const hasBand = series.referenceLow !== undefined || series.referenceHigh !== undefined;
    const bTopVal = series.referenceHigh !== undefined ? series.referenceHigh : yMax;
    const bBotVal = series.referenceLow !== undefined ? series.referenceLow : yMin;
    const bTop = Math.max(padT, Math.min(H - padB, toY(bTopVal)));
    const bBot = Math.max(padT, Math.min(H - padB, toY(bBotVal)));

    return {
      pathD: linePath,
      areaD: areaPath,
      coords: ptCoords,
      bandTop: Math.min(bTop, bBot),
      bandBottom: Math.max(bTop, bBot),
      hasNormalBand: hasBand && Math.abs(bBot - bTop) > 2,
    };
  }, [points, series.referenceLow, series.referenceHigh]);

  const strokeColor = severityHex(series.severity);
  const activePt = hoveredIdx !== null ? coords[hoveredIdx] : coords[coords.length - 1];
  const gradientId = `grad-${series.code.replace(/[^a-z0-9]/gi, '')}`;

  const deltaSign = series.deltaFromFirst > 0 ? '+' : '';
  const deltaFormatted =
    Math.abs(series.deltaFromFirst) >= 10
      ? Math.round(series.deltaFromFirst).toString()
      : series.deltaFromFirst.toFixed(1);

  return (
    <div
      data-testid={`lab-chart-${series.code}`}
      className="rounded-xl border border-[#1B263B] bg-[#0E1522] p-2.5 transition-colors hover:border-[#293B5A]"
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h4 className="truncate text-[11.5px] font-semibold text-slate-100">
              {series.display}
            </h4>
            {series.organ && (
              <button
                type="button"
                onClick={() => onSelectOrgan(series.organ!)}
                className="shrink-0 rounded border border-[#1B263B] bg-[#080C14] px-1.5 py-0.5 text-[9px] font-medium text-slate-400 hover:border-teal-500/40 hover:text-teal-300"
              >
                {ORGAN_META[series.organ].shortLabel}
              </button>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="font-mono-tabular">
              {activePt ? activePt.date : series.latestDate}
            </span>
            {(series.referenceLow !== undefined || series.referenceHigh !== undefined) && (
              <span className="text-slate-500">
                · Ref:{' '}
                {series.referenceLow !== undefined && series.referenceHigh !== undefined
                  ? `${series.referenceLow}–${series.referenceHigh}`
                  : series.referenceLow !== undefined
                    ? `≥${series.referenceLow}`
                    : `≤${series.referenceHigh}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-baseline gap-1">
            <span
              className="font-mono-tabular text-[15px] font-bold leading-none"
              style={{ color: activePt?.flag === 'N' ? '#10B981' : strokeColor }}
            >
              {activePt ? activePt.value : series.latestValue}
            </span>
            <span className="text-[10px] text-slate-400">{series.unit}</span>
            {activePt && activePt.flag !== 'N' && (
              <span
                className={`rounded px-1 py-0.2 text-[9px] font-bold ${
                  series.severity === 'alert'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {activePt.flag}
              </span>
            )}
          </div>

          {points.length > 1 && (
            <div className="mt-0.5 flex items-center gap-0.5 font-mono-tabular text-[9.5px] text-slate-400">
              {series.direction === 'up' && <TrendingUp className="h-2.5 w-2.5 text-amber-400" />}
              {series.direction === 'down' && <TrendingDown className="h-2.5 w-2.5 text-rose-400" />}
              <span>
                {deltaSign}
                {deltaFormatted} ({series.points.length} pts)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Interactive SVG Area/Line Sparkline with Emerald Normal Band */}
      <div className="mt-1.5">
        <svg
          viewBox="0 0 280 82"
          className="h-[76px] w-full overflow-visible"
          role="img"
          aria-label={`${series.display} trend chart`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Shaded emerald normal reference band */}
          {hasNormalBand && (
            <rect
              x="6"
              y={bandTop}
              width="268"
              height={Math.max(2, bandBottom - bandTop)}
              rx="2"
              fill="rgba(16, 185, 129, 0.11)"
              stroke="rgba(16, 185, 129, 0.22)"
              strokeDasharray="3 3"
              strokeWidth="0.7"
            />
          )}

          {/* Area & Trend Curve */}
          {areaD && <path d={areaD} fill={`url(#${gradientId})`} />}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover vertical guideline */}
          {hoveredIdx !== null && coords[hoveredIdx] && (
            <line
              x1={coords[hoveredIdx].x}
              y1="6"
              x2={coords[hoveredIdx].x}
              y2="72"
              stroke="rgba(20, 184, 166, 0.45)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
          )}

          {/* Interactive Data Points */}
          {coords.map((pt, idx) => {
            const ptColor =
              pt.flag === 'N'
                ? '#10B981'
                : pt.flag === 'C'
                  ? '#F43F5E'
                  : strokeColor;
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={`${pt.date}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                {isHovered && (
                  <circle cx={pt.x} cy={pt.y} r="6.5" fill={ptColor} fillOpacity="0.25" />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered || idx === coords.length - 1 ? 3.5 : 2.6}
                  fill="#080C14"
                  stroke={ptColor}
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>

        {/* X-axis first & last dates */}
        <div className="flex items-center justify-between px-1 font-mono-tabular text-[9px] text-slate-500">
          <span>{points[0]?.date ?? ''}</span>
          {points.length > 1 && <span>{points[points.length - 1]?.date ?? ''}</span>}
        </div>
      </div>
    </div>
  );
}

export function LabTrendsPanel({
  bundle,
  mode,
  selectedOrgan,
  onSelectOrgan,
  onOpenCitation,
  onAddObservation,
}: LabTrendsPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [presetCode, setPresetCode] = useState<string>(QUICK_LAB_PRESETS[0].code);
  const [obsValue, setObsValue] = useState<string>('');
  const [obsDate, setObsDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Filter trends by selected organ (prioritize multi-point & abnormal trends first)
  const filteredTrends = useMemo(() => {
    const base = selectedOrgan
      ? bundle.labTrends.filter((t) => t.organ === selectedOrgan)
      : bundle.labTrends;

    const sevWeight = (s: string) => (s === 'alert' ? 3 : s === 'watch' ? 2 : 1);
    return [...base].sort((a, b) => {
      const sw = sevWeight(b.severity) - sevWeight(a.severity);
      if (sw !== 0) return sw;
      return b.points.length - a.points.length;
    });
  }, [bundle.labTrends, selectedOrgan]);

  const filteredInteractions = useMemo(() => {
    if (!selectedOrgan) return bundle.interactions;
    return bundle.interactions.filter((ix) => ix.affectedOrgans.includes(selectedOrgan));
  }, [bundle.interactions, selectedOrgan]);

  const activePreset =
    QUICK_LAB_PRESETS.find((p) => p.code === presetCode) ?? QUICK_LAB_PRESETS[0];

  const handleSaveObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseFloat(obsValue);
    if (!Number.isFinite(parsed)) {
      setAddError('Enter a valid numeric lab reading.');
      return;
    }
    setSubmitting(true);
    setAddError(null);
    try {
      await onAddObservation({
        code: activePreset.code,
        display: activePreset.display,
        value: parsed,
        unit: activePreset.unit,
        referenceLow: activePreset.referenceLow,
        referenceHigh: activePreset.referenceHigh,
        organ: activePreset.organ,
        effectiveDateTime: obsDate,
      });
      setObsValue('');
      setShowAddForm(false);
    } catch (err) {
      setAddError((err as Error).message || 'Failed to save observation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Section 1: Medication Safety Interactions & Active Medications */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Pill className="h-3.5 w-3.5 text-teal-400" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Medications &amp; Safety Checks
            </h3>
          </div>
          <span className="font-mono-tabular text-[10px] text-slate-400">
            {bundle.medications.length} active · {bundle.interactions.length} alert
            {bundle.interactions.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Color-Coded Safety Interaction Alert Cards */}
        {filteredInteractions.length > 0 && (
          <div className="space-y-1.5">
            {filteredInteractions.map((ix) => (
              <div
                key={ix.id}
                data-testid={`interaction-alert-${ix.id}`}
                className={`rounded-xl border p-2.5 ${interactionSeverityClass(ix.severity)}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 shrink-0 ${
                        ix.severity === 'high' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                    <span className="text-[11.5px] font-semibold leading-tight">
                      {ix.title}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {ix.citationIds.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onOpenCitation(cid)}
                        className="rounded border border-teal-400/50 bg-[#080C14]/80 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-teal-300 hover:bg-teal-500/20"
                      >
                        [{cid}]
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mt-1 text-[11px] leading-relaxed text-slate-200/90">
                  {mode === 'patient' ? ix.patientFriendlyExplanation : ix.mechanism}
                </p>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="font-semibold text-teal-300">Action:</span>
                  <span className="text-slate-300">{ix.recommendedAction}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Active Medication Pills */}
        {bundle.medications.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {bundle.medications.map((med) => (
              <div
                key={med.id}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                  med.isOtc
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    : 'border-[#1B263B] bg-[#0E1522] text-slate-200'
                }`}
              >
                <span className="font-semibold">{med.name}</span>
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  {med.dosage} · {med.frequency}
                </span>
                {med.isOtc && (
                  <span className="rounded bg-rose-500/25 px-1 py-0.2 text-[8.5px] font-bold uppercase text-rose-200">
                    OTC
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Longitudinal Biomarker Trends + Inline Add Reading */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-teal-400" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Longitudinal Lab Trends
            </h3>
            {selectedOrgan && (
              <button
                type="button"
                onClick={() => onSelectOrgan(null)}
                className="flex items-center gap-1 rounded-full border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[9.5px] font-medium text-teal-200 hover:bg-teal-500/25"
              >
                <span>{ORGAN_META[selectedOrgan].shortLabel}</span>
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="btn-add-reading"
            onClick={() => setShowAddForm((v) => !v)}
            className="flex items-center gap-1 rounded-md border border-teal-500/45 bg-teal-500/10 px-2 py-1 text-[10.5px] font-medium text-teal-300 transition-colors hover:bg-teal-500/20"
          >
            <Plus className="h-3 w-3" />
            <span>Add Reading</span>
          </button>
        </div>

        {/* Inline Add Reading Form */}
        {showAddForm && (
          <form
            onSubmit={handleSaveObservation}
            data-testid="add-reading-form"
            className="rounded-xl border border-teal-500/40 bg-[#0C1625] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-teal-200">
                Log New Local FHIR Observation
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-3 sm:col-span-1 block">
                <span className="text-[9.5px] text-slate-400">Biomarker</span>
                <select
                  value={presetCode}
                  onChange={(e) => setPresetCode(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#1B263B] bg-[#080C14] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-teal-500"
                >
                  {QUICK_LAB_PRESETS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.display}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-[9.5px] text-slate-400">
                  Value ({activePreset.unit})
                </span>
                <input
                  type="number"
                  step="any"
                  required
                  value={obsValue}
                  placeholder={activePreset.placeholder}
                  onChange={(e) => setObsValue(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#1B263B] bg-[#080C14] px-2 py-1 font-mono-tabular text-[11px] text-slate-100 outline-none focus:border-teal-500"
                />
              </label>

              <label className="block">
                <span className="text-[9.5px] text-slate-400">Date</span>
                <input
                  type="date"
                  value={obsDate}
                  onChange={(e) => setObsDate(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#1B263B] bg-[#080C14] px-2 py-1 font-mono-tabular text-[11px] text-slate-100 outline-none focus:border-teal-500"
                />
              </label>
            </div>

            {addError && <p className="text-[10.5px] text-rose-300">{addError}</p>}

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-md border border-[#1B263B] px-2.5 py-1 text-[10.5px] text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-teal-500 px-3 py-1 text-[10.5px] font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:opacity-50"
              >
                {submitting ? 'Saving…' : 'Save & Recalculate'}
              </button>
            </div>
          </form>
        )}

        {/* Biomarker Trend Charts */}
        {filteredTrends.length === 0 ? (
          <div className="rounded-xl border border-[#1B263B] bg-[#0E1522] p-3 text-center">
            <p className="text-xs text-slate-400">
              No lab series linked to {selectedOrgan ? ORGAN_META[selectedOrgan].shortLabel : 'this system'}.
            </p>
            {selectedOrgan && (
              <button
                type="button"
                onClick={() => onSelectOrgan(null)}
                className="mt-1.5 rounded border border-teal-500/40 bg-teal-500/10 px-2.5 py-1 text-[10.5px] text-teal-300 hover:bg-teal-500/20"
              >
                Show all {bundle.labTrends.length} lab series
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {filteredTrends.slice(0, selectedOrgan ? 8 : 6).map((series) => (
              <TrendChartCard
                key={series.code}
                series={series}
                onSelectOrgan={(org) => onSelectOrgan(org)}
              />
            ))}
          </div>
        )}

        {/* Compact Summary Pills for remaining single-point labs if > 6 */}
        {filteredTrends.length > (selectedOrgan ? 8 : 6) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {filteredTrends.slice(selectedOrgan ? 8 : 6).map((s) => (
              <span
                key={s.code}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${severityBadgeClass(
                  s.severity,
                )}`}
              >
                <span className="font-medium">{s.display.split(' (')[0]}</span>
                <span className="font-mono-tabular font-semibold">
                  {s.latestValue} {s.unit}
                </span>
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
