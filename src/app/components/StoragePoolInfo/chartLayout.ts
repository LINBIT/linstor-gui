// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { scaleBand, scaleLinear } from '@visx/scale';
import {
  NODE_OVERLAY_HORIZONTAL_INSET,
  NODE_OVERLAY_MAX_WIDTH,
  NODE_OVERLAY_MIN_WIDTH,
  NODE_OVERLAY_TOP_PADDING,
} from './constants';
import type { HoveredNode, SeriesItem } from './types';

export const CHART_MARGIN = {
  top: 20,
  right: 16,
  bottom: 40,
  left: 76,
} as const;

/** Matches ApexCharts' `columnWidth: '20%'` across each node category band. */
export const COLUMN_WIDTH_RATIO = 0.2;
export const GROUP_BAR_GAP = 2;
export const Y_TICK_COUNT = 5;
export const DEFAULT_CHART_WIDTH = 800;

export type BarSegment = {
  seriesIndex: number;
  nodeIndex: number;
  nodeName: string;
  seriesName: string;
  group: string;
  side: 'free' | 'used';
  color: string;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SeriesBars = {
  seriesIndex: number;
  seriesItem: SeriesItem;
  segments: BarSegment[];
};

export type ChartLayout = {
  innerWidth: number;
  innerHeight: number;
  xScale: ReturnType<typeof scaleBand<string>>;
  yScale: ReturnType<typeof scaleLinear<number>>;
  yTicks: number[];
  seriesBars: SeriesBars[];
  nodeRegions: HoveredNode[];
};

/**
 * Computes scales, grouped-stacked bar geometry, and node hover regions from
 * pure data and container dimensions (no DOM measurements required).
 */
export const computeChartLayout = (
  categories: string[],
  series: SeriesItem[],
  width: number,
  height: number,
): ChartLayout => {
  const innerWidth = Math.max(width - CHART_MARGIN.left - CHART_MARGIN.right, 1);
  const innerHeight = Math.max(height - CHART_MARGIN.top - CHART_MARGIN.bottom, 1);

  const xScale = scaleBand<string>({
    domain: categories,
    range: [0, innerWidth],
    padding: 0,
  });

  // Preserve group order as encountered in `series` (each storage pool, then NodeAll).
  const groups: string[] = [];
  const seriesByGroup = new Map<string, number[]>();
  series.forEach((item, seriesIndex) => {
    const existing = seriesByGroup.get(item.group);
    if (existing) {
      existing.push(seriesIndex);
    } else {
      groups.push(item.group);
      seriesByGroup.set(item.group, [seriesIndex]);
    }
  });

  // Stack values per (nodeIndex, group) in series order to determine max Y.
  let maxStackValue = 0;
  categories.forEach((_, nodeIndex) => {
    groups.forEach((group) => {
      const indexes = seriesByGroup.get(group) ?? [];
      const sum = indexes.reduce((acc, idx) => acc + Math.max(series[idx]?.data[nodeIndex] ?? 0, 0), 0);
      if (sum > maxStackValue) {
        maxStackValue = sum;
      }
    });
  });

  const yScale = scaleLinear<number>({
    domain: [0, maxStackValue > 0 ? maxStackValue : 1],
    range: [innerHeight, 0],
    nice: Y_TICK_COUNT,
  });

  const yTicks = maxStackValue > 0 ? yScale.ticks(Y_TICK_COUNT) : [0];

  const bandWidth = xScale.bandwidth();
  const groupCount = Math.max(groups.length, 1);
  const clusterWidth = Math.max(bandWidth * COLUMN_WIDTH_RATIO, groupCount * 4);
  const totalGap = GROUP_BAR_GAP * Math.max(groupCount - 1, 0);
  const singleBarWidth = Math.max((clusterWidth - totalGap) / groupCount, 2);
  const actualClusterWidth = singleBarWidth * groupCount + totalGap;

  // Prepare per-series segment arrays indexed by nodeIndex.
  const segmentsBySeries: BarSegment[][] = series.map(() => []);

  categories.forEach((nodeName, nodeIndex) => {
    const bandStart = xScale(nodeName) ?? 0;
    const clusterStart = bandStart + (bandWidth - actualClusterWidth) / 2;

    groups.forEach((group, groupIndex) => {
      const barX = clusterStart + groupIndex * (singleBarWidth + GROUP_BAR_GAP);
      const indexes = seriesByGroup.get(group) ?? [];
      let runningSum = 0;
      let prevTopY = innerHeight;

      indexes.forEach((seriesIndex) => {
        const seriesItem = series[seriesIndex];
        const value = Math.max(seriesItem.data[nodeIndex] ?? 0, 0);
        const y0 = runningSum;
        const y1 = runningSum + value;
        runningSum = y1;

        let barY = yScale(y1);
        let barHeight = 0;
        if (value > 0) {
          const bottomY = Math.min(yScale(y0), prevTopY);
          const rawHeight = bottomY - barY;
          barHeight = Math.max(rawHeight, 1);
          barY = Math.max(bottomY - barHeight, 0);
          prevTopY = barY;
        } else {
          barY = prevTopY;
        }

        segmentsBySeries[seriesIndex].push({
          seriesIndex,
          nodeIndex,
          nodeName,
          seriesName: seriesItem.name,
          group: seriesItem.group,
          side: seriesItem.side,
          color: seriesItem.color,
          value,
          x: barX,
          y: barY,
          width: singleBarWidth,
          height: barHeight,
        });
      });
    });
  });

  const seriesBars: SeriesBars[] = series.map((seriesItem, seriesIndex) => ({
    seriesIndex,
    seriesItem,
    segments: segmentsBySeries[seriesIndex],
  }));

  const nodeRegions = computeNodeRegions(categories, xScale, innerWidth, innerHeight);

  return {
    innerWidth,
    innerHeight,
    xScale,
    yScale,
    yTicks,
    seriesBars,
    nodeRegions,
  };
};

const computeNodeRegions = (
  categories: string[],
  xScale: ReturnType<typeof scaleBand<string>>,
  innerWidth: number,
  innerHeight: number,
): HoveredNode[] => {
  if (categories.length === 0) {
    return [];
  }

  const plotLeft = CHART_MARGIN.left;
  const plotRight = CHART_MARGIN.left + innerWidth;
  const plotTop = CHART_MARGIN.top;
  const bandWidth = xScale.bandwidth();
  // Extends past the x-axis label so the overlay frames both bars and node name.
  const regionHeight = innerHeight + CHART_MARGIN.bottom - 2;

  const overlayMinWidth = Math.min(
    NODE_OVERLAY_MAX_WIDTH,
    Math.max(NODE_OVERLAY_MIN_WIDTH, innerWidth / categories.length - 40),
  );

  const centers = categories.map((nodeName) => plotLeft + (xScale(nodeName) ?? 0) + bandWidth / 2);

  return categories.map((nodeName, index) => {
    const currentCenter = centers[index];
    const previousCenter = centers[index - 1] ?? plotLeft;
    const nextCenter = centers[index + 1] ?? plotRight;
    const rawLeft = index === 0 ? plotLeft : (previousCenter + currentCenter) / 2;
    const rawRight = index === categories.length - 1 ? plotRight : (currentCenter + nextCenter) / 2;
    const preferredWidth = Math.min(
      Math.max(rawRight - rawLeft - NODE_OVERLAY_HORIZONTAL_INSET * 2, overlayMinWidth),
      NODE_OVERLAY_MAX_WIDTH,
    );
    const maxLeft = Math.max(plotRight - preferredWidth, plotLeft);
    const left = Math.min(Math.max(currentCenter - preferredWidth / 2, plotLeft), maxLeft);

    return {
      index,
      name: nodeName,
      left,
      top: Math.max(plotTop - NODE_OVERLAY_TOP_PADDING, 0),
      width: preferredWidth,
      height: regionHeight,
    };
  });
};
