// Frontend controller for the Campus Hub Interactive Demo Presenter Cockpit.
// Strict CSP mode: all DOM updates use createElement, textContent, and replaceChildren.

const POLL_INTERVAL_MS = 3000;
const COUNTDOWN_INTERVAL_MS = 1000;
const EXPIRY_REFRESH_DELAY_MS = 2000;
const isDockQuery = new URLSearchParams(window.location.search).get('dock') === '1';

const el = {
  btnTargetAws: document.getElementById('btn-target-aws'),
  btnTargetLocal: document.getElementById('btn-target-local'),
  targetUrlDisplay: document.getElementById('target-url-display'),
  targetIdentitiesDisplay: document.getElementById('target-identities-display'),
  btnOpenSettings: document.getElementById('btn-open-settings'),

  pillHealth: document.getElementById('pill-health'),
  pillVerdict: document.getElementById('pill-verdict'),
  pillDriver: document.getElementById('pill-driver'),

  btnPrep: document.getElementById('btn-prep'),
  btnReset: document.getElementById('btn-reset'),
  btnWindows: document.getElementById('btn-windows'),
  btnPopDock: document.getElementById('btn-pop-dock'),
  btnToggleDock: document.getElementById('btn-toggle-dock'),
  btnRefresh: document.getElementById('btn-refresh'),

  dockBar: document.getElementById('dock-bar'),
  dockStepCounter: document.getElementById('dock-step-counter'),
  dockChannelBadge: document.getElementById('dock-channel-badge'),
  dockStepTitle: document.getElementById('dock-step-title'),
  dockMilestoneBadge: document.getElementById('dock-milestone-badge'),
  dockVerdictPill: document.getElementById('dock-verdict-pill'),
  dockAutoCheckoutChip: document.getElementById('dock-autocheckout-chip'),
  dockAutoCheckoutCountdown: document.getElementById('dock-autocheckout-countdown'),
  dockBtnWindows: document.getElementById('dock-btn-windows'),
  dockBtnReset: document.getElementById('dock-btn-reset'),
  dockBtnFullView: document.getElementById('dock-btn-full-view'),
  dockLinkFullTab: document.getElementById('dock-link-full-tab'),
  dockSay: document.getElementById('dock-say'),
  dockStatusLine: document.getElementById('dock-status-line'),
  dockBtnDrive: document.getElementById('dock-btn-drive'),
  dockBtnPrev: document.getElementById('dock-btn-prev'),
  dockBtnNext: document.getElementById('dock-btn-next'),
  dockStepStrip: document.getElementById('dock-step-strip'),

  bannerAutoCheckout: document.getElementById('banner-autocheckout'),
  autoCheckoutDetail: document.getElementById('autocheckout-detail'),
  autoCheckoutCountdown: document.getElementById('autocheckout-countdown'),
  btnCheckoutNow: document.getElementById('btn-checkout-now'),
  btnCancelAutoCheckout: document.getElementById('btn-cancel-autocheckout'),

  bannerFeedback: document.getElementById('banner-feedback'),
  feedbackMessage: document.getElementById('feedback-message'),
  btnDismissFeedback: document.getElementById('btn-dismiss-feedback'),

  bannerNotReady: document.getElementById('banner-not-ready'),
  notReadyReasons: document.getElementById('not-ready-reasons'),
  btnBannerSeed: document.getElementById('btn-banner-seed'),

  cueCard: document.getElementById('cue-card'),
  cueStepCounter: document.getElementById('cue-step-counter'),
  cueChannelBadge: document.getElementById('cue-channel-badge'),
  cueMilestoneBadge: document.getElementById('cue-milestone-badge'),
  cueTitle: document.getElementById('cue-title'),
  cueSay: document.getElementById('cue-say'),
  cueClick: document.getElementById('cue-click'),
  cueWatch: document.getElementById('cue-watch'),
  btnDriveStep: document.getElementById('btn-drive-step'),
  linkOpenPage: document.getElementById('link-open-page'),
  btnPrevStep: document.getElementById('btn-prev-step'),
  btnNextStep: document.getElementById('btn-next-step'),
  cueInlineFeedback: document.getElementById('cue-inline-feedback'),

  railProgressSummary: document.getElementById('rail-progress-summary'),
  cueRail: document.getElementById('cue-rail'),
  logCountNote: document.getElementById('log-count-note'),
  logList: document.getElementById('log-list'),

  unitsSummary: document.getElementById('units-summary'),
  unitList: document.getElementById('unit-list'),
  blockerChip: document.getElementById('blocker-chip'),
  bookingList: document.getElementById('booking-list'),
  incidentList: document.getElementById('incident-list'),

  tabButtons: [...document.querySelectorAll('.tab-btn[data-tab]')],
  tabPanels: {
    variants: document.getElementById('tab-panel-variants'),
    planb: document.getElementById('tab-panel-planb'),
    who: document.getElementById('tab-panel-who'),
  },
  variantList: document.getElementById('variant-list'),
  planbList: document.getElementById('planb-list'),
  whoList: document.getElementById('who-list'),

  settingsDialog: document.getElementById('settings-dialog'),
  settingsForm: document.getElementById('settings-form'),
  settingsTargetNote: document.getElementById('settings-target-note'),
  cfgBaseUrl: document.getElementById('cfg-base-url'),
  cfgAdminEmail: document.getElementById('cfg-admin-email'),
  cfgAdminPassword: document.getElementById('cfg-admin-password'),
  cfgStudentEmail: document.getElementById('cfg-student-email'),
  cfgStudentPassword: document.getElementById('cfg-student-password'),
  prepDate: document.getElementById('prep-date'),
  prepA: document.getElementById('prep-a'),
  prepB: document.getElementById('prep-b'),
  settingsError: document.getElementById('settings-error'),
  btnReloadConfig: document.getElementById('btn-reload-config'),
  btnClearPrep: document.getElementById('btn-clear-prep'),
  btnCancelSettings: document.getElementById('btn-cancel-settings'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  btnSaveSettings: document.getElementById('btn-save-settings'),
};

const appState = {
  steps: [],
  planB: [],
  variants: [],
  whoAnswers: [],
  config: null,
  driver: null,
  state: null,
  logs: [],
  currentStepNum: 1,
  activeTab: 'variants',
  feedback: null, // { tone: 'ok' | 'error' | 'info', message: string }
  dockActionNoticeActive: false,
  stepResultsByNum: new Map(), // stepNum -> { tone: 'ok' | 'warn' | 'error' | 'info', message: string }
  prepOverrides: { date: '', a: '', b: '' }, // strictly in-memory overrides
  stateReceivedLocalMs: Date.now(),
  busyAction: null,
  inFlightPosts: 0,
  inFlightRefresh: false,
  unloaded: false,
};

let pollTimerId = null;
let countdownTimerId = null;
let expiryRefreshTimerId = null;
let expiryTriggeredForBookingId = null;

function getCockpitToken() {
  return document.querySelector('meta[name="cockpit-token"]')?.getAttribute('content') || '';
}

function buildSafePageUrl(baseUrl, routeHint = '') {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) return null;
  try {
    const base = new URL(baseUrl.trim());
    if (base.protocol !== 'http:' && base.protocol !== 'https:') return null;
    base.username = '';
    base.password = '';
    const target = routeHint ? new URL(routeHint, `${base.origin}/`) : new URL(base.origin);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    return target.href;
  } catch {
    return null;
  }
}

function formatSafeHostDisplay(baseUrl) {
  const safe = buildSafePageUrl(baseUrl, '');
  if (!safe) return 'App URL not set';
  try {
    const parsed = new URL(safe);
    return parsed.origin;
  } catch {
    return 'App URL not set';
  }
}

function formatLogTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toTimeString().slice(0, 8);
  }
}

function channelDisplayLabel(windowCode) {
  if (windowCode === 'A') return 'Window A · Student';
  if (windowCode === 'B') return 'Window B · Admin desk';
  return 'Pause · Observer';
}

function railChannelTag(windowCode) {
  if (windowCode === 'A') return 'A';
  if (windowCode === 'B') return 'B';
  return 'Pause';
}

