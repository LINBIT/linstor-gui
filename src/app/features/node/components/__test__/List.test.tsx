// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { List } from '../List';
import {
  getNodes,
  getNodeCount,
  deleteNode,
  lostNode,
  evacuateNode,
  restoreNode,
  evictNode,
  reconnectNode,
  updateNode,
  getControllerVersion,
  getExternalFilesWithContent,
} from '../../api';
import { getResources } from '@app/features/resource/api';
import { RESOURCES_VIEW_QUERY_KEY } from '@app/features/resource/hooks/useResourcesView';
import { UIMode } from '@app/features/settings/types';

const hoisted = vi.hoisted(() => ({
  navigate: vi.fn(),
  mode: { value: 'NORMAL' as string },
  propertyForm: { open: vi.fn(), submit: undefined as ((data: unknown) => void) | undefined },
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => hoisted.navigate,
}));

vi.mock('@app/features/settings/useSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/features/settings/useSettings')>()),
  useUIMode: () => hoisted.mode.value,
}));

vi.mock('../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api')>()),
  getNodes: vi.fn(),
  getNodeCount: vi.fn(),
  deleteNode: vi.fn(),
  lostNode: vi.fn(),
  evacuateNode: vi.fn(),
  restoreNode: vi.fn(),
  evictNode: vi.fn(),
  reconnectNode: vi.fn(),
  updateNode: vi.fn(),
  getControllerVersion: vi.fn(),
  getExternalFilesWithContent: vi.fn(),
}));
vi.mock('@app/features/resource/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/features/resource/api')>()),
  getResources: vi.fn(),
}));

// The property editor has its own suite; here it only has to expose the
// imperative handle the list drives and the payload it submits.
vi.mock('@app/components/PropertyForm', async () => {
  const react = await import('react');
  return {
    default: react.forwardRef(
      (
        { initialVal, handleSubmit }: { initialVal?: Record<string, unknown>; handleSubmit: (d: unknown) => void },
        ref,
      ) => {
        react.useImperativeHandle(ref, () => ({ openModal: hoisted.propertyForm.open }));
        hoisted.propertyForm.submit = handleSubmit;
        return <div data-testid="property-form" data-initial={JSON.stringify(initialVal ?? null)} />;
      },
    ),
  };
});

const nodes = [
  {
    uuid: 'u1',
    name: 'gui01',
    type: 'SATELLITE',
    platform: 'LINUX',
    os_variant: 'Ubuntu',
    connection_status: 'ONLINE',
    net_interfaces: [
      { name: 'backup', address: '10.0.1.1', satellite_port: 3367, is_active: false },
      { name: 'default', address: '10.0.0.1', satellite_port: 3366, is_active: true },
    ],
    props: { 'Aux/owner': 'team-a', CurStltConnName: 'default' },
  },
  {
    uuid: 'u2',
    name: 'gui02',
    type: 'COMBINED',
    platform: 'WINDOWS',
    os_variant: 'Server 2022',
    connection_status: 'OFFLINE',
    net_interfaces: [{ name: 'default', address: '10.0.0.2', satellite_port: 3366, is_active: true }],
    props: {},
  },
];

const renderList = (search = '') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  return {
    invalidate,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[`/inventory/nodes${search}`]}>
          <List />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
};

/** Whether the shared /v1/view/resources list was marked stale. */
const invalidatedResourcesView = (invalidate: ReturnType<typeof renderList>['invalidate']) =>
  invalidate.mock.calls.some(
    ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(RESOURCES_VIEW_QUERY_KEY),
  );

const rows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.ant-table-tbody tr.ant-table-row')) as HTMLElement[];

const rowOf = (container: HTMLElement, name: string) => {
  const row = rows(container).find((tr) => tr.textContent?.includes(name));
  expect(row).toBeDefined();
  return row as HTMLElement;
};

const selectRow = (container: HTMLElement, name: string) =>
  fireEvent.click(within(rowOf(container, name)).getByRole('checkbox'));

