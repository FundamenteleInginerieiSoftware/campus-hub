import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  CAMPUS_TZ,
  toCampusParts,
  campusIsoToUtcMs,
  utcMsToCampusIso,
  formatSlot,
  validateSlot,
  chooseDefaultSlots,
  checkoutWindowFor,
} from '../time.mjs';

import {
  parseEnvFileText,
  maskEmail,
  loadAutoConfig,
  sanitizeConfigForUi,
} from '../config.mjs';

describe('time.mjs', () => {
  it('exposes Europe/Bucharest timezone constant', () => {
    assert.equal(CAMPUS_TZ, 'Europe/Bucharest');
  });

  it('converts UTC instants to campus wall-clock parts across EET and EEST', () => {
    // 2026-12-06 21:30Z -> 23:30 EET (UTC+2), Sunday (weekday 7)
    const sun = toCampusParts(new Date('2026-12-06T21:30:00Z'));
    assert.deepEqual(sun, {
      year: 2026,
      month: 12,
      day: 6,
      weekday: 7,
      hour: 23,
      minute: 30,
      second: 0,
      isoDate: '2026-12-06',
      hhmm: '23:30',
    });

    // 2026-12-06 22:00Z -> midnight Mon 2026-12-07 EET (hour 0, weekday 1)
    const monMidnight = toCampusParts(new Date('2026-12-06T22:00:00Z'));
    assert.equal(monMidnight.isoDate, '2026-12-07');
    assert.equal(monMidnight.hour, 0);
    assert.equal(monMidnight.hhmm, '00:00');
    assert.equal(monMidnight.weekday, 1);

    // 2026-07-15 11:30Z -> 14:30 EEST (UTC+3), Wednesday (weekday 3)
    const summer = toCampusParts(new Date('2026-07-15T11:30:00Z'));
    assert.equal(summer.isoDate, '2026-07-15');
    assert.equal(summer.hhmm, '14:30');
    assert.equal(summer.weekday, 3);
  });

  it('converts campus ISO strings to UTC ms and back accurately across DST boundaries', () => {
    // Winter (EET = UTC+2)
    const winterMs = campusIsoToUtcMs('2026-12-07T14:30:00');
    assert.equal(winterMs, Date.parse('2026-12-07T12:30:00Z'));
    assert.equal(utcMsToCampusIso(winterMs), '2026-12-07T14:30:00');

    // Summer (EEST = UTC+3)
    const summerMs = campusIsoToUtcMs('2026-07-15T14:30:00');
    assert.equal(summerMs, Date.parse('2026-07-15T11:30:00Z'));
    assert.equal(utcMsToCampusIso(summerMs), '2026-07-15T14:30:00');

    // Spring-forward day 2026-03-29: 02:30 is EET (+2), 04:00 is EEST (+3), 03:30 does not exist
    assert.equal(campusIsoToUtcMs('2026-03-29T02:30:00'), Date.parse('2026-03-29T00:30:00Z'));
    assert.equal(campusIsoToUtcMs('2026-03-29T04:00:00'), Date.parse('2026-03-29T01:00:00Z'));
    assert.throws(() => campusIsoToUtcMs('2026-03-29T03:30:00'));

    // Fall-back day 2026-10-25: 05:00 is back on EET (+2)
    assert.equal(campusIsoToUtcMs('2026-10-25T05:00:00'), Date.parse('2026-10-25T03:00:00Z'));

    // Invalid calendar date rejected
    assert.throws(() => campusIsoToUtcMs('2026-02-30T10:00:00'));
  });

  it('formats slots like demo-prep.sh', () => {
    assert.equal(
      formatSlot('2026-12-07T14:30:00', '2026-12-07T15:30:00'),
      'Mon 7 Dec 14:30-15:30',
    );
    assert.equal(
      formatSlot('2026-09-07T09:00:00', '2026-09-07T10:00:00'),
      'Mon 7 Sep 09:00-10:00',
    );
  });

  it('validates slots according to Calin ReservationSlotValidator rules', () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T10:00:00');

    // Valid slots
    assert.equal(validateSlot('2026-12-07T14:30:00', '2026-12-07T15:30:00', nowMs), null);
    assert.equal(validateSlot('2026-12-07T19:30:00', '2026-12-07T20:00:00', nowMs), null);
    assert.equal(validateSlot('2026-12-08T08:00:00', '2026-12-08T12:00:00', nowMs), null);
    assert.equal(validateSlot('2026-12-21T10:00:00', '2026-12-21T11:00:00', nowMs), null); // exactly +14 days

    // Weekend rejected
    assert.match(validateSlot('2026-12-12T10:00:00', '2026-12-12T11:00:00', nowMs), /Mon|weekend|Friday/i);
    assert.match(validateSlot('2026-12-13T10:00:00', '2026-12-13T11:00:00', nowMs), /Mon|weekend|Friday/i);

    // Outside 08:00-20:00 or spanning days
    assert.match(validateSlot('2026-12-08T07:30:00', '2026-12-08T08:30:00', nowMs), /08:00|opening/i);
    assert.match(validateSlot('2026-12-07T19:30:00', '2026-12-07T20:30:00', nowMs), /20:00|opening/i);
    assert.match(validateSlot('2026-12-07T19:00:00', '2026-12-08T10:00:00', nowMs), /same/i);

    // Non-:00/:30 rejected
    assert.match(validateSlot('2026-12-07T14:15:00', '2026-12-07T15:15:00', nowMs), /:00|:30|aligned/i);
    assert.match(validateSlot('2026-12-07T14:00:00', '2026-12-07T15:15:00', nowMs), /:00|:30|aligned/i);

    // Duration bounds (<30m or >4h)
    assert.match(validateSlot('2026-12-07T14:00:00', '2026-12-07T14:00:00', nowMs), /after/i);
    assert.match(validateSlot('2026-12-08T08:00:00', '2026-12-08T12:30:00', nowMs), /4 h|duration|hours/i);

    // Past rejected
    assert.match(validateSlot('2026-12-07T09:30:00', '2026-12-07T10:30:00', nowMs), /past/i);

    // >14 days ahead rejected
    assert.match(validateSlot('2026-12-21T10:30:00', '2026-12-21T11:30:00', nowMs), /14 days/i);
  });

  it('chooseDefaultSlots rolls Sunday 23:30 Bucharest to Monday 10:00-11:00 and B 16:00-17:00', () => {
    const sunNightMs = campusIsoToUtcMs('2026-12-06T23:30:00');
    const plan = chooseDefaultSlots(sunNightMs);

    assert.equal(plan.day, '2026-12-07');
    assert.equal(plan.aStart, '2026-12-07T10:00:00');
    assert.equal(plan.aEnd, '2026-12-07T11:00:00');
    assert.deepEqual(plan.bCandidates[0], {
      start: '2026-12-07T16:00:00',
      end: '2026-12-07T17:00:00',
    });
    assert.equal(plan.bCandidates.length, 4);
  });

  it('chooseDefaultSlots picks A 14:30-15:30 and B 16:00-17:00 on Monday 14:12', () => {
    const mon1412Ms = campusIsoToUtcMs('2026-12-07T14:12:00');
    const plan = chooseDefaultSlots(mon1412Ms);

    assert.equal(plan.day, '2026-12-07');
    assert.equal(plan.aStart, '2026-12-07T14:30:00');
    assert.equal(plan.aEnd, '2026-12-07T15:30:00');
    assert.deepEqual(plan.bCandidates[0], {
      start: '2026-12-07T16:00:00',
      end: '2026-12-07T17:00:00',
    });
  });

  it('chooseDefaultSlots rolls Monday 18:30 to Tuesday 10:00-11:00', () => {
    const mon1830Ms = campusIsoToUtcMs('2026-12-07T18:30:00');
    const plan = chooseDefaultSlots(mon1830Ms);

    assert.equal(plan.day, '2026-12-08');
    assert.equal(plan.aStart, '2026-12-08T10:00:00');
    assert.equal(plan.aEnd, '2026-12-08T11:00:00');
    assert.deepEqual(plan.bCandidates[0], {
      start: '2026-12-08T16:00:00',
      end: '2026-12-08T17:00:00',
    });
  });

  it('chooseDefaultSlots handles morning opening, 10m boundary, afternoon B filtering, Friday rollover, and explicit opts', () => {
    // Early Monday 06:00 clamps to 08:00-09:00
    const earlyMon = chooseDefaultSlots(campusIsoToUtcMs('2026-12-07T06:00:00'));
    assert.equal(earlyMon.day, '2026-12-07');
    assert.equal(earlyMon.aStart, '2026-12-07T08:00:00');
    assert.equal(earlyMon.aEnd, '2026-12-07T09:00:00');

    // Exact 10-minute boundary: 14:20:00 picks 14:30, 14:20:01 picks 15:00
    assert.equal(
      chooseDefaultSlots(campusIsoToUtcMs('2026-12-07T14:20:00')).aStart,
      '2026-12-07T14:30:00',
    );
    assert.equal(
      chooseDefaultSlots(campusIsoToUtcMs('2026-12-07T14:20:01')).aStart,
      '2026-12-07T15:00:00',
    );

    // Afternoon 15:55 picks A 16:30-17:30, filtering B candidates to 18:00 and 19:00
    const afternoon = chooseDefaultSlots(campusIsoToUtcMs('2026-12-07T15:55:00'));
    assert.equal(afternoon.aStart, '2026-12-07T16:30:00');
    assert.equal(afternoon.aEnd, '2026-12-07T17:30:00');
    assert.deepEqual(afternoon.bCandidates, [
      { start: '2026-12-07T18:00:00', end: '2026-12-07T19:00:00' },
      { start: '2026-12-07T19:00:00', end: '2026-12-07T20:00:00' },
    ]);

    // Friday 18:30 skips Sat/Sun and rolls to Monday
    const friEvening = chooseDefaultSlots(campusIsoToUtcMs('2026-12-11T18:30:00'));
    assert.equal(friEvening.day, '2026-12-14');
    assert.equal(friEvening.aStart, '2026-12-14T10:00:00');

    // Explicit date + a + b
    const nowMs = campusIsoToUtcMs('2026-12-07T14:12:00');
    const explicit = chooseDefaultSlots(nowMs, { date: '2026-12-09', a: '11:30', b: '17:30' });
    assert.equal(explicit.day, '2026-12-09');
    assert.equal(explicit.aStart, '2026-12-09T11:30:00');
    assert.equal(explicit.aEnd, '2026-12-09T12:30:00');
    assert.deepEqual(explicit.bCandidates, [
      { start: '2026-12-09T17:30:00', end: '2026-12-09T18:30:00' },
    ]);

    // Explicit date === today picks next :00/:30 >= 10m away
    const todayExplicit = chooseDefaultSlots(nowMs, { date: '2026-12-07' });
    assert.equal(todayExplicit.aStart, '2026-12-07T14:30:00');

    // Invalid explicit inputs throw descriptive errors
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-02-30' }), /date|YYYY-MM-DD/i);
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-12-12' }), /Mon|weekend|Friday/i);
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-12-09', a: '14:15' }), /:00|:30|HH:MM/i);
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-12-09', b: '16:45' }), /:00|:30|HH:MM/i);
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-12-09', a: '15:00', b: '15:30' }), /after/i);
    assert.throws(() => chooseDefaultSlots(nowMs, { date: '2026-12-09', a: '19:00' }), /B candidate|after/i);
  });

  it('checkoutWindowFor enforces [-15m, +30m] boundaries accurately', () => {
    const startIso = '2026-12-07T14:30:00';
    const startMs = campusIsoToUtcMs(startIso);

    const before = checkoutWindowFor(startIso, startMs - 20 * 60_000);
    assert.equal(before.state, 'before');
    assert.equal(before.msUntilOpen, 5 * 60_000);
    assert.equal(before.openHhmm, '14:15');
    assert.equal(before.closeHhmm, '15:00');

    const atOpen = checkoutWindowFor(startIso, startMs - 15 * 60_000);
    assert.equal(atOpen.state, 'open');
    assert.equal(atOpen.msUntilOpen, 0);

    const atClose = checkoutWindowFor(startIso, startMs + 30 * 60_000);
    assert.equal(atClose.state, 'open');
    assert.equal(atClose.msUntilOpen, 0);

    const afterClose = checkoutWindowFor(startIso, startMs + 31 * 60_000);
    assert.equal(afterClose.state, 'closed');
    assert.equal(afterClose.msUntilOpen, 0);
  });
});

