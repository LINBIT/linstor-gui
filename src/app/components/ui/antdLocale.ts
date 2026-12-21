// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import type { Locale } from 'antd/es/locale';
// The ES module: antd/locale/* are CommonJS shims whose default import, once
// bundled, is the module object rather than the locale (Table then has none).
import enUS from 'antd/es/locale/en_US';
import dayjs from 'dayjs';

export const defaultAntdLocale: Locale = enUS;

interface LocaleLoader {
  antd: () => Promise<{ default: Locale }>;
  dayjs: () => Promise<unknown>;
  dayjsName: string;
}

const localeLoaders: Record<string, LocaleLoader> = {
  de: {
    antd: () => import('antd/es/locale/de_DE'),
    dayjs: () => import('dayjs/locale/de'),
    dayjsName: 'de',
  },
  zh: {
    antd: () => import('antd/es/locale/zh_CN'),
    dayjs: () => import('dayjs/locale/zh-cn'),
    dayjsName: 'zh-cn',
  },
  ja: {
    antd: () => import('antd/es/locale/ja_JP'),
    dayjs: () => import('dayjs/locale/ja'),
    dayjsName: 'ja',
  },
  tr: {
    antd: () => import('antd/es/locale/tr_TR'),
    dayjs: () => import('dayjs/locale/tr'),
    dayjsName: 'tr',
  },
  es: {
    antd: () => import('antd/es/locale/es_ES'),
    dayjs: () => import('dayjs/locale/es'),
    dayjsName: 'es',
  },
  fr: {
    antd: () => import('antd/es/locale/fr_FR'),
    dayjs: () => import('dayjs/locale/fr'),
    dayjsName: 'fr',
  },
};

/** Lazily loads the Ant Design and dayjs locales matching an i18next language code. */
export async function loadAntdLocale(lng: string): Promise<Locale> {
  const loader = localeLoaders[lng];
  if (!loader) {
    dayjs.locale('en');
    return enUS;
  }
  const [antdModule] = await Promise.all([loader.antd(), loader.dayjs()]);
  dayjs.locale(loader.dayjsName);
  return antdModule.default;
}
