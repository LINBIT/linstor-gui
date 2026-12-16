import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Table } from 'antd';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import { Button } from '@app/components/Button';
import { SearchOutlined } from '@ant-design/icons';

import { Select } from '@app/components/Select';

import {
  AGENT_PLATFORMS,
  AGENT_PLATFORM_LABELS,
  AgentPlatform,
  CatalogAgent,
  DEFAULT_AGENT_PLATFORMS,
  agentKey,
  availablePlatforms,
  filterAgentsByPlatform,
} from './agentCatalog';
import { CatalogLoadError } from './CatalogLoadError';
import { labelRowCheckbox } from '@app/utils/rowSelection';

interface AddAgentModalProps {
  visible: boolean;
  onOk: () => void;
  onCancel: () => void;
  selectedProvider: string;
  onProviderChange: (provider: string) => void;
  selectedAgent: string;
  onAgentChange: (agent: string) => void;
  agents: CatalogAgent[] | null;
  loading?: boolean;
  /** Platforms whose catalog could not be loaded. */
  failedPlatforms?: AgentPlatform[];
  onPlatformsChange?: (platforms: AgentPlatform[]) => void;
}

export function AddAgentModal({
  visible,
  onOk,
  onCancel,
  selectedProvider,
  onProviderChange,
  selectedAgent,
  onAgentChange,
  agents,
  loading = false,
  failedPlatforms = [],
  onPlatformsChange,
}: AddAgentModalProps) {
  const { t } = useTranslation();
  const [searchText, setSearchText] = useState('');
  // Linux only until Windows is ticked, so a Linux cluster is never offered
  // agents it cannot run.
  const [platforms, setPlatforms] = useState<AgentPlatform[]>(DEFAULT_AGENT_PLATFORMS);

  // A platform that is not selected is not missed.
  const failedSelected = platforms.filter((platform) => failedPlatforms.includes(platform));

  const handlePlatformsChange = (next: AgentPlatform[]) => {
    setPlatforms(next);
    onPlatformsChange?.(next);
  };

  // When a lazy loader callback is supplied, offer every known platform so the
  // user can opt into a not-yet-loaded platform (e.g. Windows) and trigger its
  // fetch; standalone callers with a fixed agents list keep their exact subset.
  const platformOptions = useMemo(() => {
    const list = onPlatformsChange ? AGENT_PLATFORMS : availablePlatforms(agents ?? []);
    return list.map((platform) => ({
      label: AGENT_PLATFORM_LABELS[platform],
      value: platform,
    }));
  }, [agents, onPlatformsChange]);

  const dataSource = useMemo(() => {
    if (!agents) return [];
    const rows = filterAgentsByPlatform(agents, platforms).map((agent) => ({
      key: agentKey(agent),
      platform: agent.platform,
      provider: agent.provider,
      name: agent.name,
      description: agent.shortdesc || agent.longdesc || '',
    }));

    if (!searchText) return rows;

    const lowerSearch = searchText.toLowerCase();
    return rows.filter(
      (item) =>
        item.provider.toLowerCase().includes(lowerSearch) ||
        item.name.toLowerCase().includes(lowerSearch) ||
        item.description.toLowerCase().includes(lowerSearch),
    );
  }, [agents, platforms, searchText]);

  const columns = [
    {
      title: t('common:platform'),
      dataIndex: 'platform',
      key: 'platform',
      width: 110,
      sorter: (a: { platform: AgentPlatform }, b: { platform: AgentPlatform }) => a.platform.localeCompare(b.platform),
      render: (platform: AgentPlatform) => <Tag tone="info">{AGENT_PLATFORM_LABELS[platform]}</Tag>,
    },
    {
      title: t('common:provider'),
      dataIndex: 'provider',
      key: 'provider',
      width: 120,
      sorter: (a: { provider: string }, b: { provider: string }) => a.provider.localeCompare(b.provider),
    },
    {
      title: t('common:name'),
      dataIndex: 'name',
      key: 'name',
      width: 180,
      sorter: (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name),
    },
    {
      title: t('common:description'),
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
    },
  ];

  // The caller tracks provider+name, which is what an ocf: line carries; the
  // key adds the platform so the two catalogs cannot collide in the table.
  const selectedKey = dataSource.find((row) => row.provider === selectedProvider && row.name === selectedAgent)?.key;

  const rowSelection = {
    type: 'radio' as const,
    getCheckboxProps: labelRowCheckbox((row: (typeof dataSource)[number]) => row.name),
    selectedRowKeys: selectedKey ? [selectedKey] : [],
    onChange: (selectedRowKeys: React.Key[]) => {
      const row = dataSource.find((item) => item.key === selectedRowKeys[0]);
      if (row) {
        onProviderChange(row.provider);
        onAgentChange(row.name);
      }
    },
  };

  const reset = () => {
    setSearchText('');
    setPlatforms(DEFAULT_AGENT_PLATFORMS);
  };

  const handleCancel = () => {
    reset();
    onCancel();
  };

  const handleOk = () => {
    reset();
    onOk();
  };

  return (
    <Modal
      title={t('common:add_resource_agent')}
      open={visible}
      onCancel={handleCancel}
      width={800}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={handleCancel}>
          {t('common:cancel')}
        </Button>,
        <Button key="ok" type="primary" onClick={handleOk} disabled={!selectedAgent}>
          {t('common:add')}
        </Button>,
      ]}
    >
      <div className="mt-4 flex flex-col gap-4">
        <Select
          mode="multiple"
          allowClear
          value={platforms}
          onChange={handlePlatformsChange}
          options={platformOptions}
          placeholder={t('common:select_platform')}
          aria-label={t('common:filter_platform')}
          className="w-full"
        />

        {failedSelected.length > 0 && <CatalogLoadError onRetry={() => onPlatformsChange?.(failedSelected)} />}

        <Table
          size="small"
          loading={loading}
          dataSource={dataSource}
          columns={columns}
          rowSelection={rowSelection}
          pagination={{ pageSize: 10, simple: true, showSizeChanger: false }}
          scroll={{ y: 350 }}
          onRow={(record) => ({
            onClick: () => {
              onProviderChange(record.provider);
              onAgentChange(record.name);
            },
          })}
        />

        <Input
          placeholder={t('common:search_agents_provider_name_description')}
          prefix={<SearchOutlined className="text-(--icon-muted)" />}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          allowClear
        />
      </div>
    </Modal>
  );
}