describe('config.mjs', () => {
  it('parseEnvFileText parses KEY=VALUE and export KEY=VALUE safely without executing shell', () => {
    const text = [
      '# Demo cockpit env file',
      '',
      'export APP_URL="https://x.cloudfront.net"',
      "DEMO_ADMIN_EMAIL='a@b.com'",
      'DEMO_ADMIN_PASSWORD="s3cr3t#pass" # inline comment',
      'AWS_REGION=eu-central-1 # trailing comment',
      'BAD_SUBSHELL=$(whoami)',
      'BAD_SUBSHELL_QUOTED="$(id)"',
      "BAD_SUBSHELL_SINGLE='$(id)'",
      'BAD_BACKTICK=`id`',
      'BAD_MULTILINE="line1',
      'LEAK_LINE2=bad"',
      '__proto__=polluted',
      'not a valid line',
    ].join('\n');

    const parsed = parseEnvFileText(text);
    assert.deepEqual(parsed, {
      APP_URL: 'https://x.cloudfront.net',
      DEMO_ADMIN_EMAIL: 'a@b.com',
      DEMO_ADMIN_PASSWORD: 's3cr3t#pass',
      AWS_REGION: 'eu-central-1',
    });
    assert.equal(Object.hasOwn(parsed, 'BAD_SUBSHELL'), false);
    assert.equal(Object.hasOwn(parsed, 'BAD_SUBSHELL_QUOTED'), false);
    assert.equal(Object.hasOwn(parsed, 'BAD_SUBSHELL_SINGLE'), false);
    assert.equal(Object.hasOwn(parsed, 'BAD_BACKTICK'), false);
    assert.equal(Object.hasOwn(parsed, 'BAD_MULTILINE'), false);
    assert.equal(Object.hasOwn(parsed, 'LEAK_LINE2'), false);
    assert.equal(({}).polluted, undefined);
  });

  it('maskEmail masks local part and handles empty or malformed values safely', () => {
    assert.equal(maskEmail('student@campus.test'), 's***@campus.test');
    assert.equal(maskEmail('a@b.com'), 'a***@b.com');
    assert.equal(maskEmail(''), '');
    assert.equal(maskEmail(null), '');
    assert.equal(maskEmail(undefined), '');
    assert.equal(maskEmail('not-an-email'), '***');
    assert.equal(maskEmail('@campus.test'), '***');
  });

  it('sanitizeConfigForUi never includes raw passwords or full emails', () => {
    const raw = {
      target: 'aws',
      baseUrl: 'https://demo.cloudfront.net',
      adminEmail: 'matei.admin@campus.test',
      adminPassword: 'SuperSecretAdminPassword!',
      studentEmail: 'student.demo@campus.test',
      studentPassword: 'SuperSecretStudentPassword!',
      sources: {
        baseUrl: 'env-file',
        adminEmail: 'aws-ssm',
        adminPassword: 'terraform',
        studentEmail: 'env-file',
        studentPassword: 'env-file',
      },
    };

    const ui = sanitizeConfigForUi(raw);
    assert.deepEqual(ui, {
      target: 'aws',
      baseUrl: 'https://demo.cloudfront.net',
      adminEmailMasked: 'm***@campus.test',
      studentEmailMasked: 's***@campus.test',
      hasAdminCredentials: true,
      hasStudentCredentials: true,
      readyToConnect: true,
      sources: raw.sources,
    });

    const json = JSON.stringify(ui);
    assert.equal(json.includes('SuperSecretAdminPassword!'), false);
    assert.equal(json.includes('SuperSecretStudentPassword!'), false);
    assert.equal(json.includes('matei.admin@campus.test'), false);
    assert.equal(json.includes('student.demo@campus.test'), false);

    const incomplete = sanitizeConfigForUi({ ...raw, studentPassword: '' });
    assert.equal(incomplete.hasStudentCredentials, false);
    assert.equal(incomplete.readyToConnect, false);
  });

  it('loadAutoConfig returns local preset and honors LOCAL_BASE_URL', async () => {
    const localDefault = await loadAutoConfig({ target: 'local', env: {} });
    assert.equal(localDefault.target, 'local');
    assert.equal(localDefault.baseUrl, 'http://localhost:8080');
    assert.equal(localDefault.adminEmail, 'admin@campus.test');
    assert.equal(localDefault.adminPassword, 'password');
    assert.equal(localDefault.studentEmail, 'student1@campus.test');
    assert.equal(localDefault.studentPassword, 'password');
    assert.equal(localDefault.sources.adminEmail, 'local-preset');

    const localCustom = await loadAutoConfig({
      target: 'local',
      env: { LOCAL_BASE_URL: 'http://127.0.0.1:9090/' },
    });
    assert.equal(localCustom.baseUrl, 'http://127.0.0.1:9090');
  });

  it('loadAutoConfig resolves env -> envFile -> terraform/aws ssm via injectable runCmd', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cockpit-cfg-'));
    const envFile = path.join(tmpDir, 'env.sh');
    try {
      await fs.writeFile(
        envFile,
        [
          'export DEMO_STUDENT_EMAIL="demo.student@campus.test"',
          'export DEMO_STUDENT_PASSWORD="student-file-pass"',
        ].join('\n'),
        'utf8',
      );

      const calls = [];
      const cfg = await loadAutoConfig({
        target: 'aws',
        env: {
          APP_URL: 'https://d123.cloudfront.net/',
        },
        envFilePath: envFile,
        runCmd: async (cmd, args, opts) => {
          calls.push({ cmd, args, opts });
          if (cmd === 'aws' && args.includes('/campus/ADMIN_EMAIL')) {
            return 'boss@campus.test\n';
          }
          if (cmd === 'terraform' && args.includes('admin_password')) {
            return 'tf-admin-pass\n';
          }
          throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`);
        },
      });

      assert.equal(cfg.target, 'aws');
      assert.equal(cfg.baseUrl, 'https://d123.cloudfront.net');
      assert.equal(cfg.adminEmail, 'boss@campus.test');
      assert.equal(cfg.adminPassword, 'tf-admin-pass');
      assert.equal(cfg.studentEmail, 'demo.student@campus.test');
      assert.equal(cfg.studentPassword, 'student-file-pass');

      // baseUrl came from env, so terraform output app_url should NOT be called
      assert.equal(calls.some((c) => c.args.includes('app_url')), false);
      assert.equal(calls.length, 2);
      for (const c of calls) {
        assert.equal(c.opts.timeout, 8000);
      }
      const tfCall = calls.find((c) => c.cmd === 'terraform');
      assert.ok(tfCall.args.some((a) => a.startsWith('-chdir=') && a.endsWith('/infra')));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('loadAutoConfig catches missing CLI or terraform errors cleanly without crashing', async () => {
    const cfg = await loadAutoConfig({
      target: 'aws',
      env: {},
      envFilePath: '/nonexistent/path/env.sh',
      runCmd: async () => {
        const err = new Error('spawn terraform ENOENT');
        err.code = 'ENOENT';
        throw err;
      },
    });

    assert.equal(cfg.target, 'aws');
    assert.equal(cfg.baseUrl, '');
    assert.equal(cfg.adminEmail, '');
    assert.equal(cfg.adminPassword, '');
    assert.equal(cfg.studentEmail, '');
    assert.equal(cfg.studentPassword, '');
    assert.equal(cfg.sources.baseUrl, 'missing');
    assert.equal(cfg.sources.adminEmail, 'missing');
    assert.equal(sanitizeConfigForUi(cfg).readyToConnect, false);
  });

  it('loadAutoConfig gives env precedence over envFile and calls terraform for missing app_url', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cockpit-prec-'));
    const envFile = path.join(tmpDir, 'env.sh');
    try {
      await fs.writeFile(
        envFile,
        [
          'export DEMO_ADMIN_EMAIL="file-admin@campus.test"',
          'export DEMO_ADMIN_PASSWORD="file-admin-pass"',
          'export DEMO_STUDENT_EMAIL="file-student@campus.test"',
          'export DEMO_STUDENT_PASSWORD="file-student-pass"',
        ].join('\n'),
        'utf8',
      );

      const calls = [];
      const cfg = await loadAutoConfig({
        target: 'aws',
        env: {
          ADMIN_EMAIL: 'env-admin@campus.test',
        },
        envFilePath: envFile,
        runCmd: async (cmd, args) => {
          calls.push([cmd, args]);
          if (cmd === 'terraform' && args.includes('app_url')) {
            return 'https://tf-app.cloudfront.net/\n';
          }
          return '';
        },
      });

      assert.equal(cfg.baseUrl, 'https://tf-app.cloudfront.net');
      assert.equal(cfg.sources.baseUrl, 'terraform');
      assert.equal(cfg.adminEmail, 'env-admin@campus.test');
      assert.equal(cfg.sources.adminEmail, 'env');
      assert.equal(cfg.adminPassword, 'file-admin-pass');
      assert.equal(cfg.sources.adminPassword, 'env-file');
      assert.equal(calls.length, 1);
      assert.equal(calls[0][0], 'terraform');
      assert.deepEqual(calls[0][1].slice(-3), ['output', '-raw', 'app_url']);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
