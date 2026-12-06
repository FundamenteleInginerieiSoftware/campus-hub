// Campus Hub live API controller for the Interactive Demo Presenter Cockpit.
// Mirrors infra/scripts/demo-prep.sh and infra/scripts/demo-data.sh in Node memory so tokens,
// passwords, and raw emails never leave the server process or appear in logs / HTTP responses.

import {
  campusIsoToUtcMs,
  checkoutWindowFor,
  chooseDefaultSlots,
  formatSlot,
  toCampusParts,
} from './time.mjs';
import { maskEmail, sanitizeConfigForUi } from './config.mjs';
import { DEMO_LABELS, DEMO_SERIALS, SEED_CATALOG } from './steps.mjs';

const MAX_TIMEOUT_MS = 30_000;
const MAX_TIMER_MS = 2_147_483_647;
const AUTO_CHECKOUT_BUFFER_MS = 1500;
const ACTIVE_STATUSES = ['CONFIRMED', 'CHECKED_OUT', 'OVERDUE'];
const INCIDENT_STATUSES = ['OPEN', 'IN_REPAIR'];
const MAX_PAGES = 50;
const AUTH_401_COOLDOWN_SEC = 30;
const DEFAULT_429_COOLDOWN_SEC = 60;
const MIN_429_COOLDOWN_SEC = 5;
const MAX_429_COOLDOWN_SEC = 300;

function problemCode(res) {
  return typeof res?.data?.code === 'string' ? res.data.code : '';
}

function parseRetryAfterSeconds(raw) {
  if (typeof raw !== 'string') return DEFAULT_429_COOLDOWN_SEC;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return DEFAULT_429_COOLDOWN_SEC;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_429_COOLDOWN_SEC;
  return Math.max(MIN_429_COOLDOWN_SEC, Math.min(MAX_429_COOLDOWN_SEC, Math.ceil(parsed)));
}

