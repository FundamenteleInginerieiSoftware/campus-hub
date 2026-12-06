// Campus Hub wall-clock time helpers for Europe/Bucharest (Calin's common/time Clock zone).
// Keeps all slot arithmetic identical to Calin's ReservationSlotValidator and ReservationDeskService
// without spawning shell `date` subprocesses.

export const CAMPUS_TZ = 'Europe/Bucharest';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

const CHECKOUT_EARLY_MIN = 15;
const CHECKOUT_GRACE_MIN = 30;
const MAX_ADVANCE_DAYS = 14;
const OPEN_MINUTES = 8 * 60;
const CLOSE_MINUTES = 20 * 60;
const MIN_DURATION_MIN = 30;
const MAX_DURATION_MIN = 240;

const B_CANDIDATE_TIMES = ['16:00', '17:00', '18:00', '19:00'];

const WEEKDAY_MAP = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ISO_LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_STEP_RE = /^([01]\d|2[0-3]):(00|30)$/;

const campusFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function pad2(n) {
  return String(n).padStart(2, '0');
}

function addDaysToIsoDate(isoDate, deltaDays) {
  const m = ISO_DATE_RE.exec(isoDate);
  if (!m) throw new Error(`Invalid YYYY-MM-DD date: ${isoDate}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function assertValidCalendarDate(year, month, day, raw) {
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${raw}`);
  }
}

export function toCampusParts(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    throw new TypeError(`Invalid date value: ${date}`);
  }

  const raw = {};
  for (const part of campusFormatter.formatToParts(d)) {
    if (part.type !== 'literal') raw[part.type] = part.value;
  }

  const year = Number(raw.year);
  const month = Number(raw.month);
  const day = Number(raw.day);
  const hour = Number(raw.hour) % 24;
  const minute = Number(raw.minute);
  const second = Number(raw.second);
  const weekday = WEEKDAY_MAP[raw.weekday];

  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    second,
    isoDate: `${raw.year}-${pad2(month)}-${pad2(day)}`,
    hhmm: `${pad2(hour)}:${pad2(minute)}`,
  };
}

export function campusIsoToUtcMs(isoLocal) {
  if (typeof isoLocal !== 'string') {
    throw new TypeError('Campus ISO timestamp must be a string');
  }
  const m = ISO_LOCAL_RE.exec(isoLocal);
  if (!m) {
    throw new Error(`Invalid campus ISO timestamp (expected YYYY-MM-DDTHH:MM:SS): ${isoLocal}`);
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);

  assertValidCalendarDate(year, month, day, isoLocal);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new Error(`Invalid time-of-day in timestamp: ${isoLocal}`);
  }

  // Refine UTC estimate twice using the actual Europe/Bucharest offset at each probe instant
  // so EET (UTC+2) / EEST (UTC+3) transitions resolve without shelling out to TZ=Europe/Bucharest date.
  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const wallMsAt = (utcMs) => {
    const p = toCampusParts(new Date(utcMs));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  };

  const t1 = wallUtcMs - (wallMsAt(wallUtcMs) - wallUtcMs);
  const t2 = wallUtcMs - (wallMsAt(t1) - t1);

  if (wallMsAt(t2) !== wallUtcMs) {
    throw new Error(`Non-existent ${CAMPUS_TZ} local time (DST spring-forward gap): ${isoLocal}`);
  }
  return t2;
}