function getStepMilestone(step, progress, driver) {
  if (!step || !progress) return null;
  const incId = progress.incidentId ? `#${progress.incidentId}` : '';

  if (step.num === 1) {
    if (progress.bookingAOut) return { verified: true, label: 'Booking A out' };
    if (progress.bookingA?.status === 'CONFIRMED') {
      return { verified: false, label: 'Booking A confirmed' };
    }
    return null;
  }

  if (step.num === 3) {
    if (!progress.incidentReported) return null;
    if (progress.incidentResolved) {
      return { verified: true, label: incId ? `Incident ${incId} resolved` : 'Incident resolved' };
    }
    return { verified: true, label: incId ? `Incident ${incId} open` : 'Incident open' };
  }

  if (step.num === 5) {
    if (driver?.lastToastSeen && progress.bookingBMoved) {
      return { verified: true, label: 'Toast seen · Moved to Unit 2' };
    }
    if (progress.bookingBMoved) return { verified: true, label: 'Moved to Unit 2' };
    if (driver?.lastToastSeen) return { verified: true, label: 'Toast seen' };
    return null;
  }

  if (step.num === 6 || step.num === 9) {
    return progress.bookingBMoved ? { verified: true, label: 'Moved to Unit 2' } : null;
  }

  if (step.num === 7) {
    if (!progress.incidentReported) return null;
    return { verified: true, label: incId ? `Incident ${incId}` : 'Incident reported' };
  }

  if (step.num === 8) {
    return progress.bookingAReturned ? { verified: true, label: 'Returned' } : null;
  }

  if (step.num === 11) {
    return progress.incidentResolved ? { verified: true, label: 'Resolved' } : null;
  }

  return null;
}

function makeBadge(text, tone = 'neutral') {
  const span = document.createElement('span');
  span.className = 'badge';
  span.dataset.tone = tone;
  span.textContent = text;
  return span;
}

function clearPollTimer() {
  if (pollTimerId !== null) {
    clearTimeout(pollTimerId);
    pollTimerId = null;
  }
}

function stopCountdownTimer() {
  if (countdownTimerId !== null) {
    clearInterval(countdownTimerId);
    countdownTimerId = null;
  }
}

function clearExpiryRefreshTimer() {
  if (expiryRefreshTimerId !== null) {
    clearTimeout(expiryRefreshTimerId);
    expiryRefreshTimerId = null;
  }
}

function cleanupTimers() {
  appState.unloaded = true;
  clearPollTimer();
  stopCountdownTimer();
  clearExpiryRefreshTimer();
}

function schedulePoll() {
  clearPollTimer();
  if (appState.unloaded || document.hidden || appState.inFlightPosts > 0 || appState.inFlightRefresh) {
    return;
  }
  pollTimerId = setTimeout(async () => {
    pollTimerId = null;
    if (appState.unloaded || document.hidden || appState.inFlightPosts > 0 || appState.inFlightRefresh) {
      return;
    }
    await refreshState({ quiet: true });
    schedulePoll();
  }, POLL_INTERVAL_MS);
}

async function getJson(path) {
  const res = await fetch(path, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data;
}

async function postJson(path, body = {}) {
  appState.inFlightPosts += 1;
  clearPollTimer();
  try {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Cockpit-Token': getCockpitToken(),
      },
      body: JSON.stringify(body ?? {}),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    appState.inFlightPosts = Math.max(0, appState.inFlightPosts - 1);
    schedulePoll();
  }
}

function applyPayload(data) {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.steps)) appState.steps = data.steps;
  if (Array.isArray(data.planB)) appState.planB = data.planB;
  if (Array.isArray(data.variants)) appState.variants = data.variants;
  if (Array.isArray(data.whoAnswers)) appState.whoAnswers = data.whoAnswers;
  if (data.config) appState.config = data.config;
  if (data.driver) appState.driver = data.driver;
  if (Array.isArray(data.logs)) appState.logs = data.logs;
  if (data.state) {
    appState.state = data.state;
    appState.stateReceivedLocalMs = Date.now();
    if (!data.config && data.state.config) {
      appState.config = data.state.config;
    }
  }
}

async function refreshState({ quiet = false } = {}) {
  if (appState.inFlightRefresh || appState.unloaded) return;
  appState.inFlightRefresh = true;
  if (!quiet) {
    appState.busyAction = 'refresh';
    renderControlsBusy();
  }
  try {
    const data = await getJson('/api/state');
    applyPayload(data);
    if (!quiet) {
      setFeedback('info', 'Live status refreshed.');
    }
  } catch (err) {
    if (!quiet) {
      setFeedback('error', `Refresh failed: ${err?.message || 'network error'}`);
    }
  } finally {
    appState.inFlightRefresh = false;
    if (!quiet) {
      appState.busyAction = null;
    }
    renderAll();
    schedulePoll();
  }
}

function setFeedback(tone, message) {
  appState.feedback = message ? { tone, message } : null;
  appState.dockActionNoticeActive = Boolean(message);
  renderBanners();
  renderDockBar();
}

function dockChannelLabel(windowCode) {
  if (windowCode === 'A') return 'Window A';
  if (windowCode === 'B') return 'Window B';
  return 'Pause';
}

function renderDockModeButton() {
  const inDock = document.body.classList.contains('dock-mode');
  el.btnToggleDock.textContent = inDock ? 'Full view' : 'Compact view';
  el.btnToggleDock.setAttribute('aria-pressed', String(inDock));
  el.btnToggleDock.title = inDock
    ? 'Switch back to the full presenter cockpit'
    : 'Switch this window to the Single-Screen Compact Dock view';
}

function getFocusedStepIn(container) {
  const activeEl = document.activeElement;
  if (activeEl instanceof HTMLElement && container.contains(activeEl)) {
    return activeEl.dataset.step || null;
  }
  return null;
}

function restoreFocusedStep(buttons, focusedStep) {
  if (!focusedStep) return;
  const nextBtn = buttons.find((b) => b.dataset.step === focusedStep);
  nextBtn?.focus?.({ preventScroll: true });
}

function setDockMode(enabled, { transferFocus = false } = {}) {
  const inDock = Boolean(enabled);
  document.body.classList.toggle('dock-mode', inDock);
  renderDockModeButton();
  renderDockBar();
  if (transferFocus) {
    const focusTarget = inDock ? el.dockBtnFullView : el.btnToggleDock;
    focusTarget?.focus?.();
  }
}

