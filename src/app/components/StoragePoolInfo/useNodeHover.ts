// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HOVERED_NODE_CLEAR_DELAY } from './constants';
import { DEFAULT_CHART_WIDTH } from './chartLayout';
import type { HoveredNode } from './types';

/** Measures a container's width and keeps it synced via ResizeObserver. */
export const useContainerWidth = (containerRef: React.RefObject<HTMLDivElement | null>, enabled: boolean): number => {
  const [width, setWidth] = useState(DEFAULT_CHART_WIDTH);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    const measure = () => {
      const nextWidth = Math.round(container.clientWidth || container.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setWidth(nextWidth);
      }
    };

    measure();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measure();
          })
        : null;

    resizeObserver?.observe(container);
    window.addEventListener('resize', measure);

    return () => {
      window.removeEventListener('resize', measure);
      resizeObserver?.disconnect();
    };
  }, [containerRef, enabled]);

  return width;
};

type NodeHoverInput = {
  containerRef: React.RefObject<HTMLDivElement | null>;
  nodeRegions: HoveredNode[];
};

/**
 * Tracks which node's column the pointer is over. Leaving a column clears it
 * after a short delay so the pointer can move onto the node's tooltip panel.
 */
export const useNodeHover = ({ containerRef, nodeRegions }: NodeHoverInput) => {
  const hideHoveredNodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hoveredNodeName, setHoveredNodeName] = useState<string | null>(null);

  const clearHoveredNodeTimer = useCallback(() => {
    if (hideHoveredNodeTimerRef.current) {
      clearTimeout(hideHoveredNodeTimerRef.current);
      hideHoveredNodeTimerRef.current = null;
    }
  }, []);

  const scheduleHoveredNodeClear = useCallback(() => {
    clearHoveredNodeTimer();
    hideHoveredNodeTimerRef.current = setTimeout(() => {
      setHoveredNodeName(null);
      hideHoveredNodeTimerRef.current = null;
    }, HOVERED_NODE_CLEAR_DELAY);
  }, [clearHoveredNodeTimer]);

  useEffect(() => clearHoveredNodeTimer, [clearHoveredNodeTimer]);

  /** Shows a node as hovered when the keyboard focus is on it. */
  const showNode = useCallback(
    (name: string) => {
      clearHoveredNodeTimer();
      setHoveredNodeName(name);
    },
    [clearHoveredNodeTimer],
  );

  const handleChartContainerMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement | null)?.closest('.storage-pool-node-tooltip')) {
      clearHoveredNodeTimer();
      return;
    }

    const container = containerRef.current;
    if (!container || nodeRegions.length === 0) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const pointerX = event.clientX - rect.left + container.scrollLeft;
    const pointerY = event.clientY - rect.top;

    const nextHoveredNode = nodeRegions.find(
      (node) =>
        pointerX >= node.left &&
        pointerX <= node.left + node.width &&
        pointerY >= node.top &&
        pointerY <= node.top + node.height,
    );

    if (nextHoveredNode) {
      showNode(nextHoveredNode.name);
      return;
    }

    scheduleHoveredNodeClear();
  };

  // Derive the active HoveredNode directly from the latest computed regions so
  // resizes or data updates reposition the overlay without an extra effect.
  const hoveredNode = hoveredNodeName ? (nodeRegions.find((node) => node.name === hoveredNodeName) ?? null) : null;

  return {
    hoveredNode,
    showNode,
    clearHoveredNodeTimer,
    scheduleHoveredNodeClear,
    handleChartContainerMouseMove,
  };
};
