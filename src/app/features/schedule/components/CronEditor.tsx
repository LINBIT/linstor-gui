// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useMemo, useState } from 'react';
import { Button } from '@app/components/Button';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import {
  cronToVisualState,
  parseCronExpression,
  visualStateToCron,
  type CronPeriod,
  type CronVisualState,
} from './cronExpression';

interface CronEditorProps {
  value: string;
  onChange: (value: string) => void;
  hasError?: boolean;
}

const PERIOD_OPTIONS: { label: string; value: CronPeriod }[] = [
  { label: 'year', value: 'year' },
  { label: 'month', value: 'month' },
  { label: 'week', value: 'week' },
  { label: 'day', value: 'day' },
  { label: 'hour', value: 'hour' },
  { label: 'minute', value: 'minute' },
];

const MONTH_OPTIONS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
].map((label, idx) => ({ label, value: idx + 1 }));

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => ({
  label: String(i + 1),
  value: i + 1,
}));

const WEEKDAY_OPTIONS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
  (label, idx) => ({ label, value: idx }),
);

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => ({
  label: String(i).padStart(2, '0'),
  value: i,
}));

const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => ({
  label: String(i).padStart(2, '0'),
  value: i,
}));

const PRESETS: { label: string; value: string }[] = [
  { label: 'Every 15 min', value: '*/15 * * * *' },
  { label: 'Hourly', value: '0 * * * *' },
  { label: 'Daily (00:00)', value: '0 0 * * *' },
  { label: 'Weekly (Sun)', value: '0 0 * * 0' },
  { label: 'Monthly (1st)', value: '0 0 1 * *' },
];

const SHOW_MONTHS: Record<CronPeriod, boolean> = {
  year: true,
  month: false,
  week: false,
  day: false,
  hour: false,
  minute: false,
};

const SHOW_MONTH_DAYS: Record<CronPeriod, boolean> = {
  year: true,
  month: true,
  week: false,
  day: false,
  hour: false,
  minute: false,
};

const SHOW_WEEK_DAYS: Record<CronPeriod, boolean> = {
  year: true,
  month: true,
  week: true,
  day: false,
  hour: false,
  minute: false,
};

const SHOW_HOURS: Record<CronPeriod, boolean> = {
  year: true,
  month: true,
  week: true,
  day: true,
  hour: false,
  minute: false,
};

const SHOW_MINUTES: Record<CronPeriod, boolean> = {
  year: true,
  month: true,
  week: true,
  day: true,
  hour: true,
  minute: false,
};

function tryVisualState(expression: string): CronVisualState | null {
  if (!expression.trim()) {
    return null;
  }
  try {
    parseCronExpression(expression);
    return cronToVisualState(expression);
  } catch {
    return null;
  }
}

