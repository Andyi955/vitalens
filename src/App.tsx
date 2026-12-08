import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Eye, Image as ImageIcon, Layers } from 'lucide-react';
import type {
  AddObservationRequest,
  AnalyzeResponse,
  AudienceMode,
  CalculatorDefinition,
  ClinicalGuidelineChunk,
  OrganId,
  PatientCaseBundle,
  PatientSummary,
  RuntimeKind,
  SystemStatusResponse,
  UploadCaseRequest,
} from '@shared/types';
import { AgentCoPilot } from '@/components/AgentCoPilot';
import { AnatomyCanvas } from '@/components/AnatomyCanvas';
import { CalculatorsPanel } from '@/components/CalculatorsPanel';
import { CitationDrawer } from '@/components/CitationDrawer';
import { LabTrendsPanel } from '@/components/LabTrendsPanel';
import { type ActiveRoiPin, MedicalImageViewer } from '@/components/MedicalImageViewer';
import { ModelSetupModal } from '@/components/ModelSetupModal';
import { PrepBriefModal } from '@/components/PrepBriefModal';
import { TopBar } from '@/components/TopBar';
import { UploadModal } from '@/components/UploadModal';
import { api } from '@/lib/api';
import { ORGAN_META, ORGAN_ORDER, severityDotClass } from '@/lib/clinicalHelpers';

type LeftViewMode = 'split' | 'anatomy' | 'viewer';

