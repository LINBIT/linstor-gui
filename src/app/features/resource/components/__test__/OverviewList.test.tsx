// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { forwardRef, useImperativeHandle, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Modal } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { makeSettings } from '@app/__test__/helpers';
import { UIMode, type GrafanaConfig } from '@app/features/settings/types';

// The resource overview on real antd and a real query client. The two
// transports (definitions, live resources view) and every cross-feature
// dependency are mocked at their module; the dialogs that have their own
// suites are reduced to markers.

vi.mock('../../api', () => ({
  adjustResourceGroup: vi.fn(),
  deleteResource: vi.fn(),
  getResources: vi.fn(),
  resourceMigration: vi.fn(),
  resourceModify: vi.fn(),
  toggleResource: vi.fn(),
  createResourceOnNode: vi.fn(),
}));

vi.mock('@app/features/resourceDefinition', () => ({
  deleteResourceDefinition: vi.fn(),
  getResourceDefinition: vi.fn(),
  updateResourceDefinition: vi.fn(),
  updateVolumeDefinition: vi.fn(),
  cloneResourceDefinition: vi.fn(),
  ResizeVolumeModal: ({ open, resourceName }: { open: boolean; resourceName: string }) =>
    open ? <div>resize-modal:{resourceName}</div> : null,
}));

vi.mock('@app/features/volumeDefinition', () => ({
  CreateForm: () => <span>create-volume-definition</span>,
}));
vi.mock('@app/features/resourceGroup/components/SpawnForm', () => ({
  SpawnForm: () => <button>spawn-form</button>,
}));
vi.mock('@app/hooks', () => ({
  useWidth: () => ({ width: 1400 }),
}));
vi.mock('@app/features/node', () => ({
  useNodes: () => ({ data: [{ name: 'node-1' }, { name: 'node-2' }, { name: 'node-3' }], isLoading: false }),
}));
vi.mock('@app/features/node/api', () => ({
  getNodes: vi.fn(async () => ({ data: [{ name: 'node-1' }, { name: 'node-2' }, { name: 'node-3' }] })),
}));
vi.mock('@app/features/storagePool', () => ({
  useStoragePools: () => ({ isLoading: false, data: [] }),
}));

vi.mock('@app/components/PropertyForm', () => ({
  default: forwardRef(function PropertyFormMock(
    { handleSubmit, type }: { handleSubmit: (d: unknown) => void; type: string },
    ref,
  ) {
    const [open, setOpen] = useState(false);
    useImperativeHandle(ref, () => ({ openModal: () => setOpen(true), closeModal: () => setOpen(false) }));
    return open ? (
      <button data-testid={`property-form-${type}`} onClick={() => handleSubmit({ override_props: { 'Aux/k': 'v' } })}>
        property-form
      </button>
    ) : null;
  }),
}));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

let uiMode = UIMode.NORMAL;
let grafanaEnabled = false;
vi.mock('@app/features/settings/useSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/features/settings/useSettings')>()),
  useSettings: () => makeSettings({ mode: uiMode, grafanaConfig: { enable: grafanaEnabled } as GrafanaConfig }),
}));
vi.mock('@app/features/snapshot/api', () => ({
  createSnapshot: vi.fn(),
}));

import {
  adjustResourceGroup,
  deleteResource,
  getResources,
  resourceMigration,
  resourceModify,
  toggleResource,
} from '../../api';
import {
  deleteResourceDefinition,
  getResourceDefinition,
  updateResourceDefinition,
  updateVolumeDefinition,
} from '@app/features/resourceDefinition';
import { createSnapshot } from '@app/features/snapshot/api';
import { OverviewList } from '../OverviewList';

const GIB = 1024 * 1024;
const ok = { data: [{ ret_code: 1 }] };

