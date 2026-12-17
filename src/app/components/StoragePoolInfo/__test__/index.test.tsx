// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoragePoolInfo, StoragePoolInfoSkeleton } from '../index';

// Mock the getStoragePool API function
const mockGetStoragePool = vi.fn();
vi.mock('@app/features/storagePool', () => ({
  getStoragePool: () => mockGetStoragePool(),
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) => {
      if (values?.used) return `${values.name}: ${values.used} used, ${values.free} free`;
      const translations: Record<string, string> = {
        'common:storage_pool_overview': 'Storage Pool Overview',
      };
      return translations[key] || key;
    },
  }),
}));

// Mock formatBytes utility
vi.mock('@app/utils/size', () => ({
  formatBytes: (bytes: number) => `${bytes} B`,
}));

// Mock useWindowSize hook
const mockUseWindowSize = vi.fn();
vi.mock('@app/hooks', () => ({
  useWindowSize: () => mockUseWindowSize(),
  useThemeMode: () => ({ mode: 'light', setMode: vi.fn() }),
}));

// Test data
const mockStoragePoolData = {
  data: [
    {
      node_name: 'node1',
      storage_pool_name: 'pool1',
      provider_kind: 'LVM',
      total_capacity: 1000000000, // 1GB
      free_capacity: 400000000, // 400MB
    },
    {
      node_name: 'node1',
      storage_pool_name: 'pool2',
      provider_kind: 'ZFS',
      total_capacity: 2000000000, // 2GB
      free_capacity: 800000000, // 800MB
    },
    {
      node_name: 'node2',
      storage_pool_name: 'pool1',
      provider_kind: 'LVM',
      total_capacity: 1500000000, // 1.5GB
      free_capacity: 600000000, // 600MB
    },
    {
      node_name: 'node2',
      storage_pool_name: 'pool2',
      provider_kind: 'ZFS',
      total_capacity: 1800000000, // 1.8GB
      free_capacity: 500000000, // 500MB
    },
    {
      node_name: 'node3',
      storage_pool_name: 'diskless-pool',
      provider_kind: 'DISKLESS',
      total_capacity: 0,
      free_capacity: 0,
    },
  ],
};

const mockEmptyData = {
  data: [],
};

const mockSinglePoolData = {
  data: [
    {
      node_name: 'node1',
      storage_pool_name: 'pool1',
      provider_kind: 'LVM',
      total_capacity: 1000000000,
      free_capacity: 400000000,
    },
  ],
};

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

const renderWithQueryClient = (component: React.ReactElement) => {
  const queryClient = createTestQueryClient();
  return render(<QueryClientProvider client={queryClient}>{component}</QueryClientProvider>);
};

const loadedSeries = () =>
  waitFor(() => {
    const groups = Array.from(document.querySelectorAll('.storage-pool-series'));
    expect(groups.length).toBeGreaterThan(0);
    return groups;
  });

