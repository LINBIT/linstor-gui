// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { lazy, Suspense, useMemo } from 'react';
import { Spin } from '@app/components/ui';
import { useTranslation } from 'react-i18next';
import { Routes, Route, useLocation } from 'react-router-dom';

import ErrorBoundary from '@app/components/ErrorBoundary';
import { NotFound } from '@app/pages/NotFound/NotFound';
import { useDocumentTitle } from '@app/hooks';
import { UIMode } from '@app/features/settings/types';
import { useSettings } from '@app/features/settings/useSettings';

import { flattenedRoutes, adminRoutes, IAppRoute } from './route-config';
import vsan from './vsan';
import hci from './hci';

const ConfigEditor = lazy(() => import('@app/pages/HA/ConfigEditor'));

// Component to handle setting document title and rendering the component
const RouteWithTitleUpdates = ({ component: Component, title, ...rest }: IAppRoute) => {
  useDocumentTitle(title);
  const location = useLocation();
  // Pages are lazy chunks; the layout stays put while one is fetched or recovers.
  return (
    <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>
      <Suspense fallback={<Spin className="flex justify-center py-16 w-full" />}>
        <Component {...rest} />
      </Suspense>
    </ErrorBoundary>
  );
};

const AppRoutes = (): React.ReactElement => {
  const location = useLocation();
  const { t } = useTranslation();

  const { KVS, mode, isAdmin, grafanaConfig } = useSettings();
  const vsanModeFromSettings = mode === UIMode.VSAN;
  const hciModeFromSettings = mode === UIMode.HCI;

  const displayedRoutes = useMemo(() => {
    const gatewayEnabled = KVS?.gatewayEnabled;
    // Use grafanaConfig to determine if dashboard is enabled
    const dashboardEnabled = !!grafanaConfig?.baseUrl;

    const initialOpenFromVSAN = location.pathname === '/vsan/dashboard' && location.search === '?vsan=true';
    const initialOpenFromHCI = location.pathname === '/hci/dashboard' && location.search === '?hci=true';

    const VSAN_MODE = vsanModeFromSettings || initialOpenFromVSAN;
    const HCI_MODE = hciModeFromSettings || initialOpenFromHCI;

    if (VSAN_MODE) {
      return vsan;
    }
    if (HCI_MODE) {
      return hci;
    }

    let filteredRoutes = [...flattenedRoutes];
    if (!gatewayEnabled) {
      filteredRoutes = filteredRoutes.filter((route) => !route.path.startsWith('/gateway'));
    }

    if (!dashboardEnabled) {
      filteredRoutes = filteredRoutes.filter((route) => {
        return route.path !== '/grafana' && !route.path.startsWith('/stats/');
      });
    }

    if (KVS?.authenticationEnabled && !isAdmin) {
      filteredRoutes = filteredRoutes.filter((route) => {
        return !adminRoutes.includes(route.path);
      });
    }

    return filteredRoutes;
  }, [
    location.pathname,
    location.search,
    vsanModeFromSettings,
    hciModeFromSettings,
    isAdmin,
    KVS?.authenticationEnabled,
    KVS?.gatewayEnabled,
    grafanaConfig?.baseUrl,
  ]);

  return (
    <Routes>
      {displayedRoutes.map(({ path, component: Component, title, isAsync }) => (
        <Route
          key={path}
          path={path}
          element={<RouteWithTitleUpdates component={Component} path={path} title={title} isAsync={isAsync} />}
        />
      ))}
      <Route
        path="/reactor/create"
        element={
          <RouteWithTitleUpdates
            component={ConfigEditor}
            path="/reactor/create"
            title={t('common:linstor_reactor_create')}
          />
        }
      />
      <Route
        path="/reactor/edit/:resourceName"
        element={
          <RouteWithTitleUpdates
            component={ConfigEditor}
            path="/reactor/edit/:resourceName"
            title={t('common:linstor_reactor_edit')}
          />
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default AppRoutes;
