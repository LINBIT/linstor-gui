// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

// The three Gateway create forms with antd's real Form: what each sends,
// and what the user sees when linstor-gateway accepts or refuses it.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

const api = vi.hoisted(() => ({
  createISCSIExport: vi.fn(),
  createNVMEExport: vi.fn(),
  createNFSExport: vi.fn(),
  getNFSList: vi.fn(),
}));
vi.mock('../../api', () => api);

vi.mock('@app/features/resourceGroup', () => ({
  useResourceGroups: () => ({ data: [{ name: 'DfltRscGrp' }, { name: 'rg-ssd' }] }),
}));

const gateway = vi.hoisted(() => ({ ganesha: true }));
vi.mock('../../hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks')>()),
  useGatewayVersion: () => ({ hasMinVersion: () => gateway.ganesha }),
}));

const notify = vi.hoisted(() => vi.fn());
vi.mock('@app/utils/toast', () => ({ notify }));

import { CreateISCSIForm } from '../CreateISCSIForm';
import { CreateNVMEOfForm } from '../CreateNVMEOfForm';
import { CreateNFSForm } from '../CreateNFSForm';

const renderForm = (form: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {form}
    </QueryClientProvider>,
  );

const type = (placeholder: string, value: string, nth = 0) =>
  fireEvent.change(screen.getAllByPlaceholderText(placeholder)[nth], { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

/** The target name in its three parts (date, domain, unique name), the service IP and a size of 1 GiB. */
const fillTarget = () => {
  type('yyyy-mm', '2024-01');
  type('com.company', 'com.example');
  type('unique-name', 'target1');
  type('192.168.1.1/24', '10.0.0.5/24');
  type('10G', '1');
};

// After a successful create each form leaves for its list 300 ms later. Those
// timers are held back in every test and only run when a test releases them:
// left running, one would fire inside a later test (and under load a waitFor
// can outlast 300 ms anyway).
let held: (() => void)[] = [];
const holdLeaveTimers = () => {
  held = [];
  const realSetTimeout = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms === 300) {
      held.push(fn);
      return 0;
    }
    return realSetTimeout(fn, ms, ...rest);
  }) as typeof setTimeout);
};
/** Lets the held timers run: the form goes back to its list. */
const leaveForm = () => act(() => held.splice(0).forEach((fn) => fn()));

