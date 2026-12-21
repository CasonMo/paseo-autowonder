import { useRpc } from "@getpaseo/plugin/client";
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  callToolRpc,
  WORKITEM_STATUS_CATEGORIES,
  type WorkitemStatusCategory,
} from "../../shared/contracts";
import { useI18n } from "../i18n";
import { listItems, withAssigneeLabel } from "../lib";
import { awKey } from "../query";
import { useAwScope } from "../scope";
import {
  buildWorkitemListArgs,
  selectEnabledStatusItems,
  type MineTab,
  type TypeFilter,
} from "./model";

export interface WorkitemCategoryState {
  category: WorkitemStatusCategory;
  enabled: boolean;
  loading: boolean;
  fetching: boolean;
  error: unknown;
}

export function useWorkitemsData({
  workspaceId,
  toolReady,
  mineTab,
  typeFilter,
  keyword,
  includeCanceled,
}: {
  workspaceId: number;
  toolReady: boolean;
  mineTab: MineTab;
  typeFilter: TypeFilter;
  keyword: string;
  includeCanceled: boolean;
}) {
  const call = useRpc(callToolRpc);
  const { t } = useI18n();
  const { scope } = useAwScope();

  const queries = useQueries({
    queries: WORKITEM_STATUS_CATEGORIES.map((statusCategory) => {
      const enabled = toolReady && (statusCategory !== "CANCELED" || includeCanceled);
      return {
        queryKey: awKey(
          scope,
          workspaceId,
          "workitems",
          statusCategory,
          mineTab,
          typeFilter,
          keyword,
        ),
        queryFn: async () => {
          const response = await call({
            name: "autowonder.list_workitems",
            arguments: buildWorkitemListArgs({
              workspaceId,
              statusCategory,
              mineTab,
              typeFilter,
              keyword,
            }),
          });
          if (response.isError) {
            throw new Error(response.contentText ?? t("工单加载失败"));
          }
          return listItems(response.data);
        },
        enabled,
        retry: 1,
      };
    }),
  });

  const [queryNew, queryInProgress, queryPending, queryDone, queryCanceled] = queries;
  const itemsNew = useMemo(
    () => (queryNew?.data ?? []).map(withAssigneeLabel),
    [queryNew?.data],
  );
  const itemsInProgress = useMemo(
    () => (queryInProgress?.data ?? []).map(withAssigneeLabel),
    [queryInProgress?.data],
  );
  const itemsPending = useMemo(
    () => (queryPending?.data ?? []).map(withAssigneeLabel),
    [queryPending?.data],
  );
  const itemsDone = useMemo(
    () => (queryDone?.data ?? []).map(withAssigneeLabel),
    [queryDone?.data],
  );
  const itemsCanceled = useMemo(
    () =>
      includeCanceled ? (queryCanceled?.data ?? []).map(withAssigneeLabel) : [],
    [queryCanceled?.data, includeCanceled],
  );

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, Record<string, unknown>[]>();
    map.set("NEW", itemsNew);
    map.set("IN_PROGRESS", itemsInProgress);
    map.set("PENDING_DECISION", itemsPending);
    map.set("DONE", itemsDone);
    if (includeCanceled) map.set("CANCELED", itemsCanceled);
    return map;
  }, [itemsNew, itemsInProgress, itemsPending, itemsDone, itemsCanceled, includeCanceled]);

  const mergedItems = useMemo(
    () =>
      selectEnabledStatusItems([
        { category: "NEW", items: itemsNew, enabled: true },
        { category: "IN_PROGRESS", items: itemsInProgress, enabled: true },
        { category: "PENDING_DECISION", items: itemsPending, enabled: true },
        { category: "DONE", items: itemsDone, enabled: true },
        { category: "CANCELED", items: itemsCanceled, enabled: includeCanceled },
      ]),
    [itemsNew, itemsInProgress, itemsPending, itemsDone, itemsCanceled, includeCanceled],
  );

  const categoryStates: WorkitemCategoryState[] = WORKITEM_STATUS_CATEGORIES.map(
    (category, index) => {
      const query = queries[index];
      const enabled = category !== "CANCELED" || includeCanceled;
      return {
        category,
        enabled,
        loading: enabled && Boolean(query?.isLoading),
        fetching: enabled && Boolean(query?.isFetching),
        error: enabled && query?.isError ? query.error : null,
      };
    },
  );
  const failedStates = categoryStates.filter((state) => state.error);
  const anyLoading = categoryStates.some((state) => state.loading);
  const anyFetching = categoryStates.some((state) => state.fetching);

  function retryCategory(category: WorkitemStatusCategory) {
    const index = WORKITEM_STATUS_CATEGORIES.indexOf(category);
    if (index >= 0) void queries[index]?.refetch();
  }

  return {
    itemsByCategory,
    mergedItems,
    categoryStates,
    failedStates,
    anyLoading,
    anyFetching,
    retryCategory,
  };
}
