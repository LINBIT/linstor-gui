// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useMemo, useRef, useState } from 'react';
import { Alert, Form, Modal, Space, Spin, Steps, Table, Typography, message } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import { InputNumber } from '@app/components/InputNumber';
import { Select } from '@app/components/Select';
import { DeviceSourceSelect, type DeviceSourceMode } from './DeviceSourceSelect';
import { CheckCircleOutlined, CloseCircleOutlined, MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components/Button';
import { createNode } from '@app/features/node/api';
import {
  DEFAULT_SATELLITE_PORT,
  portForEncryption,
  type SatelliteEncryption,
} from '@app/features/node/satelliteConnection';
import { createPhysicalStorage, createStoragePool } from '@app/features/storagePool';
import type { CreatePhysicalStorageRequestBody } from '@app/features/storagePool/types';
import { createResourceGroup, updateResourceGroup } from '@app/features/resourceGroup';
import { ResourceGroupStep, type ResourceGroupStepHandle, type ResourceGroupPlan } from './ResourceGroupStep';
import { HASetupGuide } from './HASetupGuide';
import { Radio } from '@app/components/Radio';

type NodeType = 'Satellite' | 'Combined' | 'Auxiliary';

type NodeRow = {
  name: string;
  ip: string;
  port: number;
  encryption: SatelliteEncryption;
  type: NodeType;
};

const newNodeRow = (encryption: SatelliteEncryption = 'PLAIN'): NodeRow => ({
  name: '',
  ip: '',
  port: DEFAULT_SATELLITE_PORT[encryption],
  encryption,
  type: 'Satellite',
});

type ProviderKind = 'LVM' | 'LVM_THIN' | 'ZFS' | 'ZFS_THIN' | 'FILE' | 'FILE_THIN';

type StoragePoolRow = {
  node: string;
  name: string;
  provider_kind: ProviderKind;
  source: string;
};

type NodeOutcome = { name: string; status: 'success' | 'error'; message?: string };

type SpOutcome = { node: string; pool: string; status: 'success' | 'error' | 'skipped'; message?: string };

type RgOutcome = { name: string; status: 'created' | 'error'; message?: string };

interface SetupClusterWizardProps {
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
}

const PROVIDER_OPTIONS: { label: string; value: ProviderKind }[] = [
  { label: 'LVM', value: 'LVM' },
  { label: 'LVM Thin', value: 'LVM_THIN' },
  { label: 'ZFS', value: 'ZFS' },
  { label: 'ZFS Thin', value: 'ZFS_THIN' },
  { label: 'File', value: 'FILE' },
  { label: 'File Thin', value: 'FILE_THIN' },
];

const errMsg = (err: unknown): string => {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  if (Array.isArray(err)) {
    return (
      err
        .map((e) => e?.message ?? '')
        .filter(Boolean)
        .join('; ') || 'Operation failed'
    );
  }
  return (err as Error)?.message ?? String(err);
};

type ApiCallRcEntry = { ret_code?: number; message?: string };

/**
 * Why a controller call failed, or undefined when it did not. openapi-fetch
 * never throws on an HTTP error: it resolves with the body in `error` and no
 * `data`, so a rejected request looks like a quiet success unless `error` is
 * checked. A 2xx answer can still carry a negative ret_code.
 */
const apiFailure = (res: unknown): string | undefined => {
  const { data, error } = (res ?? {}) as { data?: unknown; error?: unknown };
  const entries = [data, error].filter(Array.isArray).flat() as ApiCallRcEntry[];
  const failed = entries.find((entry) => (entry?.ret_code ?? 0) < 0);
  if (failed) return failed.message || 'Failed';
  if (error !== undefined) {
    return typeof error === 'string' ? error : (error as { message?: string })?.message || 'Operation failed';
  }
  return undefined;
};

const WizardSession: React.FC<SetupClusterWizardProps & { afterClose: () => void }> = ({
  open,
  onClose,
  onCompleted,
  afterClose,
}) => {
  const { t } = useTranslation(['clusterSetup', 'common', 'node_detail']);
  const [nodeForm] = Form.useForm<{ nodes: NodeRow[] }>();

  // A row's port follows its connection type unless another port was typed.
  const onNodeValuesChange = (changed: { nodes?: (Partial<NodeRow> | undefined)[] }) => {
    changed.nodes?.forEach((row, idx) => {
      const to = row?.encryption;
      if (to) {
        const from: SatelliteEncryption = to === 'SSL' ? 'PLAIN' : 'SSL';
        nodeForm.setFieldValue(
          ['nodes', idx, 'port'],
          portForEncryption(nodeForm.getFieldValue(['nodes', idx, 'port']), from, to),
        );
      }
    });
  };
  // A single storage-pool config that is applied identically to every planned
  // node (same name / provider / device). Expanded to one row per node only
  // when collected.
  const [spForm] = Form.useForm<{ name: string; provider_kind: ProviderKind; source: string }>();

  const rgStepRef = useRef<ResourceGroupStepHandle>(null);

  const [step, setStep] = useState(0);
  const [poolMode, setPoolMode] = useState<DeviceSourceMode>('existing');

  // Plans collected as the user advances. Nothing is sent to the controller
  // until the final "Create cluster" step.
  const [nodePlan, setNodePlan] = useState<NodeRow[]>([]);
  const [poolPlan, setPoolPlan] = useState<StoragePoolRow[]>([]);
  const [rgPlan, setRgPlan] = useState<ResourceGroupPlan | null>(null);

  // Outcomes from the final create run.
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(false);
  const [nodeOutcomes, setNodeOutcomes] = useState<NodeOutcome[]>([]);
  const [poolOutcomes, setPoolOutcomes] = useState<SpOutcome[]>([]);
  const [rgOutcome, setRgOutcome] = useState<RgOutcome | null>(null);

  // Node names the user has entered so the pool step can target them before
  // the nodes actually exist on the controller.
  const plannedNodeNames = useMemo(
    () => nodePlan.map((n) => n.name?.trim()).filter((n): n is string => Boolean(n)),
    [nodePlan],
  );

  // Step 0 → 1: just validate + remember the node rows.
  const collectNodes = async () => {
    try {
      await nodeForm.validateFields();
    } catch {
      return;
    }
    // validateFields() returns only the fields that have a Form.Item; the
    // node type lives in the rows without one, so read the whole store.
    const values: { nodes: NodeRow[] } = nodeForm.getFieldsValue(true);
    const rows = values.nodes ?? [];
    if (rows.length === 0) {
      message.warning(t('clusterSetup:add_at_least_one_node'));
      return;
    }
    setNodePlan(rows);
    setStep(1);
  };

  // Step 1 → 2: one pool config, fanned out to every planned node.
  const collectPools = async () => {
    let values: { name: string; provider_kind: ProviderKind; source: string };
    try {
      values = await spForm.validateFields();
    } catch {
      return;
    }
    setPoolPlan(
      plannedNodeNames.map((node) => ({
        node,
        name: values.name.trim(),
        provider_kind: values.provider_kind,
        source: values.source.trim(),
      })),
    );
    setStep(2);
  };

  const skipPools = () => {
    setPoolPlan([]);
    setStep(2);
  };

  // Step 2 → 3: remember the resource group config (or none when skipped).
  const collectRG = async () => {
    if (!rgStepRef.current) return;
    try {
      const plan = await rgStepRef.current.validateAndGet();
      setRgPlan(plan);
      setStep(3);
    } catch (err) {
      // rc-field-form rejects validation with { errorFields, ... }, not an
      // Error. Stay quiet on validation so the user can fix the inputs.
      const isValidationError = err !== null && typeof err === 'object' && 'errorFields' in (err as object);
      if (!isValidationError) {
        message.error(errMsg(err));
      }
    }
  };

  const skipRG = () => {
    setRgPlan(null);
    setStep(3);
  };

  // Final step: send every real request, in dependency order.
  const createCluster = async () => {
    setCreating(true);

    const nOutcomes: NodeOutcome[] = [];
    for (const row of nodePlan) {
      try {
        const res = await createNode({
          name: row.name.trim(),
          type: row.type,
          net_interfaces: [
            {
              name: 'default',
              address: row.ip.trim(),
              satellite_port: row.port,
              satellite_encryption_type: row.encryption,
              is_active: true,
            },
          ],
        });
        const failure = apiFailure(res);
        nOutcomes.push(
          failure ? { name: row.name, status: 'error', message: failure } : { name: row.name, status: 'success' },
        );
      } catch (err) {
        nOutcomes.push({ name: row.name, status: 'error', message: errMsg(err) });
      }
    }
    setNodeOutcomes(nOutcomes);
    const okNodes = new Set(nOutcomes.filter((o) => o.status === 'success').map((o) => o.name));

    const pOutcomes: SpOutcome[] = [];
    for (const row of poolPlan) {
      // Don't try to create a pool on a node that failed to register.
      if (!okNodes.has(row.node)) {
        pOutcomes.push({
          node: row.node,
          pool: row.name,
          status: 'skipped',
          message: t('clusterSetup:pool_skipped_node_failed'),
        });
        continue;
      }
      try {
        let res: unknown;
        if (poolMode === 'new-device') {
          // The schema marks raid_level and external_locking required; the controller defaults them.
          res = await createPhysicalStorage(row.node, {
            provider_kind: row.provider_kind,
            device_paths: [row.source.trim()],
            pool_name: row.name.trim(),
            with_storage_pool: { name: row.name.trim() },
          } as CreatePhysicalStorageRequestBody);
        } else {
          const body: Record<string, unknown> = {
            storage_pool_name: row.name.trim(),
            provider_kind: row.provider_kind,
            props: {},
          };
          if (row.provider_kind === 'LVM' || row.provider_kind === 'LVM_THIN') {
            body.props = { 'StorDriver/LvmVg': row.source.trim() };
          } else if (row.provider_kind === 'ZFS' || row.provider_kind === 'ZFS_THIN') {
            body.props = { 'StorDriver/ZPool': row.source.trim() };
          }
          res = await createStoragePool(row.node, body as never);
        }
        const failure = apiFailure(res);
        pOutcomes.push(
          failure
            ? { node: row.node, pool: row.name, status: 'error', message: failure }
            : { node: row.node, pool: row.name, status: 'success' },
        );
      } catch (err) {
        pOutcomes.push({ node: row.node, pool: row.name, status: 'error', message: errMsg(err) });
      }
    }
    setPoolOutcomes(pOutcomes);

    if (rgPlan) {
      try {
        let failure = apiFailure(
          await createResourceGroup({ name: rgPlan.name, select_filter: rgPlan.select_filter } as never),
        );
        // The resource-group create endpoint ignores `props` in its body, so
        // the DRBD options (preset or custom) must be applied via a follow-up
        // modify with `override_props` — once the group exists.
        if (!failure && Object.keys(rgPlan.props).length > 0) {
          failure = apiFailure(await updateResourceGroup(rgPlan.name, { override_props: rgPlan.props } as never));
        }
        setRgOutcome(
          failure ? { name: rgPlan.name, status: 'error', message: failure } : { name: rgPlan.name, status: 'created' },
        );
      } catch (err) {
        setRgOutcome({ name: rgPlan.name, status: 'error', message: errMsg(err) });
      }
    }

    setCreating(false);
    setCreated(true);
    // Note: onCompleted() is deferred to the Close button so the user can read
    // the per-item outcomes (especially partial failures) before the Dashboard
    // refetches and dismisses the wizard.
  };

  const anyFailed =
    nodeOutcomes.some((o) => o.status === 'error') ||
    poolOutcomes.some((o) => o.status !== 'success') ||
    rgOutcome?.status === 'error';

  // Close after a create run: let the Dashboard re-check the cluster (which
  // hides the setup card) only once the user dismisses the outcome summary.
  const handleFinish = () => {
    onCompleted();
    onClose();
  };

  const nodeFooter = (
    <Space>
      <Button onClick={onClose}>{t('common:cancel')}</Button>
      <Button type="primary" onClick={collectNodes}>
        {t('clusterSetup:next')}
      </Button>
    </Space>
  );

  const poolFooter = (
    <Space>
      <Button onClick={onClose}>{t('common:cancel')}</Button>
      <Button onClick={() => setStep(0)}>{t('common:back')}</Button>
      <Button onClick={skipPools}>{t('common:skip')}</Button>
      <Button type="primary" onClick={collectPools}>
        {t('clusterSetup:next')}
      </Button>
    </Space>
  );

  const rgFooter = (
    <Space>
      <Button onClick={onClose}>{t('common:cancel')}</Button>
      <Button onClick={() => setStep(1)}>{t('common:back')}</Button>
      <Button onClick={skipRG}>{t('common:skip')}</Button>
      <Button type="primary" onClick={collectRG}>
        {t('clusterSetup:next')}
      </Button>
    </Space>
  );

  const reviewFooter = created ? (
    <Space>
      <Button type="primary" onClick={handleFinish}>
        {t('common:close')}
      </Button>
    </Space>
  ) : (
    <Space>
      <Button disabled={creating} onClick={() => setStep(2)}>
        {t('common:back')}
      </Button>
      <Button type="primary" loading={creating} onClick={createCluster}>
        {t('clusterSetup:create_cluster')}
      </Button>
    </Space>
  );

  return (
    <Modal
      title={t('clusterSetup:title')}
      open={open}
      width={920}
      onCancel={onClose}
      afterClose={afterClose}
      mask={{ closable: false }}
      keyboard={false}
      footer={step === 0 ? nodeFooter : step === 1 ? poolFooter : step === 2 ? rgFooter : reviewFooter}
      destroyOnHidden
    >
      <Steps
        current={step}
        size="small"
        className="mb-6"
        items={[
          { title: t('clusterSetup:step_nodes') },
          { title: t('clusterSetup:step_pools') },
          { title: t('clusterSetup:step_resource_group') },
          { title: t('clusterSetup:step_review') },
        ]}
      />

      {step === 0 && (
        <Form form={nodeForm} initialValues={{ nodes: [newNodeRow()] }} onValuesChange={onNodeValuesChange}>
          <Form.List name="nodes">
            {(fields, { add, remove }) => (
              <>
                <Table
                  rowKey="key"
                  pagination={false}
                  size="small"
                  dataSource={fields}
                  columns={[
                    {
                      title: t('clusterSetup:node_name'),
                      key: 'name',
                      render: (_, _row, idx) => (
                        <Form.Item
                          name={[idx, 'name']}
                          rules={[{ required: true, message: t('clusterSetup:required') }]}
                          className="mb-0"
                        >
                          <Input placeholder="node01" aria-label={`${t('clusterSetup:node_name')} ${idx + 1}`} />
                        </Form.Item>
                      ),
                    },
                    {
                      title: t('clusterSetup:node_ip'),
                      key: 'ip',
                      render: (_, _row, idx) => (
                        <Form.Item
                          name={[idx, 'ip']}
                          rules={[{ required: true, message: t('clusterSetup:required') }]}
                          className="mb-0"
                        >
                          <Input placeholder="10.0.0.1" aria-label={`${t('clusterSetup:node_ip')} ${idx + 1}`} />
                        </Form.Item>
                      ),
                    },
                    {
                      title: t('node_detail:encryption_type'),
                      key: 'encryption',
                      width: 110,
                      render: (_, _row, idx) => (
                        <Form.Item name={[idx, 'encryption']} className="mb-0">
                          <Select
                            aria-label={`${t('node_detail:encryption_type')} ${idx + 1}`}
                            options={[
                              { label: t('node_detail:plain'), value: 'PLAIN' },
                              { label: t('node_detail:ssl'), value: 'SSL' },
                            ]}
                          />
                        </Form.Item>
                      ),
                    },
                    {
                      title: t('clusterSetup:node_port'),
                      key: 'port',
                      width: 110,
                      render: (_, _row, idx) => (
                        <Form.Item
                          name={[idx, 'port']}
                          rules={[{ required: true, message: t('clusterSetup:required') }]}
                          className="mb-0"
                        >
                          <InputNumber
                            min={1}
                            max={65535}
                            className="w-full"
                            aria-label={`${t('clusterSetup:node_port')} ${idx + 1}`}
                          />
                        </Form.Item>
                      ),
                    },
                    {
                      title: '',
                      key: 'action',
                      width: 40,
                      render: (_, _row, idx) => (
                        <Button
                          type="text"
                          icon={<MinusCircleOutlined aria-hidden />}
                          aria-label={`${t('common:delete')} ${idx + 1}`}
                          disabled={fields.length <= 1}
                          onClick={() => remove(idx)}
                        />
                      ),
                    },
                  ]}
                />
                <Button
                  type="dashed"
                  block
                  icon={<PlusOutlined />}
                  className="mt-3"
                  // A cluster's nodes connect alike: a new row starts as the last one.
                  onClick={() =>
                    add(newNodeRow(nodeForm.getFieldValue(['nodes', fields.length - 1, 'encryption']) ?? 'PLAIN'))
                  }
                >
                  {t('clusterSetup:add_node_row')}
                </Button>
              </>
            )}
          </Form.List>
        </Form>
      )}

      {step === 1 && (
        <Form
          form={spForm}
          layout="vertical"
          initialValues={{ name: 'lvm-thin-pool', provider_kind: 'LVM_THIN' as ProviderKind, source: '' }}
        >
          <Radio.Group
            value={poolMode}
            onChange={(e) => setPoolMode(e.target.value)}
            optionType="button"
            buttonStyle="solid"
            className="mb-3"
            options={[
              { label: t('clusterSetup:mode_existing'), value: 'existing' },
              { label: t('clusterSetup:mode_new_device'), value: 'new-device' },
            ]}
          />
          <Alert type="info" showIcon title={t('clusterSetup:pools_hint')} className="mb-4" />

          {/* One pool config; the same name / provider / device is applied to every node. */}
          <Space size="large" align="start" className="flex flex-wrap">
            <Form.Item
              name="name"
              label={t('clusterSetup:pool_name')}
              rules={[{ required: true, message: t('clusterSetup:required') }]}
              className="mb-2"
            >
              <Input placeholder="lvm-thin-pool" className="w-[220px]" />
            </Form.Item>
            <Form.Item name="provider_kind" label={t('clusterSetup:provider')} className="mb-2">
              <Select options={PROVIDER_OPTIONS} className="w-[160px]" />
            </Form.Item>
            <Form.Item
              name="source"
              label={t('clusterSetup:source')}
              rules={[{ required: true, message: t('clusterSetup:required') }]}
              className="mb-2 min-w-[280px] flex-1"
            >
              <DeviceSourceSelect mode={poolMode} node={plannedNodeNames[0]} />
            </Form.Item>
          </Space>

          <Typography.Text type="secondary" className="block mt-1">
            {t('clusterSetup:pool_applies_to_all', { nodes: plannedNodeNames.join(', ') })}
          </Typography.Text>
        </Form>
      )}

      {step === 2 && <ResourceGroupStep ref={rgStepRef} nodeCount={plannedNodeNames.length} />}

      {step === 3 && !created && (
        <Spin spinning={creating} description={t('clusterSetup:creating_cluster')}>
          <div className="py-2">
            <Typography.Text strong>{t('clusterSetup:step_nodes')}</Typography.Text>
            <div className="mt-1.5 mb-3">
              {nodePlan.map((n) => (
                <Tag key={n.name} tone="info" className="mb-1">
                  {n.name} ({n.ip}:{n.port}
                  {n.encryption === 'SSL' ? `, ${t('node_detail:ssl')}` : ''})
                </Tag>
              ))}
            </div>

            <Typography.Text strong>{t('clusterSetup:step_pools')}</Typography.Text>
            <div className="mt-1.5 mb-3">
              {poolPlan.length === 0 ? (
                <Typography.Text type="secondary">{t('clusterSetup:rg_skipped_none')}</Typography.Text>
              ) : (
                <Tag tone="info" className="mb-1">
                  {poolPlan[0].name} ({poolPlan[0].provider_kind}: {poolPlan[0].source}) —{' '}
                  {poolPlan.map((p) => p.node).join(', ')}
                </Tag>
              )}
            </div>

            <Typography.Text strong>{t('clusterSetup:step_resource_group')}</Typography.Text>
            <div className="mt-1.5">
              {rgPlan ? (
                <>
                  <Tag tone="info">{rgPlan.name}</Tag>
                  {rgPlan.select_filter.place_count !== undefined && (
                    <div className="mt-2">
                      {t('clusterSetup:place_count')}: {rgPlan.select_filter.place_count}
                    </div>
                  )}
                  {Object.keys(rgPlan.props).length > 0 && (
                    <div className="mt-2">
                      {Object.entries(rgPlan.props).map(([k, v]) => (
                        <div key={k} className="mb-0.5">
                          <Typography.Text code>{k}</Typography.Text>
                          {' = '}
                          <Typography.Text code>{v}</Typography.Text>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <Typography.Text type="secondary">{t('clusterSetup:rg_skipped_none')}</Typography.Text>
              )}
            </div>
          </div>
        </Spin>
      )}

      {step === 3 && created && (
        <div className="py-2">
          {anyFailed ? (
            <Typography.Title level={4}>{t('clusterSetup:finished_with_errors')}</Typography.Title>
          ) : (
            <>
              <Typography.Title level={4}>{t('clusterSetup:all_done')}</Typography.Title>
              <Typography.Paragraph type="secondary">{t('clusterSetup:done_description')}</Typography.Paragraph>
            </>
          )}
          {nodeOutcomes.length > 0 && (
            <div className="mt-3">
              <Typography.Text strong>{t('clusterSetup:step_nodes')}</Typography.Text>
              <div className="mt-1.5">
                {nodeOutcomes.map((o) => (
                  <Tag
                    key={o.name}
                    icon={o.status === 'success' ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                    tone={o.status === 'success' ? 'success' : 'danger'}
                    className="mb-1"
                  >
                    {o.name}
                    {o.message ? `: ${o.message}` : ''}
                  </Tag>
                ))}
              </div>
            </div>
          )}
          {poolOutcomes.length > 0 && (
            <div className="mt-3">
              <Typography.Text strong>{t('clusterSetup:step_pools')}</Typography.Text>
              <div className="mt-1.5">
                {poolOutcomes.map((o) => (
                  <Tag
                    key={`${o.node}:${o.pool}`}
                    tone={o.status === 'success' ? 'success' : o.status === 'skipped' ? 'neutral' : 'danger'}
                    className="mb-1"
                  >
                    {o.node} / {o.pool}
                    {o.message ? `: ${o.message}` : ''}
                  </Tag>
                ))}
              </div>
            </div>
          )}
          {rgOutcome && (
            <div className="mt-3">
              <Typography.Text strong>{t('clusterSetup:step_resource_group')}</Typography.Text>
              <div className="mt-1.5">
                {rgOutcome.status === 'created' && <Tag tone="success">{rgOutcome.name}</Tag>}
                {rgOutcome.status === 'error' && (
                  <Tag tone="danger">
                    {rgOutcome.name}
                    {rgOutcome.message ? `: ${rgOutcome.message}` : ''}
                  </Tag>
                )}
              </div>
            </div>
          )}

          <HASetupGuide storagePool={poolPlan[0]?.name} nodes={plannedNodeNames} />
        </div>
      )}
    </Modal>
  );
};

/**
 * Every opening starts from scratch: once the modal has closed, the session
 * (its steps, plans and forms) is replaced by a fresh one.
 */
export const SetupClusterWizard: React.FC<SetupClusterWizardProps> = (props) => {
  const [session, setSession] = useState(0);
  return <WizardSession key={session} {...props} afterClose={() => setSession((n) => n + 1)} />;
};
