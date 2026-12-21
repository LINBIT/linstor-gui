// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import * as React from 'react';
import { HashRouter as Router } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ConfigProvider } from 'antd';
import type { Locale } from 'antd/es/locale';
import { StyleProvider } from '@ant-design/cssinjs';
import { defaultAntdLocale, loadAntdLocale } from '@app/components/ui/antdLocale';

import AppLayout from '@app/layouts/AppLayout';
import AppRoutes from '@app/routes/routes';
import { getAntdTheme } from '@app/const/antdTheme';
import { applyThemeTokens, getStoredThemeMode, initThemeMode } from '@app/const/themeTokens';
import { resolveAndStoreLinstorHost } from '@app/utils/resolveLinstorHost';
import { setControllerAuthRequired, setControllerAuthToken } from '@app/utils/controllerAuth';
import { useSpaceReportStatus } from '@app/hooks/useSpaceReportStatus';
import GrafanaPreconnect from '@app/components/GrafanaPreconnect';
import ControllerAuthGate from '@app/components/ControllerAuthGate';
import ErrorBoundary from '@app/components/ErrorBoundary';
import { SettingsProvider } from '@app/features/settings/SettingsProvider';
import { AuthProvider } from '@app/features/authentication/AuthProvider';

import { NavProvider } from './NavContext';
import { ThemeModeProvider, useThemeMode } from '@app/hooks';

import '@app/app.css';

const FORM_CONFIG = { scrollToFirstError: true } as const;

// message/notification/Modal.confirm render in a root of their own, outside
// the providers below, so they get the theme and the cascade layer here.
// holderRender wraps only what antd puts inside its own ConfigProvider: that
// provider's icon reset (`.anticon { color: inherit }`) still lands unlayered
// on the first static call and then beats any Tailwind colour on an icon. So
// icons are coloured through a wrapping element, never a class on the icon.
// ThemedApp keeps the theme in step with the mode.
ConfigProvider.config({
  theme: getAntdTheme(getStoredThemeMode()),
  holderRender: (children) => <StyleProvider layer>{children}</StyleProvider>,
});

// Emit the design tokens as CSS custom properties before anything renders
// (light on :root, dark on :root[data-theme="dark"]) and restore the
// persisted theme choice.
applyThemeTokens();
initThemeMode();

if (typeof window !== 'undefined') {
  const url = new URL(window.location.href);
  const host = url.searchParams.get('host');
  if (host) {
    // Use pathname as base for correct relative path support
    const resolvedHost = resolveAndStoreLinstorHost(host, window.location.origin + window.location.pathname);
    if (resolvedHost) {
      url.searchParams.delete('host');
      window.location.replace(url.pathname + url.search + url.hash);
    }
  }

  // Cross-origin controller-token handoff: enabling token auth switches the
  // endpoint to HTTPS (a different origin), and localStorage is origin-scoped,
  // so the token issued on the HTTP page is invisible there. The "Open HTTPS
  // Endpoint" button carries it in the hash fragment (#...?ctoken=) — which is
  // never sent to the server nor put in the Referer. Persist it for this origin,
  // then strip it so it doesn't linger in the address bar or history.
  const hash = window.location.hash;
  const queryStart = hash.indexOf('?');
  if (queryStart !== -1) {
    const hashParams = new URLSearchParams(hash.slice(queryStart + 1));
    const ctoken = hashParams.get('ctoken');
    if (ctoken) {
      setControllerAuthToken(ctoken);
      setControllerAuthRequired(true);
      hashParams.delete('ctoken');
      const rest = hashParams.toString();
      const cleanedHash = hash.slice(0, queryStart) + (rest ? `?${rest}` : '');
      window.history.replaceState(null, '', window.location.pathname + window.location.search + cleanedHash);
    }
  }
}

// Separate component so the antd theme and locale re-derive when mode or language flips.
const ThemedApp: React.FunctionComponent = () => {
  const { mode } = useThemeMode();
  const { i18n } = useTranslation();
  const [antdLocale, setAntdLocale] = React.useState<Locale>(defaultAntdLocale);

  React.useEffect(() => {
    ConfigProvider.config({ theme: getAntdTheme(mode) });
  }, [mode]);

  React.useEffect(() => {
    let active = true;
    const lng = i18n.language || 'en';
    document.documentElement.lang = lng;
    void loadAntdLocale(lng).then((loaded) => {
      if (active) {
        setAntdLocale(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, [i18n.language]);

  return (
    // antd's styles go into the `antd` cascade layer, which app.css orders
    // before Tailwind's utilities: a utility class then restyles an antd
    // component without !important.
    <StyleProvider layer>
      {/* A submit that fails validation on a field out of view would look
        like it did nothing: scroll to the first error. */}
      <ConfigProvider theme={getAntdTheme(mode)} locale={antdLocale} form={FORM_CONFIG}>
        <NavProvider>
          <ControllerAuthGate>
            {/* Inside the gate: the settings query must not go out before a
              controller token is known, or it would only collect a 401. */}
            <SettingsProvider>
              <AuthProvider>
                <GrafanaPreconnect />
                <AuthenticatedApp />
              </AuthProvider>
            </SettingsProvider>
          </ControllerAuthGate>
        </NavProvider>
      </ConfigProvider>
    </StyleProvider>
  );
};

const App: React.FunctionComponent = () => {
  return (
    <ErrorBoundary>
      <Router>
        <ThemeModeProvider>
          <ThemedApp />
        </ThemeModeProvider>
      </Router>
    </ErrorBoundary>
  );
};

const AuthenticatedApp: React.FunctionComponent = () => {
  const { isSpaceTrackingUnavailable, isCheckingStatus } = useSpaceReportStatus();

  return (
    <AppLayout isSpaceTrackingUnavailable={isSpaceTrackingUnavailable} isCheckingStatus={isCheckingStatus}>
      <AppRoutes />
    </AppLayout>
  );
};

export { App };
