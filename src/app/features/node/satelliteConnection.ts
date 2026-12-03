// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

// How the controller reaches a satellite: PLAIN or SSL, each with its own
// default port (linstor_satellite.toml [netcom]).

import type { NodeDataType } from './types';

export type SatelliteEncryption = 'PLAIN' | 'SSL';

export const DEFAULT_SATELLITE_PORT: Record<SatelliteEncryption, number> = { PLAIN: 3366, SSL: 3367 };

/**
 * The port after the connection type changed from `from` to `to`: the new
 * type's default while the port is still the old type's default (or empty),
 * otherwise the port that was typed.
 */
export const portForEncryption = (
  port: number | string | undefined | null,
  from: SatelliteEncryption,
  to: SatelliteEncryption,
): number | string => {
  if (port === undefined || port === null || port === '' || Number(port) === DEFAULT_SATELLITE_PORT[from]) {
    return DEFAULT_SATELLITE_PORT[to];
  }
  return port;
};

/**
 * The connection type the cluster's satellites use, read off each node's
 * active interface: SSL when most of them are SSL, PLAIN otherwise (and for
 * a cluster without nodes).
 */
export const clusterSatelliteEncryption = (nodes: NodeDataType[] | undefined): SatelliteEncryption => {
  const types = (nodes ?? [])
    .map((node) => node.net_interfaces?.find((netIf) => netIf.is_active)?.satellite_encryption_type)
    .filter((type): type is SatelliteEncryption => type === 'PLAIN' || type === 'SSL');
  const ssl = types.filter((type) => type === 'SSL').length;
  return ssl > types.length - ssl ? 'SSL' : 'PLAIN';
};
