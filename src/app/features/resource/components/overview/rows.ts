// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import type { ResourceDefinition } from '@app/features/resourceDefinition';
import { getVolumeState } from '@app/utils/resource';
import type { ResourceDataType } from '../../types';
import type { OverviewRow, OverviewVolume } from './types';

// Merge structural data (definitions) with live state (resources view).
export const mergeOverviewRows = (
  resourceDefinitions: ResourceDefinition[] | undefined,
  resourcesView: ResourceDataType[] | undefined,
): OverviewRow[] | undefined => {
  if (!resourceDefinitions) return undefined;
  return resourceDefinitions.map((resource): OverviewRow => {
    const { name, volume_definitions: volumeDefinitions } = resource;

    const deployed = resourcesView?.filter((e) => e.name === name) ?? [];

    const resourceWithVolumes: OverviewRow = {
      ...resource,
      resourceCount: deployed.length,
      volumes: [],
      volumeDefinitions: volumeDefinitions || [],
    };

    resourceWithVolumes.volumes = deployed.flatMap(
      (e) =>
        e.volumes?.map((v): OverviewVolume => {
          const matchingVolume = volumeDefinitions?.find((vd) => vd.volume_number === v.volume_number);
          return {
            ...v,
            size_kib: v.definition_size_kib ?? matchingVolume?.size_kib ?? 0,
            node_name: e.node_name,
            resource_name: e.name,
            primary_node: e.state?.in_use ? (e.node_name ?? '') : '',
            resource_group_name: resource.resource_group_name || '',
            flags: e.flags,
            volume_definition: matchingVolume,
            resource: e,
            resourceDefinition: resource,
          };
        }) || [],
    );

    return resourceWithVolumes;
  });
};

/** 'OK' when every DRBD connection of the resource is up, else "<node> <message>" per broken one. */
export const connectionStatus = (resourceItem: ResourceDataType) => {
  let failStr = '';
  const conn = resourceItem?.layer_object?.drbd?.connections || {};
  if (Object.keys(conn).length === 0) {
    return 'OK';
  }
  let count = 0;
  let fail = false;
  for (const nodeName in conn) {
    count++;
    if (!conn?.[nodeName]?.connected) {
      fail = true;
      if (failStr !== '') {
        failStr += ',';
      }
      failStr += `${nodeName} ${conn?.[nodeName]?.message}`;
    }
  }
  fail = count === 0 ? true : fail;
  failStr = fail ? failStr : 'OK';
  return failStr;
};

// Disk states that mean a replica cannot serve the data, as linstor resource list colours them red.
const DANGER_DISK_STATES = ['Inconsistent', 'Failed', 'Diskless'];
const SYNC_TARGET_STATE = /^(SyncTarget|PausedSyncT)$/;

/**
 * The disk problem of one deployed volume, the way linstor resource list judges it ("<node> <state>"),
 * or null when its disk is fine. An Inconsistent disk that is receiving a sync is shown as the sync
 * with its progress and only as a warning, since it heals by itself.
 */
export const diskProblem = (vol: OverviewVolume): { text: string; tone: 'danger' | 'warning' } | null => {
  const [state, isBad] = getVolumeState(vol, vol.resource?.flags ?? []);
  if (!isBad) return null;
  const node = vol.node_name ?? '';

  const sync = Object.values(vol.state?.replication_states ?? {}).find((peer) =>
    SYNC_TARGET_STATE.test(peer?.replication_state ?? ''),
  );
  if (vol.state?.disk_state === 'Inconsistent' && sync) {
    const done = typeof sync.done_percentage === 'number' ? ` ${sync.done_percentage.toFixed(2)}%` : '';
    return { text: `${node} ${sync.replication_state}${done}`, tone: 'warning' };
  }

  const tone = DANGER_DISK_STATES.some((s) => state.endsWith(s)) ? 'danger' : 'warning';
  return { text: `${node} ${state}`, tone };
};

export const calculatePercentage = (allocated: number = 0, total: number = 0): string => {
  if (total === 0) return '0.00';
  const percentage = (allocated / total) * 100;
  return Math.min(percentage, 100).toFixed(2);
};

/** The Aux/* property names any definition carries. */
export const auxPropKeys = (rows: OverviewRow[] | undefined) =>
  Array.from(new Set(rows?.flatMap((item) => Object.keys(item.props ?? {}).filter((key) => key.startsWith('Aux')))));

// A replication state in which data is moving, or about to, between two replicas.
const SYNCING_REPLICATION_STATE = /^(Sync|PausedSync|StartingSync|Verify|WFBitMap)/;

/**
 * Whether any volume of the resource view is syncing or waiting for a sync: a replication state
 * in which data moves between replicas, or an Inconsistent disk (which usually precedes the sync).
 */
export const hasSyncingVolume = (resources: ResourceDataType[] | undefined): boolean =>
  (resources ?? []).some((resource) =>
    (resource.volumes ?? []).some(
      (volume) =>
        volume.state?.disk_state === 'Inconsistent' ||
        Object.values(volume.state?.replication_states ?? {}).some((peer) =>
          SYNCING_REPLICATION_STATE.test(peer?.replication_state ?? ''),
        ),
    ),
  );

export const resourceKey = (vol: OverviewVolume) => `${vol.resource_name ?? ''}@${vol.node_name ?? ''}`;
