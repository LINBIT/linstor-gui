// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

import { del, get, post, put } from '@app/features/requests';

import {
  NodeListQuery,
  NodeCreateRequestBody,
  UpdateNetInterfaceRequestBody,
  UpdateNodeRequestBody,
  EvacuateNodeRequestBody,
  RestoreNodeRequestBody,
  UpdateControllerBody,
} from './types';

const getNodes = (query: NodeListQuery) => {
  return get('/v1/nodes', {
    params: {
      query,
    },
  });
};

const getControllerConfig = () => {
  return get('/v1/controller/config');
};

/** Changes the controller's log level while it runs. */
const updateControllerLogLevel = (level: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'TRACE') => {
  return put('/v1/controller/config', {
    body: { log: { level } },
  });
};

const getControllerVersion = () => {
  return get('/v1/controller/version');
};

const getNodeCount = () => {
  return get('/v1/stats/nodes');
};

/** LINSTOR's external files with their content, where drbd-reactor configs live. */
const getExternalFilesWithContent = () => {
  return get('/v1/files', {
    params: {
      query: { content: true },
    },
  });
};

const getSpaceReport = () => {
  return get('/v1/space-report');
};

const createNode = (body: NodeCreateRequestBody) => {
  return post('/v1/nodes', {
    body,
  });
};

const updateNode = ({ node, body }: { node: string; body: UpdateNodeRequestBody }) => {
  return put('/v1/nodes/{node}', {
    params: {
      path: {
        node,
      },
    },
    body,
  });
};

const getControllerProperties = () => {
  return get('/v1/controller/properties');
};

/** What the controller documents about each property: description, type, default, unit. */
const getControllerPropertiesInfo = () => {
  return get('/v1/controller/properties/info');
};

const updateController = (body: UpdateControllerBody) => {
  return post('/v1/controller/properties', {
    body,
  });
};

const deleteNode = (node: string) => {
  return del('/v1/nodes/{node}', {
    params: {
      path: {
        node,
      },
    },
  });
};

const lostNode = (node: string) => {
  return del('/v1/nodes/{node}/lost', {
    params: {
      path: {
        node,
      },
    },
  });
};

const evacuateNode = ({ node, body = {} }: { node: string; body?: EvacuateNodeRequestBody }) => {
  return put('/v1/nodes/{node}/evacuate', {
    params: {
      path: {
        node,
      },
    },
    body,
  });
};

const restoreNode = ({ node, body = {} }: { node: string; body?: RestoreNodeRequestBody }) => {
  return put('/v1/nodes/{node}/restore', {
    params: {
      path: {
        node,
      },
    },
    body,
  });
};

const evictNode = (node: string) => {
  return put('/v1/nodes/{node}/evict', {
    params: {
      path: {
        node,
      },
    },
  });
};

const reconnectNode = (node: string) => {
  return put('/v1/nodes/{node}/reconnect', {
    params: {
      path: {
        node,
      },
    },
  });
};

const getNetworksByNode = (node: string) => {
  return get('/v1/nodes/{node}/net-interfaces', {
    params: {
      path: {
        node,
      },
    },
  });
};

const updateNetwork = ({
  node,
  netinterface,
  body,
}: {
  node: string;
  netinterface: string;
  body: UpdateNetInterfaceRequestBody;
}) => {
  return put('/v1/nodes/{node}/net-interfaces/{netinterface}', {
    params: {
      path: {
        node,
        netinterface,
      },
    },
    body,
  });
};

export {
  getExternalFilesWithContent,
  getNodes,
  getNetworksByNode,
  createNode,
  updateNetwork,
  updateNode,
  getNodeCount,
  deleteNode,
  getControllerConfig,
  getSpaceReport,
  lostNode,
  evacuateNode,
  restoreNode,
  evictNode,
  reconnectNode,
  updateController,
  updateControllerLogLevel,
  getControllerProperties,
  getControllerPropertiesInfo,
  getControllerVersion,
};
