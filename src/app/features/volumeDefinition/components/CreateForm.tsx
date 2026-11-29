// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Form, Modal } from '@app/components/ui';
import { Select } from '@app/components/Select';
import { useTranslation } from 'react-i18next';

import { createVolumeDefinition, getResourceDefinition } from '../api';
import { CreateVolumeDefinitionRequestBody } from '../types';
import { SizeInput } from '@app/components/SizeInput';
import { Button } from '@app/components/Button';

type FormType = {
  resource: string;
  size: number;
};

type CreateFormProps = {
  refetch: () => void;
  simple?: boolean;
};

const CreateForm = ({ refetch, simple }: CreateFormProps) => {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [form] = Form.useForm<FormType>();
  const { t } = useTranslation(['volume_definition', 'common']);

  const { data: resourceDefinition } = useQuery({
    queryKey: ['getResourceDefinition'],
    queryFn: () => getResourceDefinition({}),
  });

  const createVD = useMutation({
    mutationFn: (
      data: CreateVolumeDefinitionRequestBody & {
        resource: string;
      },
    ) => {
      const { resource, ...rest } = data;
      return createVolumeDefinition(resource, rest);
    },
    // Close and refresh only once the definition exists; refetching before
    // the request has settled showed the list without the new volume.
    onSuccess: () => {
      setShowCreateForm(false);
      form.resetFields();
      refetch?.();
    },
  });

  const onFinish = (values: FormType) => {
    createVD.mutate({
      resource: values.resource,
      volume_definition: {
        size_kib: values.size,
      },
    });
  };

  // The footer button sits outside the form, so validate explicitly instead
  // of reading the raw values; otherwise the required rules never ran.
  const submit = () => {
    form
      .validateFields()
      .then(onFinish)
      .catch(() => undefined);
  };

  return (
    <>
      {simple ? (
        <div className="w-full" onClick={() => setShowCreateForm(true)}>
          {`${t('common:create')} ${t('common:volume_definition')}`}
        </div>
      ) : (
        <Button type="primary" onClick={() => setShowCreateForm(true)}>
          {t('common:create')}
        </Button>
      )}

      <Modal
        title={t('volume_definition:create')}
        open={showCreateForm}
        onCancel={() => setShowCreateForm(false)}
        width={800}
        footer={
          <>
            <Button type="secondary" onClick={() => setShowCreateForm(false)}>
              {t('common:cancel')}
            </Button>
            <Button type="primary" onClick={submit} loading={createVD.isPending}>
              {t('common:submit')}
            </Button>
          </>
        }
      >
        <Form<FormType>
          className="max-w-[700px]"
          size="large"
          layout="vertical"
          form={form}
          initialValues={{
            place_count: 1,
          }}
          onFinish={onFinish}
        >
          <Form.Item
            label={t('common:resource_definition')}
            name="resource"
            required
            rules={[{ required: true, message: t('common:resource_definition_required') }]}
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('volume_definition:please_select_resource_definition')}
              options={resourceDefinition?.data?.map((e) => ({
                label: e.name,
                value: e.name,
              }))}
            />
          </Form.Item>

          <Form.Item
            name="size"
            label={t('common:size')}
            required
            rules={[{ required: true, message: t('common:size_required') }]}
          >
            <SizeInput />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export { CreateForm };
