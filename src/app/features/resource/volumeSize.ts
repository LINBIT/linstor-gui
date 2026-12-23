// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { formatBytes } from '@app/utils/size';
import type { ResourceDataType, VolumeType } from './types';

/** Mirrors linstor-client: a volume counts as thin if its provider kind ends with `_THIN`. */
export const isThinVolume = (volume: Pick<VolumeType, 'provider_kind'>): boolean =>
  typeof volume.provider_kind === 'string' && volume.provider_kind.endsWith('_THIN');

/**
 * Formats how much of a volume's definition size is allocated, matching
 * `linstor volume list` (linstor-client!144): `<1%` for non-zero shares under 1%.
 */
export const formatAllocatedShare = (
  allocatedKib: number | undefined,
  definitionKib: number | undefined,
): string | null => {
  if (allocatedKib == null || definitionKib == null || definitionKib <= 0) {
    return null;
  }
  const pct = (allocatedKib / definitionKib) * 100;
  if (allocatedKib > 0 && pct < 1) {
    return '<1%';
  }
  return `${Math.min(Math.round(pct), 100)}%`;
};

export interface ResourceSizeSummary {
  /** Sum of `allocated_size_kib` across volumes when reported, else null. */
  allocatedKib: number | null;
  /** Sum of `definition_size_kib` across volumes when reported (LINSTOR 1.36.0+), else null. */
  definitionKib: number | null;
  /** Sum of `usable_size_kib` across volumes when reported by satellite (LINSTOR 1.36.0+), else null. */
  usableKib: number | null;
  /** True when at least one volume is on a thin storage provider. */
  isThin: boolean;
  /** True when satellite-reported usable size is smaller than the target definition size (e.g. pending resize). */
  usableBelowDefinition: boolean;
  /** Numeric sort key in KiB. */
  sortKib: number;
  /** Primary display text, or null when no size data is available. */
  label: string | null;
}

const isDisklessResource = (resource: ResourceDataType): boolean =>
  !!resource.flags?.some((flag) => flag === 'DISKLESS' || flag === 'DRBD_DISKLESS');

/**
 * Summarizes the deployed size of a resource from `/v1/view/resources` alone.
 * Uses `definition_size_kib` and `usable_size_kib` when present (LINSTOR 1.36.0+)
 * and degrades gracefully to `allocated_size_kib` on older controllers.
 */
export const summarizeResourceSize = (resource: ResourceDataType): ResourceSizeSummary => {
  const volumes = resource.volumes ?? [];
  const diskless = isDisklessResource(resource);
  const isThin = volumes.some(isThinVolume);

  let allocatedSum = 0;
  let hasAllocated = false;
  let definitionSum = 0;
  let hasDefinition = false;
  let usableSum = 0;
  let hasUsable = false;

  for (const vol of volumes) {
    if (typeof vol.allocated_size_kib === 'number') {
      allocatedSum += vol.allocated_size_kib;
      hasAllocated = true;
    }
    if (typeof vol.definition_size_kib === 'number') {
      definitionSum += vol.definition_size_kib;
      hasDefinition = true;
    }
    if (typeof vol.usable_size_kib === 'number') {
      usableSum += vol.usable_size_kib;
      hasUsable = true;
    }
  }

  const allocatedKib = hasAllocated ? allocatedSum : null;
  const definitionKib = hasDefinition ? definitionSum : null;
  const usableKib = hasUsable ? usableSum : null;
  const usableBelowDefinition =
    !diskless && usableKib !== null && definitionKib !== null && definitionKib > 0 && usableKib < definitionKib;

  let label: string | null = null;
  if (definitionKib !== null && definitionKib > 0) {
    if (diskless) {
      label = formatBytes(definitionKib);
    } else if (isThin && allocatedKib !== null) {
      const share = formatAllocatedShare(allocatedKib, definitionKib);
      label = share
        ? `${formatBytes(allocatedKib)} / ${formatBytes(definitionKib)} (${share})`
        : `${formatBytes(allocatedKib)} / ${formatBytes(definitionKib)}`;
    } else if (allocatedKib !== null && allocatedKib > 0 && allocatedKib !== definitionKib) {
      label = `${formatBytes(allocatedKib)} / ${formatBytes(definitionKib)}`;
    } else {
      label = formatBytes(definitionKib);
    }
  } else if (!diskless && allocatedKib !== null && allocatedKib > 0) {
    label = formatBytes(allocatedKib);
  }

  return {
    allocatedKib,
    definitionKib,
    usableKib,
    isThin,
    usableBelowDefinition,
    sortKib: definitionKib ?? allocatedKib ?? 0,
    label,
  };
};
