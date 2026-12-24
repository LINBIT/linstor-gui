// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { test, expect, pick, toast, type Page } from '../fixtures';

const rowWith = (page: Page, ...cells: string[]) => {
  let rows = page.getByRole('row');
  for (const name of cells) rows = rows.filter({ has: page.getByRole('cell', { name, exact: true }) });
  return rows;
};

const deleteFromRowMenu = async (page: Page, ...cells: string[]) => {
  await rowWith(page, ...cells)
    .getByRole('img', { name: 'more' })
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('tooltip').getByRole('button', { name: 'Yes' }).click();
};

// Searched for: other tests add pools too, and the list has pages.
const searchPools = async (page: Page, name: string) => {
  await page.getByPlaceholder('Storage Pool Name').fill(name);
  await page.getByRole('button', { name: 'Search' }).click();
};

test('a node is added, listed and deleted', async ({ page }) => {
  // From the list, as a user gets there: the form goes back when it is done.
  await page.goto('#/inventory/nodes');
  await page.goto('#/inventory/nodes/create');
  await page.getByLabel('Name', { exact: true }).fill('e2e-node');
  await page.getByLabel('IP', { exact: true }).fill('10.0.9.9');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "New node 'e2e-node' registered.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/nodes$/);
  await expect(rowWith(page, 'e2e-node')).toBeVisible();

  await deleteFromRowMenu(page, 'e2e-node');
  await expect(toast(page, "Node 'e2e-node' deleted.")).toBeVisible();
  await expect(rowWith(page, 'e2e-node')).toHaveCount(0);
});

test('a node of an SSL cluster is added with an SSL connection on its port', async ({ page }) => {
  await page.goto('#/inventory/nodes');
  await page.goto('#/inventory/nodes/create');
  await page.getByLabel('Name', { exact: true }).fill('e2e-ssl');
  await page.getByLabel('IP', { exact: true }).fill('10.0.9.10');
  // The mock's nodes use PLAIN, so the form opens on PLAIN; picking SSL moves the port.
  await expect(page.getByRole('radio', { name: 'Plain' })).toBeChecked();
  await page.getByText('SSL', { exact: true }).click();
  await expect(page.getByLabel('Port', { exact: true })).toHaveValue('3367');

  const request = page.waitForRequest((r) => r.method() === 'POST' && /\/v1\/nodes$/.test(r.url()));
  await page.getByRole('button', { name: 'Submit' }).click();
  expect((await request).postDataJSON().net_interfaces).toEqual([
    { name: 'default', address: '10.0.9.10', satellite_port: 3367, satellite_encryption_type: 'SSL', is_active: true },
  ]);
  await expect(toast(page, "New node 'e2e-ssl' registered.")).toBeVisible();

  // Read back from the controller: the node's edit form shows the SSL connection.
  await page.goto('#/inventory/nodes/edit/e2e-ssl');
  await expect(page.getByLabel('IP', { exact: true })).toHaveValue('10.0.9.10');
  await expect(page.getByRole('radio', { name: 'SSL' })).toBeChecked();
  await expect(page.getByLabel('Port', { exact: true })).toHaveValue('3367');

  await page.goto('#/inventory/nodes');
  await deleteFromRowMenu(page, 'e2e-ssl');
  await expect(toast(page, "Node 'e2e-ssl' deleted.")).toBeVisible();
});

test('a node whose name is taken is refused, and the form keeps what was typed', async ({ page }) => {
  await page.goto('#/inventory/nodes');
  await page.goto('#/inventory/nodes/create');
  await page.getByLabel('Name', { exact: true }).fill('node01');
  await page.getByLabel('IP', { exact: true }).fill('10.0.9.9');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "A node with the name 'node01' already exists.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/nodes\/create$/);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('node01');
});

