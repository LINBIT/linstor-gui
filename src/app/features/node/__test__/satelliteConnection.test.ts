// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { describe, it, expect } from 'vitest';

import { clusterSatelliteEncryption, portForEncryption } from '../satelliteConnection';
import type { NodeDataType } from '../types';

const node = (type?: 'PLAIN' | 'SSL', active = true): NodeDataType => ({
  name: 'n',
  type: 'Satellite',
  net_interfaces: [{ name: 'default', address: '10.0.0.1', satellite_encryption_type: type, is_active: active }],
});

describe('clusterSatelliteEncryption', () => {
  it('is PLAIN for a cluster without nodes', () => {
    expect(clusterSatelliteEncryption(undefined)).toBe('PLAIN');
    expect(clusterSatelliteEncryption([])).toBe('PLAIN');
  });

  it('follows most of the active interfaces, PLAIN on a tie', () => {
    expect(clusterSatelliteEncryption([node('SSL'), node('SSL'), node('PLAIN')])).toBe('SSL');
    expect(clusterSatelliteEncryption([node('SSL'), node('PLAIN')])).toBe('PLAIN');
  });

  it('ignores interfaces the controller does not connect through, and ones without a type', () => {
    expect(clusterSatelliteEncryption([node('SSL'), node('PLAIN', false), node(undefined)])).toBe('SSL');
  });
});

describe('portForEncryption', () => {
  it("moves from one type's default port to the other's", () => {
    expect(portForEncryption(3366, 'PLAIN', 'SSL')).toBe(3367);
    expect(portForEncryption('3367', 'SSL', 'PLAIN')).toBe(3366);
    expect(portForEncryption('', 'PLAIN', 'SSL')).toBe(3367);
  });

  it('keeps any other port', () => {
    expect(portForEncryption(4000, 'PLAIN', 'SSL')).toBe(4000);
  });
});
