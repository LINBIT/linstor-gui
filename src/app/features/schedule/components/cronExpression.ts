// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

/**
 * Zero-dependency 5-field Unix cron parser, next-execution calculator, and
 * visual-editor state mapper for LINSTOR snapshot shipping schedules.
 */

export interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
  domWildcard: boolean;
  dowWildcard: boolean;
}

/** What is wrong with an expression; the UI has a text for each code. */
export type CronErrorCode =
  | 'empty'
  | 'field_count'
  | 'invalid_value'
  | 'out_of_range'
  | 'invalid_syntax'
  | 'invalid_step'
  | 'reversed_range'
  | 'never_runs';

export class CronExpressionError extends Error {
  constructor(
    readonly code: CronErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(`Invalid cron expression: ${code} ${JSON.stringify(params)}`);
    this.name = 'CronExpressionError';
  }
}

export type CronPeriod = 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute';

export interface CronVisualState {
  period: CronPeriod;
  months: number[];
  daysOfMonth: number[];
  daysOfWeek: number[];
  hours: number[];
  minutes: number[];
}

const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const WEEKDAY_NAMES: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const INTEGER_RE = /^\d+$/;

function parseAtom(
  raw: string,
  min: number,
  max: number,
  names?: Record<string, number>,
  normalize?: (v: number) => number,
): number {
  const lowered = raw.toLowerCase();
  let value: number;
  if (names && lowered in names) {
    value = names[lowered];
  } else if (INTEGER_RE.test(raw)) {
    value = Number(raw);
  } else {
    throw new CronExpressionError('invalid_value', { value: raw });
  }

  if (value < min || value > max) {
    throw new CronExpressionError('out_of_range', { value, min, max });
  }

  return normalize ? normalize(value) : value;
}

function parseField(
  field: string,
  min: number,
  max: number,
  names?: Record<string, number>,
  normalize?: (v: number) => number,
): Set<number> {
  if (!field) {
    throw new CronExpressionError('invalid_syntax', { part: field });
  }

  const values = new Set<number>();
  const parts = field.split(',');

  for (const part of parts) {
    if (!part) {
      throw new CronExpressionError('invalid_syntax', { part: field });
    }

    const slashParts = part.split('/');
    if (slashParts.length > 2) {
      throw new CronExpressionError('invalid_syntax', { part });
    }

    const [rangePart, stepPart] = slashParts;
    let step = 1;
    if (stepPart !== undefined) {
      if (!INTEGER_RE.test(stepPart)) {
        throw new CronExpressionError('invalid_step', { part });
      }
      step = Number(stepPart);
      if (step < 1) {
        throw new CronExpressionError('invalid_step', { part });
      }
    }

    if (rangePart === '*') {
      for (let v = min; v <= max; v += step) {
        values.add(normalize ? normalize(v) : v);
      }
      continue;
    }

    const dashParts = rangePart.split('-');
    if (dashParts.length > 2) {
      throw new CronExpressionError('invalid_syntax', { part });
    }

    if (dashParts.length === 1) {
      const start = parseAtom(dashParts[0], min, max, names);
      if (stepPart === undefined) {
        values.add(normalize ? normalize(start) : start);
      } else {
        for (let v = start; v <= max; v += step) {
          values.add(normalize ? normalize(v) : v);
        }
      }
      continue;
    }

    const start = parseAtom(dashParts[0], min, max, names);
    const end = parseAtom(dashParts[1], min, max, names);
    if (start > end) {
      throw new CronExpressionError('reversed_range', { part });
    }
    for (let v = start; v <= end; v += step) {
      values.add(normalize ? normalize(v) : v);
    }
  }

  if (values.size === 0) {
    throw new CronExpressionError('invalid_syntax', { part: field });
  }

  return values;
}

/** Expand standard @daily/@hourly/... aliases and normalize whitespace. */
export function expandCronExpression(expression: string): string {
  const trimmed = expression.trim();
  const macro = MACROS[trimmed.toLowerCase()];
  return macro ?? trimmed;
}

/** Parse a 5-field Unix cron expression (throws on invalid syntax or range). */
export function parseCronExpression(expression: string): ParsedCron {
  const expanded = expandCronExpression(expression);
  if (!expanded) {
    throw new CronExpressionError('empty');
  }

  const fields = expanded.split(/\s+/);
  if (fields.length !== 5) {
    throw new CronExpressionError('field_count', { found: fields.length });
  }

  const [minField, hourField, domField, monthField, dowField] = fields;
  const normalizeDow = (v: number) => (v === 7 ? 0 : v);

  return {
    minutes: parseField(minField, 0, 59),
    hours: parseField(hourField, 0, 23),
    daysOfMonth: parseField(domField, 1, 31),
    months: parseField(monthField, 1, 12, MONTH_NAMES),
    daysOfWeek: parseField(dowField, 0, 7, WEEKDAY_NAMES, normalizeDow),
    domWildcard: domField === '*',
    dowWildcard: dowField === '*',
  };
}

