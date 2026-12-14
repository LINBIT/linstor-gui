// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect } from 'vitest';
import { computeChartLayout } from '../chartLayout';
import { NODE_OVERLAY_MAX_WIDTH, NODE_OVERLAY_MIN_WIDTH } from '../constants';
import type { SeriesItem } from '../types';

const sampleSeries: SeriesItem[] = [
  { name: 'pool1 - Used', group: 'pool1', side: 'used', data: [200, 100], color: '#f79133' },
  { name: 'pool1 - Free', group: 'pool1', side: 'free', data: [800, 900], color: 'rgba(247,145,51,0.2)' },
  { name: 'pool2 - Used', group: 'pool2', side: 'used', data: [500, 0], color: '#499bbb' },
  { name: 'pool2 - Free', group: 'pool2', side: 'free', data: [500, 0], color: 'rgba(73,155,187,0.2)' },
  { name: 'Node - Used', group: 'NodeAll', side: 'used', data: [700, 100], color: '#3f3f3f' },
  { name: 'Node - Free', group: 'NodeAll', side: 'free', data: [1300, 900], color: 'rgba(63,63,63,0.2)' },
];

describe('computeChartLayout', () => {
  it('handles empty categories and series gracefully', () => {
    const layout = computeChartLayout([], [], 800, 500);
    expect(layout.seriesBars).toEqual([]);
    expect(layout.nodeRegions).toEqual([]);
    expect(layout.yTicks).toEqual([0]);
  });

  it('places distinct groups side-by-side and stacks free above used within each group', () => {
    const layout = computeChartLayout(['node1', 'node2'], sampleSeries, 900, 500);

    const pool1Used = layout.seriesBars[0].segments[0];
    const pool1Free = layout.seriesBars[1].segments[0];
    const pool2Used = layout.seriesBars[2].segments[0];
    const nodeUsed = layout.seriesBars[4].segments[0];

    // Same group shares x; free sits directly above used (smaller SVG y).
    expect(pool1Free.x).toBe(pool1Used.x);
    expect(pool1Free.width).toBe(pool1Used.width);
    expect(pool1Free.y + pool1Free.height).toBeCloseTo(pool1Used.y, 4);
    expect(pool1Used.y + pool1Used.height).toBeCloseTo(layout.innerHeight, 4);

    // Distinct groups sit side-by-side left to right.
    expect(pool2Used.x).toBeGreaterThan(pool1Used.x + pool1Used.width);
    expect(nodeUsed.x).toBeGreaterThan(pool2Used.x + pool2Used.width);

    // Zero-valued segments collapse to zero height.
    expect(layout.seriesBars[2].segments[1].height).toBe(0);
    expect(layout.seriesBars[3].segments[1].height).toBe(0);
  });

  it('keeps tiny non-zero segments visible with at least 1px height', () => {
    const tinyUsed: SeriesItem[] = [
      { name: 'p - Used', group: 'p', side: 'used', data: [1], color: '#111' },
      { name: 'p - Free', group: 'p', side: 'free', data: [1_000_000_000], color: '#eee' },
    ];
    const layout = computeChartLayout(['n1'], tinyUsed, 800, 300);

    expect(layout.seriesBars[0].segments[0].height).toBeGreaterThanOrEqual(1);
    expect(layout.seriesBars[1].segments[0].y + layout.seriesBars[1].segments[0].height).toBeLessThanOrEqual(
      layout.seriesBars[0].segments[0].y + 0.01,
    );
  });

  it('computes bounded hover regions centered on each node column', () => {
    const layout = computeChartLayout(['node1', 'node2', 'node3'], sampleSeries, 1000, 500);

    expect(layout.nodeRegions).toHaveLength(3);
    expect(layout.nodeRegions.map((r) => r.name)).toEqual(['node1', 'node2', 'node3']);
    layout.nodeRegions.forEach((region) => {
      expect(region.width).toBeGreaterThanOrEqual(NODE_OVERLAY_MIN_WIDTH);
      expect(region.width).toBeLessThanOrEqual(NODE_OVERLAY_MAX_WIDTH);
      expect(region.height).toBeGreaterThan(layout.innerHeight);
    });
    expect(layout.nodeRegions[1].left).toBeGreaterThan(layout.nodeRegions[0].left);
    expect(layout.nodeRegions[2].left).toBeGreaterThan(layout.nodeRegions[1].left);
  });
});
