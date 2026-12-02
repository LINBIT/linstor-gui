// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect, vi, beforeEach } from 'vitest';

const service = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@app/requests', () => ({ default: service }));

import { createISCSIExport, createNFSExport, createNVMEExport, getGatewayStatus, getNFSList } from '../api';
import type { ISCSIResource, NFSResource, NVMEOFResource } from '../types';

// The linstor-gateway endpoints each call goes to (REST API v2).
describe('gateway api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.get.mockResolvedValue({ data: [] });
    service.post.mockResolvedValue({ data: {} });
  });

  it('lists NFS exports and reads the health check', async () => {
    await getNFSList();
    await getGatewayStatus();
    expect(service.get.mock.calls).toEqual([['/api/v2/nfs'], ['/api/v2/status']]);
  });

  it('posts each kind of export to its own endpoint', async () => {
    const nfs = { name: 'share1' } as NFSResource;
    const iscsi = { iqn: 'iqn.2024-01.com.example:t1' } as ISCSIResource;
    const nvme = { nqn: 'nqn.2024-01.com.example:nvme:t1' } as NVMEOFResource;

    await createNFSExport(nfs);
    await createISCSIExport(iscsi);
    await createNVMEExport(nvme);

    expect(service.post.mock.calls).toEqual([
      ['/api/v2/nfs', nfs],
      ['/api/v2/iscsi', iscsi],
      ['/api/v2/nvme-of', nvme],
    ]);
  });
});
