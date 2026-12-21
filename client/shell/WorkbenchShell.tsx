import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AutoWonderMark } from "../icons";
import { useI18n } from "../i18n";
import { NAV_GROUPS, type NavItem } from "../navigation";
import { Button, IconButton, textStyle } from "../components";
import { Text } from "../Text";
import {
  WorkspaceMenu,
  WorkspaceSwitcherTrigger,
  accessColor,
} from "./WorkspaceSwitcher";
import { asString, displayStatus } from "../lib";

function NavButton({
  item,
  active,
  theme,
  onPress,
}: {
  item: NavItem;
  active: boolean;
  theme: PluginTheme;
  onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(item.label)}
      accessibilityState={{ selected: active }}
      hitSlop={4}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 38,
        paddingHorizontal: 8,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: active || focused ? theme.colors.surface2 : "transparent",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 3,
          height: 16,
          borderRadius: 2,
          backgroundColor: active ? theme.colors.accent : "transparent",
        }}
      />
      <Icon
        name={item.icon}
        size={16}
        color={active ? theme.colors.accent : theme.colors.foregroundMuted}
      />
      <Text
        style={{
          flex: 1,
          color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
          fontSize: 13,
          fontWeight: active ? "600" : "400",
        }}
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

function NavGroups({
  active,
  theme,
  onNavigate,
}: {
  active: string;
  theme: PluginTheme;
  onNavigate: (section: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {NAV_GROUPS.map((group, groupIndex) => (
        <View key={group.id} style={{ gap: 3, marginTop: groupIndex === 0 ? 0 : 8 }}>
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: 10,
              fontWeight: "600",
              paddingHorizontal: 10,
              paddingVertical: 4,
              letterSpacing: 0.2,
            }}
          >
            {t(group.label)}
          </Text>
          {group.items.map((item) => (
            <NavButton
              key={item.id}
              item={item}
              active={active === item.id}
              theme={theme}
              onPress={() => onNavigate(item.id)}
            />
          ))}
        </View>
      ))}
    </>
  );
}

export function WorkbenchShell({
  theme,
  compact,
  serverLabel,
  toolCount,
  projects,
  workspaceId,
  currentProject,
  active,
  onNavigate,
  onSelectWorkspace,
  onRefresh,
  refreshing = false,
  onOpenSettings,
  children,
}: {
  theme: PluginTheme;
  compact: boolean;
  serverLabel: string;
  toolCount: number;
  projects: Record<string, unknown>[];
  workspaceId: number | null;
  currentProject: Record<string, unknown> | undefined;
  active: string;
  onNavigate: (section: string) => void;
  onSelectWorkspace: (id: number) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  onOpenSettings: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [navOpen, setNavOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const access = asString(currentProject?.accessLevel);

  function navigate(section: string) {
    setNavOpen(false);
    setWorkspaceOpen(false);
    onNavigate(section);
  }

  function selectWorkspace(id: number) {
    setWorkspaceOpen(false);
    setNavOpen(false);
    onSelectWorkspace(id);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0, position: "relative" }}>
      {navOpen && compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("关闭导航菜单")}
          onPress={() => setNavOpen(false)}
          style={{
            position: "absolute",
            top: 52,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.35)",
            zIndex: 100,
          }}
        />
      ) : null}
      {navOpen && compact ? (
        <View
          style={{
            position: "absolute",
            top: 52,
            left: 0,
            bottom: 0,
            width: "78%",
            maxWidth: 300,
            zIndex: 105,
            backgroundColor: theme.colors.surface1,
            borderRightWidth: 1,
            borderRightColor: theme.colors.border,
            paddingTop: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              paddingBottom: 8,
            }}
          >
            <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              {t("导航")}
            </Text>
            <IconButton
              label="关闭导航菜单"
              icon="X"
              theme={theme}
              size={40}
              onPress={() => setNavOpen(false)}
            />
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 28, gap: 3 }}
          >
            <NavGroups active={active} theme={theme} onNavigate={navigate} />
          </ScrollView>
        </View>
      ) : null}

      {workspaceOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("关闭工作空间菜单")}
          onPress={() => setWorkspaceOpen(false)}
          style={{
            position: "absolute",
            top: 52,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 110,
          }}
        />
      ) : null}
      {workspaceOpen ? (
        <WorkspaceMenu
          projects={projects}
          workspaceId={workspaceId}
          theme={theme}
          compact={compact}
          onSelect={selectWorkspace}
          onClose={() => setWorkspaceOpen(false)}
        />
      ) : null}

      <View
        style={{
          minHeight: 52,
          paddingHorizontal: compact ? 8 : 16,
          paddingVertical: 7,
          flexDirection: "row",
          alignItems: "center",
          gap: compact ? 6 : 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
          zIndex: 130,
        }}
      >
        {compact ? (
          <IconButton
            label="打开导航菜单"
            icon="Menu"
            theme={theme}
            size={44}
            onPress={() => {
              setWorkspaceOpen(false);
              setNavOpen((value) => !value);
            }}
          />
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
          <AutoWonderMark size={compact ? 24 : 28} color={theme.colors.accent} />
          {compact ? null : (
            <Text
              numberOfLines={1}
              style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}
            >
              AutoWonder
            </Text>
          )}
        </View>

        {compact ? null : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: currentProject
                  ? theme.colors.statusSuccess
                  : theme.colors.foregroundMuted,
              }}
            />
            <Text
              numberOfLines={1}
              translate={false}
              style={textStyle(theme, 11, true)}
            >
              {currentProject ? t("已连接") : t("正在连接")}
              {serverLabel ? ` · ${serverLabel}` : ""}
              {` · ${t("{{count}} 个工具", { count: toolCount })}`}
            </Text>
          </View>
        )}

        <View style={{ flex: 1, minWidth: 4 }} />

        <WorkspaceSwitcherTrigger
          projects={projects}
          currentProject={currentProject}
          theme={theme}
          compact={compact}
          open={workspaceOpen}
          onPress={() => {
            setNavOpen(false);
            setWorkspaceOpen((value) => !value);
          }}
        />

        {compact ? (
          <>
            <IconButton
              label={refreshing ? "刷新中…" : "刷新"}
              icon="RefreshCw"
              theme={theme}
              size={40}
              disabled={refreshing}
              onPress={onRefresh}
            />
            <IconButton label="设置" icon="Settings" theme={theme} size={40} onPress={onOpenSettings} />
          </>
        ) : (
          <>
            <Button
              label={refreshing ? "刷新中…" : "刷新"}
              icon="RefreshCw"
              theme={theme}
              compact
              disabled={refreshing}
              onPress={onRefresh}
            />
            <Button label="设置" icon="Settings" theme={theme} compact onPress={onOpenSettings} />
          </>
        )}
      </View>

      <View style={{ flex: 1, flexDirection: compact ? "column" : "row", minHeight: 0 }}>
        {compact ? null : (
          <View
            style={{
              width: 168,
              flexGrow: 0,
              flexShrink: 0,
              borderRightWidth: 1,
              borderRightColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          >
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10, gap: 3 }}>
              <NavGroups active={active} theme={theme} onNavigate={navigate} />
            </ScrollView>
            {currentProject ? (
              <View
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: accessColor(access, theme),
                  }}
                />
                <Text numberOfLines={1} style={{ ...textStyle(theme, 11, true), flex: 1 }}>
                  {t("当前权限")} · {t(displayStatus(access))}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </View>
    </View>
  );
}
