// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { afterEach, describe, expect, it } from 'vitest';
import dayjs from 'dayjs';

import { defaultAntdLocale, loadAntdLocale } from '../antdLocale';

describe('loadAntdLocale', () => {
  afterEach(() => {
    dayjs.locale('en');
  });

  it('returns English and sets dayjs to en for English or unknown languages', async () => {
    expect(await loadAntdLocale('en')).toBe(defaultAntdLocale);
    expect(dayjs.locale()).toBe('en');

    expect(await loadAntdLocale('ru')).toBe(defaultAntdLocale);
    expect(dayjs.locale()).toBe('en');
  });

  it.each([
    ['de', 'de', 'de'],
    ['zh', 'zh-cn', 'zh-cn'],
    ['ja', 'ja', 'ja'],
    ['tr', 'tr', 'tr'],
    ['es', 'es', 'es'],
    ['fr', 'fr', 'fr'],
  ])('loads Ant Design and dayjs locales for %s', async (lng, antdCode, dayjsCode) => {
    const loaded = await loadAntdLocale(lng);
    expect(loaded.locale).toBe(antdCode);
    expect(dayjs.locale()).toBe(dayjsCode);
  });
});