function formatCampusClock(ms) {
  const p = toCampusParts(new Date(ms));
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  const ss = String(p.second).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function problemMessage(res) {
  const code = res?.data?.code;
  const detail = res?.data?.detail || res?.data?.title;
  if (code && detail) return `HTTP ${res.status} (${code}: ${detail})`;
  if (code) return `HTTP ${res.status} (${code})`;
  if (detail) return `HTTP ${res.status} (${detail})`;
  return `HTTP ${res.status}`;
}

function emptyProgress() {
  return {
    incidentId: null,
    unit1Maintenance: false,
    bookingA: null,
    bookingB: null,
    bMovedToUnit2: false,
    aReturned: false,
    incidentResolved: false,
    activeDemoCount: 0,
    bookingAOut: false,
    incidentReported: false,
    bookingBMoved: false,
    bookingAReturned: false,
  };
}

function idleAutoCheckout() {
  return {
    armed: false,
    bookingId: null,
    startIso: null,
    openAtMs: null,
    closeAtMs: null,
    msUntilOpen: null,
    openHhmm: null,
    closeHhmm: null,
  };
}

function sortByStartAsc(a, b) {
  if (a.startTime !== b.startTime) {
    return a.startTime < b.startTime ? -1 : 1;
  }
  return (a.id ?? 0) - (b.id ?? 0);
}

export function createDemoController({
  getConfig,
  onLog = () => {},
  nowFn = () => Date.now(),
  fetchFn = globalThis.fetch,
  autoCheckoutBufferMs = AUTO_CHECKOUT_BUFFER_MS,
}) {
  let authEpoch = 0;
  let activeBaseUrl = '';
  let adminToken = null;
  let studentToken = null;
  let adminTokenKey = '';
  let studentTokenKey = '';
  let adminLoginKey = '';
  let studentLoginKey = '';
  let adminLoginPromise = null;
  let studentLoginPromise = null;
  let adminCooldownUntil = 0;
  let adminCooldownReason = '';
  let adminCooldownKey = '';
  let studentCooldownUntil = 0;
  let studentCooldownReason = '';
  let studentCooldownKey = '';

  let autoCheckoutTimer = null;
  let armedBookingId = null;
  let armedStartIso = null;

  // Remembers the active demo incident ID across Step 11 resolve until resetDemo() or full cleanup.
  let lastDemoIncidentId = null;

  // Blocker reservation IDs created by setupVariantNoSub() so resetDemo() cleans only what we booked.
  const trackedBlockerIds = new Set();

  function log(level, message) {
    try {
      onLog({ timestamp: nowFn(), level, message });
    } catch {
      // Never let a log subscriber break API orchestration.
    }
  }

  function cancelAutoCheckout() {
    if (autoCheckoutTimer !== null) {
      clearTimeout(autoCheckoutTimer);
      autoCheckoutTimer = null;
    }
    armedBookingId = null;
    armedStartIso = null;
  }

  function clearRoleCooldown(role) {
    if (role === 'ADMIN') {
      adminCooldownUntil = 0;
      adminCooldownReason = '';
      adminCooldownKey = '';
    } else {
      studentCooldownUntil = 0;
      studentCooldownReason = '';
      studentCooldownKey = '';
    }
  }

  function setRoleCooldown(role, cfgKey, waitSec, reason) {
    const untilMs = nowFn() + waitSec * 1000;
    if (role === 'ADMIN') {
      adminCooldownUntil = untilMs;
      adminCooldownReason = reason;
      adminCooldownKey = cfgKey;
    } else {
      studentCooldownUntil = untilMs;
      studentCooldownReason = reason;
      studentCooldownKey = cfgKey;
    }
  }

  function invalidateTokens() {
    authEpoch += 1;
    activeBaseUrl = '';
    adminToken = null;
    studentToken = null;
    adminTokenKey = '';
    studentTokenKey = '';
    adminLoginKey = '';
    studentLoginKey = '';
    adminLoginPromise = null;
    studentLoginPromise = null;
    clearRoleCooldown('ADMIN');
    clearRoleCooldown('STUDENT');
    lastDemoIncidentId = null;
    trackedBlockerIds.clear();
    cancelAutoCheckout();
  }

  async function resolveConfig() {
    const raw = (await Promise.resolve(getConfig())) || {};
    return {
      ...raw,
      target: raw.target ?? 'aws',
      baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.trim().replace(/\/+$/, '') : '',
      adminEmail: typeof raw.adminEmail === 'string' ? raw.adminEmail.trim() : '',
      adminPassword: typeof raw.adminPassword === 'string' ? raw.adminPassword : '',
      studentEmail: typeof raw.studentEmail === 'string' ? raw.studentEmail.trim() : '',
      studentPassword: typeof raw.studentPassword === 'string' ? raw.studentPassword : '',
    };
  }

  function syncTokensWithConfig(cfg) {
    const nextAdminKey = `${cfg.baseUrl}|${cfg.adminEmail.toLowerCase()}`;
    const nextStudentKey = `${cfg.baseUrl}|${cfg.studentEmail.toLowerCase()}`;
    const baseUrlChanged = activeBaseUrl !== '' && activeBaseUrl !== cfg.baseUrl;

    if (baseUrlChanged) {
      authEpoch += 1;
      adminToken = null;
      studentToken = null;
      adminTokenKey = '';
      studentTokenKey = '';
      adminLoginKey = '';
      studentLoginKey = '';
      adminLoginPromise = null;
      studentLoginPromise = null;
      clearRoleCooldown('ADMIN');
      clearRoleCooldown('STUDENT');
      lastDemoIncidentId = null;
      trackedBlockerIds.clear();
      cancelAutoCheckout();
    } else {
      if (
        (adminToken && adminTokenKey !== nextAdminKey) ||
        (adminLoginPromise && adminLoginKey !== nextAdminKey) ||
        (adminCooldownUntil > 0 && adminCooldownKey !== nextAdminKey)
      ) {
        authEpoch += 1;
        adminToken = null;
        adminTokenKey = '';
        adminLoginKey = '';
        adminLoginPromise = null;
        clearRoleCooldown('ADMIN');
      }
      if (
        (studentToken && studentTokenKey !== nextStudentKey) ||
        (studentLoginPromise && studentLoginKey !== nextStudentKey) ||
        (studentCooldownUntil > 0 && studentCooldownKey !== nextStudentKey)
      ) {
        authEpoch += 1;
        studentToken = null;
        studentTokenKey = '';
        studentLoginKey = '';
        studentLoginPromise = null;
        clearRoleCooldown('STUDENT');
      }
    }

    if (cfg.baseUrl) {
      activeBaseUrl = cfg.baseUrl;
    }
  }

  function assertAccountConfig(cfg, { needStudent = true } = {}) {
    if (!cfg.baseUrl) {
      throw new Error('Target BASE_URL is not configured');
    }
    if (!cfg.adminEmail || !cfg.adminPassword) {
      throw new Error('Admin credentials are missing');
    }
    if (needStudent) {
      if (!cfg.studentEmail || !cfg.studentPassword) {
        throw new Error('Demo student credentials are missing');
      }
      if (cfg.adminEmail.toLowerCase() === cfg.studentEmail.toLowerCase()) {
        throw new Error('Demo student email must differ from admin email');
      }
    }
  }

  async function sendHttp(baseUrl, path, { method = 'GET', body, token = null } = {}) {
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    let serialized;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serialized = JSON.stringify(body);
    }

    const res = await fetchFn(`${baseUrl}${path}`, {
      method,
      headers,
      ...(serialized !== undefined ? { body: serialized } : {}),
      ...(typeof AbortSignal?.timeout === 'function' ? { signal: AbortSignal.timeout(MAX_TIMEOUT_MS) } : {}),
    });

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    const retryAfter =
      typeof res.headers?.get === 'function'
        ? res.headers.get('retry-after')
        : res.headers?.['retry-after'] ?? res.headers?.['Retry-After'] ?? null;
    return { status: res.status, ok: res.ok, data, text, headers: res.headers, retryAfter };
  }

  async function performLogin(role, cfg, epoch) {
    const isAdmin = role === 'ADMIN';
    const email = isAdmin ? cfg.adminEmail : cfg.studentEmail;
    const password = isAdmin ? cfg.adminPassword : cfg.studentPassword;
    const label = isAdmin ? 'admin' : 'demo student';
    const tokenKey = `${cfg.baseUrl}|${email.toLowerCase()}`;

    // Matei's SecurityConfig ignores Authorization on /api/v1/auth/**, so send no token header.
    const res = await sendHttp(cfg.baseUrl, '/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    if (res.status === 429) {
      const waitSec = parseRetryAfterSeconds(res.retryAfter);
      const retryAt = formatCampusClock(nowFn() + waitSec * 1000);
      const reason = `${label} login rate-limited (HTTP 429): retry allowed at ${retryAt} (in ${waitSec}s)`;
      if (epoch === authEpoch) {
        setRoleCooldown(role, tokenKey, waitSec, reason);
        log('warn', reason);
      }
      throw new Error(reason);
    }
    if (res.status === 401) {
      // Pause automatic UI-poller retries for 30s so a fresh DB or typoed password cannot trip #388's 10/min IP limit.
      const waitSec = AUTH_401_COOLDOWN_SEC;
      const retryAt = formatCampusClock(nowFn() + waitSec * 1000);
      const reason = `${label} login failed: ${problemMessage(res)} (retry allowed at ${retryAt}, ${waitSec}s cooldown)`;
      if (epoch === authEpoch) {
        setRoleCooldown(role, tokenKey, waitSec, reason);
        log('warn', reason);
      }
      throw new Error(reason);
    }
    if (!res.ok) {
      throw new Error(`${label} login failed: ${problemMessage(res)}`);
    }
    if (res.data?.user?.role !== role) {
      throw new Error(`${maskEmail(email)} does not have role ${role}`);
    }
    const token = res.data?.accessToken;
    if (typeof token !== 'string' || token.length === 0) {
      throw new Error(`${label} login returned no accessToken`);
    }

    // Only commit the token if no invalidation or target switch occurred while login was in flight.
    if (epoch === authEpoch) {
      clearRoleCooldown(role);
      if (isAdmin) {
        adminToken = token;
        adminTokenKey = tokenKey;
      } else {
        studentToken = token;
        studentTokenKey = tokenKey;
      }
      log('info', `Logged in as ${label} (${maskEmail(email)})`);
    }
    return token;
  }

  // Single-flight token cache: concurrent callers share one login HTTP request so we never trip #388 rate limits.
  async function ensureToken(role, cfg) {
    syncTokensWithConfig(cfg);
    const nowMs = nowFn();
    if (role === 'ADMIN') {
      if (adminToken) return adminToken;
      if (nowMs < adminCooldownUntil) {
        throw new Error(adminCooldownReason);
      }
      if (!adminLoginPromise) {
        const epoch = authEpoch;
        adminLoginKey = `${cfg.baseUrl}|${cfg.adminEmail.toLowerCase()}`;
        const promise = performLogin('ADMIN', cfg, epoch).finally(() => {
          if (adminLoginPromise === promise) {
            adminLoginPromise = null;
            adminLoginKey = '';
          }
        });
        adminLoginPromise = promise;
      }
      return adminLoginPromise;
    }

    if (studentToken) return studentToken;
    if (nowMs < studentCooldownUntil) {
      throw new Error(studentCooldownReason);
    }
    if (!studentLoginPromise) {
      const epoch = authEpoch;
      studentLoginKey = `${cfg.baseUrl}|${cfg.studentEmail.toLowerCase()}`;
      const promise = performLogin('STUDENT', cfg, epoch).finally(() => {
        if (studentLoginPromise === promise) {
          studentLoginPromise = null;
          studentLoginKey = '';
        }
      });
      studentLoginPromise = promise;
    }
    return studentLoginPromise;
  }

  async function ensureBothTokens(cfg) {
    assertAccountConfig(cfg, { needStudent: true });
    await Promise.all([ensureToken('ADMIN', cfg), ensureToken('STUDENT', cfg)]);
  }

  // On any 401 from an authenticated data endpoint, clear only that role's stale token, re-login once, and retry once.
  async function apiRequest(role, path, { method = 'GET', body, cfg } = {}) {
    const usedToken = await ensureToken(role, cfg);
    let res = await sendHttp(cfg.baseUrl, path, { method, body, token: usedToken });
    if (res.status === 401) {
      if (role === 'ADMIN' && adminToken === usedToken) {
        adminToken = null;
        adminTokenKey = '';
      } else if (role === 'STUDENT' && studentToken === usedToken) {
        studentToken = null;
        studentTokenKey = '';
      }
      log('warn', `HTTP 401 on ${method} ${path} (${role.toLowerCase()}); refreshing token once`);
      const freshToken = await ensureToken(role, cfg);
      res = await sendHttp(cfg.baseUrl, path, { method, body, token: freshToken });
    }
    return res;
  }

  async function checkHealth(cfg) {
    if (!cfg.baseUrl) {
      return { ok: false, status: 'UNCONFIGURED', detail: 'Target BASE_URL is not configured' };
    }
    try {
      const res = await sendHttp(cfg.baseUrl, '/actuator/health', { method: 'GET' });
      const st = typeof res.data?.status === 'string' ? res.data.status : '';
      if (res.ok && st === 'UP') {
        return { ok: true, status: 'UP' };
      }
      return {
        ok: false,
        status: st || `HTTP_${res.status}`,
        detail: `Health answered HTTP ${res.status} (${st || 'no status'})`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'UNREACHABLE',
        detail: `Cannot reach server: ${err?.message || 'network error'}`,
      };
    }
  }

  async function requireHealthUp(cfg) {
    const health = await checkHealth(cfg);
    if (!health.ok) {
      throw new Error(health.detail || 'Application health check is not UP');
    }
    return health;
  }

  // Look up the 5 demo oscilloscopes by serial number as ADMIN so RETIRED units are still visible.
  async function findDemoUnits(cfg) {
    await ensureToken('ADMIN', cfg);
    return Promise.all(
      DEMO_SERIALS.map(async (serial, index) => {
        const res = await apiRequest(
          'ADMIN',
          `/api/v1/assets?search=${encodeURIComponent(serial)}&size=20`,
          { cfg },
        );
        if (!res.ok) {
          throw new Error(`Asset search for ${serial} failed: ${problemMessage(res)}`);
        }
        const match = (res.data?.content || []).find((a) => a.serialNumber === serial);
        if (!match) {
          return {
            index,
            label: DEMO_LABELS[index],
            serialNumber: serial,
            id: null,
            name: null,
            model: null,
            status: 'MISSING',
            labRoomCode: null,
            categoryName: null,
          };
        }
        return {
          index,
          label: DEMO_LABELS[index],
          serialNumber: serial,
          id: match.id,
          name: match.name,
          model: match.model,
          status: match.status,
          labRoomCode: match.labRoomCode ?? null,
          categoryName: match.categoryName ?? null,
        };
      }),
    );
  }

  function unitLabelLookup(units) {
    const byId = new Map();
    for (const u of units) {
      if (u.id !== null) byId.set(u.id, u.label);
    }
    return {
      byId,
      labelOf: (assetId) => byId.get(assetId) || `asset #${assetId} (not a demo unit)`,
    };
  }

  async function loadActiveReservations(role, cfg) {
    const query = ACTIVE_STATUSES.map((s) => `status=${encodeURIComponent(s)}`).join('&');
    const items = [];
    let page = 0;
    while (page < MAX_PAGES) {
      const res = await apiRequest(
        role,
        `/api/v1/reservations/me?${query}&page=${page}&size=100`,
        { cfg },
      );
      if (!res.ok) {
        throw new Error(`Loading ${role.toLowerCase()} reservations failed: ${problemMessage(res)}`);
      }
      for (const r of res.data?.content || []) {
        items.push(r);
      }
      page += 1;
      const totalPages = Number(res.data?.totalPages ?? 0);
      if (page >= totalPages) break;
    }
    return items.sort(sortByStartAsc);
  }

  async function loadStudentBookings(cfg) {
    return loadActiveReservations('STUDENT', cfg);
  }

  async function loadDemoIncidents(cfg, demoUnitIds) {
    if (demoUnitIds.size === 0) return [];
    const found = [];
    for (const st of INCIDENT_STATUSES) {
      let page = 0;
      while (page < MAX_PAGES) {
        const res = await apiRequest(
          'ADMIN',
          `/api/v1/admin/incidents?status=${encodeURIComponent(st)}&page=${page}&size=100`,
          { cfg },
        );
        if (!res.ok) {
          throw new Error(`Loading ${st} incidents failed: ${problemMessage(res)}`);
        }
        for (const inc of res.data?.content || []) {
          if (demoUnitIds.has(inc.assetId)) {
            found.push(inc);
          }
        }
        page += 1;
        const totalPages = Number(res.data?.totalPages ?? 0);
        if (page >= totalPages) break;
      }
    }
    return found;
  }

  async function checkAssetAvailability(cfg, assetId, startIso, endIso, role = 'STUDENT') {
    const qs = new URLSearchParams({
      assetId: String(assetId),
      startTime: startIso,
      endTime: endIso,
    });
    const res = await apiRequest(role, `/api/v1/reservations/availability?${qs.toString()}`, { cfg });
    if (!res.ok) {
      return { ok: false, available: false, reason: problemMessage(res) };
    }
    return {
      ok: true,
      available: Boolean(res.data?.available),
      reason: res.data?.conflictReason || null,
    };
  }

  function buildNotReadySnapshot(cfg, health, reasons) {
    return {
      checkedAtMs: nowFn(),
      target: cfg.target,
      baseUrl: cfg.baseUrl,
      config: sanitizeConfigForUi(cfg),
      health,
      verdict: 'NOT_READY',
      reasons,
      units: [],
      studentBookings: [],
      openIncidents: [],
      detectedStepProgress: emptyProgress(),
      autoCheckout: idleAutoCheckout(),
      trackedBlockerCount: trackedBlockerIds.size,
    };
  }

  async function getState() {
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    const health = await checkHealth(cfg);
    if (!health.ok) {
      return buildNotReadySnapshot(cfg, health, [health.detail || 'Server is not ready']);
    }

    try {
      await ensureBothTokens(cfg);
    } catch (err) {
      return buildNotReadySnapshot(cfg, health, [err.message]);
    }

    const units = await findDemoUnits(cfg);
    const { byId: demoUnitById, labelOf } = unitLabelLookup(units);
    const demoUnitIds = new Set(demoUnitById.keys());

    const [rawBookings, rawIncidents] = await Promise.all([
      loadStudentBookings(cfg),
      loadDemoIncidents(cfg, demoUnitIds),
    ]);

    const nowMs = nowFn();
    const studentBookings = rawBookings.map((b) => ({
      ...b,
      unitLabel: labelOf(b.assetId),
      slotFormatted: formatSlot(b.startTime, b.endTime),
    }));
    const openIncidents = rawIncidents.map((inc) => ({
      ...inc,
      unitLabel: labelOf(inc.assetId),
    }));

    const reasons = [];
    for (const inc of openIncidents) {
      reasons.push(`incident #${inc.id} (${inc.severity}, ${inc.status}) is still open on ${inc.unitLabel}: run reset`);
    }
    for (const u of units) {
      if (u.id === null) {
        reasons.push(`${u.label} (${u.serialNumber}) is not in the catalog: run Seed demo data`);
      } else if (u.status !== 'AVAILABLE') {
        reasons.push(`${u.label} is ${u.status}, not AVAILABLE`);
      }
    }

    const unit1 = units[0];
    const unit2 = units[1];
    let mode = 'dirty';

    // Exact verdict rules mirrored from infra/scripts/demo-prep.sh summary().
    if (studentBookings.length === 0) {
      mode = 'prep';
    } else if (
      studentBookings.length === 2 &&
      unit1?.id !== null &&
      studentBookings[0].assetId === unit1.id &&
      studentBookings[1].assetId === unit1.id &&
      studentBookings[1].status === 'CONFIRMED' &&
      (studentBookings[0].status === 'CHECKED_OUT' || studentBookings[0].status === 'CONFIRMED')
    ) {
      mode = 'demo';
      const bookingA = studentBookings[0];
      const bookingB = studentBookings[1];

      if (bookingA.status === 'CONFIRMED') {
        const win = checkoutWindowFor(bookingA.startTime, nowMs);
        reasons.push(
          `booking A #${bookingA.id} is not checked out yet: check-out window ${
            win.state === 'open' ? 'is open now' : win.state === 'before' ? `opens at ${win.openHhmm}` : 'is closed'
          } (${win.openHhmm}-${win.closeHhmm})`,
        );
      }

      if (unit2?.id !== null) {
        const avail = await checkAssetAvailability(cfg, unit2.id, bookingB.startTime, bookingB.endTime);
        if (!avail.available) {
          reasons.push(
            `Unit 2 is not free at booking B's time (${bookingB.slotFormatted}; ${
              avail.reason || 'taken'
            }): the engine could not move B to it`,
          );
        }
      }
    } else {
      reasons.push("the demo student's bookings are not the demo pair (A out + B later, both on Unit 1): run reset");
      for (const b of studentBookings) {
        if (!demoUnitIds.has(b.assetId)) {
          reasons.push(
            `booking #${b.id} is on asset #${b.assetId}, not a demo unit: reset leaves it alone, cancel it in My reservations`,
          );
        }
      }
    }

    // Live milestone detection for the 12-step presenter checklist.
    const demoBookings = studentBookings.filter((b) => demoUnitIds.has(b.assetId));
    let bookingA = null;
    let bookingB = null;
    if (demoBookings.length >= 2) {
      bookingA = demoBookings[0];
      bookingB = demoBookings[1];
    } else if (demoBookings.length === 1) {
      const only = demoBookings[0];
      const isMovedB =
        (unit2?.id !== null && only.assetId === unit2.id) ||
        (unit1?.id !== null && only.originalAssetId === unit1.id);
      if (isMovedB) {
        bookingB = only;
      } else {
        bookingA = only;
      }
    }

    const openUnit1Incident = openIncidents.find((i) => i.assetId === unit1?.id) ?? openIncidents[0] ?? null;
    if (openUnit1Incident) {
      lastDemoIncidentId = openUnit1Incident.id;
    } else if (demoBookings.length === 0) {
      lastDemoIncidentId = null;
    }

    const unit1Maintenance = unit1?.status === 'UNDER_MAINTENANCE';
    const bMovedToUnit2 = Boolean(bookingB && unit2?.id !== null && bookingB.assetId === unit2.id);
    const aReturned = Boolean(!bookingA && bMovedToUnit2);
    const incidentResolved = Boolean(bMovedToUnit2 && !openUnit1Incident && !unit1Maintenance);
    const incidentId = openUnit1Incident?.id ?? (incidentResolved ? lastDemoIncidentId : null);

    const detectedStepProgress = {
      incidentId,
      unit1Maintenance,
      bookingA,
      bookingB,
      bMovedToUnit2,
      aReturned,
      incidentResolved,
      activeDemoCount: demoBookings.length,
      bookingAOut: Boolean(bookingA?.status === 'CHECKED_OUT' || aReturned),
      incidentReported: Boolean(openUnit1Incident || incidentResolved),
      bookingBMoved: bMovedToUnit2,
      bookingAReturned: aReturned,
    };

    // Clear stale timer if booking A already transitioned out of CONFIRMED or disappeared.
    if (
      autoCheckoutTimer !== null &&
      (!bookingA || bookingA.id !== armedBookingId || bookingA.status !== 'CONFIRMED')
    ) {
      cancelAutoCheckout();
    }

    let autoCheckout = idleAutoCheckout();
    const timerTarget =
      autoCheckoutTimer !== null && armedBookingId && armedStartIso
        ? { id: armedBookingId, startTime: armedStartIso, status: 'CONFIRMED' }
        : bookingA && bookingA.status === 'CONFIRMED'
          ? bookingA
          : null;
    if (timerTarget) {
      const win = checkoutWindowFor(timerTarget.startTime, nowMs);
      autoCheckout = {
        armed: autoCheckoutTimer !== null,
        bookingId: timerTarget.id,
        startIso: timerTarget.startTime,
        openAtMs: win.openAtMs,
        closeAtMs: win.closeAtMs,
        msUntilOpen: win.msUntilOpen,
        openHhmm: win.openHhmm,
        closeHhmm: win.closeHhmm,
      };
    }

    let verdict = 'NOT_READY';
    if (reasons.length === 0) {
      verdict = mode === 'prep' ? 'READY_FOR_PREP' : 'READY_FOR_DEMO';
    }

    return {
      checkedAtMs: nowMs,
      target: cfg.target,
      baseUrl: cfg.baseUrl,
      config: sanitizeConfigForUi(cfg),
      health,
      verdict,
      reasons,
      units,
      studentBookings,
      openIncidents,
      detectedStepProgress,
      autoCheckout,
      trackedBlockerCount: trackedBlockerIds.size,
    };
  }

  async function checkoutBooking(cfg, bookingId, startIso) {
    const res = await apiRequest('ADMIN', `/api/v1/admin/reservations/${bookingId}/check-out`, {
      method: 'POST',
      cfg,
    });
    if (res.ok) {
      cancelAutoCheckout();
      log('info', `Checked out booking A #${bookingId}`);
      return res.data;
    }
    if (res.data?.code === 'CHECKOUT_WINDOW_CLOSED') {
      const win = checkoutWindowFor(startIso, nowFn());
      throw new Error(
        `Pick-up window closed (CHECKOUT_WINDOW_CLOSED): check-out works only from ${win.openHhmm} to ${win.closeHhmm}`,
      );
    }
    throw new Error(`Check-out of booking #${bookingId} failed: ${problemMessage(res)}`);
  }

  function armAutoCheckoutTimer(bookingId, startIso, msUntilOpen) {
    cancelAutoCheckout();
    const bufferMs = Number.isFinite(autoCheckoutBufferMs)
      ? Math.max(0, autoCheckoutBufferMs)
      : AUTO_CHECKOUT_BUFFER_MS;
    const delayMs = Math.max(0, Math.min(msUntilOpen + bufferMs, MAX_TIMER_MS));
    armedBookingId = bookingId;
    armedStartIso = startIso;

    autoCheckoutTimer = setTimeout(() => {
      autoCheckoutTimer = null;
      const targetId = armedBookingId;
      armedBookingId = null;
      armedStartIso = null;
      log('info', `Auto-checkout timer firing for booking #${targetId}`);
      checkoutNow().catch((err) => {
        log('error', `Auto-checkout failed: ${err?.message || 'unknown error'}`);
      });
    }, delayMs);
    autoCheckoutTimer.unref?.();

    const win = checkoutWindowFor(startIso, nowFn());
    log(
      'info',
      `Auto-checkout armed for booking #${bookingId}: will check out at ${win.openHhmm} (in ${Math.ceil(delayMs / 1000)}s)`,
    );
  }

  async function resetDemo() {
    cancelAutoCheckout();
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    await ensureBothTokens(cfg);

    const units = await findDemoUnits(cfg);
    const { byId: demoUnitById, labelOf } = unitLabelLookup(units);
    const demoUnitIds = new Set(demoUnitById.keys());

    // 1. Resolve OPEN / IN_REPAIR incidents only on the 5 demo units.
    const incidents = await loadDemoIncidents(cfg, demoUnitIds);
    for (const inc of incidents) {
      const res = await apiRequest('ADMIN', `/api/v1/admin/incidents/${inc.id}/resolve`, {
        method: 'POST',
        body: { resolutionNotes: 'Demo reset' },
        cfg,
      });
      if (!res.ok) {
        throw new Error(`Failed to resolve incident #${inc.id}: ${problemMessage(res)}`);
      }
      log('info', `Resolved incident #${inc.id} (${inc.severity}, was ${inc.status}) on ${labelOf(inc.assetId)}`);
    }

    // 2. Cancel or return tracked admin blocker bookings ONLY if they exist in activeById on Units 2-5.
    if (trackedBlockerIds.size > 0) {
      const unit2To5Ids = new Set(
        units
          .slice(1)
          .map((u) => u.id)
          .filter((id) => id !== null),
      );
      const adminBookings = await loadActiveReservations('ADMIN', cfg);
      const activeById = new Map();
      for (const b of adminBookings) {
        if (trackedBlockerIds.has(b.id) && unit2To5Ids.has(b.assetId)) {
          activeById.set(b.id, b);
        }
      }

      for (const blockerId of [...trackedBlockerIds]) {
        const active = activeById.get(blockerId);
        if (!active) {
          trackedBlockerIds.delete(blockerId);
          continue;
        }
        if (active.status === 'CHECKED_OUT' || active.status === 'OVERDUE') {
          const ret = await apiRequest('ADMIN', `/api/v1/admin/reservations/${blockerId}/return`, {
            method: 'POST',
            cfg,
          });
          if (!ret.ok) {
            throw new Error(`Failed to return tracked blocker #${blockerId}: ${problemMessage(ret)}`);
          }
          trackedBlockerIds.delete(blockerId);
          log('info', `Returned tracked blocker #${blockerId}`);
          continue;
        }

        const cancelRes = await apiRequest('ADMIN', `/api/v1/reservations/${blockerId}/cancel`, {
          method: 'POST',
          cfg,
        });
        if (cancelRes.ok) {
          trackedBlockerIds.delete(blockerId);
          log('info', `Cancelled tracked blocker #${blockerId}`);
        } else if (cancelRes.data?.code === 'CANCELLATION_NOT_ALLOWED') {
          trackedBlockerIds.delete(blockerId);
          log('info', `Tracked blocker #${blockerId} already closed`);
        } else {
          throw new Error(`Failed to cancel tracked blocker #${blockerId}: ${problemMessage(cancelRes)}`);
        }
      }
    }

    // 3. Return or cancel demo student bookings ONLY on the 5 demo units.
    const bookings = await loadStudentBookings(cfg);
    const nowMs = nowFn();
    for (const bk of bookings) {
      if (!demoUnitIds.has(bk.assetId)) {
        log('warn', `Left non-demo booking #${bk.id} on asset #${bk.assetId} untouched`);
        continue;
      }

      if (bk.status === 'CHECKED_OUT' || bk.status === 'OVERDUE') {
        const res = await apiRequest('ADMIN', `/api/v1/admin/reservations/${bk.id}/return`, {
          method: 'POST',
          cfg,
        });
        if (!res.ok) {
          throw new Error(`Return of booking #${bk.id} failed: ${problemMessage(res)}`);
        }
        log('info', `Returned booking #${bk.id} on ${labelOf(bk.assetId)}`);
      } else if (bk.status === 'CONFIRMED') {
        // Students can cancel only before startTime; past-start missed pick-ups must be cancelled by admin.
        let role = campusIsoToUtcMs(bk.startTime) > nowMs ? 'STUDENT' : 'ADMIN';
        let res = await apiRequest(role, `/api/v1/reservations/${bk.id}/cancel`, {
          method: 'POST',
          cfg,
        });
        // Retry once as ADMIN when laptop/AWS clock skew makes a past-start booking appear future locally.
        if (role === 'STUDENT' && res.status === 409 && problemCode(res) === 'CANCELLATION_NOT_ALLOWED') {
          role = 'ADMIN';
          res = await apiRequest('ADMIN', `/api/v1/reservations/${bk.id}/cancel`, {
            method: 'POST',
            cfg,
          });
        }
        if (res.ok) {
          log('info', `Cancelled booking #${bk.id} on ${labelOf(bk.assetId)}`);
        } else if (problemCode(res) === 'CANCELLATION_NOT_ALLOWED') {
          log('info', `Booking #${bk.id} already closed meanwhile`);
        } else {
          throw new Error(`Cancel of booking #${bk.id} failed: ${problemMessage(res)}`);
        }
      }
    }

    lastDemoIncidentId = null;
    return getState();
  }

  async function prepareDemo({ date, a, b, resetIfDirty = true } = {}) {
    // Validate and compute candidate slots BEFORE mutating any remote state.
    const plan = chooseDefaultSlots(nowFn(), { date, a, b });
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    await ensureBothTokens(cfg);

    let units = await findDemoUnits(cfg);
    let demoUnitIds = new Set(units.map((u) => u.id).filter((id) => id !== null));
    let [bookings, incidents] = await Promise.all([
      loadStudentBookings(cfg),
      loadDemoIncidents(cfg, demoUnitIds),
    ]);

    // Refuse immediately if a non-demo booking occupies the student's quota (resetDemo leaves it alone).
    const nonDemoBooking = bookings.find((bk) => !demoUnitIds.has(bk.assetId));
    if (nonDemoBooking) {
      throw new Error(
        `Demo student has an active non-demo booking (#${nonDemoBooking.id} on asset #${nonDemoBooking.assetId}); cancel it manually first`,
      );
    }

    const demoBookings = bookings.filter((bk) => demoUnitIds.has(bk.assetId));
    const unitDirty =
      units[0]?.status === 'UNDER_MAINTENANCE' || units[1]?.status === 'UNDER_MAINTENANCE';
    if (resetIfDirty && (demoBookings.length > 0 || incidents.length > 0 || trackedBlockerIds.size > 0 || unitDirty)) {
      log('info', 'Existing demo state detected; running reset before prep');
      await resetDemo();
      units = await findDemoUnits(cfg);
      demoUnitIds = new Set(units.map((u) => u.id).filter((id) => id !== null));
      bookings = await loadStudentBookings(cfg);
    }

    const unit1 = units[0];
    const unit2 = units[1];
    if (unit1.id === null || unit2.id === null) {
      throw new Error('Unit 1 or Unit 2 is missing from catalog: run seedDemoData() first');
    }
    if (unit1.status !== 'AVAILABLE') {
      throw new Error(`Unit 1 is ${unit1.status}, not AVAILABLE`);
    }
    if (unit2.status !== 'AVAILABLE') {
      throw new Error(`Unit 2 is ${unit2.status}, not AVAILABLE`);
    }
    if (bookings.length > 0) {
      throw new Error(`Demo student already has ${bookings.length} active booking(s): run resetDemo() first`);
    }

    const freeA = await checkAssetAvailability(cfg, unit1.id, plan.aStart, plan.aEnd);
    if (!freeA.available) {
      throw new Error(
        `Unit 1 is not free for booking A (${formatSlot(plan.aStart, plan.aEnd)}; ${freeA.reason || 'conflict'})`,
      );
    }

    let chosenB = null;
    for (const cand of plan.bCandidates) {
      const [u1Free, u2Free] = await Promise.all([
        checkAssetAvailability(cfg, unit1.id, cand.start, cand.end),
        checkAssetAvailability(cfg, unit2.id, cand.start, cand.end),
      ]);
      if (u1Free.available && u2Free.available) {
        chosenB = cand;
        break;
      }
    }
    if (!chosenB) {
      throw new Error(
        `No 1h slot for booking B had both Unit 1 and Unit 2 free (checked ${plan.bCandidates.length} candidate(s))`,
      );
    }

    const bookARes = await apiRequest('STUDENT', '/api/v1/reservations', {
      method: 'POST',
      body: { assetId: unit1.id, startTime: plan.aStart, endTime: plan.aEnd },
      cfg,
    });
    if (!bookARes.ok) {
      throw new Error(`Booking A failed: ${problemMessage(bookARes)}`);
    }
    const bookingA = bookARes.data;
    log('info', `Booked A #${bookingA.id} on Unit 1 (${formatSlot(plan.aStart, plan.aEnd)})`);

    const bookBRes = await apiRequest('STUDENT', '/api/v1/reservations', {
      method: 'POST',
      body: { assetId: unit1.id, startTime: chosenB.start, endTime: chosenB.end },
      cfg,
    });
    if (!bookBRes.ok) {
      throw new Error(
        `Booking B failed: ${problemMessage(bookBRes)} (booking A #${bookingA.id} stays booked; run resetDemo to undo)`,
      );
    }
    const bookingB = bookBRes.data;
    log('info', `Booked B #${bookingB.id} on Unit 1 (${formatSlot(chosenB.start, chosenB.end)})`);

    const win = checkoutWindowFor(plan.aStart, nowFn());
    if (win.state === 'open') {
      await checkoutBooking(cfg, bookingA.id, plan.aStart);
    } else if (win.state === 'before') {
      armAutoCheckoutTimer(bookingA.id, plan.aStart, win.msUntilOpen);
    } else {
      log('warn', `Check-out window for booking A #${bookingA.id} is already closed (${win.openHhmm}-${win.closeHhmm})`);
    }

    return getState();
  }

  async function checkoutNow() {
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    await ensureBothTokens(cfg);

    const units = await findDemoUnits(cfg);
    const unit1 = units[0];
    if (unit1.id === null) {
      throw new Error('Unit 1 (RIGOL-DS1054Z-001) is not in the catalog');
    }

    const bookings = await loadStudentBookings(cfg);
    // Earliest booking on Unit 1 (not earliest CONFIRMED) so running twice never checks out booking B.
    const bookingA = bookings.find((b) => b.assetId === unit1.id);
    if (!bookingA) {
      throw new Error('Demo student has no active booking on Unit 1: run prepareDemo() first');
    }

    if (bookingA.status !== 'CONFIRMED') {
      cancelAutoCheckout();
      log('info', `Booking A #${bookingA.id} is already ${bookingA.status}, nothing to check out`);
      return getState();
    }

    await checkoutBooking(cfg, bookingA.id, bookingA.startTime);
    return getState();
  }

  async function seedDemoData() {
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    assertAccountConfig(cfg, { needStudent: true });
    await ensureToken('ADMIN', cfg);

    const breakdown = {
      categories: { created: 0, existed: 0 },
      rooms: { created: 0, existed: 0 },
      assets: { created: 0, existed: 0 },
      students: { created: 0, existed: 0 },
    };

    // 1. Categories
    const catsRes = await apiRequest('ADMIN', '/api/v1/categories', { cfg });
    if (!catsRes.ok) {
      throw new Error(`GET /api/v1/categories failed: ${problemMessage(catsRes)}`);
    }
    const catIdByName = new Map();
    for (const existing of catsRes.data || []) {
      catIdByName.set(existing.name, existing.id);
    }
    for (const cat of SEED_CATALOG.categories) {
      if (catIdByName.has(cat.name)) {
        breakdown.categories.existed += 1;
      } else {
        const createRes = await apiRequest('ADMIN', '/api/v1/admin/categories', {
          method: 'POST',
          body: { name: cat.name, description: cat.description },
          cfg,
        });
        if (!createRes.ok) {
          throw new Error(`Create category ${cat.name} failed: ${problemMessage(createRes)}`);
        }
        catIdByName.set(cat.name, createRes.data.id);
        breakdown.categories.created += 1;
      }
    }

    // 2. Lab rooms
    const roomsRes = await apiRequest('ADMIN', '/api/v1/lab-rooms', { cfg });
    if (!roomsRes.ok) {
      throw new Error(`GET /api/v1/lab-rooms failed: ${problemMessage(roomsRes)}`);
    }
    const roomIdByCode = new Map();
    for (const existing of roomsRes.data || []) {
      roomIdByCode.set(existing.code, existing.id);
    }
    for (const room of SEED_CATALOG.rooms) {
      if (roomIdByCode.has(room.code)) {
        breakdown.rooms.existed += 1;
      } else {
        const createRes = await apiRequest('ADMIN', '/api/v1/admin/lab-rooms', {
          method: 'POST',
          body: { code: room.code, name: room.name, building: room.building },
          cfg,
        });
        if (!createRes.ok) {
          throw new Error(`Create lab room ${room.code} failed: ${problemMessage(createRes)}`);
        }
        roomIdByCode.set(room.code, createRes.data.id);
        breakdown.rooms.created += 1;
      }
    }

    // 3. Assets across all pages (including retired assets since we query as ADMIN)
    const existingSerials = new Set();
    let page = 0;
    while (page < MAX_PAGES) {
      const assetsRes = await apiRequest(
        'ADMIN',
        `/api/v1/assets?size=100&page=${page}&sort=serialNumber,asc`,
        { cfg },
      );
      if (!assetsRes.ok) {
        throw new Error(`GET /api/v1/assets failed: ${problemMessage(assetsRes)}`);
      }
      for (const asset of assetsRes.data?.content || []) {
        existingSerials.add(asset.serialNumber);
      }
      page += 1;
      const totalPages = Number(assetsRes.data?.totalPages ?? 0);
      if (page >= totalPages) break;
    }

    for (const asset of SEED_CATALOG.assets) {
      if (existingSerials.has(asset.serialNumber)) {
        breakdown.assets.existed += 1;
      } else {
        const createRes = await apiRequest('ADMIN', '/api/v1/admin/assets', {
          method: 'POST',
          body: {
            name: asset.name,
            model: asset.model,
            serialNumber: asset.serialNumber,
            description: asset.description,
            categoryId: catIdByName.get(asset.category),
            labRoomId: roomIdByCode.get(asset.labRoom),
          },
          cfg,
        });
        if (!createRes.ok) {
          throw new Error(`Create asset ${asset.serialNumber} failed: ${problemMessage(createRes)}`);
        }
        existingSerials.add(asset.serialNumber);
        breakdown.assets.created += 1;
      }
    }

    // 4. Demo student account (skip login probe when token is already cached; otherwise probe and register on 401)
    const studentKey = `${cfg.baseUrl}|${cfg.studentEmail.toLowerCase()}`;
    if (studentToken && studentTokenKey === studentKey) {
      breakdown.students.existed += 1;
    } else {
      const studentEpoch = authEpoch;
      const loginRes = await sendHttp(cfg.baseUrl, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: cfg.studentEmail, password: cfg.studentPassword },
      });
      if (loginRes.status === 200) {
        breakdown.students.existed += 1;
        if (studentEpoch === authEpoch) {
          clearRoleCooldown('STUDENT');
          if (
            loginRes.data?.user?.role === 'STUDENT' &&
            typeof loginRes.data?.accessToken === 'string'
          ) {
            studentToken = loginRes.data.accessToken;
            studentTokenKey = studentKey;
          }
        }
      } else if (loginRes.status === 401) {
        const regRes = await sendHttp(cfg.baseUrl, '/api/v1/auth/register', {
          method: 'POST',
          body: {
            email: cfg.studentEmail,
            password: cfg.studentPassword,
            fullName: 'Demo Student',
          },
        });
        if (regRes.status !== 201) {
          throw new Error(`Register demo student failed: ${problemMessage(regRes)}`);
        }
        if (studentEpoch === authEpoch) {
          clearRoleCooldown('STUDENT');
        }
        breakdown.students.created += 1;
        log('info', `Registered demo student (${maskEmail(cfg.studentEmail)})`);
      } else if (loginRes.status === 429) {
        const waitSec = parseRetryAfterSeconds(loginRes.retryAfter);
        const retryAt = formatCampusClock(nowFn() + waitSec * 1000);
        const reason = `demo student login rate-limited (HTTP 429): retry allowed at ${retryAt} (in ${waitSec}s)`;
        if (studentEpoch === authEpoch) {
          setRoleCooldown('STUDENT', studentKey, waitSec, reason);
          log('warn', reason);
        }
        throw new Error(reason);
      } else {
        throw new Error(`Demo student check failed: ${problemMessage(loginRes)}`);
      }
    }

    const created =
      breakdown.categories.created +
      breakdown.rooms.created +
      breakdown.assets.created +
      breakdown.students.created;
    const existed =
      breakdown.categories.existed +
      breakdown.rooms.existed +
      breakdown.assets.existed +
      breakdown.students.existed;

    log('info', `Seed complete: created=${created}, existed=${existed}`);
    return { created, existed, breakdown };
  }

  async function setupVariantP4() {
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    await ensureBothTokens(cfg);

    const units = await findDemoUnits(cfg);
    const unit1 = units[0];
    if (unit1.id === null) {
      throw new Error('Unit 1 (RIGOL-DS1054Z-001) is not in the catalog');
    }

    for (let i = 1; i <= 2; i += 1) {
      const createRes = await apiRequest('ADMIN', '/api/v1/incidents', {
        method: 'POST',
        body: {
          assetId: unit1.id,
          description: `Demo P4 calibration check ${i}`,
          severity: 'LOW',
        },
        cfg,
      });
      if (!createRes.ok) {
        throw new Error(`Creating P4 LOW incident #${i} failed: ${problemMessage(createRes)}`);
      }

      const resolveRes = await apiRequest('ADMIN', `/api/v1/admin/incidents/${createRes.data.id}/resolve`, {
        method: 'POST',
        body: { resolutionNotes: 'Demo P4 health setup' },
        cfg,
      });
      if (!resolveRes.ok) {
        throw new Error(`Resolving P4 incident #${createRes.data.id} failed: ${problemMessage(resolveRes)}`);
      }
    }

    log('info', 'P4 Equipment health setup complete: 2 LOW incidents reported and resolved on Unit 1');
    return getState();
  }

  async function setupVariantNoSub() {
    const cfg = await resolveConfig();
    syncTokensWithConfig(cfg);
    await requireHealthUp(cfg);
    await ensureBothTokens(cfg);

    const units = await findDemoUnits(cfg);
    const unit1 = units[0];
    if (unit1.id === null) {
      throw new Error('Unit 1 (RIGOL-DS1054Z-001) is not in the catalog');
    }

    const bookings = await loadStudentBookings(cfg);
    const unit1Bookings = bookings.filter((b) => b.assetId === unit1.id);
    const bookingB =
      unit1Bookings.length >= 2
        ? unit1Bookings[1]
        : unit1Bookings.length === 1 && unit1Bookings[0].status === 'CONFIRMED'
          ? unit1Bookings[0]
          : null;
    if (!bookingB || bookingB.status !== 'CONFIRMED') {
      throw new Error('Booking B (CONFIRMED on Unit 1) not found: run prepareDemo() first');
    }

    // Book Units 2-5 as ADMIN (not limited to 2 active bookings) so neither SameModel nor SameCategory has a free unit.
    for (const sub of units.slice(1)) {
      if (sub.id === null || sub.status !== 'AVAILABLE') {
        log('warn', `Skipping ${sub.label}: status is ${sub.status}`);
        continue;
      }
      const avail = await checkAssetAvailability(cfg, sub.id, bookingB.startTime, bookingB.endTime, 'ADMIN');
      if (!avail.ok) {
        throw new Error(`Availability check for ${sub.label} failed: ${avail.reason}`);
      }
      if (!avail.available) {
        log('info', `Skipping ${sub.label}: already occupied at ${formatSlot(bookingB.startTime, bookingB.endTime)}`);
        continue;
      }
      const res = await apiRequest('ADMIN', '/api/v1/reservations', {
        method: 'POST',
        body: { assetId: sub.id, startTime: bookingB.startTime, endTime: bookingB.endTime },
        cfg,
      });
      if (res.ok) {
        trackedBlockerIds.add(res.data.id);
        log('info', `Booked ${sub.label} as blocker #${res.data.id}`);
      } else if (res.data?.code === 'RESERVATION_CONFLICT' || res.data?.code === 'SLOT_HELD') {
        log('info', `Skipping ${sub.label}: occupied meanwhile (${res.data.code})`);
      } else {
        throw new Error(`Blocking ${sub.label} failed: ${problemMessage(res)}`);
      }
    }

    return getState();
  }

  function destroy() {
    invalidateTokens();
  }

  return {
    invalidateTokens,
    getState,
    prepareDemo,
    checkoutNow,
    cancelAutoCheckout,
    resetDemo,
    seedDemoData,
    setupVariantP4,
    setupVariantNoSub,
    destroy,
  };
}
