import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { changesRpc } from "../shared/contracts";
import { changesKey } from "./query";

export function useChanges(scope: string) {
  const fetchChanges = useRpc(changesRpc);
  return useQuery({
    queryKey: changesKey(scope),
    queryFn: () => fetchChanges({}),
    refetchInterval: 5000,
    staleTime: 4000,
    retry: 1,
  });
}
