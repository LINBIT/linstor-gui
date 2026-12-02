// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { useTranslation } from 'react-i18next';
import { Alert, Card, Form, Typography } from 'antd';
import { Input } from '@app/components/Input';

import { Button } from '@app/components/Button';

interface ControllerTokenPromptProps {
  errorMessage: string | null;
  submitting: boolean;
  onSubmit: (values: { token: string }) => void;
}

/** Asks for the controller token. Its own module: a signed-in session never shows it. */
const ControllerTokenPrompt = ({ errorMessage, submitting, onSubmit }: ControllerTokenPromptProps) => {
  const { t } = useTranslation();
  const [form] = Form.useForm<{ token: string }>();

  return (
    <Card className="w-full max-w-[520px] shadow-sm">
      <div className="flex flex-col gap-4">
        <div>
          <Typography.Title level={3} className="!mb-2">
            {t('settings:controller_auth_required_title')}
          </Typography.Title>
          <Typography.Paragraph type="secondary" className="!mb-0">
            {t('settings:controller_auth_required_text')}
          </Typography.Paragraph>
        </div>

        {errorMessage ? <Alert type="error" title={errorMessage} showIcon /> : null}

        <Form form={form} layout="vertical" onFinish={onSubmit}>
          <Form.Item
            label={t('settings:controller_auth_token')}
            name="token"
            rules={[{ required: true, message: t('settings:controller_auth_token_required') }]}
          >
            <Input.Password
              placeholder={t('settings:controller_auth_token_placeholder')}
              autoComplete="off"
              autoFocus
            />
          </Form.Item>

          <div className="flex justify-end">
            <Button type="primary" htmlType="submit" loading={submitting}>
              {t('common:continue')}
            </Button>
          </div>
        </Form>
      </div>
    </Card>
  );
};

export default ControllerTokenPrompt;
