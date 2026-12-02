// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { NavProvider } from '@app/NavContext';

import type { GrafanaConfig } from '@app/features/settings/types';

const settings = vi.hoisted(() => ({ grafanaConfig: null as GrafanaConfig | null }));
vi.mock('@app/features/settings/useSettings', () => ({
  useSettings: () => ({ grafanaConfig: settings.grafanaConfig }),
}));

const preload = vi.hoisted(() => vi.fn());
vi.mock('@app/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/hooks')>()),
  usePreloadIframes: preload,
  useThemeMode: () => ({ mode: 'light' }),
}));

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

import GrafanaStats from '..';

const config = (over: Partial<GrafanaConfig> = {}): GrafanaConfig => ({
  enable: true,
  baseUrl: 'https://grafana.example',
  dashboardUid: 'rYdddlPWk',
  panelIds: { cpu: 77, memory: 78 },
  ...over,
});

const renderAt = (path: string) =>
  render(
    <NavProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/stats/:nodeName" element={<GrafanaStats />} />
          <Route path="/stats/:nodeName/:resourceName" element={<GrafanaStats />} />
        </Routes>
      </MemoryRouter>
    </NavProvider>,
  );

const frame = (title: string) => new URL((screen.getByTitle(title) as HTMLIFrameElement).src);

describe('GrafanaStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settings.grafanaConfig = config();
  });

  it('says Grafana is not enabled and leads back to the resources', () => {
    settings.grafanaConfig = config({ enable: false });
    renderAt('/stats/gui01');

    expect(screen.getByText('Grafana Dashboard is not enabled. Please configure it in Settings.')).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    expect(preload).toHaveBeenLastCalledWith([], { prefetch: false });

    fireEvent.click(screen.getByRole('button', { name: 'Back to Resources' }));
    expect(navigate).toHaveBeenCalledWith('/storage-configuration/resource-overview');
  });

  it('treats a missing Grafana configuration as not enabled', () => {
    settings.grafanaConfig = null;
    renderAt('/stats/gui01');

    expect(screen.getByText('Grafana Dashboard is not enabled. Please configure it in Settings.')).toBeInTheDocument();
  });

  it("shows the node's CPU and memory panels from the node dashboard", () => {
    renderAt('/stats/gui01');

    expect(screen.getByText('Dashboard for gui01')).toBeInTheDocument();
    for (const [title, panel] of [
      ['CPU Basic for gui01', '77'],
      ['Memory Basic for gui01', '78'],
    ]) {
      const url = frame(title);
      expect(url.origin + url.pathname).toBe('https://grafana.example/d-solo/rYdddlPWk/_');
      expect(url.searchParams.get('panelId')).toBe(panel);
      expect(url.searchParams.get('viewPanel')).toBe(`panel-${panel}`);
      expect(url.searchParams.get('var-nodename')).toBe('gui01');
      expect(url.searchParams.get('from')).toBe('now-1h');
      expect(url.searchParams.get('theme')).toBe('light');
    }
    // Both panels are preconnected; the DRBD ones are off.
    expect(preload).toHaveBeenLastCalledWith(
      [expect.stringContaining('panelId=77'), expect.stringContaining('panelId=78')],
      {
        prefetch: false,
      },
    );
  });

  it('uses the configured panel ids', () => {
    settings.grafanaConfig = config({ panelIds: { cpu: 5, memory: 6 } });
    renderAt('/stats/gui01');

    expect(frame('CPU Basic for gui01').searchParams.get('panelId')).toBe('5');
    expect(frame('Memory Basic for gui01').searchParams.get('panelId')).toBe('6');
  });

  it('shows a placeholder instead of a panel when the dashboard address is incomplete', () => {
    settings.grafanaConfig = config({ dashboardUid: '' });
    renderAt('/stats/gui01');

    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getAllByText('DRBD Dashboard not configured or disabled')).toHaveLength(2);
  });

  it('points to Settings while the DRBD Reactor dashboard is off', () => {
    renderAt('/stats/gui01');

    expect(screen.getByText('You can enable DRBD Reactor dashboard in Settings page')).toBeInTheDocument();
    expect(screen.queryByTitle(/DRBD Write Rate/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Go to Settings' }));
    expect(navigate).toHaveBeenCalledWith('/settings');
  });

  it("shows the resource's DRBD write and read rates from the DRBD dashboard", () => {
    settings.grafanaConfig = config({ drbdEnable: true, drbdUrl: 'https://drbd.example:3000/d/f_tZtVlMa/drbd-stats' });
    renderAt('/stats/gui01/pvc-1');

    expect(screen.getByText('Dashboard for gui01 - pvc-1')).toBeInTheDocument();
    expect(screen.queryByText('You can enable DRBD Reactor dashboard in Settings page')).toBeNull();
    for (const [title, panel] of [
      ['DRBD Write Rate Dashboard for gui01', '28'],
      ['DRBD Read Rate Dashboard for gui01', '29'],
    ]) {
      const url = frame(title);
      // Base, uid and slug come from the configured dashboard address.
      expect(url.origin + url.pathname).toBe('https://drbd.example:3000/d-solo/f_tZtVlMa/drbd-stats');
      expect(url.searchParams.get('panelId')).toBe(panel);
      expect(url.searchParams.get('var-resource')).toBe('pvc-1');
      expect(url.searchParams.get('var-instance')).toBe('$__all');
    }
  });

  it('takes the resource from the query string, and all resources without one', () => {
    settings.grafanaConfig = config({ drbdEnable: true, drbdUrl: 'https://drbd.example/d/f_tZtVlMa/drbd' });
    const { unmount } = renderAt('/stats/gui01?resource=pvc-2');
    expect(frame('DRBD Write Rate Dashboard for gui01').searchParams.get('var-resource')).toBe('pvc-2');
    unmount();

    renderAt('/stats/gui01');
    expect(frame('DRBD Write Rate Dashboard for gui01').searchParams.get('var-resource')).toBe('$__all');
  });

  it('falls back to the configured DRBD dashboard uid when the address has none', () => {
    settings.grafanaConfig = config({
      drbdEnable: true,
      drbdUrl: 'https://drbd.example/',
      drbdUid: 'abc123',
      drbdWriteRatePanelId: 40,
    });
    renderAt('/stats/gui01');

    const url = frame('DRBD Write Rate Dashboard for gui01');
    expect(url.origin + url.pathname).toBe('https://drbd.example/d-solo/abc123/drbd');
    expect(url.searchParams.get('panelId')).toBe('40');
  });

  it('shows placeholders for the DRBD panels when the DRBD dashboard has no address', () => {
    settings.grafanaConfig = config({ drbdEnable: true, drbdUrl: '' });
    renderAt('/stats/gui01');

    expect(screen.getAllByText('DRBD Dashboard not configured or disabled')).toHaveLength(2);
    expect(screen.getByTitle('CPU Basic for gui01')).toBeInTheDocument();
  });

  it('reloads every panel for the chosen time range', async () => {
    settings.grafanaConfig = config({ drbdEnable: true, drbdUrl: 'https://drbd.example/d/f_tZtVlMa/drbd' });
    renderAt('/stats/gui01');

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('Last 24 hours'));

    for (const title of ['CPU Basic for gui01', 'Memory Basic for gui01', 'DRBD Write Rate Dashboard for gui01']) {
      expect(frame(title).searchParams.get('from')).toBe('now-24h');
    }
  });
});
