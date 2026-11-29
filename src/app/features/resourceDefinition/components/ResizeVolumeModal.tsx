// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useEffect } from 'react';
import { logger } from '@app/utils/logger';
import { Button } from '@app/components/Button';
import { Form, Modal, Space, Spin, message } from '@app/components/ui';
import { Input } from '@app/components/Input';
import { Select } from '@app/components/Select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getVolumeDefinitionListByResource, updateVolumeDefinition } from '../api';
import { unwrap } from '@app/features/requests';
import { sizeOptions, convertRoundUp } from '@app/utils/size';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@app/components/Checkbox';

interface ResizeVolumeModalProps {
  open: boolean;
  onClose: () => void;
  resourceName: string;
  onSuccess?: () => void;
}

const { Option } = Select;

const bestUnit = (kib: number) => {
  if (!kib) return { value: 0, unit: 'KiB' };
  if (kib % (1024 * 1024) === 0) return { value: kib / (1024 * 1024), unit: 'GiB' };
  if (kib % 1024 === 0) return { value: kib / 1024, unit: 'MiB' };
  return { value: kib, unit: 'KiB' };
};

export const ResizeVolumeModal: React.FC<ResizeVolumeModalProps> = ({ open, onClose, resourceName, onSuccess }) => {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { t } = useTranslation(['common']);

  const { data: volumeDefinitions, isPending } = useQuery({
    queryKey: ['getVolumeDefinitionListByResource', resourceName],
    queryFn: () => getVolumeDefinitionListByResource(resourceName),
    enabled: open && !!resourceName,
  });

  // A size the controller refuses (shrinking, more than the pools hold) throws,
  // so the dialog stays open with it; the request layer shows the reason.
  const mutation = useMutation({
    mutationFn: (vars: { volNr: number; size: number; gross?: boolean }) =>
      unwrap(
        updateVolumeDefinition(resourceName, vars.volNr, {
          size_kib: vars.size,
          ...(vars.gross && { flags: ['GROSS_SIZE'] }),
        }),
      ),
  });

  useEffect(() => {
    if (open && volumeDefinitions?.data) {
      const initialValues: Record<string, unknown> = {};
      volumeDefinitions.data.forEach((vol) => {
        const { value, unit } = bestUnit(vol.size_kib ?? 0);
        initialValues[`vol_${vol.volume_number}_size`] = value;
        initialValues[`vol_${vol.volume_number}_unit`] = unit;
      });
      // Add gross checkbox default value (unchecked)
      initialValues.gross = false;
      form.setFieldsValue(initialValues);
    }
  }, [open, volumeDefinitions, form]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      if (!volumeDefinitions?.data) return;

      const isGross = values.gross || false;

      const promises = volumeDefinitions.data.map((vol) => {
        const sizeVal = values[`vol_${vol.volume_number}_size`];
        const unitVal = values[`vol_${vol.volume_number}_unit`];
        const newSizeKib = convertRoundUp(unitVal, Number(sizeVal));

        logger.debug(
          `Checking vol ${vol.volume_number}: New=${newSizeKib} (from ${sizeVal} ${unitVal}), Old=${vol.size_kib}, Gross=${isGross}`,
        );

        if (newSizeKib !== vol.size_kib) {
          return mutation.mutateAsync({
            volNr: vol.volume_number ?? 0,
            size: newSizeKib,
            gross: isGross,
          });
        }
        return Promise.resolve();
      });

      await Promise.all(promises);
      message.success(t('common:operation_success'));
      queryClient.invalidateQueries({ queryKey: ['getVolumeDefinitionListByResource'] });
      onClose();
      onSuccess?.();
    } catch (error) {
      // Form validation error or API error
      logger.error(error);
    }
  };

  return (
    <Modal
      title={`${t('common:resize')} ${resourceName}`}
      open={open}
      destroyOnHidden
      onCancel={onClose}
      footer={[
        <Button key="cancel" type="secondary" onClick={onClose}>
          {t('common:cancel')}
        </Button>,
        <Button key="submit" type="primary" loading={mutation.isPending} onClick={handleOk}>
          {t('common:ok')}
        </Button>,
      ]}
    >
      {isPending ? (
        <Spin />
      ) : (
        <Form form={form} layout="vertical">
          {volumeDefinitions?.data?.map((vol) => (
            <Form.Item key={vol.volume_number} label={`Volume ${vol.volume_number}`} required>
              <Space.Compact className="w-full">
                <Form.Item
                  name={`vol_${vol.volume_number}_size`}
                  noStyle
                  rules={[{ required: true, message: t('common:size_required') }]}
                >
                  <Input type="number" className="w-1/2" />
                </Form.Item>
                <Form.Item name={`vol_${vol.volume_number}_unit`} noStyle rules={[{ required: true }]}>
                  <Select className="w-1/4">
                    {sizeOptions.map((opt) => (
                      <Option key={opt.value} value={opt.value}>
                        {opt.label}
                      </Option>
                    ))}
                  </Select>
                </Form.Item>
                <Form.Item name="gross" valuePropName="checked" noStyle className="flex items-center">
                  <Checkbox className="items-center ml-2 self-center">{t('common:gross_size')}</Checkbox>
                </Form.Item>
              </Space.Compact>
            </Form.Item>
          ))}
        </Form>
      )}
    </Modal>
  );
};
