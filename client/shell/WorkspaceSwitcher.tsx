import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "../Text";
import { SearchInput, textStyle } from "../components";
import { useI18n } from "../i18n";
import { asNumber, asString, displayStatus } from "../lib";

export function accessColor(access: string, theme: PluginTheme): string {
  if (access === "ADMIN") return theme.colors.statusSuccess;
  if (access === "READ_WRITE") return theme.colors.accent;
  return theme.colors.foregroundMuted;
}

export function WorkspaceSwitcherTrigger({
  projects,
  currentProject,
  theme,
  open,
  compact,
  onPress,
}: {
  projects: Record<string, unknown>[];
  currentProject: Record<string, unknown> | undefined;
  theme: PluginTheme;
  open: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const access = asString(currentProject?.accessLevel);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("切换工作空间")}
      accessibilityState={{ expanded: open, disabled: projects.length === 0 }}
      disabled={projects.length === 0}
      hitSlop={6}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        maxWidth: compact ? 132 : 280,
        minHeight: 38,
        paddingHorizontal: 10,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: open || focused ? theme.colors.accent : theme.colors.border,
        backgroundColor: theme.colors.surface1,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        opacity: pressed || projects.length === 0 ? 0.65 : 1,
      })}
    >
      <View style={{ flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text
          numberOfLines={1}
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontSize: 12,
            fontWeight: "600",
            flexShrink: 1,
          }}
        >
          {currentProject ? asString(currentProject.name) : t("工作空间")}
        </Text>
        {currentProject ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View
              style={{
                width: 5,
                height: 5,
                borderRadius: 3,
                backgroundColor: accessColor(access, theme),
              }}
            />
            {compact ? null : (
              <Text numberOfLines={1} style={textStyle(theme, 11, true)}>
                {t(displayStatus(access))}
              </Text>
            )}
          </View>
        ) : null}
      </View>
      <Icon
        name={open ? "ChevronUp" : "ChevronDown"}
        size={14}
        color={theme.colors.foregroundMuted}
      />
    </Pressable>
  );
}

export function WorkspaceMenu({
  projects,
  workspaceId,
  theme,
  compact,
  onSelect,
  onClose,
}: {
  projects: Record<string, unknown>[];
  workspaceId: number | null;
  theme: PluginTheme;
  compact: boolean;
  onSelect: (id: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const { width: windowWidth } = useWindowDimensions();
  const needle = query.trim().toLowerCase();
  const filtered = projects.filter((project) => {
    if (!needle) return true;
    const haystack = [
      asString(project.name),
      asString(project.description),
      displayStatus(asString(project.accessLevel)),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
  const width = compact ? Math.min(360, windowWidth - 16) : 300;
  return (
    <View
      style={{
        position: "absolute",
        top: 52,
        right: compact ? 8 : 12,
        width,
        maxHeight: compact ? 360 : 420,
        zIndex: 120,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        padding: 8,
        gap: 7,
        shadowColor: "#000000",
        shadowOpacity: 0.2,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
          {t("切换工作空间")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("关闭")}
          hitSlop={10}
          onPress={onClose}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
        </Pressable>
      </View>
      <SearchInput
        value={query}
        onChangeText={setQuery}
        placeholder="搜索工作空间…"
        theme={theme}
      />
      <ScrollView style={{ maxHeight: compact ? 260 : 320 }} nestedScrollEnabled>
        {filtered.length === 0 ? (
          <Text style={{ ...textStyle(theme, 12, true), padding: 10 }}>
            {t("没有匹配的工作空间")}
          </Text>
        ) : null}
        {filtered.map((project) => {
          const id = asNumber(project.id);
          if (id === undefined) return null;
          const selected = id === workspaceId;
          const access = asString(project.accessLevel);
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={asString(project.name)}
              accessibilityState={{ selected }}
              onPress={() => onSelect(id)}
              style={({ pressed }) => ({
                minHeight: 42,
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 3,
                borderRadius: 7,
                backgroundColor: selected || pressed ? theme.colors.surface2 : "transparent",
              })}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: accessColor(access, theme),
                  }}
                />
                <Text
                  numberOfLines={1}
                  translate={false}
                  style={{
                    color: theme.colors.foreground,
                    fontSize: 13,
                    fontWeight: selected ? "600" : "400",
                    flex: 1,
                  }}
                >
                  {asString(project.name)}
                </Text>
                {selected ? <Icon name="Check" size={14} color={theme.colors.accent} /> : null}
              </View>
              <Text numberOfLines={1} translate={false} style={textStyle(theme, 11, true)}>
                {t(displayStatus(access))}
                {asString(project.description) ? ` · ${asString(project.description)}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