describe('Gateway create forms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    holdLeaveTimers();
    gateway.ganesha = true;
    api.getNFSList.mockResolvedValue({ data: [] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('iSCSI', () => {
    it('sends the target with every service IP and goes back to the list', async () => {
      api.createISCSIExport.mockResolvedValue({ data: {} });
      renderForm(<CreateISCSIForm />);
      fillTarget();
      fireEvent.click(screen.getByRole('button', { name: /Add Service IP/ }));
      type('192.168.1.1/24', '10.0.0.6/24', 1);
      type('CHAP username', 'chap');
      type('CHAP password', 'secret1');
      submit();

      await waitFor(() => expect(api.createISCSIExport).toHaveBeenCalled());
      expect(api.createISCSIExport.mock.calls[0][0]).toEqual({
        iqn: 'iqn.2024-01.com.example:target1',
        service_ips: ['10.0.0.5/24', '10.0.0.6/24'],
        resource_group: 'DfltRscGrp',
        volumes: [{ number: 1, size_kib: 1048576 }],
        username: 'chap',
        password: 'secret1',
        gross_size: false,
      });
      await waitFor(() => expect(notify).toHaveBeenCalledWith('Create iSCSI Export successfully', { type: 'success' }));
      expect(navigate).not.toHaveBeenCalled();
      leaveForm();
      expect(navigate).toHaveBeenCalledWith('/gateway/iscsi');
    });

    it("shows linstor-gateway's reason and stays on the form when the create fails", async () => {
      api.createISCSIExport.mockRejectedValue({ code: '500', message: 'resource group rg-ssd has no storage pool' });
      renderForm(<CreateISCSIForm />);
      fillTarget();
      submit();

      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith('resource group rg-ssd has no storage pool', { type: 'error' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
    });

    it('falls back to a generic message when the failure has none', async () => {
      api.createISCSIExport.mockRejectedValue({ code: '500', message: '' });
      renderForm(<CreateISCSIForm />);
      fillTarget();
      submit();

      await waitFor(() => expect(notify).toHaveBeenCalledWith('Create iSCSI export target failed', { type: 'error' }));
    });

    it('sends nothing until the target name and the service IP are given', async () => {
      renderForm(<CreateISCSIForm />);
      submit();

      expect(await screen.findByText('IP address is required!')).toBeInTheDocument();
      expect(api.createISCSIExport).not.toHaveBeenCalled();
    });

    it('cancels back to the list', () => {
      renderForm(<CreateISCSIForm />);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(navigate).toHaveBeenCalledWith('/gateway/iscsi');
    });
  });

  describe('NVMe-oF', () => {
    it('sends the subsystem and goes back to the list', async () => {
      api.createNVMEExport.mockResolvedValue({ data: {} });
      renderForm(<CreateNVMEOfForm />);
      fillTarget();
      submit();

      await waitFor(() => expect(api.createNVMEExport).toHaveBeenCalled());
      expect(api.createNVMEExport.mock.calls[0][0]).toMatchObject({
        nqn: 'nqn.2024-01.com.example:nvme:target1',
        service_ip: '10.0.0.5/24',
        resource_group: 'DfltRscGrp',
        volumes: [{ number: 1, size_kib: 1048576 }],
        gross_size: false,
      });
      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith('Create NVMe-oF Export successfully', { type: 'success' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      leaveForm();
      expect(navigate).toHaveBeenCalledWith('/gateway/nvme-of');
    });

    it("shows linstor-gateway's reason, or a generic one, when the create fails", async () => {
      api.createNVMEExport.mockRejectedValueOnce({ code: '500', message: 'nqn already exists' });
      api.createNVMEExport.mockRejectedValueOnce({ code: '500', message: '' });
      renderForm(<CreateNVMEOfForm />);
      fillTarget();

      submit();
      await waitFor(() => expect(notify).toHaveBeenCalledWith('nqn already exists', { type: 'error' }));
      submit();
      await waitFor(() => expect(notify).toHaveBeenCalledWith('Create NVMe-oF Export failed', { type: 'error' }));
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('NFS', () => {
    const fillExport = () => {
      type('my_export', 'share1');
      type('192.168.1.1/24', '10.0.0.7/24');
      type('10G', '1');
    };

    it('sends the export with every volume and allowed network, then goes back to the list', async () => {
      api.createNFSExport.mockResolvedValue({ data: {} });
      renderForm(<CreateNFSForm />);
      fillExport();
      fireEvent.click(screen.getByRole('button', { name: /^Volumes/ }));
      type('10G', '2', 1);
      type('/data', '/logs', 1);
      fireEvent.click(screen.getByRole('button', { name: /^Allowed IPs/ }));
      type('192.168.0.0/16', '10.0.0.0/8');
      submit();

      await waitFor(() => expect(api.createNFSExport).toHaveBeenCalled());
      const owner = { user: 'nobody', group: 'nobody' };
      expect(api.createNFSExport.mock.calls[0][0]).toEqual({
        name: 'share1',
        service_ip: '10.0.0.7/24',
        resource_group: 'DfltRscGrp',
        implementation: 'kernel',
        volumes: [
          { number: 1, export_path: '/', size_kib: 1048576, file_system: 'ext4', file_system_root_owner: owner },
          { number: 2, export_path: '/logs', size_kib: 2097152, file_system: 'ext4', file_system_root_owner: owner },
        ],
        allowed_ips: ['10.0.0.0/8'],
        gross_size: false,
      });
      await waitFor(() => expect(notify).toHaveBeenCalledWith('Create NFS Export successfully', { type: 'success' }));
      expect(navigate).not.toHaveBeenCalled();
      leaveForm();
      expect(navigate).toHaveBeenCalledWith('/gateway/NFS');
    });

    it('allows every network when none is given', async () => {
      api.createNFSExport.mockResolvedValue({ data: {} });
      renderForm(<CreateNFSForm />);
      fillExport();
      submit();

      await waitFor(() => expect(api.createNFSExport).toHaveBeenCalled());
      expect(api.createNFSExport.mock.calls[0][0].allowed_ips).toEqual(['0.0.0.0/0']);
    });

    it('refuses an allowed network that is not an address with a prefix length', async () => {
      renderForm(<CreateNFSForm />);
      fillExport();
      fireEvent.click(screen.getByRole('button', { name: /^Allowed IPs/ }));
      type('192.168.0.0/16', '10.0.0.0');
      submit();

      expect(await screen.findByText(/Please input valid IP address and subnet mask/)).toBeInTheDocument();
      expect(api.createNFSExport).not.toHaveBeenCalled();
    });

    it('drops an added volume again', async () => {
      renderForm(<CreateNFSForm />);
      fireEvent.click(screen.getByRole('button', { name: /^Volumes/ }));
      expect(screen.getAllByPlaceholderText('/data')).toHaveLength(2);

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      expect(screen.getAllByPlaceholderText('/data')).toHaveLength(1);
    });

    it("shows linstor-gateway's reason, or a generic one, when the create fails", async () => {
      api.createNFSExport.mockRejectedValueOnce({ code: '500', message: 'an NFS export already exists' });
      api.createNFSExport.mockRejectedValueOnce({ code: '500', message: '' });
      renderForm(<CreateNFSForm />);
      fillExport();

      submit();
      await waitFor(() => expect(notify).toHaveBeenCalledWith('an NFS export already exists', { type: 'error' }));
      submit();
      await waitFor(() => expect(notify).toHaveBeenCalledWith('Create NFS Export failed', { type: 'error' }));
      expect(navigate).not.toHaveBeenCalled();
    });

    it('creates an NFS-Ganesha export when a kernel export already exists', async () => {
      api.getNFSList.mockResolvedValue({ data: [{ name: 'old', implementation: 'kernel' }] });
      api.createNFSExport.mockResolvedValue({ data: {} });
      renderForm(<CreateNFSForm />);

      expect(await screen.findByText(/A Kernel NFS resource already exists/)).toBeInTheDocument();
      fillExport();
      submit();

      await waitFor(() => expect(api.createNFSExport).toHaveBeenCalled());
      expect(api.createNFSExport.mock.calls[0][0].implementation).toBe('ganesha');
    });

    it('creates a kernel export when linstor-gateway is too old for NFS-Ganesha', async () => {
      gateway.ganesha = false;
      api.createNFSExport.mockResolvedValue({ data: {} });
      renderForm(<CreateNFSForm />);

      expect(screen.getByText(/NFS-Ganesha requires linstor-gateway/)).toBeInTheDocument();
      fillExport();
      submit();

      await waitFor(() => expect(api.createNFSExport).toHaveBeenCalled());
      expect(api.createNFSExport.mock.calls[0][0].implementation).toBe('kernel');
    });
  });

  it('waits 300 ms after the success message before leaving the form', async () => {
    api.createNVMEExport.mockResolvedValue({ data: {} });
    renderForm(<CreateNVMEOfForm />);
    fillTarget();
    submit();

    await waitFor(() => expect(notify).toHaveBeenCalledWith('Create NVMe-oF Export successfully', { type: 'success' }));
    expect(vi.mocked(globalThis.setTimeout)).toHaveBeenCalledWith(expect.any(Function), 300);
    expect(navigate).not.toHaveBeenCalled();
    leaveForm();
    expect(navigate).toHaveBeenCalledWith('/gateway/nvme-of');
  });
});
