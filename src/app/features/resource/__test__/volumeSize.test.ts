// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, expect, it } from 'vitest';

import type { ResourceDataType } from '../types';
import { formatAllocatedShare, isThinVolume, summarizeResourceSize } from '../volumeSize';

const GIB = 1024 * 1024;
const MIB = 1024;

describe('isThinVolume', () => {
  it('identifies *_THIN provider kinds as thin', () => {
    expect(isThinVolume({ provider_kind: 'LVM_THIN' })).toBe(true);
    expect(isThinVolume({ provider_kind: 'ZFS_THIN' })).toBe(true);
    expect(isThinVolume({ provider_kind: 'FILE_THIN' })).toBe(true);
    expect(isThinVolume({ provider_kind: 'LVM' })).toBe(false);
    expect(isThinVolume({ provider_kind: 'ZFS' })).toBe(false);
    expect(isThinVolume({})).toBe(false);
  });
});

describe('formatAllocatedShare', () => {
  it('formats percentage, <1% for small non-zero shares, and caps at 100%', () => {
    expect(formatAllocatedShare(12 * GIB, 20 * GIB)).toBe('60%');
    expect(formatAllocatedShare(4 * MIB, 20 * GIB)).toBe('<1%');
    expect(formatAllocatedShare(0, 20 * GIB)).toBe('0%');
    expect(formatAllocatedShare(25 * GIB, 20 * GIB)).toBe('100%');
    expect(formatAllocatedShare(undefined, 20 * GIB)).toBeNull();
    expect(formatAllocatedShare(10, 0)).toBeNull();
  });
});

describe('summarizeResourceSize', () => {
  it('shows allocated / definition (share) for thin volumes when definition_size_kib is present', () => {
    const resource = {
      name: 'thin-res',
      flags: [],
      volumes: [
        {
          provider_kind: 'LVM_THIN',
          allocated_size_kib: 5 * GIB,
          definition_size_kib: 20 * GIB,
          usable_size_kib: 20 * GIB,
        },
      ],
    } as ResourceDataType;

    expect(summarizeResourceSize(resource)).toMatchObject({
      allocatedKib: 5 * GIB,
      definitionKib: 20 * GIB,
      usableKib: 20 * GIB,
      isThin: true,
      shortVolumes: [],
      sortKib: 20 * GIB,
      label: '5.00 GiB / 20.00 GiB (25%)',
    });
  });

  it('shows <1% for tiny non-zero thin allocations', () => {
    const resource = {
      name: 'tiny-thin',
      flags: [],
      volumes: [
        {
          provider_kind: 'ZFS_THIN',
          allocated_size_kib: 4 * MIB,
          definition_size_kib: 20 * GIB,
        },
      ],
    } as ResourceDataType;

    expect(summarizeResourceSize(resource).label).toBe('4.00 MiB / 20.00 GiB (<1%)');
  });

  it('shows only definition size for thick volumes when allocated matches definition', () => {
    const resource = {
      name: 'thick-res',
      flags: [],
      volumes: [
        {
          provider_kind: 'LVM',
          allocated_size_kib: 10 * GIB,
          definition_size_kib: 10 * GIB,
          usable_size_kib: 10 * GIB,
        },
      ],
    } as ResourceDataType;

    expect(summarizeResourceSize(resource)).toMatchObject({
      isThin: false,
      shortVolumes: [],
      label: '10.00 GiB',
    });
  });

  it('flags when usable_size_kib is smaller than definition_size_kib (e.g. pending resize)', () => {
    const resource = {
      name: 'resizing-res',
      flags: [],
      volumes: [
        {
          provider_kind: 'LVM',
          allocated_size_kib: 10 * GIB,
          definition_size_kib: 20 * GIB,
          usable_size_kib: 10 * GIB,
        },
      ],
    } as ResourceDataType;

    expect(summarizeResourceSize(resource)).toMatchObject({
      shortVolumes: [{ usableKib: 10 * GIB }],
      label: '10.00 GiB / 20.00 GiB',
    });
  });

  it('shows definition size for diskless resources without flagging usable mismatch', () => {
    const resource = {
      name: 'diskless-res',
      flags: ['DRBD_DISKLESS'],
      volumes: [
        {
          provider_kind: 'DISKLESS',
          allocated_size_kib: 0,
          definition_size_kib: 10 * GIB,
          usable_size_kib: 0,
        },
      ],
    } as ResourceDataType;

    expect(summarizeResourceSize(resource)).toMatchObject({
      shortVolumes: [],
      label: '10.00 GiB',
    });
  });

  it('falls back to allocated size on older controllers without definition_size_kib', () => {
    const diskful = {
      name: 'legacy',
      flags: [],
      volumes: [{ provider_kind: 'LVM', allocated_size_kib: 8 * GIB }],
    } as ResourceDataType;
    expect(summarizeResourceSize(diskful)).toMatchObject({
      definitionKib: null,
      usableKib: null,
      label: '8.00 GiB',
      sortKib: 8 * GIB,
    });

    const diskless = {
      name: 'legacy-diskless',
      flags: ['DISKLESS'],
      volumes: [{ provider_kind: 'DISKLESS', allocated_size_kib: 0 }],
    } as ResourceDataType;
    expect(summarizeResourceSize(diskless).label).toBeNull();
  });
});

describe('summarizeResourceSize with several volumes', () => {
  const summarize = (...usable: (number | undefined)[]) =>
    summarizeResourceSize({
      volumes: usable.map((usable_size_kib, volume_number) => ({
        volume_number,
        definition_size_kib: GIB,
        usable_size_kib,
      })),
    } as ResourceDataType);

  it('does not warn or total the usable size while a volume has not reported it', () => {
    expect(summarize(GIB, undefined)).toMatchObject({ usableKib: null, shortVolumes: [] });
  });

  it('flags a short volume even when another is rounded up past the difference', () => {
    expect(summarize(GIB - MIB, GIB + 4 * MIB)).toMatchObject({
      usableKib: 2 * GIB + 3 * MIB,
      shortVolumes: [{ volumeNumber: 0, usableKib: GIB - MIB }],
    });
  });
});