function formatCountdownMs(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateCountdownReadout() {
  const ac = appState.state?.autoCheckout;
  if (!ac?.armed) {
    stopCountdownTimer();
    return;
  }

  const checkedAt = Number(appState.state?.checkedAtMs);
  const serverOffsetMs = Number.isFinite(checkedAt) ? checkedAt - appState.stateReceivedLocalMs : 0;
  const openAtMs = Number(ac.openAtMs);
  const remainingMs = Number.isFinite(openAtMs)
    ? Math.max(0, openAtMs - (Date.now() + serverOffsetMs))
    : Math.max(0, Number(ac.msUntilOpen ?? 0));

  const countdownStr = remainingMs > 0 ? formatCountdownMs(remainingMs) : '00:00';
  el.autoCheckoutCountdown.textContent = countdownStr;
  el.dockAutoCheckoutCountdown.textContent = countdownStr;

  if (remainingMs === 0 && ac.bookingId && expiryTriggeredForBookingId !== ac.bookingId) {
    expiryTriggeredForBookingId = ac.bookingId;
    clearExpiryRefreshTimer();
    expiryRefreshTimerId = setTimeout(() => {
      expiryRefreshTimerId = null;
      if (!appState.unloaded && appState.inFlightPosts === 0) {
        refreshState({ quiet: true });
      }
    }, EXPIRY_REFRESH_DELAY_MS);
  }
}

function syncCountdownTimer() {
  const armed = Boolean(appState.state?.autoCheckout?.armed);
  if (!armed) {
    expiryTriggeredForBookingId = null;
    clearExpiryRefreshTimer();
    stopCountdownTimer();
    return;
  }
  updateCountdownReadout();
  if (!document.hidden && countdownTimerId === null) {
    countdownTimerId = setInterval(() => {
      if (!appState.unloaded && !document.hidden) {
        updateCountdownReadout();
      }
    }, COUNTDOWN_INTERVAL_MS);
  }
}

function renderTopStrip() {
  const cfg = appState.config || {};
  const target = cfg.target === 'local' ? 'local' : 'aws';
  el.btnTargetAws.setAttribute('aria-pressed', String(target === 'aws'));
  el.btnTargetLocal.setAttribute('aria-pressed', String(target === 'local'));

  const hostDisplay = formatSafeHostDisplay(cfg.baseUrl);
  el.targetUrlDisplay.textContent = hostDisplay;
  el.targetUrlDisplay.title = buildSafePageUrl(cfg.baseUrl, '') || 'No URL configured';

  const adminPart = cfg.hasAdminCredentials
    ? `Admin: ${cfg.adminEmailMasked || 'set'}`
    : 'Admin: missing';
  const studentPart = cfg.hasStudentCredentials
    ? `Student: ${cfg.studentEmailMasked || 'set'}`
    : 'Student: missing';
  el.targetIdentitiesDisplay.textContent = `${adminPart} · ${studentPart}`;

  // Health pill
  const health = appState.state?.health;
  if (!health) {
    el.pillHealth.dataset.tone = 'neutral';
    el.pillHealth.textContent = 'Health: Checking...';
    el.pillHealth.title = 'Checking application health';
  } else if (health.ok) {
    el.pillHealth.dataset.tone = 'ok';
    el.pillHealth.textContent = 'Health: UP';
    el.pillHealth.title = 'GET /actuator/health returned UP';
  } else {
    el.pillHealth.dataset.tone = 'danger';
    el.pillHealth.textContent = `Health: DOWN`;
    el.pillHealth.title = health.detail || health.status || 'Health check failed';
  }

  // Verdict pill
  const verdict = appState.state?.verdict;
  if (!verdict) {
    el.pillVerdict.dataset.tone = 'neutral';
    el.pillVerdict.textContent = 'Verdict: Checking...';
  } else if (verdict === 'READY_FOR_DEMO') {
    el.pillVerdict.dataset.tone = 'ok';
    el.pillVerdict.textContent = 'Ready for demo';
  } else if (verdict === 'READY_FOR_PREP') {
    el.pillVerdict.dataset.tone = 'warn';
    el.pillVerdict.textContent = 'Ready for prep';
  } else {
    el.pillVerdict.dataset.tone = 'danger';
    el.pillVerdict.textContent = 'Not ready';
  }

  // Driver pill + Chrome/Chromium status
  const drv = appState.driver;
  const browserShort = drv?.browserName === 'Google Chrome' ? 'Chrome' : 'Chromium';
  if (!drv) {
    el.pillDriver.dataset.tone = 'neutral';
    el.pillDriver.textContent = 'Driver: ...';
  } else if (!drv.available) {
    el.pillDriver.dataset.tone = 'neutral';
    el.pillDriver.textContent = 'Manual mode';
    el.pillDriver.title = 'Playwright not found — use Open page links for manual control';
  } else if (drv.launched) {
    el.pillDriver.dataset.tone = 'ok';
    const openSummary = [drv.windowAOpen ? 'A' : '', drv.windowBOpen ? 'B' : ''].filter(Boolean).join('+');
    const suffix = drv.dockOpen ? ' + Dock' : '';
    el.pillDriver.textContent = openSummary
      ? `${browserShort} live (${openSummary}${suffix})`
      : `${browserShort} live`;
    el.pillDriver.title = `${drv.browserName || browserShort} windows A & B are open`;
  } else {
    el.pillDriver.dataset.tone = 'ch-a';
    el.pillDriver.textContent = `${browserShort} ready`;
    el.pillDriver.title = `${drv.browserName || browserShort} ready (${drv.playwrightPath || 'Playwright detected'})`;
  }

  renderControlsBusy();
}

function renderControlsBusy() {
  const busy = Boolean(appState.busyAction) || appState.inFlightPosts > 0;
  const drv = appState.driver;

  el.btnTargetAws.disabled = busy;
  el.btnTargetLocal.disabled = busy;
  el.btnOpenSettings.disabled = busy;
  el.btnPrep.disabled = busy;
  el.btnReset.disabled = busy;
  el.btnRefresh.disabled = busy || appState.inFlightRefresh;
  el.btnCheckoutNow.disabled = busy;
  el.btnCancelAutoCheckout.disabled = busy;
  el.btnBannerSeed.disabled = busy;

  el.btnPrep.textContent = appState.busyAction === 'prep' ? 'Preparing...' : 'Prepare demo';
  el.btnReset.textContent = appState.busyAction === 'reset' ? 'Resetting...' : 'Reset demo';
  el.btnRefresh.textContent = appState.busyAction === 'refresh' ? 'Refreshing...' : 'Refresh';

  if (drv?.launched) {
    el.btnWindows.textContent = appState.busyAction === 'windows' ? 'Closing...' : 'Close windows';
    el.btnWindows.disabled = busy;
    el.btnWindows.title = 'Close Playwright demo windows A & B';
  } else {
    el.btnWindows.textContent = appState.busyAction === 'windows' ? 'Launching...' : 'Launch windows';
    el.btnWindows.disabled = busy || !drv?.available;
    el.btnWindows.title = drv?.available
      ? 'Launch Playwright Windows A (Student) and B (Admin)'
      : 'Playwright is unavailable — use Open page links for manual mode';
  }

  if (drv && !drv.available) {
    el.btnPopDock.hidden = true;
    el.btnPopDock.disabled = true;
  } else {
    el.btnPopDock.hidden = false;
    el.btnPopDock.disabled = busy || !drv?.available;
    if (drv?.dockOpen) {
      el.btnPopDock.textContent = appState.busyAction === 'dock' ? 'Closing dock...' : 'Close dock';
      el.btnPopDock.title = 'Close the bottom Compact Dock strip window';
    } else {
      el.btnPopDock.textContent = appState.busyAction === 'dock' ? 'Opening dock...' : 'Dock strip';
      el.btnPopDock.title =
        drv?.browserName === 'Google Chrome'
          ? 'Open frameless Compact Dock strip below Windows A & B'
          : 'Open frameless Compact Dock strip (requires Google Chrome; or use Compact view)';
    }
  }

  renderDockModeButton();
}

function renderBanners() {
  const st = appState.state;
  const ac = st?.autoCheckout;
  if (ac?.armed) {
    el.bannerAutoCheckout.hidden = false;
    el.autoCheckoutDetail.textContent = `Booking #${ac.bookingId} · Window ${ac.openHhmm}–${ac.closeHhmm} · Check-out opens at ${ac.openHhmm} in`;
    syncCountdownTimer();
  } else {
    el.bannerAutoCheckout.hidden = true;
    syncCountdownTimer();
  }

  if (appState.feedback) {
    el.bannerFeedback.hidden = false;
    el.bannerFeedback.dataset.tone = appState.feedback.tone || 'info';
    el.feedbackMessage.textContent = appState.feedback.message;
  } else {
    el.bannerFeedback.hidden = true;
    el.feedbackMessage.textContent = '';
  }

  if (st?.verdict === 'NOT_READY') {
    el.bannerNotReady.hidden = false;
    const reasons = Array.isArray(st.reasons) && st.reasons.length > 0
      ? st.reasons
      : ['Environment is not ready for the demo.'];
    const listItems = reasons.map((reason) => {
      const li = document.createElement('li');
      li.textContent = reason;
      return li;
    });
    el.notReadyReasons.replaceChildren(...listItems);

    const hasMissingUnit =
      Array.isArray(st.units) && st.units.some((u) => u.status === 'MISSING');
    el.btnBannerSeed.hidden = !hasMissingUnit;
  } else {
    el.bannerNotReady.hidden = true;
    el.notReadyReasons.replaceChildren();
    el.btnBannerSeed.hidden = true;
  }
}

function renderActiveCueCard() {
  const steps = appState.steps;
  const total = steps.length || 12;
  const step = steps.find((s) => s.num === appState.currentStepNum) || steps[0];

  if (!step) {
    el.cueTitle.textContent = 'Waiting for demo steps...';
    el.cueSay.textContent = '';
    el.cueClick.textContent = '';
    el.cueWatch.textContent = '';
    el.btnDriveStep.disabled = true;
    el.linkOpenPage.hidden = true;
    return;
  }

  const ch = step.window || 'NONE';
  el.cueCard.dataset.channel = ch;
  el.cueStepCounter.textContent = `Step ${step.num} of ${total}`;
  el.cueChannelBadge.dataset.channel = ch;
  el.cueChannelBadge.textContent = channelDisplayLabel(ch);

  const milestone = getStepMilestone(step, appState.state?.detectedStepProgress, appState.driver);
  if (milestone) {
    el.cueMilestoneBadge.hidden = false;
    el.cueMilestoneBadge.dataset.verified = String(Boolean(milestone.verified));
    el.cueMilestoneBadge.textContent = milestone.label;
  } else {
    el.cueMilestoneBadge.hidden = true;
    el.cueMilestoneBadge.textContent = '';
  }

  el.cueTitle.textContent = step.title;
  el.cueSay.textContent = step.say || '—';
  el.cueClick.textContent = step.click || '—';
  el.cueWatch.textContent = step.watchFor || '—';

  const drv = appState.driver;
  const busy = Boolean(appState.busyAction) || appState.inFlightPosts > 0;
  if (step.drivable) {
    el.btnDriveStep.hidden = false;
    el.btnDriveStep.dataset.channel = ch === 'B' ? 'B' : 'A';
    el.btnDriveStep.textContent =
      appState.busyAction === `step-${step.num}` ? `Driving step ${step.num}...` : 'Drive step';

    if (!drv?.available) {
      el.btnDriveStep.disabled = true;
      el.btnDriveStep.title = 'Playwright not installed — use Open page for manual mode';
    } else if (!drv?.launched) {
      el.btnDriveStep.disabled = true;
      el.btnDriveStep.title = 'Click Launch windows above to drive steps automatically';
    } else {
      el.btnDriveStep.disabled = busy;
      el.btnDriveStep.title = `Drive step ${step.num} in Window ${ch} (shortcut: D)`;
    }
  } else {
    el.btnDriveStep.hidden = true;
  }

  const safeHref = step.routeHint
    ? buildSafePageUrl(appState.config?.baseUrl, step.routeHint)
    : null;
  if (safeHref) {
    el.linkOpenPage.hidden = false;
    el.linkOpenPage.setAttribute('href', safeHref);
    el.linkOpenPage.textContent = `Open ${step.routeHint}`;
  } else {
    el.linkOpenPage.hidden = true;
    el.linkOpenPage.setAttribute('href', '#');
  }

  el.btnPrevStep.disabled = step.num <= 1;
  el.btnNextStep.disabled = step.num >= total;

  // Show either explicit step execution result or a concise launch hint when drivable & not launched
  const storedResult = appState.stepResultsByNum.get(step.num);
  if (storedResult) {
    el.cueInlineFeedback.hidden = false;
    el.cueInlineFeedback.dataset.tone = storedResult.tone || 'info';
    el.cueInlineFeedback.textContent = storedResult.message;
  } else if (step.drivable && drv?.available && !drv?.launched) {
    el.cueInlineFeedback.hidden = false;
    el.cueInlineFeedback.dataset.tone = 'info';
    el.cueInlineFeedback.textContent =
      'Windows are not open yet — click Launch windows in the top bar to enable Drive step, or use Open page.';
  } else {
    el.cueInlineFeedback.hidden = true;
    el.cueInlineFeedback.textContent = '';
  }
}

function renderCueRail() {
  const focusedStep = getFocusedStepIn(el.cueRail);
  const progress = appState.state?.detectedStepProgress;
  const driver = appState.driver;
  let verifiedCount = 0;

  const buttons = appState.steps.map((step) => {
    const milestone = getStepMilestone(step, progress, driver);
    const verified = Boolean(milestone?.verified);
    if (verified) verifiedCount += 1;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rail-btn';
    btn.dataset.step = String(step.num);
    btn.dataset.channel = step.window || 'NONE';
    btn.title = step.title;
    if (step.num === appState.currentStepNum) {
      btn.setAttribute('aria-current', 'step');
    }

    const topRow = document.createElement('div');
    topRow.className = 'rail-btn-top';

    const numSpan = document.createElement('span');
    numSpan.className = 'rail-num';
    numSpan.textContent = String(step.num).padStart(2, '0');

    const indicators = document.createElement('span');
    indicators.className = 'rail-indicators';

    if (verified) {
      const dot = document.createElement('span');
      dot.className = 'verified-dot';
      dot.title = milestone.label;
      indicators.appendChild(dot);
    }

    const chTag = document.createElement('span');
    chTag.className = 'rail-ch-tag';
    chTag.dataset.channel = step.window || 'NONE';
    chTag.textContent = railChannelTag(step.window);
    indicators.appendChild(chTag);

    topRow.append(numSpan, indicators);

    const label = document.createElement('span');
    label.className = 'rail-label';
    label.textContent = step.title;

    btn.append(topRow, label);
    btn.addEventListener('click', () => {
      selectStep(step.num);
    });
    return btn;
  });

  el.cueRail.replaceChildren(...buttons);
  restoreFocusedStep(buttons, focusedStep);
  const verifiableCount = appState.steps.filter((s) => Boolean(s.verifyKey)).length;
  el.railProgressSummary.textContent = `${verifiedCount} / ${verifiableCount || 8} live milestones verified`;
}

function renderLogs() {
  const entries = [...appState.logs].reverse();
  el.logCountNote.textContent = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`;

  if (entries.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-note';
    empty.textContent = 'No cockpit events recorded yet.';
    el.logList.replaceChildren(empty);
    return;
  }

  const items = entries.map((entry) => {
    const li = document.createElement('li');
    li.className = 'log-item';

    const dot = document.createElement('span');
    dot.className = 'log-dot';
    dot.dataset.level = entry.level || 'info';

    const ts = document.createElement('span');
    ts.className = 'log-time';
    ts.textContent = formatLogTime(entry.ts);

    const msg = document.createElement('span');
    msg.className = 'log-msg';
    msg.textContent = entry.message || '';

    li.append(dot, ts, msg);
    return li;
  });

  el.logList.replaceChildren(...items);
}

function unitStatusTone(status) {
  if (status === 'AVAILABLE') return 'ok';
  if (status === 'UNDER_MAINTENANCE') return 'warn';
  if (status === 'RETIRED' || status === 'MISSING') return 'danger';
  return 'neutral';
}

function renderBackstageBench() {
  const st = appState.state;
  const units = Array.isArray(st?.units) ? st.units : [];

  if (units.length === 0) {
    el.unitsSummary.textContent = st?.health?.ok ? 'No units returned' : 'Disconnected';
    const note = document.createElement('p');
    note.className = 'empty-note';
    note.textContent = 'Connect to a running backend to inspect the 5 demo oscilloscopes.';
    el.unitList.replaceChildren(note);
  } else {
    const availCount = units.filter((u) => u.status === 'AVAILABLE').length;
    el.unitsSummary.textContent = `${availCount} / ${units.length} available`;

    const rows = units.map((u) => {
      const row = document.createElement('div');
      row.className = 'unit-row';

      const idGroup = document.createElement('div');
      idGroup.className = 'unit-id-group';

      const label = document.createElement('span');
      label.className = 'unit-label';
      label.textContent = u.label || `Unit ${u.index + 1}`;

      const serial = document.createElement('span');
      serial.className = 'unit-serial';
      serial.textContent = u.serialNumber || '';

      idGroup.append(label, serial);
      row.append(idGroup, makeBadge(u.status || 'UNKNOWN', unitStatusTone(u.status)));
      return row;
    });
    el.unitList.replaceChildren(...rows);
  }

  // Blocker chip
  const blockerCount = Number(st?.trackedBlockerCount ?? 0);
  if (blockerCount > 0) {
    el.blockerChip.hidden = false;
    el.blockerChip.textContent = `${blockerCount} no-substitute ${blockerCount === 1 ? 'blocker' : 'blockers'} active`;
  } else {
    el.blockerChip.hidden = true;
    el.blockerChip.textContent = '';
  }

  // Student bookings
  const bookings = Array.isArray(st?.studentBookings) ? st.studentBookings : [];
  const progress = st?.detectedStepProgress;
  if (bookings.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = st ? 'No active bookings for demo student.' : 'Waiting for state...';
    el.bookingList.replaceChildren(empty);
  } else {
    const cards = bookings.map((bk) => {
      const card = document.createElement('div');
      card.className = 'bench-card';

      const top = document.createElement('div');
      top.className = 'bench-card-top';

      const leftGroup = document.createElement('div');
      leftGroup.className = 'bench-card-meta';

      const idSpan = document.createElement('span');
      idSpan.className = 'mono';
      idSpan.textContent = `#${bk.id}`;
      leftGroup.appendChild(idSpan);

      if (progress?.bookingA?.id === bk.id) {
        leftGroup.appendChild(makeBadge('Booking A', 'ch-a'));
      } else if (progress?.bookingB?.id === bk.id) {
        leftGroup.appendChild(makeBadge('Booking B', 'ch-b'));
      }

      if (progress?.bookingB?.id === bk.id && progress?.bMovedToUnit2) {
        leftGroup.appendChild(makeBadge('Moved to Unit 2', 'ok'));
      }

      const statusTone = bk.status === 'CHECKED_OUT' ? 'ok' : bk.status === 'OVERDUE' ? 'danger' : 'ch-a';
      top.append(leftGroup, makeBadge(bk.status || 'CONFIRMED', statusTone));

      const detail = document.createElement('div');
      detail.className = 'bench-card-meta';

      const unitSpan = document.createElement('span');
      unitSpan.textContent = bk.unitLabel || `Asset #${bk.assetId}`;

      const slotSpan = document.createElement('span');
      slotSpan.className = 'mono';
      slotSpan.textContent = bk.slotFormatted || `${bk.startTime || ''}–${bk.endTime || ''}`;

      detail.append(unitSpan, slotSpan);
      card.append(top, detail);
      return card;
    });
    el.bookingList.replaceChildren(...cards);
  }

  // Open incidents
  const incidents = Array.isArray(st?.openIncidents) ? st.openIncidents : [];
  if (incidents.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = st ? 'No open incidents on demo units.' : 'Waiting for state...';
    el.incidentList.replaceChildren(empty);
  } else {
    const cards = incidents.map((inc) => {
      const card = document.createElement('div');
      card.className = 'bench-card';

      const top = document.createElement('div');
      top.className = 'bench-card-top';

      const leftGroup = document.createElement('div');
      leftGroup.className = 'bench-card-meta';

      const idSpan = document.createElement('span');
      idSpan.className = 'mono';
      idSpan.textContent = `#${inc.id}`;

      const unitSpan = document.createElement('span');
      unitSpan.textContent = inc.unitLabel || `Asset #${inc.assetId}`;

      leftGroup.append(idSpan, unitSpan);

      const badges = document.createElement('div');
      badges.className = 'bench-card-meta';
      const sevTone = inc.severity === 'HIGH' ? 'danger' : inc.severity === 'MEDIUM' ? 'warn' : 'neutral';
      badges.append(makeBadge(inc.severity || 'OPEN', sevTone), makeBadge(inc.status || 'OPEN', 'warn'));

      top.append(leftGroup, badges);
      card.appendChild(top);

      if (inc.description) {
        const desc = document.createElement('div');
        desc.className = 'ref-desc';
        desc.textContent = inc.description;
        card.appendChild(desc);
      }
      return card;
    });
    el.incidentList.replaceChildren(...cards);
  }
}

