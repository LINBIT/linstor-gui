// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import * as React from 'react';
import { Dropdown, Tooltip } from '@app/components/ui';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DeploymentUnitOutlined, DownOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@app/features/authentication/useAuth';
import { ChangePassword } from '@app/features/authentication/components/ChangePassword/ChangePassword';
import { Mode } from '@app/hooks/useUIModeStorage';
import { DEFAULT_ADMIN_USER_NAME } from '@app/const/settings';
import { getControllerVersion } from '@app/features/node/api';
import { useFaultyResources } from '@app/features/resource/hooks/useFaultyResources';
import { focusFaultyState } from '@app/features/resource/faultyFocus';
import { compareVersions } from '@app/utils/version';

import LogSidebar from './LogSidebar';
import HeaderAboutModal from './HeaderAboutModal';
import ConnectStatus from './ConnectStatus';
import LngSelector from './LngSelector';
import PassphrasePrompt from './PassphrasePrompt';

import logout from '@app/assets/logout.svg';
import warning from '@app/assets/warning-icon.svg';
import outlink from '@app/assets/out-link.svg?raw';

import { FaultyResourceIcon, UserIcon } from '@app/components/SVGIcon';
import InlineSvg from '@app/components/SVGIcon/InlineSvg';

interface HeaderToolsProps {
  authInfo: {
    username: string | null;
  };
  vsanModeFromSetting?: boolean;
  isNotOfficialBuild?: boolean;
  VSANEvalMode?: boolean;
  hciModeFromSetting?: boolean;
  normalWithoutAuth?: boolean;
  authenticationEnabled?: boolean;
  VSANAvailable?: boolean;
  onModeChange: (mode: Mode) => void;
  handleSupportClick: () => void;
}

