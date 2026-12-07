// Optional Playwright live browser driver for the Campus Hub Demo Presenter Cockpit.
// Drives two side-by-side Chromium windows (Window A = Student, Window B = Admin) against the
// selectors verified in frontend/src/ and ~/campus-demo-video/record.mjs, while masking raw
// emails and never logging credentials or leaking secrets across module boundaries.

import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { DEMO_STEPS } from './steps.mjs';
import { CAMPUS_TZ } from './time.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const UNIT_1_NAME = 'Rigol DS1054Z Digital Oscilloscope 1';
const TOAST_RE = /Reservation Reassigned|has been moved|cancelled due to equipment failure/i;
const DEFAULT_WORK_AREA = Object.freeze({ x: 0, y: 0, width: 1440, height: 900 });
const WSL_POWERSHELL_PATH = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
const WSL_CMD_PATH = '/mnt/c/Windows/System32/cmd.exe';
const PS_WORK_AREA_CMD =
  "Add-Type -AssemblyName System.Windows.Forms; $w = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; Write-Output ($w.X.ToString() + ',' + $w.Y.ToString() + ',' + $w.Width.ToString() + ',' + $w.Height.ToString())";
const DOCK_URL_RE = /^http:\/\/127\.0\.0\.1:(\d+)\/\?dock=1$/;
const RETRYABLE_RM_CODES = new Set(['EBUSY', 'EACCES', 'ENOTEMPTY', 'EPERM']);

// Standard IEEE 802.3 CRC-32 lookup table used by PNG chunk trailers.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Generates a 160x100 dark oscilloscope-screen PNG with a bright diagonal crack in memory
// so Step 3's photo upload exercises Stefania's PhotoPicker + magic-byte check with zero binary repo files.
export function buildSampleDamagePng() {
  const width = 160;
  const height = 100;
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // PNG filter method 0 (None)

    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      const inBezel = x < 6 || x >= width - 6 || y < 6 || y >= height - 6;

      let r = 12;
      let g = 24;
      let b = 34;

      if (inBezel) {
        r = 38;
        g = 46;
        b = 58;
      } else {
        // Subtle graticule grid lines every 20 px
        if (x % 20 === 0 || y % 20 === 0) {
          r = 22;
          g = 44;
          b = 58;
        }
        // Green oscilloscope sine trace
        const waveY = Math.round(50 + 20 * Math.sin((x / width) * Math.PI * 4));
        if (Math.abs(y - waveY) <= 1) {
          r = 45;
          g = 210;
          b = 135;
        }
      }

      // Bright jagged diagonal crack from top-left to bottom-right
      const crackX = Math.round((y / (height - 1)) * 120 + 20 + Math.sin(y * 0.35) * 3);
      const dist = Math.abs(x - crackX);
      if (dist <= 1) {
        r = 250;
        g = 250;
        b = 255;
      } else if (dist === 2) {
        r = 255;
        g = 120;
        b = 110;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0; // deflate compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // no interlace

  const idatData = zlib.deflateSync(raw);

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idatData),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function defaultSearchPaths() {
  return [
    process.env.PLAYWRIGHT_PATH,
    path.join(os.homedir(), 'campus-demo-video', 'node_modules', 'playwright', 'index.mjs'),
    path.join(os.homedir(), 'campus-demo-video', 'node_modules', 'playwright', 'index.js'),
    path.join(process.cwd(), 'node_modules', 'playwright', 'index.mjs'),
    path.join(process.cwd(), 'node_modules', 'playwright', 'index.js'),
  ].filter(Boolean);
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function clampInt(value, min, max) {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function hasExecutableInPath(binName) {
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    if (isFile(path.join(dir, binName))) return true;
  }
  return false;
}

// Queries Windows PrimaryScreen.WorkingArea (taskbar excluded) from WSL2 so tiled windows never clip under the taskbar.
export function detectScreenWorkArea({ runCmd } = {}) {
  const fallback = { ...DEFAULT_WORK_AREA };
  const useCustomRunner = typeof runCmd === 'function';
  const execFn = useCustomRunner ? runCmd : execFileSync;

  if (!useCustomRunner) {
    const hasWslPs =
      process.platform === 'linux' &&
      fs.existsSync('/mnt/c') &&
      (isFile(WSL_POWERSHELL_PATH) || hasExecutableInPath('powershell.exe'));
    if (!hasWslPs) return fallback;
  }

  let raw;
  try {
    const psCmd = useCustomRunner || hasExecutableInPath('powershell.exe') ? 'powershell.exe' : WSL_POWERSHELL_PATH;
    raw = execFn(psCmd, ['-NoProfile', '-Command', PS_WORK_AREA_CMD], {
      cwd: '/mnt/c',
      timeout: 4000,
      encoding: 'utf8',
    });
  } catch {
    return fallback;
  }

  const match = /^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*,\s*(\d+)$/.exec(String(raw ?? '').trim());
  if (!match) return fallback;

  const x = Number(match[1]);
  const y = Number(match[2]);
  const width = Number(match[3]);
  const height = Number(match[4]);
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return fallback;
  }

  return {
    x: clampInt(x, -10000, 10000),
    y: clampInt(y, -10000, 10000),
    width: clampInt(width, 800, 7680),
    height: clampInt(height, 600, 4320),
  };
}

export function computeSingleScreenLayout(workArea) {
  const raw = workArea && typeof workArea === 'object' ? workArea : DEFAULT_WORK_AREA;
  const x = Number.isFinite(raw.x) ? Math.trunc(raw.x) : DEFAULT_WORK_AREA.x;
  const y = Number.isFinite(raw.y) ? Math.trunc(raw.y) : DEFAULT_WORK_AREA.y;
  const width = Number.isFinite(raw.width) && raw.width > 0 ? clampInt(raw.width, 800, 7680) : DEFAULT_WORK_AREA.width;
  const height = Number.isFinite(raw.height) && raw.height > 0 ? clampInt(raw.height, 600, 4320) : DEFAULT_WORK_AREA.height;

  const normalized = { x, y, width, height };
  const dockHeight = Math.min(200, Math.max(165, Math.round(height * 0.21)));
  const topHeight = height - dockHeight;
  const halfWidth = Math.floor(width / 2);

  return {
    windowA: { x, y, width: halfWidth, height: topHeight },
    windowB: { x: x + halfWidth, y, width: width - halfWidth, height: topHeight },
    dock: { x, y: y + topHeight, width, height: dockHeight },
    workArea: normalized,
  };
}

function defaultChromeSearchPaths() {
  return [
    process.env.CHROME_PATH,
    '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
    '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
}

function isWslChromeWrapper(filePath) {
  // Skip ~/.local/bin/* wrapper scripts that shell out to chrome.exe via wslpath;
  // launching chrome.exe directly with cwd '/mnt/c' keeps --user-data-dir and CDP clean.
  const normalized = filePath.replace(/\\/g, '/');
  if (/\/\.local\/bin\/google-chrome(?:$|-)/.test(normalized)) {
    return true;
  }
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    const head = buf.subarray(0, bytesRead).toString('utf8');
    if (head.startsWith('#!') && /(?:chrome\.exe|wslpath)/i.test(head)) {
      return true;
    }
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors on probe descriptor.
      }
    }
  }
  return false;
}