test('a node is evacuated from the list and restored from its detail page', async ({ page }) => {
  await page.goto('#/inventory/nodes');
  await rowWith(page, 'node02').getByRole('img', { name: 'more' }).click();
  await page.getByRole('menuitem', { name: 'Evacuate' }).click();

  const evacuateDialog = page.getByRole('dialog', { name: 'Evacuate node node02' });
  await expect(evacuateDialog).toBeVisible();
  await pick(page, 'Target nodes', 'node03');
  await page.keyboard.press('Escape');

  const evacuateRequest = page.waitForRequest(
    (r) => r.method() === 'PUT' && /\/v1\/nodes\/node02\/evacuate$/.test(r.url()),
  );
  await evacuateDialog.getByRole('button', { name: 'Evacuate' }).click();
  expect((await evacuateRequest).postDataJSON()).toEqual({ target: ['node03'] });
  await expect(toast(page, "Node 'node02' started to evacuate.")).toBeVisible();
  await expect(rowWith(page, 'node02')).toContainText('EVACUATE');

  await page.goto('#/inventory/nodes/node02');
  await expect(page.getByText('EVACUATE', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).click();

  const restoreDialog = page.getByRole('dialog', { name: 'Restore node node02' });
  await expect(restoreDialog).toBeVisible();
  await restoreDialog.getByLabel('Delete resources on this node').check();

  const restoreRequest = page.waitForRequest(
    (r) => r.method() === 'PUT' && /\/v1\/nodes\/node02\/restore$/.test(r.url()),
  );
  await restoreDialog.getByRole('button', { name: 'Restore' }).click();
  expect((await restoreRequest).postDataJSON()).toEqual({ delete_resources: true, delete_snapshots: false });
  await expect(toast(page, "Node 'node02' restored.")).toBeVisible();
  await expect(page.getByText('EVACUATE', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Evacuate' })).toBeVisible();
});

test('an offline node can be evicted, restored, and reconnected', async ({ page }) => {
  await page.goto('#/inventory/nodes');
  await page.goto('#/inventory/nodes/create');
  await page.getByLabel('Name', { exact: true }).fill('e2e-offline');
  await page.getByLabel('IP', { exact: true }).fill('10.0.9.11');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "New node 'e2e-offline' registered.")).toBeVisible();

  // Newly created nodes in the workflow mock start OFFLINE, so Evict is available.
  await rowWith(page, 'e2e-offline').getByRole('img', { name: 'more' }).click();
  await page.getByRole('menuitem', { name: 'Evict' }).click();
  const evictRequest = page.waitForRequest(
    (r) => r.method() === 'PUT' && /\/v1\/nodes\/e2e-offline\/evict$/.test(r.url()),
  );
  await page.getByRole('tooltip').getByRole('button', { name: 'Yes' }).click();
  await evictRequest;
  await expect(toast(page, "Node 'e2e-offline' evicted.")).toBeVisible();
  await expect(rowWith(page, 'e2e-offline')).toContainText('EVICTED');

  await page.goto('#/inventory/nodes/e2e-offline');
  await expect(page.getByText('EVICTED', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Evict' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Restore' }).click();
  const restoreDialog = page.getByRole('dialog', { name: 'Restore node e2e-offline' });
  await restoreDialog.getByRole('button', { name: 'Restore' }).click();
  await expect(toast(page, "Node 'e2e-offline' restored.")).toBeVisible();

  const reconnectRequest = page.waitForRequest(
    (r) => r.method() === 'PUT' && /\/v1\/nodes\/e2e-offline\/reconnect$/.test(r.url()),
  );
  await page.getByRole('button', { name: 'Reconnect' }).click();
  await reconnectRequest;
  await expect(toast(page, 'Nodes [e2e-offline] will be reconnected.')).toBeVisible();
  await expect(page.getByText('Online', { exact: true })).toBeVisible();

  await page.goto('#/inventory/nodes');
  await deleteFromRowMenu(page, 'e2e-offline');
  await expect(toast(page, "Node 'e2e-offline' deleted.")).toBeVisible();
});

test('node list refreshes from SSE when a node is evacuated and restored outside the page', async ({
  page,
  request,
  mockURL,
}) => {
  const sseConnected = page.waitForResponse((res) => res.url().includes('/v1/events/nodes') && res.status() === 200);
  await page.goto('#/inventory/nodes');
  await expect(rowWith(page, 'node02')).toBeVisible();
  await sseConnected;

  // Trigger evacuation out-of-band directly against the controller API: the open
  // list should update via SSE well before its 10 s polling interval.
  const evacuateRes = await request.put(`${mockURL}/v1/nodes/node02/evacuate`, { data: {} });
  expect(evacuateRes.ok()).toBe(true);
  await expect(rowWith(page, 'node02')).toContainText('EVACUATE', { timeout: 3000 });

  const restoreRes = await request.put(`${mockURL}/v1/nodes/node02/restore`, { data: {} });
  expect(restoreRes.ok()).toBe(true);
  await expect(rowWith(page, 'node02')).not.toContainText('EVACUATE', { timeout: 3000 });
});

test('a storage pool is created on a new device, listed and deleted', async ({ page }) => {
  await page.goto('#/inventory/storage-pools');
  await page.goto('#/inventory/storage-pools/create');
  await page.getByLabel('Storage Pool Name').fill('e2esp');
  // Several nodes and several devices can be picked, so each list stays open.
  await pick(page, 'Node', 'node01');
  await page.keyboard.press('Escape');
  await pick(page, 'Device Path', '/dev/sdb');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "Successfully created storage pool 'e2esp' on node 'node01'.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/storage-pools$/);
  await searchPools(page, 'e2esp');
  await expect(rowWith(page, 'e2esp', 'node01')).toBeVisible();

  await deleteFromRowMenu(page, 'e2esp', 'node01');
  await expect(toast(page, "Storage pool 'e2esp' on node 'node01' deleted.")).toBeVisible();
  await expect(rowWith(page, 'e2esp', 'node01')).toHaveCount(0);
});

test('a storage pool is created over two new devices', async ({ page }) => {
  await page.goto('#/inventory/storage-pools');
  await page.goto('#/inventory/storage-pools/create');
  await page.getByLabel('Storage Pool Name').fill('e2etwo');
  await pick(page, 'Node', 'node03');
  await page.keyboard.press('Escape');
  await pick(page, 'Device Path', '/dev/sdb');
  await pick(page, 'Device Path', '/dev/sdc');
  await page.keyboard.press('Escape');
  const request = page.waitForRequest((r) => r.method() === 'POST' && /\/v1\/physical-storage\/node03$/.test(r.url()));
  await page.getByRole('button', { name: 'Submit' }).click();
  // One pool over both devices, not one per device.
  expect((await request).postDataJSON().device_paths).toEqual(['/dev/sdb', '/dev/sdc']);
  await expect(toast(page, "Successfully created storage pool 'e2etwo' on node 'node03'.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/storage-pools$/);
  await searchPools(page, 'e2etwo');
  await expect(rowWith(page, 'e2etwo', 'node03')).toBeVisible();
});

test('a storage pool is created from an existing volume group on two nodes', async ({ page }) => {
  await page.goto('#/inventory/storage-pools');
  await page.goto('#/inventory/storage-pools/create');
  await page.getByText('Existing Device').click();
  await page.getByLabel('Storage Pool Name').fill('e2evg');
  // A pool on each of them.

  await pick(page, 'Node', 'node02');
  await pick(page, 'Node', 'node03');
  await page.keyboard.press('Escape');
  await page.getByLabel('Volume Group/Thin Pool').fill('vg_e2e');
  await page.getByRole('button', { name: 'Submit' }).click();
  // One pool per node, and one step back to the list (not one per node).
  await expect(toast(page, "New storage pool 'e2evg' on node 'node02' registered.")).toBeVisible();
  await expect(toast(page, "New storage pool 'e2evg' on node 'node03' registered.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/storage-pools$/);
  await searchPools(page, 'e2evg');
  await expect(rowWith(page, 'e2evg', 'node02')).toBeVisible();
  await expect(rowWith(page, 'e2evg', 'node03')).toBeVisible();
});

test('a diskless storage pool is created without a volume group', async ({ page }) => {
  await page.goto('#/inventory/storage-pools');
  await page.goto('#/inventory/storage-pools/create');
  await page.getByText('Existing Device').click();
  await page.getByLabel('Storage Pool Name').fill('e2edl');
  await pick(page, 'Node', 'node02');
  await page.keyboard.press('Escape');
  await pick(page, 'Type', 'DISKLESS');
  // Nothing backs a diskless pool, so there is nothing to name.
  await expect(page.getByLabel('Volume Group/Thin Pool')).toHaveCount(0);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "New storage pool 'e2edl' on node 'node02' registered.")).toBeVisible();
  await expect(page).toHaveURL(/#\/inventory\/storage-pools$/);
  await searchPools(page, 'e2edl');
  await expect(rowWith(page, 'e2edl', 'node02')).toContainText('DISKLESS');
});

test('a ZFS storage pool is created on a new device', async ({ page }) => {
  await page.goto('#/inventory/storage-pools');
  await page.goto('#/inventory/storage-pools/create');
  await page.getByLabel('Storage Pool Name').fill('e2ezfs');
  await pick(page, 'Node', 'node02');
  await page.keyboard.press('Escape');
  await pick(page, 'Type', 'ZFS');
  await pick(page, 'Device Path', '/dev/sdc');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(toast(page, "Successfully created storage pool 'e2ezfs' on node 'node02'.")).toBeVisible();
  await searchPools(page, 'e2ezfs');
  await expect(rowWith(page, 'e2ezfs', 'node02')).toContainText('ZFS');
});