function renderReferencePanel() {
  for (const btn of el.tabButtons) {
    const selected = btn.dataset.tab === appState.activeTab;
    btn.setAttribute('aria-selected', String(selected));
  }
  for (const [tabKey, panel] of Object.entries(el.tabPanels)) {
    panel.hidden = tabKey !== appState.activeTab;
  }

  const busy = Boolean(appState.busyAction) || appState.inFlightPosts > 0;
  const drv = appState.driver;
  const baseUrl = appState.config?.baseUrl;

  // Variants tab: all 4 VARIANTS + P4 prep + Seed demo catalog utility
  const variantNodes = [];

  for (const variant of appState.variants) {
    const card = document.createElement('div');
    card.className = 'ref-card';

    const title = document.createElement('h4');
    title.className = 'ref-title';
    title.textContent = variant.title;

    const desc = document.createElement('p');
    desc.className = 'ref-desc';
    desc.textContent = variant.summary;

    const actions = document.createElement('div');
    actions.className = 'ref-actions';

    if (variant.action === 'nosub') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.disabled = busy;
      btn.textContent =
        appState.busyAction === 'variant-nosub' ? 'Blocking...' : 'Block substitutes (Units 2-5)';
      btn.addEventListener('click', () => {
        runAction('variant-nosub', '/api/action/variant-nosub', {}, 'Blocked Units 2-5 at booking B time.');
      });
      actions.appendChild(btn);
    } else if (variant.action === 'simulator') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.disabled = busy || !drv?.available || !drv?.launched;
      btn.title = drv?.launched
        ? 'Navigate Window B to Maintenance simulator'
        : 'Launch windows first, or use the deep link';
      btn.textContent = 'Open in Window B';
      btn.addEventListener('click', () => {
        runDriverVariant('simulator');
      });
      actions.appendChild(btn);

      const fallbackHref = buildSafePageUrl(baseUrl, '/admin/maintenance-simulator');
      if (fallbackHref) {
        const link = document.createElement('a');
        link.className = 'btn btn-quiet btn-sm';
        link.href = fallbackHref;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open /admin/maintenance-simulator';
        actions.appendChild(link);
      }
    } else if (variant.action === 'student-report') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.disabled = busy || !drv?.available || !drv?.launched;
      btn.title = drv?.launched
        ? 'Open student Report a problem dialog in Window A'
        : 'Launch windows first, or use the deep link';
      btn.textContent = 'Open in Window A';
      btn.addEventListener('click', () => {
        runDriverVariant('student-report');
      });
      actions.appendChild(btn);

      const fallbackHref = buildSafePageUrl(baseUrl, '/reservations');
      if (fallbackHref) {
        const link = document.createElement('a');
        link.className = 'btn btn-quiet btn-sm';
        link.href = fallbackHref;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open /reservations';
        actions.appendChild(link);
      }
    } else {
      const regHref = buildSafePageUrl(baseUrl, '/register');
      if (regHref) {
        const link = document.createElement('a');
        link.className = 'btn btn-quiet btn-sm';
        link.href = regHref;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open /register';
        actions.appendChild(link);
      }
    }

    card.append(title, desc);
    if (actions.childElementCount > 0) {
      card.appendChild(actions);
    }
    variantNodes.push(card);
  }

  // P4 Equipment health prep card + Seed demo catalog utility card
  const p4Card = document.createElement('div');
  p4Card.className = 'ref-card';
  const p4Title = document.createElement('h4');
  p4Title.className = 'ref-title';
  p4Title.textContent = 'Step 10 prep (P4 Equipment health)';
  const p4Desc = document.createElement('p');
  p4Desc.className = 'ref-desc';
  p4Desc.textContent =
    'Reports and resolves 2 LOW incidents on Unit 1 so Step 3 becomes its 3rd failure and Equipment health flags Unit 1 as INSPECT.';
  const p4Actions = document.createElement('div');
  p4Actions.className = 'ref-actions';
  const p4Btn = document.createElement('button');
  p4Btn.type = 'button';
  p4Btn.className = 'btn btn-secondary btn-sm';
  p4Btn.disabled = busy;
  p4Btn.textContent =
    appState.busyAction === 'variant-p4' ? 'Preparing P4...' : 'Setup P4 (2 LOW incidents)';
  p4Btn.addEventListener('click', () => {
    runAction('variant-p4', '/api/action/variant-p4', {}, 'P4 setup complete (2 LOW incidents resolved on Unit 1).');
  });
  const seedBtn = document.createElement('button');
  seedBtn.type = 'button';
  seedBtn.className = 'btn btn-quiet btn-sm';
  seedBtn.disabled = busy;
  seedBtn.textContent =
    appState.busyAction === 'seed' ? 'Seeding...' : 'Seed demo catalog';
  seedBtn.addEventListener('click', () => {
    runSeedAction();
  });
  p4Actions.append(p4Btn, seedBtn);
  p4Card.append(p4Title, p4Desc, p4Actions);
  variantNodes.push(p4Card);

  el.variantList.replaceChildren(...variantNodes);

  // Plan B tab
  const planbNodes = appState.planB.map((item) => {
    const card = document.createElement('div');
    card.className = 'ref-card';

    const title = document.createElement('h4');
    title.className = 'ref-title';
    title.textContent = item.symptom;

    const cause = document.createElement('p');
    cause.className = 'ref-desc';
    const causeLbl = document.createElement('span');
    causeLbl.className = 'planb-row-label';
    causeLbl.textContent = 'Cause: ';
    cause.append(causeLbl, document.createTextNode(item.cause));

    const plan = document.createElement('p');
    plan.className = 'ref-desc';
    const planLbl = document.createElement('span');
    planLbl.className = 'planb-row-label';
    planLbl.textContent = 'Plan B: ';
    plan.append(planLbl, document.createTextNode(item.planB));

    card.append(title, cause, plan);
    return card;
  });
  el.planbList.replaceChildren(...planbNodes);

  // Who answers tab
  const whoNodes = appState.whoAnswers.map((item) => {
    const card = document.createElement('div');
    card.className = 'who-card';

    const topic = document.createElement('span');
    topic.className = 'who-topic';
    topic.textContent = item.topic;

    card.append(topic, makeBadge(item.owner, 'ch-a'));
    return card;
  });
  el.whoList.replaceChildren(...whoNodes);
}

