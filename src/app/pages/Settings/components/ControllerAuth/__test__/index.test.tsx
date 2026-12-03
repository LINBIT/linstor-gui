// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import ControllerAuth from '..';

const mockGet = vi.fn();
const mockPost = vi.fn();
const successMessage = vi.fn();
const errorMessage = vi.fn();
const warningMessage = vi.fn();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { url?: string }) => (params?.url ? `${key} ${params.url}` : key),
  }),
}));

vi.mock('@app/features/requests', async (importOriginal) => ({
  unwrap: (await importOriginal<typeof import('@app/features/requests')>()).unwrap,
  get: (...args: unknown[]) => mockGet(...args),
  post: (...args: unknown[]) => mockPost(...args),
}));

vi.mock('antd', async () => {
  const actual = await vi.importActual<typeof import('antd')>('antd');

  return {
    ...actual,
    message: {
      success: (...args: unknown[]) => successMessage(...args),
      error: (...args: unknown[]) => errorMessage(...args),
      warning: (...args: unknown[]) => warningMessage(...args),
    },
  };
});

describe('Settings ControllerAuth tab', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('LINSTOR_HOST', 'http://192.168.1.200:3370');
    mockGet.mockReset();
    // Replies queued with mockResolvedValueOnce go to the properties probe,
    // which is asked first; the controller config answers with its default port.
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({ data: path === '/v1/controller/config' ? { https: { enabled: false, port: 3371 } } : {} }),
    );
    mockPost.mockReset();
    successMessage.mockReset();
    errorMessage.mockReset();
    warningMessage.mockReset();
  });

  it('shows only the initialize action and HTTPS switch warning', async () => {
    // The mount probe of the controller properties settles inside act.
    await act(async () => {
      render(<ControllerAuth />);
    });

    expect(screen.getByRole('button', { name: 'settings:controller_auth_initialize' })).toBeInTheDocument();
    // Modify Access Token only shows once token auth is initialized.
    expect(screen.queryByRole('button', { name: 'settings:controller_auth_enter_token' })).not.toBeInTheDocument();
    expect(screen.queryByText('settings:controller_auth_description')).not.toBeInTheDocument();
    expect(screen.getByText('settings:controller_auth_https_switch_title')).toBeInTheDocument();
    expect(screen.getByText('settings:controller_auth_storage_title')).toBeInTheDocument();
    expect(screen.getByText(/https:\/\/192.168.1.200:3371/)).toBeInTheDocument();
    expect(screen.queryByText('settings:controller_auth_save')).not.toBeInTheDocument();
    expect(screen.queryByText('settings:controller_auth_clear')).not.toBeInTheDocument();
  });

  it('initializes token auth and stores the returned token', async () => {
    // Mount probe: token auth not yet enabled.
    mockGet.mockResolvedValueOnce({ data: {} });
    mockPost.mockResolvedValueOnce({
      data: [{ obj_refs: { token: 'init-token' } }],
    });

    render(<ControllerAuth />);

    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));

    await waitFor(() => {
      expect(successMessage).toHaveBeenCalled();
    });

    expect(mockPost).toHaveBeenCalledWith('/v1/controller/auth/initialize-token-auth', {
      body: { only_satellites: false, description: 'linstor-gui', no_https: false },
    });
    expect(mockGet).toHaveBeenCalledWith('/v1/controller/properties');
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBe('init-token');
    expect(screen.getByText('settings:controller_auth_initialized_title')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('init-token');
    // After initialization the pre-init HTTPS banner is hidden, so the URL only
    // appears once (in the modal) instead of being duplicated.
    expect(screen.getAllByText(/https:\/\/192.168.1.200:3371/)).toHaveLength(1);
  });

  it('hides the initialize button when token auth is already enabled on mount', async () => {
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });

    render(<ControllerAuth />);

    await waitFor(() => {
      expect(screen.getByText('settings:controller_auth_already_initialized')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'settings:controller_auth_initialize' })).not.toBeInTheDocument();
    // What initialising would do is no longer relevant.
    expect(screen.queryByText('settings:controller_auth_storage_title')).not.toBeInTheDocument();
    expect(screen.queryByText('settings:controller_auth_https_switch_title')).not.toBeInTheDocument();
    // Manual token entry remains available.
    expect(screen.getByRole('button', { name: 'settings:controller_auth_enter_token' })).toBeInTheDocument();
  });

  it('disables token auth via the controller property and clears local auth state', async () => {
    window.localStorage.setItem('LINSTOR_CONTROLLER_AUTH_TOKEN', 'existing-token');
    window.localStorage.setItem('LINSTOR_CONTROLLER_AUTH_REQUIRED', 'true');
    // Mount probe: token auth is enabled.
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });
    mockPost.mockResolvedValueOnce({ data: [] });

    render(<ControllerAuth />);

    // The disable action only appears once we know auth is enabled.
    const trigger = await screen.findByRole('button', { name: 'settings:controller_auth_disable' });
    fireEvent.click(trigger);

    // Popconfirm opens a second button with the same label; confirm on it.
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'settings:controller_auth_disable' }).length).toBeGreaterThan(1);
    });
    const buttons = screen.getAllByRole('button', { name: 'settings:controller_auth_disable' });
    fireEvent.click(buttons[buttons.length - 1]);

    await waitFor(() => {
      expect(successMessage).toHaveBeenCalledWith('settings:controller_auth_disabled');
    });

    expect(mockPost).toHaveBeenCalledWith('/v1/controller/properties', {
      body: { delete_props: ['Auth/TokenAuthenticationEnabled'] },
    });
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBeNull();
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_REQUIRED')).toBeNull();
    // Disabling flips the UI back to offering initialization.
    expect(screen.getByRole('button', { name: 'settings:controller_auth_initialize' })).toBeInTheDocument();
  });

  it('handles already enabled token auth without requiring a returned token', async () => {
    mockPost.mockResolvedValueOnce({
      data: [{ message: 'Token authentication is already enabled' }],
    });

    render(<ControllerAuth />);

    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));

    await waitFor(() => {
      expect(successMessage).not.toHaveBeenCalled();
      expect(warningMessage).toHaveBeenCalledWith('settings:controller_auth_already_enabled');
      expect(errorMessage).not.toHaveBeenCalled();
      expect(screen.getByText('settings:controller_auth_already_enabled_notice')).toBeInTheDocument();
    });

    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_REQUIRED')).toBe('true');
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBeNull();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('stores a manually entered controller token', async () => {
    // Modify Access Token only appears once token auth is enabled.
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });
    render(<ControllerAuth />);

    fireEvent.click(await screen.findByRole('button', { name: 'settings:controller_auth_enter_token' }));
    // A token, not a password: nothing for the browser to fill in or save.
    expect(screen.getByPlaceholderText('settings:controller_auth_token_placeholder')).toHaveAttribute(
      'autocomplete',
      'off',
    );
    fireEvent.change(screen.getByPlaceholderText('settings:controller_auth_token_placeholder'), {
      target: { value: 'manual-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_save' }));

    await waitFor(() => {
      expect(successMessage).toHaveBeenCalledWith('settings:controller_auth_token_saved');
    });

    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_REQUIRED')).toBe('true');
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBe('manual-token');
  });

  it('rejects an empty manually entered controller token', async () => {
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });
    render(<ControllerAuth />);

    fireEvent.click(await screen.findByRole('button', { name: 'settings:controller_auth_enter_token' }));
    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_save' }));

    await waitFor(() => {
      expect(errorMessage).toHaveBeenCalledWith('settings:controller_auth_token_required');
    });

    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBeNull();
  });

  it('discards a token entered and then cancelled', async () => {
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });
    render(<ControllerAuth />);

    const open = await screen.findByRole('button', { name: 'settings:controller_auth_enter_token' });
    fireEvent.click(open);
    fireEvent.change(screen.getByPlaceholderText('settings:controller_auth_token_placeholder'), {
      target: { value: 'discarded-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'common:cancel' }));

    await waitFor(() => {
      expect((document.querySelector('.ant-modal-wrap') as HTMLElement).style.display).toBe('none');
    });
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBeNull();

    // Reopening must not offer the discarded token back.
    fireEvent.click(open);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('settings:controller_auth_token_placeholder')).toHaveValue('');
    });
  });

  it('reports a failed initialization and keeps offering it', async () => {
    mockGet.mockResolvedValueOnce({ data: {} });
    mockPost.mockRejectedValueOnce(new Error('controller unreachable'));

    render(<ControllerAuth />);
    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));

    await waitFor(() => expect(errorMessage).toHaveBeenCalledWith('controller unreachable'));
    // A loading antd button stays enabled, so "offering it again" means the
    // spinner is gone. Looked up inside waitFor: while it spins, the loading
    // icon is part of the button's accessible name.
    await waitFor(() => {
      const initialize = screen.getByRole('button', { name: 'settings:controller_auth_initialize' });
      expect(initialize).not.toHaveClass('ant-btn-loading');
      expect(initialize).toBeEnabled();
    });
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBeNull();
  });

  it('reports a failed disable and leaves the local token alone', async () => {
    window.localStorage.setItem('LINSTOR_CONTROLLER_AUTH_TOKEN', 'existing-token');
    mockGet.mockResolvedValueOnce({ data: { 'Auth/TokenAuthenticationEnabled': 'true' } });
    mockPost.mockRejectedValueOnce(new Error('property is read-only'));

    render(<ControllerAuth />);
    fireEvent.click(await screen.findByRole('button', { name: 'settings:controller_auth_disable' }));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'settings:controller_auth_disable' }).length).toBeGreaterThan(1);
    });
    const buttons = screen.getAllByRole('button', { name: 'settings:controller_auth_disable' });
    fireEvent.click(buttons[buttons.length - 1]);

    await waitFor(() => expect(errorMessage).toHaveBeenCalledWith('property is read-only'));
    expect(window.localStorage.getItem('LINSTOR_CONTROLLER_AUTH_TOKEN')).toBe('existing-token');
    expect(screen.getByText('settings:controller_auth_already_initialized')).toBeInTheDocument();
  });

  it('falls back to offering initialization when the properties probe fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('404'));

    render(<ControllerAuth />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'settings:controller_auth_initialize' })).toBeInTheDocument();
    });
    expect(screen.queryByText('settings:controller_auth_already_initialized')).not.toBeInTheDocument();
  });

  it('hands the fresh token to the HTTPS origin through the URL', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      assign,
    } as unknown as Location);

    mockGet.mockResolvedValueOnce({ data: {} });
    mockPost.mockResolvedValueOnce({ data: [{ obj_refs: { token: 'init-token' } }] });

    render(<ControllerAuth />);
    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));
    await waitFor(() => expect(successMessage).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_open_https' }));

    // localStorage is origin-scoped, so the token travels in the query string.
    expect(assign).toHaveBeenCalledWith('https://192.168.1.200:3371/ui/#/?ctoken=init-token');
  });

  it('stays on the HTTP page when asked to', async () => {
    mockGet.mockResolvedValueOnce({ data: {} });
    mockPost.mockResolvedValueOnce({ data: [{ obj_refs: { token: 'init-token' } }] });

    render(<ControllerAuth />);
    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));
    await waitFor(() => expect(successMessage).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_stay_here' }));

    // A closed antd modal stays in the DOM, hidden.
    await waitFor(() => {
      expect((document.querySelector('.ant-modal-wrap') as HTMLElement).style.display).toBe('none');
    });
  });

  describe('the HTTPS port the controller is configured with', () => {
    const configuredPort = (port: number) =>
      mockGet.mockImplementation((path: string) =>
        Promise.resolve({ data: path === '/v1/controller/config' ? { https: { enabled: false, port } } : {} }),
      );

    it('is the one the warning names before initializing', async () => {
      configuredPort(8443);
      render(<ControllerAuth />);

      expect(await screen.findByText(/https:\/\/192.168.1.200:8443\/ui/)).toBeInTheDocument();
      expect(screen.queryByText(/:3371/)).toBeNull();
    });

    it('is the one the fresh token is handed to', async () => {
      const assign = vi.fn();
      vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as unknown as Location);
      configuredPort(8443);
      mockPost.mockResolvedValueOnce({ data: [{ obj_refs: { token: 'init-token' } }] });

      render(<ControllerAuth />);
      await screen.findByText(/:8443\/ui/);
      fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));
      await waitFor(() => expect(successMessage).toHaveBeenCalled());
      fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_open_https' }));

      expect(assign).toHaveBeenCalledWith('https://192.168.1.200:8443/ui/#/?ctoken=init-token');
    });

    it('is asked for before initializing when it was not known yet', async () => {
      let answerConfig: (v: unknown) => void = () => undefined;
      mockGet.mockImplementation((path: string) =>
        path === '/v1/controller/config'
          ? new Promise((resolve) => (answerConfig = resolve))
          : Promise.resolve({ data: {} }),
      );
      mockPost.mockResolvedValueOnce({ data: [{ obj_refs: { token: 'init-token' } }] });
      render(<ControllerAuth />);
      await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/v1/controller/config'));

      // Initialize while the first answer is still out: it asks again, then initializes.
      mockGet.mockImplementation((path: string) =>
        Promise.resolve({ data: path === '/v1/controller/config' ? { https: { port: 9443 } } : {} }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));
      await waitFor(() => expect(successMessage).toHaveBeenCalled());

      expect(screen.getAllByText(/https:\/\/192.168.1.200:9443\/ui/)).toHaveLength(1);
      answerConfig({ data: {} });
    });

    it('falls back to 3371 when the controller config cannot be read', async () => {
      mockGet.mockImplementation((path: string) =>
        path === '/v1/controller/config' ? Promise.reject(new Error('403')) : Promise.resolve({ data: {} }),
      );
      mockPost.mockResolvedValueOnce({ data: [{ obj_refs: { token: 'init-token' } }] });
      render(<ControllerAuth />);
      fireEvent.click(screen.getByRole('button', { name: 'settings:controller_auth_initialize' }));
      await waitFor(() => expect(successMessage).toHaveBeenCalled());

      expect(screen.getAllByText(/https:\/\/192.168.1.200:3371\/ui/)).toHaveLength(1);
    });
  });
});
