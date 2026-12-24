// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { EvacuateNodeModal, RestoreNodeModal } from '../NodeMaintenanceModals';
import { canEvictNode, canReconnectNode, isNodeOnline, isNodeRestorable } from '../../maintenance';
import { evacuateNode, getNodes, restoreNode } from '../../api';
import { RESOURCES_VIEW_QUERY_KEY } from '@app/features/resource/hooks/useResourcesView';

vi.mock('../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api')>()),
  getNodes: vi.fn(),
  evacuateNode: vi.fn(),
  restoreNode: vi.fn(),
}));

const ok = { data: [{ ret_code: 1, message: 'OK' }] };
const fail = { data: [{ ret_code: -1, message: 'Not enough space' }] };

const renderWithClient = (ui: React.ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  return {
    invalidate,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
};

const invalidatedResourcesView = (invalidate: ReturnType<typeof renderWithClient>['invalidate']) =>
  invalidate.mock.calls.some(
    ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(RESOURCES_VIEW_QUERY_KEY),
  );

describe('node maintenance predicates', () => {
  it('recognises ONLINE and CONNECTED as online', () => {
    expect(isNodeOnline(undefined)).toBe(false);
    expect(isNodeOnline({ name: 'gui01', type: 'Satellite', connection_status: 'ONLINE' })).toBe(true);
    expect(isNodeOnline({ name: 'gui01', type: 'Satellite', connection_status: 'CONNECTED' })).toBe(true);
    expect(isNodeOnline({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE' })).toBe(false);
  });

  it('returns restorable only when EVACUATE or EVICTED is present', () => {
    expect(isNodeRestorable(undefined)).toBe(false);
    expect(isNodeRestorable({ name: 'gui01', type: 'Satellite', flags: [] })).toBe(false);
    expect(isNodeRestorable({ name: 'gui01', type: 'Satellite', flags: ['DELETE'] })).toBe(false);
    expect(isNodeRestorable({ name: 'gui01', type: 'Satellite', flags: ['EVACUATE'] })).toBe(true);
    expect(isNodeRestorable({ name: 'gui01', type: 'Satellite', flags: ['EVICTED'] })).toBe(true);
  });

  it('allows evict only on offline nodes that are not already EVICTED', () => {
    expect(canEvictNode(undefined)).toBe(false);
    expect(canEvictNode({ name: 'gui01', type: 'Satellite', connection_status: 'ONLINE', flags: [] })).toBe(false);
    expect(canEvictNode({ name: 'gui01', type: 'Satellite', connection_status: 'CONNECTED', flags: [] })).toBe(false);
    expect(canEvictNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: [] })).toBe(true);
    expect(canEvictNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: ['EVACUATE'] })).toBe(
      true,
    );
    expect(canEvictNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: ['EVICTED'] })).toBe(
      false,
    );
  });

  it('allows reconnect on any non-EVICTED node', () => {
    expect(canReconnectNode(undefined)).toBe(false);
    expect(canReconnectNode({ name: 'gui01', type: 'Satellite', connection_status: 'ONLINE', flags: [] })).toBe(true);
    expect(canReconnectNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: [] })).toBe(true);
    expect(
      canReconnectNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: ['EVACUATE'] }),
    ).toBe(true);
    expect(
      canReconnectNode({ name: 'gui01', type: 'Satellite', connection_status: 'OFFLINE', flags: ['EVICTED'] }),
    ).toBe(false);
  });
});

describe('EvacuateNodeModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getNodes).mockResolvedValue({
      data: [{ name: 'gui01' }, { name: 'gui02' }, { name: 'gui03' }],
    } as never);
    vi.mocked(evacuateNode).mockResolvedValue(ok as never);
  });

  it('evacuates with an empty body by default, closes, and invalidates the resources view', async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { invalidate } = renderWithClient(
      <EvacuateNodeModal open node="gui01" onClose={onClose} onSuccess={onSuccess} />,
    );

    expect(screen.getByText('Evacuate node gui01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Evacuate' }));

    await waitFor(() => expect(evacuateNode).toHaveBeenCalledWith({ node: 'gui01', body: {} }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(invalidatedResourcesView(invalidate)).toBe(true);
  });

  it('offers other cluster nodes for target and exclude lists and submits selected targets', async () => {
    const onClose = vi.fn();
    renderWithClient(<EvacuateNodeModal open node="gui01" onClose={onClose} />);

    await waitFor(() => expect(getNodes).toHaveBeenCalledWith({}));

    const [targetInput, excludeInput] = screen.getAllByRole('combobox');
    fireEvent.mouseDown(targetInput);
    expect(screen.queryByTitle('gui01')).toBeNull();
    fireEvent.click(await screen.findByTitle('gui02'));

    fireEvent.mouseDown(excludeInput);
    const gui03Options = await screen.findAllByTitle('gui03');
    fireEvent.click(gui03Options[gui03Options.length - 1]);

    fireEvent.click(screen.getByRole('button', { name: 'Evacuate' }));

    await waitFor(() =>
      expect(evacuateNode).toHaveBeenCalledWith({
        node: 'gui01',
        body: { target: ['gui02'], do_not_target: ['gui03'] },
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the modal open when the controller rejects the evacuation', async () => {
    vi.mocked(evacuateNode).mockResolvedValue(fail as never);
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { invalidate } = renderWithClient(
      <EvacuateNodeModal open node="gui01" onClose={onClose} onSuccess={onSuccess} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Evacuate' }));

    await waitFor(() => expect(evacuateNode).toHaveBeenCalled());
    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

describe('RestoreNodeModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(restoreNode).mockResolvedValue(ok as never);
  });

  it('restores with delete flags false by default', async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { invalidate } = renderWithClient(
      <RestoreNodeModal open node="gui01" onClose={onClose} onSuccess={onSuccess} />,
    );

    expect(screen.getByText('Restore node gui01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() =>
      expect(restoreNode).toHaveBeenCalledWith({
        node: 'gui01',
        body: { delete_resources: false, delete_snapshots: false },
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(invalidatedResourcesView(invalidate)).toBe(true);
  });

  it('forwards delete_resources and delete_snapshots checkboxes when checked', async () => {
    const onClose = vi.fn();
    renderWithClient(<RestoreNodeModal open node="gui01" onClose={onClose} />);

    fireEvent.click(screen.getByLabelText('Delete resources on this node'));
    fireEvent.click(screen.getByLabelText('Delete snapshots on this node'));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() =>
      expect(restoreNode).toHaveBeenCalledWith({
        node: 'gui01',
        body: { delete_resources: true, delete_snapshots: true },
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the modal open when the controller rejects the restore', async () => {
    vi.mocked(restoreNode).mockResolvedValue(fail as never);
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    renderWithClient(<RestoreNodeModal open node="gui01" onClose={onClose} onSuccess={onSuccess} />);

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() => expect(restoreNode).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
