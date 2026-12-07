import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

import { openUrlInBrowser, startCockpitServer } from '../../demo-cockpit.mjs';

import {
  buildSampleDamagePng,
  computeSingleScreenLayout,
  detectScreenWorkArea,
  findGoogleChrome,
  findPlaywrightModule,
  createBrowserDriver,
  removeDirWithRetry,
} from '../driver.mjs';

import {
  DEMO_SERIALS,
  DEMO_LABELS,
  DEMO_STEPS,
  PLAN_B,
  VARIANTS,
  WHO_ANSWERS,
  SEED_CATALOG,
} from '../steps.mjs';

import { createDemoController } from '../api.mjs';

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

  it('validateSlot computes the 14-day horizon in campus wall-clock time across EU DST transitions', () => {
    // Spring-forward week (2026-03-29 switches EET +2 -> EEST +3): +14 calendar days is 335 UTC hours
    const springNowMs = campusIsoToUtcMs('2026-03-20T10:00:00');
    assert.equal(validateSlot('2026-04-03T10:00:00', '2026-04-03T11:00:00', springNowMs), null);
    assert.match(validateSlot('2026-04-03T10:30:00', '2026-04-03T11:30:00', springNowMs), /14 days/i);

    // Fall-back week (2026-10-25 switches EEST +3 -> EET +2): +14 calendar days is 337 UTC hours
    const fallNowMs = campusIsoToUtcMs('2026-10-16T10:00:00');
    assert.equal(validateSlot('2026-10-30T10:00:00', '2026-10-30T11:00:00', fallNowMs), null);
    assert.match(validateSlot('2026-10-30T10:30:00', '2026-10-30T11:30:00', fallNowMs), /14 days/i);

    // Edge case: now + 14d lands inside the Sunday 03:00-03:59 spring-forward gap without throwing
    const gapNowMs = campusIsoToUtcMs('2026-03-15T03:30:00');
    assert.equal(validateSlot('2026-03-27T19:00:00', '2026-03-27T20:00:00', gapNowMs), null);
    assert.match(validateSlot('2026-03-30T08:00:00', '2026-03-30T09:00:00', gapNowMs), /14 days/i);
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
      'FOO= # note',
      'BAR=# comment',
      'HASH_VALUE=s3cr3t#pass',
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
      FOO: '',
      BAR: '',
      HASH_VALUE: 's3cr3t#pass',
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

  it('loadAutoConfig validates AWS_REGION against /^[a-z0-9-]+$/ and falls back safely when invalid', async () => {
    for (const badRegion of ['eu-central-1; whoami', 'EU_WEST_1', '--endpoint-url=https://evil.test', 'bad region']) {
      const awsCalls = [];
      await loadAutoConfig({
        target: 'aws',
        env: {
          APP_URL: 'https://d123.cloudfront.net',
          ADMIN_PASSWORD: 'admin-pass-already-set',
          AWS_REGION: badRegion,
        },
        envFilePath: '/nonexistent/env.sh',
        runCmd: async (cmd, args) => {
          awsCalls.push({ cmd, args });
          return 'admin@campus.test\n';
        },
      });
      assert.equal(awsCalls.length, 1);
      assert.equal(awsCalls[0].cmd, 'aws');
      const regionIdx = awsCalls[0].args.indexOf('--region');
      assert.equal(awsCalls[0].args[regionIdx + 1], 'eu-central-1');
    }

    const validCalls = [];
    await loadAutoConfig({
      target: 'aws',
      env: {
        APP_URL: 'https://d123.cloudfront.net',
        ADMIN_PASSWORD: 'admin-pass-already-set',
        AWS_REGION: 'us-east-1',
      },
      envFilePath: '/nonexistent/env.sh',
      runCmd: async (cmd, args) => {
        validCalls.push({ cmd, args });
        return 'admin@campus.test\n';
      },
    });
    const regionIdx = validCalls[0].args.indexOf('--region');
    assert.equal(validCalls[0].args[regionIdx + 1], 'us-east-1');
  });

  it('loadAutoConfig reads both demo-student.env and env.sh via envFilePaths and records per-file sources', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cockpit-multi-env-'));
    const demoStudentEnv = path.join(tmpDir, 'demo-student.env');
    const envSh = path.join(tmpDir, 'env.sh');
    try {
      await fs.writeFile(
        demoStudentEnv,
        [
          'DEMO_STUDENT_EMAIL="student.override@campus.test"',
          'DEMO_STUDENT_PASSWORD="student-env-password"',
        ].join('\n'),
        'utf8',
      );
      await fs.writeFile(
        envSh,
        [
          'export APP_URL="https://demo-envsh.cloudfront.net/"',
          'export DEMO_ADMIN_EMAIL="admin.envsh@campus.test"',
          'export DEMO_ADMIN_PASSWORD="admin-envsh-password"',
          'export DEMO_STUDENT_EMAIL="student.fallback@campus.test"',
          'export DEMO_STUDENT_PASSWORD="fallback-password"',
        ].join('\n'),
        'utf8',
      );

      const cfg = await loadAutoConfig({
        target: 'aws',
        env: {},
        envFilePaths: [demoStudentEnv, envSh],
        runCmd: async () => {
          throw new Error('CLI fallback should not run when env files supply all values');
        },
      });

      assert.equal(cfg.baseUrl, 'https://demo-envsh.cloudfront.net');
      assert.equal(cfg.adminEmail, 'admin.envsh@campus.test');
      assert.equal(cfg.adminPassword, 'admin-envsh-password');
      assert.equal(cfg.studentEmail, 'student.override@campus.test');
      assert.equal(cfg.studentPassword, 'student-env-password');
      assert.equal(cfg.sources.baseUrl, 'env.sh');
      assert.equal(cfg.sources.adminEmail, 'env.sh');
      assert.equal(cfg.sources.adminPassword, 'env.sh');
      assert.equal(cfg.sources.studentEmail, 'demo-student.env');
      assert.equal(cfg.sources.studentPassword, 'demo-student.env');

      // Missing demo-student.env cleanly falls back to env.sh
      const fallbackCfg = await loadAutoConfig({
        target: 'aws',
        env: {},
        envFilePaths: [path.join(tmpDir, 'missing-demo-student.env'), envSh],
        runCmd: async () => '',
      });
      assert.equal(fallbackCfg.studentEmail, 'student.fallback@campus.test');
      assert.equal(fallbackCfg.sources.studentEmail, 'env.sh');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// Task 2: steps.mjs metadata & api.mjs controller tests (mock Campus Hub)
// ---------------------------------------------------------------------------

function createMockCampusServer({ initialSeeded = true, nowMs = campusIsoToUtcMs('2026-12-07T14:20:00') } = {}) {
  let currentNowMs = nowMs;
  let healthStatus = 'UP';
  let force401OnceOnMe = false;

  let nextId = 100;
  let tokenSeq = 0;

  const users = [
    {
      id: 1,
      email: 'admin@campus.test',
      password: 'admin-secret-password',
      fullName: 'Lab Admin',
      role: 'ADMIN',
      createdAt: '2026-11-01T09:00:00',
    },
  ];
  if (initialSeeded) {
    users.push({
      id: 2,
      email: 'student1@campus.test',
      password: 'student-secret-password',
      fullName: 'Demo Student',
      role: 'STUDENT',
      createdAt: '2026-11-01T09:00:00',
    });
  }

  const categories = [];
  const rooms = [];
  const assets = [];
  const reservations = [];
  const incidents = [];
  const tokens = new Map(); // token -> user
  const loginCalls = [];
  const requests = [];

  if (initialSeeded) {
    for (const c of SEED_CATALOG.categories) {
      categories.push({ id: ++nextId, name: c.name, description: c.description, version: 0 });
    }
    for (const r of SEED_CATALOG.rooms) {
      rooms.push({ id: ++nextId, code: r.code, name: r.name, building: r.building, version: 0 });
    }
    for (const a of SEED_CATALOG.assets) {
      const cat = categories.find((c) => c.name === a.category);
      const rm = rooms.find((r) => r.code === a.labRoom);
      assets.push({
        id: ++nextId,
        name: a.name,
        model: a.model,
        serialNumber: a.serialNumber,
        description: a.description,
        status: 'AVAILABLE',
        categoryId: cat.id,
        categoryName: cat.name,
        labRoomId: rm.id,
        labRoomCode: rm.code,
        labRoomName: rm.name,
        version: 0,
      });
    }
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve(null);
        try {
          resolve(JSON.parse(raw));
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });
  }

  function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(payload);
  }

  function problem(res, status, code, detail, instance) {
    sendJson(res, status, {
      type: 'about:blank',
      title: 'Error',
      status,
      detail,
      instance,
      code,
    });
  }

  function pageOf(items, page = 0, size = 20) {
    const start = page * size;
    const content = items.slice(start, start + size);
    const totalElements = items.length;
    const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
    return { content, page, size, totalElements, totalPages };
  }

  function authUser(req) {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) return null;
    const tok = h.slice('Bearer '.length).trim();
    return tokens.get(tok) ?? null;
  }

  function overlaps(s1, e1, s2, e2) {
    return s1 < e2 && s2 < e1;
  }

  function isAssetFree(assetId, startTime, endTime) {
    const asset = assets.find((a) => a.id === assetId);
    if (!asset || asset.status !== 'AVAILABLE') return { free: false, reason: 'ASSET_NOT_BOOKABLE' };
    const active = new Set(['CONFIRMED', 'CHECKED_OUT', 'OVERDUE']);
    const clash = reservations.some(
      (r) =>
        r.assetId === assetId &&
        active.has(r.status) &&
        overlaps(r.startTime, r.endTime, startTime, endTime),
    );
    if (clash) return { free: false, reason: 'RESERVATION_CONFLICT' };
    return { free: true, reason: null };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method;
    requests.push({ method, pathname, query: url.search });

    try {
      const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readBody(req) : null;

      if (method === 'GET' && pathname === '/actuator/health') {
        if (healthStatus !== 'UP') {
          return sendJson(res, 503, { status: healthStatus });
        }
        return sendJson(res, 200, { status: 'UP' });
      }

      if (method === 'POST' && pathname === '/api/v1/auth/login') {
        loginCalls.push(body?.email);
        const email = String(body?.email ?? '').trim().toLowerCase();
        const user = users.find((u) => u.email.toLowerCase() === email && u.password === body?.password);
        if (!user) {
          return problem(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password', pathname);
        }
        const tok = `tok-${user.id}-${++tokenSeq}`;
        tokens.set(tok, user);
        return sendJson(res, 200, {
          accessToken: tok,
          expiresIn: 28800,
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            createdAt: user.createdAt,
          },
        });
      }

      if (method === 'POST' && pathname === '/api/v1/auth/register') {
        const email = String(body?.email ?? '').trim().toLowerCase();
        if (users.some((u) => u.email.toLowerCase() === email)) {
          return problem(res, 409, 'EMAIL_TAKEN', 'Email already registered', pathname);
        }
        const user = {
          id: ++nextId,
          email,
          password: body?.password,
          fullName: body?.fullName || 'Demo Student',
          role: 'STUDENT',
          createdAt: '2026-12-07T10:00:00',
        };
        users.push(user);
        return sendJson(res, 201, {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          createdAt: user.createdAt,
        });
      }

      const user = authUser(req);
      if (!user) {
        return problem(res, 401, 'UNAUTHORIZED', 'Missing or invalid token', pathname);
      }

      if (pathname.startsWith('/api/v1/admin/') && user.role !== 'ADMIN') {
        return problem(res, 403, 'FORBIDDEN', 'Admin role required', pathname);
      }

      if (method === 'GET' && pathname === '/api/v1/categories') {
        return sendJson(res, 200, [...categories].sort((a, b) => a.name.localeCompare(b.name)));
      }
      if (method === 'POST' && pathname === '/api/v1/admin/categories') {
        if (categories.some((c) => c.name === body.name)) {
          return problem(res, 409, 'CATEGORY_NAME_TAKEN', 'Duplicate category', pathname);
        }
        const cat = { id: ++nextId, name: body.name, description: body.description, version: 0 };
        categories.push(cat);
        return sendJson(res, 201, cat);
      }

      if (method === 'GET' && pathname === '/api/v1/lab-rooms') {
        return sendJson(res, 200, [...rooms].sort((a, b) => a.code.localeCompare(b.code)));
      }
      if (method === 'POST' && pathname === '/api/v1/admin/lab-rooms') {
        if (rooms.some((r) => r.code === body.code)) {
          return problem(res, 409, 'LAB_ROOM_CODE_TAKEN', 'Duplicate room', pathname);
        }
        const room = { id: ++nextId, code: body.code, name: body.name, building: body.building, version: 0 };
        rooms.push(room);
        return sendJson(res, 201, room);
      }

      if (method === 'GET' && pathname === '/api/v1/assets') {
        const search = (url.searchParams.get('search') || '').toLowerCase();
        const page = Number(url.searchParams.get('page') || 0);
        const size = Number(url.searchParams.get('size') || 20);
        let filtered = assets.filter((a) => user.role === 'ADMIN' || a.status !== 'RETIRED');
        if (search) {
          filtered = filtered.filter(
            (a) =>
              a.name.toLowerCase().includes(search) ||
              a.model.toLowerCase().includes(search) ||
              a.serialNumber.toLowerCase().includes(search),
          );
        }
        return sendJson(res, 200, pageOf(filtered, page, size));
      }
      if (method === 'POST' && pathname === '/api/v1/admin/assets') {
        if (assets.some((a) => a.serialNumber === body.serialNumber)) {
          return problem(res, 409, 'SERIAL_NUMBER_TAKEN', 'Duplicate serial', pathname);
        }
        const cat = categories.find((c) => c.id === body.categoryId);
        const rm = rooms.find((r) => r.id === body.labRoomId);
        const asset = {
          id: ++nextId,
          name: body.name,
          model: body.model,
          serialNumber: body.serialNumber,
          description: body.description,
          status: 'AVAILABLE',
          categoryId: cat?.id ?? body.categoryId,
          categoryName: cat?.name ?? '',
          labRoomId: rm?.id ?? body.labRoomId,
          labRoomCode: rm?.code ?? '',
          labRoomName: rm?.name ?? '',
          version: 0,
        };
        assets.push(asset);
        return sendJson(res, 201, asset);
      }

      if (method === 'GET' && pathname === '/api/v1/reservations/me') {
        if (force401OnceOnMe) {
          force401OnceOnMe = false;
          return problem(res, 401, 'UNAUTHORIZED', 'Simulated token expiry', pathname);
        }
        const statuses = url.searchParams.getAll('status');
        const page = Number(url.searchParams.get('page') || 0);
        const size = Number(url.searchParams.get('size') || 20);
        let mine = reservations.filter((r) => r.userId === user.id);
        if (statuses.length > 0) {
          mine = mine.filter((r) => statuses.includes(r.status));
        }
        return sendJson(res, 200, pageOf(mine, page, size));
      }

      if (method === 'GET' && pathname === '/api/v1/reservations/availability') {
        const assetId = Number(url.searchParams.get('assetId'));
        const startTime = url.searchParams.get('startTime');
        const endTime = url.searchParams.get('endTime');
        const chk = isAssetFree(assetId, startTime, endTime);
        return sendJson(res, 200, {
          assetId,
          categoryId: null,
          startTime,
          endTime,
          available: chk.free,
          availableAssetIds: chk.free ? [assetId] : [],
          conflictReason: chk.reason,
        });
      }

      if (method === 'POST' && pathname === '/api/v1/reservations') {
        const { assetId, startTime, endTime } = body;
        const chk = isAssetFree(assetId, startTime, endTime);
        if (!chk.free) {
          return problem(res, 409, chk.reason, 'Asset unavailable for slot', pathname);
        }
        const active = new Set(['CONFIRMED', 'CHECKED_OUT', 'OVERDUE']);
        if (user.role === 'STUDENT') {
          const activeCount = reservations.filter((r) => r.userId === user.id && active.has(r.status)).length;
          if (activeCount >= 2) {
            return problem(res, 409, 'RESERVATION_LIMIT_REACHED', 'Max 2 active bookings', pathname);
          }
        }
        const created = {
          id: ++nextId,
          userId: user.id,
          assetId,
          originalAssetId: null,
          startTime,
          endTime,
          status: 'CONFIRMED',
          createdAt: utcMsToCampusIso(currentNowMs),
          checkedOutAt: null,
          returnedAt: null,
          cancelledAt: null,
          cancelReason: null,
          bundleId: null,
        };
        reservations.push(created);
        return sendJson(res, 201, created);
      }

      const cancelMatch = /^\/api\/v1\/reservations\/(\d+)\/cancel$/.exec(pathname);
      if (method === 'POST' && cancelMatch) {
        const id = Number(cancelMatch[1]);
        const r = reservations.find((x) => x.id === id);
        if (!r || (user.role !== 'ADMIN' && r.userId !== user.id)) {
          return problem(res, 404, 'RESERVATION_NOT_FOUND', 'Not found', pathname);
        }
        if (r.status !== 'CONFIRMED') {
          return problem(res, 409, 'CANCELLATION_NOT_ALLOWED', 'Only CONFIRMED bookings can be cancelled', pathname);
        }
        if (user.role !== 'ADMIN' && campusIsoToUtcMs(r.startTime) <= currentNowMs) {
          return problem(res, 409, 'CANCELLATION_NOT_ALLOWED', 'Start time has passed', pathname);
        }
        r.status = 'CANCELLED';
        r.cancelledAt = utcMsToCampusIso(currentNowMs);
        return sendJson(res, 200, r);
      }

      const checkoutMatch = /^\/api\/v1\/admin\/reservations\/(\d+)\/check-out$/.exec(pathname);
      if (method === 'POST' && checkoutMatch) {
        const id = Number(checkoutMatch[1]);
        const r = reservations.find((x) => x.id === id);
        if (!r) return problem(res, 404, 'RESERVATION_NOT_FOUND', 'Not found', pathname);
        if (r.status !== 'CONFIRMED') {
          return problem(res, 409, 'INVALID_RESERVATION_STATUS_TRANSITION', 'Not confirmed', pathname);
        }
        const win = checkoutWindowFor(r.startTime, currentNowMs);
        if (win.state !== 'open') {
          return problem(res, 409, 'CHECKOUT_WINDOW_CLOSED', 'Pick-up window closed', pathname);
        }
        r.status = 'CHECKED_OUT';
        r.checkedOutAt = utcMsToCampusIso(currentNowMs);
        return sendJson(res, 200, r);
      }

      const returnMatch = /^\/api\/v1\/admin\/reservations\/(\d+)\/return$/.exec(pathname);
      if (method === 'POST' && returnMatch) {
        const id = Number(returnMatch[1]);
        const r = reservations.find((x) => x.id === id);
        if (!r) return problem(res, 404, 'RESERVATION_NOT_FOUND', 'Not found', pathname);
        if (r.status !== 'CHECKED_OUT' && r.status !== 'OVERDUE') {
          return problem(res, 409, 'INVALID_RESERVATION_STATUS_TRANSITION', 'Not checked out', pathname);
        }
        r.status = 'RETURNED';
        r.returnedAt = utcMsToCampusIso(currentNowMs);
        return sendJson(res, 200, r);
      }

      if (method === 'GET' && pathname === '/api/v1/admin/incidents') {
        const st = url.searchParams.get('status');
        const page = Number(url.searchParams.get('page') || 0);
        const size = Number(url.searchParams.get('size') || 20);
        let list = [...incidents];
        if (st) list = list.filter((i) => i.status === st);
        return sendJson(res, 200, pageOf(list, page, size));
      }

      if (method === 'POST' && pathname === '/api/v1/incidents') {
        const asset = assets.find((a) => a.id === body.assetId);
        if (!asset) return problem(res, 404, 'ASSET_NOT_FOUND', 'Asset missing', pathname);
        const inc = {
          id: ++nextId,
          assetId: asset.id,
          reservationId: null,
          reportedById: user.id,
          description: body.description,
          severity: body.severity,
          status: 'OPEN',
          hasPhoto: false,
          createdAt: utcMsToCampusIso(currentNowMs),
          resolvedAt: null,
          resolvedById: null,
          resolutionNotes: null,
        };
        incidents.push(inc);

        // Mirror Stefania + Calin reassignment engine for HIGH/CRITICAL reports
        if (inc.severity === 'HIGH' || inc.severity === 'CRITICAL') {
          asset.status = 'UNDER_MAINTENANCE';
          const futureConfirmed = reservations.filter(
            (r) => r.assetId === asset.id && r.status === 'CONFIRMED',
          );
          for (const bk of futureConfirmed) {
            const subs = assets.filter(
              (cand) => cand.id !== asset.id && cand.model === asset.model && cand.status === 'AVAILABLE',
            );
            const freeSub = subs.find((s) => isAssetFree(s.id, bk.startTime, bk.endTime).free);
            if (freeSub) {
              bk.originalAssetId = asset.id;
              bk.assetId = freeSub.id;
            } else {
              bk.status = 'CANCELLED';
              bk.cancelReason = 'FORCE_CANCELLED';
            }
          }
        }
        return sendJson(res, 201, inc);
      }

      const resolveMatch = /^\/api\/v1\/admin\/incidents\/(\d+)\/resolve$/.exec(pathname);
      if (method === 'POST' && resolveMatch) {
        const id = Number(resolveMatch[1]);
        const inc = incidents.find((x) => x.id === id);
        if (!inc) return problem(res, 404, 'INCIDENT_NOT_FOUND', 'Not found', pathname);
        inc.status = 'RESOLVED';
        inc.resolvedAt = utcMsToCampusIso(currentNowMs);
        inc.resolvedById = user.id;
        inc.resolutionNotes = body?.resolutionNotes ?? null;
        const stillBlocking = incidents.some(
          (x) =>
            x.assetId === inc.assetId &&
            (x.status === 'IN_REPAIR' ||
              (x.status === 'OPEN' && (x.severity === 'HIGH' || x.severity === 'CRITICAL'))),
        );
        if (!stillBlocking) {
          const asset = assets.find((a) => a.id === inc.assetId);
          if (asset && asset.status !== 'RETIRED') asset.status = 'AVAILABLE';
        }
        return sendJson(res, 200, inc);
      }

      return problem(res, 404, 'NOT_FOUND', `Unhandled mock route: ${method} ${pathname}`, pathname);
    } catch (err) {
      return problem(res, 500, 'INTERNAL_ERROR', err.message, pathname);
    }
  });

  return {
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address();
      return `http://127.0.0.1:${addr.port}`;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
    setHealthStatus(st) {
      healthStatus = st;
    },
    setNowMs(ms) {
      currentNowMs = ms;
    },
    forceOne401OnMe() {
      force401OnceOnMe = true;
    },
    state: { users, categories, rooms, assets, reservations, incidents, loginCalls, requests, tokens },
    nextId: () => ++nextId,
  };
}