function renderDockBar() {
  const focusedDockStep = getFocusedStepIn(el.dockStepStrip);
  const steps = appState.steps;
  const total = steps.length || 12;
  const step = steps.find((s) => s.num === appState.currentStepNum) || steps[0];
  const st = appState.state;
  const drv = appState.driver;
  const progress = st?.detectedStepProgress;
  const busy = Boolean(appState.busyAction) || appState.inFlightPosts > 0;

  const ch = step?.window || 'NONE';
  el.dockBar.dataset.channel = ch;
  el.dockStepCounter.textContent = step ? `Step ${step.num}/${total}` : 'Step 0/12';
  el.dockChannelBadge.dataset.channel = ch;
  el.dockChannelBadge.textContent = dockChannelLabel(ch);

  el.dockStepTitle.textContent = step ? step.title : 'Waiting for demo steps...';
  el.dockStepTitle.title = step ? step.title : '';

  const milestone = step ? getStepMilestone(step, progress, drv) : null;
  if (milestone) {
    el.dockMilestoneBadge.hidden = false;
    el.dockMilestoneBadge.dataset.verified = String(Boolean(milestone.verified));
    el.dockMilestoneBadge.textContent = milestone.label;
  } else {
    el.dockMilestoneBadge.hidden = true;
    el.dockMilestoneBadge.textContent = '';
  }

  const verdict = st?.verdict;
  if (!verdict) {
    el.dockVerdictPill.dataset.tone = 'neutral';
    el.dockVerdictPill.textContent = 'Checking';
  } else if (verdict === 'READY_FOR_DEMO') {
    el.dockVerdictPill.dataset.tone = 'ok';
    el.dockVerdictPill.textContent = 'Ready';
  } else if (verdict === 'READY_FOR_PREP') {
    el.dockVerdictPill.dataset.tone = 'warn';
    el.dockVerdictPill.textContent = 'Prep ready';
  } else {
    el.dockVerdictPill.dataset.tone = 'danger';
    el.dockVerdictPill.textContent = 'Not ready';
  }
  el.dockVerdictPill.title =
    Array.isArray(st?.reasons) && st.reasons.length > 0 ? st.reasons.join(' · ') : el.dockVerdictPill.textContent;

  const ac = st?.autoCheckout;
  if (ac?.armed) {
    el.dockAutoCheckoutChip.hidden = false;
    el.dockAutoCheckoutChip.title = `Booking #${ac.bookingId} check-out opens at ${ac.openHhmm}`;
  } else {
    el.dockAutoCheckoutChip.hidden = true;
  }

  if (drv?.launched) {
    el.dockBtnWindows.textContent = appState.busyAction === 'windows' ? 'Closing...' : 'Close';
    el.dockBtnWindows.disabled = busy;
    el.dockBtnWindows.title = 'Close demo windows A & B';
  } else {
    el.dockBtnWindows.textContent = appState.busyAction === 'windows' ? 'Launching...' : 'Launch';
    el.dockBtnWindows.disabled = busy || !drv?.available;
    el.dockBtnWindows.title = drv?.available
      ? 'Launch Windows A (Student) and B (Admin)'
      : 'Playwright unavailable';
  }

  el.dockBtnReset.disabled = busy;
  el.dockBtnReset.textContent = appState.busyAction === 'reset' ? 'Resetting...' : 'Reset';
  el.dockLinkFullTab.hidden = !isDockQuery;

  // Talking cue (falls back to click instructions for silent Step 11)
  if (!step) {
    el.dockSay.textContent = '';
    el.dockSay.title = '';
  } else {
    const hasSay = Boolean(step.say && step.say !== '—');
    const prefix = document.createElement('span');
    prefix.className = 'dock-say-prefix';
    prefix.textContent = hasSay ? 'Say' : 'Click';
    const cueBody = hasSay ? step.say : step.click || '—';
    el.dockSay.replaceChildren(prefix, document.createTextNode(cueBody));
    el.dockSay.title = cueBody;
  }

  // Inline status line: latest Drive step outcome, active global feedback/error, or Watch for summary
  const storedResult = step ? appState.stepResultsByNum.get(step.num) : null;
  if (storedResult) {
    el.dockStatusLine.dataset.tone = storedResult.tone || 'info';
    el.dockStatusLine.textContent = storedResult.message;
  } else if (appState.feedback && (appState.feedback.tone === 'error' || appState.dockActionNoticeActive)) {
    el.dockStatusLine.dataset.tone = appState.feedback.tone || 'info';
    el.dockStatusLine.textContent = appState.feedback.message;
  } else if (step?.watchFor && step.watchFor !== '—') {
    el.dockStatusLine.dataset.tone = 'neutral';
    el.dockStatusLine.textContent = `Watch for: ${step.watchFor}`;
  } else {
    el.dockStatusLine.dataset.tone = 'neutral';
    el.dockStatusLine.textContent = step?.click ? `Click: ${step.click}` : 'Ready';
  }
  el.dockStatusLine.title = el.dockStatusLine.textContent;

  if (step?.drivable) {
    el.dockBtnDrive.dataset.channel = ch === 'B' ? 'B' : 'A';
    el.dockBtnDrive.textContent = appState.busyAction === `step-${step.num}` ? 'Driving...' : 'Drive step (D)';
    el.dockBtnDrive.disabled = busy || !drv?.available || !drv?.launched;
    el.dockBtnDrive.title = !drv?.available
      ? 'Playwright unavailable — use Open full tab'
      : !drv?.launched
        ? 'Click Launch above first'
        : `Drive step ${step.num} in Window ${ch} (D)`;
  } else {
    el.dockBtnDrive.dataset.channel = 'NONE';
    el.dockBtnDrive.textContent = 'Pause (~2 s)';
    el.dockBtnDrive.disabled = true;
    el.dockBtnDrive.title = 'Observer pause step — wait ~2 s, then press Next';
  }

  el.dockBtnPrev.disabled = !step || step.num <= 1;
  el.dockBtnNext.disabled = !step || step.num >= total;

  const stepDots = steps.map((s) => {
    const m = getStepMilestone(s, progress, drv);
    const verified = Boolean(m?.verified);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dock-step-btn';
    btn.dataset.step = String(s.num);
    btn.dataset.channel = s.window || 'NONE';
    if (s.num === appState.currentStepNum) {
      btn.setAttribute('aria-current', 'step');
    }
    btn.title = m ? `${s.num}. ${s.title} (${m.label})` : `${s.num}. ${s.title}`;
    btn.setAttribute('aria-label', `Step ${s.num}: ${s.title}`);

    const numSpan = document.createElement('span');
    numSpan.textContent = String(s.num);
    btn.appendChild(numSpan);

    if (verified) {
      const dot = document.createElement('span');
      dot.className = 'dock-verified-dot';
      btn.appendChild(dot);
    }

    btn.addEventListener('click', () => {
      selectStep(s.num);
    });
    return btn;
  });
  el.dockStepStrip.replaceChildren(...stepDots);
  restoreFocusedStep(stepDots, focusedDockStep);
}

