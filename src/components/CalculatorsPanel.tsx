import { useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, ChevronDown, ChevronRight, Code2, Play } from 'lucide-react';
import type {
  CalculatorDefinition,
  CalculatorId,
  CalculatorResult,
  PatientCaseBundle,
} from '@shared/types';
import { api } from '@/lib/api';
import { buildPreloadedCalculatorInputs, severityBadgeClass } from '@/lib/clinicalHelpers';

interface CalculatorsPanelProps {
  calculators: CalculatorDefinition[];
  bundle: PatientCaseBundle | null;
  onOpenCitation: (citationId: number) => void;
}

export function CalculatorsPanel({
  calculators,
  bundle,
  onOpenCitation,
}: CalculatorsPanelProps) {
  const recommendedIds = bundle?.recommendedCalculators ?? [];
  const defaultCalcId: CalculatorId =
    recommendedIds[0] ?? calculators[0]?.id ?? 'ckd_epi_2021';

  const [selectedId, setSelectedId] = useState<CalculatorId>(defaultCalcId);
  const [inputs, setInputs] = useState<Record<string, number | boolean | string>>({});
  const [result, setResult] = useState<CalculatorResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);

  // Switch default calculator when switching patient cases
  useEffect(() => {
    if (bundle?.recommendedCalculators?.length) {
      setSelectedId(bundle.recommendedCalculators[0]);
    }
  }, [bundle?.patient.id]);

  const activeDef = useMemo(
    () => calculators.find((c) => c.id === selectedId) ?? calculators[0] ?? null,
    [calculators, selectedId],
  );

  // Auto-preload inputs from active patient FHIR bundle and run live Python calculation
  useEffect(() => {
    if (!activeDef) return;
    const preloaded = buildPreloadedCalculatorInputs(activeDef, bundle);
    setInputs(preloaded);
    setError(null);

    let cancelled = false;
    setRunning(true);
    api
      .runCalculator(activeDef.id, preloaded)
      .then((res) => {
        if (!cancelled) {
          setResult(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError((err as Error).message || 'Calculation failed');
        }
      })
      .finally(() => {
        if (!cancelled) setRunning(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeDef?.id, bundle?.patient.id, bundle?.observations.length]);

  const handleRunPython = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeDef) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.runCalculator(activeDef.id, inputs);
      setResult(res);
    } catch (err) {
      setError((err as Error).message || 'Python sandbox error');
    } finally {
      setRunning(false);
    }
  };

  if (!activeDef) {
    return null;
  }

  return (
    <section
      data-testid="calculators-panel"
      className="rounded-xl border border-[#1B263B] bg-[#0E1522] p-3 space-y-2.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Calculator className="h-3.5 w-3.5 text-teal-400" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Sandboxed Python Calculators
          </h3>
        </div>
        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-medium text-emerald-300">
          py -I verified
        </span>
      </div>

      {/* Recommended Case Calculator Quick Chips */}
      {recommendedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {recommendedIds.map((cid) => {
            const def = calculators.find((c) => c.id === cid);
            if (!def) return null;
            const active = selectedId === cid;
            return (
              <button
                key={cid}
                type="button"
                onClick={() => setSelectedId(cid)}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  active
                    ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                    : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
                }`}
              >
                {def.shortName}
              </button>
            );
          })}
        </div>
      )}

      {/* Full 10-Calculator Dropdown Selector */}
      <select
        aria-label="Select clinical Python calculator"
        data-testid="calculator-select"
        value={selectedId}
        onChange={(e) => setSelectedId(e.target.value as CalculatorId)}
        className="w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-[11.5px] font-medium text-slate-100 outline-none focus:border-teal-500"
      >
        {calculators.map((calc) => (
          <option key={calc.id} value={calc.id}>
            {calc.name} ({calc.category})
          </option>
        ))}
      </select>

      {/* Editable Patient-Preloaded Inputs */}
      <form onSubmit={handleRunPython} className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {activeDef.inputs.map((spec) => {
            const val = inputs[spec.key] ?? spec.defaultValue;

            if (spec.type === 'boolean') {
              return (
                <label
                  key={spec.key}
                  className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-[#1B263B] bg-[#080C14]/80 px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer"
                >
                  <span className="truncate">{spec.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) =>
                      setInputs((prev) => ({ ...prev, [spec.key]: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-teal-500"
                  />
                </label>
              );
            }

            if (spec.type === 'select' && spec.options) {
              return (
                <label key={spec.key} className="block">
                  <span className="text-[10px] text-slate-400">{spec.label}</span>
                  <select
                    value={String(val)}
                    onChange={(e) =>
                      setInputs((prev) => ({ ...prev, [spec.key]: e.target.value }))
                    }
                    className="mt-0.5 w-full rounded-md border border-[#1B263B] bg-[#080C14] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-teal-500"
                  >
                    {spec.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }

            return (
              <label key={spec.key} className="block">
                <span className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="truncate">{spec.label}</span>
                  {spec.unit && (
                    <span className="ml-1 shrink-0 font-mono-tabular text-[9px] text-slate-500">
                      {spec.unit}
                    </span>
                  )}
                </span>
                <input
                  type="number"
                  step={spec.step ?? 'any'}
                  min={spec.min}
                  max={spec.max}
                  value={typeof val === 'number' || typeof val === 'string' ? val : ''}
                  onChange={(e) => {
                    const num = Number.parseFloat(e.target.value);
                    setInputs((prev) => ({
                      ...prev,
                      [spec.key]: Number.isFinite(num) ? num : 0,
                    }));
                  }}
                  className="mt-0.5 w-full rounded-md border border-[#1B263B] bg-[#080C14] px-2 py-1 font-mono-tabular text-[11.5px] text-slate-100 outline-none focus:border-teal-500"
                />
              </label>
            );
          })}
        </div>

        <button
          type="submit"
          data-testid="btn-run-python"
          disabled={running}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-500/90 px-3 py-1.5 text-[11.5px] font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:opacity-50"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>{running ? 'Running Python Sandbox…' : 'Run Python'}</span>
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </div>
      )}

      {/* Verified Python Output Card */}
      {result && (
        <div
          data-testid="calculator-result"
          className="rounded-lg border border-[#1B263B] bg-[#080C14] p-2.5 space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-lg font-bold text-slate-50">
                  {result.formatted}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-emerald-300/90">
                <CheckCircle2 className="h-3 w-3" />
                <span className="font-mono-tabular">
                  Verified · {result.executionMs}ms
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <span
                className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase ${severityBadgeClass(
                  result.severity,
                )}`}
              >
                {result.severity}
              </span>
              {result.citationIds.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => onOpenCitation(cid)}
                  className="rounded border border-teal-500/40 bg-teal-500/10 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-teal-300 hover:bg-teal-500/20"
                >
                  [{cid}]
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-300">
            {result.interpretation}
          </p>

          {/* Secondary Values Grid */}
          {result.secondaryValues && Object.keys(result.secondaryValues).length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              {Object.entries(result.secondaryValues).map(([k, sv]) => (
                <div
                  key={k}
                  className="rounded border border-[#1B263B] bg-[#0E1522] px-2 py-1"
                >
                  <div className="text-[9.5px] text-slate-400">{sv.label}</div>
                  <div className="font-mono-tabular text-[11px] font-semibold text-slate-100">
                    {sv.value}
                    {sv.unit ? ` ${sv.unit}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Expandable Executed Python Code */}
          <div className="border-t border-[#1B263B] pt-1.5">
            <button
              type="button"
              onClick={() => setShowCode((s) => !s)}
              className="flex items-center gap-1 text-[10.5px] font-medium text-teal-300 hover:text-teal-200"
            >
              {showCode ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              <Code2 className="h-3 w-3" />
              <span>Executed Python Formula Code</span>
            </button>

            {showCode && (
              <pre className="mt-1.5 overflow-x-auto rounded-md border border-[#1B263B] bg-[#05080F] p-2 font-mono-tabular text-[10px] leading-relaxed text-teal-200/90">
                <code>{result.pythonCode}</code>
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
