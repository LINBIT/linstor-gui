// SPDX-License-Identifier: GPL-3.0
//
// Copyright (c) 2026 LINBIT
//
// Author: Liang Li <liang.li@linbit.com>

/**
 * The antd components the GUI uses that have no wrapper of their own yet.
 *
 * Pages and features take them from here, never from antd, so that a
 * component can be restyled or replaced in one place: it moves out of this
 * list into its own folder under @app/components (like Button, Select or Tag)
 * and the imports stay as they are. The ESLint rule no-restricted-imports keeps
 * antd out of everything but @app/components and the antd setup.
 */

export {
  Alert,
  AutoComplete,
  Avatar,
  Badge,
  Card,
  Col,
  Collapse,
  DatePicker,
  Descriptions,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  Flex,
  FloatButton,
  Form,
  Grid,
  Layout,
  Menu,
  message,
  Modal,
  notification,
  Popover,
  Progress,
  Row,
  Skeleton,
  Space,
  Spin,
  Steps,
  Table,
  Tabs,
  Tooltip,
  Typography,
  Upload,
} from 'antd';

export type {
  DescriptionsProps,
  FormInstance,
  MenuProps,
  TablePaginationConfig,
  TableProps,
  TabsProps,
  // The props a Table's rowSelection.getCheckboxProps returns for a row.
  CheckboxProps as RowCheckboxProps,
} from 'antd';

export type { ColumnsType } from 'antd/es/table';
export type { SortOrder } from 'antd/es/table/interface';
