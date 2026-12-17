// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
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

const PERIOD_OPTIONS = [
  { labelKey: 'schedule:cron_yearly', value: 'year' },
  { labelKey: 'schedule:cron_monthly', value: 'month' },
  { labelKey: 'schedule:cron_weekly', value: 'week' },
  { labelKey: 'schedule:cron_daily', value: 'day' },
  { labelKey: 'schedule:cron_hourly', value: 'hour' },
  { labelKey: 'schedule:cron_every_minute', value: 'minute' },
] as const satisfies readonly { labelKey: string; value: CronPeriod }[];

/** Month names in the given language, as select options; the browser knows them. */
const monthOptions = (language: string) => {
  const format = new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, i) => ({ label: format.format(Date.UTC(2023, i, 1)), value: i + 1 }));
};

/** Weekday names in the given language, Sunday (0) first as in cron. */
const weekdayOptions = (language: string) => {
  const format = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' });
  // 1 January 2023 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => ({ label: format.format(Date.UTC(2023, 0, 1 + i)), value: i }));
};

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => ({
  label: String(i + 1),
  value: i + 1,
}));

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => ({
  label: String(i).padStart(2, '0'),
  value: i,
}));

const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => ({
  label: String(i).padStart(2, '0'),
  value: i,
}));

const PRESETS = [
  { labelKey: 'schedule:cron_preset_15_minutes', value: '*/15 * * * *' },
  { labelKey: 'schedule:cron_hourly', value: '0 * * * *' },
  { labelKey: 'schedule:cron_preset_daily', value: '0 0 * * *' },
  { labelKey: 'schedule:cron_preset_weekly', value: '0 0 * * 0' },
  { labelKey: 'schedule:cron_preset_monthly', value: '0 0 1 * *' },
] as const;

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

/** A selector with its label, kept together when the row wraps. */
const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center gap-2">
    <span className="text-(--text-secondary)">{label}</span>
    {children}
  </div>
);

const CronEditor: React.FC<CronEditorProps> = ({ value, onChange, hasError = false }) => {
  const { t, i18n } = useTranslation(['schedule']);
  const months = useMemo(() => monthOptions(i18n.language), [i18n.language]);
  const weekdays = useMemo(() => weekdayOptions(i18n.language), [i18n.language]);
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
            {t(preset.labelKey)}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Field label={t('schedule:cron_period')}>
          <Select
            aria-label={t('schedule:cron_period')}
            className="min-w-[100px]"
            disabled={selectorsDisabled}
            value={visual.period}
            options={PERIOD_OPTIONS.map(({ labelKey, value: period }) => ({ label: t(labelKey), value: period }))}
            onChange={(next) => handlePeriodChange(next as CronPeriod)}
          />
        </Field>

        {SHOW_MONTHS[visual.period] && (
          <Field label={t('schedule:cron_months')}>
            <Select
              aria-label={t('schedule:cron_months')}
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder={t('schedule:cron_every_month')}
              className="min-w-[140px]"
              value={visual.months}
              options={months}
              onChange={(next) => updateVisual({ months: next as number[] })}
            />
          </Field>
        )}

        {SHOW_MONTH_DAYS[visual.period] && (
          <Field label={t('schedule:cron_days_of_month')}>
            <Select
              aria-label={t('schedule:cron_days_of_month')}
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder={t('schedule:cron_every_day')}
              className="min-w-[120px]"
              value={visual.daysOfMonth}
              options={MONTH_DAY_OPTIONS}
              onChange={(next) => updateVisual({ daysOfMonth: next as number[] })}
            />
          </Field>
        )}

        {SHOW_WEEK_DAYS[visual.period] && (
          <Field label={t('schedule:cron_days_of_week')}>
            <Select
              aria-label={t('schedule:cron_days_of_week')}
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder={t('schedule:cron_every_weekday')}
              className="min-w-[220px]"
              value={visual.daysOfWeek}
              options={weekdays}
              onChange={(next) => updateVisual({ daysOfWeek: next as number[] })}
            />
          </Field>
        )}

        {SHOW_HOURS[visual.period] && (
          <Field label={t('schedule:cron_hours')}>
            <Select
              aria-label={t('schedule:cron_hours')}
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder={t('schedule:cron_every_hour')}
              className="min-w-[110px]"
              value={visual.hours}
              options={HOUR_OPTIONS}
              onChange={(next) => updateVisual({ hours: next as number[] })}
            />
          </Field>
        )}

        {SHOW_MINUTES[visual.period] && (
          <Field label={t('schedule:cron_minutes')}>
            <Select
              aria-label={t('schedule:cron_minutes')}
              mode="multiple"
              allowClear
              disabled={selectorsDisabled}
              maxTagCount="responsive"
              placeholder={t('schedule:cron_every_minute')}
              className="min-w-[110px]"
              value={visual.minutes}
              options={MINUTE_OPTIONS}
              onChange={(next) => updateVisual({ minutes: next as number[] })}
            />
          </Field>
        )}

        <Button size="small" onClick={() => applyExternalExpression('* * * * *')}>
          {t('schedule:cron_reset')}
        </Button>
      </div>

      <Input
        aria-label={t('schedule:cron_expression')}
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
