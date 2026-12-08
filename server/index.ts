import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type {
  AddObservationRequest,
  AnalyzeRequest,
  CalculatorRunRequest,
  UploadCaseRequest,
} from '../src/shared/types.js';
import {
  addPatientObservation,
  getPatientBundle,
  listPatientSummaries,
  resolveUploadedFilePath,
  uploadLocalCase,
} from './fhirStore.js';
import { CLINICAL_GUIDELINES, searchClinicalGuidelines } from './guidelines.js';
import { analyzeClinicalCase, generatePrepBrief, getSystemStatus } from './medgemmaClient.js';
import {
  CALCULATOR_DEFINITIONS,
  evalSafeClinicalExpression,
  runClinicalCalculator,
} from './pythonSandbox.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const DEFAULT_PORT = Number(process.env.VITALENS_PORT || process.env.PORT || 3847);
const MAX_JSON_BODY_BYTES = 25 * 1024 * 1024; // 25 MB for local base64 medical imagery

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveSafeStaticFile(baseDir: string, reqPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, rel);
  const normalizedBase = path.resolve(baseDir);
  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    return resolved;
  }
  return null;
}

function tryServeStaticAsset(res: ServerResponse, pathname: string): boolean {
  const candidatePath = pathname === '/' ? '/index.html' : pathname;

  const distFile = resolveSafeStaticFile(DIST_DIR, candidatePath);
  if (distFile) {
    const ext = path.extname(distFile).toLowerCase();
    const mime = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
    const data = fs.readFileSync(distFile);
    const cacheControl =
      ext === '.html' ? 'no-cache' : candidatePath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': data.length,
      'Cache-Control': cacheControl,
    });
    res.end(data);
    return true;
  }

  const publicFile = resolveSafeStaticFile(PUBLIC_DIR, candidatePath);
  if (publicFile) {
    const ext = path.extname(publicFile).toLowerCase();
    const mime = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
    const data = fs.readFileSync(publicFile);
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': data.length,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(data);
    return true;
  }

  // SPA fallback to dist/index.html for client-side routes (skip paths with file extensions)
  if (!path.extname(pathname)) {
    const indexHtml = resolveSafeStaticFile(DIST_DIR, '/index.html');
    if (indexHtml) {
      const data = fs.readFileSync(indexHtml);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': data.length,
        'Cache-Control': 'no-cache',
      });
      res.end(data);
      return true;
    }
  }

  return false;
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        reject(new Error('Request payload exceeds 25 MB limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({} as T);
        return;
      }
      try {
        resolve(JSON.parse(raw) as T);
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${(err as Error).message}`));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

export function createVitaLensServer(port = DEFAULT_PORT): http.Server {
  return http.createServer(async (req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://${req.headers.host || `127.0.0.1:${port}`}`);
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    try {
      // GET /api/health
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, service: 'vitalens-backend', privacyMode: 'local-only', timestamp: new Date().toISOString() });
        return;
      }

      // GET /api/status
      if (method === 'GET' && pathname === '/api/status') {
        const customUrl = urlObj.searchParams.get('customUrl') || undefined;
        const status = await getSystemStatus(port, customUrl);
        sendJson(res, 200, status);
        return;
      }

      // GET /api/patients
      if (method === 'GET' && pathname === '/api/patients') {
        sendJson(res, 200, { patients: listPatientSummaries() });
        return;
      }

      // POST /api/upload or POST /api/patients/upload
      if (method === 'POST' && (pathname === '/api/upload' || pathname === '/api/patients/upload')) {
        const body = await readJsonBody<UploadCaseRequest>(req);
        const result = uploadLocalCase(body);
        sendJson(res, 201, result);
        return;
      }

      // GET /api/uploads/:filename (strictly private local uploaded image serving)
      const uploadMatch = /^\/api\/uploads\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && uploadMatch) {
        const filePath = resolveUploadedFilePath(decodeURIComponent(uploadMatch[1]));
        if (!filePath) {
          sendJson(res, 404, { error: 'Uploaded file not found' });
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const data = fs.readFileSync(filePath);
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': data.length,
          'Cache-Control': 'private, no-store',
        });
        res.end(data);
        return;
      }

      // GET /api/patients/:id/prep-brief
      const prepMatch = /^\/api\/patients\/([^/]+)\/prep-brief$/.exec(pathname);
      if (method === 'GET' && prepMatch) {
        const pid = decodeURIComponent(prepMatch[1]);
        const brief = await generatePrepBrief(pid);
        sendJson(res, 200, brief);
        return;
      }

      // POST /api/patients/:id/observations
      const obsMatch = /^\/api\/patients\/([^/]+)\/observations$/.exec(pathname);
      if (method === 'POST' && obsMatch) {
        const pid = decodeURIComponent(obsMatch[1]);
        const body = await readJsonBody<AddObservationRequest>(req);
        const result = addPatientObservation(pid, body);
        sendJson(res, 201, result);
        return;
      }

      // GET /api/patients/:id
      const patientMatch = /^\/api\/patients\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && patientMatch) {
        const pid = decodeURIComponent(patientMatch[1]);
        const bundle = getPatientBundle(pid);
        if (!bundle) {
          sendJson(res, 404, { error: `Patient not found: ${pid}` });
          return;
        }
        sendJson(res, 200, bundle);
        return;
      }

      // GET /api/calculators
      if (method === 'GET' && pathname === '/api/calculators') {
        sendJson(res, 200, { calculators: CALCULATOR_DEFINITIONS });
        return;
      }

      // POST /api/calculate
      if (method === 'POST' && pathname === '/api/calculate') {
        const body = await readJsonBody<CalculatorRunRequest>(req);
        if (body.expression) {
          const exprRes = await evalSafeClinicalExpression(body.expression, body.variables || {});
          sendJson(res, exprRes.ok ? 200 : 400, exprRes);
          return;
        }
        if (!body.calculatorId) {
          sendJson(res, 400, { error: 'Provide either calculatorId + inputs or expression.' });
          return;
        }
        const result = await runClinicalCalculator(body.calculatorId, body.inputs || {});
        sendJson(res, 200, result);
        return;
      }

      // GET /api/guidelines
      if (method === 'GET' && pathname === '/api/guidelines') {
        const q = urlObj.searchParams.get('q')?.trim();
        const guidelines = q ? searchClinicalGuidelines(q, [], 12) : CLINICAL_GUIDELINES;
        sendJson(res, 200, { guidelines });
        return;
      }

      // POST /api/analyze
      if (method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody<AnalyzeRequest>(req);
        if (!body.patientId || !body.prompt) {
          sendJson(res, 400, { error: 'patientId and prompt are required.' });
          return;
        }
        const mode = body.mode === 'clinician' ? 'clinician' : 'patient';
        const analysis = await analyzeClinicalCase({ ...body, mode });
        sendJson(res, 200, analysis);
        return;
      }

      // Serve built Vite dist/ and public/cases/ for non-API GET/HEAD requests
      if ((method === 'GET' || method === 'HEAD') && !pathname.startsWith('/api')) {
        if (tryServeStaticAsset(res, pathname)) {
          return;
        }
      }

      sendJson(res, 404, { error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      const msg = (err as Error).message || 'Internal server error';
      const status = /not found/i.test(msg) ? 404 : /invalid|missing|required|exceeds|must be/i.test(msg) ? 400 : 500;
      sendJson(res, status, { error: msg });
    }
  });
}

// Direct entrypoint when run via `tsx server/index.ts` or `tsx watch server/index.ts`
const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const server = createVitaLensServer(DEFAULT_PORT);
  server.listen(DEFAULT_PORT, '127.0.0.1', () => {
    console.log(`[VitaLens] Local clinical API server listening on http://127.0.0.1:${DEFAULT_PORT} (100% local-only)`);
  });
}