function renderAll() {
  renderTopStrip();
  renderBanners();
  renderActiveCueCard();
  renderCueRail();
  renderLogs();
  renderBackstageBench();
  renderReferencePanel();
  renderDockBar();
}

function selectStep(stepNum) {
  const maxStep = appState.steps.length || 12;
  const clamped = Math.max(1, Math.min(maxStep, stepNum));
  if (clamped !== appState.currentStepNum) {
    appState.currentStepNum = clamped;
    appState.dockActionNoticeActive = false;
    renderActiveCueCard();
    renderCueRail();
    renderDockBar();
  }
}

async function runAction(actionKey, endpoint, body, successMsg) {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  appState.busyAction = actionKey;
  renderAll();
  try {
    const data = await postJson(endpoint, body);
    applyPayload(data);
    if (actionKey === 'prep' || actionKey === 'reset') {
      appState.stepResultsByNum.clear();
    }
    setFeedback('ok', successMsg);
  } catch (err) {
    setFeedback('error', err?.message || 'Action failed');
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function runSeedAction() {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  appState.busyAction = 'seed';
  renderAll();
  try {
    const data = await postJson('/api/action/seed', {});
    applyPayload(data);
    const created = data?.seed?.created ?? 0;
    const existed = data?.seed?.existed ?? 0;
    setFeedback('ok', `Demo catalog seeded: ${created} created, ${existed} already present.`);
  } catch (err) {
    setFeedback('error', `Seed failed: ${err?.message || 'unknown error'}`);
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function runPrepareDemo() {
  const payload = { resetIfDirty: true };
  if (appState.prepOverrides.date.trim()) payload.date = appState.prepOverrides.date.trim();
  if (appState.prepOverrides.a.trim()) payload.a = appState.prepOverrides.a.trim();
  if (appState.prepOverrides.b.trim()) payload.b = appState.prepOverrides.b.trim();
  await runAction('prep', '/api/action/prep', payload, 'Demo prepared: Booking A & Booking B ready on Unit 1.');
}

async function runToggleWindows({ keepDock = false } = {}) {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  const isLaunched = Boolean(appState.driver?.launched);
  const inDockMode = document.body.classList.contains('dock-mode');
  const endpoint = isLaunched ? '/api/driver/close' : '/api/driver/launch';
  const body = isLaunched && (keepDock || inDockMode) ? { keepDock: true } : {};
  const okMsg = isLaunched
    ? 'Closed Playwright demo windows.'
    : inDockMode
      ? 'Launched Window A (Student) and Window B (Admin).'
      : 'Launched Window A (Student) and Window B (Admin). Click Dock strip for bottom presenter bar.';

  appState.busyAction = 'windows';
  renderAll();
  try {
    const data = await postJson(endpoint, body);
    applyPayload(data);
    appState.stepResultsByNum.clear();
    setFeedback('ok', okMsg);
  } catch (err) {
    setFeedback('error', err?.message || 'Browser window operation failed');
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function runToggleDockWindow() {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  const isOpen = Boolean(appState.driver?.dockOpen);
  const endpoint = isOpen ? '/api/driver/dock-close' : '/api/driver/dock';

  appState.busyAction = 'dock';
  renderAll();
  try {
    const data = await postJson(endpoint, {});
    applyPayload(data);
    if (data?.result && data.result.ok === false) {
      setFeedback('error', data.result.message || 'Could not open Chrome dock strip.');
    } else {
      setFeedback(
        'ok',
        isOpen ? 'Closed bottom dock strip.' : 'Opened bottom dock strip below Windows A & B.',
      );
    }
  } catch (err) {
    setFeedback('error', err?.message || 'Dock window operation failed');
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function runDriveCurrentStep() {
  const step = appState.steps.find((s) => s.num === appState.currentStepNum);
  if (!step || !step.drivable) return;
  if (appState.busyAction || appState.inFlightPosts > 0) return;

  if (!appState.driver?.available) {
    appState.stepResultsByNum.set(step.num, {
      tone: 'warn',
      message: 'Playwright is not available — use the Open page link for manual mode.',
    });
    renderActiveCueCard();
    renderDockBar();
    return;
  }
  if (!appState.driver?.launched) {
    appState.stepResultsByNum.set(step.num, {
      tone: 'warn',
      message: 'Windows are not open — click Launch windows in the top bar first.',
    });
    renderActiveCueCard();
    renderDockBar();
    return;
  }

  appState.busyAction = `step-${step.num}`;
  renderAll();
  try {
    const data = await postJson('/api/driver/step', { step: step.num });
    applyPayload(data);
    const result = data?.result;
    if (result?.ok) {
      appState.stepResultsByNum.set(step.num, {
        tone: 'ok',
        message: result.message || `Drove step ${step.num}.`,
      });
      await refreshState({ quiet: true });
    } else {
      appState.stepResultsByNum.set(step.num, {
        tone: 'warn',
        message: result?.message || `Step ${step.num} could not be driven.`,
      });
    }
  } catch (err) {
    appState.stepResultsByNum.set(step.num, {
      tone: 'error',
      message: err?.message || `Step ${step.num} failed`,
    });
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function runDriverVariant(kind) {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  appState.busyAction = `variant-${kind}`;
  renderAll();
  try {
    const data = await postJson('/api/driver/variant', { kind });
    applyPayload(data);
    const result = data?.result;
    if (result?.ok) {
      setFeedback('ok', result.message || `Executed variant ${kind}.`);
    } else {
      setFeedback('error', result?.message || `Variant ${kind} did not complete.`);
    }
  } catch (err) {
    setFeedback('error', err?.message || 'Driver variant failed');
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

async function switchTarget(nextTarget) {
  if (appState.config?.target === nextTarget) return;
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  appState.busyAction = 'config';
  renderAll();
  try {
    const data = await postJson('/api/config', { target: nextTarget });
    applyPayload(data);
    appState.stepResultsByNum.clear();
    setFeedback('info', `Switched target to ${nextTarget.toUpperCase()}.`);
  } catch (err) {
    setFeedback('error', err?.message || 'Failed to switch target');
  } finally {
    appState.busyAction = null;
    renderAll();
  }
}

function clearSettingsPasswords() {
  el.cfgAdminPassword.value = '';
  el.cfgStudentPassword.value = '';
}

function openSettingsDialog() {
  const cfg = appState.config || {};
  const targetLabel = cfg.target === 'local' ? 'Local' : 'AWS';
  el.settingsTargetNote.textContent =
    `Target: ${targetLabel}. Credentials stay strictly in local server memory and are never saved in browser storage.`;

  el.cfgBaseUrl.value = cfg.baseUrl || '';
  el.cfgAdminEmail.value = '';
  el.cfgAdminEmail.placeholder = cfg.adminEmailMasked
    ? `Current: ${cfg.adminEmailMasked} (leave blank to keep)`
    : 'admin@campus.test';
  el.cfgStudentEmail.value = '';
  el.cfgStudentEmail.placeholder = cfg.studentEmailMasked
    ? `Current: ${cfg.studentEmailMasked} (leave blank to keep)`
    : 'student1@campus.test';

  clearSettingsPasswords();

  el.prepDate.value = appState.prepOverrides.date;
  el.prepA.value = appState.prepOverrides.a;
  el.prepB.value = appState.prepOverrides.b;

  el.settingsError.hidden = true;
  el.settingsError.textContent = '';

  el.settingsDialog.showModal();
}

function validatePrepOverrides(date, a, b) {
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return 'Date override must use YYYY-MM-DD format.';
  }
  if (a && !/^\d{2}:(?:00|30)$/.test(a)) {
    return 'Booking A override must use HH:MM on :00 or :30.';
  }
  if (b && !/^\d{2}:(?:00|30)$/.test(b)) {
    return 'Booking B override must use HH:MM on :00 or :30.';
  }
  return null;
}

async function handleSaveSettings(event) {
  event.preventDefault();
  if (appState.busyAction || appState.inFlightPosts > 0) return;

  const dateVal = el.prepDate.value.trim();
  const aVal = el.prepA.value.trim();
  const bVal = el.prepB.value.trim();
  const prepError = validatePrepOverrides(dateVal, aVal, bVal);
  if (prepError) {
    el.settingsError.hidden = false;
    el.settingsError.textContent = prepError;
    return;
  }

  const baseUrlVal = el.cfgBaseUrl.value.trim();
  const adminEmailVal = el.cfgAdminEmail.value.trim();
  const adminPasswordVal = el.cfgAdminPassword.value;
  const studentEmailVal = el.cfgStudentEmail.value.trim();
  const studentPasswordVal = el.cfgStudentPassword.value;

  const currentUrl = appState.config?.baseUrl || '';
  const hasConfigChanges =
    (baseUrlVal !== '' && baseUrlVal.replace(/\/+$/, '') !== currentUrl) ||
    adminEmailVal !== '' ||
    adminPasswordVal !== '' ||
    studentEmailVal !== '' ||
    studentPasswordVal !== '';

  appState.prepOverrides = { date: dateVal, a: aVal, b: bVal };

  if (!hasConfigChanges) {
    clearSettingsPasswords();
    el.settingsDialog.close();
    setFeedback('info', 'Updated in-memory Prepare demo slot overrides.');
    return;
  }

  const payload = {};
  if (baseUrlVal && baseUrlVal.replace(/\/+$/, '') !== currentUrl) {
    payload.baseUrl = baseUrlVal;
  }
  if (adminEmailVal) payload.adminEmail = adminEmailVal;
  if (adminPasswordVal) payload.adminPassword = adminPasswordVal;
  if (studentEmailVal) payload.studentEmail = studentEmailVal;
  if (studentPasswordVal) payload.studentPassword = studentPasswordVal;

  appState.busyAction = 'config';
  el.btnSaveSettings.disabled = true;
  el.settingsError.hidden = true;
  try {
    const data = await postJson('/api/config', payload);
    applyPayload(data);
    clearSettingsPasswords();
    el.settingsDialog.close();
    setFeedback('ok', 'Configuration updated in server memory.');
  } catch (err) {
    clearSettingsPasswords();
    el.settingsError.hidden = false;
    el.settingsError.textContent = err?.message || 'Failed to save configuration';
  } finally {
    appState.busyAction = null;
    el.btnSaveSettings.disabled = false;
    renderAll();
  }
}

async function handleReloadAutoConfig() {
  if (appState.busyAction || appState.inFlightPosts > 0) return;
  const target = appState.config?.target === 'local' ? 'local' : 'aws';
  appState.busyAction = 'config';
  el.btnReloadConfig.disabled = true;
  el.settingsError.hidden = true;
  try {
    const data = await postJson('/api/config', { target, reload: true });
    applyPayload(data);
    clearSettingsPasswords();
    el.cfgBaseUrl.value = appState.config?.baseUrl || '';
    el.cfgAdminEmail.value = '';
    el.cfgStudentEmail.value = '';
    el.cfgAdminEmail.placeholder = appState.config?.adminEmailMasked
      ? `Current: ${appState.config.adminEmailMasked} (leave blank to keep)`
      : 'admin@campus.test';
    el.cfgStudentEmail.placeholder = appState.config?.studentEmailMasked
      ? `Current: ${appState.config.studentEmailMasked} (leave blank to keep)`
      : 'student1@campus.test';
    setFeedback('info', `Reloaded auto-discovered ${target.toUpperCase()} configuration.`);
  } catch (err) {
    el.settingsError.hidden = false;
    el.settingsError.textContent = err?.message || 'Reload failed';
  } finally {
    appState.busyAction = null;
    el.btnReloadConfig.disabled = false;
    renderAll();
  }
}

function shouldIgnoreShortcut(target) {
  if (el.settingsDialog?.open) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], dialog[open]')) {
    return true;
  }
  return false;
}

function wireEvents() {
  el.btnTargetAws.addEventListener('click', () => switchTarget('aws'));
  el.btnTargetLocal.addEventListener('click', () => switchTarget('local'));
  el.btnOpenSettings.addEventListener('click', openSettingsDialog);

  el.btnPrep.addEventListener('click', runPrepareDemo);
  el.btnReset.addEventListener('click', () => {
    runAction('reset', '/api/action/reset', {}, 'Demo state reset cleanly.');
  });
  el.btnWindows.addEventListener('click', () => runToggleWindows({ keepDock: false }));
  el.btnPopDock.addEventListener('click', runToggleDockWindow);
  el.btnToggleDock.addEventListener('click', () => {
    const inDock = document.body.classList.toggle('dock-mode');
    setDockMode(inDock, { transferFocus: true });
  });
  el.btnRefresh.addEventListener('click', () => refreshState({ quiet: false }));

  el.dockBtnWindows.addEventListener('click', () => runToggleWindows({ keepDock: true }));
  el.dockBtnReset.addEventListener('click', () => {
    runAction('reset', '/api/action/reset', {}, 'Demo state reset cleanly.');
  });
  el.dockBtnFullView.addEventListener('click', () => setDockMode(false, { transferFocus: true }));
  el.dockBtnDrive.addEventListener('click', runDriveCurrentStep);
  el.dockBtnPrev.addEventListener('click', () => selectStep(appState.currentStepNum - 1));
  el.dockBtnNext.addEventListener('click', () => selectStep(appState.currentStepNum + 1));

  el.btnCheckoutNow.addEventListener('click', () => {
    runAction('checkout', '/api/action/checkout', {}, 'Booking A checked out.');
  });
  el.btnCancelAutoCheckout.addEventListener('click', () => {
    runAction('cancel-autocheckout', '/api/action/cancel-autocheckout', {}, 'Auto-checkout timer cancelled.');
  });

  el.btnDismissFeedback.addEventListener('click', () => setFeedback(null, ''));
  el.btnBannerSeed.addEventListener('click', runSeedAction);

  el.btnDriveStep.addEventListener('click', runDriveCurrentStep);
  el.btnPrevStep.addEventListener('click', () => selectStep(appState.currentStepNum - 1));
  el.btnNextStep.addEventListener('click', () => selectStep(appState.currentStepNum + 1));

  for (const tabBtn of el.tabButtons) {
    tabBtn.addEventListener('click', () => {
      appState.activeTab = tabBtn.dataset.tab || 'variants';
      renderReferencePanel();
    });
  }

  el.settingsForm.addEventListener('submit', handleSaveSettings);
  el.btnReloadConfig.addEventListener('click', handleReloadAutoConfig);
  el.btnClearPrep.addEventListener('click', () => {
    el.prepDate.value = '';
    el.prepA.value = '';
    el.prepB.value = '';
    appState.prepOverrides = { date: '', a: '', b: '' };
    el.settingsError.hidden = true;
  });
  el.btnCancelSettings.addEventListener('click', () => {
    clearSettingsPasswords();
    el.settingsDialog.close();
  });
  el.btnCloseSettings.addEventListener('click', () => {
    clearSettingsPasswords();
    el.settingsDialog.close();
  });
  let dialogPointerDownOnBackdrop = false;
  el.settingsDialog.addEventListener('close', () => {
    dialogPointerDownOnBackdrop = false;
    clearSettingsPasswords();
  });
  el.settingsDialog.addEventListener('pointerdown', (event) => {
    dialogPointerDownOnBackdrop = event.target === el.settingsDialog;
  });
  el.settingsDialog.addEventListener('click', (event) => {
    if (event.target === el.settingsDialog && dialogPointerDownOnBackdrop) {
      el.settingsDialog.close();
    }
    dialogPointerDownOnBackdrop = false;
  });

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (shouldIgnoreShortcut(event.target)) return;

    if (event.code === 'Space') {
      if (
        event.target instanceof Element &&
        event.target.closest('button, a[href], summary, [role="button"], [role="tab"]')
      ) {
        return;
      }
      event.preventDefault();
      selectStep(appState.currentStepNum + 1);
      return;
    }

    if (event.key === 'ArrowRight') {
      selectStep(appState.currentStepNum + 1);
      return;
    }

    if (event.key === 'ArrowLeft') {
      selectStep(appState.currentStepNum - 1);
      return;
    }

    if (event.key === 'd' || event.key === 'D') {
      const step = appState.steps.find((s) => s.num === appState.currentStepNum);
      if (step?.drivable && !appState.busyAction && appState.inFlightPosts === 0) {
        runDriveCurrentStep();
      }
      return;
    }

    if (event.key === 'r' || event.key === 'R') {
      if (!appState.busyAction && appState.inFlightPosts === 0) {
        refreshState({ quiet: false });
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearPollTimer();
      stopCountdownTimer();
    } else if (!appState.unloaded) {
      syncCountdownTimer();
      if (appState.inFlightPosts === 0) {
        refreshState({ quiet: true });
      }
    }
  });

  window.addEventListener('pagehide', cleanupTimers);
  window.addEventListener('beforeunload', cleanupTimers);
}

async function init() {
  if (isDockQuery) {
    document.body.classList.add('dock-mode');
  }
  renderDockModeButton();
  wireEvents();
  try {
    const boot = await getJson('/api/bootstrap');
    applyPayload(boot);
    renderAll();
    await refreshState({ quiet: true });
  } catch (err) {
    setFeedback('error', `Failed to load cockpit bootstrap: ${err?.message || 'unknown error'}`);
    renderAll();
  } finally {
    schedulePoll();
  }
}

init();
