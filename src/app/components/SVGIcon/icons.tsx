// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import React from 'react';

import connectedIcon from '@app/assets/icons/connected.svg?raw';
import disconnectedIcon from '@app/assets/icons/disconnected.svg?raw';
import faultyResourceIcon from '@app/assets/icons/faulty-resource.svg?raw';
import lockIcon from '@app/assets/icons/lock.svg?raw';
import logIcon from '@app/assets/icons/log.svg?raw';
import unlockedIcon from '@app/assets/icons/unlocked.svg?raw';
import userIcon from '@app/assets/icons/user.svg?raw';
import dotsIcon from '@app/assets/icons/dots.svg?raw';

import InlineSvg from './InlineSvg';

type IconProps = {
  className?: string;
  style?: React.CSSProperties;
  width?: number | string;
  height?: number | string;
  onClick?: () => void;
  color?: string;
  title?: string;
};

const createIcon = (svg: string) => {
  return React.forwardRef<SVGSVGElement, IconProps>(
    ({ className = '', style, width = 30, height = 30, onClick, color, title }, ref) => {
      // Extract color from className if present
      const colorFromClassName = className.match(/text-\[([^\]]+)\]/)?.[1];
      const finalColor = color || colorFromClassName;

      return (
        <InlineSvg
          svg={svg}
          width={width}
          height={height}
          className={`inline-block ${className}`}
          style={{
            cursor: onClick ? 'pointer' : undefined,
            color: finalColor,
            ...style,
          }}
          onClick={onClick}
          ref={ref}
          title={title}
        />
      );
    },
  );
};

export const ConnectedIcon = createIcon(connectedIcon);
ConnectedIcon.displayName = 'ConnectedIcon';

export const DisconnectedIcon = createIcon(disconnectedIcon);
DisconnectedIcon.displayName = 'DisconnectedIcon';

export const FaultyResourceIcon = createIcon(faultyResourceIcon);
FaultyResourceIcon.displayName = 'FaultyResourceIcon';

export const LockIcon = createIcon(lockIcon);
LockIcon.displayName = 'LockIcon';

export const LogIcon = createIcon(logIcon);
LogIcon.displayName = 'LogIcon';

export const UnlockedIcon = createIcon(unlockedIcon);
UnlockedIcon.displayName = 'UnlockedIcon';

export const UserIcon = createIcon(userIcon);
UserIcon.displayName = 'UserIcon';

export const DotsIcon = createIcon(dotsIcon);
DotsIcon.displayName = 'DotsIcon';
