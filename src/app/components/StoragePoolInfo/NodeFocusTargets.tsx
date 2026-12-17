// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '@app/utils/size';
import type { HoveredNode, NodeSummaryItem } from './types';

/** Keeps the focus ring clear of the node name at the bottom of the column. */
const LABEL_CLEARANCE = 10;

type NodeFocusTargetsProps = {
  nodeRegions: HoveredNode[];
  nodeSummaries: Record<string, NodeSummaryItem[]>;
  onNodeFocus: (name: string) => void;
  onNodeBlur: () => void;
};

/**
 * The chart for keyboard and screen reader: one focusable area over each node's
 * column that reads out the node's figures. The chart is a single tab stop; the
 * arrow keys, Home and End move between the nodes. The pointer goes through.
 */
export const NodeFocusTargets: React.FC<NodeFocusTargetsProps> = ({
  nodeRegions,
  nodeSummaries,
  onNodeFocus,
  onNodeBlur,
}) => {
  const { t } = useTranslation();
  const targetsRef = useRef<(HTMLDivElement | null)[]>([]);
  // By name: a refresh can reorder the nodes or drop the one that was focused.
  const [currentName, setCurrentName] = useState<string | null>(null);
  const currentIndex = Math.max(
    nodeRegions.findIndex((node) => node.name === currentName),
    0,
  );

  const describe = (node: HoveredNode) =>
    [
      node.name,
      ...(nodeSummaries[node.name] ?? []).map((item) =>
        t('common:storage_pool_usage', {
          name: item.group === 'NodeAll' ? t('common:storage_pool_node_total') : item.label,
          used: formatBytes(item.used),
          free: formatBytes(item.free),
        }),
      ),
    ].join('; ');

  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    const last = nodeRegions.length - 1;
    const next = {
      ArrowRight: Math.min(index + 1, last),
      ArrowLeft: Math.max(index - 1, 0),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;

    // The arrow keys would also scroll a wide chart.
    event.preventDefault();
    targetsRef.current[next]?.focus();
  };

  return nodeRegions.map((node, index) => (
    <div
      key={node.name}
      ref={(element) => {
        targetsRef.current[index] = element;
      }}
      role="img"
      aria-label={describe(node)}
      tabIndex={index === currentIndex ? 0 : -1}
      className="storage-pool-node-focus"
      style={{ left: node.left, top: node.top, width: node.width, height: node.height + LABEL_CLEARANCE }}
      onFocus={() => {
        setCurrentName(node.name);
        onNodeFocus(node.name);
      }}
      onBlur={onNodeBlur}
      onKeyDown={(event) => handleKeyDown(event, index)}
    />
  ));
};