export function utcMsToCampusIso(ms) {
  const p = toCampusParts(new Date(ms));
  return `${p.isoDate}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

export function formatSlot(startIso, endIso) {
  const s = toCampusParts(new Date(campusIsoToUtcMs(startIso)));
  const e = toCampusParts(new Date(campusIsoToUtcMs(endIso)));
  return `${WEEKDAY_NAMES[s.weekday - 1]} ${s.day} ${MONTH_NAMES[s.month - 1]} ${s.hhmm}-${e.hhmm}`;
}

// Mirrors Calin's ReservationSlotValidator rules so the cockpit rejects bad slots before calling the API.
export function validateSlot(startIso, endIso, nowMs = Date.now()) {
  let startMs;
  let endMs;
  try {
    startMs = campusIsoToUtcMs(startIso);
    endMs = campusIsoToUtcMs(endIso);
  } catch (err) {
    return err.message;
  }

  if (endMs <= startMs) {
    return 'End time must be after start time';
  }

  const s = toCampusParts(new Date(startMs));
  const e = toCampusParts(new Date(endMs));

  if (s.weekday >= 6) {
    return `${WEEKDAY_NAMES[s.weekday - 1]} ${s.day} ${MONTH_NAMES[s.month - 1]} is a weekend day: bookings are Monday to Friday only`;
  }
  if (s.isoDate !== e.isoDate) {
    return 'Start and end times must be on the same campus day';
  }

  const startMin = s.hour * 60 + s.minute;
  const endMin = e.hour * 60 + e.minute;
  if (startMin < OPEN_MINUTES || endMin > CLOSE_MINUTES) {
    return `${formatSlot(startIso, endIso)} is outside opening hours (08:00-20:00)`;
  }

  if (
    s.second !== 0 ||
    e.second !== 0 ||
    (s.minute !== 0 && s.minute !== 30) ||
    (e.minute !== 0 && e.minute !== 30)
  ) {
    return 'Start and end times must be aligned to :00 or :30';
  }

  const durationMin = Math.round((endMs - startMs) / MS_PER_MINUTE);
  if (durationMin < MIN_DURATION_MIN || durationMin > MAX_DURATION_MIN) {
    return 'Reservation duration must be between 30 minutes and 4 hours';
  }

  if (startMs < nowMs) {
    return `${formatSlot(startIso, endIso)} starts in the past`;
  }
  // Compute the 14-day horizon in campus wall-clock time (+14 calendar days at the same HH:MM:SS)
  // so it matches Calin's ReservationSlotValidator.validateHorizon (now.plusDays(14)) across EU DST weeks.
  const nowParts = toCampusParts(new Date(nowMs));
  const horizonDay = addDaysToIsoDate(nowParts.isoDate, MAX_ADVANCE_DAYS);
  const horizonIso = `${horizonDay}T${pad2(nowParts.hour)}:${pad2(nowParts.minute)}:${pad2(nowParts.second)}`;
  let horizonMs;
  try {
    horizonMs = campusIsoToUtcMs(horizonIso);
  } catch {
    // Only reached if now + 14d lands inside the 1h spring-forward gap (Sunday 03:00-03:59);
    // that clock jump resumes immediately at 04:00 EEST, preserving the exact Mon-Fri cutoff.
    horizonMs = campusIsoToUtcMs(`${horizonDay}T04:00:00`);
  }
  if (startMs > horizonMs) {
    return `${formatSlot(startIso, endIso)} is more than 14 days ahead`;
  }

  return null;
}

function nextHalfHourStartIso(day, nowMs) {
  const stepMs = 30 * MS_PER_MINUTE;
  let candMs = Math.ceil((nowMs + 10 * MS_PER_MINUTE) / stepMs) * stepMs;
  const openMs = campusIsoToUtcMs(`${day}T08:00:00`);
  if (candMs < openMs) candMs = openMs;
  return utcMsToCampusIso(candMs);
}

function nextWeekdayIsoDate(isoDate) {
  let next = addDaysToIsoDate(isoDate, 1);
  while (toCampusParts(new Date(campusIsoToUtcMs(`${next}T12:00:00`))).weekday >= 6) {
    next = addDaysToIsoDate(next, 1);
  }
  return next;
}

function oneHourEndIso(startIso) {
  return utcMsToCampusIso(campusIsoToUtcMs(startIso) + MS_PER_HOUR);
}

function validDefaultBCandidates(day, aEndMs, nowMs) {
  const out = [];
  for (const hhmm of B_CANDIDATE_TIMES) {
    const start = `${day}T${hhmm}:00`;
    const end = oneHourEndIso(start);
    if (campusIsoToUtcMs(start) >= aEndMs && validateSlot(start, end, nowMs) === null) {
      out.push({ start, end });
    }
  }
  return out;
}

export function chooseDefaultSlots(nowMs = Date.now(), opts = {}) {
  const { date, a, b } = opts ?? {};

  if (a !== undefined && a !== null && a !== '') {
    if (typeof a !== 'string' || !HHMM_STEP_RE.test(a)) {
      throw new Error(`Booking A start must be HH:MM on a :00 or :30 mark (got "${a}")`);
    }
  }
  if (b !== undefined && b !== null && b !== '') {
    if (typeof b !== 'string' || !HHMM_STEP_RE.test(b)) {
      throw new Error(`Booking B start must be HH:MM on a :00 or :30 mark (got "${b}")`);
    }
  }

  const todayParts = toCampusParts(new Date(nowMs));
  const today = todayParts.isoDate;

  let day;
  let aStart;
  let aEnd;

  const hasExplicitDate = date !== undefined && date !== null && date !== '';
  const hasExplicitA = a !== undefined && a !== null && a !== '';
  const hasExplicitB = b !== undefined && b !== null && b !== '';

  if (hasExplicitDate) {
    if (typeof date !== 'string') {
      throw new Error('Date must be a YYYY-MM-DD string');
    }
    const m = ISO_DATE_RE.exec(date);
    if (!m) {
      throw new Error(`Date must be YYYY-MM-DD (got "${date}")`);
    }
    assertValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]), date);
    day = date;

    if (hasExplicitA) {
      aStart = `${day}T${a}:00`;
    } else if (day === today) {
      aStart = nextHalfHourStartIso(day, nowMs);
    } else {
      aStart = `${day}T10:00:00`;
    }
    aEnd = oneHourEndIso(aStart);
  } else {
    day = todayParts.weekday >= 6 ? nextWeekdayIsoDate(today) : today;

    if (hasExplicitA) {
      aStart = `${day}T${a}:00`;
      aEnd = oneHourEndIso(aStart);
    } else if (day === today) {
      const candidateStart = nextHalfHourStartIso(day, nowMs);
      const candidateEnd = oneHourEndIso(candidateStart);
      const fitsToday =
        toCampusParts(new Date(campusIsoToUtcMs(candidateStart))).isoDate === today &&
        validateSlot(candidateStart, candidateEnd, nowMs) === null &&
        validDefaultBCandidates(today, campusIsoToUtcMs(candidateEnd), nowMs).length > 0;

      if (fitsToday) {
        aStart = candidateStart;
        aEnd = candidateEnd;
      } else {
        day = nextWeekdayIsoDate(today);
        aStart = `${day}T10:00:00`;
        aEnd = `${day}T11:00:00`;
      }
    } else {
      aStart = `${day}T10:00:00`;
      aEnd = `${day}T11:00:00`;
    }
  }

  const aErr = validateSlot(aStart, aEnd, nowMs);
  if (aErr) {
    throw new Error(`Invalid booking A slot: ${aErr}`);
  }

  const aEndMs = campusIsoToUtcMs(aEnd);
  let bCandidates;

  if (hasExplicitB) {
    const bStart = `${day}T${b}:00`;
    const bEnd = oneHourEndIso(bStart);
    if (campusIsoToUtcMs(bStart) < aEndMs) {
      throw new Error(
        `Booking B (${b}) must start at or after booking A ends (${toCampusParts(new Date(aEndMs)).hhmm})`,
      );
    }
    const bErr = validateSlot(bStart, bEnd, nowMs);
    if (bErr) {
      throw new Error(`Invalid booking B slot: ${bErr}`);
    }
    bCandidates = [{ start: bStart, end: bEnd }];
  } else {
    bCandidates = validDefaultBCandidates(day, aEndMs, nowMs);
    if (bCandidates.length === 0) {
      throw new Error(
        `No 1h booking B candidate (16:00-19:00) fits after booking A ends at ${toCampusParts(new Date(aEndMs)).hhmm}`,
      );
    }
  }

  return { day, aStart, aEnd, bCandidates };
}

// Mirrors Calin's ReservationDeskService pick-up window: [start - 15m, start + 30m].
export function checkoutWindowFor(startIso, nowMs = Date.now()) {
  const startMs = campusIsoToUtcMs(startIso);
  const openAtMs = startMs - CHECKOUT_EARLY_MIN * MS_PER_MINUTE;
  const closeAtMs = startMs + CHECKOUT_GRACE_MIN * MS_PER_MINUTE;

  let state;
  if (nowMs < openAtMs) {
    state = 'before';
  } else if (nowMs <= closeAtMs) {
    state = 'open';
  } else {
    state = 'closed';
  }

  return {
    openAtMs,
    closeAtMs,
    state,
    msUntilOpen: Math.max(0, openAtMs - nowMs),
    openHhmm: toCampusParts(new Date(openAtMs)).hhmm,
    closeHhmm: toCampusParts(new Date(closeAtMs)).hhmm,
  };
}