/** Open the per-row action dropdown and return its (portalled) menu. */
const openRowMenu = async (container: HTMLElement, name: string) => {
  fireEvent.mouseEnter(within(rowOf(container, name)).getByRole('button'));
  fireEvent.click(within(rowOf(container, name)).getByRole('button'));
  return waitFor(() => {
    const menus = Array.from(document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu'));
    expect(menus.length).toBeGreaterThan(0);
    return menus[menus.length - 1] as HTMLElement;
  });
};

const confirmPopconfirm = async () => {
  const yes = await screen.findAllByRole('button', { name: 'Yes' });
  fireEvent.click(yes[yes.length - 1]);
};

describe('node List', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.mode.value = UIMode.NORMAL;
    vi.mocked(getNodes).mockResolvedValue({ data: nodes } as never);
    vi.mocked(getNodeCount).mockResolvedValue({ data: { count: 2 } } as never);
    vi.mocked(getControllerVersion).mockResolvedValue({ data: { rest_api_version: '1.28.0' } } as never);
    vi.mocked(deleteNode).mockResolvedValue({ data: [] } as never);
    vi.mocked(lostNode).mockResolvedValue({ data: [] } as never);
    vi.mocked(evictNode).mockResolvedValue({ data: [] } as never);
    vi.mocked(reconnectNode).mockResolvedValue({ data: [] } as never);
    vi.mocked(updateNode).mockResolvedValue({ data: [] } as never);
    vi.mocked(getExternalFilesWithContent).mockResolvedValue({ data: [] } as never);
    vi.mocked(getResources).mockResolvedValue({ data: [] } as never);
  });

  it('updates connection status while the node list stays open', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { container } = renderList();
      await screen.findByText('OFFLINE');
      vi.mocked(getNodes).mockResolvedValue({
        data: [nodes[0], { ...nodes[1], connection_status: 'ONLINE' }],
      } as never);

      await act(async () => vi.advanceTimersByTimeAsync(10000));

      await waitFor(() => expect(within(rowOf(container, nodes[1].name)).getByText('ONLINE')).toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks the node where the controller database is Primary as running the controller', async () => {
    vi.mocked(getResources).mockResolvedValue({
      data: [
        { name: 'linstor_db', node_name: nodes[0].name, state: { in_use: false } },
        { name: 'linstor_db', node_name: nodes[1].name, state: { in_use: true } },
      ],
    } as never);
    const { container } = renderList();
    await screen.findByText(nodes[1].name);

    const active = rowOf(container, nodes[1].name);
    expect(await within(active).findByText('Controller')).toBeInTheDocument();
    // The brand chip, not antd's cyan.
    expect(within(active).getByText('Controller').closest('.ant-tag')).toHaveAttribute(
      'style',
      expect.stringContaining('var(--bg-chip-brand)'),
    );
    expect(within(rowOf(container, nodes[0].name)).queryByText('Controller')).toBeNull();
    fireEvent.mouseEnter(within(active).getByText('Controller'));
    expect(await screen.findByText(/runs the active controller/)).toBeInTheDocument();
  });

  it('follows the resource the drbd-reactor config starts the controller with', async () => {
    const config =
      '[[promoter]]\n[promoter.resources.ctrl_db]\nstart = ["var-lib-linstor.mount", "linstor-controller.service"]\n';
    vi.mocked(getExternalFilesWithContent).mockResolvedValue({
      data: [{ path: '/etc/drbd-reactor.d/ctrl_db.toml', content: btoa(config) }],
    } as never);
    vi.mocked(getResources).mockResolvedValue({
      data: [
        { name: 'ctrl_db', node_name: nodes[0].name, state: { in_use: true } },
        // Another resource Primary elsewhere does not count.
        { name: 'linstor_db', node_name: nodes[1].name, state: { in_use: true } },
      ],
    } as never);
    const { container } = renderList();
    await screen.findByText(nodes[0].name);

    expect(await within(rowOf(container, nodes[0].name)).findByText('Controller')).toBeInTheDocument();
    expect(within(rowOf(container, nodes[1].name)).queryByText('Controller')).toBeNull();
  });

  it('marks no node without controller HA, or while no node is Primary', async () => {
    vi.mocked(getResources).mockResolvedValue({
      data: [{ name: 'linstor_db', node_name: nodes[0].name, state: { in_use: false } }],
    } as never);
    const { container } = renderList();
    await waitFor(() => expect(getResources).toHaveBeenCalled());
    await screen.findByText(nodes[0].name);
    expect(within(container).queryByText('Controller')).toBeNull();
  });

  it('asks for the first page and lists what comes back', async () => {
    const { container } = renderList();

    await waitFor(() => expect(rows(container)).toHaveLength(2));
    expect(getNodes).toHaveBeenCalledWith({ limit: 10, offset: 0, nodes: undefined });

    const first = rowOf(container, 'gui01');
    // The address and port come from the ACTIVE interface, not the first one.
    expect(first).toHaveTextContent('10.0.0.1');
    expect(first).toHaveTextContent('3366');
    expect(first).toHaveTextContent('ONLINE');
    expect(within(first).getByRole('link', { name: 'gui01' })).toHaveAttribute('href', '/inventory/nodes/gui01');
  });

  it('links into the HCI node pages in HCI mode', async () => {
    hoisted.mode.value = UIMode.HCI;
    const { container } = renderList();

    await waitFor(() => expect(rows(container)).toHaveLength(2));
    expect(within(rowOf(container, 'gui01')).getByRole('link', { name: 'gui01' })).toHaveAttribute(
      'href',
      '/hci/inventory/nodes/gui01',
    );
    expect(screen.getByRole('link', { name: /Create/ })).toHaveAttribute('href', '/hci/inventory/nodes/create');
  });

  it('shows the platform column only on a controller new enough to report it', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    expect(screen.getByRole('columnheader', { name: 'Platform' })).toBeInTheDocument();
    expect(rowOf(container, 'gui01')).toHaveTextContent('LINUX');
    expect(rowOf(container, 'gui02')).toHaveTextContent('WINDOWS');
  });

  it('prints an unrecognised platform as-is', async () => {
    vi.mocked(getNodes).mockResolvedValue({
      data: [{ ...nodes[0], platform: 'FREEBSD' }],
    } as never);
    const { container } = renderList();

    await waitFor(() => expect(rows(container)).toHaveLength(1));
    expect(rowOf(container, 'gui01')).toHaveTextContent('FREEBSD');
  });

  it('sorts by name, tolerating a node the controller did not name', async () => {
    vi.mocked(getNodes).mockResolvedValue({
      data: [nodes[1], nodes[0], { ...nodes[0], uuid: 'u3', name: undefined }],
    } as never);
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(3));

    fireEvent.click(screen.getByRole('columnheader', { name: /Name/ }));
    await waitFor(() => {
      const names = rows(container).map((tr) => tr.querySelector('a')?.textContent ?? '');
      expect(names.slice(0, 2)).toEqual(['gui01', 'gui02']);
    });

    fireEvent.click(screen.getByRole('columnheader', { name: /Name/ }));
    await waitFor(() => {
      const names = rows(container)
        .map((tr) => tr.querySelector('a')?.textContent ?? '')
        .filter(Boolean);
      expect(names).toEqual(['gui02', 'gui01']);
    });
  });

  it('drops the platform column on a controller older than 1.28.0', async () => {
    vi.mocked(getControllerVersion).mockResolvedValue({ data: { rest_api_version: '1.27.9' } } as never);
    const { container } = renderList();

    await waitFor(() => expect(rows(container)).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: 'Platform' })).toBeNull());
  });

  it('seeds the filter from the URL', async () => {
    renderList('?nodes=gui01');

    await waitFor(() => expect(getNodes).toHaveBeenCalledWith({ limit: 10, offset: 0, nodes: ['gui01'] }));
    expect(screen.getByPlaceholderText('Name')).toHaveValue('gui01');
  });

  it('searches by name and puts the filter in the URL', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: 'gui02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(getNodes).toHaveBeenCalledWith({ limit: 10, offset: 0, nodes: ['gui02'] }));
    expect(hoisted.navigate).toHaveBeenCalledWith('/inventory/nodes?nodes=gui02');
  });

  it('clears the filter and the URL on reset', async () => {
    const { container } = renderList('?nodes=gui01');
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => expect(getNodes).toHaveBeenLastCalledWith({}));
    expect(hoisted.navigate).toHaveBeenCalledWith('/inventory/nodes');
  });

  it('turns a page into an offset and keeps the pager on that page', async () => {
    vi.mocked(getNodeCount).mockResolvedValue({ data: { count: 25 } } as never);
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }));

    await waitFor(() => expect(getNodes).toHaveBeenLastCalledWith({ limit: 10, offset: 10, nodes: undefined }));
    // offset counts items, so the pager has to divide by the page size.
    expect(container.querySelector('.ant-pagination-item-active')?.textContent).toBe('2');
  });

  it('keeps the bulk actions disabled until rows are selected', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Lost' })).toBeDisabled();
  });

  it('only offers Lost when every selected node is offline', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    selectRow(container, 'gui02');
    expect(screen.getByRole('button', { name: 'Lost' })).toBeEnabled();

    // gui01 is ONLINE, so the pair cannot be lost.
    selectRow(container, 'gui01');
    expect(screen.getByRole('button', { name: 'Lost' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
  });

  it('deletes every selected node and drops the selection', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    selectRow(container, 'gui01');
    selectRow(container, 'gui02');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await confirmPopconfirm();

    await waitFor(() => expect(deleteNode).toHaveBeenCalledTimes(2));
    expect(deleteNode).toHaveBeenCalledWith('gui01');
    expect(deleteNode).toHaveBeenCalledWith('gui02');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled());
  });

  it('refetches the list once after a bulk delete of two nodes', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));
    const before = vi.mocked(getNodes).mock.calls.length;

    selectRow(container, 'gui01');
    selectRow(container, 'gui02');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await confirmPopconfirm();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled());
    expect(deleteNode).toHaveBeenCalledTimes(2);
    expect(getNodes).toHaveBeenCalledTimes(before + 1);
  });

  it('marks the shared resource list stale after a bulk delete, even one with a failure', async () => {
    vi.mocked(deleteNode)
      .mockResolvedValueOnce({ data: [] } as never)
      .mockRejectedValueOnce(new Error('controller unreachable'));
    const { container, invalidate } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));
    expect(invalidatedResourcesView(invalidate)).toBe(false);

    selectRow(container, 'gui01');
    selectRow(container, 'gui02');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await confirmPopconfirm();

    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
    expect(deleteNode).toHaveBeenCalledTimes(2);
  });

  it('marks the shared resource list stale after losing a node', async () => {
    const { container, invalidate } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    selectRow(container, 'gui02');
    fireEvent.click(screen.getByRole('button', { name: 'Lost' }));
    await confirmPopconfirm();

    await waitFor(() => expect(lostNode).toHaveBeenCalledWith('gui02'));
    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
  });

  it('loses the selected offline node', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    selectRow(container, 'gui02');
    fireEvent.click(screen.getByRole('button', { name: 'Lost' }));
    await confirmPopconfirm();

    await waitFor(() => expect(lostNode).toHaveBeenCalledWith('gui02'));
    expect(deleteNode).not.toHaveBeenCalled();
  });

  it('navigates from the row menu to the detail and edit pages', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    let menu = await openRowMenu(container, 'gui01');
    fireEvent.click(within(menu).getByText('View'));
    expect(hoisted.navigate).toHaveBeenCalledWith('/inventory/nodes/gui01');

    menu = await openRowMenu(container, 'gui01');
    fireEvent.click(within(menu).getByText('Edit'));
    expect(hoisted.navigate).toHaveBeenCalledWith('/inventory/nodes/edit/gui01');
  });

  it('deletes a single node from its row menu', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const menu = await openRowMenu(container, 'gui02');
    fireEvent.click(within(menu).getByText('Delete'));
    // The confirmation names the node, so a misclick on the wrong row shows.
    expect(await screen.findByText('Are you sure you want to delete node gui02?')).toBeInTheDocument();
    await confirmPopconfirm();

    await waitFor(() => expect(deleteNode).toHaveBeenCalledWith('gui02'));
  });

  it('refetches the list once after a single delete', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));
    const before = vi.mocked(getNodes).mock.calls.length;

    const menu = await openRowMenu(container, 'gui02');
    fireEvent.click(within(menu).getByText('Delete'));
    await confirmPopconfirm();

    await waitFor(() => expect(getNodes).toHaveBeenCalledTimes(before + 1));
    expect(deleteNode).toHaveBeenCalledTimes(1);
    expect(deleteNode).toHaveBeenCalledWith('gui02');
  });

  it('loses a single node from its row menu', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const menu = await openRowMenu(container, 'gui02');
    fireEvent.click(within(menu).getByText('Lost'));
    expect(await screen.findByText('Are you sure you want to declare node gui02 lost?')).toBeInTheDocument();
    await confirmPopconfirm();

    await waitFor(() => expect(lostNode).toHaveBeenCalledWith('gui02'));
  });

  it('opens the property editor on the row, without the connection-name prop', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const menu = await openRowMenu(container, 'gui01');
    fireEvent.click(within(menu).getByText('Properties'));

    await waitFor(() => expect(hoisted.propertyForm.open).toHaveBeenCalled());
    // CurStltConnName is the controller's own bookkeeping, not an editable prop.
    expect(JSON.parse(screen.getByTestId('property-form').dataset.initial as string)).toEqual({
      'Aux/owner': 'team-a',
      name: 'gui01',
    });
  });

  it('saves edited properties against the node the menu was opened on', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const menu = await openRowMenu(container, 'gui02');
    fireEvent.click(within(menu).getByText('Properties'));
    await waitFor(() => expect(hoisted.propertyForm.open).toHaveBeenCalled());

    hoisted.propertyForm.submit?.({ override_props: { 'Aux/owner': 'team-b' } });

    await waitFor(() =>
      expect(updateNode).toHaveBeenCalledWith({
        node: 'gui02',
        body: { override_props: { 'Aux/owner': 'team-b' } },
      }),
    );
  });

  it('shows an empty table rather than failing when the controller answers nothing', async () => {
    vi.mocked(getNodes).mockResolvedValue({ data: undefined } as never);
    const { container } = renderList();

    await waitFor(() => expect(getNodes).toHaveBeenCalled());
    expect(rows(container)).toHaveLength(0);
    expect(container.querySelector('.ant-empty')).not.toBeNull();
  });

  it('evacuates a normal node from its row menu and refreshes the list', async () => {
    vi.mocked(evacuateNode).mockResolvedValue({ data: [{ ret_code: 1, message: 'OK' }] } as never);
    const { container, invalidate } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const menu = await openRowMenu(container, 'gui01');
    expect(within(menu).queryByText('Restore')).toBeNull();
    fireEvent.click(within(menu).getByText('Evacuate'));

    expect(await screen.findByText('Evacuate node gui01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Evacuate' }));

    await waitFor(() => expect(evacuateNode).toHaveBeenCalledWith({ node: 'gui01', body: {} }));
    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
  });

  it('shows node flags in the status column and offers Restore for evacuated or evicted nodes', async () => {
    vi.mocked(getNodes).mockResolvedValue({
      data: [
        { ...nodes[0], flags: ['EVACUATE'] },
        { ...nodes[1], flags: ['EVICTED'] },
      ],
    } as never);
    vi.mocked(restoreNode).mockResolvedValue({ data: [{ ret_code: 1, message: 'OK' }] } as never);

    const { container, invalidate } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    expect(within(rowOf(container, 'gui01')).getByText('EVACUATE')).toBeInTheDocument();
    expect(within(rowOf(container, 'gui02')).getByText('EVICTED')).toBeInTheDocument();

    const menu = await openRowMenu(container, 'gui01');
    expect(within(menu).queryByText('Evacuate')).toBeNull();
    fireEvent.click(within(menu).getByText('Restore'));

    expect(await screen.findByText('Restore node gui01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() =>
      expect(restoreNode).toHaveBeenCalledWith({
        node: 'gui01',
        body: { delete_resources: false, delete_snapshots: false },
      }),
    );
    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
  });

  it('offers Evict on an offline node and confirms before calling evictNode', async () => {
    const { container, invalidate } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const offlineMenu = await openRowMenu(container, 'gui02');
    fireEvent.click(within(offlineMenu).getByText('Evict'));
    expect(await screen.findByText('Evict node gui02')).toBeInTheDocument();
    await confirmPopconfirm();

    await waitFor(() => expect(evictNode).toHaveBeenCalledWith('gui02'));
    await waitFor(() => expect(invalidatedResourcesView(invalidate)).toBe(true));
  });

  it('omits Evict on an online node and lets Reconnect run from the row menu', async () => {
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const before = vi.mocked(getNodes).mock.calls.length;
    const onlineMenu = await openRowMenu(container, 'gui01');
    expect(within(onlineMenu).queryByText('Evict')).toBeNull();
    fireEvent.click(within(onlineMenu).getByText('Reconnect'));

    await waitFor(() => expect(reconnectNode).toHaveBeenCalledWith('gui01'));
    await waitFor(() => expect(getNodes).toHaveBeenCalledTimes(before + 1));
  });

  it('hides Evict and Reconnect for an EVICTED node', async () => {
    vi.mocked(getNodes).mockResolvedValue({
      data: [nodes[0], { ...nodes[1], flags: ['EVICTED'] }],
    } as never);
    const { container } = renderList();
    await waitFor(() => expect(rows(container)).toHaveLength(2));

    const evictedMenu = await openRowMenu(container, 'gui02');
    expect(within(evictedMenu).queryByText('Evict')).toBeNull();
    expect(within(evictedMenu).queryByText('Reconnect')).toBeNull();
    expect(within(evictedMenu).getByText('Restore')).toBeInTheDocument();
  });
});