describe('steps.mjs', () => {
  it('exposes verbatim demo metadata, 12 steps, 7 Plan B rows, 4 variants, 4 owners, and 6+3+35 seed catalog', () => {
    assert.deepEqual(DEMO_SERIALS, [
      'RIGOL-DS1054Z-001',
      'RIGOL-DS1054Z-002',
      'RIGOL-DS1054Z-003',
      'KEYSIGHT-1204G-001',
      'KEYSIGHT-1204G-002',
    ]);
    assert.deepEqual(DEMO_LABELS, ['Unit 1', 'Unit 2', 'Rigol 3', 'Keysight 1', 'Keysight 2']);

    assert.equal(DEMO_STEPS.length, 12);
    assert.deepEqual(
      DEMO_STEPS.map((s) => s.num),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    );
    for (const step of DEMO_STEPS) {
      assert.ok(['A', 'B', 'NONE'].includes(step.window));
      assert.equal(typeof step.title, 'string');
      assert.equal(typeof step.windowLabel, 'string');
      assert.equal(typeof step.click, 'string');
      assert.equal(typeof step.watchFor, 'string');
      assert.equal(typeof step.say, 'string');
      assert.equal(typeof step.drivable, 'boolean');
      assert.equal(typeof step.routeHint, 'string');
      assert.ok(step.verifyKey === null || typeof step.verifyKey === 'string');
    }
    assert.equal(DEMO_STEPS[0].routeHint, '/reservations');
    assert.equal(DEMO_STEPS[3].window, 'NONE');
    assert.equal(DEMO_STEPS[9].routeHint, '/admin/reliability');
    for (const step of DEMO_STEPS) {
      assert.equal(step.drivable, step.window !== 'NONE');
    }

    assert.equal(PLAN_B.length, 7);
    for (const row of PLAN_B) {
      assert.ok(row.symptom && row.cause && row.planB);
    }

    assert.equal(VARIANTS.length, 4);
    for (const v of VARIANTS) {
      assert.ok(v.id && v.title && v.summary);
      assert.ok(['p4', 'nosub', 'simulator', 'student-report', null].includes(v.action));
    }

    assert.equal(WHO_ANSWERS.length, 4);
    assert.deepEqual(
      WHO_ANSWERS.map((w) => w.owner),
      ['Stefania', 'Calin', 'Liviu', 'Matei'],
    );

    assert.equal(SEED_CATALOG.categories.length, 6);
    assert.equal(SEED_CATALOG.rooms.length, 3);
    assert.equal(SEED_CATALOG.assets.length, 35);
    for (const serial of DEMO_SERIALS) {
      assert.ok(SEED_CATALOG.assets.some((a) => a.serialNumber === serial));
    }
  });
});

