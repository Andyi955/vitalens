# VitaLens

**100% Local & Offline Multimodal Clinical and Personal Health Copilot** — combining a pure raw **WebGL2 3D Interactive Anatomy Atlas**, a **Pro Medical Image Viewer** (PACS windowing, calibrated millimeter calipers, ROI pinning, local offline upload), **longitudinal FHIR R4 biomarker trends & medication safety checks**, **10 real sandboxed Python clinical calculators**, **verifiable guideline citations**, and **auto-detected local MedGemma 2 E4B** inference.

> **Privacy & Safety**: All patient records, images, Python calculations, and AI inference stay strictly on `127.0.0.1` — zero cloud uploads, zero telemetry, zero microphone/voice capture. Educational and doctor-visit preparation tool (HAI-DEF) — **not a medical diagnosis**.

---

## Quick Start

```powershell
# 1. Install dependencies (if not already installed)
npm install

# 2. Build frontend & run full-stack production server on http://127.0.0.1:3847
npm run build
npm run start
```

Open **`http://127.0.0.1:3847`** in your browser.

### Development Mode (Hot-Reload Frontend + Live API Proxy)

```powershell
npm run dev:all
```

- Vite dev server: `http://127.0.0.1:5173` (proxies `/api` → `http://127.0.0.1:3847`)
- Local clinical API server: `http://127.0.0.1:3847`

### Verification Commands

```powershell
npm run typecheck      # TypeScript strict check (tsc --noEmit)
npm run test -- --run  # Vitest suite (WebGL2 geometry + React UI + Python sandbox + API integration)
npm run build          # Production Vite bundle -> dist/
```

---

## Connect Local MedGemma 2 E4B (Optional Live GPU Acceleration)

VitaLens works out of the box with its grounded **Offline Clinical Engine** (executing real local FHIR queries, sandboxed Python 3.12 calculators, interaction checks, and guideline citations). To attach a live local **MedGemma 2** multimodal LLM, start any one of the runtimes below — VitaLens auto-detects it from the **GPU / Model Setup** modal:

| Runtime | Endpoint | 1-Command Setup (`MedGemma 2 E4B UD-Q4_K_XL`) | VRAM |
| :--- | :--- | :--- | :--- |
| **LM Studio** | `http://127.0.0.1:1234/v1` | `lms get unsloth/medgemma-2-E4B-it-GGUF` | ~5.1 GB + ~1 GB vision/audio (100% RTX 5080 VRAM) |
| **Ollama** | `http://127.0.0.1:11434` | `ollama run hf.co/unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL` | ~5.1 GB + ~1 GB vision/audio (100% RTX 5080 VRAM) |
| **llama.cpp** | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL -ngl 99` | ~5.1 GB + ~1 GB vision/audio (100% RTX 5080 VRAM) |
| **llama.cpp (MoE 26B)** | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-26B-A4B-it-GGUF:UD-Q4_K_XL -ngl 99` | ~17.0 GB (partial RAM offload on 16 GB GPU) |

---

## Included Seeded Clinical Cases

1. **Elena Vance (62F · Renal / Metabolic / Medication Safety)** — Multi-year eGFR decline (`68 → 41`, KDIGO Stage G3b), hyperkalemia (`K⁺ 5.3`), HbA1c `8.4%`, Triple-Whammy OTC Ibuprofen + Lisinopril hazard, Metformin renal dosing check, and scanned CMP lab panel.
2. **Marcus Chen (54M · Pulmonary / Chest X-Ray)** — Synthetic calibrated Chest X-Ray (`0.35 mm/px`) with right lower lobe consolidation & air bronchograms, CURB-65 pneumonia severity scoring, SpO₂/CRP/WBC tracking, and PACS Lung/Bone/Invert presets.
3. **Priya Nair (48F · Dermatology / Lipids / Endocrine)** — Synthetic polarized dermoscopy lesion (`0.025 mm/px`, 1 mm reticule), Levothyroxine–Calcium 4-hour separation alert, TSH/LDL trends, and Non-HDL / TG-HDL lipid ratio calculations.
4. **Private Local Upload (`+ Upload`)** — Drag-and-drop any local PNG, JPG, or WebP medical image (stored privately in `data/user-uploads/`, git-ignored) for immediate windowing, millimeter caliper measurement, ROI pinning, and grounded analysis.
