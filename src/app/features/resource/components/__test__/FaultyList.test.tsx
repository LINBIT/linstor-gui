// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Link } from 'react-router-dom';
import { FaultyList } from '../FaultyList';
import { focusFaultyState } from '../../faultyFocus';

// Mock the translation hook
const mockT = vi.fn((key: string) => {
  const translations: Record<string, string> = {
    'common:faulty_resource': 'Faulty Resources',
    'common:all_resources_are_healthy': 'All resources are healthy',
    'common:name': 'Name',
    'common:node': 'Node',
    'common:created_on': 'Created On',
    'common:port': 'Port',
    'common:usage_status': 'Usage Status',
    'common:connection_status': 'Connection Status',
    'common:state': 'State',
  };
  return translations[key] || key;
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

// Mock navigation
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock time formatting utility
vi.mock('@app/utils/time', () => ({
  formatTime: vi.fn((timestamp) => `formatted-${timestamp}`),
}));

// Mock resource utilities
vi.mock('@app/utils/resource', () => ({
  getResourceState: vi.fn((resource) => `state-${resource.name}`),
  getFaultyVolumeNumbers: vi.fn(() => []),
}));

// Mock the faulty resources hook
import { useFaultyResources } from '../../hooks/useFaultyResources';
vi.mock('../../hooks/useFaultyResources', () => ({
  useFaultyResources: vi.fn(),
}));

const mockUseFaultyResources = vi.mocked(useFaultyResources);

/** The component reads only `data` and `isLoading` off the query result. */
const mockQuery = (value: { data?: unknown; isLoading: boolean }) =>
  mockUseFaultyResources.mockReturnValue(value as unknown as ReturnType<typeof useFaultyResources>);

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

// The table is a lazy chunk: wait until it has rendered.
const renderTable = async (component: React.ReactElement) => {
  const result = renderWithProviders(component);
  await screen.findByRole('table');
  return result;
};

const renderWithProviders = (component: React.ReactElement) => {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{component}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('FaultyList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Basic Rendering', () => {
    it('should render faulty resources title', () => {
      mockQuery({
        data: [],
        isLoading: false,
        error: null,
      } as any);

      renderWithProviders(<FaultyList />);

      expect(screen.getByText('Faulty Resources')).toBeInTheDocument();
    });

    it('should show empty message when no faulty resources', () => {
      mockQuery({
        data: [],
        isLoading: false,
        error: null,
      } as any);

      renderWithProviders(<FaultyList />);

      expect(screen.getByText('All resources are healthy')).toBeInTheDocument();
    });

    it('should show empty message when resources is null', () => {
      mockQuery({
        data: null,
        isLoading: false,
        error: null,
      } as any);

      renderWithProviders(<FaultyList />);

      expect(screen.getByText('All resources are healthy')).toBeInTheDocument();
    });

    it('should show empty message when resources is undefined', () => {
      mockQuery({
        data: undefined,
        isLoading: false,
        error: null,
      } as any);

      renderWithProviders(<FaultyList />);

      expect(screen.getByText('All resources are healthy')).toBeInTheDocument();
    });
  });

  describe('Table Rendering with Data', () => {
    const mockFaultyResources = [
      {
        name: 'faulty-resource-1',
        node_name: 'node1',
        create_timestamp: '2024-01-01T00:00:00Z',
        state: { in_use: true },
        layer_object: {
          drbd: {
            drbd_resource_definition: { port: 7000 },
            connections: {
              node2: { connected: false, message: 'Connection failed' },
            },
          },
        },
      },
      {
        name: 'faulty-resource-2',
        node_name: 'node2',
        create_timestamp: '2024-01-02T00:00:00Z',
        state: { in_use: false },
        layer_object: {
          drbd: {
            drbd_resource_definition: { port: 7001 },
            connections: {},
          },
        },
      },
    ];

    it('should render table when faulty resources exist', async () => {
      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
        error: null,
      } as any);

      await renderTable(<FaultyList />);

      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.queryByText('All resources are healthy')).not.toBeInTheDocument();
    });

    it('should render correct table headers', async () => {
      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
        error: null,
      } as any);

      await renderTable(<FaultyList />);

      expect(screen.getByText('Name')).toBeInTheDocument();
      expect(screen.getByText('Node')).toBeInTheDocument();
      expect(screen.getByText('Created On')).toBeInTheDocument();
      expect(screen.getByText('Usage Status')).toBeInTheDocument();
      expect(screen.getByText('Connection Status')).toBeInTheDocument();
      expect(screen.getByText('State')).toBeInTheDocument();
    });

    it('should render resource data in table rows', async () => {
      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
        error: null,
      } as any);

      await renderTable(<FaultyList />);

      expect(screen.getByText('faulty-resource-1')).toBeInTheDocument();
      expect(screen.getByText('faulty-resource-2')).toBeInTheDocument();
      expect(screen.getByText('node1')).toBeInTheDocument();
      expect(screen.getByText('node2')).toBeInTheDocument();
    });
  });

  describe('Loading State', () => {
    // isLoading is the first load only: no data yet.
    it('shows a skeleton, not "all healthy", until the resources are known', () => {
      mockQuery({ data: undefined, isLoading: true });

      const { container } = renderWithProviders(<FaultyList />);

      expect(container.querySelector('.ant-skeleton')).not.toBeNull();
      expect(screen.queryByText('All resources are healthy')).toBeNull();
      expect(screen.queryByRole('table')).toBeNull();
    });
  });

  describe('Navigation', () => {
    it('should navigate to resource overview when clicking resource name', async () => {
      const mockFaultyResources = [
        {
          name: 'test-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: { drbd: { connections: {} } },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      const resourceLink = screen.getByRole('link', { name: 'test-resource' });
      expect(resourceLink).toBeInTheDocument();
      expect(resourceLink).toHaveAttribute('href', '/storage-configuration/resource-overview?resource=test-resource');
    });

    it('should navigate to node page when clicking node name', async () => {
      const mockFaultyResources = [
        {
          name: 'test-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: { drbd: { connections: {} } },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      const nodeLink = screen.getByRole('link', { name: 'test-node' });
      expect(nodeLink).toBeInTheDocument();
      expect(nodeLink).toHaveAttribute('href', '/inventory/nodes/test-node');
    });
  });

  describe('Usage Status Display', () => {
    it('should show InUse status with green icon for used resources', async () => {
      const mockFaultyResources = [
        {
          name: 'used-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: true },
          layer_object: { drbd: { connections: {} } },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('InUse')).toBeInTheDocument();
    });

    it('should show Unused status with grey icon for unused resources', async () => {
      const mockFaultyResources = [
        {
          name: 'unused-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: { drbd: { connections: {} } },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('Unused')).toBeInTheDocument();
    });
  });

  describe('Connection Status Display', () => {
    it('should show OK for resources with no connections', async () => {
      const mockFaultyResources = [
        {
          name: 'no-conn-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: {
            drbd: { connections: {} },
          },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('OK')).toBeInTheDocument();
    });

    it('should show failure details for disconnected resources', async () => {
      const mockFaultyResources = [
        {
          name: 'failed-conn-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: {
            drbd: {
              connections: {
                node2: { connected: false, message: 'Connection timeout' },
              },
            },
          },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('node2 Connection timeout')).toBeInTheDocument();
    });

    it('tags the connection status and the state as the Resource Overview does', async () => {
      mockQuery({
        data: [
          {
            name: 'r1',
            node_name: 'node1',
            uuid: 'u1',
            create_timestamp: '2024-01-01T00:00:00Z',
            state: { in_use: false },
            layer_object: { drbd: { connections: { node2: { connected: false, message: 'Connecting' } } } },
          },
          {
            name: 'r2',
            node_name: 'node2',
            uuid: 'u2',
            create_timestamp: '2024-01-01T00:00:00Z',
            state: { in_use: false },
            layer_object: { drbd: { connections: {} } },
          },
        ],
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      const toneOf = (text: string) => screen.getByText(text).closest('.ant-tag')?.getAttribute('data-tone');
      expect(toneOf('node2 Connecting')).toBe('danger');
      expect(toneOf('OK')).toBe('success');
      expect(toneOf('state-r1')).toBe('info');
    });

    it('should show OK for connected resources', async () => {
      const mockFaultyResources = [
        {
          name: 'connected-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: {
            drbd: {
              connections: {
                node2: { connected: true, message: 'Connected' },
              },
            },
          },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('OK')).toBeInTheDocument();
    });

    it('should handle multiple connection failures', async () => {
      const mockFaultyResources = [
        {
          name: 'multi-fail-resource',
          node_name: 'test-node',
          create_timestamp: '2024-01-01T00:00:00Z',
          state: { in_use: false },
          layer_object: {
            drbd: {
              connections: {
                node2: { connected: false, message: 'Timeout' },
                node3: { connected: false, message: 'Network error' },
              },
            },
          },
        },
      ];

      mockQuery({
        data: mockFaultyResources,
        isLoading: false,
      });

      await renderTable(<FaultyList />);

      expect(screen.getByText('node2 Timeout,node3 Network error')).toBeInTheDocument();
    });
  });

  describe('Translation Keys', () => {
    it('should use correct translation keys', () => {
      mockQuery({
        data: [],
        isLoading: false,
      });

      renderWithProviders(<FaultyList />);

      expect(mockT).toHaveBeenCalledWith('common:faulty_resource');
      expect(mockT).toHaveBeenCalledWith('common:all_resources_are_healthy');
    });
  });
  describe('Opened from the header icon', () => {
    const scrollIntoView = vi.fn();
    beforeEach(() => {
      Element.prototype.scrollIntoView = scrollIntoView;
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    const renderAt = (state?: unknown) =>
      render(
        <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
          <Link to="/" state={focusFaultyState}>
            header icon
          </Link>
          <FaultyList />
        </MemoryRouter>,
      );

    it('scrolls the list into view once it has loaded, not while it is a skeleton', () => {
      mockQuery({ data: undefined, isLoading: true });
      const { rerender } = renderAt(focusFaultyState);
      expect(scrollIntoView).not.toHaveBeenCalled();

      mockQuery({ data: [{ name: 'r1', node_name: 'n1', uuid: 'u1' }], isLoading: false });
      rerender(
        <MemoryRouter initialEntries={[{ pathname: '/', state: focusFaultyState }]}>
          <FaultyList />
        </MemoryRouter>,
      );
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
      expect(screen.getByRole('region', { name: 'Faulty Resources' })).toBeInTheDocument();
    });

    it('scrolls to it again on every click, also when the dashboard is already open', () => {
      mockQuery({ data: [], isLoading: false });
      renderAt();
      expect(scrollIntoView).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText('header icon'));
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByText('header icon'));
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    });
  });
});
