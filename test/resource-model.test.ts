import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedListKeys,
  buildResourceListArgs,
  clearResourceFilters,
  hasActiveResourceFilters,
  hasNextResourcePage,
  removeResourceFilter,
  supportsResourcePagination,
  totalFromListResponse,
} from "../client/resource/model";
import type { ResourceDef } from "../client/resource/types";

const resource: ResourceDef = {
  id: "demo",
  label: "Demo",
  listTool: "autowonder.list_demo",
  titleField: "name",
  searchKey: "keyword",
  columns: [],
};

test("builds list args only for server-declared parameters", () => {
  const allowed = new Set(["workspaceId", "page", "size", "keyword", "status"]);
  assert.deepEqual(
    buildResourceListArgs({
      resource,
      workspaceId: 2,
      page: 3,
      pageSize: 20,
      keyword: " hello ",
      filters: { status: "ACTIVE", unsupported: "x" },
      allowedKeys: allowed,
    }),
    {
      workspaceId: 2,
      page: 3,
      size: 20,
      status: "ACTIVE",
      keyword: "hello",
    },
  );
  assert.deepEqual(
    buildResourceListArgs({
      resource,
      workspaceId: 2,
      page: 0,
      pageSize: 20,
      keyword: "hello",
      filters: {},
      allowedKeys: new Set(["workspaceId", "offset", "size"]),
    }),
    { workspaceId: 2, offset: 0, size: 20 },
  );
});

test("pagination is only enabled for page or offset capable tools", () => {
  assert.equal(supportsResourcePagination(new Set(["size"])), false);
  assert.equal(supportsResourcePagination(new Set(["page"])), true);
  assert.equal(supportsResourcePagination(new Set(["offset"])), true);
  assert.equal(hasNextResourcePage({ page: 1, pageSize: 20, itemCount: 20 }), true);
  assert.equal(hasNextResourcePage({ page: 2, pageSize: 20, itemCount: 10 }), false);
  assert.equal(hasNextResourcePage({ page: 2, pageSize: 20, itemCount: 20, total: 45 }), true);
  assert.equal(hasNextResourcePage({ page: 3, pageSize: 20, itemCount: 5, total: 45 }), false);
});

test("reads totals from common list response shapes", () => {
  assert.equal(totalFromListResponse({ items: [], total: 42 }), 42);
  assert.equal(totalFromListResponse({ items: [], totalCount: "7" }), 7);
  assert.equal(totalFromListResponse({ items: [], pagination: { totalElements: 9 } }), 9);
  assert.equal(totalFromListResponse({ items: [] }), undefined);
});

test("resource filter helpers detect and clear active filters", () => {
  assert.equal(hasActiveResourceFilters("", {}), false);
  assert.equal(hasActiveResourceFilters("x", {}), true);
  assert.equal(hasActiveResourceFilters(" ", { status: "ACTIVE" }), true);
  assert.deepEqual(removeResourceFilter({ status: "ACTIVE", type: "A" }, "status"), {
    type: "A",
  });
  assert.deepEqual(clearResourceFilters(), { keyword: "", filters: {} });
});

test("extracts allowed keys from JSON schemas", () => {
  assert.deepEqual(
    [...allowedListKeys({ properties: { page: {}, size: {}, keyword: {} } })].sort(),
    ["keyword", "page", "size"],
  );
  assert.equal(allowedListKeys(undefined).size, 0);
});