function matchesDay(parsed: ParsedCron, dayOfMonth: number, dayOfWeek: number): boolean {
  const domMatch = parsed.daysOfMonth.has(dayOfMonth);
  const dowMatch = parsed.daysOfWeek.has(dayOfWeek);
  // Standard Vixie cron: if both DOM and DOW are restricted, match either.
  if (!parsed.domWildcard && !parsed.dowWildcard) {
    return domMatch || dowMatch;
  }
  return domMatch && dowMatch;
}

/**
 * Compute the next `count` local execution times strictly after `from`.
 * Throws if the expression is invalid or no matching execution time exists
 * within 8 years of the previous match (e.g. Feb 31).
 */
export function getNextCronRuns(expression: string, count = 5, from: Date = new Date()): Date[] {
  const parsed = parseCronExpression(expression);
  const results: Date[] = [];

  const cursor = new Date(from.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  let maxYear = from.getFullYear() + 8;

  while (results.length < count) {
    if (cursor.getFullYear() > maxYear) {
      throw new CronExpressionError('never_runs');
    }

    const month = cursor.getMonth() + 1;
    if (!parsed.months.has(month)) {
      cursor.setMonth(cursor.getMonth() + 1, 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    if (!matchesDay(parsed, cursor.getDate(), cursor.getDay())) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    if (!parsed.hours.has(cursor.getHours())) {
      cursor.setHours(cursor.getHours() + 1, 0, 0, 0);
      continue;
    }

    if (!parsed.minutes.has(cursor.getMinutes())) {
      cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
      continue;
    }

    results.push(new Date(cursor.getTime()));
    maxYear = cursor.getFullYear() + 8;
    cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
  }

  return results;
}

/** Whether an expression can be used as it is. An empty one can: the form decides whether a value is required. */
export function isValidCronExpression(expression: string): boolean {
  if (!expression.trim()) {
    return true;
  }

  try {
    getNextCronRuns(expression, 1);
    return true;
  } catch {
    return false;
  }
}

const sortedUnique = (values: number[]) => Array.from(new Set(values)).sort((a, b) => a - b);

function formatFieldValues(values: number[], fullSize: number): string {
  const unique = sortedUnique(values);
  if (unique.length === 0 || unique.length === fullSize) {
    return '*';
  }
  return unique.join(',');
}

/** Infer visual editor state from a valid 5-field cron expression. */
export function cronToVisualState(expression: string): CronVisualState {
  const fallback: CronVisualState = {
    period: 'day',
    months: [],
    daysOfMonth: [],
    daysOfWeek: [],
    hours: [0],
    minutes: [0],
  };

  if (!expression.trim()) {
    return fallback;
  }

  try {
    const parsed = parseCronExpression(expression);
    const expanded = expandCronExpression(expression);
    const [minField, hourField, domField, monthField, dowField] = expanded.split(/\s+/);

    const months = monthField === '*' ? [] : sortedUnique([...parsed.months]);
    const daysOfMonth = domField === '*' ? [] : sortedUnique([...parsed.daysOfMonth]);
    const daysOfWeek = dowField === '*' ? [] : sortedUnique([...parsed.daysOfWeek]);
    const hours = hourField === '*' ? [] : sortedUnique([...parsed.hours]);
    const minutes = minField === '*' ? [] : sortedUnique([...parsed.minutes]);

    let period: CronPeriod;
    if (months.length > 0) {
      period = 'year';
    } else if (daysOfMonth.length > 0) {
      period = 'month';
    } else if (daysOfWeek.length > 0) {
      period = 'week';
    } else if (hours.length > 0) {
      period = 'day';
    } else if (minutes.length > 0) {
      period = 'hour';
    } else {
      period = 'minute';
    }

    return { period, months, daysOfMonth, daysOfWeek, hours, minutes };
  } catch {
    return fallback;
  }
}

/** Build a 5-field cron expression from visual editor state. */
export function visualStateToCron(state: CronVisualState): string {
  switch (state.period) {
    case 'minute':
      return '* * * * *';
    case 'hour':
      return `${formatFieldValues(state.minutes, 60)} * * * *`;
    case 'day':
      return `${formatFieldValues(state.minutes, 60)} ${formatFieldValues(state.hours, 24)} * * *`;
    case 'week':
      return `${formatFieldValues(state.minutes, 60)} ${formatFieldValues(state.hours, 24)} * * ${formatFieldValues(state.daysOfWeek, 7)}`;
    case 'month':
      return `${formatFieldValues(state.minutes, 60)} ${formatFieldValues(state.hours, 24)} ${formatFieldValues(state.daysOfMonth, 31)} * ${formatFieldValues(state.daysOfWeek, 7)}`;
    case 'year':
      return `${formatFieldValues(state.minutes, 60)} ${formatFieldValues(state.hours, 24)} ${formatFieldValues(state.daysOfMonth, 31)} ${formatFieldValues(state.months, 12)} ${formatFieldValues(state.daysOfWeek, 7)}`;
  }
}
