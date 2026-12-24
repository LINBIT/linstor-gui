// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import type { NodeDataType } from './types';

const RESTORABLE_FLAGS = new Set(['EVACUATE', 'EVICTED']);

/** A node connected to the controller reports ONLINE or CONNECTED. */
export const isNodeOnline = (node?: NodeDataType) =>
  node?.connection_status === 'ONLINE' || node?.connection_status === 'CONNECTED';

/** A node marked EVACUATE or EVICTED can be restored rather than evacuated again. */
export const isNodeRestorable = (node?: NodeDataType) => !!node?.flags?.some((flag) => RESTORABLE_FLAGS.has(flag));

/** Only an offline node that is not already EVICTED can be evicted. */
export const canEvictNode = (node?: NodeDataType) => !!node && !isNodeOnline(node) && !node.flags?.includes('EVICTED');

/** Evicted nodes refuse reconnect and must be restored instead. */
export const canReconnectNode = (node?: NodeDataType) => !!node && !node.flags?.includes('EVICTED');
