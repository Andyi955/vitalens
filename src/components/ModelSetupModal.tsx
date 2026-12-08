import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  RefreshCw,
  Server,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import type { RuntimeKind, SystemStatusResponse } from '@shared/types';

interface ModelSetupModalProps {
  open: boolean;
  status: SystemStatusResponse | null;
  customRuntimeUrl: string;
  rescanError?: string | null;
  preferredRuntime?: RuntimeKind;
  preferredModel?: string;
  rescanning: boolean;
  onRescan: (customUrl?: string) => void;
  onSelectModel: (runtime?: RuntimeKind, model?: string) => void;
  onClose: () => void;
}

export function ModelSetupModal({
  open,
  status,
  customRuntimeUrl,
  rescanError,
  preferredRuntime,
  preferredModel,
  rescanning,
  onRescan,
  onSelectModel,
  onClose,
}: ModelSetupModalProps) {
  const [urlInput, setUrlInput] = useState(customRuntimeUrl);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  if (!open) return null;

  const gpu = status?.gpu;
  const vramTotalGb = gpu && gpu.vramTotalMiB > 0 ? gpu.vramTotalMiB / 1024 : 0;
  const vramUsedGb = gpu && gpu.vramUsedMiB > 0 ? gpu.vramUsedMiB / 1024 : 0;
  const vramFreeGb = gpu && gpu.vramFreeMiB > 0 ? gpu.vramFreeMiB / 1024 : 0;
  const vramPct =
    gpu && gpu.vramTotalMiB > 0
      ? Math.min(100, Math.round((gpu.vramUsedMiB / gpu.vramTotalMiB) * 100))
      : 0;

  const allDetectedModels = (status?.runtimes ?? []).flatMap((rt) =>
    rt.reachable ? rt.models : [],
  );

  const handleCopy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="model-setup-modal"
      className="vl-no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Local GPU & MedGemma 2 Runtime Setup"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#1B263B] bg-[#0B1220] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1B263B] bg-[#0E1522] px-5 py-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-teal-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Local GPU &amp; MedGemma 2 Runtime Connection
              </h2>
              <p className="text-[10.5px] text-slate-400">
                100% localhost-only inference · LM Studio (:1234), Ollama (:11434), llama-server (:8080)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Model Setup modal"
            className="rounded-lg border border-[#1B263B] bg-[#080C14] p-1.5 text-slate-400 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* GPU VRAM Telemetry Card */}
          <div className="rounded-xl border border-[#1B263B] bg-[#0E1522] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-400">
                  Detected Local Accelerator
                </div>
                <div className="text-sm font-bold text-slate-50">
                  {gpu?.available ? gpu.name : 'CPU / Local Fallback Mode'}
                </div>
              </div>
              {gpu?.available && (
                <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-slate-300">
                  <span>Driver {gpu.driver}</span>
                  {gpu.temperatureC !== undefined && <span>· {gpu.temperatureC}°C</span>}
                </div>
              )}
            </div>

            {gpu?.available && (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono-tabular text-[11px]">
                    <span className="text-slate-300">
                      VRAM Used: {vramUsedGb.toFixed(1)} / {vramTotalGb.toFixed(1)} GiB ({vramPct}%)
                    </span>
                    <span className="text-emerald-300">{vramFreeGb.toFixed(1)} GiB free</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#080C14] border border-[#1B263B]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400 transition-all"
                      style={{ width: `${Math.max(4, vramPct)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>Recommended: {gpu.recommendedQuantization}</span>
                  <span className="font-mono-tabular text-emerald-300">
                    Python Sandbox: {status?.pythonVersion ?? 'Ready'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Probed Local Runtimes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Server className="h-3.5 w-3.5 text-teal-400" />
                <span>Local Model Runtimes</span>
              </h3>
              <button
                type="button"
                data-testid="btn-rescan-runtimes"
                disabled={rescanning}
                onClick={() => onRescan(urlInput.trim() || undefined)}
                className="flex items-center gap-1.5 rounded-lg border border-teal-500/50 bg-teal-500/15 px-2.5 py-1 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/25 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${rescanning ? 'animate-spin' : ''}`} />
                <span>Rescan Runtimes</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(status?.runtimes ?? []).map((rt) => (
                <div
                  key={`${rt.runtime}-${rt.baseUrl}`}
                  className={`rounded-xl border p-2.5 ${
                    rt.reachable
                      ? 'border-emerald-500/40 bg-emerald-500/[0.07]'
                      : 'border-[#1B263B] bg-[#080C14]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-100">{rt.label}</span>
                    {rt.reachable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-slate-600" />
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono-tabular text-[10px] text-slate-400">
                    {rt.baseUrl}
                  </div>
                  <div className="mt-1.5 text-[10px]">
                    {rt.reachable ? (
                      <span className="text-emerald-300">
                        Online · {rt.models.length} model{rt.models.length === 1 ? '' : 's'} ({rt.latencyMs}ms)
                      </span>
                    ) : (
                      <span className="text-slate-500">{rt.error || 'Not running'}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Custom Localhost Endpoint URL */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onRescan(urlInput.trim() || undefined);
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Custom localhost OpenAI URL (e.g. http://127.0.0.1:8080)"
                className="flex-1 rounded-lg border border-[#1B263B] bg-[#080C14] px-3 py-1.5 font-mono-tabular text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-teal-500"
              />
              <button
                type="submit"
                disabled={rescanning}
                className="rounded-lg border border-[#1B263B] bg-[#0E1522] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-200"
              >
                Probe URL
              </button>
            </form>
            {rescanError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
                {rescanError}
              </div>
            )}
          </div>

          {/* Active Model Picker when local models are loaded */}
          {allDetectedModels.length > 0 && (
            <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-200">
                  Loaded Local Models — Select Active Engine
                </span>
                <button
                  type="button"
                  onClick={() => onSelectModel(undefined, undefined)}
                  className="text-[10.5px] text-teal-300 hover:underline"
                >
                  Auto-select best
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {allDetectedModels.map((m) => {
                  const selected =
                    preferredRuntime === m.runtime && preferredModel === m.id;
                  return (
                    <button
                      key={`${m.runtime}-${m.id}`}
                      type="button"
                      onClick={() => onSelectModel(m.runtime, m.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        selected
                          ? 'border-teal-400 bg-teal-500/20 text-teal-100'
                          : 'border-[#1B263B] bg-[#080C14] text-slate-200 hover:border-teal-500/40'
                      }`}
                    >
                      <span className="truncate font-mono-tabular text-[11px]">{m.name}</span>
                      <span className="shrink-0 rounded bg-[#0E1522] px-1.5 py-0.5 text-[9.5px] uppercase text-slate-400">
                        {m.isMedGemma ? 'MedGemma 2' : m.runtime}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 1-Click Copy MedGemma 2 Setup Commands */}
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Terminal className="h-3.5 w-3.5 text-teal-400" />
              <span>1-Click MedGemma 2 Local Setup Commands</span>
            </h3>
            <div className="space-y-2">
              {(status?.setupCommands ?? []).map((hint, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#1B263B] bg-[#080C14] p-2.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{hint.title}</span>
                    <span className="rounded border border-teal-500/35 bg-teal-500/10 px-1.5 py-0.5 font-mono-tabular text-[10px] text-teal-300">
                      {hint.vramEstimateGb}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1B263B] bg-[#05080F] px-2.5 py-1.5">
                    <code className="overflow-x-auto font-mono-tabular text-[11px] text-teal-200">
                      {hint.command}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(hint.command)}
                      className="flex shrink-0 items-center gap-1 rounded border border-[#1B263B] bg-[#0E1522] px-2 py-0.5 text-[10px] font-medium text-slate-200 hover:border-teal-500/50"
                    >
                      {copiedCmd === hint.command ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span className="text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[10.5px] text-slate-400">{hint.notes}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
