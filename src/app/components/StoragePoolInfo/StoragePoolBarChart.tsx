// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useState } from 'react';
import { AxisBottom, AxisLeft } from '@visx/axis';
import { GridRows } from '@visx/grid';
import { Group } from '@visx/group';
import { Bar } from '@visx/shape';
import { TooltipWithBounds, useTooltip } from '@visx/tooltip';
import { formatBytes } from '@app/utils/size';
import {
  HOVERED_NODE_SEGMENT_CLASS,
  HOVERED_SEGMENT_CLASS,
  HOVERED_SERIES_SEGMENT_CLASS,
  HOVERED_XAXIS_LABEL_CLASS,
} from './constants';
import { CHART_MARGIN, type BarSegment, type ChartLayout } from './chartLayout';

type StoragePoolBarChartProps = {
  categories: string[];
  layout: ChartLayout;
  width: number;
  height: number;
  hoveredNodeIndex: number | null;
  highlightedSeriesIndexes: number[];
  isBottomLegendHover: boolean;
  onSegmentEnter: () => void;
};

type HoveredSegmentKey = {
  seriesIndex: number;
  nodeIndex: number;
};

const segmentClasses = (isHoveredNode: boolean, isDirectHovered: boolean, isSeriesHighlighted: boolean): string => {
  const classes: string[] = [];
  if (isHoveredNode) classes.push(HOVERED_NODE_SEGMENT_CLASS);
  if (isDirectHovered) classes.push(HOVERED_SEGMENT_CLASS);
  if (isSeriesHighlighted) classes.push(HOVERED_SERIES_SEGMENT_CLASS);
  return classes.join(' ');
};

