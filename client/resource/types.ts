import type { PluginTheme } from "@getpaseo/plugin";
import type { ComponentType } from "react";

export type ColumnKind = "id" | "badge" | "date" | "text";

export interface ColumnDef {
  key: string;
  label: string;
  kind?: ColumnKind;
  width?: number;
  hideCompact?: boolean;
  value?: (item: Record<string, unknown>) => unknown;
}

export interface FilterDef {
  key: string;
  label: string;
  options: { label: string; value: string }[];
}

export interface ActionDef {
  label: string;
  tool: string;
  preset?: (data: Record<string, unknown>) => Record<string, unknown>;
  tone?: "default" | "primary" | "danger";
  hint?: string;
}

export interface ExtraField {
  key: string;
  label: string;
  format?: "date" | "text" | "json";
  multiline?: boolean;
}

export interface ExtraSectionDef {
  title: string;
  tool: string;
  itemsKey?: string;
  emptyText?: string;
  args?: (data: Record<string, unknown>, workspaceId: number) => Record<string, unknown>;
  fields: ExtraField[];
  itemTitle?: (item: Record<string, unknown>) => string;
}

export interface DetailExtraProps {
  data: Record<string, unknown>;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  onChanged: () => void;
}

export interface ResourceDef {
  id: string;
  label: string;
  listTool: string;
  detailTool?: string;
  createTool?: string;
  itemsKey?: string;
  titleField: string;
  subtitleFields?: string[];
  badgeField?: string;
  columns: ColumnDef[];
  filters?: FilterDef[];
  searchKey?: string;
  searchPlaceholder?: string;
  pageSize?: number;
  summaryFields?: string[];
  contentField?: string;
  extraSections?: ExtraSectionDef[];
  actions?: ActionDef[];
  ActionsExtra?: ComponentType<DetailExtraProps>;
  createPreset?: Record<string, unknown>;
  DetailExtra?: ComponentType<DetailExtraProps>;
}
