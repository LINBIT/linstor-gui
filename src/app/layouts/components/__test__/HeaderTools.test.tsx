// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import HeaderTools from '../HeaderTools';
import { getControllerVersion, getControllerConfig } from '@app/features/node/api';
import { getPassphraseStatus } from '@app/features/settings/passphrase';
import { DEFAULT_ADMIN_USER_NAME } from '@app/const/settings';
import type { SettingsContextValue } from '@app/features/settings/useSettings';
import type { AuthContextValue } from '@app/features/authentication/useAuth';
import { makeAuth, makeSettings } from '@app/__test__/helpers';
import { isFocusFaulty } from '@app/features/resource/faultyFocus';

const hoisted = vi.hoisted(() => ({
  faulty: [] as unknown[],
  settings: undefined as SettingsContextValue | undefined,
  auth: undefined as AuthContextValue | undefined,
}));

vi.mock('@app/features/node/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/features/node/api')>()),
  getControllerVersion: vi.fn(),
  getControllerConfig: vi.fn(),
}));

vi.mock('@app/features/settings/passphrase', () => ({
  getPassphraseStatus: vi.fn(),
  createPassphrase: vi.fn(),
  enterPassPhrase: vi.fn(),
}));

vi.mock('@app/features/resource/hooks/useFaultyResources', () => ({
  useFaultyResources: () => ({ data: hoisted.faulty }),
}));

vi.mock('@app/features/authentication/components/ChangePassword/ChangePassword', () => ({
  ChangePassword: () => <span>Change password</span>,
}));

vi.mock('@app/features/settings/useSettings', async (orig) => ({
  ...(await orig()),
  useSettings: () => hoisted.settings,
}));

vi.mock('@app/features/authentication/useAuth', async (orig) => ({
  ...(await orig()),
  useAuth: () => hoisted.auth,
}));

const mockedVersion = vi.mocked(getControllerVersion);
const mockedConfig = vi.mocked(getControllerConfig);
const mockedPassphrase = vi.mocked(getPassphraseStatus);

type Props = React.ComponentProps<typeof HeaderTools>;

/** Where the header's links have taken the router, and whether they asked for the faulty list. */
const LocationProbe = () => {
  const location = useLocation();
  return (
    <output data-testid="location">{`${location.pathname}${isFocusFaulty(location.state) ? ' faulty' : ''}`}</output>
  );
};

const renderTools = (props: Partial<Props> = {}) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const onModeChange = vi.fn();
  const handleSupportClick = vi.fn();
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/inventory/nodes']}>
        <LocationProbe />
        <HeaderTools
          authInfo={{ username: 'bob' }}
          authenticationEnabled
          onModeChange={onModeChange}
          handleSupportClick={handleSupportClick}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, onModeChange, handleSupportClick };
};

const waitForVersion = () => waitFor(() => expect(mockedVersion).toHaveBeenCalled());

const openUserMenu = async () => {
  const trigger = screen.getByRole('button', { name: 'User' });
  fireEvent.click(trigger);
  return screen.findByRole('menu');
};

const passphraseRoot = (container: HTMLElement) => container.querySelector('.text-base');

// antd forwards the item `hidden` flag to the <li>, so hidden entries stay in the DOM.
const visibleItems = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole('menuitem')
    .filter((item) => !item.hidden)
    .map((item) => item.textContent?.trim() ?? '');

