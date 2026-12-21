// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';

import { captureRenderError } from '@app/testing/console';
import { UIMode } from '@app/features/settings/types';

let shouldCrashDashboard = false;

vi.mock('@app/features/settings/useSettings', () => ({
  useSettings: () => ({
    KVS: { gatewayEnabled: false, authenticationEnabled: false },
    mode: UIMode.NORMAL,
    isAdmin: true,
    grafanaConfig: undefined,
  }),
}));

vi.mock('../route-config', () => {
  const Dashboard = () => {
    if (shouldCrashDashboard) {
      throw new Error('dashboard exploded');
    }
    return <div>Dashboard OK</div>;
  };
  const Nodes = () => <div>Nodes OK</div>;
  const Gateway = () => <div>Gateway OK</div>;
  const routes = [
    { path: '/', component: Dashboard, title: 'Dashboard' },
    { path: '/inventory/nodes', component: Nodes, title: 'Nodes' },
    { path: '/gateway/nfs', component: Gateway, title: 'Gateway' },
  ];
  return {
    flattenedRoutes: routes,
    adminRoutes: [],
  };
});

import AppRoutes from '../routes';

describe('AppRoutes', () => {
  it('filters disabled gateway routes without an extra effect pass', () => {
    shouldCrashDashboard = false;
    render(
      <MemoryRouter initialEntries={['/gateway/nfs']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Gateway OK')).not.toBeInTheDocument();
  });

  it('isolates a crashing route inside ErrorBoundary and recovers on navigation', () => {
    captureRenderError();
    shouldCrashDashboard = true;

    render(
      <MemoryRouter initialEntries={['/']}>
        <nav>
          <Link to="/inventory/nodes">Go to Nodes</Link>
        </nav>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('dashboard exploded')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Go to Nodes' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Nodes OK')).toBeInTheDocument();
  });
});
