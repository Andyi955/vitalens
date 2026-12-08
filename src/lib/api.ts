import type {
  AddObservationRequest,
  AnalyzeRequest,
  AnalyzeResponse,
  CalculatorDefinition,
  CalculatorId,
  CalculatorResult,
  ClinicalGuidelineChunk,
  FhirObservation,
  PatientCaseBundle,
  PatientSummary,
  PrepBriefResponse,
  SystemStatusResponse,
  UploadCaseRequest,
  UploadCaseResponse,
} from '@shared/types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody?.error) {
        message = errBody.error;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const api = {
  getStatus(customUrl?: string): Promise<SystemStatusResponse> {
    const query = customUrl ? `?customUrl=${encodeURIComponent(customUrl)}` : '';
    return fetchJson<SystemStatusResponse>(`/api/status${query}`);
  },

  listPatients(): Promise<{ patients: PatientSummary[] }> {
    return fetchJson<{ patients: PatientSummary[] }>('/api/patients');
  },

  getPatient(patientId: string): Promise<PatientCaseBundle> {
    return fetchJson<PatientCaseBundle>(`/api/patients/${encodeURIComponent(patientId)}`);
  },

  addObservation(
    patientId: string,
    payload: AddObservationRequest,
  ): Promise<{ observation: FhirObservation; bundle: PatientCaseBundle }> {
    return fetchJson<{ observation: FhirObservation; bundle: PatientCaseBundle }>(
      `/api/patients/${encodeURIComponent(patientId)}/observations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  getPrepBrief(patientId: string): Promise<PrepBriefResponse> {
    return fetchJson<PrepBriefResponse>(`/api/patients/${encodeURIComponent(patientId)}/prep-brief`);
  },

  uploadCase(payload: UploadCaseRequest): Promise<UploadCaseResponse> {
    return fetchJson<UploadCaseResponse>('/api/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listCalculators(): Promise<{ calculators: CalculatorDefinition[] }> {
    return fetchJson<{ calculators: CalculatorDefinition[] }>('/api/calculators');
  },

  runCalculator(
    calculatorId: CalculatorId,
    inputs: Record<string, number | boolean | string>,
  ): Promise<CalculatorResult> {
    return fetchJson<CalculatorResult>('/api/calculate', {
      method: 'POST',
      body: JSON.stringify({ calculatorId, inputs }),
    });
  },

  listGuidelines(query?: string): Promise<{ guidelines: ClinicalGuidelineChunk[] }> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return fetchJson<{ guidelines: ClinicalGuidelineChunk[] }>(`/api/guidelines${qs}`);
  },

  analyze(payload: AnalyzeRequest): Promise<AnalyzeResponse> {
    return fetchJson<AnalyzeResponse>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
