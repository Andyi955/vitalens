import { Cpu, FileText, ShieldCheck, Stethoscope, Upload, UserRound } from 'lucide-react';
import type { AudienceMode, PatientSummary, SystemStatusResponse } from '@shared/types';
import { severityDotClass, shortCaseLabel } from '@/lib/clinicalHelpers';

interface TopBarProps {
  patients: PatientSummary[];
  activePatientId: string;
  onSelectPatient: (id: string) => void;
  mode: AudienceMode;
  onModeChange: (mode: AudienceMode) => void;
  systemStatus: SystemStatusResponse | null;
  onOpenPrepBrief: () => void;
  onOpenModelSetup: () => void;
  onOpenUpload: () => void;
}

function formatGpuShort(status: SystemStatusResponse | null): string {
  if (!status?.gpu.available) return 'Local CPU';
  const rawName = status.gpu.name
    .replace(/^NVIDIA\s+GeForce\s+/i, '')
    .replace(/^NVIDIA\s+/i, '')
    .trim();
  const gb = Math.round(status.gpu.vramTotalMiB / 1024);
  return `${rawName} · ${gb}GB`;
}

export function TopBar({
  patients,
  activePatientId,
  onSelectPatient,
  mode,
  onModeChange,
  systemStatus,
  onOpenPrepBrief,
  onOpenModelSetup,
  onOpenUpload,
}: TopBarProps) {
  const isLiveMedGemma = systemStatus?.activeEngineMode === 'live-medgemma';
  const isLiveOther = systemStatus?.activeEngineMode === 'live-local-llm';

  return (
    <header className="vl-no-print flex h-[54px] shrink-0 items-center justify-between gap-2.5 border-b border-[#1B263B] bg-[#0B111D] px-3.5">
      {/* Left: Brand Logo & 100% Offline Shield */}
      <div className="flex shrink-0 items-center gap-2.5">
        <div className="flex items-center gap-2">
          <svg
            viewBox="0 0 28 28"
            className="h-7 w-7 shrink-0"
            aria-hidden="true"
          >
            <rect x="1" y="1" width="26" height="26" rx="7" fill="#0E1726" stroke="#14B8A6" strokeWidth="1.4" />
            <circle cx="14" cy="14" r="7.5" fill="none" stroke="#14B8A6" strokeWidth="1.5" strokeDasharray="18 5" />
            <circle cx="14" cy="14" r="3" fill="#2DD4BF" />
            <path d="M14 3.5V6.5M14 21.5V24.5M3.5 14H6.5M21.5 14H24.5" stroke="#5EEAD4" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <div className="leading-none">
            <span className="text-[15px] font-bold tracking-tight text-slate-50">
              Vita<span className="text-teal-400">Lens</span>
            </span>
          </div>
        </div>

        <span
          title="All patient data, imaging, and AI inference remain strictly on this computer. Zero cloud uploads."
          className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
        >
          <ShieldCheck className="h-3 w-3 shrink-0" />
          <span>100% Offline</span>
        </span>
      </div>

      {/* Center: Case Switcher + Upload */}
      <nav
        aria-label="Clinical cases"
        className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-1"
      >
        {patients.map((pt) => {
          const active = pt.id === activePatientId;
          return (
            <button
              key={pt.id}
              type="button"
              data-testid={`case-tab-${pt.id}`}
              onClick={() => onSelectPatient(pt.id)}
              title={`${pt.name} (${pt.age}${pt.sex === 'female' ? 'F' : 'M'}) — ${pt.clinicalHeadline}`}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap ${
                active
                  ? 'border-teal-400/70 bg-teal-500/15 text-teal-50 shadow-[0_0_12px_rgba(20,184,166,0.18)]'
                  : 'border-[#1B263B] bg-[#0E1522] text-slate-300 hover:border-[#2C3E5E] hover:text-slate-100'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${severityDotClass(pt.highestSeverity)} ${
                  pt.highestSeverity === 'alert' ? 'vl-pulse-dot' : ''
                }`}
              />
              <span>{shortCaseLabel(pt.id, pt.name, pt.specialtyTag)}</span>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="btn-upload-case"
          onClick={onOpenUpload}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-teal-500/45 bg-teal-500/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-teal-300 transition-colors hover:border-teal-400 hover:bg-teal-500/15 whitespace-nowrap"
        >
          <Upload className="h-3 w-3 shrink-0" />
          <span>+ Upload</span>
        </button>
      </nav>

      {/* Right: Audience Toggle, Visit Prep, GPU / MedGemma 2 Status */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Patient <-> Clinician Segmented Toggle */}
        <div
          role="group"
          aria-label="Audience Mode"
          className="flex items-center rounded-lg border border-[#1B263B] bg-[#080C14] p-0.5"
        >
          <button
            type="button"
            data-testid="mode-patient"
            onClick={() => onModeChange('patient')}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-all whitespace-nowrap ${
              mode === 'patient'
                ? 'bg-teal-500/20 text-teal-200 border border-teal-500/50'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserRound className="h-3 w-3 shrink-0" />
            <span>Patient</span>
          </button>
          <button
            type="button"
            data-testid="mode-clinician"
            onClick={() => onModeChange('clinician')}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-all whitespace-nowrap ${
              mode === 'clinician'
                ? 'bg-teal-500/20 text-teal-200 border border-teal-500/50'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Stethoscope className="h-3 w-3 shrink-0" />
            <span>Clinician</span>
          </button>
        </div>

        {/* Printable Doctor-Visit Prep Brief Button */}
        <button
          type="button"
          data-testid="btn-visit-prep"
          onClick={onOpenPrepBrief}
          className="flex items-center gap-1.5 rounded-lg border border-[#1B263B] bg-[#0E1522] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-teal-500/50 hover:text-teal-200 whitespace-nowrap"
        >
          <FileText className="h-3.5 w-3.5 shrink-0 text-teal-400" />
          <span>Visit Prep</span>
        </button>

        {/* Live GPU / MedGemma 2 Runtime Status Pill */}
        <button
          type="button"
          data-testid="btn-model-setup"
          onClick={onOpenModelSetup}
          title="Inspect local GPU VRAM and configure LM Studio / Ollama / llama-server MedGemma 2"
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap ${
            isLiveMedGemma
              ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
              : isLiveOther
                ? 'border-teal-500/50 bg-teal-500/12 text-teal-200 hover:bg-teal-500/20'
                : 'border-[#1B263B] bg-[#0E1522] text-slate-200 hover:border-amber-500/45'
          }`}
        >
          <Cpu className="h-3.5 w-3.5 shrink-0 text-teal-400" />
          <span className="hidden 2xl:inline font-mono-tabular text-[10px] text-slate-300">
            {formatGpuShort(systemStatus)}
          </span>
          <span className="hidden 2xl:inline text-slate-600">·</span>
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              isLiveMedGemma
                ? 'bg-emerald-400 shadow-[0_0_8px_#10B981]'
                : isLiveOther
                  ? 'bg-teal-400'
                  : 'bg-amber-400'
            }`}
          />
          <span className="text-[10.5px] font-semibold">
            {isLiveMedGemma
              ? 'MedGemma 2 Live'
              : isLiveOther
                ? 'Local LLM Live'
                : 'Offline Engine · Setup'}
          </span>
        </button>
      </div>
    </header>
  );
}
