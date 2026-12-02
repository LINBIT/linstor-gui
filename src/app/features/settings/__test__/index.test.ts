// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect } from 'vitest';

import * as settings from '..';
import { SettingsAPI } from '../SettingsAPI';
import settingAPI from '../SettingsAPI';
import { EnterPassphrase } from '../components/EnterPassphrase';
import { UIMode } from '../types';

describe('settings feature barrel', () => {
  it('re-exports the settings API class, its shared instance and the passphrase dialog', () => {
    expect(settings.SettingsAPI).toBe(SettingsAPI);
    expect(settings.settingAPI).toBe(settingAPI);
    expect(settings.settingAPI).toBeInstanceOf(SettingsAPI);
    expect(settings.EnterPassphrase).toBe(EnterPassphrase);
  });

  it('re-exports the runtime values of its types module', () => {
    expect(settings.UIMode).toBe(UIMode);
  });
});
