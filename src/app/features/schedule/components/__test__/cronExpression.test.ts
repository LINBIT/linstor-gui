// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, expect, it } from 'vitest';

import {
  cronToVisualState,
  getNextCronRuns,
  parseCronExpression,
  validateCronExpression,
  visualStateToCron,
} from '../cronExpression';

describe('cronExpression', () => {
  describe('parseCronExpression', () => {
    it('parses wildcards, steps, ranges, lists, and names', () => {
      const parsed = parseCronExpression('*/15 9-17/2 1,15 JAN-MAR MON,WED,7');
      expect([...parsed.minutes]).toEqual([0, 15, 30, 45]);
      expect([...parsed.hours]).toEqual([9, 11, 13, 15, 17]);
      expect([...parsed.daysOfMonth]).toEqual([1, 15]);
      expect([...parsed.months]).toEqual([1, 2, 3]);
      // 7 normalizes to 0 (Sunday)
      expect([...parsed.daysOfWeek].sort((a, b) => a - b)).toEqual([0, 1, 3]);
    });

    it('expands standard @macros', () => {
      const daily = parseCronExpression('@daily');
      expect([...daily.minutes]).toEqual([0]);
      expect([...daily.hours]).toEqual([0]);
      expect(daily.domWildcard).toBe(true);
      expect(daily.dowWildcard).toBe(true);
    });

    it('rejects malformed or out-of-range expressions', () => {
      for (const bad of [
        '',
        '   ',
        '* * * *',
        '* * * * * *',
        '60 * * * *',
        '* 24 * * *',
        '* * 0 * *',
        '* * 32 * *',
        '* * * 13 *',
        '* * * * 8',
        '*/0 * * * *',
        '10-5 * * * *',
        '1,,2 * * * *',
        '1/2/3 * * * *',
        '1-2-3 * * * *',
        'foo * * * *',
        '*/abc * * * *',
      ]) {
        expect(() => parseCronExpression(bad), `expected "${bad}" to throw`).toThrow();
      }
    });
  });

  describe('getNextCronRuns', () => {
    it('computes the next 5 daily midnight runs', () => {
      const from = new Date(2026, 0, 10, 12, 30, 45);
      const runs = getNextCronRuns('0 0 * * *', 5, from);
      expect(runs).toHaveLength(5);
      expect(runs.map((d) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()])).toEqual([
        [2026, 1, 11, 0, 0],
        [2026, 1, 12, 0, 0],
        [2026, 1, 13, 0, 0],
        [2026, 1, 14, 0, 0],
        [2026, 1, 15, 0, 0],
      ]);
    });

    it('matches either day-of-month or day-of-week when both are restricted', () => {
      // 2026-06-01 is a Monday (day 1). Restrict DOM=15 and DOW=1 (Mon):
      // June 1 (Mon), June 8 (Mon), June 15 (Mon + 15th), June 22 (Mon).
      const from = new Date(2026, 4, 31, 23, 59, 0);
      const runs = getNextCronRuns('0 0 15 * 1', 3, from);
      expect(runs.map((d) => [d.getMonth() + 1, d.getDate()])).toEqual([
        [6, 1],
        [6, 8],
        [6, 15],
      ]);
    });

    it('jumps across leap years for Feb 29 including count = 5 and non-leap century gaps', () => {
      const from = new Date(2026, 0, 1, 0, 0, 0);
      const runs = getNextCronRuns('0 6 29 2 *', 5, from);
      expect(runs).toHaveLength(5);
      expect(runs.map((d) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()])).toEqual([
        [2028, 2, 29, 6],
        [2032, 2, 29, 6],
        [2036, 2, 29, 6],
        [2040, 2, 29, 6],
        [2044, 2, 29, 6],
      ]);

      // 2100 is not a leap year, so the gap from 2096 to 2104 is 8 years.
      const centuryRuns = getNextCronRuns('0 0 29 2 *', 2, new Date(2095, 0, 1));
      expect(centuryRuns.map((d) => d.getFullYear())).toEqual([2096, 2104]);
    });

    it('rejects impossible calendar dates like Feb 31', () => {
      expect(() => getNextCronRuns('0 0 31 2 *', 1, new Date(2026, 0, 1))).toThrow(/8 years/);
      expect(validateCronExpression('0 0 31 2 *')).toBe('Invalid cron expression. Please check the format.');
    });

    it('allows empty input in validateCronExpression', () => {
      expect(validateCronExpression('')).toBeNull();
      expect(validateCronExpression('   ')).toBeNull();
      expect(validateCronExpression('*/5 * * * *')).toBeNull();
      expect(validateCronExpression('not a cron')).toBe('Invalid cron expression. Please check the format.');
    });
  });

  describe('visual state mapping', () => {
    it('infers the narrowest period from an expression and round-trips cleanly', () => {
      expect(cronToVisualState('* * * * *').period).toBe('minute');
      expect(cronToVisualState('15 * * * *').period).toBe('hour');
      expect(cronToVisualState('0 2 * * *').period).toBe('day');
      expect(cronToVisualState('30 3 * * 1,5').period).toBe('week');
      expect(cronToVisualState('0 0 1,15 * *').period).toBe('month');
      expect(cronToVisualState('0 0 1 1 *').period).toBe('year');

      expect(
        visualStateToCron({
          period: 'week',
          months: [],
          daysOfMonth: [],
          daysOfWeek: [5, 1],
          hours: [3],
          minutes: [30],
        }),
      ).toBe('30 3 * * 1,5');

      expect(
        visualStateToCron({
          period: 'minute',
          months: [1],
          daysOfMonth: [1],
          daysOfWeek: [1],
          hours: [1],
          minutes: [1],
        }),
      ).toBe('* * * * *');
    });

    it('falls back to daily midnight for empty or invalid expressions', () => {
      expect(cronToVisualState('')).toEqual({
        period: 'day',
        months: [],
        daysOfMonth: [],
        daysOfWeek: [],
        hours: [0],
        minutes: [0],
      });
      expect(cronToVisualState('bad')).toEqual(cronToVisualState(''));
    });
  });
});
