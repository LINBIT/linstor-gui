// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import type { NodeDataType } from './types';

const RESTORABLE_FLAGS = new Set(['EVACUATE', 'EVICTED']);

/** A node marked EVACUATE or EVICTED can be restored rather than evacuated again. */
export const isNodeRestorable = (node?: NodeDataType) => !!node?.flags?.some((flag) => RESTORABLE_FLAGS.has(flag));
