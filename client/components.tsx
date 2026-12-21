import { copyText } from "@getpaseo/plugin/client/react-native";
import { TextInput } from "@getpaseo/plugin/client/react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  View,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import {
  displayStatus,
  errorMessage,
  formatValue,
  jsonPretty,
  priorityLabel,
  statusTone,
} from "./lib";
import { Text } from "./Text";
import { useI18n } from "./i18n";

export interface UIProps {
  theme: PluginTheme;
  compact: boolean;
}

export const monoFont = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "ui-monospace, SFMono-Regular, Menlo, monospace",
});

export function textStyle(theme: PluginTheme, size = 14, muted = false): TextStyle {
  return {
    color: muted ? theme.colors.foregroundMuted : theme.colors.foreground,
    fontSize: size,
  };
}

export function Chip({
  label,
  active = false,
  onPress,
  theme,
  disabled = false,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  theme: PluginTheme;
  disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={t(label)}
      accessibilityState={{ selected: active }}
      disabled={disabled || !onPress}
      hitSlop={6}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active || focused ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.accent : theme.colors.surface1,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        minHeight: 32,
        justifyContent: "center",
      })}
    >
      <Text
        style={{
          color: active ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export interface FieldOption {
  label: string;
  value: string;
}

export function SelectField({
  value,
  options,
  onChange,
  theme,
}: {
  value: string;
  options: FieldOption[];
  onChange: (value: string) => void;
  theme: PluginTheme;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => ({
          minHeight: 38,
          paddingHorizontal: 10,
          paddingVertical: 9,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: open ? theme.colors.accent : theme.colors.border,
          backgroundColor: theme.colors.surface0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Text
          translate={false}
          style={{
            flex: 1,
            color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontSize: 12,
          }}
        >
          {selected?.label ?? (value || t("请选择"))}
        </Text>
        <Icon
          name={open ? "ChevronUp" : "ChevronDown"}
          size={14}
          color={theme.colors.foregroundMuted}
        />
      </Pressable>
      {open ? (
        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            padding: 4,
            maxHeight: 240,
            overflow: "hidden",
          }}
        >
          <ScrollView nestedScrollEnabled>
            {options.map((option) => {
              const active = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  style={({ pressed }) => ({
                    minHeight: 32,
                    paddingHorizontal: 8,
                    paddingVertical: 7,
                    borderRadius: 6,
                    backgroundColor: active || pressed ? theme.colors.surface2 : "transparent",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  })}
                >
                  <Text
                    translate={false}
                    style={{
                      flex: 1,
                      color: active ? theme.colors.accent : theme.colors.foreground,
                      fontSize: 12,
                    }}
                  >
                    {option.label}
                  </Text>
                  {active ? <Icon name="Check" size={12} color={theme.colors.accent} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

export function Badge({
  label,
  theme,
  tone,
}: {
  label: string;
  theme: PluginTheme;
  tone?: "success" | "warning" | "danger" | "accent" | "muted";
}) {
  const displayLabel = displayStatus(label);
  const resolved = tone ?? statusTone(label);
  const dotColor =
    resolved === "success"
      ? theme.colors.statusSuccess
      : resolved === "warning"
        ? theme.colors.statusWarning
        : resolved === "danger"
          ? theme.colors.statusDanger
          : resolved === "accent"
            ? theme.colors.accent
            : theme.colors.foregroundMuted;
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
      }}
    >
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: dotColor }} />
      <Text style={{ color: theme.colors.foreground, fontSize: 11 }}>{displayLabel}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  theme,
  disabled = false,
  tone = "default",
  compact = false,
  icon,
  iconOnly = false,
}: {
  label: string;
  onPress: () => void;
  theme: PluginTheme;
  disabled?: boolean;
  tone?: "default" | "primary" | "danger";
  compact?: boolean;
  icon?: string;
  iconOnly?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const { t } = useI18n();
  const background =
    tone === "primary"
      ? theme.colors.accent
      : tone === "danger"
        ? theme.colors.statusDanger
        : theme.colors.surface2;
  const color =
    tone === "primary"
      ? theme.colors.accentForeground
      : tone === "danger"
        ? "#ffffff"
        : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      disabled={disabled}
      hitSlop={8}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: compact ? (iconOnly ? 10 : 10) : iconOnly ? 10 : 14,
        paddingVertical: compact ? 8 : 9,
        borderRadius: 8,
        backgroundColor: background,
        borderWidth: 1,
        borderColor: focused
          ? theme.colors.accent
          : tone === "default"
            ? theme.colors.border
            : "transparent",
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        alignSelf: "flex-start",
        minHeight: compact ? (iconOnly ? 36 : 34) : 36,
        minWidth: iconOnly ? (compact ? 40 : 36) : undefined,
        flexDirection: "row",
        alignItems: "center",
        gap: iconOnly ? 0 : 6,
        transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
      })}
    >
      {icon ? <Icon name={icon} size={compact ? 13 : 14} color={color} /> : null}
      {iconOnly ? null : (
        <Text style={{ color, fontSize: compact ? 12 : 13, fontWeight: "500" }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function IconButton({
  label,
  icon,
  onPress,
  theme,
  disabled = false,
  tone = "default",
  size = 40,
}: {
  label: string;
  icon: string;
  onPress: () => void;
  theme: PluginTheme;
  disabled?: boolean;
  tone?: "default" | "primary" | "danger";
  size?: number;
}) {
  const [focused, setFocused] = useState(false);
  const { t } = useI18n();
  const background =
    tone === "primary"
      ? theme.colors.accent
      : tone === "danger"
        ? theme.colors.statusDanger
        : theme.colors.surface1;
  const color =
    tone === "primary"
      ? theme.colors.accentForeground
      : tone === "danger"
        ? "#ffffff"
        : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
        borderWidth: 1,
        borderColor:
          focused
            ? theme.colors.accent
            : tone === "default"
              ? theme.colors.border
              : "transparent",
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={17} color={color} />
    </Pressable>
  );
}

export function Card({
  children,
  theme,
  style,
}: {
  children: ReactNode;
  theme: PluginTheme;
  style?: ViewStyle;
}) {
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 10,
        padding: 14,
        gap: 10,
        ...style,
      }}
    >
      {children}
    </View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  trailing,
  theme,
}: {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  theme: PluginTheme;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 18, fontWeight: "600" }}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{subtitle}</Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

export function LabeledField({
  label,
  hint,
  error,
  children,
  theme,
  required = false,
  hintIcon = false,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  theme: PluginTheme;
  required?: boolean;
  hintIcon?: boolean;
}) {
  const { t } = useI18n();
  const [hintOpen, setHintOpen] = useState(false);
  return (
    <View style={{ gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}>
          {label}
          {required ? <Text style={{ color: theme.colors.statusDanger }}> *</Text> : null}
        </Text>
        {hint && hintIcon ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("查看字段说明")}
            accessibilityState={{ expanded: hintOpen }}
            hitSlop={6}
            onPointerEnter={() => setHintOpen(true)}
            onPointerLeave={() => setHintOpen(false)}
            onPress={() => setHintOpen((value) => !value)}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name="CircleHelp" size={13} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
      {children}
      {hint && (!hintIcon || hintOpen) ? (
        <View
          style={
            hintIcon
              ? {
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                  padding: 8,
                }
              : undefined
          }
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 16 }}>
            {hint}
          </Text>
        </View>
      ) : null}
      {error ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: 11 }}>{error}</Text>
      ) : null}
    </View>
  );
}

