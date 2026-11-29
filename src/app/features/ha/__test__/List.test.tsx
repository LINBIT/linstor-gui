// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { message } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// The DRBD Reactor page on real antd and a real query client; the LINSTOR
// transport and the drbd-reactorctl exec calls are mocked at the api module.

vi.mock('../api', () => ({
  getHAResourceDefinitions: vi.fn(),
  listFiles: vi.fn(),
  getFileContent: vi.fn(),
  createFile: vi.fn(),
  deployFile: vi.fn(),
  getDrbdReactorStatus: vi.fn(),
  evictDrbdReactor: vi.fn(),
  disableDrbdReactor: vi.fn(),
  enableDrbdReactor: vi.fn(),
  restartDrbdReactor: vi.fn(),
  deleteFile: vi.fn(),
  undeployFile: vi.fn(),
}));

vi.mock('@app/features/resource/api', () => ({
  getResources: vi.fn(),
}));

const clusterNodes = vi.hoisted(() => ({ names: ['node-a', 'node-b'] }));
vi.mock('@app/features/node/hooks/useNode', () => ({
  useNodes: () => ({ data: clusterNodes.names.map((name) => ({ name })), isLoading: false }),
}));

// Poll fast, so waiting for a node to start its services takes milliseconds, not seconds.
vi.mock('../haStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../haStatus')>()),
  REACTOR_STATUS_POLL_MS: 50,
}));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

import {
  getHAResourceDefinitions,
  listFiles,
  getFileContent,
  deployFile,
  getDrbdReactorStatus,
  evictDrbdReactor,
  disableDrbdReactor,
  enableDrbdReactor,
  deleteFile,
  undeployFile,
} from '../api';
import { getResources } from '@app/features/resource/api';
import type { DrbdReactorFailure, DrbdReactorStatus } from '../api';
import { List } from '../List';

const MYSQL_KEY = 'files/etc/drbd-reactor.d/mysql.toml';
const MYSQL_PATH = '/etc/drbd-reactor.d/mysql.toml';
const STOPPED_KEY = 'files/etc/drbd-reactor.d/stopped.toml';

const resourceDefinitions = [
  { name: 'ha-mysql', uuid: 'u-mysql', props: { [MYSQL_KEY]: '' } },
  { name: 'ha-stopped', uuid: 'u-stopped', props: { [STOPPED_KEY]: '' } },
  { name: 'plain-rd', uuid: 'u-plain', props: { 'Aux/x': '1' } },
];

const mysqlPromoter = (status: 'active' | 'inactive') => ({
  drbd_resource: 'ha-mysql',
  path: MYSQL_PATH,
  primary_on: 'node-a',
  status,
  target: { name: 'drbd-services@ha-mysql.target', status, freezer: 'running' },
  dependencies: [
    { name: 'var-lib-mysql.mount', status, freezer: 'running' },
    { name: 'mysql.service', status, freezer: 'running' },
  ],
});

const runningStatus: Record<string, DrbdReactorStatus> = {
  'node-a': { promoter: [mysqlPromoter('active')] },
  'node-b': { promoter: [mysqlPromoter('inactive')] },
};

const stoppedStatus: Record<string, DrbdReactorStatus> = {
  'node-a': { promoter: [] },
  'node-b': { promoter: [] },
};

const resourcesView: Record<string, unknown[]> = {
  'ha-mysql': [
    { name: 'ha-mysql', node_name: 'node-a', state: { in_use: true } },
    { name: 'ha-mysql', node_name: 'node-b', state: { in_use: false } },
  ],
  'ha-stopped': [{ name: 'ha-stopped', node_name: 'node-a', state: { in_use: false } }],
};

const renderList = (entry: string | { pathname: string; state: unknown } = '/reactor') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <List />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

// A row whose evict, stop or start has not settled: Status spins instead of a Running or Stopped tag, and the
// row menu is closed. The Nodes column keeps showing the nodes.
const expectSettling = (name: string) => {
  const row = rowOf(name);
  expect(within(row).getAllByRole('img', { name: 'loading' })).toHaveLength(1);
  expect(within(row).queryByText(/^(Running|Stopped)$/)).toBeNull();
  expect(within(row).getByRole('img', { name: 'more' }).parentElement).toHaveAttribute('aria-disabled', 'true');
};

