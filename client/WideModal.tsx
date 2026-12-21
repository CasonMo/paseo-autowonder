import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import {
  Modal as NativeModal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "./Text";
import { useI18n } from "./i18n";

/**
 * Responsive dialog shell. Wide windows use a centered card; narrow windows
 * and phones use an edge-to-edge full-screen detail surface.
 */
export function WideModal({
  open,
  title,
  subtitle,
  onClose,
  theme,
  maxWidth = 760,
  maxHeight = 900,
  headerRight,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  theme: PluginTheme;
  maxWidth?: number;
  maxHeight?: number;
  headerRight?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const fullScreen = windowWidth <= 640;
  const cardWidth = fullScreen
    ? windowWidth
    : Math.min(maxWidth, Math.max(280, windowWidth - 48));
  const cardHeight = fullScreen
    ? windowHeight
    : Math.min(maxHeight, Math.max(280, windowHeight - 48));
  return (
    <NativeModal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          alignItems: fullScreen ? "stretch" : "center",
          justifyContent: fullScreen ? "flex-start" : "center",
          padding: fullScreen ? 0 : 24,
          backgroundColor: fullScreen ? theme.colors.surface0 : "rgba(0, 0, 0, 0.45)",
        }}
      >
        {fullScreen ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("关闭")}
            onPress={onClose}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
        )}
        <View
          style={{
            width: cardWidth,
            height: fullScreen ? cardHeight : undefined,
            maxHeight: cardHeight,
            borderRadius: fullScreen ? 0 : 12,
            borderWidth: fullScreen ? 0 : 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: fullScreen ? 14 : 18,
              paddingVertical: fullScreen ? 12 : 13,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                numberOfLines={2}
                style={{
                  color: theme.colors.foreground,
                  fontSize: fullScreen ? 15 : 16,
                  fontWeight: "600",
                }}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {headerRight}
            {fullScreen ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("返回")}
                hitSlop={8}
                onPress={onClose}
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  marginRight: -10,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Icon name="ArrowLeft" size={19} color={theme.colors.foreground} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("关闭")}
                hitSlop={10}
                onPress={onClose}
                style={({ pressed }) => ({
                  width: 36,
                  height: 36,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Icon name="X" size={17} color={theme.colors.foregroundMuted} />
              </Pressable>
            )}
          </View>
          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{
              padding: fullScreen ? 14 : 18,
              paddingBottom: fullScreen ? 28 : 20,
              gap: 14,
            }}
            nestedScrollEnabled
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </NativeModal>
  );
}
