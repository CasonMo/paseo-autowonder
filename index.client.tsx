import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { useSettings } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { autowonderSettings } from "./shared/contracts";
import { BoardScreen } from "./client/BoardScreen";
import { ChangeIndicator, ChangePopover } from "./client/ChangePopover";
import { useChanges } from "./client/changes";
import { BOARD_SCREEN, SETTINGS_SCREEN } from "./client/constants";
import { AUTO_WONDER_ICON_SVG, AutoWonderMark } from "./client/icons";
import { AutoWonderSettingsScreen } from "./client/SettingsScreen";
import { I18nProvider, preferenceFromSettings, setHostLocale } from "./client/i18n";
import { awScopeKey, settingsRevisionOf } from "./client/query";

function AutoWonderItemContent({
  host,
  scope,
  currentScreen,
  theme,
  openScreen,
  openPopover,
}: PluginSidebarItemProps & { scope: string }) {
  const changes = useChanges(scope);
  return (
    <SidebarRow
      icon={AutoWonderMark}
      active={currentScreen?.screenId === BOARD_SCREEN}
      trailing={
        <ChangeIndicator
          data={changes.data}
          theme={theme}
          onPress={() => openPopover(ChangePopover)}
        />
      }
      onPress={() => {
        // Opening the workbench must not silently clear unread notifications.
        openScreen({ screenId: BOARD_SCREEN });
      }}
    />
  );
}

function AutoWonderItem(props: PluginSidebarItemProps) {
  const settings = useSettings(autowonderSettings);
  const preference =
    settings.status === "ready" ? preferenceFromSettings(settings.values) : "auto";
  const scope = awScopeKey(props.host.id, settingsRevisionOf(settings));
  return (
    <I18nProvider preference={preference}>
      <AutoWonderItemContent {...props} scope={scope} />
    </I18nProvider>
  );
}

function LocalizedBoardScreen(props: Parameters<typeof BoardScreen>[0]) {
  const settings = useSettings(autowonderSettings);
  const preference =
    settings.status === "ready" ? preferenceFromSettings(settings.values) : "auto";
  return (
    <I18nProvider preference={preference}>
      <BoardScreen {...props} />
    </I18nProvider>
  );
}

export default function contribute(client: PluginClientContext) {
  let appLocale = "zh-CN";
  try {
    appLocale = client.i18n.locale;
    setHostLocale(appLocale);
  } catch {
    // The host may not expose a runtime locale; keep the Chinese default.
  }
  const localized = appLocale.toLowerCase().startsWith("zh");
  const screenTitle = localized ? "AutoWonder 工作台" : "AutoWonder Workbench";
  const settingsTitle = localized ? "AutoWonder 工作台设置" : "AutoWonder Workbench settings";
  client.addScreen({
    id: BOARD_SCREEN,
    title: screenTitle,
    Component: LocalizedBoardScreen,
  });
  client.addSettingsScreen({
    id: SETTINGS_SCREEN,
    title: screenTitle,
    icon: "Settings",
    Component: AutoWonderSettingsScreen,
  });
  client.addSidebarHeaderItem({
    id: "autowonder",
    title: "AutoWonder",
    Component: AutoWonderItem,
  });
  client.addCommandCenterItem({
    id: "autowonder-open-board",
    title: localized ? "打开 AutoWonder 工作台" : "Open AutoWonder Workbench",
    icon: { svg: AUTO_WONDER_ICON_SVG },
    keywords: ["autowonder", "aw", "工单", "数字员工", "sdlc", "定时任务", "记忆"],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: BOARD_SCREEN });
    },
  });
  client.addCommandCenterItem({
    id: "autowonder-open-settings",
    title: settingsTitle,
    icon: "Settings",
    keywords: ["autowonder", "mcp", "设置", "url", "token"],
    context: "global",
    onSelect({ openSettings }) {
      openSettings(SETTINGS_SCREEN);
    },
  });
  client.addSlashCommand({
    name: "aw",
    description: localized ? "打开 AutoWonder 工作台" : "Open AutoWonder Workbench",
    argumentHint: "",
    context: "workspace",
    onSubmit({ openScreen }) {
      openScreen({ screenId: BOARD_SCREEN });
    },
  });
  return () => {};
}