const highlightedNode = (name: string) =>
  within(rowOf(name))
    .queryAllByText(/^node-/)
    .filter((node) => node.closest('.ant-tag')?.getAttribute('data-tone') === 'highlight')
    .map((node) => node.textContent);

const expectSettled = (name: string) => {
  const row = rowOf(name);
  expect(within(row).queryByRole('img', { name: 'loading' })).toBeNull();
  expect(within(row).getByRole('img', { name: 'more' }).parentElement).not.toHaveAttribute('aria-disabled');
};

// A promise the test resolves itself, to hold a request open while it looks at the page.
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const openRowMenu = async (name: string) => {
  fireEvent.mouseEnter(within(rowOf(name)).getByRole('img', { name: 'more' }));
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

// Modal.confirm renders into its own container; its custom footer buttons are
// plain project Buttons.
const confirmDialogButton = async (name: string) => {
  const dialog = await screen.findByRole('dialog');
  return within(dialog).getByRole('button', { name });
};

// Resolve on the next tick so react-query's dataUpdatedAt lands after the
// timestamp the page records when it starts waiting for a status change.
const later =
  <T,>(value: T) =>
  () =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), 15));

// What getDrbdReactorStatus resolves to: each node's status and the nodes that gave none.
const report = (status: Record<string, DrbdReactorStatus>, failures: DrbdReactorFailure[] = []) => ({
  status,
  failures,
});

