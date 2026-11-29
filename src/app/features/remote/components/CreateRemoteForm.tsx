// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState } from 'react';
import { logger } from '@app/utils/logger';
import { ApiError, unwrap } from '@app/features/requests';
import { useMutation } from '@tanstack/react-query';
import { Form, Modal, message } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { Button } from '@app/components/Button';
import { useTranslation } from 'react-i18next';

import { createLINSTORRemote, createS3Remote } from '../api';
import { LINSTORRemoteCreateRequestBody, S3RemoteCreateRequestBody } from '../types';
import { Switch } from '@app/components/Switch';
import { InlineFormItem } from '@app/components/InlineFormItem';

type RemoteType = 's3_remotes' | 'linstor_remotes' | 'ebs_remotes';

type FormType = (S3RemoteCreateRequestBody | LINSTORRemoteCreateRequestBody) & { remote_type?: RemoteType };

type CreateRemoteFormProps = {
  refetch: () => void;
};

const CreateRemoteForm = ({ refetch }: CreateRemoteFormProps) => {
  const [form] = Form.useForm<FormType>();
  const [modelOpen, setModelOpen] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const { t } = useTranslation(['remote', 'common']);

  const remote_type = Form.useWatch('remote_type', form);

  const createS3RemoteMutation = useMutation({
    // onFinish reports a failure itself.
    meta: { reportsErrors: true },
    mutationFn: (data: S3RemoteCreateRequestBody) => {
      return createS3Remote(data);
    },
  });

  const createLINSTORRemoteMutation = useMutation({
    // onFinish reports a failure itself.
    meta: { reportsErrors: true },
    mutationFn: (data: LINSTORRemoteCreateRequestBody) => {
      return createLINSTORRemote(data);
    },
  });

  // The footer button submits through the form so the required rules run;
  // reading getFieldsValue() directly used to post an empty remote.
  const onFinish = async (
    values: FormType & {
      remote_type?: RemoteType;
    },
  ) => {
    const { remote_type, ...rest } = values;

    // A remote the controller refuses keeps the dialog with what was typed.
    try {
      if (remote_type === 's3_remotes') {
        await unwrap(createS3RemoteMutation.mutateAsync(rest as S3RemoteCreateRequestBody));
      } else if (remote_type === 'linstor_remotes') {
        await unwrap(createLINSTORRemoteMutation.mutateAsync(rest));
      }
    } catch (error) {
      // A reply, refusal or proxy error page, was shown by the request layer;
      // only a request that got none is reported here.
      if (!(error instanceof ApiError)) {
        logger.error('create remote error', error);
        messageApi.error('Create remote error');
      }
      return;
    }

    setModelOpen(false);
    refetch();
  };

  return (
    <>
      {contextHolder}
      <Button type="secondary" onClick={() => setModelOpen(true)}>
        + {t('common:create')}
      </Button>
      <Modal
        title={t('common:create')}
        open={modelOpen}
        onCancel={() => setModelOpen(false)}
        width={800}
        footer={
          <div className="flex justify-end gap-2">
            <Button onClick={() => setModelOpen(false)}>{t('common:cancel')}</Button>
            <Button
              type="primary"
              loading={createS3RemoteMutation.isPending || createLINSTORRemoteMutation.isPending}
              onClick={() => form.submit()}
            >
              {t('common:submit')}
            </Button>
          </div>
        }
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form<FormType>
          className="max-w-[700px]"
          size="large"
          layout="vertical"
          form={form}
          initialValues={{
            remote_type: 's3_remotes',
            use_path_style: false,
          }}
          onFinish={onFinish}
        >
          <Form.Item name="remote_type" label={t('remote:type')} required>
            <Select
              options={['s3_remotes', 'linstor_remotes', 'ebs_remotes'].map((e) => ({
                label: e,
                value: e,
                disabled: e === 'ebs_remotes',
              }))}
            />
          </Form.Item>

          <Form.Item name="remote_name" label={t('common:name')} required rules={[{ required: true }]}>
            <Input placeholder={t('remote:please_input_name')} />
          </Form.Item>

          {remote_type === 's3_remotes' && (
            <>
              <Form.Item name="endpoint" label={t('remote:endpoint')} required rules={[{ required: true }]}>
                <Input placeholder={t('remote:please_input_endpoint')} />
              </Form.Item>

              <Form.Item name="bucket" label={t('remote:bucket')} required rules={[{ required: true }]}>
                <Input placeholder={t('remote:please_input_bucket')} />
              </Form.Item>

              <Form.Item name="region" label={t('remote:region')} required rules={[{ required: true }]}>
                <Input placeholder={t('remote:please_input_region')} />
              </Form.Item>

              <Form.Item name="access_key" label={t('remote:access_key')} required rules={[{ required: true }]}>
                <Input.TextArea placeholder={t('remote:please_input_access_key')} />
              </Form.Item>

              <Form.Item name="secret_key" label={t('remote:secret_key')} required rules={[{ required: true }]}>
                <Input.TextArea placeholder={t('remote:please_input_secret_key')} />
              </Form.Item>

              <InlineFormItem name="use_path_style" label={t('remote:use_path_style')}>
                <Switch />
              </InlineFormItem>
            </>
          )}

          {remote_type === 'linstor_remotes' && (
            <>
              <Form.Item name="url" label={t('remote:url')} required rules={[{ required: true }]}>
                <Input placeholder={t('remote:please_input_url')} />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </>
  );
};

export { CreateRemoteForm };
