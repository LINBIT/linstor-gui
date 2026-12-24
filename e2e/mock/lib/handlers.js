// SPDX-License-Identifier: GPL-3.0
//
// Reusable handler factory: takes a scenario's data getters and produces a
// `handlers` map keyed by OpenAPI operationId. Scenarios can spread this map
// and then override any individual entries.

// Writes a controller-style ApiCallRc 404 directly; the router sees the
// response is already sent and skips its own.
const notFound = (res, message) => {
  const body = JSON.stringify([{ ret_code: -1, message }]);
  res.writeHead(404, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
  return null;
};

export const buildHandlers = ({
  nodes,
  storagePools,
  resourceGroups,
  resourceDefinitions,
  resources,
  controllerVersion,
  controllerConfig,
  controllerProperties,
  satelliteConfig,
  physicalStorage,
}) => {
  // Instance name -> props. Stateful like the controller: the GUI keeps its
  // settings and users here and reads them back on every load, so a
  // write-and-forget stub makes it re-initialise forever.
  const keyValueStores = new Map();
  const kvInstance = (name) => ({ name, props: { ...keyValueStores.get(name) } });

  // Active SSE subscribers per stream so mutations (and test triggers) can push
  // live events without ending the response.
  const nodeEventClients = new Set();
  const promotionEventClients = new Set();

  const openSSEStream = (clients, req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
    });
    res.flushHeaders?.();
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => {
      clients.delete(res);
    });
  };

  const broadcastSSE = (clients, eventName, payload) => {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of clients) {
      if (client.writableEnded || client.destroyed) {
        clients.delete(client);
        continue;
      }
      client.write(frame);
    }
  };

  return {
    // ---- controller ----
    controllerVersion: () => controllerVersion(),
    ControllerConfig: () => controllerConfig(),
    controllerPropertyList: () => controllerProperties(),
    CtrlSetConfig: () => [{ ret_code: 1, message: 'OK' }],
    controllerPropertyModify: () => [{ ret_code: 1, message: 'OK' }],
    controllerPropertyDelete: () => [{ ret_code: 1, message: 'OK' }],
    controllerBackupDB: () => [{ ret_code: 1, message: 'OK' }],

    // ---- stats ----
    nodeStats: () => ({ count: nodes().length }),
    resourceDefinitionStats: () => ({ count: resourceDefinitions().length }),
    resourceGroupStats: () => ({ count: resourceGroups().length }),
    storagePoolsStats: () => ({ count: storagePools().length }),
    resourcesStats: () => ({ count: resources().length }),
    errorReportStats: () => ({ count: 0 }),

    // ---- nodes ----
    nodeList: ({ helpers }) => {
      let list = nodes();
      const filter = helpers.getMulti('nodes');
      if (filter) list = list.filter((n) => filter.has(n.name));
      return helpers.paginate(list);
    },
    netinterfaceList: ({ params }) => {
      const node = nodes().find((n) => n.name === params.node);
      return node?.net_interfaces ?? [];
    },
    nodeStoragePoolList: ({ params }) => storagePools().filter((p) => p.node_name === params.node),
    SatelliteConfig: () => satelliteConfig(),
    nodeConnectionsList: () => [],
    nodeEvacuate: ({ params, res }) => {
      const node = nodes().find((n) => n.name === params.node);
      if (!node) return notFound(res, `Node '${params.node}' not found.`);
      node.flags = Array.from(new Set([...(node.flags ?? []), 'EVACUATE']));
      broadcastSSE(nodeEventClients, 'node-evacuate', { node });
      return [{ ret_code: 1, message: `Node '${params.node}' started to evacuate.` }];
    },
    'PUT /v1/nodes/{node}/restore': ({ params, res }) => {
      const node = nodes().find((n) => n.name === params.node);
      if (!node) return notFound(res, `Node '${params.node}' not found.`);
      node.flags = (node.flags ?? []).filter((f) => f !== 'EVACUATE' && f !== 'EVICTED');
      broadcastSSE(nodeEventClients, 'node-restored', { node });
      return [{ ret_code: 1, message: `Node '${params.node}' restored.` }];
    },
    nodeEvict: ({ params, res }) => {
      const node = nodes().find((n) => n.name === params.node);
      if (!node) return notFound(res, `Node '${params.node}' not found.`);
      if (node.connection_status === 'ONLINE' || node.connection_status === 'CONNECTED') {
        return [{ ret_code: -1, message: 'Eviction of an online node is not possible.' }];
      }
      node.flags = Array.from(new Set([...(node.flags ?? []), 'EVICTED']));
      broadcastSSE(nodeEventClients, 'node-evicted', { node });
      return [{ ret_code: 1, message: `Node '${params.node}' evicted.` }];
    },
    nodeReconnect: ({ params, res }) => {
      const node = nodes().find((n) => n.name === params.node);
      if (!node) return notFound(res, `Node '${params.node}' not found.`);
      if (node.flags?.includes('EVICTED')) {
        return [
          {
            ret_code: 1,
            message: `Nodes [${params.node}] are evicted and will not be reconnected. Use node restore <node-name> to reconnect.`,
          },
        ];
      }
      node.connection_status = 'ONLINE';
      broadcastSSE(nodeEventClients, 'node-modified', { node });
      return [{ ret_code: 1, message: `Nodes [${params.node}] will be reconnected.` }];
    },

    // ---- SSE events ----
    'GET /v1/events/nodes': ({ req, res }) => {
      openSSEStream(nodeEventClients, req, res);
      return null;
    },
    'GET /v1/events/drbd/promotion': ({ req, res }) => {
      openSSEStream(promotionEventClients, req, res);
      if (req.headers['last-event-id'] === 'current') {
        for (const rsc of resources()) {
          res.write(
            `event: may-promote-change\ndata: ${JSON.stringify({
              resource_name: rsc.name,
              node_name: rsc.node_name,
              may_promote: Boolean(rsc.state?.in_use),
            })}\n\n`,
          );
        }
      }
      return null;
    },

    // ---- storage pool definitions ----
    storagePoolDfnList: () => {
      const seen = new Set();
      return storagePools()
        .filter((p) => {
          if (seen.has(p.storage_pool_name)) return false;
          seen.add(p.storage_pool_name);
          return true;
        })
        .map((p) => ({ storage_pool_name: p.storage_pool_name, props: {} }));
    },

    // ---- view endpoints ----
    viewResources: ({ helpers }) => {
      let list = resources();
      const nodeFilter = helpers.getMulti('nodes');
      if (nodeFilter) list = list.filter((r) => nodeFilter.has(r.node_name));
      const rscFilter = helpers.getMulti('resources');
      if (rscFilter) list = list.filter((r) => rscFilter.has(r.name));
      const spFilter = helpers.getMulti('storage_pools');
      if (spFilter) {
        list = list.filter((r) => r.volumes?.some((v) => spFilter.has(v.storage_pool_name)));
      }
      return helpers.paginate(list);
    },
    viewStoragePools: ({ helpers }) => {
      let list = storagePools();
      const nodeFilter = helpers.getMulti('nodes');
      if (nodeFilter) list = list.filter((p) => nodeFilter.has(p.node_name));
      const spFilter = helpers.getMulti('storage_pools');
      if (spFilter) list = list.filter((p) => spFilter.has(p.storage_pool_name));
      return helpers.paginate(list);
    },
    viewSnapshots: () => [],
    viewSnapshotShippings: () => [],

    // ---- resource definitions ----
    resourceDefinitionList: ({ helpers }) => {
      let list = resourceDefinitions();
      const filter = helpers.getMulti('resource_definitions');
      if (filter) list = list.filter((rd) => filter.has(rd.name));
      return helpers.paginate(list);
    },
    resourceList: ({ params }) => resources().filter((r) => r.name === params.resource),
    volumeDefinitionList: ({ params }) => {
      const rd = resourceDefinitions().find((r) => r.name === params.resource);
      return rd?.volume_definitions ?? [];
    },
    resourceSnapshotsList: () => [],
    resourceConnectionsList: () => [],

    // ---- resource groups ----
    resourceGroupList: ({ helpers }) => helpers.paginate(resourceGroups()),
    volumeGroupList: () => [{ volume_number: 0, props: {}, flags: [], uuid: '00000000-0000-0000-0000-000000000000' }],

    // ---- physical storage ----
    viewPhysicaStorage: ({ helpers }) => {
      const all = physicalStorage?.() ?? [];
      return helpers.paginate(all);
    },
    getPhysicalStorage: ({ params }) => {
      const all = physicalStorage?.() ?? [];
      // Flatten the grouped shape into a per-node device list.
      const out = [];
      for (const group of all) {
        const list = group.nodes?.[params.node] ?? [];
        for (const dev of list) {
          out.push({
            size: group.size,
            rotational: group.rotational,
            device: dev.device,
            model: dev.model,
            serial: dev.serial,
            wwn: dev.wwn,
          });
        }
      }
      return out;
    },

    // ---- key-value store ----
    keyValueStoresList: () => [...keyValueStores.keys()].map(kvInstance),
    keyValueStoreList: ({ params, res }) =>
      keyValueStores.has(params.instance)
        ? [kvInstance(params.instance)]
        : notFound(res, `Could not find key value store instance '${params.instance}'.`),
    // Like the controller, a modify creates the instance when it is missing.
    keyValueStoreModify: ({ params, body }) => {
      const props = keyValueStores.get(params.instance) ?? {};
      Object.assign(props, body?.override_props);
      for (const key of body?.delete_props ?? []) delete props[key];
      for (const ns of body?.delete_namespaces ?? []) {
        for (const key of Object.keys(props)) if (key.startsWith(`${ns}/`)) delete props[key];
      }
      keyValueStores.set(params.instance, props);
      return [{ ret_code: 1, message: `Key value store '${params.instance}' modified.` }];
    },
    keyValueStoreDelete: ({ params, res }) =>
      keyValueStores.delete(params.instance)
        ? [{ ret_code: 1, message: `Key value store '${params.instance}' deleted.` }]
        : notFound(res, `Could not find key value store instance '${params.instance}'.`),

    // ---- error reports ----
    errorReportList: () => [],

    // ---- drbd-reactor ----
    // Every node asked runs drbd-reactor, without a promoter.
    nodeExecDrbdReactorStatus: ({ body }) =>
      (body?.nodes ?? []).map((node) => ({ node, exit_code: 0, stdout_utf8: JSON.stringify({ promoter: [] }) })),

    // ---- remotes / files / schedules ----
    // (These are listed in the spec under various operationIds; falling through
    //  to the schema-driven default returns shapes the GUI accepts.)
  };
};