describe('api.mjs', () => {
  it('single-flight JWT caching: 3 parallel + sequential getState() calls trigger exactly 1 admin and 1 student login', async () => {
    const mock = createMockCampusServer();
    const baseUrl = await mock.start();
    const logs = [];
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => campusIsoToUtcMs('2026-12-07T14:20:00'),
      onLog: (entry) => logs.push(entry),
    });

    try {
      const parallel = await Promise.all([
        controller.getState(),
        controller.getState(),
        controller.getState(),
      ]);
      for (const s of parallel) {
        assert.equal(s.verdict, 'READY_FOR_PREP');
        assert.equal(s.health.status, 'UP');
        assert.equal(s.units.length, 5);
      }

      const seq = await controller.getState();
      assert.equal(seq.verdict, 'READY_FOR_PREP');

      assert.equal(
        mock.state.loginCalls.filter((e) => e === 'admin@campus.test').length,
        1,
      );
      assert.equal(
        mock.state.loginCalls.filter((e) => e === 'student1@campus.test').length,
        1,
      );

      // Verify zero secrets leak in returned state or logs
      const dump = JSON.stringify({ parallel, seq, logs });
      assert.equal(dump.includes('admin-secret-password'), false);
      assert.equal(dump.includes('student-secret-password'), false);
      assert.equal(dump.includes('admin@campus.test'), false);
      assert.equal(dump.includes('student1@campus.test'), false);
      assert.equal(dump.includes('tok-'), false);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('401 auto-retry: clears only the affected role token, re-logs in once, and succeeds', async () => {
    const mock = createMockCampusServer();
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => campusIsoToUtcMs('2026-12-07T14:20:00'),
    });

    try {
      await controller.getState();
      assert.equal(mock.state.loginCalls.filter((e) => e === 'admin@campus.test').length, 1);
      assert.equal(mock.state.loginCalls.filter((e) => e === 'student1@campus.test').length, 1);

      mock.forceOne401OnMe();
      const afterRetry = await controller.getState();
      assert.equal(afterRetry.verdict, 'READY_FOR_PREP');

      // Only student re-logged in once; admin token stayed valid
      assert.equal(mock.state.loginCalls.filter((e) => e === 'admin@campus.test').length, 1);
      assert.equal(mock.state.loginCalls.filter((e) => e === 'student1@campus.test').length, 2);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('returns clean NOT_READY state when health is down or unreachable without throwing', async () => {
    const mock = createMockCampusServer();
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
    });

    try {
      mock.setHealthStatus('DOWN');
      const down = await controller.getState();
      assert.equal(down.verdict, 'NOT_READY');
      assert.equal(down.health.ok, false);
      assert.ok(down.reasons.length >= 1);
    } finally {
      controller.destroy();
      await mock.stop();
    }

    const unreachable = await controller.getState();
    assert.equal(unreachable.verdict, 'NOT_READY');
    assert.equal(unreachable.health.ok, false);
  });

  it('prepareDemo() resets dirty demo state, books A & B, and checks A out when window is open', async () => {
    // 14:20 -> default A is 14:30-15:30; pick-up opens at 14:15 so window is OPEN immediately
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();

    const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');
    // Seed dirty state: old booking on Unit 1 and open incident on Unit 2
    const unit2 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-002');
    mock.state.reservations.push({
      id: mock.nextId(),
      userId: 2,
      assetId: unit1.id,
      originalAssetId: null,
      startTime: '2026-12-08T10:00:00',
      endTime: '2026-12-08T11:00:00',
      status: 'CONFIRMED',
    });
    unit2.status = 'UNDER_MAINTENANCE';
    mock.state.incidents.push({
      id: mock.nextId(),
      assetId: unit2.id,
      severity: 'HIGH',
      status: 'OPEN',
      description: 'Stale test incident',
    });

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      const state = await controller.prepareDemo();
      assert.equal(state.verdict, 'READY_FOR_DEMO');
      assert.equal(state.studentBookings.length, 2);
      assert.equal(state.studentBookings[0].status, 'CHECKED_OUT');
      assert.equal(state.studentBookings[0].startTime, '2026-12-07T14:30:00');
      assert.equal(state.studentBookings[1].status, 'CONFIRMED');
      assert.equal(state.studentBookings[1].startTime, '2026-12-07T16:00:00');
      assert.equal(state.openIncidents.length, 0);
      assert.equal(state.autoCheckout.armed, false);
      assert.equal(state.detectedStepProgress.bookingAOut, true);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('prepareDemo() arms autoCheckout when A start is >15 min in the future, and refuses non-demo bookings', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T10:00:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      // Explicit A = 11:00 -> pick-up window opens at 10:45 (45 min away)
      const state = await controller.prepareDemo({ date: '2026-12-07', a: '11:00', b: '16:00' });
      assert.equal(state.verdict, 'NOT_READY');
      assert.equal(state.studentBookings[0].status, 'CONFIRMED');
      assert.equal(state.autoCheckout.armed, true);
      assert.equal(state.autoCheckout.openAtMs, campusIsoToUtcMs('2026-12-07T10:45:00'));
      assert.equal(state.autoCheckout.openHhmm, '10:45');
      assert.equal(state.autoCheckout.closeHhmm, '11:30');

      controller.cancelAutoCheckout();
      const afterCancel = await controller.getState();
      assert.equal(afterCancel.autoCheckout.armed, false);

      // Non-demo booking must be refused clearly
      const multimeter = mock.state.assets.find((a) => a.serialNumber === 'FLUKE-115-001');
      await controller.resetDemo();
      mock.state.reservations.push({
        id: mock.nextId(),
        userId: 2,
        assetId: multimeter.id,
        originalAssetId: null,
        startTime: '2026-12-08T10:00:00',
        endTime: '2026-12-08T11:00:00',
        status: 'CONFIRMED',
      });
      await assert.rejects(() => controller.prepareDemo(), /non-demo/i);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('checkoutNow() never checks out booking B when A is already CHECKED_OUT', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T15:50:00'); // inside B window too if someone were careless!
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');

    const bookingAId = mock.nextId();
    const bookingBId = mock.nextId();
    mock.state.reservations.push(
      {
        id: bookingAId,
        userId: 2,
        assetId: unit1.id,
        originalAssetId: null,
        startTime: '2026-12-07T14:30:00',
        endTime: '2026-12-07T15:30:00',
        status: 'CHECKED_OUT',
      },
      {
        id: bookingBId,
        userId: 2,
        assetId: unit1.id,
        originalAssetId: null,
        startTime: '2026-12-07T16:00:00',
        endTime: '2026-12-07T17:00:00',
        status: 'CONFIRMED',
      },
    );

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      const reqsBefore = mock.state.requests.length;
      const state = await controller.checkoutNow();
      const bAfter = state.studentBookings.find((b) => b.id === bookingBId);
      assert.equal(bAfter.status, 'CONFIRMED');
      const checkoutPosts = mock.state.requests
        .slice(reqsBefore)
        .filter((r) => r.method === 'POST' && r.pathname.endsWith('/check-out'));
      assert.equal(checkoutPosts.length, 0);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('setupVariantNoSub() books units 2-5 at B slot and resetDemo() cleans blockers, student demo bookings & incidents while keeping non-demo items untouched', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      await controller.prepareDemo();
      const afterNoSub = await controller.setupVariantNoSub();
      assert.equal(afterNoSub.trackedBlockerCount, 4);
      assert.equal(afterNoSub.verdict, 'NOT_READY'); // Unit 2 is no longer free at B's slot

      // Add a non-demo booking for student and a non-demo open incident
      const multimeter = mock.state.assets.find((a) => a.serialNumber === 'FLUKE-115-001');
      const nonDemoBooking = {
        id: mock.nextId(),
        userId: 2,
        assetId: multimeter.id,
        originalAssetId: null,
        startTime: '2026-12-09T10:00:00',
        endTime: '2026-12-09T11:00:00',
        status: 'CONFIRMED',
      };
      mock.state.reservations.push(nonDemoBooking);

      const nonDemoIncident = {
        id: mock.nextId(),
        assetId: multimeter.id,
        severity: 'LOW',
        status: 'OPEN',
        description: 'Loose battery cover',
      };
      mock.state.incidents.push(nonDemoIncident);

      // Simulate step 3 on Unit 1 before resetting
      const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');
      mock.state.incidents.push({
        id: mock.nextId(),
        assetId: unit1.id,
        severity: 'HIGH',
        status: 'OPEN',
        description: 'Display cracked',
      });
      unit1.status = 'UNDER_MAINTENANCE';

      const afterReset = await controller.resetDemo();
      assert.equal(afterReset.trackedBlockerCount, 0);
      assert.equal(afterReset.openIncidents.length, 0);
      assert.equal(unit1.status, 'AVAILABLE');

      // All 4 admin blockers should be CANCELLED
      const adminBookings = mock.state.reservations.filter((r) => r.userId === 1);
      assert.equal(adminBookings.length, 4);
      assert.ok(adminBookings.every((r) => r.status === 'CANCELLED'));

      // Non-demo student booking and non-demo incident remain untouched
      assert.equal(nonDemoBooking.status, 'CONFIRMED');
      assert.equal(nonDemoIncident.status, 'OPEN');
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('setupVariantP4() creates and resolves 2 LOW incidents on Unit 1', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      const state = await controller.setupVariantP4();
      assert.equal(state.verdict, 'READY_FOR_PREP');
      const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');
      const unit1Incidents = mock.state.incidents.filter((i) => i.assetId === unit1.id);
      assert.equal(unit1Incidents.length, 2);
      assert.ok(unit1Incidents.every((i) => i.severity === 'LOW' && i.status === 'RESOLVED'));
      assert.ok(unit1Incidents.every((i) => i.resolutionNotes === 'Demo P4 health setup'));
      assert.equal(unit1.status, 'AVAILABLE');
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('seedDemoData() is idempotent (run 1 creates 6+3+35+1, run 2 creates 0)', async () => {
    const mock = createMockCampusServer({ initialSeeded: false });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'aws',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
    });

    try {
      const run1 = await controller.seedDemoData();
      assert.equal(run1.created, 45);
      assert.equal(run1.existed, 0);
      assert.deepEqual(run1.breakdown, {
        categories: { created: 6, existed: 0 },
        rooms: { created: 3, existed: 0 },
        assets: { created: 35, existed: 0 },
        students: { created: 1, existed: 0 },
      });

      const run2 = await controller.seedDemoData();
      assert.equal(run2.created, 0);
      assert.equal(run2.existed, 45);
      assert.deepEqual(run2.breakdown, {
        categories: { created: 0, existed: 6 },
        rooms: { created: 0, existed: 3 },
        assets: { created: 0, existed: 35 },
        students: { created: 0, existed: 1 },
      });

      const state = await controller.getState();
      assert.equal(state.verdict, 'READY_FOR_PREP');
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('detectedStepProgress tracks live demo progression through move, return, and resolve', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      const afterPrep = await controller.prepareDemo();
      assert.equal(afterPrep.detectedStepProgress.bookingAOut, true);
      assert.equal(afterPrep.detectedStepProgress.bMovedToUnit2, false);
      assert.equal(afterPrep.detectedStepProgress.activeDemoCount, 2);

      // Simulate Step 3: admin reports HIGH incident on Unit 1 (triggers move of B -> Unit 2)
      const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');
      const incRes = await fetch(`${baseUrl}/api/v1/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${[...mock.state.tokens.entries()].find(([, u]) => u.role === 'ADMIN')[0]}`,
        },
        body: JSON.stringify({
          assetId: unit1.id,
          description: 'Display cracked',
          severity: 'HIGH',
        }),
      });
      const inc = await incRes.json();

      const afterMove = await controller.getState();
      assert.equal(afterMove.detectedStepProgress.incidentId, inc.id);
      assert.equal(afterMove.detectedStepProgress.unit1Maintenance, true);
      assert.equal(afterMove.detectedStepProgress.bMovedToUnit2, true);
      assert.equal(afterMove.detectedStepProgress.aReturned, false);
      assert.equal(afterMove.detectedStepProgress.incidentResolved, false);

      // Simulate Step 8: return booking A
      await fetch(`${baseUrl}/api/v1/admin/reservations/${afterPrep.studentBookings[0].id}/return`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${[...mock.state.tokens.entries()].find(([, u]) => u.role === 'ADMIN')[0]}`,
        },
      });

      const afterReturn = await controller.getState();
      assert.equal(afterReturn.detectedStepProgress.aReturned, true);
      assert.equal(afterReturn.detectedStepProgress.bookingAReturned, true);
      assert.equal(afterReturn.detectedStepProgress.bMovedToUnit2, true);
      assert.equal(afterReturn.detectedStepProgress.incidentResolved, false);

      // Simulate Step 11: resolve incident
      await fetch(`${baseUrl}/api/v1/admin/incidents/${inc.id}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${[...mock.state.tokens.entries()].find(([, u]) => u.role === 'ADMIN')[0]}`,
        },
        body: JSON.stringify({ resolutionNotes: 'Replaced the display' }),
      });

      const afterResolve = await controller.getState();
      assert.equal(afterResolve.detectedStepProgress.unit1Maintenance, false);
      assert.equal(afterResolve.detectedStepProgress.aReturned, true);
      assert.equal(afterResolve.detectedStepProgress.incidentResolved, true);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('prepareDemo() skips B slots where Unit 2 is busy, and resetDemo() leaves untracked admin bookings untouched', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();

    const unit2 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-002');
    const unit3 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-003');
    // Someone else booked Unit 2 at 16:00-17:00
    mock.state.reservations.push({
      id: mock.nextId(),
      userId: 999,
      assetId: unit2.id,
      originalAssetId: null,
      startTime: '2026-12-07T16:00:00',
      endTime: '2026-12-07T17:00:00',
      status: 'CONFIRMED',
    });
    // Pre-existing untracked admin booking on Unit 3 at 17:00-18:00
    const untrackedAdminBooking = {
      id: mock.nextId(),
      userId: 1,
      assetId: unit3.id,
      originalAssetId: null,
      startTime: '2026-12-07T17:00:00',
      endTime: '2026-12-07T18:00:00',
      status: 'CONFIRMED',
    };
    mock.state.reservations.push(untrackedAdminBooking);

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      const state = await controller.prepareDemo();
      assert.equal(state.verdict, 'READY_FOR_DEMO');
      // 16:00 skipped because Unit 2 was occupied -> chose 17:00-18:00
      assert.equal(state.studentBookings[1].startTime, '2026-12-07T17:00:00');
      assert.equal(state.studentBookings[1].endTime, '2026-12-07T18:00:00');

      // Unit 3 already occupied at 17:00 -> setupVariantNoSub skips Unit 3 and books 3 blockers (Units 2, 4, 5)
      const noSub = await controller.setupVariantNoSub();
      assert.equal(noSub.trackedBlockerCount, 3);

      // resetDemo() cancels only the 3 tracked blockers and leaves the untracked admin booking intact
      const afterReset = await controller.resetDemo();
      assert.equal(afterReset.trackedBlockerCount, 0);
      assert.equal(afterReset.verdict, 'READY_FOR_PREP');
      assert.equal(untrackedAdminBooking.status, 'CONFIRMED');
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('invalidateTokens() clears cached JWTs + autoCheckout timer, and same admin/student email is rejected safely', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T10:00:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    let useSameEmail = false;

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: useSameEmail ? 'ADMIN@campus.test' : 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      await controller.prepareDemo({ date: '2026-12-07', a: '11:00', b: '16:00' });
      assert.equal(mock.state.loginCalls.length, 2);

      controller.invalidateTokens();
      const s2 = await controller.getState();
      assert.equal(s2.autoCheckout.armed, false);
      assert.equal(mock.state.loginCalls.length, 4);

      useSameEmail = true;
      controller.invalidateTokens();
      const badState = await controller.getState();
      assert.equal(badState.verdict, 'NOT_READY');
      assert.match(badState.reasons[0], /differ/i);
      await assert.rejects(() => controller.resetDemo(), /differ/i);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('switching baseUrl or invalidateTokens clears trackedBlockerIds, resetDemo paginates admin bookings and never sends blind cancels', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mockA = createMockCampusServer({ nowMs });
    const mockB = createMockCampusServer({ nowMs });
    const baseUrlA = await mockA.start();
    const baseUrlB = await mockB.start();
    let activeUrl = baseUrlA;

    const controller = createDemoController({
      getConfig: () => ({
        target: activeUrl === baseUrlA ? 'local' : 'aws',
        baseUrl: activeUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      // Seed >100 pre-existing admin bookings on mockA (page 1 will hold our tracked blockers!)
      const otherAsset = mockA.state.assets.find((a) => a.serialNumber === 'FLUKE-115-001');
      for (let i = 0; i < 102; i += 1) {
        mockA.state.reservations.push({
          id: mockA.nextId(),
          userId: 1,
          assetId: otherAsset.id,
          originalAssetId: null,
          startTime: '2026-12-10T10:00:00',
          endTime: '2026-12-10T11:00:00',
          status: 'CONFIRMED',
        });
      }

      await controller.prepareDemo();
      const afterNoSub = await controller.setupVariantNoSub();
      assert.equal(afterNoSub.trackedBlockerCount, 4);

      // Externally cancel one of the 4 blockers so it disappears from activeById
      const adminBlockers = mockA.state.reservations.filter(
        (r) => r.userId === 1 && r.assetId !== otherAsset.id,
      );
      const removedBlockerId = adminBlockers[0].id;
      adminBlockers[0].status = 'CANCELLED';

      const reqsBeforeReset = mockA.state.requests.length;
      const afterReset = await controller.resetDemo();
      assert.equal(afterReset.trackedBlockerCount, 0);

      // Must have paginated /reservations/me (page=0 and page=1) and NOT issued a blind cancel on removedBlockerId
      const resetReqs = mockA.state.requests.slice(reqsBeforeReset);
      assert.ok(
        resetReqs.some((r) => r.pathname === '/api/v1/reservations/me' && r.query.includes('page=1')),
      );
      assert.equal(
        resetReqs.some(
          (r) => r.method === 'POST' && r.pathname === `/api/v1/reservations/${removedBlockerId}/cancel`,
        ),
        false,
      );

      // Re-create blockers on A, then switch target baseUrl -> B without calling invalidateTokens()
      await controller.prepareDemo();
      const sA = await controller.setupVariantNoSub();
      assert.equal(sA.trackedBlockerCount, 4);

      activeUrl = baseUrlB;
      const sB = await controller.getState();
      assert.equal(sB.trackedBlockerCount, 0);

      const bReqsBefore = mockB.state.requests.length;
      await controller.resetDemo();
      const bCancelPosts = mockB.state.requests
        .slice(bReqsBefore)
        .filter((r) => r.method === 'POST' && r.pathname.endsWith('/cancel'));
      assert.equal(bCancelPosts.length, 0);
    } finally {
      controller.destroy();
      await mockA.stop();
      await mockB.stop();
    }
  });

  it('authEpoch prevents an invalidated in-flight login from caching a stale JWT', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    let loginAttempt = 0;
    const dataAuthHeaders = [];
    let releaseFirstLogin;
    const firstLoginInFlight = new Promise((resolve) => {
      releaseFirstLogin = resolve;
    });
    let notifyBothFirstLoginsStarted;
    const bothFirstLoginsStarted = new Promise((resolve) => {
      notifyBothFirstLoginsStarted = resolve;
    });

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl: 'http://mock.invalid',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
      fetchFn: async (url, opts) => {
        const u = new URL(url);
        if (u.pathname === '/actuator/health') {
          return new Response(JSON.stringify({ status: 'UP' }), { status: 200 });
        }
        if (u.pathname === '/api/v1/auth/login') {
          const body = JSON.parse(opts.body);
          loginAttempt += 1;
          const attempt = loginAttempt;
          if (attempt <= 2) {
            if (attempt === 2) notifyBothFirstLoginsStarted();
            await firstLoginInFlight;
            return new Response(
              JSON.stringify({
                accessToken: `stale-tok-${body.email}`,
                user: { role: body.email.startsWith('admin') ? 'ADMIN' : 'STUDENT' },
              }),
              { status: 200 },
            );
          }
          return new Response(
            JSON.stringify({
              accessToken: `fresh-tok-${body.email}`,
              user: { role: body.email.startsWith('admin') ? 'ADMIN' : 'STUDENT' },
            }),
            { status: 200 },
          );
        }
        dataAuthHeaders.push(opts?.headers?.Authorization || '');
        if (u.pathname === '/api/v1/assets') {
          const serial = u.searchParams.get('search');
          const idx = DEMO_SERIALS.indexOf(serial);
          return new Response(
            JSON.stringify({
              content:
                idx >= 0
                  ? [{ id: idx + 1, serialNumber: serial, name: serial, model: 'M', status: 'AVAILABLE' }]
                  : [],
              totalPages: 1,
            }),
            { status: 200 },
          );
        }
        if (u.pathname === '/api/v1/reservations/me' || u.pathname === '/api/v1/admin/incidents') {
          return new Response(JSON.stringify({ content: [], totalPages: 0 }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      },
    });

    try {
      const staleStatePromise = controller.getState();
      await bothFirstLoginsStarted;

      // Invalidate mid-flight, then log in fresh BEFORE the stale login resolves
      controller.invalidateTokens();
      const freshState = await controller.getState();
      assert.equal(freshState.verdict, 'READY_FOR_PREP');
      assert.equal(loginAttempt, 4);

      // Now let the invalidated in-flight login resolve: it must NOT overwrite fresh-tok-* in cache
      releaseFirstLogin();
      await staleStatePromise;

      const countBeforeThird = dataAuthHeaders.length;
      const loginsBeforeThird = loginAttempt;
      const thirdState = await controller.getState();
      assert.equal(thirdState.verdict, 'READY_FOR_PREP');
      assert.equal(loginAttempt, loginsBeforeThird);
      const thirdHeaders = dataAuthHeaders.slice(countBeforeThird);
      assert.ok(thirdHeaders.length > 0);
      assert.ok(thirdHeaders.every((h) => h.startsWith('Bearer fresh-tok-')));
    } finally {
      controller.destroy();
    }
  });

  it('setupVariantNoSub() throws when availability check returns an HTTP error', async () => {
    const nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ nowMs });
    const baseUrl = await mock.start();
    let failAvailabilityOnce = false;

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
      fetchFn: async (url, opts) => {
        if (failAvailabilityOnce && String(url).includes('/api/v1/reservations/availability')) {
          failAvailabilityOnce = false;
          return new Response(
            JSON.stringify({ code: 'INTERNAL_ERROR', detail: 'Availability service down' }),
            { status: 500 },
          );
        }
        return globalThis.fetch(url, opts);
      },
    });

    try {
      await controller.prepareDemo();
      failAvailabilityOnce = true;
      await assert.rejects(() => controller.setupVariantNoSub(), /Availability service down/);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('armed auto-checkout timer fires automatically and executes checkoutNow()', async () => {
    const openAtMs = campusIsoToUtcMs('2026-12-07T14:15:00');
    let currentNowMs = openAtMs - 30;
    const mock = createMockCampusServer({ nowMs: currentNowMs });
    const baseUrl = await mock.start();

    let resolveAutoCheckoutLog;
    const autoCheckoutDone = new Promise((resolve, reject) => {
      resolveAutoCheckoutLog = { resolve, reject };
    });

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => currentNowMs,
      autoCheckoutBufferMs: 0,
      onLog: (entry) => {
        if (entry.message.startsWith('Checked out booking A')) {
          resolveAutoCheckoutLog.resolve(entry);
        } else if (entry.level === 'error' && entry.message.startsWith('Auto-checkout failed')) {
          resolveAutoCheckoutLog.reject(new Error(entry.message));
        }
      },
    });

    try {
      const afterPrep = await controller.prepareDemo();
      assert.equal(afterPrep.autoCheckout.armed, true);
      assert.equal(afterPrep.autoCheckout.msUntilOpen, 30);
      assert.equal(afterPrep.studentBookings[0].status, 'CONFIRMED');

      // Advance clock past 14:15:00 open boundary before the 30 ms timer executes check-out
      currentNowMs = openAtMs + 50;
      mock.setNowMs(currentNowMs);

      await Promise.race([
        autoCheckoutDone,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Auto-checkout timer did not fire in time')), 2000),
        ),
      ]);

      const afterTimer = await controller.getState();
      assert.equal(afterTimer.verdict, 'READY_FOR_DEMO');
      assert.equal(afterTimer.autoCheckout.armed, false);
      assert.equal(afterTimer.studentBookings[0].status, 'CHECKED_OUT');
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('401 and 429 login cooldowns block repeated /login attempts across polls and clear on invalidateTokens() or config key change', async () => {
    let nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    let studentEmail = 'student1@campus.test';
    let loginMode = '401';
    let retryAfterHeader = null;
    const loginAttempts = [];

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl: 'http://mock-cooldown.invalid',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail,
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
      fetchFn: async (url, opts) => {
        const u = new URL(url);
        if (u.pathname === '/actuator/health') {
          return new Response(JSON.stringify({ status: 'UP' }), { status: 200 });
        }
        if (u.pathname === '/api/v1/auth/login') {
          const body = JSON.parse(opts.body);
          loginAttempts.push(body.email);
          if (body.email === 'admin@campus.test') {
            return new Response(
              JSON.stringify({ accessToken: 'adm-tok', user: { role: 'ADMIN' } }),
              { status: 200 },
            );
          }
          if (loginMode === '401') {
            return new Response(
              JSON.stringify({ code: 'INVALID_CREDENTIALS', detail: 'Bad credentials' }),
              { status: 401 },
            );
          }
          if (loginMode === '429') {
            const headers = retryAfterHeader !== null ? { 'Retry-After': String(retryAfterHeader) } : {};
            return new Response(
              JSON.stringify({ code: 'RATE_LIMITED', detail: 'Too many login attempts' }),
              { status: 429, headers },
            );
          }
          return new Response(
            JSON.stringify({ accessToken: 'stu-tok', user: { role: 'STUDENT' } }),
            { status: 200 },
          );
        }
        if (u.pathname === '/api/v1/assets') {
          const serial = u.searchParams.get('search');
          const idx = DEMO_SERIALS.indexOf(serial);
          return new Response(
            JSON.stringify({
              content:
                idx >= 0
                  ? [{ id: idx + 1, serialNumber: serial, name: serial, model: 'M', status: 'AVAILABLE' }]
                  : [],
              totalPages: 1,
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ content: [], totalPages: 0 }), { status: 200 });
      },
    });

    try {
      // 1. 401 sets a 30s cooldown: repeated 3s polls must NOT hit /login again
      const s1 = await controller.getState();
      assert.equal(s1.verdict, 'NOT_READY');
      assert.equal(loginAttempts.filter((e) => e !== 'admin@campus.test').length, 1);

      nowMs += 3_000;
      const s2 = await controller.getState();
      assert.equal(s2.verdict, 'NOT_READY');
      assert.equal(s2.reasons[0], s1.reasons[0]);
      assert.equal(loginAttempts.filter((e) => e !== 'admin@campus.test').length, 1);

      nowMs += 26_000; // 29s elapsed (< 30s)
      await controller.getState();
      assert.equal(loginAttempts.filter((e) => e !== 'admin@campus.test').length, 1);

      // invalidateTokens() clears cooldown immediately
      controller.invalidateTokens();
      await controller.getState();
      assert.equal(loginAttempts.filter((e) => e !== 'admin@campus.test').length, 2);

      // Config key change clears student cooldown immediately
      studentEmail = 'student2@campus.test';
      await controller.getState();
      assert.equal(loginAttempts.filter((e) => e === 'student2@campus.test').length, 1);

      // Advancing past 30s allows retry
      nowMs += 30_000;
      loginMode = '429';
      retryAfterHeader = '45';
      const s429 = await controller.getState();
      assert.equal(s429.verdict, 'NOT_READY');
      assert.match(s429.reasons[0], /429/);
      assert.match(s429.reasons[0], /\d{2}:\d{2}:\d{2}/);
      const countAfter429 = loginAttempts.length;

      nowMs += 44_000;
      await controller.getState();
      assert.equal(loginAttempts.length, countAfter429);

      // Clamping checks: 1s -> 5s, 900s -> 300s, non-numeric -> 60s
      nowMs += 1_000; // 45s elapsed -> unblocked
      retryAfterHeader = '1';
      await controller.getState();
      const countAfterClampLow = loginAttempts.length;
      nowMs += 4_000;
      await controller.getState();
      assert.equal(loginAttempts.length, countAfterClampLow);
      nowMs += 1_000; // 5s elapsed -> unblocked

      retryAfterHeader = '900';
      await controller.getState();
      const countAfterClampHigh = loginAttempts.length;
      nowMs += 299_000;
      await controller.getState();
      assert.equal(loginAttempts.length, countAfterClampHigh);
      nowMs += 1_000; // 300s elapsed -> unblocked

      retryAfterHeader = 'not-a-number';
      await controller.getState();
      const countAfterDefault = loginAttempts.length;
      nowMs += 59_000;
      await controller.getState();
      assert.equal(loginAttempts.length, countAfterDefault);
      nowMs += 1_000; // 60s elapsed -> unblocked

      loginMode = '200';
      const okState = await controller.getState();
      assert.equal(okState.verdict, 'READY_FOR_PREP');
    } finally {
      controller.destroy();
    }
  });

  it('seedDemoData() skips student login probe when cached and clears 401 cooldown after registering student', async () => {
    let nowMs = campusIsoToUtcMs('2026-12-07T14:20:00');
    const mock = createMockCampusServer({ initialSeeded: false, nowMs });
    const baseUrl = await mock.start();
    const controller = createDemoController({
      getConfig: () => ({
        target: 'aws',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => nowMs,
    });

    try {
      // Fresh DB: getState() hits 401 on student login -> sets 30s student cooldown
      const beforeSeed = await controller.getState();
      assert.equal(beforeSeed.verdict, 'NOT_READY');

      // seedDemoData() still registers the demo student and clears student cooldown so getState() works right away
      const run1 = await controller.seedDemoData();
      assert.equal(run1.breakdown.students.created, 1);

      const afterRun1 = await controller.getState();
      assert.equal(afterRun1.verdict, 'READY_FOR_PREP');

      // Now studentToken IS cached: seedDemoData() must skip POST /api/v1/auth/login probe!
      const loginsBeforeSeed2 = mock.state.loginCalls.length;
      const run2 = await controller.seedDemoData();
      assert.equal(run2.breakdown.students.existed, 1);
      assert.equal(run2.breakdown.students.created, 0);
      assert.equal(mock.state.loginCalls.length, loginsBeforeSeed2);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });

  it('resetDemo() falls back from STUDENT to ADMIN when STUDENT cancel returns 409 CANCELLATION_NOT_ALLOWED', async () => {
    // Clock skew: controller thinks now is 14:29:55 (before 14:30 start), server clock is 14:30:05 (past start)
    const controllerNowMs = campusIsoToUtcMs('2026-12-07T14:29:55');
    const serverNowMs = campusIsoToUtcMs('2026-12-07T14:30:05');
    const mock = createMockCampusServer({ nowMs: serverNowMs });
    const baseUrl = await mock.start();

    const unit1 = mock.state.assets.find((a) => a.serialNumber === 'RIGOL-DS1054Z-001');
    const bookingId = mock.nextId();
    mock.state.reservations.push({
      id: bookingId,
      userId: 2,
      assetId: unit1.id,
      originalAssetId: null,
      startTime: '2026-12-07T14:30:00',
      endTime: '2026-12-07T15:30:00',
      status: 'CONFIRMED',
    });

    const controller = createDemoController({
      getConfig: () => ({
        target: 'local',
        baseUrl,
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-secret-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-secret-password',
      }),
      nowFn: () => controllerNowMs,
    });

    try {
      const reqsBefore = mock.state.requests.length;
      const state = await controller.resetDemo();
      assert.equal(state.verdict, 'READY_FOR_PREP');
      assert.equal(state.studentBookings.length, 0);
      assert.equal(mock.state.reservations[0].status, 'CANCELLED');

      const cancelReqs = mock.state.requests
        .slice(reqsBefore)
        .filter((r) => r.method === 'POST' && r.pathname === `/api/v1/reservations/${bookingId}/cancel`);
      assert.equal(cancelReqs.length, 2);
    } finally {
      controller.destroy();
      await mock.stop();
    }
  });
});

// ---------------------------------------------------------------------------
// Task 3: driver.mjs optional Playwright live browser driver tests
// ---------------------------------------------------------------------------

function parsePngChunks(buf) {
  const chunks = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + len);
    const crc = buf.readUInt32BE(offset + 8 + len);
    chunks.push({ type, data, crc });
    offset += 12 + len;
  }
  return chunks;
}

function createFakePlaywright({
  reportIncidentNotice = 'Incident #77 reported. The equipment is out of use.',
  emitToastOnReport = true,
  toastText = 'Reservation Reassigned: Your reservation #202 has been moved from Rigol DS1054Z Digital Oscilloscope 1 to Rigol DS1054Z Digital Oscilloscope 2',
  movedInitiallyVisible = true,
  toastWaitDelayMs = 15,
  launchDelayMs = 0,
  failAdminLoginMessage = null,
} = {}) {
  const events = [];
  const launches = [];
  const initScripts = [];
  const uploads = [];
  let closedA = false;
  let closedB = false;

  let dialogOpenB = false;
  let resolveModalOpenB = false;
  let dialogOpenA = false;
  let reportedNoticeVisibleB = false;
  let returnNoticeVisibleB = false;
  let resolvedNoticeVisibleB = false;
  let movedVisibleA = movedInitiallyVisible;
  let toastTriggeredA = false;
  let toastWaitersA = [];

  function triggerToastA() {
    toastTriggeredA = true;
    const waiting = toastWaitersA.splice(0);
    for (const w of waiting) w.resolve();
  }

  function resolveToastWaiterAt(index, nextText) {
    if (nextText !== undefined) toastText = nextText;
    toastTriggeredA = true;
    const w = toastWaitersA[index];
    if (w) w.resolve();
  }

  function makePage(side) {
    let currentUrl = 'about:blank';
    const closeHandlers = [];

    function makeLocator(kind, arg, opts = {}) {
      const selDesc = `${side}:${kind}:${String(arg)}${opts?.name ? `[name=${String(opts.name)}]` : ''}${opts?.hasText ? `[hasText=${String(opts.hasText)}]` : ''}`;
      return {
        first() {
          return makeLocator(kind, arg, { ...opts, pos: 'first' });
        },
        last() {
          return makeLocator(kind, arg, { ...opts, pos: 'last' });
        },
        locator(subKind, subOpts) {
          return makeLocator('sub', `${selDesc}->${subKind}`, subOpts);
        },
        getByLabel(lbl) {
          return makeLocator('label', `${selDesc}->${String(lbl)}`);
        },
        getByRole(role, roleOpts = {}) {
          return makeLocator('role', `${selDesc}->${role}`, roleOpts);
        },
        getByText(txt) {
          return makeLocator('text', `${selDesc}->${String(txt)}`);
        },
        async fill(value) {
          events.push({ side, action: 'fill', target: selDesc, value });
        },
        async click() {
          events.push({ side, action: 'click', target: selDesc });
          const optName = opts?.name instanceof RegExp ? opts.name.source : String(opts?.name ?? '');
          if (side === 'B') {
            if (side === 'B' && kind === 'role' && arg === 'button' && optName === 'Sign in' && failAdminLoginMessage) {
              throw new Error(failAdminLoginMessage);
            }
            if (/Report damage for Rigol DS1054Z Digital Oscilloscope 1/i.test(optName)) {
              dialogOpenB = true;
            }
            if (String(arg).endsWith('->button') && optName === 'Report') {
              dialogOpenB = false;
              reportedNoticeVisibleB = Boolean(reportIncidentNotice);
              if (emitToastOnReport === true) {
                setTimeout(triggerToastA, toastWaitDelayMs);
              }
            }
            if (/Return Rigol DS1054Z Digital Oscilloscope 1/i.test(optName)) {
              returnNoticeVisibleB = true;
            }
            if (kind === 'role' && arg === 'button' && /Resolve/i.test(optName)) {
              resolveModalOpenB = true;
            }
            if (String(arg).endsWith('->button') && /Resolve/i.test(optName)) {
              resolveModalOpenB = false;
              resolvedNoticeVisibleB = true;
            }
          }
          if (side === 'A') {
            if (/Report.*Rigol DS1054Z Digital Oscilloscope 1/i.test(optName)) {
              currentUrl = 'https://demo.example.com/incidents?assetId=1';
              dialogOpenA = true;
            }
          }
        },
        async setInputFiles(fileSpec) {
          events.push({ side, action: 'setInputFiles', target: selDesc, name: fileSpec?.name, mimeType: fileSpec?.mimeType });
          uploads.push(fileSpec);
        },
        async waitFor(waitOpts = {}) {
          events.push({ side, action: 'waitFor', target: selDesc });
          if (side === 'B' && /Incident #/i.test(String(arg))) {
            if (reportIncidentNotice === null) {
              throw new Error('Timeout waiting for incident notice');
            }
            return;
          }
          if (side === 'A' && String(arg).includes('.mantine-Notification-root')) {
            if (emitToastOnReport !== 'manual' && toastTriggeredA) return;
            await new Promise((resolve, reject) => {
              const timeoutMs = waitOpts?.timeout ?? 500;
              const timer = setTimeout(() => {
                toastWaitersA = toastWaitersA.filter((w) => w.resolve !== onDone);
                reject(new Error('Timeout waiting for notification toast'));
              }, Math.min(timeoutMs, emitToastOnReport === 'manual' ? 1000 : 80));
              function onDone() {
                clearTimeout(timer);
                resolve();
              }
              toastWaitersA.push({ resolve: onDone });
            });
            return;
          }
          if (side === 'A' && /Moved from/i.test(String(arg))) {
            if (!movedVisibleA) throw new Error('Moved from not visible yet');
          }
        },
        async isVisible() {
          if (side === 'B') {
            if (kind === 'role' && arg === 'dialog') return dialogOpenB || resolveModalOpenB;
            if (String(arg).endsWith('->What is wrong?')) return dialogOpenB;
            if (kind === 'text' && /Incident #/i.test(String(arg))) return reportedNoticeVisibleB;
            if (kind === 'text' && /returned/i.test(String(arg))) return returnNoticeVisibleB;
            if (kind === 'text' && /resolved/i.test(String(arg))) return resolvedNoticeVisibleB;
          }
          if (side === 'A') {
            const optName = opts?.name instanceof RegExp ? opts.name.source : String(opts?.name ?? '');
            if (kind === 'role' && arg === 'dialog') return dialogOpenA;
            if (String(arg).includes('.mantine-Notification-root')) return toastTriggeredA;
            if (kind === 'text' && /Moved from/i.test(String(arg))) return movedVisibleA;
            if (kind === 'role' && arg === 'link' && /Report.*Rigol/i.test(optName)) {
              return currentUrl.includes('/reservations');
            }
          }
          return true;
        },
        async textContent(tcOpts) {
          events.push({ side, action: 'textContent', target: selDesc, opts: tcOpts });
          if (side === 'B' && String(arg).includes('Incident #')) {
            return reportIncidentNotice;
          }
          if (side === 'A' && String(arg).includes('.mantine-Notification-root')) {
            return toastTriggeredA ? toastText : null;
          }
          return '';
        },
      };
    }

    const page = {
      setDefaultTimeout() {},
      url() {
        return currentUrl;
      },
      isClosed() {
        return side === 'A' ? closedA : closedB;
      },
      on(ev, fn) {
        if (ev === 'close') closeHandlers.push(fn);
      },
      async goto(url) {
        currentUrl = url;
        events.push({ side, action: 'goto', url });
      },
      async reload() {
        movedVisibleA = true;
        events.push({ side, action: 'reload', url: currentUrl });
      },
      async bringToFront() {
        events.push({ side, action: 'bringToFront' });
      },
      async waitForURL(pred) {
        currentUrl = 'https://demo.example.com/catalog';
        events.push({ side, action: 'waitForURL', passed: pred(new URL(currentUrl)) });
      },
      async waitForResponse(pred) {
        events.push({ side, action: 'waitForResponse', matched: pred({ url: () => 'https://demo.example.com/api/v1/live/stream' }) });
        return { url: () => 'https://demo.example.com/api/v1/live/stream' };
      },
      async close() {
        if (side === 'A') closedA = true;
        else closedB = true;
        for (const fn of closeHandlers) fn();
      },
      getByLabel(lbl) {
        return makeLocator('label', lbl);
      },
      getByRole(role, opts) {
        return makeLocator('role', role, opts);
      },
      getByText(txt) {
        return makeLocator('text', txt);
      },
      locator(sel, opts) {
        return makeLocator('locator', sel, opts);
      },
    };
    return page;
  }

  let launchCount = 0;
  const pw = {
    chromium: {
      async launch(launchOpts) {
        if (launchDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, launchDelayMs));
        }
        const side = launchCount === 0 ? 'A' : 'B';
        launchCount += 1;
        launches.push({ side, launchOpts });
        const disconnectedHandlers = [];
        let browserClosed = false;
        const page = makePage(side);
        const context = {
          async addInitScript(fn, arg) {
            initScripts.push({ side, fn, arg });
          },
          async newPage() {
            return page;
          },
          async close() {
            await page.close();
          },
        };
        return {
          on(ev, fn) {
            if (ev === 'disconnected') disconnectedHandlers.push(fn);
          },
          async newContext(ctxOpts) {
            launches[launches.length - 1].ctxOpts = ctxOpts;
            return context;
          },
          async close() {
            if (browserClosed) return;
            browserClosed = true;
            await page.close();
            events.push({ side, action: 'browser.close' });
            for (const fn of disconnectedHandlers) fn();
          },
        };
      },
    },
  };

  return {
    pw,
    events,
    launches,
    initScripts,
    uploads,
    toastWaitersA,
    resolveToastWaiterAt,
    simulateManualCloseA() {
      closedA = true;
    },
    simulateManualCloseB() {
      closedB = true;
    },
  };
}

describe('driver.mjs', () => {
  it('buildSampleDamagePng() produces a valid 160x100 PNG buffer with IHDR, IDAT, IEND and valid CRC32', () => {
    const png = buildSampleDamagePng();
    assert.ok(Buffer.isBuffer(png));
    assert.ok(png.length > 100);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const chunks = parsePngChunks(png);
    const types = chunks.map((c) => c.type);
    assert.equal(types[0], 'IHDR');
    assert.ok(types.includes('IDAT'));
    assert.equal(types[types.length - 1], 'IEND');

    const ihdr = chunks[0].data;
    assert.equal(ihdr.readUInt32BE(0), 160);
    assert.equal(ihdr.readUInt32BE(4), 100);

    // Every chunk CRC32 must match IEEE CRC32(type + data)
    for (const c of chunks) {
      const expected = zlib.crc32(Buffer.concat([Buffer.from(c.type, 'ascii'), c.data])) >>> 0;
      assert.equal(c.crc, expected, `Invalid CRC for ${c.type}`);
    }

    // Compressed scanlines must inflate cleanly (100 rows * (1 filter + 160*3 RGB))
    const idatBuf = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
    const inflated = zlib.inflateSync(idatBuf);
    assert.equal(inflated.length, 100 * (1 + 160 * 3));
  });

  it('findPlaywrightModule() returns null when absent and resolves files or directories containing index.mjs/js', async () => {
    assert.equal(findPlaywrightModule(['/nonexistent-path-xyz']), null);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cockpit-pw-'));
    try {
      const filePath = path.join(tmpDir, 'custom-playwright.mjs');
      await fs.writeFile(filePath, 'export const chromium = {};\n', 'utf8');
      assert.equal(findPlaywrightModule(['/nonexistent-path-xyz', filePath]), filePath);

      const modDir = path.join(tmpDir, 'pw-dir');
      await fs.mkdir(modDir);
      const indexJs = path.join(modDir, 'index.js');
      await fs.writeFile(indexJs, 'module.exports = {};\n', 'utf8');
      assert.equal(findPlaywrightModule([modDir]), indexJs);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('reports unavailable cleanly when Playwright is missing and rejects launchWindows without crashing driveStep', async () => {
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'secret-admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'secret-student-password',
      }),
      getState: async () => ({}),
      searchPaths: ['/nonexistent-path-xyz'],
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    const st = driver.getDriverStatus();
    assert.equal(st.available, false);
    assert.equal(st.playwrightPath, null);
    assert.equal(st.launched, false);
    assert.equal(st.windowAOpen, false);
    assert.equal(st.windowBOpen, false);

    await assert.rejects(() => driver.launchWindows(), /Playwright not found/i);

    const step1 = await driver.driveStep(1);
    assert.equal(step1.ok, false);
    assert.match(step1.message, /not open|launch/i);

    // Step 4 is a presenter pause (window: NONE) so it still succeeds gracefully
    const step4 = await driver.driveStep(4);
    assert.equal(step4.ok, true);
  });

  it('drives launch, manual close detection, Step 3 PNG+toast race, Step 5, Step 11, and closeWindows with mock Playwright', async () => {
    const fake = createFakePlaywright();
    const logs = [];
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com/',
        adminEmail: 'secret.admin@campus.test',
        adminPassword: 'SuperSecretAdminPassword!',
        studentEmail: 'secret.student@campus.test',
        studentPassword: 'SuperSecretStudentPassword!',
      }),
      getState: async () => ({
        detectedStepProgress: { incidentId: 77 },
        openIncidents: [{ id: 77 }],
      }),
      onLog: (entry) => logs.push(entry),
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    });

    assert.equal(driver.getDriverStatus().available, true);

    const launchedStatus = await driver.launchWindows();
    assert.equal(launchedStatus.launched, true);
    assert.equal(launchedStatus.windowAOpen, true);
    assert.equal(launchedStatus.windowBOpen, true);
    assert.equal(fake.launches.length, 2);

    // SSE stream listener must be registered AFTER loginAt (waitForURL) and BEFORE goto(/reservations)
    const loginUrlIdx = fake.events.findIndex((e) => e.side === 'A' && e.action === 'waitForURL');
    const sseWaitIdx = fake.events.findIndex((e) => e.side === 'A' && e.action === 'waitForResponse');
    const reservationsGotoIdx = fake.events.findIndex(
      (e) => e.side === 'A' && e.action === 'goto' && e.url === 'https://demo.example.com/reservations',
    );
    assert.ok(loginUrlIdx >= 0 && sseWaitIdx > loginUrlIdx, 'SSE waitForResponse must start after loginAt');
    assert.ok(reservationsGotoIdx > sseWaitIdx, 'SSE waitForResponse must start before goto(/reservations)');
    assert.equal(fake.launches[0].launchOpts.headless, false);
    assert.ok(fake.launches[0].launchOpts.args.includes('--window-position=0,0'));
    assert.ok(fake.launches[1].launchOpts.args.includes('--window-position=960,0'));

    // Both contexts receive the email masker init script + CSS text-security disc rule
    assert.equal(fake.initScripts.length, 2);
    for (const script of fake.initScripts) {
      assert.match(script.fn.toString(), /-webkit-text-security:disc/);
      assert.deepEqual(script.arg.pairs, [
        ['secret.student@campus.test', 'student@demo'],
        ['secret.admin@campus.test', 'admin@demo'],
      ]);
    }

    // Logs must never contain raw emails or passwords
    const logDump = JSON.stringify(logs);
    assert.equal(logDump.includes('SuperSecretAdminPassword!'), false);
    assert.equal(logDump.includes('SuperSecretStudentPassword!'), false);
    assert.equal(logDump.includes('secret.admin@campus.test'), false);
    assert.equal(logDump.includes('secret.student@campus.test'), false);

    // Step 3 (self-sufficient: opens Report dialog if not yet open, starts A toast watch BEFORE Report click, attaches PNG)
    const s3 = await driver.driveStep(3);
    assert.equal(s3.ok, true);
    assert.equal(s3.incidentId, '77');
    assert.equal(driver.getDriverStatus().lastIncidentId, '77');

    assert.equal(fake.uploads.length, 1);
    assert.equal(fake.uploads[0].name, 'cracked-display.png');
    assert.equal(fake.uploads[0].mimeType, 'image/png');
    assert.deepEqual([...fake.uploads[0].buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const toastWatchIdx = fake.events.findIndex(
      (e) => e.side === 'A' && e.action === 'waitFor' && e.target.includes('.mantine-Notification-root'),
    );
    const reportClickIdx = fake.events.findIndex(
      (e) => e.side === 'B' && e.action === 'click' && e.target.includes('->button[name=Report]'),
    );
    assert.ok(toastWatchIdx >= 0, 'Window A toast watcher should be started in Step 3');
    assert.ok(reportClickIdx > toastWatchIdx, 'Window A toast watcher must start BEFORE clicking Report');

    // Step 5 awaits/reports the live reassignment toast
    const s5 = await driver.driveStep(5);
    assert.equal(s5.ok, true);
    assert.equal(s5.toastSeen, true);
    assert.equal(driver.getDriverStatus().lastToastSeen, true);
    assert.match(driver.getDriverStatus().lastToastText, /Reservation Reassigned/);

    // Step 11 navigates to /incidents/77, clicks Resolve, fills 'Replaced the display', confirms Resolve
    const s11 = await driver.driveStep(11);
    assert.equal(s11.ok, true);
    assert.equal(s11.incidentId, '77');
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'goto' && e.url === 'https://demo.example.com/incidents/77'));
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'fill' && e.value === 'Replaced the display'));
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'click' && e.target.includes('->button[name=') && e.target.includes('Resolve')));

    // Simulate presenter manually closing Window A
    fake.simulateManualCloseA();
    const afterCloseA = driver.getDriverStatus();
    assert.equal(afterCloseA.windowAOpen, false);
    assert.equal(afterCloseA.windowBOpen, true);
    assert.equal(afterCloseA.launched, true);

    const step1AfterClose = await driver.driveStep(1);
    assert.equal(step1AfterClose.ok, false);
    assert.match(step1AfterClose.message, /not open/i);

    await driver.closeWindows();
    const afterCloseAll = driver.getDriverStatus();
    assert.equal(afterCloseAll.launched, false);
    assert.equal(afterCloseAll.windowAOpen, false);
    assert.equal(afterCloseAll.windowBOpen, false);
    assert.equal(afterCloseAll.lastIncidentId, null);
    assert.equal(afterCloseAll.lastToastSeen, false);
  });

  it('drives remaining steps (1, 2, 6, 7, 8, 9, 10, 12), variants (simulator, student-report), and invalid steps safely', async () => {
    const fake = createFakePlaywright({
      reportIncidentNotice: 'Saved without id text',
      emitToastOnReport: false,
      movedInitiallyVisible: false,
    });
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({
        detectedStepProgress: { incidentId: 91 },
        openIncidents: [{ id: 91 }],
      }),
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    await driver.launchWindows();

    // Invalid step numbers never throw
    assert.equal((await driver.driveStep(0)).ok, false);
    assert.equal((await driver.driveStep(13)).ok, false);
    assert.equal((await driver.driveStep(2.5)).ok, false);

    // Step 1 keeps Window A on /reservations without unnecessary reload
    const gotosBeforeS1 = fake.events.filter((e) => e.side === 'A' && e.action === 'goto').length;
    assert.equal((await driver.driveStep(1)).ok, true);
    const gotosAfterS1 = fake.events.filter((e) => e.side === 'A' && e.action === 'goto').length;
    assert.equal(gotosAfterS1, gotosBeforeS1);

    // Step 2 opens Report damage dialog on Window B
    assert.equal((await driver.driveStep(2)).ok, true);

    // Step 3 falls back to getState() incidentId when notice lacks #N
    const s3 = await driver.driveStep(3);
    assert.equal(s3.ok, true);
    assert.equal(s3.incidentId, '91');

    // Step 5 when toast did not fire reports toastSeen: false cleanly
    const s5 = await driver.driveStep(5);
    assert.equal(s5.ok, true);
    assert.equal(s5.toastSeen, false);

    // Step 6 reloads once when Moved from is not initially visible
    assert.equal((await driver.driveStep(6)).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'A' && e.action === 'reload'));

    // Steps 7, 8, 9, 10, 12
    const s7 = await driver.driveStep(7);
    assert.equal(s7.ok, true);
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'goto' && e.url.endsWith('/incidents/91')));

    assert.equal((await driver.driveStep(8)).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'click' && /Return Rigol DS1054Z Digital Oscilloscope 1/i.test(e.target)));

    assert.equal((await driver.driveStep(9)).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'goto' && e.url.endsWith('/admin/reassignments')));

    assert.equal((await driver.driveStep(10)).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'goto' && e.url.endsWith('/admin/reliability')));

    assert.equal((await driver.driveStep(12)).ok, true);

    // Variants: simulator (Window B) & student-report (Window A)
    assert.equal((await driver.driveVariant('simulator')).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'B' && e.action === 'goto' && e.url.endsWith('/admin/maintenance-simulator')));

    assert.equal((await driver.driveVariant('student-report')).ok, true);
    assert.ok(fake.events.some((e) => e.side === 'A' && e.action === 'click' && /Report.*Rigol DS1054Z Digital Oscilloscope 1/i.test(e.target)));

    // Unknown variant fails cleanly
    assert.equal((await driver.driveVariant('unknown')).ok, false);

    await driver.closeWindows();
  });

  it('concurrent launchWindows() calls share one single-flight launch, and launch failure scrubs secrets from error and logs', async () => {
    // 1. Concurrent double-clicks share one launch
    const fake1 = createFakePlaywright({ launchDelayMs: 25 });
    const driver1 = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      loadPlaywright: async () => fake1.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    const [st1, st2] = await Promise.all([driver1.launchWindows(), driver1.launchWindows()]);
    assert.equal(st1.launched, true);
    assert.equal(st2.launched, true);
    assert.equal(fake1.launches.length, 2);
    assert.equal(
      fake1.events.filter((e) => e.action === 'click' && e.target.includes('button[name=Sign in]')).length,
      2,
    );
    await driver1.closeWindows();

    // 2. Playwright failure containing studentPassword and adminEmail is scrubbed in thrown error and logs
    const leakedPass = 'TopSecretStudentPass#99';
    const leakedAdminEmail = 'real.admin.secret@campus.test';
    const fake2 = createFakePlaywright({
      failAdminLoginMessage: `Login timeout for ${leakedAdminEmail} after using ${leakedPass}`,
    });
    const logs = [];
    const driver2 = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: leakedAdminEmail,
        adminPassword: 'TopSecretAdminPass#99',
        studentEmail: 'real.student.secret@campus.test',
        studentPassword: leakedPass,
      }),
      getState: async () => ({}),
      onLog: (entry) => logs.push(entry),
      loadPlaywright: async () => fake2.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    let caughtErr = null;
    try {
      await driver2.launchWindows();
    } catch (err) {
      caughtErr = err;
    }
    assert.ok(caughtErr instanceof Error, 'Expected launchWindows() to reject when login fails');
    assert.equal(caughtErr.message.includes(leakedPass), false);
    assert.equal(caughtErr.message.includes(leakedAdminEmail), false);
    assert.match(caughtErr.message, /\*\*\*/);

    const logDump = JSON.stringify(logs);
    assert.equal(logDump.includes(leakedPass), false);
    assert.equal(logDump.includes(leakedAdminEmail), false);
    assert.equal(driver2.getDriverStatus().launched, false);
  });

  it('Step 3 skips notice textContent when notice times out, and toastEpoch prevents earlier Step 3 watcher from overwriting later run', async () => {
    const fake = createFakePlaywright({
      reportIncidentNotice: null,
      emitToastOnReport: 'manual',
    });
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({
        detectedStepProgress: { incidentId: 105 },
        openIncidents: [{ id: 105 }],
      }),
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    await driver.launchWindows();

    // Run 1 of Step 3: notice times out (null) -> textContent must NOT be called on noticeLocator
    const firstS3 = await driver.driveStep(3);
    assert.equal(firstS3.ok, true);
    assert.equal(firstS3.incidentId, '105');
    assert.equal(
      fake.events.some((e) => e.side === 'B' && e.action === 'textContent' && e.target.includes('Incident #')),
      false,
    );
    assert.equal(fake.toastWaitersA.length, 1);

    // Run 2 of Step 3: registers a new toast watcher with higher toastEpoch
    const secondS3 = await driver.driveStep(3);
    assert.equal(secondS3.ok, true);
    assert.equal(fake.toastWaitersA.length, 2);

    // Resolve ONLY the stale Run 1 toast watcher: toastEpoch must ignore it!
    fake.resolveToastWaiterAt(0, 'Stale Toast From Run 1');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(driver.getDriverStatus().lastToastSeen, false);
    assert.equal(driver.getDriverStatus().lastToastText, null);

    // Now resolve the current Run 2 toast watcher: must be accepted!
    fake.resolveToastWaiterAt(1, 'Reservation Reassigned: Fresh Run 2 Toast');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(driver.getDriverStatus().lastToastSeen, true);
    assert.equal(driver.getDriverStatus().lastToastText, 'Reservation Reassigned: Fresh Run 2 Toast');

    await driver.closeWindows();
  });

  it('scrubSecrets sorts longest-first, scrubs emails case-insensitively + Bearer tokens, and installEmailMasker masks mixed-case emails', async () => {
    const cfg = {
      baseUrl: 'https://demo.example.com',
      adminEmail: 'Admin.Boss+Demo@Campus.EDU',
      adminPassword: 'campus', // intentional substring of email!
      studentEmail: 'Student.One+Demo@Campus.EDU',
      studentPassword: 'tok', // intentional substring of Bearer token!
    };

    const driverMod = await import('../driver.mjs');
    assert.equal(typeof driverMod.scrubSecrets, 'function');
    const scrubbed = driverMod.scrubSecrets(
      'Failed for admin.boss+demo@campus.edu and STUDENT.ONE+DEMO@CAMPUS.EDU with Bearer abc.tok.xyz== using campus',
      cfg,
    );
    assert.equal(scrubbed.toLowerCase().includes('admin.boss+demo@campus.edu'), false);
    assert.equal(scrubbed.toLowerCase().includes('student.one+demo@campus.edu'), false);
    assert.equal(scrubbed.includes('abc.tok.xyz=='), false);
    assert.equal(scrubbed.includes('campus'), false);
    assert.match(scrubbed, /Bearer \*\*\*/);

    // installEmailMasker must match mixed-case and regex-metacharacter emails case-insensitively in page DOM
    const fake = createFakePlaywright();
    const driver = createBrowserDriver({
      getConfig: () => cfg,
      getState: async () => ({}),
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });
    await driver.launchWindows();

    const script = fake.initScripts[0];
    const textNode = { nodeType: 3, nodeValue: 'Signed in as student.one+demo@campus.edu and ADMIN.BOSS+DEMO@CAMPUS.EDU' };
    const attrNode = {
      nodeType: 1,
      attrs: { title: 'ADMIN.BOSS+DEMO@CAMPUS.EDU' },
      getAttribute(k) {
        return this.attrs[k] ?? null;
      },
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      childNodes: [textNode],
    };
    const fakeDoc = {
      readyState: 'complete',
      documentElement: {
        nodeType: 1,
        appendChild() {},
        getAttribute() {
          return null;
        },
        childNodes: [attrNode],
      },
      createElement() {
        return { textContent: '' };
      },
    };
    const prevDoc = globalThis.document;
    const prevMO = globalThis.MutationObserver;
    globalThis.document = fakeDoc;
    globalThis.MutationObserver = class {
      observe() {}
    };
    try {
      script.fn(script.arg);
      assert.equal(textNode.nodeValue, 'Signed in as student@demo and admin@demo');
      assert.equal(attrNode.attrs.title, 'admin@demo');
    } finally {
      globalThis.document = prevDoc;
      globalThis.MutationObserver = prevMO;
      await driver.closeWindows();
    }
  });

  it('closeWindows() aborts an in-flight launchWindows() before resolvePlaywright finishes', async () => {
    const fake = createFakePlaywright();
    let releaseLoad;
    const loadGate = new Promise((resolve) => {
      releaseLoad = resolve;
    });
    let loadStartedResolve;
    const loadStarted = new Promise((resolve) => {
      loadStartedResolve = resolve;
    });

    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      loadPlaywright: async () => {
        loadStartedResolve();
        await loadGate;
        return fake.pw;
      },
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    const launchPromise = driver.launchWindows();
    await loadStarted;
    await driver.closeWindows();
    releaseLoad();

    await assert.rejects(() => launchPromise, /cancelled/i);
    assert.equal(fake.launches.length, 0);
    assert.equal(driver.getDriverStatus().launched, false);
  });

  it('clearIncidentTracking() clears state and resolveIncidentIdFromState() drops stale lastIncidentId when no incident is open', async () => {
    const fake = createFakePlaywright();
    let statePayload = {
      detectedStepProgress: { incidentId: 77 },
      openIncidents: [{ id: 77 }],
    };

    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => statePayload,
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    await driver.launchWindows();
    await driver.driveStep(3);
    await driver.driveStep(5);
    assert.equal(driver.getDriverStatus().lastIncidentId, '77');
    assert.equal(driver.getDriverStatus().lastToastSeen, true);

    driver.clearIncidentTracking();
    assert.equal(driver.getDriverStatus().lastIncidentId, null);
    assert.equal(driver.getDriverStatus().lastToastSeen, false);
    assert.equal(driver.getDriverStatus().lastToastText, null);

    // Report again to cache lastIncidentId = '77', then reset state externally so no incident exists
    await driver.driveStep(3);
    assert.equal(driver.getDriverStatus().lastIncidentId, '77');
    statePayload = {
      detectedStepProgress: { incidentId: null },
      openIncidents: [],
    };

    const s7 = await driver.driveStep(7);
    assert.equal(s7.ok, true);
    assert.equal(s7.incidentId, null);
    assert.equal(driver.getDriverStatus().lastIncidentId, null);
    const lastBNav = [...fake.events].reverse().find((e) => e.side === 'B' && e.action === 'goto');
    assert.equal(lastBNav.url, 'https://demo.example.com/admin/incidents');

    await driver.closeWindows();
  });

  it('computeSingleScreenLayout splits single monitor cleanly across Windows A, B, and bottom Dock', () => {
    const layout1440 = computeSingleScreenLayout({ x: 0, y: 0, width: 1440, height: 900 });
    assert.deepEqual(layout1440, {
      windowA: { x: 0, y: 0, width: 720, height: 711 },
      windowB: { x: 720, y: 0, width: 720, height: 711 },
      dock: { x: 0, y: 711, width: 1440, height: 189 },
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
    });

    // Large screen clamps dockHeight at 200 and preserves non-zero taskbar offset
    const layout1920 = computeSingleScreenLayout({ x: 60, y: 40, width: 1920, height: 1040 });
    assert.deepEqual(layout1920, {
      windowA: { x: 60, y: 40, width: 960, height: 840 },
      windowB: { x: 1020, y: 40, width: 960, height: 840 },
      dock: { x: 60, y: 880, width: 1920, height: 200 },
      workArea: { x: 60, y: 40, width: 1920, height: 1040 },
    });

    // Smaller screen clamps dockHeight at 165 minimum
    const layout1280 = computeSingleScreenLayout({ x: 0, y: 0, width: 1280, height: 720 });
    assert.equal(layout1280.dock.height, 165);
    assert.equal(layout1280.windowA.height, 555);
  });

  it('detectScreenWorkArea parses PowerShell working area output and falls back cleanly on errors', () => {
    let seenCall = null;
    const parsed = detectScreenWorkArea({
      runCmd: (cmd, args, opts) => {
        seenCall = { cmd, args, opts };
        return '0,0,1920,1040\r\n';
      },
    });
    assert.deepEqual(parsed, { x: 0, y: 0, width: 1920, height: 1040 });
    assert.equal(seenCall.cmd, 'powershell.exe');
    assert.equal(seenCall.opts.cwd, '/mnt/c');
    assert.equal(seenCall.opts.timeout, 4000);
    assert.equal(seenCall.opts.encoding, 'utf8');
    assert.ok(seenCall.args.includes('-NoProfile'));
    assert.ok(seenCall.args.includes('-Command'));

    // Clamps small positive working areas to minimum 800x600
    const clamped = detectScreenWorkArea({ runCmd: () => '10,20,640,480\n' });
    assert.deepEqual(clamped, { x: 10, y: 20, width: 800, height: 600 });

      // Falls back to 1440x900 on malformed, zero/negative, or error output
    assert.deepEqual(
      detectScreenWorkArea({ runCmd: () => '0,0,0,0\n' }),
      { x: 0, y: 0, width: 1440, height: 900 },
    );
    assert.deepEqual(
      detectScreenWorkArea({ runCmd: () => 'not-valid-geometry' }),
      { x: 0, y: 0, width: 1440, height: 900 },
    );
    assert.deepEqual(
      detectScreenWorkArea({
        runCmd: () => {
          throw new Error('powershell unavailable');
        },
      }),
      { x: 0, y: 0, width: 1440, height: 900 },
    );
  });

  it('findGoogleChrome detects .exe as wsl-windows-chrome, native binary as native-chrome, skips wrappers, and returns null when missing', async () => {
    assert.equal(findGoogleChrome(['/nonexistent/chrome.exe']), null);
    assert.equal(findGoogleChrome([]), null);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cockpit-chrome-'));
    try {
      const exePath = path.join(tmpDir, 'chrome.exe');
      const nativePath = path.join(tmpDir, 'google-chrome');
      const wrapperDir = path.join(tmpDir, '.local', 'bin');
      const wrapperPath = path.join(wrapperDir, 'google-chrome');

      await fs.mkdir(wrapperDir, { recursive: true });
      await fs.writeFile(wrapperPath, '#!/bin/bash\nexec "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" "$@"\n', 'utf8');
      await fs.writeFile(exePath, 'MZ', 'utf8');
      await fs.writeFile(nativePath, '', 'utf8');

      // Wrapper script in .local/bin must be skipped
      assert.equal(findGoogleChrome([wrapperPath]), null);
      assert.deepEqual(findGoogleChrome([wrapperPath, exePath]), {
        path: exePath,
        kind: 'wsl-windows-chrome',
      });
      assert.deepEqual(findGoogleChrome([nativePath]), {
        path: nativePath,
        kind: 'native-chrome',
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('launches real Google Chrome over CDP for wsl-windows-chrome, fits single screen, enforces dock URL security, and cleans up cleanly', async () => {
    const fakeBase = createFakePlaywright();
    const spawned = [];
    const cdpServers = [];
    const cdpCloses = [];
    const cdpConnections = [];
    const dockKilled = [];

    function makeCdpPlaywright() {
      let sideSeq = 0;
      const events = [];
      const initScripts = [];

      function buildMockSide(side) {
        let currentUrl = 'about:blank';
        let closed = false;
        const closeHandlers = [];
        const disconnectedHandlers = [];

        const page = {
          setDefaultTimeout() {},
          url() {
            return currentUrl;
          },
          isClosed() {
            return closed;
          },
          on(ev, fn) {
            if (ev === 'close') closeHandlers.push(fn);
          },
          async goto(url) {
            currentUrl = url;
            events.push({ side, action: 'goto', url });
          },
          async bringToFront() {
            events.push({ side, action: 'bringToFront' });
          },
          async waitForURL(pred) {
            currentUrl = 'https://demo.example.com/catalog';
            events.push({ side, action: 'waitForURL', passed: pred(new URL(currentUrl)) });
          },
          async waitForResponse(pred) {
            events.push({ side, action: 'waitForResponse', matched: pred({ url: () => 'https://demo.example.com/api/v1/live/stream' }) });
            return { url: () => 'https://demo.example.com/api/v1/live/stream' };
          },
          async close() {
            closed = true;
            for (const fn of closeHandlers) fn();
          },
          getByLabel() {
            return { async fill() {} };
          },
          getByRole() {
            return {
              async fill() {},
              async click() {},
            };
          },
          getByText() {
            return {
              first() {
                return {
                  async waitFor() {},
                  async isVisible() {
                    return true;
                  },
                  async click() {},
                };
              },
            };
          },
        };

        const context = {
          pages() {
            return [page];
          },
          async addInitScript(fn, arg) {
            initScripts.push({ side, fn, arg });
          },
          async newPage() {
            return page;
          },
          async close() {
            await page.close();
          },
        };

        const browser = {
          contexts() {
            return [context];
          },
          on(ev, fn) {
            if (ev === 'disconnected') disconnectedHandlers.push(fn);
          },
          async newBrowserCDPSession() {
            return {
              async send(method) {
                cdpCloses.push({ side, method });
              },
              async detach() {},
            };
          },
          async close() {
            closed = true;
            events.push({ side, action: 'browser.close' });
            for (const fn of disconnectedHandlers) fn();
          },
        };

        return browser;
      }

      return {
        events,
        initScripts,
        pw: {
          chromium: {
            launch: fakeBase.pw.chromium.launch,
            async connectOverCDP(endpointUrl) {
              const side = sideSeq === 0 ? 'A' : 'B';
              sideSeq += 1;
              cdpConnections.push({ side, endpointUrl });
              return buildMockSide(side);
            },
          },
        },
      };
    }

    const fakeCdp = makeCdpPlaywright();

    const resolveProfileDir = async (winOrPosixDir) => {
      if (/^[A-Za-z]:\\/.test(winOrPosixDir)) {
        const { stdout } = await promisify(execFile)('wslpath', ['-u', winOrPosixDir]);
        return stdout.trim();
      }
      return winOrPosixDir;
    };

    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => fakeCdp.pw,
      spawnChrome: (bin, args, opts) => {
        const entry = { bin, args, opts, killed: false, exitHandlers: [], mockPort: null };
        spawned.push(entry);

        const portArg = args.find((a) => a.startsWith('--remote-debugging-port='));
        if (portArg) {
          assert.equal(portArg, '--remote-debugging-port=0');
          const userDataArg = args.find((a) => a.startsWith('--user-data-dir='));
          assert.ok(userDataArg, 'Expected --user-data-dir arg for wsl-windows-chrome');
          const rawProfileDir = userDataArg.slice('--user-data-dir='.length);

          const srv = http.createServer((req, res) => {
            if (req.url === '/json/version') {
              const addr = srv.address();
              const port = typeof addr === 'object' && addr ? addr.port : 0;
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ Browser: 'Chrome/131.0', webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/mock` }));
              return;
            }
            res.writeHead(404);
            res.end();
          });
          srv.listen(0, '127.0.0.1', async () => {
            const addr = srv.address();
            const mockPort = typeof addr === 'object' && addr ? addr.port : 0;
            entry.mockPort = mockPort;
            try {
              const linuxProfileDir = await resolveProfileDir(rawProfileDir);
              if (!entry.killed) {
                await fs.writeFile(
                  path.join(linuxProfileDir, 'DevToolsActivePort'),
                  `${mockPort}\n/devtools/browser/mock\n`,
                  'utf8',
                );
              }
            } catch {
              // Ignore if temp profile dir was already cleaned up during teardown.
            }
          });
          cdpServers.push(srv);
          entry.srv = srv;
        }

        return {
          pid: 1000 + spawned.length,
          once(ev, fn) {
            if (ev === 'exit') entry.exitHandlers.push(fn);
          },
          off(ev, fn) {
            if (ev === 'exit') {
              entry.exitHandlers = entry.exitHandlers.filter((h) => h !== fn);
            }
          },
          kill() {
            entry.killed = true;
            if (!portArg) dockKilled.push(bin);
            entry.srv?.close();
          },
        };
      },
    });

    try {
      const initialStatus = driver.getDriverStatus();
      assert.equal(initialStatus.browserName, 'Google Chrome');
      assert.equal(initialStatus.dockOpen, false);
      assert.deepEqual(initialStatus.layout, computeSingleScreenLayout({ x: 0, y: 0, width: 1440, height: 900 }));

      // Launch A & B over CDP with single-screen geometry and isolated user-data-dirs
      const launchedStatus = await driver.launchWindows();
      assert.equal(launchedStatus.launched, true);
      assert.equal(launchedStatus.browserName, 'Google Chrome');
      assert.equal(fakeBase.launches.length, 0);
      assert.equal(spawned.length, 2);
      assert.equal(cdpConnections.length, 2);

      const [spawnA, spawnB] = spawned;
      assert.equal(spawnA.bin, '/mock/chrome.exe');
      assert.equal(spawnA.opts.cwd, '/mnt/c');
      assert.equal(spawnA.opts.stdio, 'ignore');
      assert.ok(spawnA.args.includes('--remote-debugging-port=0'));
      assert.ok(spawnA.args.includes('--window-position=0,0'));
      assert.ok(spawnA.args.includes('--window-size=720,711'));
      assert.ok(spawnA.args.includes('--no-first-run'));
      assert.ok(spawnA.args.includes('--no-default-browser-check'));
      assert.ok(spawnA.args.includes('--disable-background-timer-throttling'));
      assert.ok(spawnA.args.includes('about:blank'));
      assert.ok(spawnA.args.some((a) => a.startsWith('--user-data-dir=')));

      assert.ok(spawnB.args.includes('--remote-debugging-port=0'));
      assert.ok(spawnB.args.includes('--window-position=720,0'));
      assert.ok(spawnB.args.includes('--window-size=720,711'));
      assert.notEqual(
        spawnA.args.find((a) => a.startsWith('--user-data-dir=')),
        spawnB.args.find((a) => a.startsWith('--user-data-dir=')),
      );
      assert.equal(cdpConnections[0].endpointUrl, `http://127.0.0.1:${spawnA.mockPort}`);
      assert.equal(cdpConnections[1].endpointUrl, `http://127.0.0.1:${spawnB.mockPort}`);

      assert.equal(fakeCdp.initScripts.length, 2);

      // Dock URL validation rejects non-loopback or non-dock URLs
      for (const badDockUrl of [
        'https://evil.example/?dock=1',
        'http://localhost:4321/?dock=1',
        'http://127.0.0.1:4321/',
        'http://127.0.0.1:4321/?dock=1&evil=1',
        'http://127.0.0.1:4321/?dock=1#hash',
        'javascript:alert(1)',
      ]) {
        await assert.rejects(() => driver.openDockWindow(badDockUrl), /dock URL/i);
      }

      // Valid dock URL launches frameless --app window at layout.dock
      const dockRes = await driver.openDockWindow('http://127.0.0.1:4321/?dock=1');
      assert.equal(dockRes.ok, true);
      assert.equal(dockRes.dockOpen, true);
      assert.equal(driver.getDriverStatus().dockOpen, true);
      assert.equal(spawned.length, 3);
      const spawnDock = spawned[2];
      assert.equal(spawnDock.opts.cwd, '/mnt/c');
      assert.ok(spawnDock.args.includes('--app=http://127.0.0.1:4321/?dock=1'));
      assert.ok(spawnDock.args.includes('--window-position=0,711'));
      assert.ok(spawnDock.args.includes('--window-size=1440,189'));
      assert.ok(spawnDock.args.some((a) => a.startsWith('--user-data-dir=')));

      // Relaunching Windows A & B keeps the Dock open so presenters launching from the Dock don't close it
      await driver.launchWindows();
      assert.equal(driver.getDriverStatus().dockOpen, true);
      assert.equal(spawnDock.killed, false);

      // closeDockWindow() closes only the dock process
      const closedDock = await driver.closeDockWindow();
      assert.equal(closedDock.dockOpen, false);
      assert.equal(driver.getDriverStatus().dockOpen, false);
      assert.equal(dockKilled.length, 1);

      // Re-open dock, then verify closeWindows() closes A, B, and dock together
      await driver.openDockWindow('http://127.0.0.1:4321/?dock=1');
      assert.equal(driver.getDriverStatus().dockOpen, true);

      const afterClose = await driver.closeWindows();
      assert.equal(afterClose.launched, false);
      assert.equal(afterClose.dockOpen, false);
      assert.ok(cdpCloses.length >= 4);
      assert.ok(cdpCloses.every((c) => c.method === 'Browser.close'));
      assert.ok(spawned.every((s) => s.killed === true));
    } finally {
      for (const srv of cdpServers) {
        srv.close();
      }
    }
  });

  it('openDockWindow returns clean ok:false when Chrome is absent, and closeWindows cancels mid-CDP polling cleanly', async () => {
    const noChromeDriver = createBrowserDriver({
      getConfig: () => ({}),
      getState: async () => ({}),
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      searchPaths: ['/nonexistent-path-xyz'],
    });
    const dockFallback = await noChromeDriver.openDockWindow('http://127.0.0.1:4321/?dock=1');
    assert.equal(dockFallback.ok, false);
    assert.equal(dockFallback.dockOpen, false);
    assert.equal(noChromeDriver.getDriverStatus().browserName, 'Chromium');

    const spawned = [];
    const cdpDriver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => ({ chromium: { async connectOverCDP() { throw new Error('Should not connect'); } } }),
      spawnChrome: (bin, args, opts) => {
        const entry = { bin, args, opts, killed: false };
        spawned.push(entry);
        return {
          pid: 2001,
          once() {},
          off() {},
          kill() {
            entry.killed = true;
          },
        };
      },
    });

    const launchPromise = cdpDriver.launchWindows();
    await new Promise((r) => setTimeout(r, 40));
    await cdpDriver.closeWindows();
    await assert.rejects(() => launchPromise, /cancelled/i);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].killed, true);
  });

  it('launches native Google Chrome via executablePath + viewport:null when kind is native-chrome', async () => {
    const fake = createFakePlaywright();
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/usr/bin/google-chrome', kind: 'native-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => fake.pw,
    });

    const st = await driver.launchWindows();
    assert.equal(st.browserName, 'Google Chrome');
    assert.equal(fake.launches.length, 2);
    assert.equal(fake.launches[0].launchOpts.executablePath, '/usr/bin/google-chrome');
    assert.equal(fake.launches[0].launchOpts.viewport, null);
    assert.ok(fake.launches[0].launchOpts.args.includes('--window-position=0,0'));
    assert.ok(fake.launches[0].launchOpts.args.includes('--window-size=720,711'));
    assert.equal(fake.launches[1].launchOpts.executablePath, '/usr/bin/google-chrome');
    assert.ok(fake.launches[1].launchOpts.args.includes('--window-position=720,0'));
    assert.ok(fake.launches[1].launchOpts.args.includes('--window-size=720,711'));
    await driver.closeWindows();
  });

  it('accepts port 80 dock URL, awaits temp profile dir cleanup on teardown, supports keepDock, and aborts CDP polling on spawn error/exitCode', async () => {
    // 1. removeDirWithRetry retries on EBUSY / EACCES / ENOTEMPTY and exits cleanly on success or permanent errors
    let busyAttempts = 0;
    await removeDirWithRetry('/tmp/mock-retry-dir', {
      attempts: 4,
      delayMs: 5,
      rmSync: () => {
        busyAttempts += 1;
        if (busyAttempts === 1) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
        if (busyAttempts === 2) throw Object.assign(new Error('locked'), { code: 'EACCES' });
        if (busyAttempts === 3) throw Object.assign(new Error('not empty'), { code: 'ENOTEMPTY' });
      },
    });
    assert.equal(busyAttempts, 4);

    let permAttempts = 0;
    await removeDirWithRetry('/tmp/mock-perm-dir', {
      attempts: 5,
      delayMs: 5,
      rmSync: () => {
        permAttempts += 1;
        throw Object.assign(new Error('invalid'), { code: 'EINVAL' });
      },
    });
    assert.equal(permAttempts, 1);

    // 2. Real profile dir cleanup awaited on closeWindows({ includeDock: false }) and closeWindows()
    const resolveLinuxProfileDir = async (winOrPosixDir) => {
      if (/^[A-Za-z]:\\/.test(winOrPosixDir)) {
        const { stdout } = await execFileAsync('wslpath', ['-u', winOrPosixDir]);
        return stdout.trim();
      }
      return winOrPosixDir;
    };
    const pathExists = (p) => fs.access(p).then(() => true, () => false);

    const spawned = [];
    const cdpServers = [];
    const cdpEndpoints = [];
    let sideSeq = 0;
    const mockCdpPw = {
      chromium: {
        async connectOverCDP(endpointUrl) {
          cdpEndpoints.push(endpointUrl);
          const side = sideSeq === 0 ? 'A' : 'B';
          sideSeq += 1;
          const page = {
            setDefaultTimeout() {},
            url: () => 'https://demo.example.com/catalog',
            isClosed: () => false,
            on() {},
            async goto() {},
            async waitForURL(pred) {
              pred(new URL('https://demo.example.com/catalog'));
            },
            async waitForResponse() {
              return {};
            },
            async close() {},
            getByLabel: () => ({ async fill() {} }),
            getByRole: () => ({ async fill() {}, async click() {} }),
            getByText: () => ({
              first: () => ({ async waitFor() {}, isVisible: async () => true, async click() {} }),
            }),
          };
          const ctx = {
            pages: () => [page],
            async addInitScript() {},
            async newPage() {
              return page;
            },
            async close() {},
          };
          return {
            contexts: () => [ctx],
            on() {},
            async newBrowserCDPSession() {
              return { async send() {}, async detach() {} };
            },
            async close() {},
            _side: side,
          };
        },
      },
    };

    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => mockCdpPw,
      spawnChrome: (bin, args) => {
        const entry = { bin, args, killed: false, exitHandlers: [], errorHandlers: [], srv: null, mockPort: null };
        spawned.push(entry);
        const portArg = args.find((a) => a.startsWith('--remote-debugging-port='));
        if (portArg) {
          assert.equal(portArg, '--remote-debugging-port=0');
          const userDataArg = args.find((a) => a.startsWith('--user-data-dir='));
          assert.ok(userDataArg, 'Expected --user-data-dir arg for wsl-windows-chrome');
          const rawProfileDir = userDataArg.slice('--user-data-dir='.length);

          const srv = http.createServer((req, res) => {
            if (req.url === '/json/version') {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ Browser: 'Chrome/131.0' }));
              return;
            }
            res.writeHead(404);
            res.end();
          });
          srv.listen(0, '127.0.0.1', async () => {
            const addr = srv.address();
            const mockPort = typeof addr === 'object' && addr ? addr.port : 0;
            entry.mockPort = mockPort;
            try {
              const linuxProfileDir = await resolveLinuxProfileDir(rawProfileDir);
              if (!entry.killed) {
                await fs.writeFile(
                  path.join(linuxProfileDir, 'DevToolsActivePort'),
                  `${mockPort}\n/devtools/browser/mock\n`,
                  'utf8',
                );
              }
            } catch {
              // Ignore if temp profile dir was already cleaned up during teardown.
            }
          });
          cdpServers.push(srv);
          entry.srv = srv;
        }
        return {
          pid: 3000 + spawned.length,
          once(ev, fn) {
            if (ev === 'exit') entry.exitHandlers.push(fn);
            if (ev === 'error') entry.errorHandlers.push(fn);
          },
          off(ev, fn) {
            if (ev === 'exit') entry.exitHandlers = entry.exitHandlers.filter((h) => h !== fn);
            if (ev === 'error') entry.errorHandlers = entry.errorHandlers.filter((h) => h !== fn);
          },
          kill() {
            entry.killed = true;
            entry.srv?.close();
          },
        };
      },
    });

    try {
      await driver.launchWindows();
      assert.deepEqual(cdpEndpoints, [
        `http://127.0.0.1:${spawned[0].mockPort}`,
        `http://127.0.0.1:${spawned[1].mockPort}`,
      ]);
      // Port 80 dock URL must be accepted (new URL().port is "" for :80!)
      const port80Dock = await driver.openDockWindow('http://127.0.0.1:80/?dock=1');
      assert.equal(port80Dock.ok, true);
      assert.equal(port80Dock.dockOpen, true);
      assert.ok(spawned[2].args.includes('--app=http://127.0.0.1:80/?dock=1'));

      const profileDirs = await Promise.all(
        spawned.map((s) => resolveLinuxProfileDir(s.args.find((a) => a.startsWith('--user-data-dir=')).slice('--user-data-dir='.length))),
      );
      for (const dir of profileDirs) {
        assert.equal(await pathExists(dir), true, `Expected temp profile dir to exist before close: ${dir}`);
      }

      // closeWindows({ includeDock: false }) closes A & B + awaits their dir cleanup, while keeping Dock open
      const afterPartialClose = await driver.closeWindows({ includeDock: false });
      assert.equal(afterPartialClose.launched, false);
      assert.equal(afterPartialClose.dockOpen, true);
      assert.equal(await pathExists(profileDirs[0]), false, 'Window A temp profile dir must be removed on close');
      assert.equal(await pathExists(profileDirs[1]), false, 'Window B temp profile dir must be removed on close');
      assert.equal(await pathExists(profileDirs[2]), true, 'Dock temp profile dir must stay while keepDock is active');

      // Default closeWindows() closes Dock too and awaits its dir cleanup
      const afterFullClose = await driver.closeWindows();
      assert.equal(afterFullClose.dockOpen, false);
      assert.equal(await pathExists(profileDirs[2]), false, 'Dock temp profile dir must be removed on full close');

      // Child 'error' event on dock cleans up dockOpen & profile dir
      await driver.openDockWindow('http://127.0.0.1:80/?dock=1');
      const dockEntry = spawned[3];
      const errDockDir = await resolveLinuxProfileDir(
        dockEntry.args.find((a) => a.startsWith('--user-data-dir=')).slice('--user-data-dir='.length),
      );
      assert.equal(dockEntry.errorHandlers.length >= 1, true);
      for (const fn of dockEntry.errorHandlers) fn(new Error('ENOENT'));
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(driver.getDriverStatus().dockOpen, false);
      assert.equal(await pathExists(errDockDir), false);
    } finally {
      for (const srv of cdpServers) srv.close();
    }

    // 3. waitForCdpReady aborts immediately on child error or pre-set exitCode instead of waiting 8s
    const errDriver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => mockCdpPw,
      spawnChrome: () => {
        const errorHandlers = [];
        setTimeout(() => {
          for (const fn of errorHandlers) fn(new Error('spawn ENOENT'));
        }, 10);
        return {
          pid: 4001,
          once(ev, fn) {
            if (ev === 'error') errorHandlers.push(fn);
          },
          off() {},
          kill() {},
        };
      },
    });
    const t0 = Date.now();
    await assert.rejects(() => errDriver.launchWindows(), /failed to start|spawn ENOENT/i);
    assert.ok(Date.now() - t0 < 1500, 'Spawn error should abort CDP polling immediately, not wait 8s');

    const exitCodeDriver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => mockCdpPw,
      spawnChrome: () => ({
        pid: 4002,
        exitCode: 21,
        once() {},
        off() {},
        kill() {},
      }),
    });
    const t1 = Date.now();
    await assert.rejects(() => exitCodeDriver.launchWindows(), /exited early.*21/i);
    assert.ok(Date.now() - t1 < 1500, 'Non-null child.exitCode should abort CDP polling immediately');

    // 4. Concurrent openDockWindow + closeDockWindow dockEpoch guard prevents orphaned dock process
    const raceSpawned = [];
    const raceDriver = createBrowserDriver({
      getConfig: () => ({}),
      getState: async () => ({}),
      chromeInfo: { path: '/mock/chrome.exe', kind: 'wsl-windows-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      spawnChrome: (bin, args) => {
        const entry = { bin, args, killed: false };
        raceSpawned.push(entry);
        return {
          pid: 5000 + raceSpawned.length,
          once() {},
          off() {},
          kill() {
            entry.killed = true;
          },
        };
      },
    });
    await raceDriver.openDockWindow('http://127.0.0.1:4321/?dock=1');
    const firstOpen = raceDriver.openDockWindow('http://127.0.0.1:4321/?dock=1');
    const secondOpen = raceDriver.openDockWindow('http://127.0.0.1:4322/?dock=1');
    const [res1, res2] = await Promise.all([firstOpen, secondOpen]);
    assert.equal(res1.ok, false);
    assert.equal(res2.ok, true);
    assert.equal(raceSpawned.length, 2, 'Superseded concurrent openDockWindow must not spawn an orphaned dock');
    assert.equal(raceSpawned[0].killed, true);
    assert.equal(raceSpawned[1].killed, false);
    assert.ok(raceSpawned[1].args.includes('--app=http://127.0.0.1:4322/?dock=1'));
    await raceDriver.closeWindows();

    // 5. Cancelling launchWindows() mid-loginAt with keepDock keeps dockOpen:true and clears launched A state cleanly
    let releaseLogin;
    const loginGate = new Promise((resolve) => {
      releaseLogin = resolve;
    });
    let loginStartedResolve;
    const loginStarted = new Promise((resolve) => {
      loginStartedResolve = resolve;
    });
    const fakeLoginCancel = createFakePlaywright();
    const originalLaunch = fakeLoginCancel.pw.chromium.launch;
    const cancelDriver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({}),
      chromeInfo: { path: '/usr/bin/google-chrome', kind: 'native-chrome' },
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      loadPlaywright: async () => ({
        chromium: {
          async launch(opts) {
            const browser = await originalLaunch(opts);
            const origNewCtx = browser.newContext;
            browser.newContext = async (ctxOpts) => {
              const ctx = await origNewCtx(ctxOpts);
              const origNewPage = ctx.newPage;
              ctx.newPage = async () => {
                const page = await origNewPage();
                const origGoto = page.goto;
                page.goto = async (url) => {
                  if (url.endsWith('/login')) {
                    loginStartedResolve();
                    await loginGate;
                  }
                  return origGoto(url);
                };
                return page;
              };
              return ctx;
            };
            return browser;
          },
        },
      }),
      spawnChrome: (bin, args) => {
        const entry = { bin, args, killed: false };
        return {
          pid: 6001,
          once() {},
          off() {},
          kill() {
            entry.killed = true;
          },
        };
      },
    });
    await cancelDriver.openDockWindow('http://127.0.0.1:4321/?dock=1');
    const midLaunch = cancelDriver.launchWindows();
    await loginStarted;
    await cancelDriver.closeWindows({ includeDock: false });
    releaseLogin();
    await assert.rejects(() => midLaunch, /cancelled/i);
    assert.equal(cancelDriver.getDriverStatus().launched, false);
    assert.equal(cancelDriver.getDriverStatus().dockOpen, true);
    await cancelDriver.closeWindows();
  });

  it('Step 2 fails fast with a friendly message when getState() reports studentBookings: []', async () => {
    const fake = createFakePlaywright();
    let statePayload = { studentBookings: [] };
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => statePayload,
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    await driver.launchWindows();
    const eventsBefore = fake.events.length;

    const s2Empty = await driver.driveStep(2);
    assert.equal(s2Empty.ok, false);
    assert.equal(
      s2Empty.message,
      'No checked-out booking on Unit 1 yet — click Prepare demo first (and wait until Ready for demo).',
    );
    assert.equal(fake.events.length, eventsBefore, 'Step 2 should fail fast before navigating or waiting on Window B');

    statePayload = {
      detectedStepProgress: { bookingA: { id: 88, assetId: 1, status: 'CONFIRMED' } },
      studentBookings: [{ id: 88, assetId: 1, status: 'CONFIRMED' }],
    };
    const s2Confirmed = await driver.driveStep(2);
    assert.equal(s2Confirmed.ok, false);
    assert.equal(
      s2Confirmed.message,
      'Booking A #88 is still CONFIRMED (not checked out yet). Wait for the check-out window or click Check out now.',
    );

    const s8Confirmed = await driver.driveStep(8);
    assert.equal(s8Confirmed.ok, false);
    assert.equal(s8Confirmed.message, s2Confirmed.message);
    assert.equal(fake.events.length, eventsBefore, 'Step 8 should also fail fast before navigating Window B');

    await driver.closeWindows();
  });

  it('Step 2 clicks Overdue tab when booking A is OVERDUE', async () => {
    const fake = createFakePlaywright();
    const driver = createBrowserDriver({
      getConfig: () => ({
        baseUrl: 'https://demo.example.com',
        adminEmail: 'admin@campus.test',
        adminPassword: 'admin-password',
        studentEmail: 'student1@campus.test',
        studentPassword: 'student-password',
      }),
      getState: async () => ({
        detectedStepProgress: { bookingA: { id: 42, assetId: 1, status: 'OVERDUE' } },
        studentBookings: [{ id: 42, assetId: 1, status: 'OVERDUE' }],
      }),
      loadPlaywright: async () => fake.pw,
      chromeInfo: null,
      detectWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    await driver.launchWindows();
    const eventsAfterLaunch = fake.events.length;

    const s2 = await driver.driveStep(2);
    assert.equal(s2.ok, true);
    const s2Events = fake.events.slice(eventsAfterLaunch);
    assert.ok(
      s2Events.some((e) => e.side === 'B' && e.action === 'click' && e.target.includes('/^Overdue/')),
      'Step 2 should click the Overdue tab when booking A is OVERDUE',
    );
    assert.equal(
      s2Events.some((e) => e.side === 'B' && e.action === 'click' && e.target.includes('/^Out now/')),
      false,
      'Step 2 should not click Out now when booking A is OVERDUE',
    );

    const eventsBeforeS8 = fake.events.length;
    const s8 = await driver.driveStep(8);
    assert.equal(s8.ok, true);
    const s8Events = fake.events.slice(eventsBeforeS8);
    assert.ok(
      s8Events.some((e) => e.side === 'B' && e.action === 'click' && e.target.includes('/^Overdue/')),
      'Step 8 should also click the Overdue tab when booking A is OVERDUE',
    );

    await driver.closeWindows();
  });
});

