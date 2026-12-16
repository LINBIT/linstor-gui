// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { FormInstance } from 'antd';
import type { TFunction } from 'i18next';

import type { AgentPlatform, CatalogAgent } from '../agentCatalog';
import type { OcfAgentWithMetadata } from '../types';
import { useAgentList } from '../useAgentList';

const catalog = vi.hoisted(() => ({
  loaded: new Map<string, unknown[]>(),
  load: vi.fn(),
}));

vi.mock('../agentCatalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../agentCatalog')>();
  return {
    ...actual,
    loadPlatformAgents: catalog.load,
    arePlatformsLoaded: (platforms: AgentPlatform[]) => platforms.every((p) => catalog.loaded.has(p)),
    getCachedPlatformAgents: () => actual.AGENT_PLATFORMS.flatMap((p) => catalog.loaded.get(p) ?? []),
  };
});

const catalogAgent = (platform: AgentPlatform, name: string) =>
  ({ platform, provider: 'linbit', name, parameters: [] }) as unknown as CatalogAgent;

const AGENTS: Record<AgentPlatform, CatalogAgent[]> = {
  linux: [catalogAgent('linux', 'drbd')],
  windows: [catalogAgent('windows', 'windows_service')],
};

const entry = (agent_type: string): OcfAgentWithMetadata => ({
  instanceId: 0,
  metadata: null,
  position: { section: 'resources', array_index: null, key: 'start', index: 0 },
  item: {
    original: `ocf:linbit:${agent_type} x`,
    is_ocf: true,
    ocf_agent: {
      original: `ocf:linbit:${agent_type} x`,
      provider: 'linbit',
      agent_type,
      instance_name: 'x',
      params: [],
    },
  },
});

const t = ((key: string) => key) as unknown as TFunction;
const form = {} as FormInstance;

// Platforms whose download fails. A cap keeps a retry loop from hanging the run.
let failing: Set<AgentPlatform>;
const MAX_LOADS = 20;

const loadsOf = (platform: AgentPlatform) => catalog.load.mock.calls.filter(([p]) => p === platform).length;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

describe('useAgentList catalog loading', () => {
  beforeEach(() => {
    failing = new Set();
    catalog.loaded.clear();
    catalog.load.mockReset();
    catalog.load.mockImplementation((platform: AgentPlatform) => {
      if (catalog.load.mock.calls.length > MAX_LOADS) return new Promise(() => {});
      if (failing.has(platform)) return Promise.reject(new Error('Failed to fetch dynamically imported module'));
      catalog.loaded.set(platform, AGENTS[platform]);
      return Promise.resolve(AGENTS[platform]);
    });
  });

  it('tries a failing catalog once, keeps the loaded one, and loads it again on request', async () => {
    failing.add('windows');
    const { result } = renderHook(() => useAgentList(form, t));
    await waitFor(() => expect(result.current.catalogLoading).toBe(false));
    expect(result.current.catalogFailed).toBe(false);

    act(() => result.current.setParsedAgents([entry('windows_service')]));
    await settle();

    expect(loadsOf('windows')).toBe(1);
    expect(result.current.catalogLoading).toBe(false);
    expect(result.current.catalogFailed).toBe(true);
    expect(result.current.agentList).toEqual(AGENTS.linux);

    failing.clear();
    act(() => result.current.retryFailedPlatforms());
    await settle();

    expect(loadsOf('windows')).toBe(2);
    expect(result.current.catalogFailed).toBe(false);
    expect(result.current.agentList).toEqual([...AGENTS.linux, ...AGENTS.windows]);
  });

  it('does not report a failed catalog that the configuration does not need', async () => {
    failing.add('windows');
    const { result } = renderHook(() => useAgentList(form, t));
    act(() => result.current.setParsedAgents([entry('drbd')]));
    await settle();

    act(() => result.current.ensurePlatforms(['linux', 'windows']));
    await settle();

    expect(result.current.failedPlatforms).toEqual(['windows']);
    expect(result.current.catalogFailed).toBe(false);
  });

  it('keeps loading until every requested catalog has settled', async () => {
    const finish = {} as Record<AgentPlatform, () => void>;
    catalog.load.mockImplementation(
      (platform: AgentPlatform) =>
        new Promise((resolve) => {
          finish[platform] = () => {
            catalog.loaded.set(platform, AGENTS[platform]);
            resolve(AGENTS[platform]);
          };
        }),
    );
    const { result } = renderHook(() => useAgentList(form, t));
    const finishLinux = finish.linux;
    act(() => result.current.ensurePlatforms(['windows']));

    await act(async () => finishLinux());
    expect(result.current.agentList).toEqual(AGENTS.linux);
    expect(result.current.catalogLoading).toBe(true);

    await act(async () => finish.windows());
    expect(result.current.agentList).toEqual([...AGENTS.linux, ...AGENTS.windows]);
    expect(result.current.catalogLoading).toBe(false);
  });

  it('does not loop when every catalog fails', async () => {
    failing.add('linux').add('windows');
    const { result } = renderHook(() => useAgentList(form, t));
    act(() => result.current.setParsedAgents([entry('drbd')]));
    await settle();

    expect(loadsOf('linux')).toBe(1);
    expect(loadsOf('windows')).toBe(1);
    expect(result.current.catalogLoading).toBe(false);
    expect(result.current.catalogFailed).toBe(true);
  });
});
