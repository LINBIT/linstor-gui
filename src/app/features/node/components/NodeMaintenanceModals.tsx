// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Form, Modal } from '@app/components/ui';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components/Button';
import { Checkbox } from '@app/components/Checkbox';
import { Select } from '@app/components/Select';
import { fullySuccess, unwrap } from '@app/features/requests';
import { useInvalidateResourcesView } from '@app/features/resource/hooks/useResourcesView';

import { evacuateNode, getNodes, restoreNode } from '../api';
import type { EvacuateNodeRequestBody, RestoreNodeRequestBody } from '../types';

type EvacuateFormValues = {
  target?: string[];
  do_not_target?: string[];
};

interface EvacuateNodeModalProps {
  open: boolean;
  node?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const EvacuateNodeModal: React.FC<EvacuateNodeModalProps> = ({ open, node, onClose, onSuccess }) => {
  const [form] = Form.useForm<EvacuateFormValues>();
  const { t } = useTranslation(['node', 'common']);
  const invalidateResourcesView = useInvalidateResourcesView();

  const selectedTargets = Form.useWatch('target', form) ?? [];
  const selectedExcluded = Form.useWatch('do_not_target', form) ?? [];

  const { data: allNodes, isPending: nodesLoading } = useQuery({
    queryKey: ['getNodes', {}],
    queryFn: () => getNodes({}),
    enabled: open,
  });

  const candidateNames = (allNodes?.data ?? [])
    .map((n) => n.name)
    .filter((name): name is string => !!name && name !== node);

  const evacuateMutation = useMutation({
    mutationKey: ['evacuateNode'],
    mutationFn: (vars: { node: string; body: EvacuateNodeRequestBody }) => unwrap(evacuateNode(vars)),
    // Settled, not only succeeded: an evacuation that failed partway may still
    // have placed replicas on other nodes or set the EVACUATE flag.
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const handleFinish = async (values: EvacuateFormValues) => {
    if (!node) return;
    const body: EvacuateNodeRequestBody = {};
    if (values.target?.length) body.target = values.target;
    if (values.do_not_target?.length) body.do_not_target = values.do_not_target;

    try {
      const res = await evacuateMutation.mutateAsync({ node, body });
      if (!fullySuccess(res)) return;
    } catch {
      // The request proxy reported the controller's reason.
      return;
    }
    onClose();
    onSuccess?.();
  };

  return (
    <Modal
      title={t('node:evacuate_node', { name: node ?? '' })}
      open={open}
      onCancel={onClose}
      width={600}
      destroyOnHidden
      footer={
        <>
          <Button type="secondary" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="primary" loading={evacuateMutation.isPending} onClick={() => form.submit()}>
            {t('node:evacuate')}
          </Button>
        </>
      }
    >
      <Alert type="warning" showIcon className="mb-4" title={t('node:evacuate_description', { name: node ?? '' })} />

      <Form<EvacuateFormValues> layout="vertical" form={form} onFinish={handleFinish} preserve={false}>
        <Form.Item name="target" label={t('node:evacuate_target')}>
          <Select
            mode="multiple"
            allowClear
            loading={nodesLoading}
            placeholder={t('node:evacuate_target_placeholder')}
            options={candidateNames.map((name) => ({
              label: name,
              value: name,
              disabled: selectedExcluded.includes(name),
            }))}
          />
        </Form.Item>

        <Form.Item name="do_not_target" label={t('node:evacuate_do_not_target')}>
          <Select
            mode="multiple"
            allowClear
            loading={nodesLoading}
            placeholder={t('node:evacuate_do_not_target_placeholder')}
            options={candidateNames.map((name) => ({
              label: name,
              value: name,
              disabled: selectedTargets.includes(name),
            }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

type RestoreFormValues = {
  delete_resources?: boolean;
  delete_snapshots?: boolean;
};

interface RestoreNodeModalProps {
  open: boolean;
  node?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const RestoreNodeModal: React.FC<RestoreNodeModalProps> = ({ open, node, onClose, onSuccess }) => {
  const [form] = Form.useForm<RestoreFormValues>();
  const { t } = useTranslation(['node', 'common']);
  const invalidateResourcesView = useInvalidateResourcesView();

  const restoreMutation = useMutation({
    mutationKey: ['restoreNode'],
    mutationFn: (vars: { node: string; body: RestoreNodeRequestBody }) => unwrap(restoreNode(vars)),
    onSettled: () => {
      invalidateResourcesView();
    },
  });

  const handleFinish = async (values: RestoreFormValues) => {
    if (!node) return;
    try {
      const res = await restoreMutation.mutateAsync({
        node,
        body: {
          delete_resources: !!values.delete_resources,
          delete_snapshots: !!values.delete_snapshots,
        },
      });
      if (!fullySuccess(res)) return;
    } catch {
      // The request proxy reported the controller's reason.
      return;
    }
    onClose();
    onSuccess?.();
  };

  return (
    <Modal
      title={t('node:restore_node', { name: node ?? '' })}
      open={open}
      onCancel={onClose}
      width={560}
      destroyOnHidden
      footer={
        <>
          <Button type="secondary" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="primary" loading={restoreMutation.isPending} onClick={() => form.submit()}>
            {t('node:restore')}
          </Button>
        </>
      }
    >
      <p className="mb-4">{t('node:restore_description', { name: node ?? '' })}</p>

      <Form<RestoreFormValues> layout="vertical" form={form} onFinish={handleFinish} preserve={false}>
        <Form.Item name="delete_resources" valuePropName="checked" className="mb-2">
          <Checkbox>{t('node:restore_delete_resources')}</Checkbox>
        </Form.Item>

        <Form.Item name="delete_snapshots" valuePropName="checked" className="mb-0">
          <Checkbox>{t('node:restore_delete_snapshots')}</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};
