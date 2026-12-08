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
  SAFE_UPLOAD_FILENAME_RE,
  uploadLocalCase,
} from './fhirStore.js';
import { CLINICAL_GUIDELINES, searchClinicalGuidelines } from './guidelines.js';
import {
  analyzeClinicalCase,
  generatePrepBrief,
  getSystemStatus,
  validateLocalRuntimeUrl,
} from './medgemmaClient.js';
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
const MAX_JSON_BODY_BYTES = 15 * 1024 * 1024; // 15 MB cap for local base64 medical imagery

class HttpRequestError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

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

function hasRawPathTraversal(rawUrlPath: string): boolean {
  const pathOnly = rawUrlPath.split('?')[0].split('#')[0];
  if (pathOnly.includes('\0') || pathOnly.includes('\\') || /%00|%5c/i.test(pathOnly)) {
    return true;
  }
  if (/(^|\/)\.\.(\/|$)/.test(pathOnly) || /%2e%2e/i.test(pathOnly)) {
    return true;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    return true;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || /(^|\/)\.\.(\/|$)/.test(decoded)) {
    return true;
  }
  return false;
}

function resolveSafeStaticFile(baseDir: string, reqPath: string): string | null {
  if (hasRawPathTraversal(reqPath)) {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  if (!rel) return null;
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, rel);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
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
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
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
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(data);
    return true;
  }

  return false;
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

function setSecurityAndCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isLoopbackOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(req: IncomingMessage, res: ServerResponse, statusCode: number, data: unknown): void {
  setSecurityAndCorsHeaders(req, res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        reject(new HttpRequestError(413, 'Request payload exceeds 15 MB limit.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) return;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({} as T);
        return;
      }
      try {
        resolve(JSON.parse(raw) as T);
      } catch (err) {
        reject(new HttpRequestError(400, `Invalid JSON body: ${(err as Error).message}`));
      }
    });

    req.on('error', (err) => {
      if (!tooLarge) reject(err);
    });
  });
}

