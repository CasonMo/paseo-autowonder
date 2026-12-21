import { settingsRpc } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useMemo } from "react";
import { z } from "zod";
import { autowonderSettings } from "../shared/contracts";
import { useI18n } from "./i18n";
import {
  enqueueSettingsPatch,
  queueNavigationMemory,
  type SettingsPatchRequest,
  type SettingsTransport,
} from "./settings-sync";
import type { NavigationMemoryEntry } from "./navigation-memory";
import type { SettingsSnapshot } from "./settings-sync";

const SETTINGS_RPC = settingsRpc(autowonderSettings.id);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function useSettingsTransport(): SettingsTransport {
  const read = useRpc(SETTINGS_RPC.read);
  const write = useRpc(SETTINGS_RPC.write);
  const { t } = useI18n();
  return useMemo<SettingsTransport>(
    () => ({
      async read() {
        const result = await read({});
        if (result.status === "ready") {
          if (!isRecord(result.values)) {
            return {
              status: "invalid",
              revision: result.revision,
              error: t("配置数据无效"),
            };
          }
          return {
            status: "ready",
            revision: result.revision,
            values: result.values,
          };
        }
        return result;
      },
      async write(input) {
        const result = await write({
          revision: input.revision,
          values: z.json().parse(input.values),
        });
        if (result.status === "saved") {
          if (!isRecord(result.values)) {
            return { status: "invalid", error: t("配置数据无效") };
          }
          return {
            status: "saved",
            revision: result.revision,
            values: result.values,
          };
        }
        return result;
      },
    }),
    [read, write, t],
  );
}

export function useHostSettingsWriter(hostId: string) {
  const transport = useSettingsTransport();
  return useMemo(
    () => ({
      transport,
      savePatch(request: Omit<SettingsPatchRequest, "hostId" | "transport">) {
        return enqueueSettingsPatch({ ...request, hostId, transport });
      },
      rememberNavigation(input: {
        connectionKey: string;
        entry: NavigationMemoryEntry;
        mode?: "select" | "repair";
        expectedEntry?: NavigationMemoryEntry | null;
        base?: SettingsSnapshot;
      }) {
        return queueNavigationMemory({
          hostId,
          transport,
          connectionKey: input.connectionKey,
          entry: input.entry,
          mode: input.mode ?? "select",
          expectedEntry: input.expectedEntry,
          base: input.base,
        });
      },
    }),
    [hostId, transport],
  );
}