const execFileAsync = promisify(execFile);
const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const COCKPIT_ENTRY = path.resolve(TEST_DIR, '../../demo-cockpit.mjs');

function createMockCockpitDeps() {
  const calls = {
    invalidateTokens: 0,
    getState: 0,
    prepareDemo: [],
    checkoutNow: 0,
    cancelAutoCheckout: 0,
    resetDemo: 0,
    seedDemoData: 0,
    setupVariantP4: 0,
    setupVariantNoSub: 0,
    destroy: 0,
    launchWindows: 0,
    closeWindows: 0,
    closeWindowsOpts: [],
    openDockWindow: 0,
    closeDockWindow: 0,
    dockUrls: [],
    clearIncidentTracking: 0,
    driveStep: [],
    driveVariant: [],
  };

  let logCb = () => {};
  let latestConfigGetter = () => ({});
  let windowsOpen = false;
  let dockOpen = false;
  let nextError = null;

  const baseState = {
    connected: true,
    mode: 'demo',
    ready: true,
    reasons: [],
    units: [],
    studentBookings: [],
    openIncidents: [],
    autoCheckout: { armed: false },
    detectedStepProgress: { bookingAOut: true, incidentReported: false },
  };

  const controllerFactory = ({ getConfig, onLog }) => {
    latestConfigGetter = getConfig;
    logCb = onLog;
    return {
      invalidateTokens: () => {
        calls.invalidateTokens += 1;
      },
      getState: async () => {
        calls.getState += 1;
        if (nextError) {
          const err = nextError;
          nextError = null;
          throw err;
        }
        return { ...baseState, baseUrlSeen: getConfig().baseUrl };
      },
      prepareDemo: async (opts) => {
        calls.prepareDemo.push(opts);
        return { ...baseState, mode: 'demo' };
      },
      checkoutNow: async () => {
        calls.checkoutNow += 1;
        return { ...baseState };
      },
      cancelAutoCheckout: () => {
        calls.cancelAutoCheckout += 1;
      },
      resetDemo: async () => {
        calls.resetDemo += 1;
        return { ...baseState, mode: 'prep' };
      },
      seedDemoData: async () => {
        calls.seedDemoData += 1;
        return { created: 45, existed: 0, breakdown: { categories: { created: 6, existed: 0 } } };
      },
      setupVariantP4: async () => {
        calls.setupVariantP4 += 1;
        return { ...baseState };
      },
      setupVariantNoSub: async () => {
        calls.setupVariantNoSub += 1;
        return { ...baseState };
      },
      destroy: () => {
        calls.destroy += 1;
      },
    };
  };

  const driverFactory = ({ onLog }) => {
    const emit = onLog ?? logCb;
    const status = () => ({
      available: true,
      playwrightPath: '/mock/playwright/index.mjs',
      browserName: 'Chromium',
      launched: windowsOpen,
      windowAOpen: windowsOpen,
      windowBOpen: windowsOpen,
      dockOpen,
      layout: {
        windowA: { x: 0, y: 0, width: 720, height: 711 },
        windowB: { x: 720, y: 0, width: 720, height: 711 },
        dock: { x: 0, y: 711, width: 1440, height: 189 },
        workArea: { x: 0, y: 0, width: 1440, height: 900 },
      },
      lastToastSeen: false,
      lastToastText: null,
      lastIncidentId: null,
    });
    return {
      getDriverStatus: status,
      launchWindows: async () => {
        calls.launchWindows += 1;
        windowsOpen = true;
        emit({ timestamp: Date.now(), level: 'info', message: 'Launched mock windows' });
        return status();
      },
      closeWindows: async ({ includeDock = true } = {}) => {
        calls.closeWindows += 1;
        calls.closeWindowsOpts.push({ includeDock });
        windowsOpen = false;
        if (includeDock) {
          dockOpen = false;
        }
        return status();
      },
      openDockWindow: async (cockpitUrl) => {
        calls.openDockWindow += 1;
        calls.dockUrls.push(cockpitUrl);
        dockOpen = true;
        return { ok: true, dockOpen: true, layout: status().layout };
      },
      closeDockWindow: async () => {
        calls.closeDockWindow += 1;
        dockOpen = false;
        return { ok: true, dockOpen: false, layout: status().layout };
      },
      clearIncidentTracking: () => {
        calls.clearIncidentTracking += 1;
      },
      driveStep: async (step) => {
        calls.driveStep.push(step);
        return { ok: true, message: `Drove step ${step}` };
      },
      driveVariant: async (kind) => {
        calls.driveVariant.push(kind);
        return { ok: true, message: `Drove variant ${kind}` };
      },
    };
  };

  return {
    calls,
    emitLog: (level, message) => logCb({ timestamp: Date.now(), level, message }),
    getLatestConfig: () => latestConfigGetter(),
    setNextError: (err) => {
      nextError = err;
    },
    controllerFactory,
    driverFactory,
  };
}

