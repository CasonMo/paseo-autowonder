import type { ResourceDef } from "./types";

export function buildResourceListArgs(input: {
  resource: ResourceDef;
  workspaceId: number;
  page: number;
  pageSize: number;
  keyword: string;
  filters: Record<string, string>;
  allowedKeys: Set<string>;
}): Record<string, unknown> {
  const { resource, workspaceId, page, pageSize, keyword, filters, allowedKeys } = input;
  const args: Record<string, unknown> = { workspaceId };
  const safePage = Math.max(1, Math.trunc(page) || 1);
  if (allowedKeys.has("page")) args.page = safePage;
  if (allowedKeys.has("offset")) args.offset = (safePage - 1) * pageSize;
  if (allowedKeys.has("size")) args.size = pageSize;
  for (const [key, value] of Object.entries(filters)) {
    if (value !== "" && allowedKeys.has(key)) args[key] = value;
  }
  const trimmed = keyword.trim();
  if (resource.searchKey && trimmed && allowedKeys.has(resource.searchKey)) {
    args[resource.searchKey] = trimmed;
  }
  return args;
}

export function hasActiveResourceFilters(
  keyword: string,
  filters: Record<string, string>,
): boolean {
  return keyword.trim() !== "" || Object.values(filters).some((value) => value !== "");
}

export function clearResourceFilters(): {
  keyword: string;
  filters: Record<string, string>;
} {
  return { keyword: "", filters: {} };
}

export function removeResourceFilter(
  filters: Record<string, string>,
  key: string,
): Record<string, string> {
  const next = { ...filters };
  delete next[key];
  return next;
}

export function allowedListKeys(inputSchema: unknown): Set<string> {
  if (typeof inputSchema !== "object" || inputSchema === null) return new Set();
  const properties = (inputSchema as { properties?: unknown }).properties;
  if (typeof properties !== "object" || properties === null) return new Set();
  return new Set(Object.keys(properties as Record<string, unknown>));
}

export function supportsResourcePagination(allowedKeys: Set<string>): boolean {
  return allowedKeys.has("page") || allowedKeys.has("offset");
}

export function hasNextResourcePage(input: {
  page: number;
  pageSize: number;
  itemCount: number;
  total?: number;
}): boolean {
  if (input.total !== undefined) {
    return input.page * input.pageSize < input.total;
  }
  return input.itemCount >= input.pageSize;
}

export function totalFromListResponse(data: unknown): number | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const record = data as Record<string, unknown>;
  const candidates = [record.total, record.totalCount, record.totalElements];
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) {
      return candidate;
    }
    if (typeof candidate === "string" && candidate.trim() !== "") {
      const parsed = Number(candidate);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  }
  for (const nestedKey of ["page", "pagination"]) {
    const nested = record[nestedKey];
    if (typeof nested === "object" && nested !== null) {
      const result = totalFromListResponse(nested);
      if (result !== undefined) return result;
    }
  }
  return undefined;
}