export function App() {
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [activePatientId, setActivePatientId] = useState<string>('elena-vance');
  const [bundle, setBundle] = useState<PatientCaseBundle | null>(null);
  const [calculators, setCalculators] = useState<CalculatorDefinition[]>([]);
  const [guidelines, setGuidelines] = useState<ClinicalGuidelineChunk[]>([]);

  const [mode, setMode] = useState<AudienceMode>('patient');
  const [leftView, setLeftView] = useState<LeftViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1280 ? 'split' : 'anatomy',
  );

  // Bidirectional Organ Selection + Smooth 3D Focus
  const [selectedOrgan, setSelectedOrgan] = useState<OrganId | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ organ: OrganId; nonce: number } | null>(null);

  // Active Medical Image + Spatial Viewer Context
  const [activeImageId, setActiveImageId] = useState<string | undefined>(undefined);
  const [roiPin, setRoiPin] = useState<ActiveRoiPin | null>(null);
  const [caliperMm, setCaliperMm] = useState<number | null>(null);

  // MedGemma 2 Co-Pilot State
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const analysisSeqRef = useRef<number>(0);
  const centerScrollRef = useRef<HTMLDivElement | null>(null);

  // Runtime Preferences
  const [customRuntimeUrl, setCustomRuntimeUrl] = useState<string>('');
  const [rescanError, setRescanError] = useState<string | null>(null);
  const [preferredRuntime, setPreferredRuntime] = useState<RuntimeKind | undefined>(undefined);
  const [preferredModel, setPreferredModel] = useState<string | undefined>(undefined);
  const [rescanning, setRescanning] = useState<boolean>(false);

  // Modals & Drawers
  const [openCitationId, setOpenCitationId] = useState<number | null>(null);
  const [prepBriefOpen, setPrepBriefOpen] = useState<boolean>(false);
  const [modelSetupOpen, setModelSetupOpen] = useState<boolean>(false);
  const [uploadOpen, setUploadOpen] = useState<boolean>(false);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);

  const [bootError, setBootError] = useState<string | null>(null);

  // Bootstrap status, patient roster, 10 Python calculators, and 12 clinical guidelines
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.getStatus(),
      api.listPatients(),
      api.listCalculators(),
      api.listGuidelines(),
    ])
      .then(([statusRes, patientsRes, calcRes, guideRes]) => {
        if (cancelled) return;
        setSystemStatus(statusRes);
        setPatients(patientsRes.patients);
        setCalculators(calcRes.calculators);
        setGuidelines(guideRes.guidelines);
        if (
          patientsRes.patients.length > 0 &&
          !patientsRes.patients.some((p) => p.id === activePatientId)
        ) {
          setActivePatientId(patientsRes.patients[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBootError((err as Error).message || 'Could not reach local VitaLens API');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Run Grounded Agentic Clinical Analysis
  const executeAnalysis = useCallback(
    async (
      targetPatientId: string,
      promptText: string,
      targetMode: AudienceMode,
      imageOverrideUrl?: string,
      roiOverride?: ActiveRoiPin | null,
      caliperOverride?: number | null,
    ) => {
      const seq = ++analysisSeqRef.current;
      setAnalyzing(true);
      setAnalysisError(null);
      try {
        const res = await api.analyze({
          patientId: targetPatientId,
          prompt: promptText,
          mode: targetMode,
          imageUrl: imageOverrideUrl,
          roiPin: roiOverride ?? undefined,
          caliperMm: caliperOverride ?? undefined,
          preferredRuntime,
          preferredModel,
          customRuntimeUrl: customRuntimeUrl || undefined,
        });
        if (analysisSeqRef.current === seq) {
          setAnalysis(res);
        }
      } catch (err) {
        if (analysisSeqRef.current === seq) {
          setAnalysisError((err as Error).message || 'Analysis failed');
        }
      } finally {
        if (analysisSeqRef.current === seq) {
          setAnalyzing(false);
        }
      }
    },
    [preferredRuntime, preferredModel, customRuntimeUrl],
  );

  // Load Active Patient Case Bundle & Auto-Run Grounded Analysis on Case Switch
  useEffect(() => {
    if (!activePatientId) return;
    let cancelled = false;
    setSelectedOrgan(null);
    setRoiPin(null);
    setCaliperMm(null);
    if (centerScrollRef.current) {
      centerScrollRef.current.scrollTop = 0;
    }

    api
      .getPatient(activePatientId)
      .then((caseBundle) => {
        if (cancelled) return;
        setBundle(caseBundle);
        const defImg =
          caseBundle.images.find((im) => im.id === caseBundle.defaultImageId) ??
          caseBundle.images[0];
        setActiveImageId(defImg?.id);
        const defaultPrompt =
          caseBundle.suggestedPrompts[mode]?.[0] ??
          'Provide a grounded clinical summary with key findings and verified calculations.';
        executeAnalysis(caseBundle.patient.id, defaultPrompt, mode, defImg?.url, null, null);
      })
      .catch((err) => {
        if (!cancelled) {
          setBootError((err as Error).message || 'Failed to load patient case');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activePatientId]);

  // Re-run analysis smoothly when switching between Patient <-> Clinician mode
  const handleModeChange = (nextMode: AudienceMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    if (bundle) {
      const activeImg =
        bundle.images.find((im) => im.id === activeImageId) ?? bundle.images[0];
      const prompt =
        bundle.suggestedPrompts[nextMode]?.[0] ??
        'Summarize key clinical findings, risks, and verified calculations.';
      executeAnalysis(bundle.patient.id, prompt, nextMode, activeImg?.url, roiPin, caliperMm);
    }
  };

  // Focus & select organ from anywhere (MedGemma report, Citation drawer, Lab card, Organ bar)
  const handleJumpToOrgan = useCallback((organ: OrganId) => {
    setSelectedOrgan(organ);
    setFocusRequest((prev) => ({ organ, nonce: (prev?.nonce ?? 0) + 1 }));
    if (leftView === 'viewer') {
      setLeftView('split');
    }
  }, [leftView]);

  // Log new local FHIR observation & refresh bundle + summaries
  const handleAddObservation = async (payload: AddObservationRequest) => {
    if (!bundle) return;
    const res = await api.addObservation(bundle.patient.id, payload);
    setBundle(res.bundle);
    const listRes = await api.listPatients();
    setPatients(listRes.patients);
  };

  // Upload local medical image/case (100% offline)
  const handleUploadCase = async (payload: UploadCaseRequest) => {
    const uploaded = await api.uploadCase(payload);
    const listRes = await api.listPatients();
    setPatients(listRes.patients);
    setBundle(uploaded.bundle);
    setActivePatientId(uploaded.patientId);
    if (uploaded.savedImage) {
      setActiveImageId(uploaded.savedImage.id);
    }
    setLeftView((prev) => (prev === 'anatomy' ? 'split' : prev));
    const defaultPrompt =
      uploaded.bundle.suggestedPrompts[mode]?.[0] ??
      'Analyze this locally uploaded medical study and highlight key clinical considerations.';
    executeAnalysis(
      uploaded.patientId,
      defaultPrompt,
      mode,
      uploaded.savedImage?.url,
      null,
      null,
    );
  };

  // Rescan local LM Studio / Ollama / llama-server runtimes
  const handleRescanRuntimes = async (customUrl?: string) => {
    setRescanning(true);
    setRescanError(null);
    try {
      const fresh = await api.getStatus(customUrl);
      setCustomRuntimeUrl(customUrl ?? '');
      setSystemStatus(fresh);
    } catch (err) {
      setRescanError((err as Error).message || 'Invalid custom runtime URL');
    } finally {
      setRescanning(false);
    }
  };

  const activeImage = useMemo(() => {
    if (!bundle) return undefined;
    return bundle.images.find((img) => img.id === activeImageId) ?? bundle.images[0];
  }, [bundle, activeImageId]);

  const organStatusMap = useMemo(() => {
    const map = new Map<OrganId, PatientCaseBundle['organStatuses'][number]>();
    for (const s of bundle?.organStatuses ?? []) {
      map.set(s.organ, s);
    }
    return map;
  }, [bundle?.organStatuses]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#080C14] text-slate-100">
      {/* Top 54px Precision Instrument Bar */}
      <TopBar
        patients={patients}
        activePatientId={activePatientId}
        onSelectPatient={setActivePatientId}
        mode={mode}
        onModeChange={handleModeChange}
        systemStatus={systemStatus}
        onOpenPrepBrief={() => setPrepBriefOpen(true)}
        onOpenModelSetup={() => setModelSetupOpen(true)}
        onOpenUpload={() => {
          setDroppedFile(null);
          setUploadOpen(true);
        }}
      />

      {bootError && (
        <div className="vl-no-print border-b border-rose-500/40 bg-rose-500/15 px-4 py-1.5 text-center text-xs text-rose-200">
          {bootError}
        </div>
      )}

      {/* Balanced 3-Column Interactive Workbench (31% / 34% / 35%) */}
      <main className="vl-no-print grid flex-1 min-h-0 grid-cols-1 gap-2.5 overflow-hidden p-2.5 lg:grid-cols-[31fr_34fr_35fr]">
        {/* LEFT COLUMN (~31%) — Visual Explorer (3D WebGL2 Anatomy Atlas + Pro Medical Image Viewer) */}
        <section
          aria-label="Visual Explorer"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-[#1B263B] bg-[#0E1522]"
        >
          {/* Compact Left Explorer Mode Tabs */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#1B263B] bg-[#0B1220] px-2.5">
            <span className="text-[11px] font-bold tracking-wide text-slate-200">
              Visual Explorer
            </span>
            <div
              role="tablist"
              aria-label="Visual Explorer Layout"
              className="flex items-center rounded-md border border-[#1B263B] bg-[#080C14] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={leftView === 'split'}
                data-testid="tab-view-split"
                onClick={() => setLeftView('split')}
                className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  leftView === 'split'
                    ? 'bg-teal-500/20 text-teal-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Columns2 className="h-3 w-3" />
                <span>Split</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftView === 'anatomy'}
                data-testid="tab-view-anatomy"
                onClick={() => setLeftView('anatomy')}
                className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  leftView === 'anatomy'
                    ? 'bg-teal-500/20 text-teal-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="h-3 w-3" />
                <span>3D Anatomy</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftView === 'viewer'}
                data-testid="tab-view-viewer"
                onClick={() => setLeftView('viewer')}
                className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  leftView === 'viewer'
                    ? 'bg-teal-500/20 text-teal-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ImageIcon className="h-3 w-3" />
                <span>Medical Viewer</span>
              </button>
            </div>
          </div>

          {/* Stacked Split / Maximized Explorer Panes */}
          <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
            {leftView !== 'viewer' && (
              <div
                className={`min-h-0 overflow-hidden ${
                  leftView === 'split'
                    ? 'h-[50%] border-b border-[#1B263B]'
                    : 'h-full'
                }`}
              >
                <AnatomyCanvas
                  organStatuses={bundle?.organStatuses ?? []}
                  selectedOrgan={selectedOrgan}
                  onSelectOrgan={setSelectedOrgan}
                  focusRequest={focusRequest}
                  isExpanded={leftView === 'anatomy'}
                  onToggleExpand={() =>
                    setLeftView((prev) => (prev === 'anatomy' ? 'split' : 'anatomy'))
                  }
                />
              </div>
            )}

            {leftView !== 'anatomy' && (
              <div
                className={`min-h-0 overflow-hidden ${
                  leftView === 'split' ? 'h-[50%]' : 'h-full'
                }`}
              >
                <MedicalImageViewer
                  images={bundle?.images ?? []}
                  activeImageId={activeImageId}
                  onSelectImage={setActiveImageId}
                  roiPin={roiPin}
                  onRoiPinChange={setRoiPin}
                  caliperMm={caliperMm}
                  onCaliperChange={setCaliperMm}
                  onQuickFileDrop={(file) => {
                    setDroppedFile(file);
                    setUploadOpen(true);
                  }}
                  onOpenUploadModal={() => {
                    setDroppedFile(null);
                    setUploadOpen(true);
                  }}
                  isExpanded={leftView === 'viewer'}
                  onToggleExpand={() =>
                    setLeftView((prev) => (prev === 'viewer' ? 'split' : 'viewer'))
                  }
                />
              </div>
            )}
          </div>
        </section>

        {/* CENTER COLUMN (~34%) — Longitudinal Labs, Medications & Sandboxed Python Calculators */}
        <section
          aria-label="Clinical Telemetry, Medications and Calculators"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-[#1B263B] bg-[#0B1220]"
        >
          {/* Patient Context Strip + Bidirectional Organ Filter Bar */}
          <div className="shrink-0 border-b border-[#1B263B] bg-[#0E1522] px-3 py-2 space-y-2">
            {bundle ? (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-[13px] font-bold text-slate-50">
                      {bundle.patient.name}
                    </h1>
                    <span className="shrink-0 font-mono-tabular text-[10.5px] text-slate-400">
                      {bundle.patient.age}
                      {bundle.patient.sex === 'female' ? 'F' : 'M'} · {bundle.patient.mrn}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-[10.5px] text-teal-300/90">
                    {bundle.clinicalHeadline}
                  </p>
                </div>
                <span className="shrink-0 rounded border border-[#1B263B] bg-[#080C14] px-2 py-0.5 text-[9.5px] font-medium text-slate-300">
                  {bundle.specialtyTag.split('·')[0].trim()}
                </span>
              </div>
            ) : (
              <div className="h-9 animate-pulse rounded bg-[#152033]" />
            )}

            {/* Organ Filter Chips (Bidirectionally synced with 3D Anatomy Atlas) */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedOrgan(null)}
                className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  selectedOrgan === null
                    ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                    : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Eye className="h-2.5 w-2.5" />
                <span>All Systems</span>
              </button>

              {ORGAN_ORDER.map((org) => {
                const st = organStatusMap.get(org);
                const sev = st?.severity ?? 'normal';
                const active = selectedOrgan === org;
                return (
                  <button
                    key={org}
                    type="button"
                    onClick={() => {
                      if (active) {
                        setSelectedOrgan(null);
                      } else {
                        handleJumpToOrgan(org);
                      }
                    }}
                    className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/20 text-teal-100'
                        : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${severityDotClass(sev)}`} />
                    <span>{ORGAN_META[org].shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Telemetry, Med Safety & Python Calculator Stack */}
          <div
            ref={centerScrollRef}
            className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4"
          >
            {bundle ? (
              <>
                <LabTrendsPanel
                  bundle={bundle}
                  mode={mode}
                  selectedOrgan={selectedOrgan}
                  onSelectOrgan={(org) => {
                    if (org) {
                      handleJumpToOrgan(org);
                    } else {
                      setSelectedOrgan(null);
                    }
                  }}
                  onOpenCitation={setOpenCitationId}
                  onAddObservation={handleAddObservation}
                />

                <CalculatorsPanel
                  calculators={calculators}
                  bundle={bundle}
                  onOpenCitation={setOpenCitationId}
                />
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading local FHIR patient records…
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN (~35%) — Live MedGemma 2 Agentic Co-Pilot */}
        <AgentCoPilot
          bundle={bundle}
          mode={mode}
          analysis={analysis}
          analyzing={analyzing}
          error={analysisError}
          roiPin={roiPin}
          caliperMm={caliperMm}
          onClearRoiPin={() => setRoiPin(null)}
          onClearCaliper={() => setCaliperMm(null)}
          onRunAnalysis={(promptText) => {
            if (!bundle) return;
            executeAnalysis(
              bundle.patient.id,
              promptText,
              mode,
              activeImage?.url,
              roiPin,
              caliperMm,
            );
          }}
          onJumpToOrgan={handleJumpToOrgan}
          onOpenCitation={setOpenCitationId}
          onOpenPrepBrief={() => setPrepBriefOpen(true)}
        />
      </main>

      {/* Modals & Drawers */}
      <CitationDrawer
        openCitationId={openCitationId}
        guidelines={guidelines}
        onSelectCitation={setOpenCitationId}
        onClose={() => setOpenCitationId(null)}
        onJumpToOrgan={handleJumpToOrgan}
      />

      <PrepBriefModal
        open={prepBriefOpen}
        patientId={activePatientId}
        onClose={() => setPrepBriefOpen(false)}
      />

      <ModelSetupModal
        open={modelSetupOpen}
        status={systemStatus}
        customRuntimeUrl={customRuntimeUrl}
        rescanError={rescanError}
        preferredRuntime={preferredRuntime}
        preferredModel={preferredModel}
        rescanning={rescanning}
        onRescan={handleRescanRuntimes}
        onSelectModel={(rt, model) => {
          setPreferredRuntime(rt);
          setPreferredModel(model);
        }}
        onClose={() => {
          setRescanError(null);
          setModelSetupOpen(false);
        }}
      />

      <UploadModal
        open={uploadOpen}
        initialFile={droppedFile}
        activePatientId={activePatientId}
        activePatientName={bundle?.patient.name ?? 'Active Case'}
        onUpload={handleUploadCase}
        onClose={() => {
          setUploadOpen(false);
          setDroppedFile(null);
        }}
      />
    </div>
  );
}
