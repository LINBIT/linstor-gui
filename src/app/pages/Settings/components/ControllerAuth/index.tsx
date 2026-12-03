// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React, { useEffect, useState } from 'react';
import { Alert, Card, Modal, Typography, message } from '@app/components/ui';
import { Tag } from '@app/components/Tag';
import { Input } from '@app/components/Input';
import { CheckCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import Button from '@app/components/Button';
import { Popconfirm } from '@app/components/Popconfirm';
import { get, post, unwrap } from '@app/features/requests';
import { withQuietToasts } from '@app/utils/toast';
import { clearControllerAuthToken, setControllerAuthRequired, setControllerAuthToken } from '@app/utils/controllerAuth';

const { Title } = Typography;

const TOKEN_AUTH_PROPERTY = 'Auth/TokenAuthenticationEnabled';

// linstor.toml's default [https] port, used until the controller says otherwise.
const DEFAULT_HTTPS_PORT = 3371;

/** The port the controller serves (or will serve) HTTPS on, from its config; null if unknown. */
const readHttpsPort = async (): Promise<number | null> => {
  try {
    const config = await unwrap(get('/v1/controller/config'));
    return config?.https?.port ?? null;
  } catch {
    return null;
  }
};

type ApiCallRcEntry = {
  message?: string;
  obj_refs?: {
    token?: string;
  };
};

type InitializedTokenAuth = {
  token?: string;
  url: string;
  alreadyEnabled: boolean;
};

const ControllerAuth: React.FC = () => {
  const [initializingTokenAuth, setInitializingTokenAuth] = useState(false);
  const [disablingTokenAuth, setDisablingTokenAuth] = useState(false);
  const [initializedTokenAuth, setInitializedTokenAuth] = useState<InitializedTokenAuth | null>(null);
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [manualToken, setManualToken] = useState('');
  // null while we don't yet know — keeps the Initialize button visible so the
  // page works even if the property request fails or hasn't returned yet.
  const [tokenAuthEnabled, setTokenAuthEnabled] = useState<boolean | null>(null);
  // The [https] port is configurable; 3371 is only its default.
  const [httpsPort, setHttpsPort] = useState<number | null>(null);

  const { t } = useTranslation(['common', 'settings']);

  useEffect(() => {
    let cancelled = false;

    const checkTokenAuthState = async () => {
      try {
        const props = await unwrap(get('/v1/controller/properties'));
        if (cancelled) return;
        setTokenAuthEnabled(props?.[TOKEN_AUTH_PROPERTY] === 'true');
      } catch {
        if (cancelled) return;
        // Couldn't read properties (older controller, network error, etc.) —
        // fall back to showing the Initialize button.
        setTokenAuthEnabled(false);
      }
    };

    void checkTokenAuthState();
    void readHttpsPort().then((port) => {
      if (!cancelled && port) setHttpsPort(port);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const extractTokenFromInitResponse = (data?: ApiCallRcEntry[]) => {
    const objRefToken = data?.find((entry) => entry?.obj_refs?.token)?.obj_refs?.token?.trim();

    if (objRefToken) {
      return objRefToken;
    }

    return data
      ?.map((entry) => entry.message?.match(/Init token\s+(.+)$/)?.[1]?.trim())
      .find((token): token is string => Boolean(token));
  };

  const isAlreadyEnabledResponse = (data?: ApiCallRcEntry[]) => {
    return Boolean(
      data?.some((entry) => entry.message?.toLowerCase().includes('token authentication is already enabled')),
    );
  };

  const getHttpsControllerUrl = (port: number | null = httpsPort) => {
    const linstorHost = window.localStorage.getItem('LINSTOR_HOST');
    const host = linstorHost ? new URL(linstorHost, window.location.origin).hostname : window.location.hostname;

    return `https://${host}:${port ?? DEFAULT_HTTPS_PORT}/ui/#/`;
  };

  const handleInitializeTokenAuth = async () => {
    setInitializingTokenAuth(true);

    try {
      // Read before initializing: the controller restarts its REST server
      // right after, when a request may not get through.
      const port = httpsPort ?? (await readHttpsPort());
      const reply = (await unwrap(
        post('/v1/controller/auth/initialize-token-auth', {
          body: { only_satellites: false, description: 'linstor-gui', no_https: false },
        }),
      )) as ApiCallRcEntry[] | undefined;

      const token = extractTokenFromInitResponse(reply);
      const alreadyEnabled = isAlreadyEnabledResponse(reply);

      if (!token) {
        setControllerAuthRequired(true);
        setTokenAuthEnabled(true);
        setInitializedTokenAuth({ url: getHttpsControllerUrl(port), alreadyEnabled });
        message.warning(
          alreadyEnabled
            ? t('settings:controller_auth_already_enabled')
            : t('settings:controller_auth_initialize_missing_token'),
        );
        return;
      }

      setControllerAuthRequired(true);
      setControllerAuthToken(token);
      setTokenAuthEnabled(true);
      setInitializedTokenAuth({ token, url: getHttpsControllerUrl(port), alreadyEnabled: false });
      message.success(t('settings:controller_auth_initialized'));
    } catch (error) {
      message.error((error as Error)?.message || t('settings:controller_auth_initialize_failed'));
    } finally {
      setInitializingTokenAuth(false);
    }
  };

  const handleDisableTokenAuth = async () => {
    setDisablingTokenAuth(true);

    try {
      // Disabling token auth = DELETING the Auth/TokenAuthenticationEnabled
      // property. The controller only honors deletion live (matching linstor's
      // own disable-token-auth, which deletes the property); merely setting it to
      // "false" does NOT lift enforcement on the running controller.
      // The page reports the outcome itself.
      await withQuietToasts(() =>
        unwrap(post('/v1/controller/properties', { body: { delete_props: [TOKEN_AUTH_PROPERTY] } })),
      );

      setControllerAuthRequired(false);
      clearControllerAuthToken();
      setTokenAuthEnabled(false);
      message.success(t('settings:controller_auth_disabled'));
    } catch (error) {
      message.error((error as Error)?.message || t('settings:controller_auth_disable_failed'));
    } finally {
      setDisablingTokenAuth(false);
    }
  };

  const handleOpenHttpsController = () => {
    if (!initializedTokenAuth) {
      return;
    }

    // Enabling token auth also switches the endpoint to HTTPS (its own port), a
    // DIFFERENT origin from the current HTTP page. localStorage is origin-scoped,
    // so the freshly-issued token stored here is invisible over there. Hand it
    // off through the URL hash fragment (never sent to the server, kept out of
    // the Referer header); the target origin reads + stores + strips it on load.
    const { url, token } = initializedTokenAuth;
    const target = token ? `${url}?ctoken=${encodeURIComponent(token)}` : url;

    window.location.assign(target);
  };

  const handleSaveManualToken = () => {
    const token = manualToken.trim();

    if (!token) {
      message.error(t('settings:controller_auth_token_required'));
      return;
    }

    setControllerAuthRequired(true);
    setControllerAuthToken(token);
    setManualToken('');
    setTokenModalOpen(false);
    message.success(t('settings:controller_auth_token_saved'));
  };

  return (
    <div className="max-w-[800px] p-0">
      <div className="mb-[2em]">
        <Title level={3}>{t('settings:controller_auth')}</Title>
      </div>

      <Card>
        <div className="flex flex-col gap-[1.5em]">
          {/* Explains what initialising does; once done, the tag below says so. */}
          {tokenAuthEnabled !== true && (
            <Alert
              type="info"
              showIcon
              title={t('settings:controller_auth_storage_title')}
              description={t('settings:controller_auth_storage_description')}
            />
          )}

          {tokenAuthEnabled !== true && (
            <Alert
              type="warning"
              showIcon
              title={t('settings:controller_auth_https_switch_title')}
              description={t('settings:controller_auth_https_switch_description', { url: getHttpsControllerUrl() })}
            />
          )}

          {tokenAuthEnabled === true && (
            <Tag tone="success" icon={<CheckCircleOutlined />} className="self-start">
              {t('settings:controller_auth_already_initialized')}
            </Tag>
          )}

          <div className="flex flex-wrap gap-[1em]">
            {tokenAuthEnabled !== true && (
              <Button type="primary" onClick={handleInitializeTokenAuth} loading={initializingTokenAuth} size="large">
                {t('settings:controller_auth_initialize')}
              </Button>
            )}

            {tokenAuthEnabled === true && (
              <Button onClick={() => setTokenModalOpen(true)} size="large">
                {t('settings:controller_auth_enter_token')}
              </Button>
            )}

            {tokenAuthEnabled === true && (
              <Popconfirm
                title={t('settings:controller_auth_disable_confirm_title')}
                description={t('settings:controller_auth_disable_confirm_description')}
                okText={t('settings:controller_auth_disable')}
                cancelText={t('common:cancel')}
                onConfirm={handleDisableTokenAuth}
              >
                <Button danger size="large" loading={disablingTokenAuth}>
                  {t('settings:controller_auth_disable')}
                </Button>
              </Popconfirm>
            )}
          </div>
        </div>
      </Card>

      <Modal
        title={t('settings:controller_auth_initialized_title')}
        open={Boolean(initializedTokenAuth)}
        onCancel={() => setInitializedTokenAuth(null)}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="secondary" onClick={() => setInitializedTokenAuth(null)}>
              {t('settings:controller_auth_stay_here')}
            </Button>
            <Button type="primary" onClick={handleOpenHttpsController}>
              {t('settings:controller_auth_open_https')}
            </Button>
          </div>
        }
      >
        <Alert
          type="warning"
          showIcon
          title={t('settings:controller_auth_initialized_notice')}
          description={t('settings:controller_auth_initialized_notice_description', {
            url: initializedTokenAuth?.url ?? '',
          })}
        />

        {initializedTokenAuth?.token ? (
          <Input.TextArea value={initializedTokenAuth.token} readOnly autoSize className="mt-4" />
        ) : (
          <Alert
            type={initializedTokenAuth?.alreadyEnabled ? 'info' : 'warning'}
            showIcon
            title={
              initializedTokenAuth?.alreadyEnabled
                ? t('settings:controller_auth_already_enabled_notice')
                : t('settings:controller_auth_no_token_notice')
            }
            className="mt-4"
          />
        )}
      </Modal>

      <Modal
        title={t('settings:controller_auth_enter_token')}
        open={tokenModalOpen}
        onCancel={() => {
          setTokenModalOpen(false);
          setManualToken('');
        }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="secondary"
              onClick={() => {
                setTokenModalOpen(false);
                setManualToken('');
              }}
            >
              {t('common:cancel')}
            </Button>
            <Button type="primary" onClick={handleSaveManualToken}>
              {t('settings:controller_auth_save')}
            </Button>
          </div>
        }
      >
        <Input.Password
          value={manualToken}
          onChange={(event) => setManualToken(event.target.value)}
          placeholder={t('settings:controller_auth_token_placeholder')}
          autoComplete="off"
          autoFocus
        />
      </Modal>
    </div>
  );
};

export default ControllerAuth;