function rawHttpRequest({ port, method, path: reqPath, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: reqPath,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

describe('demo-cockpit.mjs (BFF server & security)', () => {
  const defaultInitialConfig = {
    target: 'aws',
    baseUrl: 'https://campus.example.edu',
    adminEmail: 'secret.admin@campus.edu',
    adminPassword: 'UltraSecretAdminPassword!42',
    studentEmail: 'secret.student@campus.edu',
    studentPassword: 'UltraSecretStudentPassword!99',
    sources: {
      baseUrl: 'env',
      adminEmail: 'env',
      adminPassword: 'env',
      studentEmail: 'env',
      studentPassword: 'env',
    },
  };

  it('binds strictly to 127.0.0.1 and serves strict-CSP HTML/CSS/JS with token meta and HttpOnly SameSite=Strict cookie', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const addr = handle.server.address();
      assert.equal(addr.address, '127.0.0.1');
      assert.equal(handle.url, `http://127.0.0.1:${handle.port}`);
      assert.match(handle.cockpitToken, /^[0-9a-f]{64}$/);
      assert.match(handle.sessionCookieValue, /^[0-9a-f]{64}$/);
      assert.notEqual(handle.cockpitToken, handle.sessionCookieValue);

      const res = await fetch(`${handle.url}/`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') || '', /^text\/html/);

      const csp = res.headers.get('content-security-policy') || '';
      assert.equal(csp.includes("default-src 'self'"), true);
      assert.equal(csp.includes("script-src 'self'"), true);
      assert.equal(csp.includes("style-src 'self'"), true);
      assert.equal(csp.includes('unsafe-inline'), false);
      assert.equal(csp.includes('unsafe-eval'), false);
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
      assert.ok(res.headers.get('permissions-policy'));

      const setCookie = res.headers.get('set-cookie') || '';
      assert.equal(setCookie.includes(`__cockpit_sid=${handle.sessionCookieValue}`), true);
      assert.equal(setCookie.includes('HttpOnly'), true);
      assert.equal(setCookie.includes('SameSite=Strict'), true);

      const html = await res.text();
      assert.equal(
        html.includes(`<meta name="cockpit-token" content="${handle.cockpitToken}">`),
        true,
      );
      assert.equal(html.includes('/styles.css'), true);
      assert.equal(html.includes('/app.js'), true);
      assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false);
      assert.equal(/\son[a-z]+\s*=/i.test(html), false);
      assert.equal(/\sstyle\s*=/i.test(html), false);

      const cssRes = await fetch(`${handle.url}/styles.css`);
      assert.equal(cssRes.status, 200);
      assert.match(cssRes.headers.get('content-type') || '', /^text\/css/);
      assert.equal(cssRes.headers.get('x-content-type-options'), 'nosniff');

      const jsRes = await fetch(`${handle.url}/app.js`);
      assert.equal(jsRes.status, 200);
      assert.match(jsRes.headers.get('content-type') || '', /^application\/javascript/);
      const jsText = await jsRes.text();
      assert.equal(/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(jsText), false);
      assert.equal(/\b(alert|confirm|prompt)\s*\(/.test(jsText), false);

      // Fixed static map prevents arbitrary paths or traversal
      const travRes = await fetch(`${handle.url}/../config.mjs`);
      assert.equal(travRes.status, 404);
      const directHtmlRes = await fetch(`${handle.url}/index.html`);
      assert.equal(directHtmlRes.status, 404);
    } finally {
      await handle.close();
    }

    assert.equal(deps.calls.destroy, 1);
    assert.equal(deps.calls.closeWindows, 1);
  });

  it('enforces Host allow-list (DNS rebinding), HTTP method allow-list (405), and POST CSRF/Origin/Sec-Fetch-Site/Cookie/Token gates', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const validCookie = `__cockpit_sid=${handle.sessionCookieValue}`;
      const validToken = handle.cockpitToken;

      // DNS rebinding Host rejection
      const badHost1 = await rawHttpRequest({
        port: handle.port,
        method: 'GET',
        path: '/api/logs',
        headers: { Host: `evil.example:${handle.port}` },
      });
      assert.equal(badHost1.status, 403);

      const badHost2 = await rawHttpRequest({
        port: handle.port,
        method: 'GET',
        path: '/api/logs',
        headers: { Host: `127.0.0.1.nip.io:${handle.port}` },
      });
      assert.equal(badHost2.status, 403);

      const okLocalhost = await rawHttpRequest({
        port: handle.port,
        method: 'GET',
        path: '/api/logs',
        headers: { Host: `localhost:${handle.port}` },
      });
      assert.equal(okLocalhost.status, 200);

      // Method allow-list (ONLY GET and POST)
      for (const [method, reqPath] of [
        ['DELETE', '/api/state'],
        ['PUT', '/api/config'],
        ['PATCH', '/api/config'],
        ['OPTIONS', '/api/bootstrap'],
      ]) {
        const res = await fetch(`${handle.url}${reqPath}`, { method });
        assert.equal(res.status, 405);
        assert.equal(res.headers.get('allow'), 'GET, POST');
        assert.equal(res.headers.get('x-frame-options'), 'DENY');
      }

      // Missing X-Cockpit-Token -> 403
      const noTokenRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: validCookie,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(noTokenRes.status, 403);

      // Wrong-length / mismatched X-Cockpit-Token -> 403
      const badTokenRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: validCookie,
          'X-Cockpit-Token': 'short',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(badTokenRes.status, 403);

      // Missing __cockpit_sid cookie -> 403
      const noCookieRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          'X-Cockpit-Token': validToken,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(noCookieRes.status, 403);

      // Foreign Origin -> 403
      const evilOriginRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: validCookie,
          'X-Cockpit-Token': validToken,
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(evilOriginRes.status, 403);

      // Wrong port localhost Origin -> 403
      const wrongPortOriginRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: validCookie,
          'X-Cockpit-Token': validToken,
          Origin: `http://127.0.0.1:${handle.port + 1}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(wrongPortOriginRes.status, 403);

      // Sec-Fetch-Site: cross-site -> 403
      const crossSiteRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: validCookie,
          'X-Cockpit-Token': validToken,
          'Sec-Fetch-Site': 'cross-site',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(crossSiteRes.status, 403);

      // Valid cookie + token + matching localhost Origin + same-origin Sec-Fetch-Site -> 200
      const okResetRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          Cookie: `other=1; ${validCookie}`,
          'X-Cockpit-Token': validToken,
          Origin: `http://localhost:${handle.port}`,
          'Sec-Fetch-Site': 'same-origin',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(okResetRes.status, 200);
      const resetJson = await okResetRes.json();
      assert.equal(resetJson.state.mode, 'prep');
      assert.equal(deps.calls.resetDemo, 1);
    } finally {
      await handle.close();
    }
  });

  it('rejects >64 KB bodies with 413, invalid JSON with 400, and validates driver step/variant inputs', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      // Body > 64 KB -> 413
      const oversizedPayload = JSON.stringify({ pad: 'x'.repeat(70 * 1024) });
      const bigRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: oversizedPayload,
      });
      assert.equal(bigRes.status, 413);

      // Malformed JSON -> 400
      const badJsonRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: '{not-valid-json',
      });
      assert.equal(badJsonRes.status, 400);

      // Non-object JSON -> 400
      const arrJsonRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: '[1,2,3]',
      });
      assert.equal(arrJsonRes.status, 400);

      // Invalid driver steps -> 400
      for (const badStep of [99, 0, -1, 1.5, 'abc', '3', null]) {
        const r = await fetch(`${handle.url}/api/driver/step`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ step: badStep }),
        });
        assert.equal(r.status, 400);
      }
      assert.equal(deps.calls.driveStep.length, 0);

      // Valid driver step 3 -> 200 and calls driver.driveStep(3)
      const step3Res = await fetch(`${handle.url}/api/driver/step`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ step: 3 }),
      });
      assert.equal(step3Res.status, 200);
      const step3Json = await step3Res.json();
      assert.deepEqual(deps.calls.driveStep, [3]);
      assert.equal(step3Json.result.ok, true);
      assert.equal(typeof step3Json.driver.launched, 'boolean');
      assert.ok(Array.isArray(step3Json.logs));

      // Driver variant validation + delegation
      const badVar = await fetch(`${handle.url}/api/driver/variant`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ kind: 'bogus' }),
      });
      assert.equal(badVar.status, 400);

      const simVar = await fetch(`${handle.url}/api/driver/variant`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ kind: 'simulator' }),
      });
      assert.equal(simVar.status, 200);
      assert.deepEqual(deps.calls.driveVariant, ['simulator']);

      const launchRes = await fetch(`${handle.url}/api/driver/launch`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(launchRes.status, 200);
      assert.equal((await launchRes.json()).driver.launched, true);

      const closeWinRes = await fetch(`${handle.url}/api/driver/close`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(closeWinRes.status, 200);
      assert.equal((await closeWinRes.json()).driver.launched, false);
    } finally {
      await handle.close();
    }
  });

  it('updates in-memory config safely via POST /api/config without ever returning raw passwords or full emails, and scrubs error/log ring buffer', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      // Reject bad baseUrl or bad target without mutating current config
      const badUrlRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ baseUrl: 'javascript:alert(1)' }),
      });
      assert.equal(badUrlRes.status, 400);
      assert.equal(deps.getLatestConfig().baseUrl, 'https://campus.example.edu');

      const badTargetRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ target: 'prod-typo' }),
      });
      assert.equal(badTargetRes.status, 400);

      // Update credentials + baseUrl cleanly in server memory
      const newAdminEmail = 'matei.real.admin@uni.ro';
      const newAdminPass = 'RotatedAdminPass#2026';
      const newStudentEmail = 'student.real@uni.ro';
      const newStudentPass = 'RotatedStudentPass#2026';

      const cfgRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          baseUrl: 'https://updated-campus.example.edu/',
          adminEmail: newAdminEmail,
          adminPassword: newAdminPass,
          studentEmail: newStudentEmail,
          studentPassword: newStudentPass,
        }),
      });
      assert.equal(cfgRes.status, 200);
      assert.equal(deps.calls.invalidateTokens, 1);

      const cfgJson = await cfgRes.json();
      assert.equal(cfgJson.config.baseUrl, 'https://updated-campus.example.edu');
      assert.equal(cfgJson.config.adminEmailMasked, maskEmail(newAdminEmail));
      assert.equal(cfgJson.config.studentEmailMasked, maskEmail(newStudentEmail));
      assert.equal(cfgJson.config.hasAdminCredentials, true);
      assert.equal(cfgJson.config.hasStudentCredentials, true);

      // Controller memory actually received the updated secrets
      assert.equal(deps.getLatestConfig().adminPassword, newAdminPass);
      assert.equal(deps.getLatestConfig().studentEmail, newStudentEmail);

      // Check /api/bootstrap, /api/state, /api/logs, and /api/config response for zero secret leakage
      const bootstrapRes = await fetch(`${handle.url}/api/bootstrap`);
      assert.equal(bootstrapRes.status, 200);
      const bootstrapJson = await bootstrapRes.json();
      assert.equal(bootstrapJson.steps.length, DEMO_STEPS.length);
      assert.equal(bootstrapJson.planB.length, PLAN_B.length);
      assert.equal(bootstrapJson.variants.length, VARIANTS.length);
      assert.equal(bootstrapJson.whoAnswers.length, WHO_ANSWERS.length);

      const stateRes = await fetch(`${handle.url}/api/state`);
      assert.equal(stateRes.status, 200);
      const stateJson = await stateRes.json();

      // Emit a log line and an error containing secrets -> both must be scrubbed, ring buffer capped at 80
      deps.emitLog('warn', `Auth problem for ${newAdminEmail} using ${newAdminPass}`);
      for (let i = 0; i < 95; i += 1) {
        deps.emitLog('info', `Log line #${i}`);
      }
      deps.setNextError(new Error(`Login failed for ${newStudentEmail} with ${newStudentPass}`));
      const errStateRes = await fetch(`${handle.url}/api/state`);
      assert.equal(errStateRes.status, 500);
      const errBody = await errStateRes.text();
      assert.equal(errBody.includes(newStudentEmail), false);
      assert.equal(errBody.includes(newStudentPass), false);
      assert.equal(errBody.includes('Error:'), false);

      const logsRes = await fetch(`${handle.url}/api/logs`);
      assert.equal(logsRes.status, 200);
      const logsJson = await logsRes.json();
      assert.equal(logsJson.logs.length, 80);
      assert.ok(typeof logsJson.logs[0].ts === 'number');

      const combinedDump = JSON.stringify([cfgJson, bootstrapJson, stateJson, logsJson]);
      for (const secret of [
        defaultInitialConfig.adminPassword,
        defaultInitialConfig.studentPassword,
        defaultInitialConfig.adminEmail,
        defaultInitialConfig.studentEmail,
        newAdminEmail,
        newAdminPass,
        newStudentEmail,
        newStudentPass,
      ]) {
        assert.equal(combinedDump.includes(secret), false, `Secret leaked in cockpit JSON response`);
      }

      // Action endpoints delegate cleanly
      for (const [ep, key, body] of [
        ['/api/action/prep', 'prepareDemo', { date: '2026-12-09', resetIfDirty: true }],
        ['/api/action/checkout', 'checkoutNow', {}],
        ['/api/action/cancel-autocheckout', 'cancelAutoCheckout', {}],
        ['/api/action/seed', 'seedDemoData', {}],
        ['/api/action/variant-p4', 'setupVariantP4', {}],
        ['/api/action/variant-nosub', 'setupVariantNoSub', {}],
      ]) {
        const res = await fetch(`${handle.url}${ep}`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(body),
        });
        assert.equal(res.status, 200, `${ep} failed`);
        const json = await res.json();
        assert.ok(json.state);
        assert.ok(json.driver);
        assert.ok(Array.isArray(json.logs));
        if (ep === '/api/action/seed') {
          assert.equal(json.seed.created, 45);
        }
        assert.ok(Array.isArray(deps.calls[key]) ? deps.calls[key].length >= 1 : deps.calls[key] >= 1);
      }

      // Target switch to local reloads local preset via loadAutoConfig
      const localSwitchRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ target: 'local' }),
      });
      assert.equal(localSwitchRes.status, 200);
      const localSwitchJson = await localSwitchRes.json();
      assert.equal(localSwitchJson.config.target, 'local');
      assert.equal(localSwitchJson.config.baseUrl, 'http://localhost:8080');
      assert.equal(deps.getLatestConfig().adminEmail, 'admin@campus.test');
    } finally {
      await handle.close();
    }
  });

  it('CLI entrypoint supports --help cleanly and rejects out-of-range --port', async () => {
    const helpRes = await execFileAsync(process.execPath, [COCKPIT_ENTRY, '--help']);
    assert.match(helpRes.stdout, /--port/);
    assert.match(helpRes.stdout, /--local/);
    assert.match(helpRes.stdout, /--no-open/);

    await assert.rejects(
      () => execFileAsync(process.execPath, [COCKPIT_ENTRY, '--port', '99999']),
      /exit code|port/i,
    );
  });

  it('wires real default controller + driver cleanly and enforces exact 64 KB body boundary and empty POST body', async () => {
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: {
        target: 'local',
        baseUrl: 'http://127.0.0.1:1',
        adminEmail: 'real.admin@campus.test',
        adminPassword: 'RealAdminSecret!99',
        studentEmail: 'real.student@campus.test',
        studentPassword: 'RealStudentSecret!99',
      },
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
      };

      const boot = await fetch(`${handle.url}/api/bootstrap`);
      assert.equal(boot.status, 200);
      const bootJson = await boot.json();
      assert.equal(bootJson.config.readyToConnect, true);
      assert.equal(typeof bootJson.driver.available, 'boolean');

      // Real controller returns clean NOT_READY verdict when backend port is unreachable
      const st = await fetch(`${handle.url}/api/state`);
      assert.equal(st.status, 200);
      const stJson = await st.json();
      assert.equal(stJson.state.health.ok, false);
      assert.equal(stJson.state.verdict, 'NOT_READY');

      // Empty POST body accepted cleanly on /api/action/cancel-autocheckout
      const emptyPost = await fetch(`${handle.url}/api/action/cancel-autocheckout`, {
        method: 'POST',
        headers: authHeaders,
      });
      assert.equal(emptyPost.status, 200);

      // Exact 64 KB + 1 byte boundary -> 413
      const prefix = '{"pad":"';
      const suffix = '"}';
      const exactOver = prefix + 'a'.repeat(64 * 1024 + 1 - prefix.length - suffix.length) + suffix;
      assert.equal(Buffer.byteLength(exactOver, 'utf8'), 64 * 1024 + 1);
      const overRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: exactOver,
      });
      assert.equal(overRes.status, 413);

      // Exact 64 KB body -> 200 (allowed)
      const exactOk = prefix + 'a'.repeat(64 * 1024 - prefix.length - suffix.length) + suffix;
      assert.equal(Buffer.byteLength(exactOk, 'utf8'), 64 * 1024);
      const okRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: exactOk,
      });
      assert.equal(okRes.status, 200);
    } finally {
      await handle.close();
    }
  });

  it('rejects baseUrl with embedded credentials, query strings, or fragments with 400', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      for (const badUrl of [
        'https://user:pass@campus.example.edu',
        'https://user@campus.example.edu',
        'https://campus.example.edu?token=abc',
        'https://campus.example.edu#section',
      ]) {
        const res = await fetch(`${handle.url}/api/config`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ baseUrl: badUrl }),
        });
        assert.equal(res.status, 400, `Expected 400 for baseUrl ${badUrl}`);
        assert.equal(deps.getLatestConfig().baseUrl, 'https://campus.example.edu');
      }
    } finally {
      await handle.close();
    }
  });

  it('rejects invalid /api/action/prep formats and slot-validation errors with 400 before network calls', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      for (const badPrep of [
        { date: 'not-a-date' },
        { date: '2026-02-30' },
        { a: '14:15' },
        { b: '25:00' },
        { date: '   ' },
      ]) {
        const res = await fetch(`${handle.url}/api/action/prep`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(badPrep),
        });
        assert.equal(res.status, 400, `Expected 400 for prep payload ${JSON.stringify(badPrep)}`);
      }
      assert.equal(deps.calls.prepareDemo.length, 0);
    } finally {
      await handle.close();
    }

    // Real controller slot-validation errors in /api/action/prep return 400 before network calls (not 500)
    const realHandle = await startCockpitServer({
      port: 0,
      initialConfig: {
        target: 'local',
        baseUrl: 'http://127.0.0.1:1',
        adminEmail: 'real.admin@campus.test',
        adminPassword: 'RealAdminSecret!99',
        studentEmail: 'real.student@campus.test',
        studentPassword: 'RealStudentSecret!99',
      },
      controllerFactory: ({ getConfig, onLog }) =>
        createDemoController({
          getConfig,
          onLog,
          nowFn: () => campusIsoToUtcMs('2026-12-07T10:00:00'),
        }),
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${realHandle.sessionCookieValue}`,
        'X-Cockpit-Token': realHandle.cockpitToken,
        Origin: realHandle.url,
        'Content-Type': 'application/json',
      };

      for (const badSlotPayload of [
        { date: '2026-12-12' }, // Saturday weekend day
        { date: '2026-12-09', a: '15:00', b: '15:30' }, // B before A ends
        { date: '2026-12-09', a: '19:00' }, // No B candidate fits
      ]) {
        const res = await fetch(`${realHandle.url}/api/action/prep`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(badSlotPayload),
        });
        assert.equal(
          res.status,
          400,
          `Expected 400 for invalid prep slot ${JSON.stringify(badSlotPayload)}`,
        );
        const body = await res.json();
        assert.ok(typeof body.error === 'string' && body.error.length > 0);
      }
    } finally {
      await realHandle.close();
    }
  });

  it('scrubs emails case-insensitively and broad Bearer tokens in driver step/variant responses, and handles portless Origin', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: {
        target: 'aws',
        baseUrl: 'https://campus.example.edu',
        adminEmail: 'Secret.Admin@Campus.EDU',
        adminPassword: 'UltraSecretAdminPassword!42',
        studentEmail: 'secret.student@campus.edu',
        studentPassword: 'UltraSecretStudentPassword!99',
        sources: { baseUrl: 'env' },
      },
      controllerFactory: deps.controllerFactory,
      driverFactory: (ctx) => {
        const base = deps.driverFactory(ctx);
        return {
          ...base,
          driveStep: async (step) => ({
            ok: false,
            message: `Step ${step} failed for secret.admin@campus.edu and SECRET.STUDENT@CAMPUS.EDU with Bearer tok.abc+def/ghi== and UltraSecretAdminPassword!42`,
          }),
          driveVariant: async (kind) => ({
            ok: false,
            message: `Variant ${kind} leaked SECRET.ADMIN@CAMPUS.EDU and Bearer xyz+123/456=`,
          }),
        };
      },
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      // Portless localhost Origin defaults to port 80 (403 against ephemeral non-80 port)
      const portlessOriginRes = await fetch(`${handle.url}/api/action/reset`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          Origin: 'http://localhost',
        },
        body: '{}',
      });
      assert.equal(portlessOriginRes.status, 403);

      const stepRes = await fetch(`${handle.url}/api/driver/step`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ step: 3 }),
      });
      assert.equal(stepRes.status, 200);
      const stepJson = await stepRes.json();
      assert.equal(stepJson.result.message.toLowerCase().includes('secret.admin@campus.edu'), false);
      assert.equal(stepJson.result.message.toLowerCase().includes('secret.student@campus.edu'), false);
      assert.equal(stepJson.result.message.includes('UltraSecretAdminPassword!42'), false);
      assert.equal(stepJson.result.message.includes('tok.abc+def/ghi=='), false);
      assert.match(stepJson.result.message, /Bearer \*\*\*/);
      assert.match(stepJson.result.message, /s\*\*\*@campus\.edu/i);

      const varRes = await fetch(`${handle.url}/api/driver/variant`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ kind: 'simulator' }),
      });
      assert.equal(varRes.status, 200);
      const varJson = await varRes.json();
      assert.equal(varJson.result.message.toLowerCase().includes('secret.admin@campus.edu'), false);
      assert.equal(varJson.result.message.includes('xyz+123/456='), false);
      assert.match(varJson.result.message, /Bearer \*\*\*/);
    } finally {
      await handle.close();
    }
  });

  it('scrubs state.reasons, state.health.detail, and driver.lastToastText on 200 responses, closes windows on baseUrl/target switch, and clears incident tracking on reset', async () => {
    const deps = createMockCockpitDeps();
    let dirtyToastText = null;
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: ({ getConfig, onLog }) => {
        const base = deps.controllerFactory({ getConfig, onLog });
        const leakyState = (s) => ({
          ...s,
          health: {
            ok: false,
            status: 'DOWN',
            detail: `Health failed for SECRET.ADMIN@CAMPUS.EDU with UltraSecretAdminPassword!42 and Bearer hdr.pay.sig+1/2=`,
          },
          reasons: [
            `Reason leaked secret.student@campus.edu and UltraSecretStudentPassword!99 and Bearer rsn.tok/3==`,
          ],
        });
        return {
          ...base,
          getState: async () => leakyState(await base.getState()),
          prepareDemo: async (o) => leakyState(await base.prepareDemo(o)),
          resetDemo: async () => leakyState(await base.resetDemo()),
        };
      },
      driverFactory: (ctx) => {
        const base = deps.driverFactory(ctx);
        return {
          ...base,
          getDriverStatus: () => ({
            ...base.getDriverStatus(),
            lastToastSeen: Boolean(dirtyToastText),
            lastToastText: dirtyToastText,
          }),
        };
      },
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };
      dirtyToastText =
        'Reassigned for secret.student@campus.edu using UltraSecretStudentPassword!99 Bearer toast.tok/9==';

      const responses = await Promise.all([
        fetch(`${handle.url}/api/bootstrap`),
        fetch(`${handle.url}/api/state`),
        fetch(`${handle.url}/api/action/reset`, { method: 'POST', headers: authHeaders, body: '{}' }),
        fetch(`${handle.url}/api/action/prep`, { method: 'POST', headers: authHeaders, body: '{}' }),
        fetch(`${handle.url}/api/driver/launch`, { method: 'POST', headers: authHeaders, body: '{}' }),
        fetch(`${handle.url}/api/driver/step`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ step: 1 }),
        }),
      ]);
      assert.equal(deps.calls.clearIncidentTracking, 1);

      const bodies = await Promise.all(
        responses.map(async (r) => {
          assert.equal(r.status, 200);
          return r.text();
        }),
      );
      for (const bodyText of bodies) {
        const lower = bodyText.toLowerCase();
        assert.equal(lower.includes('secret.admin@campus.edu'), false);
        assert.equal(lower.includes('secret.student@campus.edu'), false);
        assert.equal(bodyText.includes('UltraSecretAdminPassword!42'), false);
        assert.equal(bodyText.includes('UltraSecretStudentPassword!99'), false);
        assert.equal(bodyText.includes('hdr.pay.sig+1/2='), false);
        assert.equal(bodyText.includes('rsn.tok/3=='), false);
        assert.equal(bodyText.includes('toast.tok/9=='), false);
      }

      // Same target + baseUrl update must NOT close open driver windows
      assert.equal(deps.calls.closeWindows, 0);
      const sameUrlCfgRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ adminPassword: 'ChangedOnlyPassword!1' }),
      });
      assert.equal(sameUrlCfgRes.status, 200);
      assert.equal(deps.calls.closeWindows, 0);

      // Switching baseUrl MUST close open driver windows and scrub config response
      const switchUrlRes = await fetch(`${handle.url}/api/config`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ baseUrl: 'https://other-campus.example.edu' }),
      });
      assert.equal(switchUrlRes.status, 200);
      assert.equal(deps.calls.closeWindows, 1);
      const switchJson = await switchUrlRes.json();
      assert.equal(switchJson.driver.launched, false);
      const switchDump = JSON.stringify(switchJson);
      assert.equal(switchDump.toLowerCase().includes('secret.admin@campus.edu'), false);
      assert.equal(switchDump.includes('hdr.pay.sig+1/2='), false);
    } finally {
      await handle.close();
    }
  });

  it('POST /api/driver/dock and /api/driver/dock-close enforce CSRF and delegate to driver dock controls', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: { ...defaultInitialConfig },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const authHeaders = {
        Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
        'X-Cockpit-Token': handle.cockpitToken,
        Origin: handle.url,
        'Content-Type': 'application/json',
      };

      // Reject missing CSRF token with 403
      const noTokenDock = await fetch(`${handle.url}/api/driver/dock`, {
        method: 'POST',
        headers: {
          Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
          Origin: handle.url,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(noTokenDock.status, 403);

      const noTokenDockClose = await fetch(`${handle.url}/api/driver/dock-close`, {
        method: 'POST',
        headers: {
          Cookie: `__cockpit_sid=${handle.sessionCookieValue}`,
          Origin: handle.url,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(noTokenDockClose.status, 403);

      // Valid dock launch -> 200 and passes strict 127.0.0.1:<port>/?dock=1 URL
      const dockRes = await fetch(`${handle.url}/api/driver/dock`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(dockRes.status, 200);
      const dockJson = await dockRes.json();
      assert.equal(dockJson.result.ok, true);
      assert.equal(dockJson.result.dockOpen, true);
      assert.equal(dockJson.driver.dockOpen, true);
      assert.deepEqual(deps.calls.dockUrls, [`http://127.0.0.1:${handle.port}/?dock=1`]);

      // Valid dock close -> 200
      const dockCloseRes = await fetch(`${handle.url}/api/driver/dock-close`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(dockCloseRes.status, 200);
      const dockCloseJson = await dockCloseRes.json();
      assert.equal(dockCloseJson.result.ok, true);
      assert.equal(dockCloseJson.result.dockOpen, false);
      assert.equal(dockCloseJson.driver.dockOpen, false);
      assert.equal(deps.calls.closeDockWindow, 1);

      // POST /api/driver/close with { keepDock: true } closes A & B while leaving dockOpen: true
      await fetch(`${handle.url}/api/driver/launch`, { method: 'POST', headers: authHeaders, body: '{}' });
      await fetch(`${handle.url}/api/driver/dock`, { method: 'POST', headers: authHeaders, body: '{}' });

      const badKeepDockRes = await fetch(`${handle.url}/api/driver/close`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ keepDock: 'yes' }),
      });
      assert.equal(badKeepDockRes.status, 400);

      const keepDockCloseRes = await fetch(`${handle.url}/api/driver/close`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ keepDock: true }),
      });
      assert.equal(keepDockCloseRes.status, 200);
      const keepDockCloseJson = await keepDockCloseRes.json();
      assert.equal(keepDockCloseJson.driver.launched, false);
      assert.equal(keepDockCloseJson.driver.dockOpen, true);
      assert.deepEqual(deps.calls.closeWindowsOpts.at(-1), { includeDock: false });

      // Default POST /api/driver/close with {} closes A, B, and dock together
      await fetch(`${handle.url}/api/driver/launch`, { method: 'POST', headers: authHeaders, body: '{}' });
      const defaultCloseRes = await fetch(`${handle.url}/api/driver/close`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(defaultCloseRes.status, 200);
      const defaultCloseJson = await defaultCloseRes.json();
      assert.equal(defaultCloseJson.driver.launched, false);
      assert.equal(defaultCloseJson.driver.dockOpen, false);
      assert.deepEqual(deps.calls.closeWindowsOpts.at(-1), { includeDock: true });

      // Explicit { keepDock: false } closes all 3 as well
      await fetch(`${handle.url}/api/driver/launch`, { method: 'POST', headers: authHeaders, body: '{}' });
      await fetch(`${handle.url}/api/driver/dock`, { method: 'POST', headers: authHeaders, body: '{}' });
      const falseKeepDockRes = await fetch(`${handle.url}/api/driver/close`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ keepDock: false }),
      });
      assert.equal(falseKeepDockRes.status, 200);
      const falseKeepDockJson = await falseKeepDockRes.json();
      assert.equal(falseKeepDockJson.driver.launched, false);
      assert.equal(falseKeepDockJson.driver.dockOpen, false);
      assert.deepEqual(deps.calls.closeWindowsOpts.at(-1), { includeDock: true });
    } finally {
      await handle.close();
    }
  });

  it('openUrlInBrowser prefers Windows chrome.exe with cwd /mnt/c and rejects non-loopback URLs', async () => {
    assert.equal(await openUrlInBrowser('https://evil.example'), false);

    const spawnCalls = [];
    const execCalls = [];
    const opened = await openUrlInBrowser('http://127.0.0.1:4321', {
      findChrome: () => ({ path: '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe', kind: 'wsl-windows-chrome' }),
      spawnBrowser: async (bin, args, opts) => {
        spawnCalls.push({ bin, args, opts });
        return true;
      },
      execBrowser: async (bin, args) => {
        execCalls.push({ bin, args });
        return true;
      },
    });
    assert.equal(opened, true);
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0].bin, '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe');
    assert.deepEqual(spawnCalls[0].args, ['http://127.0.0.1:4321']);
    assert.equal(spawnCalls[0].opts.cwd, '/mnt/c');
    assert.equal(execCalls.length, 0);

    // Falls back to platform launchers when Chrome is missing
    const fallbackCalls = [];
    const fellBack = await openUrlInBrowser('http://127.0.0.1:4321', {
      findChrome: () => null,
      spawnBrowser: async () => false,
      execBrowser: async (bin, args) => {
        fallbackCalls.push({ bin, args });
        return true;
      },
    });
    assert.equal(fellBack, true);
    assert.equal(fallbackCalls.length, 1);
  });
});