export const StoragePoolBarChart: React.FC<StoragePoolBarChartProps> = ({
  categories,
  layout,
  width,
  height,
  hoveredNodeIndex,
  highlightedSeriesIndexes,
  isBottomLegendHover,
  onSegmentEnter,
}) => {
  const [hoveredSegment, setHoveredSegment] = useState<HoveredSegmentKey | null>(null);
  const { tooltipOpen, tooltipData, tooltipLeft, tooltipTop, showTooltip, hideTooltip } = useTooltip<BarSegment>();

  const { innerWidth, innerHeight, xScale, yScale, yTicks, seriesBars } = layout;
  const bandWidth = xScale.bandwidth();
  // Category boundary dividers along the bottom axis (matching ApexCharts ticks).
  const xDividerPositions =
    categories.length > 0 ? Array.from({ length: categories.length + 1 }, (_, i) => i * bandWidth) : [];

  const handleSegmentHover = (segment: BarSegment, event: React.MouseEvent<SVGRectElement>) => {
    onSegmentEnter();
    setHoveredSegment({ seriesIndex: segment.seriesIndex, nodeIndex: segment.nodeIndex });

    const svgRect = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    const left = svgRect ? event.clientX - svgRect.left : CHART_MARGIN.left + segment.x + segment.width;
    const top = svgRect ? event.clientY - svgRect.top : CHART_MARGIN.top + segment.y;

    showTooltip({
      tooltipData: segment,
      tooltipLeft: left,
      tooltipTop: top,
    });
  };

  const handleSegmentLeave = () => {
    setHoveredSegment(null);
    hideTooltip();
  };

  return (
    <div className="storage-pool-visx-wrapper relative" style={{ width, height }}>
      {/* Read out per node by NodeFocusTargets. */}
      <svg width={width} height={height} className="block overflow-visible" aria-hidden="true">
        <Group left={CHART_MARGIN.left} top={CHART_MARGIN.top}>
          <rect
            data-testid="storage-pool-plot-area"
            x={0}
            y={0}
            width={innerWidth}
            height={innerHeight}
            fill="transparent"
          />

          <GridRows
            scale={yScale}
            width={innerWidth}
            tickValues={yTicks}
            stroke="var(--border-subtle)"
            strokeWidth={1}
          />

          {/* Bottom axis baseline and category boundary ticks */}
          <line x1={0} x2={innerWidth} y1={innerHeight} y2={innerHeight} stroke="var(--border-subtle)" />
          {xDividerPositions.map((pos, index) => (
            <line key={index} x1={pos} x2={pos} y1={innerHeight} y2={innerHeight + 6} stroke="var(--border-subtle)" />
          ))}

          <AxisLeft
            scale={yScale}
            tickValues={yTicks}
            hideAxisLine
            hideTicks
            tickFormat={(value) => formatBytes(Number(value))}
            tickLabelProps={{
              fill: 'var(--text-secondary)',
              fontSize: 11,
              textAnchor: 'end',
              dy: '0.33em',
              dx: -8,
            }}
          />

          <AxisBottom
            top={innerHeight}
            scale={xScale}
            hideAxisLine
            hideTicks
            tickComponent={({ formattedValue, x, y }) => {
              const nodeIndex = categories.indexOf(formattedValue ?? '');
              const isHovered = nodeIndex >= 0 && nodeIndex === hoveredNodeIndex;
              return (
                <text
                  data-testid="storage-pool-xaxis-label"
                  className={isHovered ? HOVERED_XAXIS_LABEL_CLASS : undefined}
                  x={x}
                  y={y + 14}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontSize={12}
                >
                  {formattedValue}
                </text>
              );
            }}
          />

          <g className="storage-pool-bar-series">
            {seriesBars.map(({ seriesIndex, seriesItem, segments }) => (
              <g
                key={`${seriesItem.name}-${seriesIndex}`}
                className="storage-pool-series"
                data-series-index={seriesIndex}
                data-series-name={seriesItem.name}
              >
                {segments.map((segment) => {
                  const isHoveredNode = hoveredNodeIndex === segment.nodeIndex;
                  const isDirectHovered =
                    hoveredSegment?.seriesIndex === segment.seriesIndex &&
                    hoveredSegment?.nodeIndex === segment.nodeIndex;
                  const isSeriesHighlighted =
                    highlightedSeriesIndexes.includes(segment.seriesIndex) &&
                    (isBottomLegendHover || hoveredNodeIndex === null || hoveredNodeIndex === segment.nodeIndex);
                  const isHighlightedStroke = isDirectHovered || isSeriesHighlighted;

                  return (
                    <Bar
                      key={`${segment.seriesIndex}-${segment.nodeIndex}`}
                      data-node-index={segment.nodeIndex}
                      className={segmentClasses(isHoveredNode, isDirectHovered, isSeriesHighlighted)}
                      x={segment.x}
                      y={segment.y}
                      width={segment.width}
                      height={segment.height}
                      fill={segment.color}
                      stroke={
                        segment.height > 0 ? (isHighlightedStroke ? 'var(--icon-subtle)' : 'var(--bg-page)') : 'none'
                      }
                      strokeWidth={segment.height > 0 ? (isHighlightedStroke ? 2 : 1) : 0}
                      onMouseEnter={(event) => handleSegmentHover(segment, event)}
                      onMouseMove={(event) => handleSegmentHover(segment, event)}
                      onMouseLeave={handleSegmentLeave}
                    />
                  );
                })}
              </g>
            ))}
          </g>
        </Group>
      </svg>

      {tooltipOpen && tooltipData && (
        <TooltipWithBounds
          left={tooltipLeft}
          top={tooltipTop}
          offsetLeft={12}
          offsetTop={12}
          unstyled
          className="storage-pool-segment-tooltip"
        >
          <div className="storage-pool-segment-tooltip-header">{tooltipData.nodeName}</div>
          <div className="storage-pool-segment-tooltip-body">
            <span className="storage-pool-segment-tooltip-dot" style={{ background: tooltipData.color }} />
            <span className="storage-pool-segment-tooltip-label">{tooltipData.seriesName}:</span>
            <span className="storage-pool-segment-tooltip-value">{formatBytes(tooltipData.value)}</span>
          </div>
        </TooltipWithBounds>
      )}
    </div>
  );
};
