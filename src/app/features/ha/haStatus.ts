// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import type { DrbdReactorStatus } from './api';

export interface HARecord {
  name: string;
  uuid: string;
  props?: Record<string, string>;
  layer_data?: Array<{
    type: string;
    data?: Record<string, unknown>;
  }>;
  resource_group_name?: string;
  volume_definitions?: Array<{
    volume_number: number;
    size_kib: number;
    props?: Record<string, string>;
    uuid: string;
    layer_data?: Array<{
      type: string;
      data?: Record<string, unknown>;
    }>;
  }>;
}

export type PromoterEntry = NonNullable<DrbdReactorStatus['promoter']>[number];

export type ReactorStatus = Record<string, DrbdReactorStatus>;

/** How often the status is read while an evict, stop, start or takeover settles: every second, so the row follows it. */
export const REACTOR_STATUS_POLL_MS = 1000;

/** How long the node that took over after an evict gets to report its services active. */
export const TAKEOVER_WAIT_MS = 60_000;

/**
 * What the config editor hands the list (as router state) when it goes back after a save: the list then reads
 * the status of that config until it runs, as drbd-reactor picks the file up only after the save.
 */
export interface SavedReactorConfig {
  resourceName: string;
  /** A new config: its row spins until it runs. An edited one may be stopped on purpose, so it does not. */
  created: boolean;
}

export const savedReactorConfigOf = (state: unknown): SavedReactorConfig | null => {
  const saved = (state as { savedReactorConfig?: SavedReactorConfig } | null)?.savedReactorConfig;
  return saved?.resourceName ? saved : null;
};

/** The resource's deployed drbd-reactor config files (external-file props). */
export const reactorConfigFiles = (record: HARecord) =>
  Object.keys(record.props || {}).filter((key) => key.startsWith('files/etc/drbd-reactor.d/'));

export const decodeExecText = (text?: string | null): string => {
  if (!text) return '';
  return text;
};

/**
 * Extract the drbd-reactorctl config name from the resource's LINSTOR props.
 * The prop key has the form "files/etc/drbd-reactor.d/<config>.toml".
 * drbd-reactorctl evict takes the config name (without path or extension).
 */
export const getConfigName = (record: HARecord): string | null => {
  if (!record.props) return null;
  const key = Object.keys(record.props).find((k) => k.startsWith('files/etc/drbd-reactor.d/'));
  if (!key) return null;
  // key = "files/etc/drbd-reactor.d/mysql_config.toml"
  const filename = key.split('/').pop() ?? '';
  return filename.replace(/\.toml$/, '') || null;
};

// Get the node that is actively running the resource (status === 'active').
// We key on the map entry (node name) rather than the promoter.primary_on field
// because primary_on reflects the DRBD-level primary, which may still be set
// even when the DRBD Reactor service stack has failed/gone inactive — sending
// evict to such a node would result in a 500 from the backend.
export const activeNodeInStatus = (status: ReactorStatus | undefined, resourceName: string): string | null => {
  if (!status) {
    return null;
  }
  for (const [nodeName, nodeStatus] of Object.entries(status)) {
    const activePromoter = nodeStatus.promoter?.find((p) => p.drbd_resource === resourceName && p.status === 'active');
    if (activePromoter) {
      return nodeName;
    }
  }
  return null;
};

/**
 * Get all nodes where the resource is present (either active or inactive).
 */
export const resourceNodesInStatus = (status: ReactorStatus | undefined, resourceName: string): string[] => {
  if (!status) return [];
  const nodes: string[] = [];
  for (const [nodeName, nodeStatus] of Object.entries(status)) {
    const promoter = nodeStatus.promoter?.find((p) => p.drbd_resource === resourceName);
    if (promoter) {
      nodes.push(nodeName);
    }
  }
  return nodes;
};

export const syncEvictedResourceInStatus = (
  status: ReactorStatus | undefined,
  resourceName: string,
  activeNode: string,
): ReactorStatus | undefined => {
  if (!status) {
    return status;
  }

  let changed = false;
  const nextStatus = Object.fromEntries(
    Object.entries(status).map(([nodeName, nodeStatus]) => {
      const promoter = nodeStatus.promoter;
      if (!promoter?.some((item) => item.drbd_resource === resourceName)) {
        return [nodeName, nodeStatus];
      }

      changed = true;
      return [
        nodeName,
        {
          ...nodeStatus,
          promoter: promoter.map((item) =>
            item.drbd_resource === resourceName
              ? {
                  ...item,
                  primary_on: activeNode,
                  status: nodeName === activeNode ? 'active' : 'inactive',
                  target: item.target
                    ? {
                        ...item.target,
                        status: nodeName === activeNode ? 'active' : 'inactive',
                      }
                    : item.target,
                }
              : item,
          ),
        },
      ];
    }),
  ) as ReactorStatus;

  return changed ? nextStatus : status;
};

export const isResourceActiveInStatus = (status: ReactorStatus | undefined, resourceName: string): boolean => {
  if (!status) {
    return false;
  }

  return Object.values(status).some((nodeStatus) =>
    nodeStatus.promoter?.some((promoter) => promoter.drbd_resource === resourceName && promoter.status === 'active'),
  );
};