// ---------------------------------------------------------------------------
// Task 5: Interactive Presenter Cockpit UI — static DOM safety, CSP & assets
// ---------------------------------------------------------------------------

describe('demo-cockpit public UI (DOM safety, CSP & Lab Cue Desk assets)', () => {
  const publicDir = path.resolve(TEST_DIR, '../public');

  it('public/app.js passes strict static DOM-safety, storage-free, and syntax checks', async () => {
    const appJsPath = path.join(publicDir, 'app.js');
    const js = await fs.readFile(appJsPath, 'utf8');

    assert.equal(
      /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval|alert|confirm|prompt)\s*[=(]/.test(js),
      false,
      'app.js must never call or assign unsafe DOM/eval/dialog sinks',
    );
    assert.equal(
      /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(js),
      false,
      'app.js must not reference unsafe DOM insertion APIs',
    );
    assert.equal(/\bnew\s+Function\b/.test(js), false, 'app.js must not use new Function');
    assert.equal(
      /\b(localStorage|sessionStorage)\b/.test(js),
      false,
      'app.js must not store state or overrides in browser storage',
    );

    // Must wire CSRF token, same-origin credentials, safe URL checks, and polling pause/cleanup
    assert.match(js, /meta\[name="cockpit-token"\]/);
    assert.match(js, /X-Cockpit-Token/);
    assert.match(js, /credentials:\s*'same-origin'/);
    assert.match(js, /protocol\s*!==\s*'http:'|protocol\s*===\s*'http:'/);
    assert.match(js, /document\.hidden/);
    assert.match(js, /visibilitychange/);
    assert.match(js, /closest\(['"]button,\s*a\[href\],\s*summary,\s*\[role="button"\],\s*\[role="tab"\]['"]\)/);
    assert.match(js, /pointerdown/);
    assert.match(js, /verifiableCount\s*\|\|\s*8/);

    // Verify ES module syntax parses cleanly in Node 24
    await execFileAsync(process.execPath, ['--check', appJsPath]);
  });

  it('public/index.html has zero inline scripts, inline styles, or on* handlers and preserves cockpit token meta', async () => {
    const html = await fs.readFile(path.join(publicDir, 'index.html'), 'utf8');

    assert.equal(
      html.includes('<meta name="cockpit-token" content="__COCKPIT_TOKEN__">'),
      true,
      'index.html must include the __COCKPIT_TOKEN__ meta placeholder',
    );
    assert.equal(
      /<script(?![^>]*\bsrc=)[^>]*>/i.test(html),
      false,
      'index.html must not contain inline <script> tags',
    );
    const scriptBodies = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scriptBodies.length >= 1, 'index.html must load /app.js');
    for (const match of scriptBodies) {
      assert.equal(match[1].trim(), '', 'external <script> tag must have an empty body');
    }
    assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'index.html must not contain inline on* handlers');
    assert.equal(/\sstyle\s*=/i.test(html), false, 'index.html must not contain inline style= attributes');
    assert.match(html, /<link\s+rel="stylesheet"\s+href="\/styles\.css">/);
    assert.match(html, /<script\s+type="module"\s+src="\/app\.js"><\/script>/);
    assert.match(html, /<dialog\b/);
    assert.equal(html.includes('id="cue-rail" role="list"'), false, '#cue-rail must not use role="list" for button children');
    assert.match(html, /id="cue-rail"[^>]*role="group"/);
    assert.match(html, /id="banner-autocheckout"[^>]*aria-live="off"/);
    assert.match(html, /id="banner-feedback"[^>]*aria-live="polite"/);
    assert.match(html, /id="banner-not-ready"[^>]*aria-live="polite"/);
    assert.equal(html.includes('0 / 8 milestones verified'), true);

    // Every getElementById() in app.js must match a declared id in index.html
    const js = await fs.readFile(path.join(publicDir, 'app.js'), 'utf8');
    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const jsIds = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
    assert.ok(jsIds.length > 0, 'app.js must bind DOM elements');
    const missingIds = jsIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missingIds, [], 'Every getElementById() target must exist in index.html');
  });

  it('public/styles.css defines the Lab Cue Desk palette tokens, focus outline, reduced motion, and 980px responsive rule', async () => {
    const css = await fs.readFile(path.join(publicDir, 'styles.css'), 'utf8');

    for (const tokenPair of [
      '--bg: #F6F7F4',
      '--surface: #FFFFFF',
      '--surface-alt: #EFF1EC',
      '--border: #D8DFD5',
      '--ink: #1C232B',
      '--muted: #566270',
      '--ch-a: #1F5E8C',
      '--ch-a-bg: #EBF3F9',
      '--ch-b: #B85D19',
      '--ch-b-bg: #FDF1E6',
      '--ok: #1D7A4C',
      '--ok-bg: #E8F6EE',
      '--warn: #9A640E',
      '--warn-bg: #FDF5DF',
      '--danger: #B9382C',
      '--danger-bg: #FCECEB',
    ]) {
      assert.equal(css.includes(tokenPair), true, `styles.css missing palette token "${tokenPair}"`);
    }

    assert.match(css, /:focus-visible/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /980px/);
  });

  it('supports Single-Screen Compact Dock UI elements, .dock-mode CSS, ?dock=1 auto-enable, and Chrome status labels', async () => {
    const html = await fs.readFile(path.join(publicDir, 'index.html'), 'utf8');
    const css = await fs.readFile(path.join(publicDir, 'styles.css'), 'utf8');
    const js = await fs.readFile(path.join(publicDir, 'app.js'), 'utf8');

    // Required top-bar dock buttons & compact dock DOM ids in index.html
    for (const id of [
      'btn-pop-dock',
      'btn-toggle-dock',
      'dock-bar',
      'dock-step-counter',
      'dock-channel-badge',
      'dock-step-title',
      'dock-milestone-badge',
      'dock-verdict-pill',
      'dock-autocheckout-chip',
      'dock-autocheckout-countdown',
      'dock-btn-windows',
      'dock-btn-reset',
      'dock-btn-full-view',
      'dock-link-full-tab',
      'dock-say',
      'dock-status-line',
      'dock-btn-drive',
      'dock-btn-prev',
      'dock-btn-next',
      'dock-step-strip',
    ]) {
      assert.equal(html.includes(`id="${id}"`), true, `index.html missing id="${id}"`);
    }

    // CSS defines default hidden .dock-bar, body.dock-mode flex column strip, and channel borders
    assert.match(css, /\.dock-bar\s*\{[\s\S]*?display:\s*none;/);
    assert.match(css, /body\.dock-mode\s+\.dock-bar\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-direction:\s*column;/);
    assert.match(css, /body\.dock-mode\s+\.cockpit-shell\s*\{[\s\S]*?display:\s*none;/);
    assert.match(css, /\.dock-bar\[data-channel='A'\]/);
    assert.match(css, /\.dock-bar\[data-channel='B'\]/);
    assert.match(css, /\.dock-bar\[data-channel='NONE'\]/);
    assert.match(css, /\.dock-step-strip/);
    assert.match(css, /\.dock-step-btn/);
    assert.match(css, /\.dock-verified-dot/);

    // app.js wires ?dock=1 auto-enable, dock routes, Chrome/Chromium labels, and dock rendering
    assert.match(js, /URLSearchParams\(window\.location\.search\)\.get\(['"]dock['"]\)\s*===\s*['"]1['"]/);
    assert.match(js, /classList\.add\(['"]dock-mode['"]\)/);
    assert.match(js, /classList\.toggle\(['"]dock-mode['"]\)/);
    assert.match(js, /\/api\/driver\/dock-close/);
    assert.match(js, /\/api\/driver\/dock/);
    assert.match(js, /browserName\s*===\s*['"]Google Chrome['"]/);
    assert.match(js, /Chrome/);
    assert.match(js, /Chromium/);
    assert.match(js, /Manual mode/);

    // Dock visual polish & specificity + focus preservation + dock close keepDock assertions
    assert.match(css, /body\.dock-mode\s+\.dock-bar\[data-channel='A'\]/);
    assert.match(css, /body\.dock-mode\s+\.dock-bar\[data-channel='B'\]/);
    assert.match(css, /body\.dock-mode\s+\.dock-bar\[data-channel='NONE'\]/);
    assert.match(css, /body\.dock-mode\s+\.dock-bar\s*\{[\s\S]*?justify-content:\s*center;[\s\S]*?gap:\s*10px;/);
    assert.match(css, /\.dock-row-1\s*\{[\s\S]*?padding-bottom:\s*8px;[\s\S]*?border-bottom:\s*1px\s+solid\s+var\(--border\);/);
    assert.match(css, /\.dock-cue-col\s*\{[\s\S]*?background:\s*(?:var\(--bg\)|#F6F7F4);[\s\S]*?padding:\s*8px\s+12px;[\s\S]*?border-radius:\s*8px;/);

    assert.match(js, /keepDock:\s*true/);
    assert.match(js, /dataset\.step\s*=/);
    assert.match(js, /document\.activeElement/);
    assert.match(js, /el\.dockBtnFullView[\s\S]*?el\.btnToggleDock/);
  });

  it('serves /, /?dock=1, /styles.css, and /app.js with 200, proper Content-Type, strict CSP headers, and runtime token injection', async () => {
    const deps = createMockCockpitDeps();
    const handle = await startCockpitServer({
      port: 0,
      initialConfig: {
        target: 'aws',
        baseUrl: 'https://campus.example.edu',
        adminEmail: 'admin@campus.edu',
        adminPassword: 'secret-admin-password',
        studentEmail: 'student@campus.edu',
        studentPassword: 'secret-student-password',
        sources: { baseUrl: 'env' },
      },
      controllerFactory: deps.controllerFactory,
      driverFactory: deps.driverFactory,
    });

    try {
      const checks = [
        { reqPath: '/', type: /^text\/html;\s*charset=utf-8$/i },
        { reqPath: '/?dock=1', type: /^text\/html;\s*charset=utf-8$/i },
        { reqPath: '/styles.css', type: /^text\/css;\s*charset=utf-8$/i },
        { reqPath: '/app.js', type: /^application\/javascript;\s*charset=utf-8$/i },
      ];

      for (const { reqPath, type } of checks) {
        const res = await fetch(`${handle.url}${reqPath}`);
        assert.equal(res.status, 200, `GET ${reqPath} expected 200`);
        assert.match(res.headers.get('content-type') || '', type);
        const csp = res.headers.get('content-security-policy') || '';
        assert.equal(csp.includes("default-src 'self'"), true);
        assert.equal(csp.includes("script-src 'self'"), true);
        assert.equal(csp.includes("style-src 'self'"), true);
        assert.equal(csp.includes('unsafe-inline'), false);
        assert.equal(csp.includes('unsafe-eval'), false);
        assert.equal(res.headers.get('x-frame-options'), 'DENY');
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(res.headers.get('cache-control'), 'no-store');

        const body = await res.text();
        if (reqPath === '/' || reqPath === '/?dock=1') {
          assert.equal(
            body.includes(`<meta name="cockpit-token" content="${handle.cockpitToken}">`),
            true,
            `GET ${reqPath} must inject runtime cockpit token`,
          );
          assert.equal(body.includes('__COCKPIT_TOKEN__'), false, `GET ${reqPath} must replace placeholder`);
          assert.equal(body.includes('id="dock-bar"'), true, `GET ${reqPath} must include #dock-bar`);
        } else if (reqPath === '/styles.css') {
          assert.equal(body.includes('--ch-a: #1F5E8C'), true);
        } else {
          assert.equal(body.includes('X-Cockpit-Token'), true);
        }
      }
    } finally {
      await handle.close();
    }
  });
});