export function Input({
  value,
  onChangeText,
  placeholder,
  theme,
  multiline = false,
  secureTextEntry = false,
  numberOfLines,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  theme: PluginTheme;
  multiline?: boolean;
  secureTextEntry?: boolean;
  numberOfLines?: number;
}) {
  const { t } = useI18n();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder ? t(placeholder) : undefined}
      placeholderTextColor={theme.colors.foregroundMuted}
      secureTextEntry={secureTextEntry}
      multiline={multiline}
      numberOfLines={numberOfLines}
      autoCapitalize="none"
      autoCorrect={false}
      style={{
        color: theme.colors.foreground,
        backgroundColor: theme.colors.surface0,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        paddingHorizontal: 11,
        paddingVertical: 10,
        fontSize: 13,
        minHeight: multiline ? 82 : undefined,
        textAlignVertical: multiline ? "top" : "center",
      }}
    />
  );
}

export function SearchInput({
  value,
  onChangeText,
  placeholder,
  theme,
  onSubmit,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  theme: PluginTheme;
  onSubmit?: () => void;
}) {
  const { t } = useI18n();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: theme.colors.surface0,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        paddingHorizontal: 9,
        minHeight: 36,
      }}
    >
      <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={theme.colors.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{
          flex: 1,
          color: theme.colors.foreground,
          paddingVertical: 8,
          fontSize: 13,
          minWidth: 0,
        }}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("清空")}
          hitSlop={10}
          onPress={() => onChangeText("")}
          style={({ pressed }) => ({
            width: 32,
            height: 32,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Loading({ theme, label = "加载中…" }: { theme: PluginTheme; label?: string }) {
  return (
    <View style={{ paddingVertical: 28, alignItems: "center", gap: 10 }}>
      <ActivityIndicator color={theme.colors.accent} />
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function ErrorBox({
  error,
  theme,
  onRetry,
}: {
  error: unknown;
  theme: PluginTheme;
  onRetry?: () => void;
}) {
  return (
    <Card theme={theme} style={{ borderColor: theme.colors.statusDanger }}>
      <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{errorMessage(error)}</Text>
      {onRetry ? <Button label="重试" onPress={onRetry} theme={theme} compact /> : null}
    </Card>
  );
}

export function Empty({
  title,
  hint,
  theme,
  action,
}: {
  title: string;
  hint?: string;
  theme: PluginTheme;
  action?: ReactNode;
}) {
  return (
    <View style={{ paddingVertical: 32, paddingHorizontal: 16, alignItems: "center", gap: 8 }}>
      <Text style={{ color: theme.colors.foreground, fontSize: 14 }}>{title}</Text>
      {hint ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
          {hint}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

export function KeyValueRows({
  entries,
  theme,
  columns = 1,
}: {
  entries: { label: string; value: unknown }[];
  theme: PluginTheme;
  columns?: number;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const visible = entries.filter((entry) => {
    const value = entry.value;
    return value !== null && value !== undefined && value !== "";
  });
  if (visible.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {visible.map((entry) => {
        const rawText =
          entry.label === "优先级"
            ? t(priorityLabel(entry.value))
            : typeof entry.value === "string"
              ? t(displayStatus(entry.value))
              : t(formatValue(entry.value));
        const long = rawText.length > 180 || rawText.includes("\n");
        const isOpen = expanded[entry.label] === true;
        const shown = long && !isOpen ? truncateMiddle(rawText, 180) : rawText;
        return (
          <View
            key={entry.label}
            style={{
              width: columns > 1 ? `${100 / columns - 2}%` : "100%",
              minWidth: columns > 1 ? 150 : undefined,
              gap: 2,
            }}
          >
            <Text
              translate={false}
              style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}
            >
              {t(entry.label)}
            </Text>
            <Text
              selectable
              translate={false}
              style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 19 }}
            >
              {shown}
            </Text>
            {long ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isOpen ? t("收起") : t("展开")}
                hitSlop={4}
                onPress={() =>
                  setExpanded((current) => ({
                    ...current,
                    [entry.label]: !isOpen,
                  }))
                }
              >
                <Text style={{ color: theme.colors.accent, fontSize: 11 }}>
                  {isOpen ? t("收起") : t("展开")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function truncateMiddle(value: string, max: number): string {
  if (value.length <= max) return value;
  const head = value.slice(0, Math.max(20, Math.floor(max * 0.7)));
  return `${head}…`;
}

export function MarkdownBlock({
  text,
  theme,
  maxHeight,
}: {
  text: string;
  theme: PluginTheme;
  maxHeight?: number;
}) {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let codeLines: string[] | null = null;
  const flushCode = (key: string) => {
    if (!codeLines || codeLines.length === 0) return;
    blocks.push(
      <View
        key={key}
        style={{
          backgroundColor: theme.colors.surface0,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 6,
          padding: 9,
        }}
      >
        <Text
          selectable
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontFamily: monoFont,
            fontSize: 11,
            lineHeight: 17,
          }}
        >
          {codeLines.join("\n")}
        </Text>
      </View>,
    );
    codeLines = null;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim().startsWith("```")) {
      if (codeLines === null) codeLines = [];
      else flushCode(`code-${index}`);
      continue;
    }
    if (codeLines !== null) {
      codeLines.push(line);
      continue;
    }
    if (line.trim() === "") {
      blocks.push(<View key={`space-${index}`} style={{ height: 5 }} />);
      continue;
    }
    if (
      isTableRow(line) &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1] ?? "")
    ) {
      const header = tableCells(line);
      const rows: string[][] = [];
      let cursor = index + 2;
      while (cursor < lines.length) {
        const next = lines[cursor] ?? "";
        if (!isTableRow(next) || isTableSeparator(next)) break;
        rows.push(tableCells(next));
        cursor += 1;
      }
      const widths = tableWidths(header, rows);
      blocks.push(
        <ScrollView
          key={`table-${index}`}
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          style={{ maxWidth: "100%", marginVertical: 4 }}
        >
          <View
            style={{
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            <View style={{ flexDirection: "row", backgroundColor: theme.colors.surface2 }}>
              {header.map((cell, column) => (
                <View
                  key={`head-${column}`}
                  style={{
                    width: widths[column] ?? 84,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRightWidth: column === header.length - 1 ? 0 : 1,
                    borderRightColor: theme.colors.border,
                  }}
                >
                  <Text
                    selectable
                    translate={false}
                    style={{
                      color: theme.colors.foreground,
                      fontSize: 11,
                      fontWeight: "600",
                      lineHeight: 16,
                    }}
                  >
                    {cell ? renderInlineMarkdown(cell, theme) : " "}
                  </Text>
                </View>
              ))}
            </View>
            {rows.map((row, rowIndex) => (
              <View
                key={`row-${rowIndex}`}
                style={{
                  flexDirection: "row",
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                }}
              >
                {widths.map((width, column) => (
                  <View
                    key={`cell-${column}`}
                    style={{
                      width,
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                      borderRightWidth: column === widths.length - 1 ? 0 : 1,
                      borderRightColor: theme.colors.border,
                    }}
                  >
                    <Text
                      selectable
                      translate={false}
                      style={{
                        color: theme.colors.foreground,
                        fontSize: 11,
                        lineHeight: 16,
                      }}
                    >
                      {row[column] ? renderInlineMarkdown(row[column] ?? "", theme) : " "}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>,
      );
      index = cursor - 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      blocks.push(
        <Text
          key={`heading-${index}`}
          selectable
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontSize: level === 1 ? 18 : level === 2 ? 15 : 13,
            fontWeight: "600",
            lineHeight: level === 1 ? 25 : level === 2 ? 22 : 20,
            marginTop: 4,
          }}
        >
          {renderInlineMarkdown(heading[2] ?? "", theme)}
        </Text>,
      );
      continue;
    }
    if (/^\s*([-*])\s+/.test(line)) {
      blocks.push(
        <Text
          key={`bullet-${index}`}
          selectable
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontSize: 13,
            lineHeight: 20,
            paddingLeft: 10,
          }}
        >
          • {renderInlineMarkdown(line.replace(/^\s*([-*])\s+/, ""), theme)}
        </Text>,
      );
      continue;
    }
    const ordered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (ordered) {
      blocks.push(
        <Text
          key={`ordered-${index}`}
          selectable
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontSize: 13,
            lineHeight: 20,
            paddingLeft: 10,
          }}
        >
          {ordered[1]}. {renderInlineMarkdown(ordered[2] ?? "", theme)}
        </Text>,
      );
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      blocks.push(
        <View
          key={`quote-${index}`}
          style={{
            borderLeftWidth: 2,
            borderLeftColor: theme.colors.border,
            paddingLeft: 8,
            paddingVertical: 2,
          }}
        >
          <Text
            selectable
            translate={false}
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: 12,
              lineHeight: 18,
            }}
          >
            {renderInlineMarkdown(quote[1] ?? "", theme)}
          </Text>
        </View>,
      );
      continue;
    }
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(
        <View
          key={`rule-${index}`}
          style={{ height: 1, backgroundColor: theme.colors.border, marginVertical: 4 }}
        />,
      );
      continue;
    }
    blocks.push(
      <Text
        key={`text-${index}`}
        selectable
        translate={false}
        style={{
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 20,
        }}
      >
        {renderInlineMarkdown(line, theme)}
      </Text>,
    );
  }
  flushCode("code-final");
  const content = <View style={{ gap: 1 }}>{blocks}</View>;
  if (maxHeight === undefined) return content;
  return (
    <ScrollView style={{ maxHeight }} nestedScrollEnabled>
      {content}
    </ScrollView>
  );
}

function renderInlineMarkdown(value: string, theme: PluginTheme): ReactNode[] {
  const parts = value.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.filter((part) => part !== "").map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <Text key={index} style={{ fontWeight: "600" }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <Text
          key={index}
          style={{
            color: theme.colors.foreground,
            backgroundColor: theme.colors.surface0,
            fontFamily: monoFont,
          }}
        >
          {part.slice(1, -1)}
        </Text>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      return (
        <Text key={index} style={{ color: theme.colors.accent }}>
          {link[1]}
        </Text>
      );
    }
    return part;
  });
}

function tableCells(line: string): string[] {
  const trimmed = line.trim();
  const withoutEdges = trimmed
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .replace(/\\\|/g, "\u0000");
  return withoutEdges
    .split("|")
    .map((cell) => cell.trim().replace(/\u0000/g, "|"));
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.split("|").length >= 3;
}

function isTableSeparator(line: string): boolean {
  const cells = tableCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function textDisplayWidth(value: string): number {
  let width = 0;
  for (const char of value) {
    width += /[\u1100-\u11ff\u2e80-\u9fff\uff00-\uffef]/.test(char) ? 2 : 1;
  }
  return width;
}

function tableWidths(header: string[], rows: string[][]): number[] {
  const columnCount = Math.max(header.length, ...rows.map((row) => row.length));
  return Array.from({ length: columnCount }, (_, column) => {
    const values = [header[column] ?? "", ...rows.map((row) => row[column] ?? "")];
    const maxWidth = Math.max(...values.map(textDisplayWidth));
    return Math.min(240, Math.max(84, maxWidth * 7 + 18));
  });
}

export function JsonBlock({
  value,
  theme,
  maxHeight = 360,
  title,
}: {
  value: unknown;
  theme: PluginTheme;
  maxHeight?: number;
  title?: string;
}) {
  const text = useMemo(() => jsonPretty(value), [value]);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {title ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, flex: 1 }}>
            {title}
          </Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Button
          label={copied ? "已复制" : "复制"}
          theme={theme}
          compact
          onPress={() => {
            void copyText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        />
        <Button
          label={expanded ? "收起" : "展开"}
          theme={theme}
          compact
          onPress={() => setExpanded((value) => !value)}
        />
      </View>
      <ScrollView
        style={{
          maxHeight: expanded ? undefined : maxHeight,
          backgroundColor: theme.colors.surface0,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          padding: 10,
        }}
        nestedScrollEnabled
      >
        <Text
          selectable
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontFamily: monoFont,
            fontSize: 11,
            lineHeight: 16,
          }}
        >
          {text}
        </Text>
      </ScrollView>
    </View>
  );
}

export function Divider({ theme }: { theme: PluginTheme }) {
  return <View style={{ height: 1, backgroundColor: theme.colors.border }} />;
}

export function Row({
  children,
  gap = 8,
  wrap = true,
}: {
  children: ReactNode;
  gap?: number;
  wrap?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap,
        flexWrap: wrap ? "wrap" : "nowrap",
      }}
    >
      {children}
    </View>
  );
}
