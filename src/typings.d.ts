// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2024 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

declare module '*.png';
declare module '*.jpg';
declare module '*.jpeg';
declare module '*.gif';
declare module '*.svg';
declare module '*.svg?raw' {
  const content: string;
  export default content;
}
declare module '*.css';
declare module '*.wav';
declare module '*.mp3';
declare module '*.m4a';
declare module '*.rdf';
declare module '*.ttl';
declare module '*.pdf';

const resErrorData = {
  ret_code: -4611686018406678500,
  message: "The given node name 'node_name' is invalid.",
  cause: "Domain name cannot contain character '_'",
  details: 'Node: node_name',
  error_report_ids: ['6156AB3B-00000-000030'],
  obj_refs: { Node: 'node_name' },
};

type resError = typeof resErrorData;
type alertList = Array<{ title: string; variant: string; key: string }>;
type SelectOptions = Array<{ value?: string; label?: string; isDisabled?: boolean; isPlaceholder?: boolean }>;

interface ImportMetaEnv {
  readonly VITE_VERSION: string;
  /** Set by a LINBIT SDS product build; absent otherwise. */
  readonly LINBIT_SDS_VERSION?: string;
  readonly VITE_HCI_VSAN_API_HOST?: string;
  readonly VITE_LINSTOR_HOST?: string;
  /** Comma-separated agent platforms a product build offers; defaults to linux. */
  readonly VITE_OCF_AGENT_PLATFORMS?: string;
  readonly MODE: string;
  readonly DEV: boolean;
  readonly PROD: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