export function createVitaLensServer(port = DEFAULT_PORT): http.Server {
  return http.createServer(async (req, res) => {
    setSecurityAndCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const rawUrl = req.url || '/';
    if (hasRawPathTraversal(rawUrl)) {
      sendJson(req, res, 400, { error: 'Invalid path: path traversal is forbidden.' });
      return;
    }

    const urlObj = new URL(rawUrl, `http://${req.headers.host || `127.0.0.1:${port}`}`);
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    try {
      // GET /api/health
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(req, res, 200, { ok: true, service: 'vitalens-backend', privacyMode: 'local-only', timestamp: new Date().toISOString() });
        return;
      }

      // GET /api/status
      if (method === 'GET' && pathname === '/api/status') {
        const rawCustomUrl = urlObj.searchParams.get('customUrl');
        const customUrl = rawCustomUrl !== null && rawCustomUrl.trim() !== ''
          ? validateLocalRuntimeUrl(rawCustomUrl)
          : undefined;
        const status = await getSystemStatus(port, customUrl);
        sendJson(req, res, 200, status);
        return;
      }

      // GET /api/patients
      if (method === 'GET' && pathname === '/api/patients') {
        sendJson(req, res, 200, { patients: listPatientSummaries() });
        return;
      }

      // POST /api/upload or POST /api/patients/upload
      if (method === 'POST' && (pathname === '/api/upload' || pathname === '/api/patients/upload')) {
        const body = await readJsonBody<UploadCaseRequest>(req);
        const result = uploadLocalCase(body);
        sendJson(req, res, 201, result);
        return;
      }

      // GET /api/uploads/:filename (strictly private local uploaded image serving)
      if (method === 'GET' && pathname.startsWith('/api/uploads/')) {
        const rawSegment = pathname.slice('/api/uploads/'.length);
        let decodedName: string;
        try {
          decodedName = decodeURIComponent(rawSegment);
        } catch {
          sendJson(req, res, 400, { error: 'Invalid upload filename encoding.' });
          return;
        }
        if (
          !decodedName ||
          decodedName.includes('/') ||
          decodedName.includes('\\') ||
          decodedName.includes('..') ||
          !SAFE_UPLOAD_FILENAME_RE.test(decodedName)
        ) {
          sendJson(req, res, 400, { error: 'Invalid upload filename: only safe local filenames are allowed.' });
          return;
        }
        const filePath = resolveUploadedFilePath(decodedName);
        if (!filePath) {
          sendJson(req, res, 404, { error: 'Uploaded file not found' });
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const data = fs.readFileSync(filePath);
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': data.length,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(data);
        return;
      }

      // GET /api/patients/:id/prep-brief
      const prepMatch = /^\/api\/patients\/([^/]+)\/prep-brief$/.exec(pathname);
      if (method === 'GET' && prepMatch) {
        const pid = decodeURIComponent(prepMatch[1]);
        const brief = await generatePrepBrief(pid);
        sendJson(req, res, 200, brief);
        return;
      }

      // POST /api/patients/:id/observations
      const obsMatch = /^\/api\/patients\/([^/]+)\/observations$/.exec(pathname);
      if (method === 'POST' && obsMatch) {
        const pid = decodeURIComponent(obsMatch[1]);
        const body = await readJsonBody<AddObservationRequest>(req);
        const result = addPatientObservation(pid, body);
        sendJson(req, res, 201, result);
        return;
      }

      // GET /api/patients/:id
      const patientMatch = /^\/api\/patients\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && patientMatch) {
        const pid = decodeURIComponent(patientMatch[1]);
        const bundle = getPatientBundle(pid);
        if (!bundle) {
          sendJson(req, res, 404, { error: `Patient not found: ${pid}` });
          return;
        }
        sendJson(req, res, 200, bundle);
        return;
      }

      // GET /api/calculators
      if (method === 'GET' && pathname === '/api/calculators') {
        sendJson(req, res, 200, { calculators: CALCULATOR_DEFINITIONS });
        return;
      }

      // POST /api/calculate
      if (method === 'POST' && pathname === '/api/calculate') {
        const body = await readJsonBody<CalculatorRunRequest>(req);
        if (body.expression) {
          const exprRes = await evalSafeClinicalExpression(body.expression, body.variables || {});
          sendJson(req, res, exprRes.ok ? 200 : 400, exprRes);
          return;
        }
        if (!body.calculatorId) {
          sendJson(req, res, 400, { error: 'Provide either calculatorId + inputs or expression.' });
          return;
        }
        const result = await runClinicalCalculator(body.calculatorId, body.inputs || {});
        sendJson(req, res, 200, result);
        return;
      }

      // GET /api/guidelines
      if (method === 'GET' && pathname === '/api/guidelines') {
        const q = urlObj.searchParams.get('q')?.trim();
        const guidelines = q ? searchClinicalGuidelines(q, [], 12) : CLINICAL_GUIDELINES;
        sendJson(req, res, 200, { guidelines });
        return;
      }

      // POST /api/analyze
      if (method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody<AnalyzeRequest>(req);
        if (!body.patientId || !body.prompt) {
          sendJson(req, res, 400, { error: 'patientId and prompt are required.' });
          return;
        }
        if (body.customRuntimeUrl !== undefined && body.customRuntimeUrl.trim() !== '') {
          validateLocalRuntimeUrl(body.customRuntimeUrl);
        }
        const mode = body.mode === 'clinician' ? 'clinician' : 'patient';
        const analysis = await analyzeClinicalCase({ ...body, mode });
        sendJson(req, res, 200, analysis);
        return;
      }

      // Serve built Vite dist/ and public/cases/ for non-API GET/HEAD requests
      if ((method === 'GET' || method === 'HEAD') && !pathname.startsWith('/api')) {
        if (tryServeStaticAsset(res, pathname)) {
          return;
        }
      }

      sendJson(req, res, 404, { error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof HttpRequestError) {
        sendJson(req, res, err.statusCode, { error: err.message });
        return;
      }
      const msg = (err as Error).message || 'Internal server error';
      const status = /not found/i.test(msg)
        ? 404
        : /invalid|missing|required|exceeds|must be|below minimum|unknown calculator|blocked|forbidden|non-local|loopback|strictly positive/i.test(msg)
          ? 400
          : 500;
      sendJson(req, res, status, { error: msg });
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