export function findGoogleChrome(searchPaths) {
  const candidates =
    searchPaths === undefined
      ? defaultChromeSearchPaths()
      : Array.isArray(searchPaths)
        ? searchPaths.filter(Boolean)
        : [];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.trim() === '') continue;
    if (!isFile(candidate)) continue;
    if (candidate.toLowerCase().endsWith('.exe')) {
      return { path: candidate, kind: 'wsl-windows-chrome' };
    }
    if (isWslChromeWrapper(candidate)) continue;
    return { path: candidate, kind: 'native-chrome' };
  }
  return null;
}

export function findPlaywrightModule(searchPaths) {
  const candidates =
    searchPaths === undefined ? defaultSearchPaths() : Array.isArray(searchPaths) ? searchPaths.filter(Boolean) : [];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.trim() === '') continue;
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        return candidate;
      }
      if (stat.isDirectory()) {
        for (const entry of ['index.mjs', 'index.js']) {
          const full = path.join(candidate, entry);
          if (isFile(full)) return full;
        }
      }
    } catch {
      // Candidate missing or unreadable; continue searching.
    }
  }
  return null;
}

// Injected into both browser contexts via addInitScript so real demo emails never show on projector/recordings.
// Mirrors the email-masking behavior of ~/campus-demo-video/record.mjs.
function installEmailMasker({ pairs }) {
  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  const matchers = [];
  for (const [raw, replacement] of pairs) {
    if (typeof raw === 'string' && raw.length > 0) {
      matchers.push([new RegExp(escapeRegExp(raw), 'gi'), replacement]);
    }
  }

  function mask(text) {
    if (!text) return text;
    let out = text;
    for (const [re, replacement] of matchers) {
      out = out.replace(re, () => replacement);
    }
    return out;
  }

  function maskNode(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      const masked = mask(node.nodeValue);
      if (masked !== node.nodeValue) node.nodeValue = masked;
      return;
    }
    if (node.nodeType !== 1) return;
    for (const attr of ['value', 'title', 'aria-label', 'placeholder']) {
      const val = node.getAttribute && node.getAttribute(attr);
      if (val) {
        const masked = mask(val);
        if (masked !== val) node.setAttribute(attr, masked);
      }
    }
    for (const child of node.childNodes) {
      maskNode(child);
    }
  }

  function start() {
    if (!document.documentElement) return;
    const style = document.createElement('style');
    style.textContent =
      'input[type=email],input[autocomplete=username],input[name=email]{-webkit-text-security:disc !important}';
    document.documentElement.appendChild(style);
    maskNode(document.documentElement);
    new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' || m.type === 'attributes') {
          maskNode(m.target);
        } else {
          m.addedNodes.forEach(maskNode);
        }
      }
    }).observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['value', 'title', 'aria-label', 'placeholder'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function scrubSecrets(msg, cfg) {
  let out = String(msg || 'Unknown browser driver error');
  // Scrub Bearer tokens first so a short password that is a token substring cannot leave part of the token behind.
  out = out.replace(/Bearer\s+[A-Za-z0-9._+/=-]+/gi, 'Bearer ***');

  const candidates = [];
  for (const email of [cfg?.adminEmail, cfg?.studentEmail]) {
    if (typeof email === 'string' && email.trim() !== '') {
      candidates.push({ value: email.trim(), caseInsensitive: true });
    }
  }
  for (const password of [cfg?.adminPassword, cfg?.studentPassword]) {
    if (typeof password === 'string' && password.length > 0) {
      candidates.push({ value: password, caseInsensitive: false });
    }
  }
  // Sort longest-first so a short password inside an email never blocks full email redaction.
  candidates.sort((a, b) => b.value.length - a.value.length);

  for (const { value, caseInsensitive } of candidates) {
    if (caseInsensitive) {
      out = out.replace(new RegExp(escapeRegExp(value), 'gi'), '***');
    } else if (out.includes(value)) {
      out = out.split(value).join('***');
    }
  }
  return out;
}

function isPageOpen(page) {
  try {
    return Boolean(page && !page.isClosed());
  } catch {
    return false;
  }
}

function isOnPath(page, expectedPath) {
  try {
    const raw = typeof page?.url === 'function' ? page.url() : '';
    if (!raw || raw === 'about:blank') return false;
    return new URL(raw).pathname === expectedPath;
  } catch {
    return false;
  }
}

async function awaitWithTimeout(promise, ms) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(resolve, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function safeClickIfVisible(locator, timeoutMs = 2500) {
  if (!locator) return false;
  try {
    if (typeof locator.waitFor === 'function') {
      await locator.waitFor({ state: 'visible', timeout: timeoutMs });
    }
    const visible = typeof locator.isVisible === 'function' ? await locator.isVisible() : true;
    if (!visible) return false;
    await locator.click();
    return true;
  } catch {
    return false;
  }
}

async function safeCloseResource(res) {
  if (!res || typeof res.close !== 'function') return;
  try {
    await res.close();
  } catch {
    // Already closed manually by the presenter.
  }
}

function createTempProfileDir(prefix = 'campus-cockpit-chrome-') {
  const suffix = `${prefix}${crypto.randomBytes(6).toString('hex')}`;
  try {
    // Create the isolated profile inside Windows %TEMP% so WSL2 chrome.exe never touches the presenter's real profile.
    const cmdBin = hasExecutableInPath('cmd.exe')
      ? 'cmd.exe'
      : isFile(WSL_CMD_PATH)
        ? WSL_CMD_PATH
        : null;
    if (cmdBin) {
      const winTempRaw = execFileSync(cmdBin, ['/c', 'echo', '%TEMP%'], {
        cwd: '/mnt/c',
        timeout: 4000,
        encoding: 'utf8',
      }).trim();
      if (winTempRaw && !winTempRaw.includes('%TEMP%')) {
        const linuxTemp = execFileSync('wslpath', ['-u', winTempRaw], {
          timeout: 4000,
          encoding: 'utf8',
        }).trim();
        if (linuxTemp) {
          const linuxDir = path.join(linuxTemp, suffix);
          fs.mkdirSync(linuxDir, { recursive: true });
          const winDir = execFileSync('wslpath', ['-w', linuxDir], {
            timeout: 4000,
            encoding: 'utf8',
          }).trim();
          if (winDir) {
            return { linuxDir, winDir };
          }
        }
      }
    }
  } catch {
    // Fall back to os.tmpdir() when cmd.exe/wslpath are absent (non-WSL Linux or mocked tests).
  }
  const linuxDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return { linuxDir, winDir: linuxDir };
}

// Try immediate removal first, then retry on Windows/WSL file lock errors so handle.close() deletes temp profiles before exit.
export async function removeDirWithRetry(linuxDir, { attempts = 5, delayMs = 100, rmSync = fs.rmSync } = {}) {
  if (!linuxDir) return;
  const totalAttempts = Math.max(1, Math.trunc(attempts));
  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    try {
      rmSync(linuxDir, { recursive: true, force: true });
      return;
    } catch (err) {
      if (!RETRYABLE_RM_CODES.has(err?.code) || attempt === totalAttempts - 1) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function isChildAlive(child) {
  if (!child) return false;
  return (child.exitCode === null || child.exitCode === undefined) && child.signalCode == null && !child.killed;
}

function killChildBestEffort(child) {
  if (!child || typeof child.kill !== 'function') return;
  try {
    if (isChildAlive(child)) {
      child.kill();
    }
  } catch {
    // Child already exited.
  }
}

async function sendBestEffortCdpBrowserClose(browser) {
  if (!browser || typeof browser.newBrowserCDPSession !== 'function') return;
  try {
    const cdp = await browser.newBrowserCDPSession();
    await awaitWithTimeout(cdp.send('Browser.close').catch(() => {}), 1500);
    await cdp.detach?.().catch(() => {});
  } catch {
    // Ignore if CDP connection is already closed.
  }
}

function defaultSpawnChrome(bin, args, opts) {
  const spawnOpts = {
    stdio: opts?.stdio ?? 'ignore',
    windowsHide: false,
  };
  if (opts?.cwd && fs.existsSync(opts.cwd)) {
    spawnOpts.cwd = opts.cwd;
  }
  const child = spawn(bin, args, spawnOpts);
  child.on?.('error', () => {
    // Prevent unhandled 'error' event crashes if Chrome binary fails asynchronously.
  });
  return child;
}

function detachChildListener(child, event, handler) {
  if (typeof child?.off === 'function') {
    child.off(event, handler);
  } else if (typeof child?.removeListener === 'function') {
    child.removeListener(event, handler);
  }
}

function readDevToolsActivePort(profileDir) {
  try {
    const raw = fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8');
    const firstLine = raw.split(/\r?\n/, 1)[0]?.trim() ?? '';
    if (!/^\d+$/.test(firstLine)) return null;
    const port = Number(firstLine);
    return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

async function waitForCdpReady({ profileDir, child, assertActive, timeoutMs = 10000 }) {
  const deadline = Date.now() + timeoutMs;
  let lastPort = null;
  let childExited = child?.exitCode != null || child?.signalCode != null;
  let exitCode = child?.exitCode ?? null;
  let spawnErr = null;
  let wakeSleep = null;
  const onExit = (code) => {
    childExited = true;
    exitCode = code;
    wakeSleep?.();
  };
  const onError = (err) => {
    spawnErr = err || new Error('Failed to spawn Google Chrome');
    wakeSleep?.();
  };
  child?.once?.('exit', onExit);
  child?.once?.('error', onError);
  try {
    while (Date.now() < deadline) {
      assertActive();
      if (spawnErr) {
        throw new Error(`Google Chrome failed to start: ${spawnErr.message || 'spawn error'}`);
      }
      if (childExited || child?.exitCode != null || child?.signalCode != null) {
        const code = exitCode ?? child?.exitCode;
        throw new Error(`Google Chrome exited early before CDP became ready (code ${code ?? 'unknown'})`);
      }
      const port = readDevToolsActivePort(profileDir);
      if (port !== null) {
        lastPort = port;
        try {
          const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
            signal: AbortSignal.timeout(800),
          });
          if (res.ok) {
            const info = await res.json().catch(() => null);
            if (info && typeof info === 'object') {
              return { port, info };
            }
          }
        } catch {
          // CDP socket not listening yet; retry shortly.
        }
      }
      assertActive();
      if (spawnErr || childExited || child?.exitCode != null || child?.signalCode != null) {
        continue;
      }
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          wakeSleep = null;
          resolve();
        }, 120);
        wakeSleep = () => {
          clearTimeout(timer);
          wakeSleep = null;
          resolve();
        };
      });
    }
    const targetDesc = lastPort ? `127.0.0.1:${lastPort}` : `DevToolsActivePort in ${profileDir}`;
    throw new Error(`Timed out waiting for Google Chrome CDP (${targetDesc})`);
  } finally {
    wakeSleep = null;
    detachChildListener(child, 'exit', onExit);
    detachChildListener(child, 'error', onError);
  }
}

