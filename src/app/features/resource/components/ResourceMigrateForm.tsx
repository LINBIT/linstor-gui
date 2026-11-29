// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useEffect } from 'react';
import { logger } from '@app/utils/logger';
import { Form, Modal } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { useTranslation } from 'react-i18next';
import { useNodes } from '@app/features/node';

interface Values {
  node: string;
  resource: string;
  fromnode: string;
}

interface CollectionCreateFormProps {
  open: boolean;
  onCreate: (values: Values) => void;
  migrationInfo: { resource: string; node: string };
  onCancel: () => void;
}

export const ResourceMigrateForm: React.FC<CollectionCreateFormProps> = ({
  open,
  onCreate,
  migrationInfo,
  onCancel,
}) => {
  const [form] = Form.useForm();
  const { t } = useTranslation(['common', 'resource']);

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        fromnode: migrationInfo.node,
        resource: migrationInfo.resource,
      });
    }
  }, [form, migrationInfo, open]);

  const { data: nodes } = useNodes();
  return (
    <Modal
      open={open}
      title={t('resource:migrate')}
      okText={t('common:confirm')}
      cancelText={t('common:cancel')}
      onCancel={onCancel}
      destroyOnHidden
      onOk={() => {
        form
          .validateFields()
          .then((values) => {
            form.resetFields();
            onCreate(values);
          })
          .catch((info) => {
            logger.debug('Validate Failed:', info);
          });
      }}
    >
      {/* Dropped with the dialog, so the next opening starts from its own object, not what was entered last. */}
      <Form
        form={form}
        layout="vertical"
        name="form_in_modal"
        clearOnDestroy
        initialValues={{ fromnode: migrationInfo.node, resource: migrationInfo.resource }}
      >
        <Form.Item name="fromnode" label={t('resource:from')}>
          <Input disabled />
        </Form.Item>
        <Form.Item name="resource" label={t('resource:resource')}>
          <Input disabled />
        </Form.Item>

        <Form.Item
          name="node"
          label={t('resource:to')}
          rules={[
            {
              required: true,
              message: t('common:node_required'),
            },
          ]}
        >
          <Select
            allowClear
            placeholder={t('error_report:please_select_node')}
            options={nodes
              ?.filter((e) => e.name !== migrationInfo.node)
              .map((e) => ({
                label: e.name,
                value: e.name,
              }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};
