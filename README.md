<div align="center">

# VitaLens

**100% Offline Multimodal Medical Imaging, Lab Trends, Sandboxed Python Calculators & Pure WebGL2 3D Anatomy Workbench powered by Google MedGemma 2 E4B**

[![100% Offline · Zero-Cloud](https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Cloud-10b981?style=flat-square)](#privacy--hai-def-disclaimer)
[![Raw WebGL2 3D](https://img.shields.io/badge/3D%20Anatomy-Raw%20WebGL2%20%28Zero%203D%20Deps%29-3b82f6?style=flat-square)](#feature-highlights)
[![MedGemma 2 · HAI-DEF](https://img.shields.io/badge/AI%20Model-MedGemma%202%20E4B%20%C2%B7%20HAI--DEF-8b5cf6?style=flat-square)](#1-command-medgemma-2-e4b-local-gpu-setup)
[![Zero-Voice · Text & Visual](https://img.shields.io/badge/Interface-Zero--Voice%20%C2%B7%20Local%20Loopback-0ea5e9?style=flat-square)](#privacy--hai-def-disclaimer)

<br />

![VitaLens Patient Workbench](docs/screenshots/01-patient-workbench.png)

</div>

---

## What VitaLens Does

**VitaLens** is a local-first clinical reasoning and personal health workbench built to run completely offline on `127.0.0.1` — keeping sensitive labs, medical images, and AI reasoning off the cloud.

It unifies a **raw WebGL2 3D glass anatomy atlas**, a **calibrated PACS-grade radiology & dermoscopy image viewer**, **longitudinal FHIR R4 biomarker trend charts with drug-lab safety alerts**, **10 real AST-sandboxed Python clinical calculators**, and **verifiable inline guideline citations** into one workspace. Out of the box, VitaLens runs deterministically via its grounded **Offline Clinical Engine** and automatically upgrades to live multimodal reasoning the moment a local **Google MedGemma 2** server is detected.

---

## Feature Highlights

- **Pure WebGL2 3D Glass Anatomy Atlas** — Custom procedural GLSL shaders and interactive 3D picking across 7 organ systems (`brain`, `lungs`, `heart`, `liver`, `kidneys`, `vascular`, `skin`) with severity-coded glow states (`normal`, `watch`, `alert`), smooth orbit/focus camera presets, and zero Three.js or external 3D engine dependencies.
- **PACS Radiology & Dermoscopy Viewer** — Real-time LUT windowing (`Default`, `Lung`, `Bone`, `Invert`, `Auto-Contrast`), brightness/contrast/zoom/pan controls, calibrated millimeter (`mm/px`) caliper measurements, ROI pin placement, and private offline PNG/JPG/WebP image upload.
- **AST-Sandboxed Python Clinical Calculators** — Executes 10 validated calculators (`CKD-EPI 2021 eGFR`, `Anion Gap & Winter's`, `CURB-65`, `CHA₂DS₂-VASc`, `BMI & BSA`, `Corrected Calcium`, `MELD-Na`, `Lipid Ratios`, `Wells DVT`, `HOMA-IR`) plus a safe math evaluator in Python isolated mode (`-I`) with strict AST validation — zero `eval`/`exec` and zero filesystem or network escape.
- **Local FHIR R4 Longitudinal Trends & Drug-Lab Safety Alerts** — Tracks multi-visit lab sparklines against clinical reference ranges and flags active hazards automatically (e.g., *Triple-Whammy* OTC Ibuprofen + Lisinopril AKI risk, Metformin eGFR dosing thresholds, Levothyroxine–Calcium 4-hour separation).
- **Verifiable Inline Guideline Citations** — Grounded against 12 structured clinical guidelines (KDIGO 2024, ADA 2026, IDSA/ATS CAP, ACR CXR, AAD Dermoscopy, ATA Thyroid, ACC/AHA Lipids & AFib, AASLD MELD-Na, ASH DVT). Clicking any inline `[n]` citation opens the source drawer with exact thresholds and provenance.
- **Plain-English Patient ↔ Clinician Mode & Printable Visit Prep** — Toggle seamlessly between jargon-free Patient explanations and concise Clinician summaries, or generate a printable **Doctor Visit Prep Brief** with prioritized questions and red-flag symptoms.
- **Multi-Runtime Local GPU Auto-Detection** — Probes LM Studio, Ollama, and `llama.cpp` alongside live NVIDIA VRAM telemetry (`nvidia-smi`), with seamless fallback to the deterministic Offline Clinical Engine when no local LLM is running.

---

## Screenshot Gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-cxr-clinician-caliper.png" alt="Chest X-Ray Clinician Mode & Calibrated Millimeter Caliper" />
      <br />
      <sub><strong>PACS Chest X-Ray &amp; Millimeter Caliper (Clinician Mode)</strong> — Calibrated <code>0.35 mm/px</code> radiograph viewer with LUT windowing presets, ROI pinning, and CURB-65 pneumonia assessment.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-dermoscopy-citations.png" alt="Polarized Dermoscopy Viewer & Verifiable Citation Drawer" />
      <br />
      <sub><strong>Dermoscopy &amp; Verifiable Guideline Citations</strong> — <code>0.025 mm/px</code> polarized dermoscopy viewer with inline <code>[n]</code> guideline badges, AAD ABCDE criteria, and drug-absorption interaction alerts.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-3d-anatomy-python.png" alt="Pure WebGL2 3D Glass Anatomy Atlas & Sandboxed Python Calculators" />
      <br />
      <sub><strong>Raw WebGL2 3D Glass Anatomy &amp; Sandboxed Python</strong> — Interactive 3D organ picking synchronized with isolated Python <code>-I</code> AST-validated clinical calculators and transparent formula output.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/05-rtx5080-medgemma-setup.png" alt="Local GPU Telemetry & MedGemma 2 E4B Model Setup Modal" />
      <br />
      <sub><strong>Local GPU Auto-Detection &amp; MedGemma 2 Setup</strong> — Live VRAM telemetry (16 GB single-GPU ready) and one-click connection checks for LM Studio, Ollama, and <code>llama-server</code>.</sub>
    </td>
  </tr>
</table>

---

## Quick Start

### Prerequisites
- **Node.js 20+** and **npm**
- **Python 3.10+** (used for the isolated AST-sandboxed clinical calculators)

### Build & Run (Production Workbench)

```bash
# 1. Install dependencies
npm install

# 2. Build the production frontend bundle
npm run build

# 3. Start the local full-stack server on http://127.0.0.1:3847
npm run start
```

Open **`http://127.0.0.1:3847`** in your browser.

### Development & Verification

```bash
npm run dev:all        # Hot-reload Vite frontend (127.0.0.1:5173) + live API server (127.0.0.1:3847)
npm run typecheck      # Strict TypeScript check (tsc --noEmit)
npm run test -- --run  # Vitest suite (WebGL2 geometry, React UI, Python AST sandbox & API integration)
```

---

## 1-Command MedGemma 2 E4B Local GPU Setup

VitaLens works immediately offline with its grounded **Offline Clinical Engine**. To enable live multimodal **Google MedGemma 2** inference locally, start any supported runtime below — VitaLens auto-detects it from the **GPU / Model Setup** modal:

| Runtime | Local Endpoint | 1-Command Setup | VRAM Footprint (Single 16 GB GPU) |
| :--- | :--- | :--- | :--- |
| **LM Studio** | `http://127.0.0.1:1234/v1` | `lms get unsloth/medgemma-2-E4B-it-GGUF` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **Ollama** | `http://127.0.0.1:11434` | `ollama run hf.co/unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **llama.cpp** (`E4B`) | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL -ngl 99` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **llama.cpp** (`26B-A4B MoE`) | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-26B-A4B-it-GGUF:UD-Q4_K_XL -ngl 99` | **~17.0 GB** total (partial system RAM offload on 16 GB GPU) |

> **VRAM Sizing Tip**: **MedGemma 2 E4B (`UD-Q4_K_XL`)** needs ~6.1 GB combined VRAM (model + multimodal projector), leaving generous headroom for high-resolution image context and fast single-GPU inference on 8–16 GB cards (such as RTX 4070 / RTX 5080).

---

## Included Synthetic Clinical Cases

All bundled cases are **100% synthetic (zero real PHI)** and cover diverse clinical workflows:

1. **Elena Vance (62F · Renal / Metabolic / Medication Safety)** — Multi-year eGFR decline (`68 → 41`, KDIGO Stage G3b), hyperkalemia (`K⁺ 5.3 mEq/L`), HbA1c `8.4%`, OTC Ibuprofen + Lisinopril *Triple-Whammy* alert, Metformin renal dosing review, and a scanned CMP lab panel.
2. **Marcus Chen (54M · Pulmonary / Chest X-Ray)** — Synthetic calibrated Chest X-Ray (`0.35 mm/px`) with right lower lobe consolidation and air bronchograms, CURB-65 pneumonia severity scoring, SpO₂/CRP/WBC trend monitoring, and PACS Lung/Bone/Invert presets.
3. **Priya Nair (48F · Dermatology / Lipids / Endocrine)** — Synthetic polarized dermoscopy lesion (`0.025 mm/px`, 1 mm reticule), Levothyroxine–Calcium 4-hour separation alert, TSH/LDL trends, and Non-HDL / TG-HDL lipid ratio calculations.
4. **Private Local Upload (`+ Upload`)** — Drag-and-drop any local PNG, JPG, or WebP medical image into `data/user-uploads/` (git-ignored) for immediate LUT windowing, calibrated caliper measurement, ROI pinning, and local analysis.

---

## Project Structure

```text
vitalens/
├── src/
│   ├── anatomy3d/          # Pure WebGL2 engine, GLSL shaders, procedural organ meshes & math3d
│   ├── components/         # PACS viewer, Lab trends, Python calculators, Citation drawer, Copilot, Modals
│   └── shared/             # Shared TypeScript contracts (FHIR, calculators, citations, system status)
├── server/
│   ├── index.ts            # Local 127.0.0.1 HTTP API server & static dist/ host
│   ├── medgemmaClient.ts   # Multi-runtime local LLM detector, NVIDIA telemetry & grounded clinical engine
│   ├── clinical_sandbox.py # Isolated Python (-I) AST-validated clinical calculators & math evaluator
│   ├── fhirStore.ts        # Local synthetic FHIR R4 case bundles & private upload resolver
│   └── guidelines.ts       # 12 structured clinical guideline references for inline citations
├── scripts/                # Deterministic synthetic case & calibrated medical image generator
└── docs/screenshots/       # Audited workbench screenshots
```

---

## Privacy & HAI-DEF Disclaimer

- **Strictly Local & Zero-Cloud**: All patient records, uploaded medical images (`data/user-uploads/`), Python calculations, and AI inference remain strictly on `127.0.0.1`. VitaLens includes **zero cloud uploads**, **zero telemetry**, and **zero microphone/voice capture**.
- **Zero Real PHI**: Every included patient profile, lab trend, and medical image is synthetically generated for demonstration, testing, and research workflows.
- **Educational & Research Use Only (HAI-DEF)**: Built in alignment with Google Health AI Developer Foundations (**HAI-DEF**) principles as an educational, clinical workflow exploration, and doctor-visit preparation tool. **VitaLens is not a medical device and does not provide medical diagnoses or treatment prescriptions.** Always consult a qualified licensed clinician for medical decisions.
