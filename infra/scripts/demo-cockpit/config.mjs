// Auto-discovers AWS or local Campus Hub target settings without ever sourcing env.sh in a shell
// or letting passwords / raw emails leave Node server memory.

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const INFRA_DIR = path.resolve(MODULE_DIR, '../..');
const DEFAULT_ENV_FILE_PATHS = [
  path.join(os.homedir(), '.config', 'campus', 'demo-student.env'),
  path.join(os.homedir(), 'campus-demo-video', 'env.sh'),
];
const CLI_TIMEOUT_MS = 8000;

const ENV_LINE_RE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const DOUBLE_QUOTED_RE = /^"([^"\\]*(?:\\.[^"\\]*)*)"(?:\s*(?:#.*)?)?$/;
const SINGLE_QUOTED_RE = /^'([^']*)'(?:\s*(?:#.*)?)?$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const AWS_REGION_RE = /^[a-z0-9-]+$/;

function containsShellHazard(val) {
  return val.includes('$(') || val.includes('`') || /[\r\n]/.test(val);
}

// Strict line-by-line parser for env.sh files: never runs bash, never expands subshells.
export function parseEnvFileText(text) {
  if (typeof text !== 'string' || !text) return {};
  const result = {};

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = ENV_LINE_RE.exec(trimmed);
    if (!match) continue;

    const [, key, rawRest] = match;
    if (FORBIDDEN_KEYS.has(key)) continue;

    const rest = rawRest.trim();
    let value;

    if (rest.startsWith('"')) {
      const qm = DOUBLE_QUOTED_RE.exec(rest);
      if (!qm) continue;
      if (containsShellHazard(qm[1])) continue;
      value = qm[1].replace(/\\(["\\])/g, '$1');
    } else if (rest.startsWith("'")) {
      const qm = SINGLE_QUOTED_RE.exec(rest);
      if (!qm) continue;
      value = qm[1];
    } else {
      // Strip inline comments even when the unquoted value is empty (e.g. FOO= # note).
      value = rest.replace(/(?:^|\s+)#.*$/, '').trim();
      if (value.includes('"') || value.includes("'")) continue;
    }

    if (containsShellHazard(value)) continue;
    result[key] = value;
  }

  return result;
}

export function maskEmail(email) {
  if (typeof email !== 'string') return '';
  const trimmed = email.trim();
  if (!trimmed) return '';

  const at = trimmed.indexOf('@');
  if (at <= 0 || at === trimmed.length - 1 || trimmed.indexOf('@', at + 1) !== -1) {
    return '***';
  }
  return `${trimmed[0]}***${trimmed.slice(at)}`;
}

function normalizeBaseUrl(url) {
  return typeof url === 'string' ? url.trim().replace(/\/+$/, '') : '';
}

function pickFirst(sources, keys) {
  for (const { label, obj } of sources) {
    if (!obj) continue;
    for (const k of keys) {
      const raw = obj[k];
      if (typeof raw === 'string' && raw.trim() !== '') {
        return { value: raw.trim(), source: label };
      }
    }
  }
  return { value: '', source: 'missing' };
}

async function defaultRunCmd(cmd, args, opts) {
  // Defense in depth: only allow-listed infrastructure CLIs may ever be spawned.
  const ALLOWED_CLIS = new Set(['terraform', 'aws']);
  if (!ALLOWED_CLIS.has(cmd)) {
    throw new Error(`CLI "${cmd}" is not in ALLOWED_CLIS`);
  }
  const { stdout } = await execFileAsync(cmd, args, {
    timeout: opts?.timeout ?? CLI_TIMEOUT_MS,
    maxBuffer: 1024 * 1024,
  });
  return stdout;
}

async function runSafeLookup(execFn, cmd, args) {
  try {
    const out = await execFn(cmd, args, { timeout: CLI_TIMEOUT_MS });
    const text = typeof out === 'string' ? out : out?.stdout;
    return typeof text === 'string' ? text.trim() : '';
  } catch {
    return '';
  }
}

async function readOptionalEnvFile(envFilePath) {
  if (!envFilePath) return {};
  try {
    const content = await fs.readFile(envFilePath, 'utf8');
    return parseEnvFileText(content);
  } catch {
    return {};
  }
}

function sourceLabelForEnvFile(filePath) {
  const base = path.basename(String(filePath || ''));
  if (base === 'demo-student.env' || base === 'env.sh') return base;
  return 'env-file';
}

export async function loadAutoConfig({
  target = 'aws',
  env = process.env,
  envFilePath,
  envFilePaths,
  runCmd,
} = {}) {
  if (target !== 'aws' && target !== 'local') {
    throw new Error(`Invalid target "${target}": expected "aws" or "local"`);
  }

  if (target === 'local') {
    const hasCustomUrl = typeof env?.LOCAL_BASE_URL === 'string' && env.LOCAL_BASE_URL.trim() !== '';
    const baseUrl = normalizeBaseUrl(hasCustomUrl ? env.LOCAL_BASE_URL : 'http://localhost:8080');
    return {
      target: 'local',
      baseUrl,
      adminEmail: 'admin@campus.test',
      adminPassword: 'password',
      studentEmail: 'student1@campus.test',
      studentPassword: 'password',
      sources: {
        baseUrl: hasCustomUrl ? 'env' : 'local-preset',
        adminEmail: 'local-preset',
        adminPassword: 'local-preset',
        studentEmail: 'local-preset',
        studentPassword: 'local-preset',
      },
    };
  }

  // Read ~/.config/campus/demo-student.env then ~/campus-demo-video/env.sh by default,
  // while keeping 'env-file' label compatibility when tests pass a single envFilePath string.
  const envFilesToLoad =
    envFilePaths !== undefined
      ? (Array.isArray(envFilePaths) ? envFilePaths : [envFilePaths]).map((p) => ({
          label: sourceLabelForEnvFile(p),
          filePath: p,
        }))
      : envFilePath !== undefined
        ? [{ label: 'env-file', filePath: envFilePath }]
        : DEFAULT_ENV_FILE_PATHS.map((p) => ({ label: sourceLabelForEnvFile(p), filePath: p }));

  const envFileSources = await Promise.all(
    envFilesToLoad.map(async ({ label, filePath }) => ({
      label,
      obj: await readOptionalEnvFile(filePath),
    })),
  );
  const lookupOrder = [{ label: 'env', obj: env }, ...envFileSources];

  const basePick = pickFirst(lookupOrder, ['BASE_URL', 'APP_URL']);
  const adminEmailPick = pickFirst(lookupOrder, ['ADMIN_EMAIL', 'DEMO_ADMIN_EMAIL']);
  const adminPassPick = pickFirst(lookupOrder, ['ADMIN_PASSWORD', 'DEMO_ADMIN_PASSWORD']);
  const studentEmailPick = pickFirst(lookupOrder, ['DEMO_STUDENT_EMAIL']);
  const studentPassPick = pickFirst(lookupOrder, ['DEMO_STUDENT_PASSWORD']);

  let baseUrl = normalizeBaseUrl(basePick.value);
  let baseUrlSource = basePick.source;
  let adminEmail = adminEmailPick.value;
  let adminEmailSource = adminEmailPick.source;
  let adminPassword = adminPassPick.value;
  let adminPasswordSource = adminPassPick.source;

  const execFn = runCmd ?? defaultRunCmd;
  const rawRegion = pickFirst(lookupOrder, ['AWS_REGION']).value;
  // Reject malformed or option-like AWS_REGION values before passing to `aws --region`.
  const region =
    rawRegion && AWS_REGION_RE.test(rawRegion) && !rawRegion.startsWith('-')
      ? rawRegion
      : 'eu-central-1';
  const tfChdir = `-chdir=${INFRA_DIR}`;

  // Run only the CLI fallbacks actually needed so missing local tools fail fast and cleanly.
  const lookups = [];
  if (!baseUrl) {
    lookups.push(
      runSafeLookup(execFn, 'terraform', [tfChdir, 'output', '-raw', 'app_url']).then((val) => {
        const normalized = normalizeBaseUrl(val);
        if (normalized) {
          baseUrl = normalized;
          baseUrlSource = 'terraform';
        }
      }),
    );
  }
  if (!adminEmail) {
    lookups.push(
      runSafeLookup(execFn, 'aws', [
        'ssm',
        'get-parameter',
        '--region',
        region,
        '--name',
        '/campus/ADMIN_EMAIL',
        '--query',
        'Parameter.Value',
        '--output',
        'text',
      ]).then((val) => {
        if (val && val !== 'None') {
          adminEmail = val;
          adminEmailSource = 'aws-ssm';
        }
      }),
    );
  }
  if (!adminPassword) {
    lookups.push(
      runSafeLookup(execFn, 'terraform', [tfChdir, 'output', '-raw', 'admin_password']).then((val) => {
        if (val) {
          adminPassword = val;
          adminPasswordSource = 'terraform';
        }
      }),
    );
  }

  await Promise.all(lookups);

  return {
    target: 'aws',
    baseUrl,
    adminEmail,
    adminPassword,
    studentEmail: studentEmailPick.value,
    studentPassword: studentPassPick.value,
    sources: {
      baseUrl: baseUrlSource,
      adminEmail: adminEmailSource,
      adminPassword: adminPasswordSource,
      studentEmail: studentEmailPick.source,
      studentPassword: studentPassPick.source,
    },
  };
}

// Strips secrets and unmasked emails before sending configuration state to the browser cockpit.
export function sanitizeConfigForUi(cfg) {
  const target = cfg?.target ?? 'aws';
  const baseUrl = cfg?.baseUrl ?? '';
  const hasAdminCredentials = Boolean(cfg?.adminEmail && cfg?.adminPassword);
  const hasStudentCredentials = Boolean(cfg?.studentEmail && cfg?.studentPassword);

  return {
    target,
    baseUrl,
    adminEmailMasked: maskEmail(cfg?.adminEmail),
    studentEmailMasked: maskEmail(cfg?.studentEmail),
    hasAdminCredentials,
    hasStudentCredentials,
    readyToConnect: Boolean(baseUrl && hasAdminCredentials && hasStudentCredentials),
    sources: cfg?.sources ? { ...cfg.sources } : {},
  };
}
