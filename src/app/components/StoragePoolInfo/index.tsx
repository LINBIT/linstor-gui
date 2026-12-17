// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from 'antd';
import './index.css';
import { useWindowSize, useThemeMode } from '@app/hooks';
import { NODE_DETAILS_PANEL_GAP, NODE_DETAILS_PANEL_PADDING, NODE_DETAILS_PANEL_ROW_HEIGHT } from './constants';
import { getSeriesIndexByGroupAndSide, hoveredChartItemOf } from './chartData';
import { computeChartLayout } from './chartLayout';
import { useStoragePoolChartData } from './useStoragePoolChartData';
import { useContainerWidth, useNodeHover } from './useNodeHover';
import { OverviewHeader } from './OverviewHeader';
import { NodeFocusTargets } from './NodeFocusTargets';
import { NodeTooltip } from './NodeTooltip';
import { ChartLegend } from './ChartLegend';
import { StoragePoolBarChart } from './StoragePoolBarChart';

/** The chart's place while the pools load: as tall as the chart, so nothing below it moves. */
const ChartSkeleton: React.FC<{ height: number }> = ({ height }) => (
  <Skeleton.Node active className="!block" style={{ width: '100%', height }} />
);

/** The whole overview card before anything is known, not even whether there are pools to chart. */
export const StoragePoolInfoSkeleton: React.FC = () => {
  const { height } = useWindowSize();
  return (
    <div className="border-2 border-[color:var(--border-subtle)] rounded px-[34px] py-[30px]">
      <Skeleton active title={{ width: 280 }} paragraph={false} className="mb-4" />
      <ChartSkeleton height={height > 900 ? 500 : 300} />
    </div>
  );
};

export const StoragePoolInfo: React.FC = () => {
  const { t } = useTranslation();
  const hintId = useId();
  const { mode } = useThemeMode();
  const { height } = useWindowSize();
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const [highlightedLegendIndexes, setHighlightedLegendIndexes] = useState<number[]>([]);
  const [highlightedSeriesIndexes, setHighlightedSeriesIndexes] = useState<number[]>([]);
  const [isBottomLegendHover, setIsBottomLegendHover] = useState(false);

  const { chartData, seriesTotals, isPending } = useStoragePoolChartData(mode);
  const containerWidth = useContainerWidth(chartContainerRef, !isPending);

  const nodeCount = chartData.categories.length;
  const chartHeight = height > 900 ? 500 : 300;
  const chartWidth = nodeCount >= 5 ? nodeCount * 400 : containerWidth;

  const layout = useMemo(
    () => computeChartLayout(chartData.categories, chartData.series, chartWidth, chartHeight),
    [chartData.categories, chartData.series, chartWidth, chartHeight],
  );

  const { hoveredNode, showNode, clearHoveredNodeTimer, scheduleHoveredNodeClear, handleChartContainerMouseMove } =
    useNodeHover({
      containerRef: chartContainerRef,
      nodeRegions: layout.nodeRegions,
    });

  const hoveredChartItem = hoveredChartItemOf(chartData.series, highlightedSeriesIndexes);
  const hoveredNodeDetails = hoveredNode ? chartData.nodeSummaries[hoveredNode.name] || [] : [];
  const hoveredNodeSpRows = hoveredNodeDetails.filter((item) => item.label !== 'Node');
  const hoveredNodeTotalRow = hoveredNodeDetails.find((item) => item.label === 'Node') ?? null;
  const tooltipPanelHeight = hoveredNodeDetails.length * NODE_DETAILS_PANEL_ROW_HEIGHT + NODE_DETAILS_PANEL_PADDING;

  const highlightSeries = (index: number) => {
    setHighlightedSeriesIndexes([index]);
    setHighlightedLegendIndexes([index]);
  };

  return (
    <div className="border-2 border-[color:var(--border-subtle)] rounded px-[34px] py-[30px]">
      <OverviewHeader nodeCount={nodeCount} totalNodeCount={chartData.totalNodeCount} />
      {isPending ? (
        <ChartSkeleton height={chartHeight} />
      ) : (
        <div
          className={`storage-pool-chart relative ${nodeCount >= 5 ? 'overflow-x-auto' : 'overflow-x-visible'}${
            isBottomLegendHover ? ' is-legend-hovering' : ''
          }`}
          ref={chartContainerRef}
          role="group"
          aria-label={t('common:storage_pool_overview')}
          aria-describedby={nodeCount > 0 ? hintId : undefined}
          onMouseMove={handleChartContainerMouseMove}
          onMouseLeave={scheduleHoveredNodeClear}
        >
          {hoveredNode && (
            <NodeTooltip
              hoveredNode={hoveredNode}
              rows={[...hoveredNodeSpRows, ...(hoveredNodeTotalRow ? [hoveredNodeTotalRow] : [])]}
              tooltipPanelHeight={tooltipPanelHeight}
              hoveredChartItem={hoveredChartItem}
              onTooltipEnter={clearHoveredNodeTimer}
              onTooltipLeave={() => {
                setHighlightedSeriesIndexes([]);
                setHighlightedLegendIndexes([]);
                scheduleHoveredNodeClear();
              }}
              onMetricEnter={(group, side) => {
                const idx = getSeriesIndexByGroupAndSide(chartData.series, group, side);
                if (idx >= 0) {
                  highlightSeries(idx);
                }
              }}
            />
          )}
          {nodeCount > 0 && (
            <span id={hintId} hidden>
              {t('common:storage_pool_chart_hint')}
            </span>
          )}
          <NodeFocusTargets
            nodeRegions={layout.nodeRegions}
            nodeSummaries={chartData.nodeSummaries}
            onNodeFocus={showNode}
            onNodeBlur={scheduleHoveredNodeClear}
          />
          <div style={{ height: chartHeight, width: nodeCount >= 5 ? chartWidth : '100%' }}>
            <StoragePoolBarChart
              categories={chartData.categories}
              layout={layout}
              width={chartWidth}
              height={chartHeight}
              hoveredNodeIndex={hoveredNode?.index ?? null}
              highlightedSeriesIndexes={highlightedSeriesIndexes}
              isBottomLegendHover={isBottomLegendHover}
              onSegmentEnter={clearHoveredNodeTimer}
            />
          </div>
          {hoveredNode && (
            <div
              className="storage-pool-node-details-spacer"
              style={{ height: tooltipPanelHeight + NODE_DETAILS_PANEL_GAP }}
            />
          )}
          <ChartLegend
            series={chartData.series}
            seriesTotals={seriesTotals}
            highlightedLegendIndexes={highlightedLegendIndexes}
            onItemEnter={(index) => {
              setIsBottomLegendHover(true);
              highlightSeries(index);
            }}
            onItemLeave={(index) => {
              setIsBottomLegendHover(false);
              setHighlightedSeriesIndexes((current) => (current.length === 1 && current[0] === index ? [] : current));
              setHighlightedLegendIndexes((current) => (current.length === 1 && current[0] === index ? [] : current));
            }}
          />
        </div>
      )}
    </div>
  );
};
