#!/usr/bin/env node
// Localhost Backend-for-Frontend (BFF) server for the Campus Hub Interactive Demo Presenter Cockpit.
// Keeps all credentials and JWTs strictly inside Node memory while exposing a locked-down localhost UI.

import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createDemoController } from './demo-cockpit/api.mjs';
import { loadAutoConfig, maskEmail, sanitizeConfigForUi } from './demo-cockpit/config.mjs';
import { createBrowserDriver, findGoogleChrome } from './demo-cockpit/driver.mjs';
import { DEMO_STEPS, PLAN_B, VARIANTS, WHO_ANSWERS } from './demo-cockpit/steps.mjs';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.join(MODULE_DIR, 'demo-cockpit', 'public');
const MAX_BODY_BYTES = 64 * 1024;
const MAX_DRAIN_BYTES = 1024 * 1024;
const MAX_LOG_ENTRIES = 80;
const HOST_HEADER_RE = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/;
const ORIGIN_HEADER_RE = /^http:\/\/(127\.0\.0\.1|localhost)(?::(\d+))?$/;
const PREP_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PREP_TIME_RE = /^([01]\d|2[0-3]):(00|30)$/;
const PREP_SLOT_ERROR_RE =
  /^(?:Invalid booking [AB] slot:|Invalid calendar date:|Date must be YYYY-MM-DD|Booking [AB] start must be HH:MM|Booking B \([^)]+\) must start at or after|No 1h booking B candidate|Non-existent |Invalid campus ISO )/;

const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

// Fixed static file allow-list so request paths can never trigger directory traversal.
const STATIC_ROUTES = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8', isIndex: true }],
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8', isIndex: false }],
  ['/app.js', { file: 'app.js', contentType: 'application/javascript; charset=utf-8', isIndex: false }],
]);

class HttpError extends Error {
  constructor(status, message, extraHeaders = {}) {
    super(message);
    this.status = status;
    this.extraHeaders = extraHeaders;
  }
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(cookieHeader) {
  const map = new Map();
  if (typeof cookieHeader !== 'string' || !cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!name) continue;
    try {
      map.set(name, decodeURIComponent(rawVal));
    } catch {
      map.set(name, rawVal);
    }
  }
  return map;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const contentLength = req.headers['content-length'];
    if (contentLength !== undefined) {
      const declaredLen = Number(contentLength);
      if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
        // Drain modest oversized payloads (like 70 KB test bodies) so fetch() cleanly receives 413 instead of ECONNRESET.
        if (declaredLen > MAX_DRAIN_BYTES) {
          reject(new HttpError(413, 'Request body exceeds 64 KB limit', { Connection: 'close' }));
          return;
        }
        let drained = 0;
        let settled = false;
        const rejectTooLarge = () => {
          if (!settled) {
            settled = true;
            reject(new HttpError(413, 'Request body exceeds 64 KB limit', { Connection: 'close' }));
          }
        };
        req.on('data', (chunk) => {
          drained += chunk.length;
          if (drained > MAX_DRAIN_BYTES) {
            req.pause();
            rejectTooLarge();
          }
        });
        req.on('end', rejectTooLarge);
        req.on('error', rejectTooLarge);
        return;
      }
    }

    const chunks = [];
    let totalBytes = 0;
    let tooLarge = false;
    let settled = false;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        if (!tooLarge) {
          tooLarge = true;
          chunks.length = 0;
        }
        if (totalBytes > MAX_DRAIN_BYTES && !settled) {
          settled = true;
          req.pause();
          reject(new HttpError(413, 'Request body exceeds 64 KB limit', { Connection: 'close' }));
        }
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (tooLarge) {
        reject(new HttpError(413, 'Request body exceeds 64 KB limit', { Connection: 'close' }));
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        reject(new HttpError(400, 'Invalid JSON request body'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(new HttpError(400, 'Request body must be a JSON object'));
        return;
      }
      resolve(parsed);
    });

    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(new HttpError(400, err?.message || 'Request stream error'));
      }
    });
  });
}