const definitions = [
  {
    name: 'res-a',
    resource_group_name: 'rg-1',
    layer_data: [{ type: 'DRBD' }, { type: 'STORAGE' }],
    props: { 'Aux/team': 'db' },
    volume_definitions: [{ volume_number: 0, size_kib: 4 * GIB, props: { 'Aux/vd': '1' }, flags: [] }],
  },
  {
    name: 'res-b',
    resource_group_name: 'rg-2',
    layer_data: [{ type: 'STORAGE' }],
    props: {},
    volume_definitions: [{ volume_number: 0, size_kib: 1 * GIB, flags: ['RESIZE'] }],
  },
  { name: 'res-empty', resource_group_name: 'rg-1', layer_data: [], props: {}, volume_definitions: [] },
];

const volume = (over: Record<string, unknown> = {}) => ({
  volume_number: 0,
  allocated_size_kib: 2 * GIB,
  storage_pool_name: 'pool-a',
  device_path: '/dev/drbd1000',
  provider_kind: 'LVM_THIN',
  state: { disk_state: 'UpToDate' },
  ...over,
});

const resourcesView = [
  {
    name: 'res-a',
    node_name: 'node-1',
    flags: [],
    state: { in_use: true },
    layer_object: { drbd: { connections: { 'node-2': { connected: true } } } },
    volumes: [volume()],
  },
  {
    name: 'res-a',
    node_name: 'node-2',
    flags: ['DRBD_DISKLESS'],
    state: { in_use: false },
    layer_object: { drbd: { connections: { 'node-1': { connected: false, message: 'Connecting' } } } },
    volumes: [
      volume({ allocated_size_kib: 0, storage_pool_name: 'DfltDisklessStorPool', state: { disk_state: 'Diskless' } }),
    ],
  },
  {
    name: 'res-b',
    node_name: 'node-1',
    flags: [],
    // Secondary, but its device is open (mounted read-only, held by a process).
    state: { in_use: false, open: true },
    layer_object: { drbd: { connections: {} } },
    volumes: [volume({ allocated_size_kib: 1 * GIB })],
  },
];

const renderList = (initialEntry = '/storage-configuration/resource-overview') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <OverviewList />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

const openMenuIn = async (scope: HTMLElement) => {
  fireEvent.mouseEnter(within(scope).getByRole('img', { name: 'more' }));
  let menu: HTMLElement | undefined;
  await waitFor(() => {
    const open = screen
      .getAllByRole('menu')
      .filter((m) => !m.closest('.ant-dropdown')?.classList.contains('ant-dropdown-hidden'));
    expect(open).toHaveLength(1);
    menu = open[0];
  });
  return menu as HTMLElement;
};

const expandRow = async (name: string) => {
  fireEvent.click(within(rowOf(name)).getByRole('button', { name: /expand/i }));
  // The expanded row holds a nested table with one row per node.
  return await waitFor(() => {
    const nested = rowOf(name).nextElementSibling as HTMLElement;
    expect(nested).toHaveClass('ant-table-expanded-row');
    return nested;
  });
};

const nodeRowIn = (expanded: HTMLElement, node: string) =>
  within(expanded).getByText(node).closest('tr') as HTMLElement;

// Closed popovers stay in the DOM (hidden by a class); confirm in the open one.
const confirmYes = async () => {
  const popover = await waitFor(() => {
    const open = [...document.querySelectorAll<HTMLElement>('.ant-popover:not(.ant-popover-hidden)')];
    expect(open.length).toBeGreaterThan(0);
    return open[open.length - 1];
  });
  fireEvent.click(within(popover).getByRole('button', { name: 'Yes' }));
};

// antd labels every modal by its title, but under NODE_ENV=test its useId hands
// all of them the same id, so a dialog's accessible name is the first title in
// the document. Find the dialog through its title instead.
const findDialog = async (title: string) =>
  (await screen.findByText(title, { selector: '.ant-modal-title' })).closest('[role="dialog"]') as HTMLElement;

