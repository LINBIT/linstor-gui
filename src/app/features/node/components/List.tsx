// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useRef, useState } from 'react';
import { Form, Space, Table, Dropdown, Tooltip } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import type { TableProps } from '@app/components/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { MoreOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import { RegexFilterHint } from '@app/components/RegexFilterHint';
import PropertyForm, { PropertyFormRef } from '@app/components/PropertyForm';
import Button from '@app/components/Button';
import { Link } from '@app/components/Link';
import { SupportStatus } from '@app/components/SupportStatus';
import {
  getNodes,
  getNodeCount,
  deleteNode,
  updateNode,
  lostNode,
  evictNode,
  reconnectNode,
  getControllerVersion,
} from '../api';
import { SearchForm } from '@app/components/SearchForm';
import { uniqId } from '@app/utils/stringUtils';
import { NodeDataType, NodeListQuery, UpdateNodeRequestBody } from '../types';
import { omit } from '@app/utils/object';
import { FaLinux, FaWindows } from 'react-icons/fa';
import { UIMode } from '@app/features/settings/types';
import { useUIMode } from '@app/features/settings/useSettings';
import { compareVersions } from '@app/utils/version';
import { Popconfirm } from '@app/components/Popconfirm';
import { ActiveControllerTag } from './ActiveControllerTag';
import { EvacuateNodeModal, RestoreNodeModal } from './NodeMaintenanceModals';
import { canEvictNode, canReconnectNode, isNodeOnline, isNodeRestorable } from '../maintenance';
import { useDeleteAction, deletingRowClass } from '@app/hooks/useDeleteAction';
import { useLINSTORNodeEvents } from '@app/hooks/useLINSTOREvents';
import { labelRowCheckbox } from '@app/utils/rowSelection';
import { useInvalidateResourcesView } from '@app/features/resource/hooks/useResourcesView';
import { ActionColumnTitle } from '@app/components/ActionColumnTitle';
import { useActiveController } from '../hooks/useActiveController';