describe('DRBD Reactor List', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clusterNodes.names = ['node-a', 'node-b'];
    vi.mocked(getHAResourceDefinitions).mockResolvedValue({ data: resourceDefinitions } as never);
    vi.mocked(listFiles).mockResolvedValue({
      data: [{ path: MYSQL_PATH }, { path: '/etc/drbd-reactor.d/orphan.toml' }, { path: '/etc/other.conf' }],
    } as never);
    vi.mocked(getFileContent).mockResolvedValue({ data: { path: MYSQL_PATH, content: btoa('[[promoter]]') } } as never);
    // The shared resource list: every resource of the cluster.
    vi.mocked(getResources).mockImplementation(async () => ({ data: Object.values(resourcesView).flat() }) as never);
    vi.mocked(getDrbdReactorStatus).mockImplementation(later(report(runningStatus)));
    vi.mocked(evictDrbdReactor).mockResolvedValue([{ node: 'node-a', exit_code: 0, active_node: 'node-b' }] as never);
    vi.mocked(disableDrbdReactor).mockResolvedValue([{ node: 'node-a', exit_code: 0 }] as never);
    vi.mocked(enableDrbdReactor).mockResolvedValue([{ node: 'node-a', exit_code: 0 }] as never);
    for (const fn of [deployFile, deleteFile, undeployFile]) {
      vi.mocked(fn).mockResolvedValue({ data: [] } as never);
    }
  });

  it('lists only resources with a reactor config, with status, nodes and config file', async () => {
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    expect(screen.queryByText('plain-rd')).not.toBeInTheDocument();

    expect(await within(mysql).findByText('Running')).toBeInTheDocument();
    expect(within(rowOf('ha-stopped')).getByText('Stopped')).toBeInTheDocument();

    // Both nodes carry the resource; the active one is the highlighted link.
    expect(await within(mysql).findByText('node-a')).toHaveAttribute('href', '/inventory/nodes/node-a');
    expect(within(mysql).getByText('node-b')).toHaveAttribute('href', '/inventory/nodes/node-b');
    const tagOf = (node: string) => within(mysql).getByText(node).closest('.ant-tag');
    expect(tagOf('node-a')).toHaveAttribute('data-tone', 'highlight');
    expect(tagOf('node-b')).toHaveAttribute('data-tone', 'neutral');

    expect(within(mysql).getByText(MYSQL_PATH)).toBeInTheDocument();
    expect(getDrbdReactorStatus).toHaveBeenCalledWith(['node-a', 'node-b']);
  });

  describe('nodes that give no drbd-reactor status', () => {
    const NOT_FOUND = 'Cannot run program "drbd-reactorctl": Exec failed, error: 2 (No such file or directory)';

    it('names the nodes without drbd-reactor', async () => {
      vi.mocked(getDrbdReactorStatus).mockImplementation(
        later(
          report({ 'node-a': runningStatus['node-a'] }, [
            { node: 'node-b', notInstalled: true, missingResource: false, message: NOT_FOUND },
          ]),
        ),
      );
      renderList();
      expect(await screen.findByText('DRBD Reactor is not installed on: node-b')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Get DRBD Reactor' })).toBeNull();
    });

    it('says so when no node has drbd-reactor', async () => {
      vi.mocked(getDrbdReactorStatus).mockImplementation(
        later(
          report({}, [
            { node: 'node-a', notInstalled: true, missingResource: false, message: NOT_FOUND },
            { node: 'node-b', notInstalled: true, missingResource: false, message: NOT_FOUND },
          ]),
        ),
      );
      renderList();
      expect(
        await screen.findByText(
          'DRBD Reactor is not installed on any node. Install it on the nodes that should run these services.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Get DRBD Reactor' })).toHaveAttribute(
        'href',
        'https://linbit.com/drbd-reactor/',
      );
    });

    it('says once which nodes have a drbd-reactor config for a DRBD resource that does not exist', async () => {
      const MISSING = "Error: 'drbdsetup status' not executed successfully";
      vi.mocked(getDrbdReactorStatus).mockImplementation(
        later(
          report({}, [
            { node: 'node-a', notInstalled: false, missingResource: true, message: MISSING },
            { node: 'node-b', notInstalled: false, missingResource: true, message: MISSING },
          ]),
        ),
      );
      renderList();
      expect(
        await screen.findByText(
          'A DRBD Reactor config names a DRBD resource that does not exist, so no status can be read on: node-a, node-b. Remove that config from /etc/drbd-reactor.d/ or create the resource.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Could not read the DRBD Reactor status|drbdsetup status/)).toBeNull();
      expect(screen.queryByText(/is not installed/)).toBeNull();
    });

    it('shows any other failure with its message', async () => {
      vi.mocked(getDrbdReactorStatus).mockImplementation(
        later(
          report({ 'node-a': runningStatus['node-a'] }, [
            { node: 'node-b', notInstalled: false, missingResource: false, message: 'Error: cannot read config' },
          ]),
        ),
      );
      renderList();
      expect(
        await screen.findByText('Could not read the DRBD Reactor status on node-b: Error: cannot read config'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/is not installed/)).toBeNull();
    });

    it('shows nothing when every node answers', async () => {
      renderList();
      await screen.findByText('ha-mysql');
      await within(rowOf('ha-mysql')).findByText('Running');
      expect(screen.queryByText(/DRBD Reactor is not installed|Could not read the DRBD Reactor status/)).toBeNull();
    });
  });

  it('shows the promoter tree on the status tag', async () => {
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    fireEvent.mouseEnter(await within(mysql).findByText('Running'));
    expect(
      await screen.findByText("Promoter: Resource ha-mysql currently active on node 'node-a'"),
    ).toBeInTheDocument();
    expect(screen.getByText('drbd-services@ha-mysql.target')).toBeInTheDocument();
    expect(screen.getByText(/└─ mysql\.service/)).toBeInTheDocument();
  });

  it('offers to manage reactor files LINSTOR knows but no resource uses', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Manage (1 unmanaged)' }));
    expect(await screen.findByText('Manage HA Configuration')).toBeInTheDocument();

    const [fileSelect, rdSelect] = screen.getAllByRole('combobox');
    fireEvent.mouseDown(fileSelect);
    const files = await screen.findAllByText(/^\/etc\//, { selector: '.ant-select-item-option-content' });
    expect(files.map((f) => f.textContent)).toEqual(['/etc/drbd-reactor.d/orphan.toml']);
    fireEvent.click(files[0]);

    fireEvent.mouseDown(rdSelect);
    fireEvent.click(await screen.findByText('plain-rd', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));

    await waitFor(() => expect(deployFile).toHaveBeenCalledWith('plain-rd', '/etc/drbd-reactor.d/orphan.toml'));
    expect(
      await screen.findByText('"/etc/drbd-reactor.d/orphan.toml" is now managed under resource "plain-rd"'),
    ).toBeInTheDocument();
  });

  it('the eye icon shows the decoded config', async () => {
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    fireEvent.click(within(mysql).getByRole('img', { name: 'eye' }));
    expect(await screen.findByText('[[promoter]]')).toBeInTheDocument();
    expect(getFileContent).toHaveBeenCalledWith(MYSQL_PATH);
    // The modal's X button is also named Close; the footer one is last.
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);
  });

  it('edit navigates to the editor with the config file', async () => {
    renderList();
    await screen.findByText('ha-mysql');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Edit'));
    expect(navigate).toHaveBeenCalledWith(`/reactor/edit/ha-mysql?filePath=${encodeURIComponent(MYSQL_KEY)}`);
  });

  it('evicts from the active node after confirm and reports the new node', async () => {
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Evict'));

    expect(
      await screen.findByText('Evict configuration "mysql" from active node "node-a"? This will trigger failover.'),
    ).toBeInTheDocument();
    expect(evictDrbdReactor).not.toHaveBeenCalled();
    fireEvent.click(await confirmDialogButton('Evict'));

    await waitFor(() => expect(evictDrbdReactor).toHaveBeenCalledWith(['node-a'], 'mysql', true));
    expect(await screen.findByText('"ha-mysql" migrated to node-b')).toBeInTheDocument();
  });

  it('the evict confirm button moves, it does not show the delete icon', async () => {
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Evict'));
    const evict = await confirmDialogButton('Evict');
    expect(evict.querySelector('.anticon-swap')).not.toBeNull();
    // A danger Button without an icon of its own gets the inline trash svg.
    expect(evict.querySelectorAll('svg')).toHaveLength(1);
    fireEvent.click(await confirmDialogButton('Cancel'));
  });

  it('after an evict, reads the status until the node that took over runs the services', async () => {
    // The node that took over reports its services inactive while it starts them, then active.
    const startingStatus: Record<string, DrbdReactorStatus> = {
      'node-a': { promoter: [mysqlPromoter('inactive')] },
      'node-b': { promoter: [{ ...mysqlPromoter('inactive'), primary_on: 'node-b' }] },
    };
    const takenOverStatus: Record<string, DrbdReactorStatus> = {
      'node-a': { promoter: [mysqlPromoter('inactive')] },
      'node-b': { promoter: [{ ...mysqlPromoter('active'), primary_on: 'node-b' }] },
    };
    vi.mocked(getDrbdReactorStatus)
      .mockImplementationOnce(later(report(runningStatus)))
      .mockImplementationOnce(later(report(startingStatus)))
      .mockImplementationOnce(later(report(startingStatus)))
      .mockImplementation(later(report(takenOverStatus)));
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Evict'));
    fireEvent.click(await confirmDialogButton('Evict'));
    expect(await screen.findByText('"ha-mysql" migrated to node-b')).toBeInTheDocument();

    // While node-b starts the services the row shows no in-between Stopped, and node-b, which the evict
    // named, is already the highlighted node.
    expectSettling('ha-mysql');
    expect(highlightedNode('ha-mysql')).toEqual(['node-b']);

    // Then it shows the services running on node-b.
    await waitFor(() => expect(getDrbdReactorStatus).toHaveBeenCalledTimes(4));
    expect(await within(rowOf('ha-mysql')).findByText('Running')).toBeInTheDocument();
    expect(highlightedNode('ha-mysql')).toEqual(['node-b']);
    expectSettled('ha-mysql');
  });

  it('while the evict request runs, the row spins and its menu is closed', async () => {
    const evict = deferred<unknown>();
    vi.mocked(evictDrbdReactor).mockReturnValue(evict.promise as never);
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Evict'));
    fireEvent.click(await confirmDialogButton('Evict'));

    await waitFor(() => expectSettling('ha-mysql'));
    // Where the evict goes is not known yet: node-a stays the highlighted node.
    expect(highlightedNode('ha-mysql')).toEqual(['node-a']);
    // The other row is not affected.
    expect(within(rowOf('ha-stopped')).getByText('Stopped')).toBeInTheDocument();

    await act(async () => evict.resolve([{ node: 'node-a', exit_code: 1, stderr_utf8: 'resource is not active' }]));
    // A refused evict leaves the row as it was.
    expect(await screen.findByText('Evict failed: resource is not active')).toBeInTheDocument();
    expectSettled('ha-mysql');
    expect(within(rowOf('ha-mysql')).getByText('Running')).toBeInTheDocument();
  });

  it('reports an evict the node refused', async () => {
    vi.mocked(evictDrbdReactor).mockResolvedValue([
      { node: 'node-a', exit_code: 1, stderr_utf8: 'resource is not active' },
    ] as never);
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Evict'));
    fireEvent.click(await confirmDialogButton('Evict'));
    expect(await screen.findByText('Evict failed: resource is not active')).toBeInTheDocument();
  });

  it('evict is not offered for a resource that runs nowhere', async () => {
    renderList();
    await screen.findByText('ha-stopped');
    await within(rowOf('ha-stopped')).findByText('Stopped');
    const menu = await openRowMenu('ha-stopped');
    expect(within(menu).getByText('Evict').closest('li')).toHaveClass('ant-dropdown-menu-item-disabled');
  });

  it('stop disables the standby nodes first, then the active one with --now', async () => {
    vi.mocked(getDrbdReactorStatus)
      .mockImplementationOnce(later(report(runningStatus)))
      .mockImplementation(later(report(stoppedStatus)));
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Stop'));
    expect(
      await screen.findByText('Stop configuration "mysql"? This will disable the HA service on all nodes.'),
    ).toBeInTheDocument();
    fireEvent.click(await confirmDialogButton('Stop'));
    await waitFor(() => expectSettling('ha-mysql'));

    await waitFor(() => expect(disableDrbdReactor).toHaveBeenCalledTimes(2));
    expect(vi.mocked(disableDrbdReactor).mock.calls).toEqual([
      [['node-b'], 'mysql', false],
      [['node-a'], 'mysql', true],
    ]);
    expect(await screen.findByText('"ha-mysql" stopped successfully')).toBeInTheDocument();
    expect(await within(rowOf('ha-mysql')).findByText('Stopped')).toBeInTheDocument();
    expectSettled('ha-mysql');
  });

  it('while a stop settles, reads the status of only the nodes the resource is on, every poll', async () => {
    // node-c has no replica of ha-mysql: once the page has read it, the stop never asks it again.
    clusterNodes.names = ['node-a', 'node-b', 'node-c'];
    const withNodeC = (status: Record<string, DrbdReactorStatus>): Record<string, DrbdReactorStatus> => ({
      ...status,
      'node-c': { promoter: [] },
    });
    vi.mocked(getDrbdReactorStatus).mockImplementation(async (nodes: string[]) => {
      const reads = vi.mocked(getDrbdReactorStatus).mock.calls.length;
      // The first two reads of the resource's nodes still show it running, then it is stopped.
      const status = reads <= 3 ? withNodeC(runningStatus) : withNodeC(stoppedStatus);
      return report(Object.fromEntries(nodes.map((node) => [node, status[node]])));
    });
    renderList();
    await within(await screen.findByText('ha-mysql').then((el) => el.closest('tr') as HTMLElement)).findByText(
      'Running',
    );
    expect(getDrbdReactorStatus).toHaveBeenCalledWith(['node-a', 'node-b', 'node-c']);
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Stop'));
    fireEvent.click(await confirmDialogButton('Stop'));

    expect(await screen.findByText('"ha-mysql" stopped successfully')).toBeInTheDocument();
    const polls = vi.mocked(getDrbdReactorStatus).mock.calls.slice(1);
    expect(polls.length).toBeGreaterThanOrEqual(2);
    for (const [nodes] of polls) expect(nodes).toEqual(['node-a', 'node-b']);
    expect(await within(rowOf('ha-mysql')).findByText('Stopped')).toBeInTheDocument();
  });

  it('start enables the config on every cluster node when the reactor does not list it', async () => {
    const startedStatus: Record<string, DrbdReactorStatus> = {
      'node-a': {
        promoter: [
          mysqlPromoter('active'),
          { drbd_resource: 'ha-stopped', path: '', primary_on: 'node-a', status: 'active' },
        ],
      },
      'node-b': { promoter: [mysqlPromoter('inactive')] },
    };
    // The services take a few reads to come up after the enable: the page keeps reading until they do.
    vi.mocked(getDrbdReactorStatus)
      .mockImplementationOnce(later(report(runningStatus)))
      .mockImplementationOnce(later(report(runningStatus)))
      .mockImplementationOnce(later(report(runningStatus)))
      .mockImplementation(later(report(startedStatus)));
    renderList();
    await screen.findByText('ha-stopped');
    await within(rowOf('ha-stopped')).findByText('Stopped');
    const menu = await openRowMenu('ha-stopped');
    fireEvent.click(within(menu).getByText('Start'));
    fireEvent.click(await confirmDialogButton('Start'));
    await waitFor(() => expectSettling('ha-stopped'));

    await waitFor(() => expect(enableDrbdReactor).toHaveBeenCalledWith(['node-a', 'node-b'], 'stopped'));
    expect(await screen.findByText('"ha-stopped" started successfully')).toBeInTheDocument();
    expect(await within(rowOf('ha-stopped')).findByText('Running')).toBeInTheDocument();
    expectSettled('ha-stopped');
  });

  describe('after the editor saved a config', () => {
    const startedStatus: Record<string, DrbdReactorStatus> = {
      'node-a': {
        promoter: [
          mysqlPromoter('active'),
          { drbd_resource: 'ha-stopped', path: '', primary_on: 'node-a', status: 'active' },
        ],
      },
      'node-b': { promoter: [mysqlPromoter('inactive')] },
    };
    const savedConfig = (created: boolean) => ({
      pathname: '/reactor',
      state: { savedReactorConfig: { resourceName: 'ha-stopped', created } },
    });

    it('a new config spins until drbd-reactor runs it, reading the status of every node meanwhile', async () => {
      // drbd-reactor starts the services a few reads after the list opened.
      vi.mocked(getDrbdReactorStatus)
        .mockImplementationOnce(later(report(runningStatus)))
        .mockImplementationOnce(later(report(runningStatus)))
        .mockImplementationOnce(later(report(runningStatus)))
        .mockImplementation(later(report(startedStatus)));
      renderList(savedConfig(true));
      await screen.findByText('ha-stopped');
      // Once the first read is in, ha-mysql shows Running while ha-stopped still spins.
      await within(rowOf('ha-mysql')).findByText('Running');
      expectSettling('ha-stopped');
      // The config is reported on no node yet, so every node is asked.
      await waitFor(() => expect(getDrbdReactorStatus).toHaveBeenCalledWith(['node-a', 'node-b']));

      expect(await within(rowOf('ha-stopped')).findByText('Running')).toBeInTheDocument();
      expectSettled('ha-stopped');
      // Taken once: the state is dropped, so a reload does not wait again.
      expect(navigate).toHaveBeenCalledWith('/reactor', { replace: true, state: null });
      const reads = vi.mocked(getDrbdReactorStatus).mock.calls.length;
      await new Promise((r) => setTimeout(r, 200));
      expect(getDrbdReactorStatus).toHaveBeenCalledTimes(reads);
    });

    it('an edited config shows its status while the list waits for it to run', async () => {
      vi.mocked(getDrbdReactorStatus)
        .mockImplementationOnce(later(report(runningStatus)))
        .mockImplementationOnce(later(report(runningStatus)))
        .mockImplementation(later(report(startedStatus)));
      renderList(savedConfig(false));
      await screen.findByText('ha-stopped');
      // It may have been stopped on purpose: Stopped, not a spinner, until the status says otherwise.
      expect(await within(rowOf('ha-stopped')).findByText('Stopped')).toBeInTheDocument();
      expectSettled('ha-stopped');

      expect(await within(rowOf('ha-stopped')).findByText('Running')).toBeInTheDocument();
    });
  });

  it('a stop that fails leaves the row as it was', async () => {
    vi.mocked(disableDrbdReactor).mockRejectedValue(new Error('connection refused'));
    renderList();
    const mysql = (await screen.findByText('ha-mysql')).closest('tr') as HTMLElement;
    await within(mysql).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Stop'));
    fireEvent.click(await confirmDialogButton('Stop'));

    expect(await screen.findByText(/Failed to stop "ha-mysql"/)).toBeInTheDocument();
    expectSettled('ha-mysql');
    expect(within(rowOf('ha-mysql')).getByText('Running')).toBeInTheDocument();
  });

  it('unmanage undeploys the file but keeps it', async () => {
    renderList();
    await screen.findByText('ha-mysql');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Unmanage'));
    fireEvent.click(await confirmDialogButton('Unmanage'));
    await waitFor(() => expect(undeployFile).toHaveBeenCalledWith('ha-mysql', MYSQL_PATH));
    expect(deleteFile).not.toHaveBeenCalled();
    expect(await screen.findByText('"ha-mysql" is no longer managed by LINSTOR')).toBeInTheDocument();
  });

  it('delete stops the running services, undeploys and then removes the file', async () => {
    renderList();
    await screen.findByText('ha-mysql');
    await within(rowOf('ha-mysql')).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Delete'));
    expect(
      await screen.findByText(
        'Are you sure you want to delete "ha-mysql"? Its services are stopped and the HA configuration file is removed from all nodes.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(await confirmDialogButton('Delete'));
    await waitFor(() => expect(deleteFile).toHaveBeenCalledWith(MYSQL_PATH));
    // drbd-reactor keeps a promoter's services running when its config goes away.
    expect(disableDrbdReactor).toHaveBeenCalledWith(['node-a'], 'mysql', true);
    expect(vi.mocked(disableDrbdReactor).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(undeployFile).mock.invocationCallOrder[0],
    );
    expect(undeployFile).toHaveBeenCalledWith('ha-mysql', MYSQL_PATH);
    expect(await screen.findByText('Deleted ha-mysql')).toBeInTheDocument();
  });

  it('a delete whose services cannot be stopped deletes nothing', async () => {
    act(() => message.destroy());
    vi.mocked(disableDrbdReactor).mockResolvedValue([
      { node: 'node-a', exit_code: 1, stderr_utf8: 'target busy' },
    ] as never);
    renderList();
    await screen.findByText('ha-mysql');
    await within(rowOf('ha-mysql')).findByText('Running');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Delete'));
    fireEvent.click(await confirmDialogButton('Delete'));
    expect(await screen.findByText(/Failed to delete ha-mysql/)).toBeInTheDocument();
    expect(undeployFile).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('a failed undeploy keeps the file and is reported as a failure, not as deleted', async () => {
    // antd's message container is global; drop the previous test's toasts.
    act(() => message.destroy());
    vi.mocked(undeployFile).mockResolvedValue({
      error: [{ ret_code: -1, message: 'resource is in use' }],
    } as never);
    renderList();
    await screen.findByText('ha-mysql');
    const menu = await openRowMenu('ha-mysql');
    fireEvent.click(within(menu).getByText('Delete'));
    fireEvent.click(await confirmDialogButton('Delete'));
    expect(await screen.findByText('Failed to delete ha-mysql: resource is in use')).toBeInTheDocument();
    expect(deleteFile).not.toHaveBeenCalled();
    expect(screen.queryByText('Deleted ha-mysql')).not.toBeInTheDocument();
  });

  it('shows an empty table when nothing is HA-managed', async () => {
    vi.mocked(getHAResourceDefinitions).mockResolvedValue({ data: [resourceDefinitions[2]] } as never);
    vi.mocked(listFiles).mockResolvedValue({ data: [] } as never);
    renderList();
    expect((await screen.findAllByText('No data')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /unmanaged/ })).not.toBeInTheDocument();
  });
});