describe('resource OverviewList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uiMode = UIMode.NORMAL;
    grafanaEnabled = false;
    vi.mocked(getResourceDefinition).mockResolvedValue({ data: definitions } as never);
    vi.mocked(getResources).mockResolvedValue({ data: resourcesView } as never);
    for (const fn of [
      adjustResourceGroup,
      deleteResource,
      resourceMigration,
      resourceModify,
      toggleResource,
      deleteResourceDefinition,
      updateResourceDefinition,
      updateVolumeDefinition,
      createSnapshot,
    ]) {
      vi.mocked(fn).mockResolvedValue(ok as never);
    }
  });

  afterEach(() => {
    // Modal.warning renders into its own root that unmount() does not reach.
    Modal.destroyAll();
  });

  it('lists definitions with group links, layer tags, aux columns and a connection-derived state', async () => {
    renderList();
    const a = (await screen.findByText('res-a')).closest('tr') as HTMLElement;
    expect(getResourceDefinition).toHaveBeenCalledWith(expect.objectContaining({ with_volume_definitions: true }));
    expect(within(a).getByText('rg-1').closest('a')).toHaveAttribute(
      'href',
      '/storage-configuration/resource-groups?resource_groups=rg-1',
    );
    expect(within(a).getByText('DRBD')).toBeInTheDocument();
    expect(within(a).getByText('STORAGE')).toBeInTheDocument();
    // The Aux property becomes a column of its own on wide screens (antd
    // renders the header once more for the horizontal-scroll copy).
    expect(screen.getAllByText('Aux/team').length).toBeGreaterThan(0);
    expect(within(a).getByText('db')).toBeInTheDocument();
    // node-2 reports its link to node-1 as down.
    await waitFor(() => expect(within(rowOf('res-a')).getByText('node-1 Connecting')).toBeInTheDocument());
    expect(within(rowOf('res-b')).getByText('RESIZING')).toBeInTheDocument();
    // A definition without any resource is not OK, it is not placed at all.
    expect(within(rowOf('res-empty')).getByText('No resources')).toBeInTheDocument();
    expect(within(rowOf('res-empty')).queryByText('OK')).not.toBeInTheDocument();
    expect(screen.getByText('Total 3 items')).toBeInTheDocument();
  });

  it('is not OK while a replica disk is not UpToDate, even with every connection up', async () => {
    const drbd = { layer_data_list: [{ type: 'DRBD' }, { type: 'STORAGE' }] };
    const up = (peer: string) => ({ drbd: { connections: { [peer]: { connected: true } } } });
    vi.mocked(getResources).mockResolvedValue({
      data: [
        { name: 'res-a', node_name: 'node-1', flags: [], layer_object: up('node-2'), volumes: [volume(drbd)] },
        {
          name: 'res-a',
          node_name: 'node-2',
          flags: [],
          layer_object: up('node-1'),
          volumes: [volume({ ...drbd, state: { disk_state: 'Inconsistent' } })],
        },
        {
          name: 'res-b',
          node_name: 'node-1',
          flags: [],
          layer_object: { drbd: { connections: {} } },
          volumes: [
            volume({
              ...drbd,
              state: {
                disk_state: 'Inconsistent',
                replication_states: { 'node-2': { replication_state: 'SyncTarget', done_percentage: 42.5 } },
              },
            }),
          ],
        },
      ],
    } as never);
    vi.mocked(getResourceDefinition).mockResolvedValue({
      data: definitions.map((d) => ({
        ...d,
        volume_definitions: d.volume_definitions.map((v) => ({ ...v, flags: [] })),
      })),
    } as never);
    renderList();
    await screen.findByText('res-a');

    const stateA = await waitFor(() => within(rowOf('res-a')).getByText('node-2 Inconsistent'));
    expect(stateA.closest('[data-tone]')).toHaveAttribute('data-tone', 'danger');
    expect(within(rowOf('res-a')).queryByText('OK')).not.toBeInTheDocument();
    // A sync heals by itself: shown with its progress, as a warning.
    const stateB = within(rowOf('res-b')).getByText('node-1 SyncTarget 42.50%');
    expect(stateB.closest('[data-tone]')).toHaveAttribute('data-tone', 'warning');
  });

  it('filters by name, by aux property value and by resource group', async () => {
    renderList();
    await screen.findByText('res-a');
    const search = screen.getByPlaceholderText('Search by resource name or aux property value');

    fireEvent.change(search, { target: { value: 'res-b' } });
    await waitFor(() => expect(screen.queryByText('res-a')).not.toBeInTheDocument());
    expect(screen.getByText('res-b')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'db' } });
    await waitFor(() => expect(screen.getByText('res-a')).toBeInTheDocument());
    expect(screen.queryByText('res-b')).not.toBeInTheDocument();

    // One character is not a search.
    fireEvent.change(search, { target: { value: 'r' } });
    await waitFor(() => expect(screen.getByText('res-b')).toBeInTheDocument());

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]);
    fireEvent.click(await screen.findByText('rg-2', { selector: '.ant-select-item-option-content' }));
    await waitFor(() => expect(screen.queryByText('res-a')).not.toBeInTheDocument());
    expect(screen.getByText('res-b')).toBeInTheDocument();
    expect(screen.queryByText('res-empty')).not.toBeInTheDocument();
  });

  it('seeds the search from ?resource= and reset clears it', async () => {
    renderList('/storage-configuration/resource-overview?resource=res-b');
    expect(await screen.findByText('res-b')).toBeInTheDocument();
    expect(screen.queryByText('res-a')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('res-a')).toBeInTheDocument();
  });

  it('expands a definition into one row per node with size, pool, device, connection and primary', async () => {
    renderList();
    await screen.findByText('res-a');
    await waitFor(() => expect(within(rowOf('res-a')).getByText('node-1 Connecting')).toBeInTheDocument());
    const expanded = await expandRow('res-a');

    const n1 = nodeRowIn(expanded, 'node-1');
    expect(within(n1).getByText('2.00 GiB / 4.00 GiB (50.00%)')).toBeInTheDocument();
    expect(within(n1).getByText('pool-a').closest('a')).toHaveAttribute(
      'href',
      '/inventory/storage-pools?storage_pools=pool-a',
    );
    expect(within(n1).getByText('/dev/drbd1000')).toBeInTheDocument();
    expect(within(n1).getByText('OK')).toBeInTheDocument();
    expect(within(n1).getByText('Primary')).toBeInTheDocument();
    expect(n1).toHaveClass('ant-table-row-primary');

    const n2 = nodeRowIn(expanded, 'node-2');
    expect(within(n2).getByText('node-1 Connecting')).toBeInTheDocument();
    expect(within(n2).queryByText('Primary')).not.toBeInTheDocument();
  });

  it('surfaces definition_size_kib and flags usable_size_kib when smaller than definition size', async () => {
    vi.mocked(getResources).mockResolvedValue({
      data: [
        {
          name: 'res-a',
          node_name: 'node-1',
          flags: [],
          state: { in_use: true },
          volumes: [
            {
              volume_number: 0,
              allocated_size_kib: 2 * GIB,
              definition_size_kib: 8 * GIB,
              usable_size_kib: 4 * GIB,
              storage_pool_name: 'pool-a',
              device_path: '/dev/drbd1000',
              state: { disk_state: 'UpToDate' },
            },
          ],
        },
      ],
    } as never);

    renderList();
    await screen.findByText('res-a');
    const expanded = await expandRow('res-a');
    const n1 = nodeRowIn(expanded, 'node-1');
    expect(within(n1).getByText('2.00 GiB / 8.00 GiB (25.00%)')).toBeInTheDocument();
    expect(within(n1).getByText('Usable Size: 4.00 GiB')).toBeInTheDocument();
  });

  it('the stats icon warns without Grafana and navigates with it', async () => {
    const { unmount } = renderList();
    await screen.findByText('res-a');
    let expanded = await expandRow('res-a');
    fireEvent.click(within(nodeRowIn(expanded, 'node-1')).getByRole('img', { name: 'line-chart' }));
    expect((await screen.findAllByText('Grafana Dashboard Not Enabled')).length).toBeGreaterThan(0);
    expect(navigate).not.toHaveBeenCalled();
    Modal.destroyAll();
    unmount();

    grafanaEnabled = true;
    renderList();
    await screen.findByText('res-a');
    expanded = await expandRow('res-a');
    fireEvent.click(within(nodeRowIn(expanded, 'node-1')).getByRole('img', { name: 'line-chart' }));
    expect(navigate).toHaveBeenCalledWith('/stats/node-1/res-a');
  });

  describe('per-node actions', () => {
    it('removes the disk of a diskful node and adds one to a diskless node, after confirm', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');

      let menu = await openMenuIn(nodeRowIn(expanded, 'node-1'));
      fireEvent.click(within(menu).getByText('Remove Disk'));
      expect(await screen.findByText('Are you sure to toggle this resource?')).toBeInTheDocument();
      await confirmYes();
      await waitFor(() => expect(toggleResource).toHaveBeenCalledWith('res-a', 'node-1', 'to_diskless'));

      fireEvent.mouseLeave(within(nodeRowIn(expanded, 'node-1')).getByRole('img', { name: 'more' }));
      menu = await openMenuIn(nodeRowIn(expanded, 'node-2'));
      fireEvent.click(within(menu).getByText('Add Disk'));
      await confirmYes();
      await waitFor(() => expect(toggleResource).toHaveBeenCalledWith('res-a', 'node-2', 'to_diskful'));
    });

    it('deletes the resource from one node after confirm and refetches', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-2'));
      fireEvent.click(within(menu).getByText('Delete'));
      expect(
        await screen.findByText('Are you sure you want to delete resource res-a on node node-2?'),
      ).toBeInTheDocument();
      expect(deleteResource).not.toHaveBeenCalled();
      const before = vi.mocked(getResources).mock.calls.length;
      const rdBefore = vi.mocked(getResourceDefinition).mock.calls.length;
      await confirmYes();
      await waitFor(() => expect(deleteResource).toHaveBeenCalledWith('res-a', 'node-2'));
      await waitFor(() => expect(vi.mocked(getResources).mock.calls.length).toBeGreaterThan(before));
      await waitFor(() => expect(getResourceDefinition).toHaveBeenCalledTimes(rdBefore + 1));
      expect(deleteResource).toHaveBeenCalledTimes(1);
    });

    it('offers no delete on the node a resource is Primary on', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      expect(within(nodeRowIn(expanded, 'node-1')).getByText('Primary')).toBeInTheDocument();
      expect(within(nodeRowIn(expanded, 'node-1')).queryByText('Open')).toBeNull();
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-1'));
      const del = within(menu).getByText('Delete').closest('li') as HTMLElement;
      expect(del).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(within(menu).getByText('Delete'));
      expect(screen.queryByText('Are you sure you want to delete resource res-a on node node-1?')).toBeNull();
      expect(deleteResource).not.toHaveBeenCalled();
    });

    it('tags a Secondary whose device is open, and offers no delete there', async () => {
      renderList();
      await screen.findByText('res-b');
      const expanded = await expandRow('res-b');
      const row = nodeRowIn(expanded, 'node-1');
      expect(within(row).getByText('Open')).toBeInTheDocument();
      expect(within(row).queryByText('Primary')).toBeNull();
      fireEvent.mouseEnter(within(row).getByText('Open'));
      expect(await screen.findByText(/The DRBD device is open on this node/)).toBeInTheDocument();
      const menu = await openMenuIn(row);
      expect(within(menu).getByText('Delete').closest('li')).toHaveAttribute('aria-disabled', 'true');
    });

    it('migrates the disk to another node', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-1'));
      fireEvent.click(within(menu).getByText('Migrate'));

      const dialog = await findDialog('Migrate Resource');
      expect(within(dialog).getByDisplayValue('node-1')).toBeDisabled();
      expect(within(dialog).getByDisplayValue('res-a')).toBeDisabled();
      fireEvent.mouseDown(within(dialog).getByRole('combobox'));
      // The source node is not a target.
      const targets = await screen.findAllByText(/^node-/, { selector: '.ant-select-item-option-content' });
      expect(targets.map((t) => t.textContent)).toEqual(['node-2', 'node-3']);
      fireEvent.click(targets[1]);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));

      await waitFor(() =>
        expect(resourceMigration).toHaveBeenCalledWith({ resource: 'res-a', fromnode: 'node-1', node: 'node-3' }),
      );
    });

    it('creates a snapshot through the snapshot API', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-1'));
      fireEvent.click(within(menu).getByText('Snapshot'));
      const dialog = await findDialog('Create Snapshot');
      fireEvent.change(within(dialog).getByPlaceholderText('Please input snapshot name here...'), {
        target: { value: 'snap-1' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(createSnapshot).toHaveBeenCalledWith('res-a', { name: 'snap-1' }));
    });

    it('keeps the snapshot dialog open with the name when the controller refuses it', async () => {
      vi.mocked(createSnapshot).mockResolvedValue({
        error: [{ ret_code: -1, message: 'snapshot name already in use' }],
      } as never);
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-1'));
      fireEvent.click(within(menu).getByText('Snapshot'));
      const dialog = await findDialog('Create Snapshot');
      const input = within(dialog).getByPlaceholderText('Please input snapshot name here...');
      fireEvent.change(input, { target: { value: 'snap-1' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
      await waitFor(() => expect(createSnapshot).toHaveBeenCalledTimes(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(await findDialog('Create Snapshot')).toBeVisible();
      expect(input).toHaveValue('snap-1');
    });

    it('edits the resource properties of that node', async () => {
      renderList();
      await screen.findByText('res-a');
      const expanded = await expandRow('res-a');
      const menu = await openMenuIn(nodeRowIn(expanded, 'node-2'));
      fireEvent.click(within(menu).getByText('Properties'));
      fireEvent.click(await screen.findByTestId('property-form-resource'));
      await waitFor(() =>
        expect(resourceModify).toHaveBeenCalledWith('res-a', 'node-2', { override_props: { 'Aux/k': 'v' } }),
      );
    });
  });

  describe('per-definition actions', () => {
    it('opens the edit page of the definition in the current mode', async () => {
      const { unmount } = renderList();
      await screen.findByText('res-a');
      let menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Edit'));
      expect(navigate).toHaveBeenCalledWith('/storage-configuration/resource-definitions/res-a/edit');
      unmount();

      uiMode = UIMode.HCI;
      renderList();
      await screen.findByText('res-a');
      menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Edit'));
      expect(navigate).toHaveBeenLastCalledWith('/hci/storage-configuration/resource-definitions/res-a/edit');
    });

    it('opens "add to node" for the definition', async () => {
      renderList();
      await screen.findByText('res-a');
      const menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Add Resource to Node'));
      expect(await screen.findByText('Add Resource to Node - res-a')).toBeInTheDocument();
    });

    it('adjusts the resource group after confirm', async () => {
      renderList();
      await screen.findByText('res-a');
      const menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Adjust'));
      expect(await screen.findByText('Are you sure to adjust this resource?')).toBeInTheDocument();
      await confirmYes();
      await waitFor(() => expect(adjustResourceGroup).toHaveBeenCalledWith({ resource_group: 'rg-1' }));
    });

    it('opens the resize dialog and the clone dialog', async () => {
      renderList();
      await screen.findByText('res-a');
      let menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Resize'));
      expect(await screen.findByText('resize-modal:res-a')).toBeInTheDocument();

      fireEvent.mouseLeave(within(rowOf('res-a')).getByRole('img', { name: 'more' }));
      menu = await openMenuIn(rowOf('res-b'));
      fireEvent.click(within(menu).getByText('Clone'));
      expect(await screen.findByPlaceholderText('Input clone name')).toBeInTheDocument();
    });

    it('submits definition and volume-definition properties to the right endpoints', async () => {
      renderList();
      await screen.findByText('res-a');
      let menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Resource Definition Properties'));
      fireEvent.click(await screen.findByTestId('property-form-resource-definition'));
      await waitFor(() =>
        expect(updateResourceDefinition).toHaveBeenCalledWith('res-a', { override_props: { 'Aux/k': 'v' } }),
      );

      fireEvent.mouseLeave(within(rowOf('res-a')).getByRole('img', { name: 'more' }));
      menu = await openMenuIn(rowOf('res-a'));
      fireEvent.click(within(menu).getByText('Volume Definition Properties'));
      fireEvent.click(await screen.findByTestId('property-form-volume-definition'));
      await waitFor(() =>
        expect(updateVolumeDefinition).toHaveBeenCalledWith('res-a', 0, { override_props: { 'Aux/k': 'v' } }),
      );
    });

    it('offers no volume-definition properties for a definition without volumes', async () => {
      renderList();
      await screen.findByText('res-empty');
      const menu = await openMenuIn(rowOf('res-empty'));

      // Reading volumeDefinitions[0] of it used to throw a TypeError on click.
      const item = within(menu).getByText('Volume Definition Properties').closest('li') as HTMLElement;
      expect(item).toHaveClass('ant-dropdown-menu-item-disabled');
      fireEvent.click(item);
      expect(screen.queryByTestId('property-form-volume-definition')).toBeNull();
    });

    it('deletes the definition after confirm', async () => {
      renderList();
      await screen.findByText('res-b');
      const menu = await openMenuIn(rowOf('res-b'));
      fireEvent.click(within(menu).getByText('Delete'));
      expect(await screen.findByText('Are you sure you want to delete resource definition res-b?')).toBeInTheDocument();
      expect(deleteResourceDefinition).not.toHaveBeenCalled();
      const before = vi.mocked(getResourceDefinition).mock.calls.length;
      await confirmYes();
      await waitFor(() => expect(deleteResourceDefinition).toHaveBeenCalledWith('res-b'));
      await waitFor(() => expect(getResourceDefinition).toHaveBeenCalledTimes(before + 1));
      expect(deleteResourceDefinition).toHaveBeenCalledTimes(1);
    });

    it('greys out the definition row while its delete is in flight', async () => {
      let finish: (v: unknown) => void = () => {};
      vi.mocked(deleteResourceDefinition).mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
      renderList();
      await screen.findByText('res-b');
      const menu = await openMenuIn(rowOf('res-b'));
      fireEvent.click(within(menu).getByText('Delete'));
      await confirmYes();

      await waitFor(() => expect(rowOf('res-b')).toHaveClass('opacity-50'));
      expect(rowOf('res-a')).not.toHaveClass('opacity-50');

      finish(ok);
      await waitFor(() => expect(rowOf('res-b')).not.toHaveClass('opacity-50'));
    });
  });

  it('the Advanced menu leads to the create pages of the current mode', async () => {
    const { unmount } = renderList();
    await screen.findByText('res-a');
    fireEvent.mouseEnter(screen.getByRole('button', { name: /Advanced/ }));
    fireEvent.click(await screen.findByText('Create Resource Definition'));
    expect(navigate).toHaveBeenCalledWith('/storage-configuration/resource-definitions/create');
    fireEvent.click(screen.getByText('Create Resource'));
    expect(navigate).toHaveBeenLastCalledWith('/storage-configuration/resources/create');
    expect(screen.getByText('create-volume-definition')).toBeInTheDocument();
    unmount();

    uiMode = UIMode.HCI;
    renderList();
    await screen.findByText('res-a');
    fireEvent.mouseEnter(screen.getByRole('button', { name: /Advanced/ }));
    fireEvent.click(await screen.findByText('Create Resource'));
    expect(navigate).toHaveBeenLastCalledWith('/hci/storage-configuration/resources/create');
  });

  it('shows an empty table when there are no definitions', async () => {
    vi.mocked(getResourceDefinition).mockResolvedValue({ data: [] } as never);
    vi.mocked(getResources).mockResolvedValue({ data: [] } as never);
    renderList();
    expect((await screen.findAllByText('No data')).length).toBeGreaterThan(0);
  });
});
