// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { test, expect, type Page } from '../fixtures';

// The Dashboard's storage pool chart in a real browser: verifies the visx SVG
// layout, column hover overlay, segment tooltip, and legend highlighting.
// Default scenario: node01..node03, each with storage pools.

/** The e2e tsconfig has no DOM types: just what is read off a bar segment. */
type Classed = { classList: { contains: (name: string) => boolean } };
type Series = { querySelectorAll: (selector: string) => ArrayLike<Classed> };

const chart = (page: Page) => page.locator('.storage-pool-chart');
const xLabels = (page: Page) => chart(page).getByTestId('storage-pool-xaxis-label');
const series = (page: Page) => chart(page).locator('.storage-pool-bar-series .storage-pool-series');
const tooltip = (page: Page) => chart(page).locator('.storage-pool-node-tooltip');
const segmentTooltip = (page: Page) => chart(page).locator('.storage-pool-segment-tooltip');

/** How many bar segments carry the class, and at which node (bar) index each one sits. */
const marked = (page: Page, className: string) =>
  series(page).evaluateAll(
    (all: Series[], cls: string) =>
      all.flatMap((s) =>
        Array.from(s.querySelectorAll('rect'))
          .map((rect, index) => (rect.classList.contains(cls) ? index : -1))
          .filter((index) => index >= 0),
      ),
    className,
  );

/** Moves the pointer into the plot, above the given node's axis label. */
const hoverNode = async (page: Page, index: number) => {
  const label = await xLabels(page).nth(index).boundingBox();
  const plot = await chart(page).getByTestId('storage-pool-plot-area').boundingBox();
  expect(label && plot).toBeTruthy();
  await page.mouse.move(label!.x + label!.width / 2, plot!.y + plot!.height / 2);
};

test.beforeEach(async ({ page }) => {
  await page.goto('#/');
  await expect(xLabels(page)).toHaveCount(3);
  expect((await xLabels(page).allTextContents()).sort()).toEqual(['node01', 'node02', 'node03']);
  await expect
    .poll(async () => (await series(page).first().locator('rect').nth(2).boundingBox())?.height ?? 0)
    .toBeGreaterThan(0);
});

test("hovering a node's column marks that node and shows its pools", async ({ page }) => {
  await hoverNode(page, 1);

  await expect(tooltip(page)).toBeVisible();
  await expect(tooltip(page)).toContainText('Node');
  await expect(xLabels(page).nth(1)).toHaveClass(/storage-pool-hovered-xaxis-label/);
  await expect(xLabels(page).nth(0)).not.toHaveClass(/storage-pool-hovered-xaxis-label/);
  const segments = await marked(page, 'storage-pool-hovered-node-segment');
  expect(segments.length).toBeGreaterThan(0);
  expect(new Set(segments)).toEqual(new Set([1]));
});

test('moving to another node moves the marks with it', async ({ page }) => {
  await hoverNode(page, 0);
  await expect(xLabels(page).nth(0)).toHaveClass(/storage-pool-hovered-xaxis-label/);

  await hoverNode(page, 2);
  await expect(xLabels(page).nth(2)).toHaveClass(/storage-pool-hovered-xaxis-label/);
  await expect(xLabels(page).nth(0)).not.toHaveClass(/storage-pool-hovered-xaxis-label/);
  expect(new Set(await marked(page, 'storage-pool-hovered-node-segment'))).toEqual(new Set([2]));
});

test('leaving the chart clears the marks and the tooltip', async ({ page }) => {
  await hoverNode(page, 1);
  await expect(tooltip(page)).toBeVisible();

  await page.mouse.move(5, 5);
  await expect(tooltip(page)).toHaveCount(0);
  await expect(xLabels(page).nth(1)).not.toHaveClass(/storage-pool-hovered-xaxis-label/);
  expect(await marked(page, 'storage-pool-hovered-node-segment')).toEqual([]);
});

test('hovering a legend entry marks that series on every node, and only that one', async ({ page }) => {
  const item = chart(page).locator('.storage-pool-custom-legend-item').first();
  await item.hover();

  await expect(item).toHaveClass(/is-highlighted/);
  await expect(chart(page)).toHaveClass(/is-legend-hovering/);
  const highlighted = await series(page).evaluateAll((all: Series[]) =>
    all.map(
      (s) =>
        Array.from(s.querySelectorAll('rect')).filter((r) =>
          r.classList.contains('storage-pool-hovered-series-segment'),
        ).length,
    ),
  );
  // One series, all three nodes.
  expect(highlighted.filter((n) => n > 0)).toEqual([3]);

  await page.mouse.move(5, 5);
  await expect(item).not.toHaveClass(/is-highlighted/);
  expect(await marked(page, 'storage-pool-hovered-series-segment')).toEqual([]);
});

test('hovering a figure in the tooltip marks that series at this node only', async ({ page }) => {
  await hoverNode(page, 2);
  const metric = tooltip(page).locator('.storage-pool-node-tooltip-metric').first();
  await metric.hover();

  await expect(metric).toHaveClass(/is-highlighted/);
  // The tooltip keeps the node: moving onto it must not clear the hover.
  await expect(xLabels(page).nth(2)).toHaveClass(/storage-pool-hovered-xaxis-label/);
  expect(await marked(page, 'storage-pool-hovered-series-segment')).toEqual([2]);
});

test('hovering a bar segment shows the floating segment tooltip', async ({ page }) => {
  // Series 1 is the first pool's Free bar (tall enough to target directly).
  const bar = series(page).nth(1).locator('rect').first();
  const box = await bar.boundingBox();
  expect(box && box.height > 10).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);

  await expect(segmentTooltip(page)).toBeVisible();
  await expect(segmentTooltip(page)).toContainText('Free:');
  expect(await marked(page, 'storage-pool-hovered-segment')).toEqual([0]);
});

test('the arrow keys move between the nodes, which read out their figures', async ({ page }) => {
  const nodes = chart(page).getByRole('img', { name: /^node0\d;/ });
  await expect(nodes).toHaveCount(3);

  await nodes.first().focus();
  await expect(tooltip(page)).toBeVisible();
  await expect(xLabels(page).nth(0)).toHaveClass(/storage-pool-hovered-xaxis-label/);

  await page.keyboard.press('ArrowRight');
  await expect(nodes.nth(1)).toBeFocused();
  await expect(nodes.nth(1)).toHaveAccessibleName(/ used, .* free/);
  await expect(xLabels(page).nth(1)).toHaveClass(/storage-pool-hovered-xaxis-label/);

  await page.keyboard.press('Tab');
  await expect(tooltip(page)).toHaveCount(0);
});