describe('HeaderTools', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    hoisted.faulty = [];
    hoisted.settings = makeSettings();
    hoisted.auth = makeAuth();
    mockedVersion.mockResolvedValue({ data: { rest_api_version: '1.30.0' } } as never);
    mockedConfig.mockResolvedValue({ data: {} } as never);
    mockedPassphrase.mockResolvedValue({ data: { status: 'locked' } } as never);
  });

  it('renders the connection status, passphrase, logs, language and about tools', async () => {
    const { container } = renderTools();
    await waitForVersion();

    await waitFor(() => expect(container.querySelector('.connect__status')).not.toBeNull());
    await waitFor(() => expect(passphraseRoot(container)).not.toBeNull());
    expect(screen.getByText('EN')).toBeInTheDocument();
    expect(await screen.findByTitle('LINSTOR GUI Info')).toBeInTheDocument();
    expect(screen.queryByText(/unsupported build/)).toBeNull();
    expect(screen.queryByText(/eval contract/)).toBeNull();
  });

  it('omits the passphrase prompt on controllers older than 1.25.0', async () => {
    mockedVersion.mockResolvedValue({ data: { rest_api_version: '1.20.0' } } as never);
    const { container } = renderTools();
    await waitForVersion();

    await screen.findByTitle('LINSTOR GUI Info');
    expect(passphraseRoot(container)).toBeNull();
  });

  it('strips the logs, language, about and user tools in VSAN mode', async () => {
    renderTools({ vsanModeFromSetting: true, VSANAvailable: true });
    await waitForVersion();

    expect(screen.queryByText('EN')).toBeNull();
    expect(screen.queryByTitle('LINSTOR GUI Info')).toBeNull();
    const menu = await openUserMenu();
    expect(visibleItems(menu)).toContain('Switch to advanced mode');
  });

  it('shows the unofficial build banner with a link to support', async () => {
    const { handleSupportClick } = renderTools({ isNotOfficialBuild: true });
    await waitForVersion();

    expect(screen.getByText('Attention! You are using an unsupported build.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'For Official Builds' }));
    expect(handleSupportClick).toHaveBeenCalledTimes(1);
  });

  it('warns about an expired eval contract with a re-register link', async () => {
    renderTools({ vsanModeFromSetting: true, VSANEvalMode: true });
    await waitForVersion();

    expect(screen.getByText(/eval contract has expired/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 're-register' })).toHaveAttribute(
      'href',
      `https://${window.location.hostname}/register.html`,
    );
  });

  it('takes you to the faulty resources on the dashboard when there are some', async () => {
    hoisted.faulty = [{ name: 'r1' }];
    renderTools();
    await waitForVersion();

    const link = screen.getByRole('link', { name: 'Has faulty resources' });
    expect(link).toHaveAttribute('href', '/');
    fireEvent.mouseEnter(link);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Has faulty resources');

    fireEvent.click(link);
    expect(screen.getByTestId('location')).toHaveTextContent('/ faulty');
  });

  it('takes you to the HCI dashboard in HCI mode', async () => {
    hoisted.faulty = [{ name: 'r1' }];
    renderTools({ hciModeFromSetting: true });
    await waitForVersion();

    const link = screen.getByRole('link', { name: 'Has faulty resources' });
    expect(link).toHaveAttribute('href', '/hci/dashboard');
    fireEvent.click(link);
    expect(screen.getByTestId('location')).toHaveTextContent('/hci/dashboard faulty');
  });

  it('only warns in VSAN mode, whose dashboard has no list of faulty resources', async () => {
    hoisted.faulty = [{ name: 'r1' }];
    renderTools({ vsanModeFromSetting: true });
    await waitForVersion();

    expect(screen.getByRole('img', { name: 'Has faulty resources' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Has faulty resources' })).toBeNull();
  });

  it('shows no faulty-resource icon when every resource is healthy', async () => {
    renderTools();
    await waitForVersion();

    expect(screen.queryByLabelText('Has faulty resources')).toBeNull();
  });

  it('opens the user menu on click only, so a click after hovering does not close it', async () => {
    renderTools();
    await waitForVersion();

    const trigger = screen.getByRole('button', { name: 'User' });
    fireEvent.mouseEnter(trigger);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(trigger);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  it('lists the user, change password and logout in the user menu', async () => {
    renderTools();
    await waitForVersion();

    const menu = await openUserMenu();
    expect(visibleItems(menu)).toEqual(['User: bob', 'Change password', 'Logout']);

    fireEvent.click(screen.getByText('Logout'));
    expect(hoisted.auth!.logout).toHaveBeenCalledTimes(1);
  });

  it('falls back to the default admin name and drops auth-only items when authentication is off', async () => {
    renderTools({ authInfo: { username: '' }, authenticationEnabled: false });
    await waitForVersion();

    const menu = await openUserMenu();
    expect(visibleItems(menu)).toEqual([`User: ${DEFAULT_ADMIN_USER_NAME}`]);
  });

  it('hides the user menu without authentication in normal mode and in HCI mode', async () => {
    const { unmount } = renderTools({ normalWithoutAuth: true });
    await waitForVersion();
    expect(screen.queryByRole('button', { name: 'User' })).toBeNull();
    unmount();

    renderTools({ hciModeFromSetting: true });
    await waitForVersion();
    expect(screen.queryByRole('button', { name: 'User' })).toBeNull();
  });

  it('switches between the normal and the VSAN mode from the user menu', async () => {
    const { onModeChange, unmount } = renderTools({ VSANAvailable: true });
    await waitForVersion();

    await openUserMenu();
    fireEvent.click(screen.getByText('Leave advanced mode'));
    expect(onModeChange).toHaveBeenCalledWith('VSAN');
    unmount();

    const vsan = renderTools({ VSANAvailable: true, vsanModeFromSetting: true });
    await waitForVersion();
    await openUserMenu();
    fireEvent.click(screen.getByText('Switch to advanced mode'));
    expect(vsan.onModeChange).toHaveBeenCalledWith('NORMAL');
  });
});