function sendResponse(res, status, headers, body) {
  const allHeaders = { ...SECURITY_HEADERS, ...headers };
  res.writeHead(status, allHeaders);
  res.end(body);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  sendResponse(
    res,
    status,
    {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
    JSON.stringify(payload),
  );
}

function normalizeConfigObject(cfg, fallbackTarget = 'aws') {
  return {
    target: cfg?.target ?? fallbackTarget,
    baseUrl: typeof cfg?.baseUrl === 'string' ? cfg.baseUrl.trim().replace(/\/+$/, '') : '',
    adminEmail: typeof cfg?.adminEmail === 'string' ? cfg.adminEmail.trim() : '',
    adminPassword: typeof cfg?.adminPassword === 'string' ? cfg.adminPassword : '',
    studentEmail: typeof cfg?.studentEmail === 'string' ? cfg.studentEmail.trim() : '',
    studentPassword: typeof cfg?.studentPassword === 'string' ? cfg.studentPassword : '',
    sources: cfg?.sources ? { ...cfg.sources } : {},
  };
}

function validateBaseUrl(rawBaseUrl) {
  const trimmed = rawBaseUrl.trim();
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) {
    throw new HttpError(400, 'baseUrl must start with http:// or https://');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, 'baseUrl must be a valid http:// or https:// URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, 'baseUrl must be a valid http:// or https:// URL');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new HttpError(400, 'baseUrl must not contain credentials, query strings, or fragments');
  }
  return trimmed.replace(/\/+$/, '');
}

function validateAndBuildConfigUpdate(body, currentConfig) {
  if (body.target !== undefined && body.target !== 'aws' && body.target !== 'local') {
    throw new HttpError(400, 'target must be "aws" or "local"');
  }
  if (body.reload !== undefined && typeof body.reload !== 'boolean') {
    throw new HttpError(400, 'reload must be a boolean');
  }
  for (const field of ['baseUrl', 'adminEmail', 'adminPassword', 'studentEmail', 'studentPassword']) {
    if (body[field] !== undefined && typeof body[field] !== 'string') {
      throw new HttpError(400, `${field} must be a string`);
    }
  }

  let normalizedBaseUrl;
  if (typeof body.baseUrl === 'string' && body.baseUrl.trim() !== '') {
    normalizedBaseUrl = validateBaseUrl(body.baseUrl);
  }

  const nextTarget = body.target ?? currentConfig.target ?? 'aws';
  const shouldReload = nextTarget !== currentConfig.target || body.reload === true;

  return {
    nextTarget,
    shouldReload,
    normalizedBaseUrl,
    adminEmail: typeof body.adminEmail === 'string' ? body.adminEmail.trim() : '',
    adminPassword: typeof body.adminPassword === 'string' ? body.adminPassword : '',
    studentEmail: typeof body.studentEmail === 'string' ? body.studentEmail.trim() : '',
    studentPassword: typeof body.studentPassword === 'string' ? body.studentPassword : '',
  };
}

function validatePrepBody(body) {
  for (const field of ['date', 'a', 'b']) {
    if (body[field] !== undefined && body[field] !== null && typeof body[field] !== 'string') {
      throw new HttpError(400, `${field} must be a string`);
    }
  }
  if (body.resetIfDirty !== undefined && typeof body.resetIfDirty !== 'boolean') {
    throw new HttpError(400, 'resetIfDirty must be a boolean');
  }

  const date = body.date || undefined;
  const a = body.a || undefined;
  const b = body.b || undefined;

  if (date !== undefined) {
    const dm = PREP_DATE_RE.exec(date);
    if (!dm) {
      throw new HttpError(400, `date must be YYYY-MM-DD (got "${date}")`);
    }
    const year = Number(dm[1]);
    const month = Number(dm[2]);
    const day = Number(dm[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() + 1 !== month ||
      probe.getUTCDate() !== day
    ) {
      throw new HttpError(400, `date is not a valid calendar date: "${date}"`);
    }
  }
  if (a !== undefined && !PREP_TIME_RE.test(a)) {
    throw new HttpError(400, `a must be HH:MM on a :00 or :30 mark (got "${a}")`);
  }
  if (b !== undefined && !PREP_TIME_RE.test(b)) {
    throw new HttpError(400, `b must be HH:MM on a :00 or :30 mark (got "${b}")`);
  }

  return {
    date,
    a,
    b,
    resetIfDirty: body.resetIfDirty ?? true,
  };
}

function tryExecBrowser(cmd, args) {
  return new Promise((resolve) => {
    try {
      const child = execFile(cmd, args, { timeout: 4000, windowsHide: true }, (err) => {
        resolve(!err);
      });
      child.unref?.();
    } catch {
      resolve(false);
    }
  });
}

function trySpawnDetachedBrowser(cmd, args, spawnOpts = {}) {
  return new Promise((resolve) => {
    try {
      const opts = {
        detached: true,
        stdio: 'ignore',
        ...spawnOpts,
      };
      if (opts.cwd && !existsSync(opts.cwd)) {
        delete opts.cwd;
      }
      const child = spawn(cmd, args, opts);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.unref?.();
          resolve(true);
        }
      }, 200);
      timer.unref?.();
      child.once('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      });
      child.once('exit', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(code === 0);
        }
      });
    } catch {
      resolve(false);
    }
  });
}

