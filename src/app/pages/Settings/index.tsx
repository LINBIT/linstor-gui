// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useEffect } from 'react';
import { logger } from '@app/utils/logger';
import { Tabs } from '@app/components/ui';
import type { TabsProps } from '@app/components/ui';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import PageBasic from '@app/components/PageBasic';
import { useSettings } from '@app/features/settings/useSettings';
import { useLinstorVersion, MIN_API_VERSION } from '@app/hooks';

import Gateway from './components/Gateway';
import Logo from './components/Logo';
import Dashboard from './components/Dashboard';
import ControllerAuth from './components/ControllerAuth';

const GeneralSettings = () => {
  const { t } = useTranslation(['common', 'settings']);
  const { state } = useLocation();
  const { refresh } = useSettings();
  const { isFetched: versionFetched, hasMinVersion } = useLinstorVersion();
  // Optimistically show the controller-auth tab while the version is still
  // loading; once known, hide it on controllers older than 1.28.0.
  const controllerAuthAvailable = !versionFetched || hasMinVersion(MIN_API_VERSION.AUTH_TOKENS);
  const onChange = (key: string) => {
    logger.debug(key);
  };

  const items: TabsProps['items'] = [
    {
      key: '1',
      label: t('settings:general'),
      children: <Logo />,
    },
    {
      key: '2',
      label: t('settings:gateway'),
      children: <Gateway />,
    },
    {
      key: '3',
      label: t('settings:grafana'),
      children: <Dashboard />,
    },
    ...(controllerAuthAvailable
      ? [
          {
            key: '4',
            label: t('settings:controller_auth'),
            children: <ControllerAuth />,
          },
        ]
      : []),
  ];

  useEffect(() => {
    // Check Settings from Linstor Key-Value-Store
    refresh();
  }, [refresh]);

  return (
    <PageBasic title={t('common:settings')}>
      {/* The gateway lists link here with { tab: 'gateway' } to open the Gateway tab. */}
      <Tabs
        defaultActiveKey={(state as { tab?: string } | null)?.tab === 'gateway' ? '2' : '1'}
        items={items}
        onChange={onChange}
      />
    </PageBasic>
  );
};

export default GeneralSettings;