export const List = () => {
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const propertyFormRef = useRef<PropertyFormRef>(null);
  const [initialProps, setInitialProps] = useState<Record<string, unknown>>();
  const [current, setCurrent] = useState<NodeDataType>();
  const [evacuateTarget, setEvacuateTarget] = useState<string>();
  const [restoreTarget, setRestoreTarget] = useState<string>();

  const navigate = useNavigate();
  const location = useLocation();

  const [form] = Form.useForm();

  const { t } = useTranslation(['node', 'common']);

  // A node filter from the URL (?nodes=a,b) fills the search field through the
  // form's initialValues: the form does not exist yet while state initialises.
  const [nodesFromUrl] = useState(() => new URLSearchParams(location.search).get('nodes')?.split(','));

  const [query, setQuery] = useState<NodeListQuery>(() => ({
    limit: 10,
    offset: 0,
    nodes: nodesFromUrl,
  }));

  const mode = useUIMode();
  const activeController = useActiveController();

  useLINSTORNodeEvents();

  const { data: linstorVersion, isFetched: versionFetched } = useQuery({
    queryKey: ['linstorVersion'],
    queryFn: () => getControllerVersion(),
  });

  const platformColumnAvailable = versionFetched && compareVersions(linstorVersion?.data?.rest_api_version, '1.28.0');

  const {
    data: nodes,
    refetch,
    isPending: nodeLoading,
  } = useQuery({
    queryKey: ['getNodes', query],
    queryFn: () => getNodes(query),
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
  });

  const { data: stats, isPending: statsLoading } = useQuery({
    queryKey: ['getNodeCount'],
    queryFn: () => getNodeCount(),
  });

  const handleSearch = () => {
    const values = form.getFieldsValue();

    const newQuery: NodeListQuery = { ...query };

    if (values.name) {
      newQuery.nodes = [values.name];

      const query = new URLSearchParams({
        nodes: values.name,
      });

      const new_url = `${location.pathname}?${query.toString()}`;

      navigate(new_url);
    }

    setQuery(newQuery);
  };

  const handleReset = () => {
    form.resetFields();
    setQuery({});
    navigate(mode === UIMode.HCI ? '/hci/inventory/nodes' : '/inventory/nodes');
  };

  const onSelectChange = (newSelectedRowKeys: React.Key[]) => {
    setSelectedRowKeys(newSelectedRowKeys);
  };

  const rowSelection = {
    selectedRowKeys,
    onChange: onSelectChange,
    getCheckboxProps: labelRowCheckbox((node: NodeDataType) => node.name),
  };

  const invalidateResourcesView = useInvalidateResourcesView();

  const del = useDeleteAction<NodeDataType>({
    remove: (node) => deleteNode(node.name ?? ''),
    keyOf: (node) => node.uuid ?? node.name ?? '',
    nameOf: (node) => node.name ?? '',
    // Runs once every delete finished, failed ones included: a bulk delete
    // with some failures has still removed resources with the others.
    refresh: () => {
      invalidateResourcesView();
      return refetch();
    },
  });

  const lostMutation = useMutation({
    mutationKey: ['lostNode'],
    mutationFn: (node: string) => lostNode(node),
    onSuccess: () => {
      refetch();
    },
    // Settled, not only succeeded: losing a node drops its resources, and one
    // that failed without a reply may still have reached the controller.
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const evictMutation = useMutation({
    mutationKey: ['evictNode'],
    mutationFn: (node: string) => evictNode(node),
    onSuccess: () => {
      refetch();
    },
    // Settled, not only succeeded: evicting a node triggers re-placement of
    // its resources even if part of the operation reported an error.
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const reconnectMutation = useMutation({
    mutationKey: ['reconnectNode'],
    mutationFn: (node: string) => reconnectNode(node),
    onSuccess: () => {
      refetch();
    },
  });

  const updateMutation = useMutation({
    mutationKey: ['updateNode'],
    mutationFn: (data: UpdateNodeRequestBody) =>
      updateNode({
        node: current?.name ?? '',
        body: data,
      }),
    onSuccess: () => {
      refetch();
    },
  });

  const hasSelected = selectedRowKeys.length > 0;

  // Check if all selected nodes are offline (for lost button)
  const allSelectedOffline =
    hasSelected &&
    selectedRowKeys.every((key) => {
      const node = nodes?.data?.find((e) => e.uuid === key);
      return !isNodeOnline(node);
    });

  const handleDeleteBulk = async () => {
    const selected = (nodes?.data ?? []).filter((node) => node.name && selectedRowKeys.includes(node.uuid ?? ''));
    await del.run(selected);
    setSelectedRowKeys([]);
  };

  const handleLostBulk = () => {
    selectedRowKeys.forEach((ele) => {
      const node = nodes?.data?.find((e) => e.uuid === ele);
      if (node?.name) {
        lostMutation.mutate(node?.name);
      }
    });

    setSelectedRowKeys([]);
  };

  const platformColumn: NonNullable<TableProps<NodeDataType>['columns']>[number] = {
    title: t('node:platform'),
    key: 'platform',
    dataIndex: 'platform',
    render: (platform, record) => {
      if (platform === 'LINUX') {
        return (
          <span className="inline-flex items-center">
            <Tooltip title={record.os_variant}>
              <span className="inline-flex items-center">
                <FaLinux className="text-[32px] mr-1.5" />
              </span>
            </Tooltip>{' '}
            {platform}
          </span>
        );
      }
      if (platform === 'WINDOWS') {
        return (
          <span className="inline-flex items-center">
            <Tooltip title={record.os_variant}>
              <span className="inline-flex items-center">
                <FaWindows className="text-[28px] mr-1.5" />
              </span>
            </Tooltip>{' '}
            {platform}
          </span>
        );
      }
      return platform;
    },
  };

  const columns: TableProps<NodeDataType>['columns'] = [
    {
      title: t('node:node_name'),
      key: 'name',
      dataIndex: 'name',
      sorter: (a, b) => {
        if (a.name && b.name) {
          return a.name.localeCompare(b.name);
        } else {
          return 0;
        }
      },
      showSorterTooltip: false,
      render: (text, record) => {
        const nodeUrl = mode === UIMode.HCI ? `/hci/inventory/nodes/${record.name}` : `/inventory/nodes/${record.name}`;

        return (
          <span className="inline-flex flex-wrap items-center gap-2">
            <Link to={nodeUrl}>{text}</Link>
            {record.name === activeController && <ActiveControllerTag />}
          </span>
        );
      },
    },
    ...(platformColumnAvailable ? [platformColumn] : []),
    {
      title: t('node:default_ip'),
      key: 'ip',
      render: (_, item) => {
        return item?.net_interfaces?.find((e) => e.is_active)?.address ?? '';
      },
    },
    {
      title: t('node:default_port'),
      key: 'port',
      render: (_, item) => {
        return item?.net_interfaces?.find((e) => e.is_active)?.satellite_port ?? '';
      },
    },
    {
      title: t('node:node_type'),
      key: 'type',
      dataIndex: 'type',
      render: (type) => {
        return <Tag>{type}</Tag>;
      },
    },
    {
      title: t('node:node_status'),
      key: 'status',
      align: 'center',
      render: (_, item) => {
        const connected = isNodeOnline(item);
        return (
          <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center">
              <SupportStatus supported={connected} />
              <span className="ml-1">{item.connection_status}</span>
            </span>
            {item.flags?.map((flag) => (
              <Tag key={flag} tone="warning">
                {flag}
              </Tag>
            ))}
          </span>
        );
      },
    },
    {
      title: () => <ActionColumnTitle />,
      key: 'action',
      width: 150,
      align: 'center',
      render: (_, record) => (
        <Space size="small">
          <Dropdown
            menu={{
              items: [
                {
                  key: 'view',
                  label: t('common:view'),
                  onClick: () => {
                    navigate(
                      mode === UIMode.HCI ? `/hci/inventory/nodes/${record.name}` : `/inventory/nodes/${record.name}`,
                    );
                  },
                },
                {
                  key: 'edit',
                  label: t('common:edit'),
                  onClick: () => {
                    navigate(
                      mode === UIMode.HCI
                        ? `/hci/inventory/nodes/edit/${record.name}`
                        : `/inventory/nodes/edit/${record.name}`,
                    );
                  },
                },
                {
                  key: 'property',
                  label: t('common:property'),
                  onClick: () => {
                    setCurrent(record);
                    const currentData = omit(record.props ?? {}, 'CurStltConnName');
                    setInitialProps({
                      ...currentData,
                      name: record.name,
                    });
                    propertyFormRef.current?.openModal();
                  },
                },
                isNodeRestorable(record)
                  ? {
                      key: 'restore',
                      label: t('node:restore'),
                      onClick: () => setRestoreTarget(record.name),
                    }
                  : {
                      key: 'evacuate',
                      label: t('node:evacuate'),
                      onClick: () => setEvacuateTarget(record.name),
                    },
                ...(canEvictNode(record)
                  ? [
                      {
                        key: 'evict',
                        danger: true,
                        label: (
                          <Popconfirm
                            key="evict"
                            title={t('node:evict_node', { name: record.name })}
                            description={t('node:evict_description', { name: record.name })}
                            okType="danger"
                            onConfirm={() => evictMutation.mutateAsync(record.name || '').catch(() => undefined)}
                          >
                            <div className="w-full">{t('node:evict')}</div>
                          </Popconfirm>
                        ),
                      },
                    ]
                  : []),
                ...(canReconnectNode(record)
                  ? [
                      {
                        key: 'reconnect',
                        label: t('node:reconnect'),
                        onClick: () => {
                          if (record.name) {
                            reconnectMutation.mutate(record.name);
                          }
                        },
                      },
                    ]
                  : []),
                {
                  key: 'delete',
                  danger: true,
                  label: (
                    <Popconfirm
                      key="delete"
                      title={t('node:delete_node')}
                      description={t('node:are_you_sure_delete_node', { name: record.name })}
                      onConfirm={() => del.run([record])}
                    >
                      <div className="w-full">{t('common:delete')}</div>
                    </Popconfirm>
                  ),
                },
                {
                  key: 'lost',
                  danger: true,
                  label: (
                    <Popconfirm
                      key="lost"
                      title={t('node:lost_node')}
                      description={t('node:are_you_sure_lost_node', { name: record.name })}
                      onConfirm={() => {
                        lostMutation.mutate(record.name || '');
                      }}
                    >
                      <div className="w-full">{t('common:lost')}</div>
                    </Popconfirm>
                  ),
                },
              ],
            }}
          >
            <Button type="text" icon={<MoreOutlined />} />
          </Dropdown>
        </Space>
      ),
    },
  ];

  return (
    <>
      <SearchForm>
        <Form
          form={form}
          name="node_list_form"
          layout="inline"
          initialValues={{
            show_default: true,
            name: nodesFromUrl,
          }}
        >
          <Form.Item name="name" label={t('common:name')}>
            <Input placeholder={t('common:name')} suffix={<RegexFilterHint />} />
          </Form.Item>

          <Form.Item>
            <Space size="small">
              <Button
                type="primary"
                onClick={() => {
                  handleSearch();
                }}
              >
                {t('common:search')}
              </Button>

              <Button type="secondary" onClick={handleReset}>
                {t('common:reset')}
              </Button>

              <Popconfirm
                key="delete"
                title={t('node:delete_nodes')}
                description={t('node:are_you_sure_delete_selected_nodes')}
                onConfirm={handleDeleteBulk}
                disabled={!hasSelected}
              >
                <Button danger disabled={!hasSelected} loading={del.busy}>
                  {t('common:delete')}
                </Button>
              </Popconfirm>

              <Tooltip title={!allSelectedOffline && hasSelected ? t('node:lost_tooltip_offline_required') : ''}>
                {/* A DOM element for the tooltip to attach to (the button can be disabled). */}
                <span>
                  <Popconfirm
                    key="lost"
                    title={t('node:lost_nodes')}
                    description={t('node:are_you_sure_lost_selected_nodes')}
                    onConfirm={handleLostBulk}
                    disabled={!allSelectedOffline}
                  >
                    <Button danger disabled={!allSelectedOffline}>
                      {t('common:lost')}
                    </Button>
                  </Popconfirm>
                </span>
              </Tooltip>
            </Space>
          </Form.Item>
        </Form>

        <Link type="primary" to={mode === UIMode.HCI ? '/hci/inventory/nodes/create' : '/inventory/nodes/create'}>
          + {t('common:create')}
        </Link>
      </SearchForm>

      <br />

      <Table
        columns={columns}
        dataSource={nodes?.data ?? []}
        rowSelection={rowSelection}
        rowKey={(item) => item?.uuid ?? uniqId()}
        rowClassName={(item) => (del.isDeleting(item.uuid ?? item.name ?? '') ? deletingRowClass : '')}
        pagination={{
          total: stats?.data?.count ?? 0,
          showSizeChanger: true,
          showTotal: (total) => t('common:total_items', { total }),
          // offset counts items, not pages; the page number has to be divided
          // out of it, the way features/storagePool's list already does.
          current: Math.floor((query?.offset ?? 0) / (query?.limit ?? 10)) + 1,
          pageSize: query?.limit,
          onChange(page, pageSize) {
            setQuery({
              ...query,
              limit: pageSize,
              offset: (page - 1) * pageSize,
            });
          },
        }}
        loading={nodeLoading || statsLoading}
      />

      <PropertyForm
        ref={propertyFormRef}
        initialVal={initialProps}
        type="node"
        handleSubmit={(data) => updateMutation.mutate(data)}
      />

      <EvacuateNodeModal
        open={!!evacuateTarget}
        node={evacuateTarget}
        onClose={() => setEvacuateTarget(undefined)}
        onSuccess={() => refetch()}
      />

      <RestoreNodeModal
        open={!!restoreTarget}
        node={restoreTarget}
        onClose={() => setRestoreTarget(undefined)}
        onSuccess={() => refetch()}
      />
    </>
  );
};