export async function openUrlInBrowser(
  url,
  { findChrome = findGoogleChrome, spawnBrowser = trySpawnDetachedBrowser, execBrowser = tryExecBrowser } = {},
) {
  if (typeof url !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return false;

  const chrome = findChrome();
  if (chrome?.kind === 'wsl-windows-chrome') {
    if (await spawnBrowser(chrome.path, [url], { cwd: '/mnt/c' })) return true;
  } else if (chrome?.kind === 'native-chrome' && process.platform !== 'darwin') {
    if (await spawnBrowser(chrome.path, [url], {})) return true;
  }

  const candidates =
    process.platform === 'darwin'
      ? [['open', [url]]]
      : process.platform === 'win32'
        ? [['cmd.exe', ['/c', 'start', '', url]]]
        : [
            ['wslview', [url]],
            ['cmd.exe', ['/c', 'start', '', url]],
            ['xdg-open', [url]],
          ];

  for (const [bin, args] of candidates) {
    if (await execBrowser(bin, args)) return true;
  }
  return false;
}

export async function startCockpitServer(opts = {}) {
  const {
    port = 4321,
    target = 'aws',
    openBrowser = false,
    publicDir,
    initialConfig,
    controllerFactory = createDemoController,
    driverFactory = createBrowserDriver,
  } = opts;

  if (target !== 'aws' && target !== 'local') {
    throw new Error(`Invalid target "${target}": expected "aws" or "local"`);
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port "${port}": expected an integer between 0 and 65535`);
  }

  const resolvedPublicDir = path.resolve(publicDir || DEFAULT_PUBLIC_DIR);
  const cockpitToken = crypto.randomBytes(32).toString('hex');
  const sessionCookieValue = crypto.randomBytes(32).toString('hex');

  // Keep every secret ever configured in memory so logs and errors scrub both current and rotated credentials.
  const secretReplacements = new Map();
  const emailSecrets = new Set();
  function rememberSecretsFromConfig(cfg) {
    for (const email of [cfg?.adminEmail, cfg?.studentEmail]) {
      if (typeof email === 'string' && email.trim() !== '') {
        const val = email.trim();
        const lower = val.toLowerCase();
        if (!secretReplacements.has(val)) {
          secretReplacements.set(val, maskEmail(val));
        }
        if (!secretReplacements.has(lower)) {
          secretReplacements.set(lower, maskEmail(lower));
        }
        emailSecrets.add(lower);
      }
    }
    for (const password of [cfg?.adminPassword, cfg?.studentPassword]) {
      if (typeof password === 'string' && password !== '') {
        secretReplacements.set(password, '***');
      }
    }
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function scrubText(input) {
    // Scrub Bearer tokens first so a short password that is a token substring cannot leave part of the token behind.
    let out = String(input ?? '').replace(/Bearer\s+[A-Za-z0-9._+/=-]+/gi, 'Bearer ***');

    // Merge exact-case secrets and case-insensitive email patterns longest-first so short passwords inside emails can't break redaction.
    const rules = [];
    for (const [secret, replacement] of secretReplacements.entries()) {
      if (secret) rules.push({ key: secret, replacement, caseInsensitive: false });
    }
    for (const lowerEmail of emailSecrets) {
      if (lowerEmail) rules.push({ key: lowerEmail, replacement: maskEmail(lowerEmail), caseInsensitive: true });
    }
    rules.sort((a, b) => b.key.length - a.key.length);

    for (const { key, replacement, caseInsensitive } of rules) {
      if (caseInsensitive) {
        if (out.toLowerCase().includes(key)) {
          out = out.replace(new RegExp(escapeRegExp(key), 'gi'), () => replacement);
        }
      } else if (out.includes(key)) {
        out = out.split(key).join(replacement);
      }
    }
    return out;
  }

  function scrubDriverResult(result) {
    if (result && typeof result === 'object' && typeof result.message === 'string') {
      return { ...result, message: scrubText(result.message) };
    }
    return result;
  }

  function scrubStateForUi(state) {
    if (!state || typeof state !== 'object') return state;
    const out = { ...state };
    if (Array.isArray(state.reasons)) {
      out.reasons = state.reasons.map((r) => (typeof r === 'string' ? scrubText(r) : r));
    }
    if (state.health && typeof state.health === 'object' && typeof state.health.detail === 'string') {
      out.health = { ...state.health, detail: scrubText(state.health.detail) };
    }
    return out;
  }

  function scrubDriverForUi(driverStatus) {
    if (!driverStatus || typeof driverStatus !== 'object') return driverStatus;
    if (typeof driverStatus.lastToastText === 'string') {
      return { ...driverStatus, lastToastText: scrubText(driverStatus.lastToastText) };
    }
    return { ...driverStatus };
  }

  let currentConfig = initialConfig
    ? normalizeConfigObject(initialConfig, target)
    : normalizeConfigObject(await loadAutoConfig({ target }), target);
  rememberSecretsFromConfig(currentConfig);

  const logs = [];
  function addLog(entry) {
    const ts = Number(entry?.ts ?? entry?.timestamp ?? Date.now()) || Date.now();
    const level = typeof entry?.level === 'string' ? entry.level : 'info';
    const message = scrubText(entry?.message ?? '');
    logs.push({ ts, level, message });
    if (logs.length > MAX_LOG_ENTRIES) {
      logs.splice(0, logs.length - MAX_LOG_ENTRIES);
    }
  }

  function getLogs() {
    return logs.map((entry) => ({ ...entry }));
  }

  const controller = controllerFactory({
    getConfig: () => currentConfig,
    onLog: addLog,
  });

  const driver = driverFactory({
    getConfig: () => currentConfig,
    getState: () => controller.getState(),
    onLog: addLog,
  });

  let boundPort = port;

  function assertPostSecurity(req) {
    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (typeof origin !== 'string') {
        throw new HttpError(403, 'Forbidden origin');
      }
      const match = ORIGIN_HEADER_RE.exec(origin);
      if (!match || (match[2] ?? '80') !== String(boundPort)) {
        throw new HttpError(403, 'Forbidden origin');
      }
    }

    const secFetchSite = req.headers['sec-fetch-site'];
    if (secFetchSite !== undefined && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
      throw new HttpError(403, 'Forbidden cross-site request');
    }

    const cookies = parseCookies(req.headers.cookie);
    const cookieSid = cookies.get('__cockpit_sid');
    const rawToken = req.headers['x-cockpit-token'];
    const tokenHeader = Array.isArray(rawToken) ? rawToken[0] : rawToken;

    const cookieOk = timingSafeStringEqual(cookieSid, sessionCookieValue);
    const tokenOk = timingSafeStringEqual(tokenHeader, cockpitToken);
    if (!cookieOk || !tokenOk) {
      throw new HttpError(403, 'Missing or invalid cockpit session token');
    }
  }

  async function handleRequest(req, res) {
    const hostHeader = req.headers.host;
    if (typeof hostHeader !== 'string' || !HOST_HEADER_RE.test(hostHeader)) {
      throw new HttpError(403, 'Forbidden host');
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      throw new HttpError(405, 'Method Not Allowed', { Allow: 'GET, POST' });
    }

    let pathname;
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      throw new HttpError(400, 'Malformed request URL');
    }

    if (req.method === 'GET') {
      const staticAsset = STATIC_ROUTES.get(pathname);
      if (staticAsset) {
        const filePath = path.join(resolvedPublicDir, staticAsset.file);
        const content = await fs.readFile(filePath, 'utf8');
        if (staticAsset.isIndex) {
          const rendered = content.split('__COCKPIT_TOKEN__').join(cockpitToken);
          sendResponse(
            res,
            200,
            {
              'Content-Type': staticAsset.contentType,
              'Set-Cookie': `__cockpit_sid=${sessionCookieValue}; HttpOnly; SameSite=Strict; Path=/`,
            },
            rendered,
          );
        } else {
          sendResponse(res, 200, { 'Content-Type': staticAsset.contentType }, content);
        }
        return;
      }

      if (pathname === '/api/bootstrap') {
        sendJson(res, 200, {
          steps: DEMO_STEPS,
          planB: PLAN_B,
          variants: VARIANTS,
          whoAnswers: WHO_ANSWERS,
          config: sanitizeConfigForUi(currentConfig),
          driver: scrubDriverForUi(driver.getDriverStatus()),
          logs: getLogs(),
        });
        return;
      }

      if (pathname === '/api/state') {
        const state = await controller.getState();
        sendJson(res, 200, {
          state: scrubStateForUi(state),
          config: sanitizeConfigForUi(currentConfig),
          driver: scrubDriverForUi(driver.getDriverStatus()),
          logs: getLogs(),
        });
        return;
      }

      if (pathname === '/api/logs') {
        sendJson(res, 200, { logs: getLogs() });
        return;
      }

      throw new HttpError(404, 'Not found');
    }

    // POST routes require all CSRF / Origin / cookie / header token checks before reading body.
    assertPostSecurity(req);
    const body = await readJsonBody(req);

    if (pathname === '/api/config') {
      const prevTarget = currentConfig.target;
      const prevBaseUrl = currentConfig.baseUrl;
      const update = validateAndBuildConfigUpdate(body, currentConfig);
      const base = update.shouldReload
        ? normalizeConfigObject(await loadAutoConfig({ target: update.nextTarget }), update.nextTarget)
        : normalizeConfigObject(currentConfig, update.nextTarget);

      if (update.normalizedBaseUrl) {
        base.baseUrl = update.normalizedBaseUrl;
        base.sources.baseUrl = 'manual';
      }
      if (update.adminEmail) {
        base.adminEmail = update.adminEmail;
        base.sources.adminEmail = 'manual';
      }
      if (update.adminPassword) {
        base.adminPassword = update.adminPassword;
        base.sources.adminPassword = 'manual';
      }
      if (update.studentEmail) {
        base.studentEmail = update.studentEmail;
        base.sources.studentEmail = 'manual';
      }
      if (update.studentPassword) {
        base.studentPassword = update.studentPassword;
        base.sources.studentPassword = 'manual';
      }

      rememberSecretsFromConfig(base);
      currentConfig = base;
      controller.invalidateTokens();
      if (currentConfig.target !== prevTarget || currentConfig.baseUrl !== prevBaseUrl) {
        // Close open Playwright windows so a target/URL switch never drives the previous environment.
        await driver.closeWindows();
      }

      const uiConfig = sanitizeConfigForUi(currentConfig);
      addLog({
        level: 'info',
        message: `Updated cockpit configuration (target=${uiConfig.target}, baseUrl=${uiConfig.baseUrl || 'unset'})`,
      });
      const state = await controller.getState();
      sendJson(res, 200, {
        config: uiConfig,
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/prep') {
      const prepOpts = validatePrepBody(body);
      let state;
      try {
        state = await controller.prepareDemo(prepOpts);
      } catch (err) {
        if (PREP_SLOT_ERROR_RE.test(err?.message || '')) {
          throw new HttpError(400, err.message);
        }
        throw err;
      }
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/checkout') {
      const state = await controller.checkoutNow();
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/cancel-autocheckout') {
      controller.cancelAutoCheckout();
      const state = await controller.getState();
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/reset') {
      const state = await controller.resetDemo();
      driver.clearIncidentTracking?.();
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/seed') {
      const seed = await controller.seedDemoData();
      const state = await controller.getState();
      sendJson(res, 200, {
        seed,
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/variant-p4') {
      const state = await controller.setupVariantP4();
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/action/variant-nosub') {
      const state = await controller.setupVariantNoSub();
      sendJson(res, 200, {
        state: scrubStateForUi(state),
        driver: scrubDriverForUi(driver.getDriverStatus()),
        logs: getLogs(),
      });
      return;
    }

    if (pathname === '/api/driver/launch') {
      await driver.launchWindows();
      sendJson(res, 200, { driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    if (pathname === '/api/driver/close') {
      if (body.keepDock !== undefined && typeof body.keepDock !== 'boolean') {
        throw new HttpError(400, 'keepDock must be a boolean');
      }
      const keepDock = body.keepDock ?? false;
      await driver.closeWindows({ includeDock: !keepDock });
      sendJson(res, 200, { driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    if (pathname === '/api/driver/dock') {
      const dockUrl = `http://127.0.0.1:${boundPort}/?dock=1`;
      const result = scrubDriverResult(await driver.openDockWindow(dockUrl));
      sendJson(res, 200, { result, driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    if (pathname === '/api/driver/dock-close') {
      const result = scrubDriverResult(await driver.closeDockWindow());
      sendJson(res, 200, { result, driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    if (pathname === '/api/driver/step') {
      if (!Number.isInteger(body.step) || body.step < 1 || body.step > 12) {
        throw new HttpError(400, 'step must be an integer between 1 and 12');
      }
      const result = scrubDriverResult(await driver.driveStep(body.step));
      sendJson(res, 200, { result, driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    if (pathname === '/api/driver/variant') {
      if (body.kind !== 'simulator' && body.kind !== 'student-report') {
        throw new HttpError(400, 'kind must be "simulator" or "student-report"');
      }
      const result = scrubDriverResult(await driver.driveVariant(body.kind));
      sendJson(res, 200, { result, driver: scrubDriverForUi(driver.getDriverStatus()), logs: getLogs() });
      return;
    }

    throw new HttpError(404, 'Not found');
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const status = err instanceof HttpError ? err.status : 500;
      const extraHeaders = err instanceof HttpError ? err.extraHeaders : {};
      const safeMessage = scrubText(err?.message || 'Internal server error');
      if (status >= 500) {
        addLog({ level: 'error', message: safeMessage });
      }
      if (!res.headersSent) {
        sendJson(res, status, { error: safeMessage }, extraHeaders);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    // Strict loopback bind: never expose the local cockpit BFF on 0.0.0.0.
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      resolve();
    });
  });

  const address = server.address();
  boundPort = typeof address === 'object' && address ? address.port : port;
  const url = `http://127.0.0.1:${boundPort}`;

  let closePromise = null;
  function close() {
    if (closePromise) return closePromise;
    closePromise = (async () => {
      try {
        controller.destroy();
      } catch {
        // Ignore controller teardown errors during shutdown.
      }
      try {
        await driver.closeWindows();
      } catch {
        // Ignore browser teardown errors during shutdown.
      }
      await new Promise((resolve, reject) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections?.();
      });
    })();
    return closePromise;
  }

  if (openBrowser) {
    openUrlInBrowser(url);
  }

  return {
    server,
    url,
    port: boundPort,
    cockpitToken,
    sessionCookieValue,
    close,
  };
}

function printHelp() {
  process.stdout.write(
    [
      'Campus Hub Interactive Demo Presenter Cockpit',
      '',
      'Usage: demo-cockpit.mjs [--port <N>] [--local] [--no-open] [-h|--help]',
      '',
      'Options:',
      '  --port <N>   Port to bind on 127.0.0.1 (1-65535, default: 4321)',
      '  --local      Start with local target defaults (http://localhost:8080)',
      '  --no-open    Do not auto-open the cockpit URL in a browser',
      '  -h, --help   Show this help message',
      '',
    ].join('\n'),
  );
}

function parseCliArgs(argv) {
  let port = 4321;
  let target = 'aws';
  let openBrowser = true;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      help = true;
      continue;
    }
    if (arg === '--local') {
      target = 'local';
      continue;
    }
    if (arg === '--no-open') {
      openBrowser = false;
      continue;
    }
    if (arg === '--port' || arg.startsWith('--port=')) {
      const rawPort = arg === '--port' ? argv[++i] : arg.slice('--port='.length);
      if (!rawPort || !/^\d+$/.test(rawPort)) {
        throw new Error(`Invalid --port value "${rawPort ?? ''}": expected an integer from 1 to 65535`);
      }
      const parsed = Number(rawPort);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
        throw new Error(`Invalid --port value "${rawPort}": expected an integer from 1 to 65535`);
      }
      port = parsed;
      continue;
    }
    throw new Error(`Unknown option "${arg}". Run with --help for usage.`);
  }

  return { port, target, openBrowser, help };
}

async function runCli() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }

  const handle = await startCockpitServer({
    port: cli.port,
    target: cli.target,
    openBrowser: cli.openBrowser,
  });

  process.stdout.write(
    [
      'Campus Hub Demo Presenter Cockpit listening',
      `  URL:    ${handle.url}`,
      `  Target: ${cli.target}`,
      '  Press Ctrl+C to stop.',
      '',
    ].join('\n'),
  );

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await handle.close();
      process.exit(0);
    } catch {
      process.exit(1);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    process.stderr.write(`${err?.message || 'Failed to start demo cockpit'}\n`);
    process.exit(1);
  });
}
