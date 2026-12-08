import { useEffect, useRef, useState } from 'react';
import { ImagePlus, ShieldCheck, Upload, X } from 'lucide-react';
import type { ImageModality, UploadCaseRequest } from '@shared/types';

interface UploadModalProps {
  open: boolean;
  initialFile?: File | null;
  activePatientId: string;
  activePatientName: string;
  onUpload: (payload: UploadCaseRequest) => Promise<void>;
  onClose: () => void;
}

const MODALITY_OPTIONS: Array<{
  value: ImageModality;
  label: string;
  defaultSpacing: number;
}> = [
  { value: 'cxr', label: 'Chest X-Ray / Radiograph', defaultSpacing: 0.35 },
  { value: 'dermoscopy', label: 'Skin Photo / Dermoscopy', defaultSpacing: 0.025 },
  { value: 'lab-scan', label: 'Lab Report / Med Bottle Scan', defaultSpacing: 0.21 },
  { value: 'uploaded', label: 'General Medical Image', defaultSpacing: 0.25 },
];

export function UploadModal({
  open,
  initialFile,
  activePatientId,
  activePatientName,
  onUpload,
  onClose,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetMode, setTargetMode] = useState<'new' | 'current'>('new');
  const [patientName, setPatientName] = useState('');
  const [age, setAge] = useState('45');
  const [sex, setSex] = useState<'female' | 'male'>('female');
  const [modality, setModality] = useState<ImageModality>('uploaded');
  const [clinicalNote, setClinicalNote] = useState('');
  const [imageTitle, setImageTitle] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readFile = (file: File) => {
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError('Please select a PNG, JPG, or WebP medical image.');
      return;
    }
    setError(null);
    setFileName(file.name);
    if (!imageTitle) {
      setImageTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.onerror = () => setError('Could not read local file.');
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (open && initialFile) {
      readFile(initialFile);
    }
  }, [open, initialFile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageDataUrl && !clinicalNote.trim()) {
      setError('Attach a local medical image or enter a clinical note.');
      return;
    }

    const modInfo =
      MODALITY_OPTIONS.find((m) => m.value === modality) ?? MODALITY_OPTIONS[3];

    setSubmitting(true);
    setError(null);
    try {
      const payload: UploadCaseRequest = {
        patientId: targetMode === 'current' ? activePatientId : 'new',
        patientName:
          targetMode === 'new' ? patientName.trim() || 'Private Local Case' : undefined,
        age: targetMode === 'new' ? Math.max(1, Number.parseInt(age, 10) || 45) : undefined,
        sex: targetMode === 'new' ? sex : undefined,
        chiefComplaint: clinicalNote.trim() || undefined,
        clinicalNote: clinicalNote.trim() || undefined,
        imageDataUrl: imageDataUrl ?? undefined,
        imageTitle: imageTitle.trim() || fileName || 'Uploaded Study',
        modality,
        pixelSpacingMm: modInfo.defaultSpacing,
      };
      await onUpload(payload);
      // Reset fields cleanly after success
      setImageDataUrl(null);
      setFileName('');
      setImageTitle('');
      setClinicalNote('');
      setPatientName('');
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Local upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="upload-modal"
      className="vl-no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Local Offline Medical Case Upload"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#1B263B] bg-[#0B1220] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1B263B] bg-[#0E1522] px-5 py-3">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-teal-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Upload Local Medical Image or Note
              </h2>
              <p className="flex items-center gap-1 text-[10.5px] text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                <span>Saved strictly on disk in data/user-uploads/ — zero cloud upload</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Upload modal"
            className="rounded-lg border border-[#1B263B] bg-[#080C14] p-1.5 text-slate-400 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Drag-and-Drop Image Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) readFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
              dragActive
                ? 'border-teal-400 bg-teal-500/15'
                : 'border-[#253654] bg-[#080C14] hover:border-teal-500/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFile(f);
              }}
            />
            {imageDataUrl ? (
              <div className="space-y-2">
                <img
                  src={imageDataUrl}
                  alt="Uploaded preview"
                  className="mx-auto max-h-36 rounded-lg border border-[#1B263B] object-contain"
                />
                <div className="text-xs font-medium text-teal-300">{fileName}</div>
                <div className="text-[10px] text-slate-400">Click or drop another image to replace</div>
              </div>
            ) : (
              <>
                <ImagePlus className="h-7 w-7 text-teal-400" />
                <div className="mt-2 text-xs font-semibold text-slate-200">
                  Drag &amp; drop PNG, JPG, or WebP — or click to browse
                </div>
                <div className="mt-0.5 text-[10.5px] text-slate-400">
                  Chest X-ray, dermatology photo, lab printout, or medication bottle
                </div>
              </>
            )}
          </div>

          {/* Target Case Mode */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTargetMode('new')}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                targetMode === 'new'
                  ? 'border-teal-400 bg-teal-500/15 text-teal-100'
                  : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
              }`}
            >
              Create New Private Case
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('current')}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                targetMode === 'current'
                  ? 'border-teal-400 bg-teal-500/15 text-teal-100'
                  : 'border-[#1B263B] bg-[#080C14] text-slate-400 hover:text-slate-200'
              }`}
            >
              Attach to {activePatientName.split(' ')[0]}
            </button>
          </div>

          {targetMode === 'new' && (
            <div className="grid grid-cols-4 gap-2">
              <label className="col-span-2 block">
                <span className="text-[10.5px] text-slate-400">Case / Patient Label</span>
                <input
                  type="text"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="e.g. Personal Lab Review"
                  className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-teal-500"
                />
              </label>
              <label className="block">
                <span className="text-[10.5px] text-slate-400">Age</span>
                <input
                  type="number"
                  min={1}
                  max={115}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 font-mono-tabular text-xs text-slate-100 outline-none focus:border-teal-500"
                />
              </label>
              <label className="block">
                <span className="text-[10.5px] text-slate-400">Sex</span>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as 'female' | 'male')}
                  className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-teal-500"
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </label>
            </div>
          )}

          {/* Modality & Image Title */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10.5px] text-slate-400">Imaging Modality</span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value as ImageModality)}
                className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-teal-500"
              >
                {MODALITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[10.5px] text-slate-400">Study Title</span>
              <input
                type="text"
                value={imageTitle}
                onChange={(e) => setImageTitle(e.target.value)}
                placeholder="e.g. Right forearm mole"
                className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-teal-500"
              />
            </label>
          </div>

          {/* Optional Clinical Context / Note */}
          <label className="block">
            <span className="text-[10.5px] text-slate-400">
              Clinical Context, Symptoms, or Medication Notes (optional)
            </span>
            <textarea
              rows={3}
              value={clinicalNote}
              onChange={(e) => setClinicalNote(e.target.value)}
              placeholder="e.g. Noticed border darkening over 4 months, currently taking lisinopril 20mg daily…"
              className="mt-0.5 w-full rounded-lg border border-[#1B263B] bg-[#080C14] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-teal-500"
            />
          </label>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#1B263B] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
            >
              {submitting ? 'Saving Locally…' : 'Open in Medical Viewer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