const CronEditor: React.FC<CronEditorProps> = ({ value, onChange, hasError = false }) => {
  const [period, setPeriod] = useState<CronPeriod>(() => cronToVisualState(value).period);
  const [lastValidVisual, setLastValidVisual] = useState<CronVisualState>(() => cronToVisualState(value));
  const [lastVisualCron, setLastVisualCron] = useState<string | null>(null);
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    const parsedVisual = tryVisualState(value);
    if (parsedVisual) {
      if (value !== lastVisualCron) {
        setPeriod(parsedVisual.period);
        setLastValidVisual(parsedVisual);
      } else {
        setLastValidVisual({ ...parsedVisual, period });
      }
    }
  }

  const parsedVisual = useMemo(() => tryVisualState(value), [value]);
  // Disable visual controls only when the expression cannot be parsed; valid
  // syntax with no upcoming date (e.g. Feb 31) keeps selectors enabled so the
  // user can adjust the month or day directly.
  const selectorsDisabled = parsedVisual === null;

  const visual = useMemo<CronVisualState>(() => {
    if (!parsedVisual) {
      return { ...lastValidVisual, period };
    }
    return { ...parsedVisual, period };
  }, [parsedVisual, period, lastValidVisual]);

  const updateVisual = (patch: Partial<CronVisualState>) => {
    const next: CronVisualState = { ...visual, ...patch };
    const nextCron = visualStateToCron(next);
    setPeriod(next.period);
    setLastValidVisual(next);
    setLastVisualCron(nextCron);
    onChange(nextCron);
  };

  const applyExternalExpression = (nextExpression: string) => {
    setLastVisualCron(null);
    const parsedVisual = tryVisualState(nextExpression);
    if (parsedVisual) {
      setPeriod(parsedVisual.period);
      setLastValidVisual(parsedVisual);
    }
    onChange(nextExpression);
  };

  const handlePeriodChange = (period: CronPeriod) => {
    // Seed sensible defaults when widening or narrowing the period so the
    // generated expression immediately reflects the chosen cadence.
    switch (period) {
      case 'minute':
        updateVisual({ period, months: [], daysOfMonth: [], daysOfWeek: [], hours: [], minutes: [] });
        break;
      case 'hour':
        updateVisual({
          period,
          months: [],
          daysOfMonth: [],
          daysOfWeek: [],
          hours: [],
          minutes: visual.minutes.length > 0 ? visual.minutes : [0],
        });
        break;
      case 'day':
        updateVisual({
          period,
          months: [],
          daysOfMonth: [],
          daysOfWeek: [],
          hours: visual.hours.length > 0 ? visual.hours : [0],
          minutes: visual.minutes.length > 0 ? visual.minutes : [0],
        });
        break;
      case 'week':
        updateVisual({
          period,
          months: [],
          daysOfMonth: [],
          daysOfWeek: visual.daysOfWeek.length > 0 ? visual.daysOfWeek : [0],
          hours: visual.hours.length > 0 ? visual.hours : [0],
          minutes: visual.minutes.length > 0 ? visual.minutes : [0],
        });
        break;
      case 'month':
        updateVisual({
          period,
          months: [],
          daysOfMonth: visual.daysOfMonth.length > 0 ? visual.daysOfMonth : [1],
          daysOfWeek: [],
          hours: visual.hours.length > 0 ? visual.hours : [0],
          minutes: visual.minutes.length > 0 ? visual.minutes : [0],
        });
        break;
      case 'year':
        updateVisual({
          period,
          months: visual.months.length > 0 ? visual.months : [1],
          daysOfMonth: visual.daysOfMonth.length > 0 ? visual.daysOfMonth : [1],
          daysOfWeek: [],
          hours: visual.hours.length > 0 ? visual.hours : [0],
          minutes: visual.minutes.length > 0 ? visual.minutes : [0],
        });
        break;
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.value}
            size="small"
            type={value.trim() === preset.value ? 'primary' : 'default'}
            onClick={() => applyExternalExpression(preset.value)}
          >
            {preset.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-(--text-secondary)">Every</span>
        <Select
          aria-label="Period"
          className="min-w-[100px]"
          disabled={selectorsDisabled}
          value={visual.period}
          options={PERIOD_OPTIONS}
          onChange={(next) => handlePeriodChange(next as CronPeriod)}
        />

        {SHOW_MONTHS[visual.period] && (
          <>
            <span className="text-(--text-secondary)">in</span>
            <Select
              aria-label="Months"
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder="every month"
              className="min-w-[140px]"
              value={visual.months}
              options={MONTH_OPTIONS}
              onChange={(next) => updateVisual({ months: next as number[] })}
            />
          </>
        )}

        {SHOW_MONTH_DAYS[visual.period] && (
          <>
            <span className="text-(--text-secondary)">on</span>
            <Select
              aria-label="Days of month"
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder="every day"
              className="min-w-[120px]"
              value={visual.daysOfMonth}
              options={MONTH_DAY_OPTIONS}
              onChange={(next) => updateVisual({ daysOfMonth: next as number[] })}
            />
          </>
        )}

        {SHOW_WEEK_DAYS[visual.period] && (
          <>
            <span className="text-(--text-secondary)">{SHOW_MONTH_DAYS[visual.period] ? 'and' : 'on'}</span>
            <Select
              aria-label="Days of week"
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder="every weekday"
              className="min-w-[140px]"
              value={visual.daysOfWeek}
              options={WEEKDAY_OPTIONS}
              onChange={(next) => updateVisual({ daysOfWeek: next as number[] })}
            />
          </>
        )}

        {SHOW_HOURS[visual.period] && (
          <>
            <span className="text-(--text-secondary)">at</span>
            <Select
              aria-label="Hours"
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder="every hour"
              className="min-w-[110px]"
              value={visual.hours}
              options={HOUR_OPTIONS}
              onChange={(next) => updateVisual({ hours: next as number[] })}
            />
          </>
        )}

        {SHOW_MINUTES[visual.period] && (
          <>
            <span className="text-(--text-secondary)">{SHOW_HOURS[visual.period] ? ':' : 'at minute'}</span>
            <Select
              aria-label="Minutes"
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder="every minute"
              className="min-w-[110px]"
              value={visual.minutes}
              options={MINUTE_OPTIONS}
              onChange={(next) => updateVisual({ minutes: next as number[] })}
            />
          </>
        )}

        <Button size="small" onClick={() => applyExternalExpression('* * * * *')}>
          Reset
        </Button>
      </div>

      <Input
        aria-label="Cron Expression Editor"
        className="font-mono"
        value={value}
        status={hasError ? 'error' : ''}
        onChange={(e) => applyExternalExpression(e.target.value)}
        placeholder="* * * * *"
      />
    </div>
  );
};

export default CronEditor;