const HeaderTools: React.FC<HeaderToolsProps> = ({
  authInfo,
  vsanModeFromSetting,
  isNotOfficialBuild,
  VSANEvalMode,
  normalWithoutAuth,
  authenticationEnabled,
  VSANAvailable,
  onModeChange,
  handleSupportClick,
  hciModeFromSetting,
}) => {
  const { t } = useTranslation(['menu', 'about']);
  const { logout: signOut } = useAuth();
  const IS_DEV = import.meta.env.MODE === 'development';

  const { data: faultyResources } = useFaultyResources();
  const hasFaultyResources = faultyResources && faultyResources.length > 0;
  // The dashboard of this mode that lists them; VSAN's has no such list.
  const faultyListPath = vsanModeFromSetting ? null : hciModeFromSetting ? '/hci/dashboard' : '/';

  const { data: linstorVersion, isFetched } = useQuery({
    queryKey: ['linstorVersion'],
    queryFn: () => getControllerVersion(),
  });

  const checkPassphraseAvailable = isFetched && compareVersions(linstorVersion?.data?.rest_api_version, '1.25.0');

  const menu = {
    items: [
      {
        key: 'userinfo',
        label: (
          <a
            rel="noopener noreferrer"
            href="#"
            onClick={(e) => {
              e.preventDefault();
            }}
            className="flex items-center"
          >
            <UserIcon className="text-(--brand-accent) ml-0.5 mr-[1rem]" width={16} height={16} />
            <span>
              {t('common:user')}: {authInfo.username || DEFAULT_ADMIN_USER_NAME}
            </span>
          </a>
        ),
        hidden: false,
      },
      {
        key: 'changepassword',
        label: <ChangePassword />,
        hidden: !authenticationEnabled,
      },
      {
        key: 'changemode',
        label: (
          <a
            rel="noopener noreferrer"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              onModeChange(vsanModeFromSetting ? 'NORMAL' : 'VSAN');
            }}
            className="flex items-center"
          >
            <DeploymentUnitOutlined className="text-(--brand-accent) ml-0.5 mr-[1rem]" />

            <span>{vsanModeFromSetting ? 'Switch to advanced mode' : 'Leave advanced mode'}</span>
          </a>
        ),
        hidden: !VSANAvailable,
      },
      {
        key: 'logout',
        label: (
          <a
            rel="noopener noreferrer"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              signOut();
            }}
            className="flex items-center"
          >
            <img className="mr-4 size-4" src={logout} alt="logout" />
            <span>{t('common:logout')}</span>
          </a>
        ),
        hidden: !authenticationEnabled,
      },
    ],
  };

  return (
    <div className="flex w-full items-center justify-end">
      <div>
        {isNotOfficialBuild && (
          <div className="hidden xl:flex flex-col xl:flex-row text-[var(--text-primary)] items-center font-semibold gap-2 xl:gap-0">
            <div className="flex items-center">
              <img className="h-[28px] w-[29px]" src={warning} />
              <div className="mx-4 text-(--text-primary)">{t('about:unofficial_build_header_attention')}</div>
            </div>
            <button
              type="button"
              className="flex h-10 cursor-pointer items-center rounded border-0 px-4 py-2 font-medium text-(--text-on-brand) decoration-2 bg-(--brand-muted-hover)"
              onClick={handleSupportClick}
            >
              {t('about:unofficial_build_header_get_official')}{' '}
              <InlineSvg svg={outlink} className="outlink-svg ml-1 size-6 brightness-0" />
            </button>
          </div>
        )}
        {vsanModeFromSetting && VSANEvalMode && (
          <div className="mr-[60px] flex items-center text-[18px] font-semibold text-(--text-primary)">
            <img className="h-[28px] w-[29px]" src={warning} />
            <div className="mx-4 text-(--text-primary)">
              Your eval contract has expired. Please{' '}
              <a
                href={
                  IS_DEV
                    ? import.meta.env.VITE_HCI_VSAN_API_HOST + '/register.html'
                    : 'https://' + window.location.hostname + '/register.html'
                }
                target="_blank"
                rel="noreferrer"
              >
                re-register
              </a>{' '}
              with a new contract. Until then all iSCSI targets will be stopped.
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center ml-2 sm:ml-0 lg:ml-20 min-w-0">
        <div className="flex items-center gap-2 sm:gap-4 md:gap-6">
          <div className="flex items-center">
            {hasFaultyResources && (
              <Tooltip title={t('common:has_faulty_resources')}>
                {faultyListPath ? (
                  <Link
                    to={faultyListPath}
                    state={focusFaultyState}
                    aria-label={t('common:has_faulty_resources')}
                    className="flex items-center"
                  >
                    <FaultyResourceIcon />
                  </Link>
                ) : (
                  <span role="img" aria-label={t('common:has_faulty_resources')} className="flex items-center">
                    <FaultyResourceIcon />
                  </span>
                )}
              </Tooltip>
            )}
          </div>
          <div>
            <ConnectStatus />
          </div>
          <div>{checkPassphraseAvailable && <PassphrasePrompt />}</div>
          <div>{!vsanModeFromSetting && <LogSidebar />}</div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 md:gap-6 ml-3 sm:ml-8 md:ml-[84px]">
          {!vsanModeFromSetting && <LngSelector />}
          {!normalWithoutAuth && !hciModeFromSetting && (
            <Dropdown menu={menu} placement="bottomLeft" trigger={['click', 'hover']}>
              <button
                type="button"
                aria-label={t('common:user')}
                aria-haspopup="menu"
                className="flex items-center cursor-pointer border-0 bg-transparent p-0 text-[var(--icon-default)]"
              >
                <UserIcon className="text-[var(--icon-default)] w-6 h-6" />
                <DownOutlined className="ml-1" />
              </button>
            </Dropdown>
          )}

          {!vsanModeFromSetting && <HeaderAboutModal linstorVersion={linstorVersion?.data} />}
        </div>
      </div>
    </div>
  );
};

export default HeaderTools;