describe('StoragePoolInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseWindowSize.mockReturnValue({
      width: 1920,
      height: 1080,
    });
  });

  describe('basic rendering', () => {
    it('should render the card with correct title', () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      expect(screen.getByText('Storage Pool Overview')).toBeInTheDocument();
    });

    it('shows a skeleton as tall as the chart, not the chart, while the pools load', () => {
      mockGetStoragePool.mockImplementation(() => new Promise(() => {}));

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      expect(container.querySelector('.storage-pool-chart')).not.toBeInTheDocument();
      const skeleton = container.querySelector('.ant-skeleton-node');
      expect(skeleton).toBeInTheDocument();
      expect((skeleton as HTMLElement).style.height).toBe('500px');
    });

    it('renders the standalone StoragePoolInfoSkeleton', () => {
      const { container } = render(<StoragePoolInfoSkeleton />);
      const skeleton = container.querySelector('.ant-skeleton-node');
      expect(skeleton).toBeInTheDocument();
      expect((skeleton as HTMLElement).style.height).toBe('500px');
    });
  });

  describe('data processing', () => {
    it('should filter out DISKLESS provider kind', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      const groups = await loadedSeries();
      const seriesNames = groups.map((g) => g.getAttribute('data-series-name') || '');

      expect(seriesNames.some((name) => name.includes('diskless-pool'))).toBe(false);
    });

    it('should handle empty data gracefully', async () => {
      mockGetStoragePool.mockResolvedValue(mockEmptyData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await waitFor(() => {
        expect(container.querySelector('.storage-pool-chart svg')).toBeInTheDocument();
      });

      expect(container.querySelectorAll('.storage-pool-series')).toHaveLength(0);
      expect(screen.queryAllByTestId('storage-pool-xaxis-label')).toHaveLength(0);
    });

    it('should process multiple nodes and pools in used-capacity descending order', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      const groups = await loadedSeries();
      const labels = screen.getAllByTestId('storage-pool-xaxis-label').map((el) => el.textContent);

      // Categories are sorted by used capacity desc, excluding DISKLESS-only node3.
      expect(labels).toEqual(['node2', 'node1']);
      expect(groups).toHaveLength(6); // 2 pools x (used + free) + Node used + Node free
    });

    it('should generate correct series names for used and free capacity', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      const groups = await loadedSeries();
      const seriesNames = groups.map((g) => g.getAttribute('data-series-name'));

      expect(seriesNames).toEqual([
        'pool1 - Used',
        'pool1 - Free',
        'pool2 - Used',
        'pool2 - Free',
        'Node - Used',
        'Node - Free',
      ]);
    });

    it('should show the total of each series next to its legend label', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const legendValues = Array.from(document.querySelectorAll('.storage-pool-custom-legend-value')).map(
        (el) => el.textContent,
      );
      expect(legendValues).toContain('1500000000 B');
      expect(legendValues).toContain('1000000000 B');
      expect(legendValues).toContain('4000000000 B');
      expect(legendValues).toHaveLength(6);
    });
  });

  describe('chart layout and responsive behavior', () => {
    it('should set chart height to 500 when window height > 900', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const svg = container.querySelector('.storage-pool-chart svg');
      expect(svg?.getAttribute('height')).toBe('500');
    });

    it('should adjust chart height to 300 when window height <= 900', async () => {
      mockUseWindowSize.mockReturnValue({
        width: 1200,
        height: 800,
      });

      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const svg = container.querySelector('.storage-pool-chart svg');
      expect(svg?.getAttribute('height')).toBe('300');
    });

    it('should expand width to nodeCount * 400 when there are 5 or more nodes', async () => {
      const manyNodesData = {
        data: Array.from({ length: 6 }, (_, i) => ({
          node_name: `node${i + 1}`,
          storage_pool_name: 'pool1',
          provider_kind: 'LVM',
          total_capacity: 1000000000,
          free_capacity: 400000000,
        })),
      };

      mockGetStoragePool.mockResolvedValue(manyNodesData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const svg = container.querySelector('.storage-pool-chart svg');
      expect(svg?.getAttribute('width')).toBe('2400');
    });

    it('should observe container resize to keep chart width and hover regions in sync', async () => {
      const observe = vi.fn();
      const disconnect = vi.fn();
      const resizeObserverMock = vi.fn(function () {
        return {
          observe,
          unobserve: vi.fn(),
          disconnect,
        };
      });

      global.ResizeObserver = resizeObserverMock as unknown as typeof ResizeObserver;
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { unmount } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      expect(resizeObserverMock).toHaveBeenCalledTimes(1);
      expect(observe).toHaveBeenCalledTimes(1);

      unmount();

      expect(disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('interactions', () => {
    it('highlights a series across all nodes when hovering its legend entry', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const firstLegendItem = container.querySelector('.storage-pool-custom-legend-item') as HTMLElement;
      fireEvent.mouseEnter(firstLegendItem);

      expect(container.querySelector('.storage-pool-chart')).toHaveClass('is-legend-hovering');
      expect(firstLegendItem).toHaveClass('is-highlighted');
      const highlightedBars = container.querySelectorAll('.storage-pool-hovered-series-segment');
      expect(highlightedBars).toHaveLength(2);

      fireEvent.mouseLeave(firstLegendItem);

      expect(container.querySelector('.storage-pool-chart')).not.toHaveClass('is-legend-hovering');
      expect(container.querySelectorAll('.storage-pool-hovered-series-segment')).toHaveLength(0);
    });

    it('shows the floating segment tooltip and marks the segment on bar hover', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const firstBar = container.querySelector('.storage-pool-series rect') as SVGRectElement;
      fireEvent.mouseEnter(firstBar);

      expect(firstBar).toHaveClass('storage-pool-hovered-segment');
      const segmentTooltip = container.querySelector('.storage-pool-segment-tooltip');
      expect(segmentTooltip).toBeInTheDocument();
      expect(segmentTooltip).toHaveTextContent('node2');
      expect(segmentTooltip).toHaveTextContent('pool1 - Used:');
      expect(segmentTooltip).toHaveTextContent('900000000 B');

      fireEvent.mouseLeave(firstBar);
      expect(firstBar).not.toHaveClass('storage-pool-hovered-segment');
      expect(container.querySelector('.storage-pool-segment-tooltip')).not.toBeInTheDocument();
    });

    it('shows the node overlay tooltip on column hover and highlights a single segment from its metric', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const chartRoot = container.querySelector('.storage-pool-chart') as HTMLDivElement;
      vi.spyOn(chartRoot, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 800,
        bottom: 500,
        width: 800,
        height: 500,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      // First node column sits on the left half of the 800px chart.
      fireEvent.mouseMove(chartRoot, { clientX: 250, clientY: 200 });

      const nodeTooltip = container.querySelector('.storage-pool-node-tooltip') as HTMLElement;
      expect(nodeTooltip).toBeInTheDocument();
      expect(screen.getAllByTestId('storage-pool-xaxis-label')[0]).toHaveClass('storage-pool-hovered-xaxis-label');

      // Hovering a metric inside the node tooltip highlights only that node's segment.
      const firstMetric = nodeTooltip.querySelector('.storage-pool-node-tooltip-metric') as HTMLElement;
      fireEvent.mouseEnter(firstMetric);
      expect(container.querySelectorAll('.storage-pool-hovered-series-segment')).toHaveLength(1);
    });
  });

  describe('keyboard and screen reader', () => {
    const targets = () => screen.getAllByRole('img').filter((el) => el.classList.contains('storage-pool-node-focus'));

    it('names the chart and reads out the figures of each node', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);
      const { container } = renderWithQueryClient(<StoragePoolInfo />);
      await loadedSeries();

      expect(screen.getByRole('group', { name: 'Storage Pool Overview' })).toHaveAccessibleDescription(
        'common:storage_pool_chart_hint',
      );
      expect(targets().map((el) => el.getAttribute('aria-label'))).toEqual([
        'node2; pool1: 900000000 B used, 600000000 B free; pool2: 1300000000 B used, 500000000 B free; common:storage_pool_node_total: 2200000000 B used, 1100000000 B free',
        'node1; pool1: 600000000 B used, 400000000 B free; pool2: 1200000000 B used, 800000000 B free; common:storage_pool_node_total: 1800000000 B used, 1200000000 B free',
      ]);
      expect(container.querySelector('.storage-pool-chart svg')).toHaveAttribute('aria-hidden', 'true');
    });

    it('is one tab stop, moves between nodes with the arrow keys, and shows the focused node', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);
      const { container } = renderWithQueryClient(<StoragePoolInfo />);
      await loadedSeries();
      const [first, second] = targets();
      const labels = screen.getAllByTestId('storage-pool-xaxis-label');
      expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);

      act(() => first.focus());
      expect(container.querySelector('.storage-pool-node-tooltip')).toBeInTheDocument();
      expect(labels[0]).toHaveClass('storage-pool-hovered-xaxis-label');

      fireEvent.keyDown(first, { key: 'ArrowRight' });
      expect(second).toHaveFocus();
      expect([first.tabIndex, second.tabIndex]).toEqual([-1, 0]);
      expect(labels[1]).toHaveClass('storage-pool-hovered-xaxis-label');

      // Stays on the last node.
      fireEvent.keyDown(second, { key: 'ArrowRight' });
      expect(second).toHaveFocus();
      fireEvent.keyDown(second, { key: 'Home' });
      expect(first).toHaveFocus();

      act(() => first.blur());
      await waitFor(() => expect(container.querySelector('.storage-pool-node-tooltip')).not.toBeInTheDocument());
    });
  });

  describe('edge cases', () => {
    it('should handle single pool without node totals', async () => {
      mockGetStoragePool.mockResolvedValue(mockSinglePoolData);

      renderWithQueryClient(<StoragePoolInfo />);

      const groups = await loadedSeries();
      const seriesNames = groups.map((g) => g.getAttribute('data-series-name') || '');

      expect(seriesNames.filter((name) => name.startsWith('Node -'))).toHaveLength(0);
    });

    it('should handle null/undefined capacity values', async () => {
      const dataWithNulls = {
        data: [
          {
            node_name: 'node1',
            storage_pool_name: 'pool1',
            provider_kind: 'LVM',
            total_capacity: null,
            free_capacity: undefined,
          },
        ],
      };

      mockGetStoragePool.mockResolvedValue(dataWithNulls);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await waitFor(() => {
        expect(container.querySelector('.storage-pool-chart svg')).toBeInTheDocument();
      });
    });

    it('should handle API error gracefully', async () => {
      mockGetStoragePool.mockRejectedValue(new Error('API Error'));

      renderWithQueryClient(<StoragePoolInfo />);

      expect(screen.getByText('Storage Pool Overview')).toBeInTheDocument();
    });

    it('should assign different colors to different pools', async () => {
      mockGetStoragePool.mockResolvedValue(mockStoragePoolData);

      const { container } = renderWithQueryClient(<StoragePoolInfo />);

      await loadedSeries();

      const pool1Fill = container
        .querySelector('.storage-pool-series[data-series-name="pool1 - Used"] rect')
        ?.getAttribute('fill');
      const pool2Fill = container
        .querySelector('.storage-pool-series[data-series-name="pool2 - Used"] rect')
        ?.getAttribute('fill');

      expect(pool1Fill).toBeTruthy();
      expect(pool2Fill).toBeTruthy();
      expect(pool1Fill).not.toBe(pool2Fill);
    });
  });
});