export function createBrowserDriver({
  getConfig,
  getState,
  onLog = () => {},
  searchPaths,
  loadPlaywright,
  chromeInfo,
  detectWorkArea,
  spawnChrome,
}) {
  const resolvedChromeInfo = chromeInfo !== undefined ? chromeInfo : findGoogleChrome();
  const resolveWorkArea = typeof detectWorkArea === 'function' ? detectWorkArea : detectScreenWorkArea;
  const runSpawnChrome = typeof spawnChrome === 'function' ? spawnChrome : defaultSpawnChrome;

  let browserA = null;
  let ctxA = null;
  let pageA = null;
  let childA = null;
  let profileDirA = null;
  let browserB = null;
  let ctxB = null;
  let pageB = null;
  let childB = null;
  let profileDirB = null;
  let dockChild = null;
  let dockProfileDir = null;
  let cachedWorkArea = null;

  let activeConfig = null;
  let sessionEpoch = 0;
  let closeEpoch = 0;
  let dockEpoch = 0;
  let toastEpoch = 0;
  let inFlightLaunch = null;
  let lastToastSeen = false;
  let lastToastText = null;
  let lastIncidentId = null;
  let pendingToastPromise = null;

  function log(level, message) {
    try {
      onLog({ timestamp: Date.now(), level, message });
    } catch {
      // Never break driver operations if log listener fails.
    }
  }

  function getLayout({ refresh = false } = {}) {
    if (typeof detectWorkArea === 'function') {
      return computeSingleScreenLayout(resolveWorkArea());
    }
    if (refresh || !cachedWorkArea) {
      cachedWorkArea = resolveWorkArea();
    }
    return computeSingleScreenLayout(cachedWorkArea);
  }

  async function resolveNormalizedConfig() {
    const raw = (await Promise.resolve(getConfig())) || {};
    return {
      baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.trim().replace(/\/+$/, '') : '',
      adminEmail: typeof raw.adminEmail === 'string' ? raw.adminEmail.trim() : '',
      adminPassword: typeof raw.adminPassword === 'string' ? raw.adminPassword : '',
      studentEmail: typeof raw.studentEmail === 'string' ? raw.studentEmail.trim() : '',
      studentPassword: typeof raw.studentPassword === 'string' ? raw.studentPassword : '',
    };
  }

  async function resolvePlaywright() {
    if (typeof loadPlaywright === 'function') {
      const injected = await loadPlaywright();
      if (injected?.chromium) return injected;
    } else {
      const found = findPlaywrightModule(searchPaths);
      if (found) {
        const mod = await import(pathToFileURL(found).href);
        const pw = mod?.chromium ? mod : mod?.default;
        if (pw?.chromium) return pw;
      }
    }
    throw new Error(
      'Playwright not found. Install playwright or set PLAYWRIGHT_PATH; you can still run the demo manually using the deep links.',
    );
  }

  function getDriverStatus() {
    const playwrightPath = findPlaywrightModule(searchPaths);
    const available = Boolean(playwrightPath || typeof loadPlaywright === 'function');
    const windowAOpen = isPageOpen(pageA);
    const windowBOpen = isPageOpen(pageB);
    return {
      available,
      playwrightPath,
      browserName: resolvedChromeInfo ? 'Google Chrome' : 'Chromium',
      launched: windowAOpen || windowBOpen,
      windowAOpen,
      windowBOpen,
      dockOpen: isChildAlive(dockChild),
      layout: getLayout(),
      lastToastSeen,
      lastToastText,
      lastIncidentId,
    };
  }

  function clearIncidentTracking() {
    toastEpoch += 1;
    pendingToastPromise = null;
    lastToastSeen = false;
    lastToastText = null;
    lastIncidentId = null;
  }

  async function teardownSlot({ page, ctx, browser, child, profileDir }) {
    if (child) {
      await sendBestEffortCdpBrowserClose(browser);
      await safeCloseResource(browser);
      killChildBestEffort(child);
      await removeDirWithRetry(profileDir);
      return;
    }
    await safeCloseResource(page);
    await safeCloseResource(ctx);
    await safeCloseResource(browser);
    await removeDirWithRetry(profileDir);
  }

  async function closeWindowsInternal() {
    sessionEpoch += 1;
    const targets = [
      { page: pageA, ctx: ctxA, browser: browserA, child: childA, profileDir: profileDirA },
      { page: pageB, ctx: ctxB, browser: browserB, child: childB, profileDir: profileDirB },
    ];
    pageA = null;
    ctxA = null;
    browserA = null;
    childA = null;
    profileDirA = null;
    pageB = null;
    ctxB = null;
    browserB = null;
    childB = null;
    profileDirB = null;
    activeConfig = null;
    clearIncidentTracking();

    await Promise.all(targets.map(teardownSlot));
    return getDriverStatus();
  }

  async function closeDockWindowInternal() {
    const child = dockChild;
    const profileDir = dockProfileDir;
    dockChild = null;
    dockProfileDir = null;
    killChildBestEffort(child);
    await removeDirWithRetry(profileDir);
    return {
      ok: true,
      dockOpen: false,
      layout: getLayout(),
    };
  }

  async function closeDockWindow() {
    dockEpoch += 1;
    return closeDockWindowInternal();
  }

  async function closeWindows({ includeDock = true } = {}) {
    closeEpoch += 1;
    inFlightLaunch = null;
    if (includeDock) {
      await closeDockWindow();
    }
    return closeWindowsInternal();
  }

  async function openDockWindow(cockpitUrl) {
    const match = typeof cockpitUrl === 'string' ? DOCK_URL_RE.exec(cockpitUrl) : null;
    if (!match) {
      throw new Error('Invalid dock URL: expected http://127.0.0.1:<port>/?dock=1');
    }
    // Capture port directly from DOCK_URL_RE because WHATWG new URL() strips default :80 to "".
    const portNum = Number(match[1]);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Invalid dock URL port');
    }

    const layout = getLayout({ refresh: true });
    if (!resolvedChromeInfo) {
      return {
        ok: false,
        dockOpen: false,
        layout,
        message: 'Google Chrome not found; open the dock view in a browser manually.',
      };
    }

    const epoch = (dockEpoch += 1);
    await closeDockWindowInternal();
    if (dockEpoch !== epoch) {
      return {
        ok: false,
        dockOpen: isChildAlive(dockChild),
        layout,
        message: 'Dock launch superseded by another dock operation.',
      };
    }

    const rect = layout.dock;
    const isWslChrome = resolvedChromeInfo.kind === 'wsl-windows-chrome';
    const { linuxDir, winDir } = isWslChrome
      ? createTempProfileDir('campus-cockpit-dock-')
      : (() => {
          const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-cockpit-dock-'));
          return { linuxDir: dir, winDir: dir };
        })();

    const args = [
      `--app=${cockpitUrl}`,
      `--user-data-dir=${winDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      `--window-position=${rect.x},${rect.y}`,
      `--window-size=${rect.width},${rect.height}`,
    ];
    const spawnOpts = isWslChrome ? { cwd: '/mnt/c', stdio: 'ignore' } : { stdio: 'ignore' };

    let child;
    try {
      child = runSpawnChrome(resolvedChromeInfo.path, args, spawnOpts);
    } catch (err) {
      await removeDirWithRetry(linuxDir);
      throw err;
    }

    dockChild = child;
    dockProfileDir = linuxDir;
    const cleanupDockChild = () => {
      if (dockChild === child) {
        dockChild = null;
        const dirToClean = dockProfileDir;
        dockProfileDir = null;
        void removeDirWithRetry(dirToClean);
      }
    };
    child?.once?.('exit', cleanupDockChild);
    child?.once?.('error', cleanupDockChild);
    if (child?.exitCode != null || child?.signalCode != null) {
      cleanupDockChild();
    }

    log('info', 'Launched frameless Chrome Dock launcher');
    return {
      ok: true,
      dockOpen: true,
      layout,
    };
  }

  async function loginAt(page, baseUrl, email, password) {
    await page.goto(`${baseUrl}/login`);
    await page.getByLabel('University email').fill(email);
    await page.getByRole('textbox', { name: 'Password' }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => !(u instanceof URL ? u.pathname : String(u)).includes('login'));
  }

  async function launchSide({ side, rect, pw, maskPairs, launchEpoch, assertLaunchActive }) {
    let localBrowser = null;
    let localCtx = null;
    let localPage = null;
    let localChild = null;
    let localProfileDir = null;

    try {
      const posArg = `--window-position=${rect.x},${rect.y}`;
      const sizeArg = `--window-size=${rect.width},${rect.height}`;

      if (resolvedChromeInfo?.kind === 'wsl-windows-chrome') {
        assertLaunchActive(launchEpoch);
        const { linuxDir, winDir } = createTempProfileDir(`campus-cockpit-${side.toLowerCase()}-`);
        localProfileDir = linuxDir;

        // Bug fixed: picking a port from Linux WSL2 conflicted with Windows Winsock (0x2740). Fix: pass --remote-debugging-port=0 so Windows Chrome picks its own free port and writes it to DevToolsActivePort.
        const args = [
          '--remote-debugging-port=0',
          `--user-data-dir=${winDir}`,
          '--no-first-run',
          '--no-default-browser-check',
          '--disable-background-timer-throttling',
          posArg,
          sizeArg,
          'about:blank',
        ];
        localChild = runSpawnChrome(resolvedChromeInfo.path, args, {
          cwd: '/mnt/c',
          stdio: 'ignore',
        });
        assertLaunchActive(launchEpoch);

        const { port } = await waitForCdpReady({
          profileDir: localProfileDir,
          child: localChild,
          assertActive: () => assertLaunchActive(launchEpoch),
          timeoutMs: 10000,
        });
        assertLaunchActive(launchEpoch);

        if (typeof pw.chromium?.connectOverCDP !== 'function') {
          throw new Error('Playwright chromium.connectOverCDP is unavailable');
        }
        localBrowser = await pw.chromium.connectOverCDP(`http://127.0.0.1:${port}`);
        assertLaunchActive(launchEpoch);

        const existingContexts = typeof localBrowser.contexts === 'function' ? localBrowser.contexts() : [];
        localCtx =
          existingContexts[0] ||
          (await localBrowser.newContext({
            viewport: null,
            timezoneId: CAMPUS_TZ,
            locale: 'en-GB',
          }));
        assertLaunchActive(launchEpoch);

        await localCtx.addInitScript(installEmailMasker, { pairs: maskPairs });
        assertLaunchActive(launchEpoch);

        const existingPages = typeof localCtx.pages === 'function' ? localCtx.pages() : [];
        localPage = existingPages[0] || (await localCtx.newPage());
        assertLaunchActive(launchEpoch);
      } else {
        const launchOpts = {
          headless: false,
          args: [posArg, sizeArg],
        };
        if (resolvedChromeInfo?.kind === 'native-chrome') {
          launchOpts.executablePath = resolvedChromeInfo.path;
          launchOpts.viewport = null;
        }

        localBrowser = await pw.chromium.launch(launchOpts);
        assertLaunchActive(launchEpoch);

        localCtx = await localBrowser.newContext({
          viewport: null,
          timezoneId: CAMPUS_TZ,
          locale: 'en-GB',
        });
        assertLaunchActive(launchEpoch);

        await localCtx.addInitScript(installEmailMasker, { pairs: maskPairs });
        assertLaunchActive(launchEpoch);

        localPage = await localCtx.newPage();
        assertLaunchActive(launchEpoch);
      }

      localPage.setDefaultTimeout?.(20_000);
      localPage.on?.('close', () => {
        log('info', `Window ${side} was closed`);
      });

      return {
        browser: localBrowser,
        ctx: localCtx,
        page: localPage,
        child: localChild,
        profileDir: localProfileDir,
      };
    } catch (err) {
      await teardownSlot({
        page: localPage,
        ctx: localCtx,
        browser: localBrowser,
        child: localChild,
        profileDir: localProfileDir,
      });
      throw err;
    }
  }

  async function performLaunch() {
    // Capture closeEpoch before any await so an early closeWindows() aborts even if resolvePlaywright() was still pending.
    const startCloseEpoch = closeEpoch;
    const assertLaunchActive = (launchEpoch) => {
      if (closeEpoch !== startCloseEpoch || (launchEpoch !== undefined && sessionEpoch !== launchEpoch)) {
        throw new Error('Browser launch cancelled');
      }
    };

    const pw = await resolvePlaywright();
    assertLaunchActive();
    const cfg = await resolveNormalizedConfig();
    assertLaunchActive();

    if (!cfg.baseUrl) {
      throw new Error('Target BASE_URL is not configured');
    }
    if (!cfg.studentEmail || !cfg.studentPassword || !cfg.adminEmail || !cfg.adminPassword) {
      throw new Error('Both student and admin credentials are required to launch Windows A & B');
    }

    await closeWindowsInternal();
    assertLaunchActive();
    const launchEpoch = sessionEpoch;
    activeConfig = cfg;

    const layout = getLayout({ refresh: true });
    const maskPairs = [
      [cfg.studentEmail, 'student@demo'],
      [cfg.adminEmail, 'admin@demo'],
    ];

    let launchedA = null;
    let launchedB = null;

    try {
      const browserLabel = resolvedChromeInfo ? 'Google Chrome' : 'Chromium';
      log('info', `Launching Window A (Student) and Window B (Admin) in ${browserLabel}`);

      launchedA = await launchSide({
        side: 'A',
        rect: layout.windowA,
        pw,
        maskPairs,
        launchEpoch,
        assertLaunchActive,
      });
      assertLaunchActive(launchEpoch);
      browserA = launchedA.browser;
      ctxA = launchedA.ctx;
      pageA = launchedA.page;
      childA = launchedA.child;
      profileDirA = launchedA.profileDir;
      browserA.on?.('disconnected', () => {
        if (browserA === launchedA.browser) {
          pageA = null;
          ctxA = null;
          browserA = null;
          childA = null;
          const dirToClean = profileDirA;
          profileDirA = null;
          void removeDirWithRetry(dirToClean);
        }
      });

      await loginAt(pageA, cfg.baseUrl, cfg.studentEmail, cfg.studentPassword);
      assertLaunchActive(launchEpoch);
      // Register after login redirect so we wait for /reservations' live SSE stream, not /catalog's aborted one.
      const ssePromise =
        typeof pageA.waitForResponse === 'function'
          ? pageA
              .waitForResponse((r) => r.url().includes('/api/v1/live/stream'), { timeout: 10_000 })
              .catch(() => null)
          : Promise.resolve(null);
      await pageA.goto(`${cfg.baseUrl}/reservations`);
      assertLaunchActive(launchEpoch);
      await safeClickIfVisible(pageA.getByText(/^Active \(/).first(), 4000);
      await awaitWithTimeout(ssePromise, 10_000);
      assertLaunchActive(launchEpoch);
      log('info', 'Window A signed in and opened My reservations');

      launchedB = await launchSide({
        side: 'B',
        rect: layout.windowB,
        pw,
        maskPairs,
        launchEpoch,
        assertLaunchActive,
      });
      assertLaunchActive(launchEpoch);
      browserB = launchedB.browser;
      ctxB = launchedB.ctx;
      pageB = launchedB.page;
      childB = launchedB.child;
      profileDirB = launchedB.profileDir;
      browserB.on?.('disconnected', () => {
        if (browserB === launchedB.browser) {
          pageB = null;
          ctxB = null;
          browserB = null;
          childB = null;
          const dirToClean = profileDirB;
          profileDirB = null;
          void removeDirWithRetry(dirToClean);
        }
      });

      await loginAt(pageB, cfg.baseUrl, cfg.adminEmail, cfg.adminPassword);
      assertLaunchActive(launchEpoch);
      await pageB.goto(`${cfg.baseUrl}/admin/reservations`);
      assertLaunchActive(launchEpoch);
      await safeClickIfVisible(pageB.getByText(/^Out now/).first(), 4000);
      assertLaunchActive(launchEpoch);
      log('info', 'Window B signed in and opened Reservations desk');

      return getDriverStatus();
    } catch (err) {
      if (closeEpoch === startCloseEpoch && sessionEpoch === launchEpoch) {
        await closeWindowsInternal();
      } else {
        if (launchedA && (browserA === launchedA.browser || pageA === launchedA.page)) {
          pageA = null;
          ctxA = null;
          browserA = null;
          childA = null;
          profileDirA = null;
        }
        if (launchedB && (browserB === launchedB.browser || pageB === launchedB.page)) {
          pageB = null;
          ctxB = null;
          browserB = null;
          childB = null;
          profileDirB = null;
        }
        await Promise.all([
          launchedA ? teardownSlot(launchedA) : Promise.resolve(),
          launchedB ? teardownSlot(launchedB) : Promise.resolve(),
        ]);
      }
      const safeMsg = scrubSecrets(err?.message || 'Failed to launch browser windows', cfg);
      log('error', safeMsg);
      throw new Error(safeMsg);
    }
  }

  // Single-flight guard so concurrent double-clicks share one launch instead of tearing each other down.
  function launchWindows() {
    if (inFlightLaunch) {
      return inFlightLaunch;
    }
    const promise = performLaunch().finally(() => {
      if (inFlightLaunch === promise) {
        inFlightLaunch = null;
      }
    });
    inFlightLaunch = promise;
    return promise;
  }

  async function resolveBaseUrl() {
    if (activeConfig?.baseUrl) return activeConfig.baseUrl;
    const cfg = await resolveNormalizedConfig();
    return cfg.baseUrl;
  }

  async function resolveIncidentIdFromState() {
    if (typeof getState !== 'function') return null;
    try {
      const st = await Promise.resolve(getState());
      if (!st || typeof st !== 'object') return null;
      const found = st.detectedStepProgress?.incidentId ?? st.openIncidents?.[0]?.id ?? null;
      if (found !== null && found !== undefined) {
        lastIncidentId = String(found);
        return lastIncidentId;
      }
      if (
        st.detectedStepProgress?.incidentId == null &&
        (!st.openIncidents || st.openIncidents.length === 0)
      ) {
        lastIncidentId = null;
      }
    } catch {
      // Ignore state lookup error here; caller handles null cleanly.
    }
    return null;
  }

  async function resolveActiveIncidentId() {
    const fromState = await resolveIncidentIdFromState();
    return fromState ?? lastIncidentId;
  }

  // Pre-checks Unit 1's active booking before navigating/waiting 20s on Reservations desk,
  // and picks the Overdue tab when booking A ran past its scheduled end time.
  async function resolveUnit1DeskTab() {
    let st = null;
    if (typeof getState === 'function') {
      try {
        st = await getState();
      } catch {
        st = null;
      }
    }
    if (!st || typeof st !== 'object') {
      return { ok: true, tabPattern: /^Out now/ };
    }

    const hasBookingA =
      st.detectedStepProgress != null &&
      Object.prototype.hasOwnProperty.call(st.detectedStepProgress, 'bookingA');
    const hasStudentBookings = Array.isArray(st.studentBookings);
    // Minimal test stubs that only mock incidentId/openIncidents omit booking fields;
    // treat them like null so existing driver tests keep proceeding to Out now.
    if (!hasBookingA && !hasStudentBookings) {
      return { ok: true, tabPattern: /^Out now/ };
    }

    const unit1Id = Array.isArray(st.units) ? st.units[0]?.id ?? null : null;
    const isUnit1Booking = (b) => {
      if (!b || typeof b !== 'object') return false;
      if (unit1Id != null && b.assetId != null) return b.assetId === unit1Id;
      if (typeof b.unitLabel === 'string') return b.unitLabel === 'Unit 1';
      if (typeof b.assetName === 'string') return b.assetName === UNIT_1_NAME;
      return true;
    };

    const bookings = hasStudentBookings ? st.studentBookings : [];
    const unit1Bookings = bookings.filter(isUnit1Booking);
    const bookingA = st.detectedStepProgress?.bookingA ?? unit1Bookings[0] ?? null;

    const activeOutBooking =
      (bookingA && (bookingA.status === 'CHECKED_OUT' || bookingA.status === 'OVERDUE') ? bookingA : null) ||
      unit1Bookings.find((b) => b.status === 'CHECKED_OUT' || b.status === 'OVERDUE') ||
      null;

    if (!activeOutBooking) {
      if (bookingA?.status === 'CONFIRMED') {
        return {
          ok: false,
          message:
            'Booking A #' +
            bookingA.id +
            ' is still CONFIRMED (not checked out yet). Wait for the check-out window or click Check out now.',
        };
      }
      return {
        ok: false,
        message: 'No checked-out booking on Unit 1 yet — click Prepare demo first (and wait until Ready for demo).',
      };
    }

    return {
      ok: true,
      tabPattern: activeOutBooking.status === 'OVERDUE' ? /^Overdue/ : /^Out now/,
    };
  }

  async function openReportDamageDialog(baseUrl) {
    const deskCheck = await resolveUnit1DeskTab();
    if (!deskCheck.ok) return deskCheck;
    await pageB.bringToFront();
    await pageB.goto(`${baseUrl}/admin/reservations`);
    await pageB.getByText(deskCheck.tabPattern).first().click();
    await pageB
      .getByRole('button', { name: new RegExp(`Report damage for ${UNIT_1_NAME}`, 'i') })
      .first()
      .click();
    await pageB.getByRole('dialog').waitFor({ state: 'visible' });
    return { ok: true };
  }

  function startToastWatcher() {
    toastEpoch += 1;
    if (!isPageOpen(pageA)) {
      pendingToastPromise = null;
      return;
    }
    const epoch = toastEpoch;
    const toastLocator = pageA.locator('.mantine-Notification-root', { hasText: TOAST_RE }).first();
    // Register the Window A watcher BEFORE clicking Report in Window B because the toast auto-closes after 8s.
    pendingToastPromise = toastLocator
      .waitFor({ timeout: 25_000 })
      .then(async () => {
        if (epoch !== toastEpoch) return false;
        lastToastSeen = true;
        const txt =
          typeof toastLocator.textContent === 'function'
            ? await toastLocator.textContent({ timeout: 1000 }).catch(() => null)
            : null;
        if (epoch === toastEpoch) {
          lastToastText = typeof txt === 'string' && txt.trim() ? txt.trim() : 'Reservation Reassigned';
          log('info', 'Live reassignment toast appeared in Window A');
        }
        return true;
      })
      .catch(() => false);
  }

  async function driveStep(stepNum) {
    if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > 12) {
      return { ok: false, message: `Invalid demo step ${stepNum}: expected an integer from 1 to 12.` };
    }

    const stepMeta = DEMO_STEPS.find((s) => s.num === stepNum);
    const requiredWindow = stepMeta?.window ?? 'NONE';

    if (requiredWindow === 'A' && !isPageOpen(pageA)) {
      return { ok: false, message: 'Window A is not open — click Launch Windows A & B to reopen.' };
    }
    if (requiredWindow === 'B' && !isPageOpen(pageB)) {
      return { ok: false, message: 'Window B is not open — click Launch Windows A & B to reopen.' };
    }

    if (stepNum === 4) {
      return { ok: true, message: 'Observer event runs after commit — proceed to Step 5.' };
    }

    try {
      const baseUrl = await resolveBaseUrl();

      if (stepNum === 1) {
        await pageA.bringToFront();
        if (!isOnPath(pageA, '/reservations')) {
          await pageA.goto(`${baseUrl}/reservations`);
        }
        await safeClickIfVisible(pageA.getByText(/^Active \(/).first(), 2500);
        return { ok: true, message: 'Window A focused on My reservations (Active).' };
      }

      if (stepNum === 2) {
        const opened = await openReportDamageDialog(baseUrl);
        if (!opened.ok) return opened;
        return { ok: true, message: 'Opened Report a problem dialog for Unit 1 in Window B.' };
      }

      if (stepNum === 3) {
        await pageB.bringToFront();
        const dialog = pageB.getByRole('dialog');
        const hasReportForm = await dialog
          .getByLabel('What is wrong?')
          .isVisible()
          .catch(() => false);
        if (!hasReportForm) {
          const opened = await openReportDamageDialog(baseUrl);
          if (!opened.ok) return opened;
        }

        await dialog.getByLabel('What is wrong?').fill('Display cracked');
        await dialog.getByLabel('How bad is it?').click();
        await pageB.getByRole('option', { name: /^High/ }).first().click();

        // PhotoPicker mounts two hidden file inputs (Take photo, Choose file); .last() selects Choose file.
        await dialog
          .locator('input[type="file"]')
          .last()
          .setInputFiles({
            name: 'cracked-display.png',
            mimeType: 'image/png',
            buffer: buildSampleDamagePng(),
          });

        lastToastSeen = false;
        lastToastText = null;
        startToastWatcher();

        await dialog.getByRole('button', { name: 'Report', exact: true }).click();

        const noticeLocator = pageB.getByText(/Incident #(\d+) reported/i).first();
        const appeared = await noticeLocator
          .waitFor({ timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
        const noticeText =
          appeared && typeof noticeLocator.textContent === 'function'
            ? await noticeLocator.textContent({ timeout: 1000 }).catch(() => '')
            : '';
        const match = /Incident #(\d+)/i.exec(noticeText || '');
        if (match) {
          lastIncidentId = match[1];
        } else {
          await resolveIncidentIdFromState();
        }

        return {
          ok: true,
          incidentId: lastIncidentId,
          message: lastIncidentId
            ? `Incident #${lastIncidentId} reported on Unit 1.`
            : 'Incident reported on Unit 1.',
        };
      }

      if (stepNum === 5) {
        await pageA.bringToFront();
        if (pendingToastPromise && !lastToastSeen) {
          await awaitWithTimeout(pendingToastPromise, 6000);
        }
        if (!lastToastSeen) {
          const toastLocator = pageA.locator('.mantine-Notification-root', { hasText: TOAST_RE }).first();
          const visibleNow = await toastLocator.isVisible().catch(() => false);
          if (visibleNow) {
            lastToastSeen = true;
            const txt =
              typeof toastLocator.textContent === 'function'
                ? await toastLocator.textContent({ timeout: 1000 }).catch(() => null)
                : null;
            lastToastText = typeof txt === 'string' && txt.trim() ? txt.trim() : 'Reservation Reassigned';
          }
        }
        return {
          ok: true,
          toastSeen: lastToastSeen,
          message: lastToastSeen
            ? 'Live reassignment toast appeared in Window A!'
            : 'Toast window passed or missed — check My reservations in Step 6 (or e-mail inbox).',
        };
      }

      if (stepNum === 6) {
        await pageA.bringToFront();
        if (!isOnPath(pageA, '/reservations')) {
          await pageA.goto(`${baseUrl}/reservations`);
        }
        await safeClickIfVisible(pageA.getByText(/^Active \(/).first(), 2500);

        const movedBadge = pageA.getByText(/Moved from/i).first();
        const movedAlreadyVisible = await movedBadge
          .waitFor({ state: 'visible', timeout: 2000 })
          .then(() => true)
          .catch(() => false);
        if (!movedAlreadyVisible) {
          if (typeof pageA.reload === 'function') {
            await pageA.reload();
          } else {
            await pageA.goto(`${baseUrl}/reservations`);
          }
          await safeClickIfVisible(pageA.getByText(/^Active \(/).first(), 2500);
        }
        return { ok: true, message: 'Window A showing updated booking in My reservations.' };
      }

      if (stepNum === 7) {
        await pageB.bringToFront();
        const id = await resolveActiveIncidentId();
        if (id) {
          await pageB.goto(`${baseUrl}/incidents/${id}`);
          return { ok: true, incidentId: id, message: `Opened Incident #${id} details in Window B.` };
        }
        await pageB.goto(`${baseUrl}/admin/incidents`);
        return {
          ok: true,
          incidentId: null,
          message: 'Opened Incident queue in Window B (no open incident ID detected).',
        };
      }

      if (stepNum === 8) {
        const deskCheck = await resolveUnit1DeskTab();
        if (!deskCheck.ok) return deskCheck;
        await pageB.bringToFront();
        await pageB.goto(`${baseUrl}/admin/reservations`);
        await pageB.getByText(deskCheck.tabPattern).first().click();
        await pageB
          .getByRole('button', { name: new RegExp(`Return ${UNIT_1_NAME}`, 'i') })
          .first()
          .click();
        await pageB
          .getByText(/Reservation #\d+ returned/i)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        return { ok: true, message: 'Returned Unit 1 at Reservations desk in Window B.' };
      }

      if (stepNum === 9) {
        await pageB.bringToFront();
        await pageB.goto(`${baseUrl}/admin/reassignments`);
        return { ok: true, message: 'Opened Reassignment log in Window B.' };
      }

      if (stepNum === 10) {
        await pageB.bringToFront();
        await pageB.goto(`${baseUrl}/admin/reliability`);
        return { ok: true, message: 'Opened Equipment health in Window B.' };
      }

      if (stepNum === 11) {
        await pageB.bringToFront();
        const id = await resolveActiveIncidentId();
        if (!id) {
          return { ok: false, message: 'No incident ID found to resolve — report or select an incident first.' };
        }
        await pageB.goto(`${baseUrl}/incidents/${id}`);
        await pageB.getByRole('button', { name: /^Resolve$/i }).first().click();
        const dialog = pageB.getByRole('dialog');
        await dialog.waitFor({ state: 'visible' });
        await dialog.getByLabel(/What was done/i).fill('Replaced the display');
        await dialog.getByRole('button', { name: /^Resolve$/i }).first().click();
        await pageB
          .getByText(/incident was resolved/i)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        return { ok: true, incidentId: id, message: `Resolved Incident #${id} ("Replaced the display").` };
      }

      // Step 12
      await pageA.bringToFront();
      if (!isOnPath(pageA, '/reservations')) {
        await pageA.goto(`${baseUrl}/reservations`);
      }
      return { ok: true, message: 'Window A focused on My reservations for resolution notification.' };
    } catch (err) {
      const safeMsg = scrubSecrets(err?.message || `Step ${stepNum} failed`, activeConfig);
      log('warn', `Step ${stepNum} driver action failed: ${safeMsg}`);
      return { ok: false, message: safeMsg };
    }
  }

  async function driveVariant(kind) {
    if (kind === 'simulator') {
      if (!isPageOpen(pageB)) {
        return { ok: false, message: 'Window B is not open — click Launch Windows A & B to reopen.' };
      }
      try {
        const baseUrl = await resolveBaseUrl();
        await pageB.bringToFront();
        await pageB.goto(`${baseUrl}/admin/maintenance-simulator`);
        return { ok: true, message: 'Opened Maintenance simulator in Window B.' };
      } catch (err) {
        const safeMsg = scrubSecrets(err?.message || 'Simulator navigation failed', activeConfig);
        return { ok: false, message: safeMsg };
      }
    }

    if (kind === 'student-report') {
      if (!isPageOpen(pageA)) {
        return { ok: false, message: 'Window A is not open — click Launch Windows A & B to reopen.' };
      }
      try {
        const baseUrl = await resolveBaseUrl();
        await pageA.bringToFront();
        await pageA.goto(`${baseUrl}/reservations`);
        await safeClickIfVisible(pageA.getByText(/^Active \(/).first(), 4000);

        // reservationColumns.tsx renders Report as <Button component={Link} aria-label="Report a problem with ...">
        const reportLink = pageA
          .getByRole('link', { name: new RegExp(`Report.*${UNIT_1_NAME}`, 'i') })
          .first();
        const clickedLink = await safeClickIfVisible(reportLink, 4000);
        if (!clickedLink) {
          await pageA
            .getByRole('button', { name: new RegExp(`Report.*${UNIT_1_NAME}`, 'i') })
            .first()
            .click();
        }
        await pageA.getByRole('dialog').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
        return { ok: true, message: 'Opened student Report a problem modal for Unit 1 in Window A.' };
      } catch (err) {
        const safeMsg = scrubSecrets(err?.message || 'Student report variant failed', activeConfig);
        return { ok: false, message: safeMsg };
      }
    }

    return { ok: false, message: `Unknown driver variant: ${kind}` };
  }

  return {
    getDriverStatus,
    launchWindows,
    openDockWindow,
    closeDockWindow,
    driveStep,
    driveVariant,
    closeWindows,
    clearIncidentTracking,
  };
}
