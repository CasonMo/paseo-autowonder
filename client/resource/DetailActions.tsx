import { useToast } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { ToolDescriptor } from "../../shared/contracts";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Row, textStyle } from "../components";
import { Text } from "../Text";
import { useI18n } from "../i18n";
import type { ResourceDef } from "./types";

export function DetailActions({
  data,
  resource,
  workspaceId,
  theme,
  compact,
  tools,
  onAction,
  onChanged,
  hideTitle = false,
}: {
  data: Record<string, unknown>;
  resource: ResourceDef;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  onAction: (toolName: string, data: Record<string, unknown>) => void;
  onChanged: () => void;
  hideTitle?: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [actionsExpanded, setActionsExpanded] = useState(false);
  const toolMap = useMemo(() => new Map(tools.map((tool) => [tool.name, tool])), [tools]);
  const actions = resource.actions ?? [];
  const visibleActions = actionsExpanded ? actions : actions.slice(0, 3);
  const ActionsExtra = resource.ActionsExtra;

  useEffect(() => {
    setActionsExpanded(false);
  }, [data.id, resource.id]);

  if (actions.length === 0 && !ActionsExtra) return null;

  return (
    <View style={{ gap: 8 }}>
      {hideTitle ? null : (
        <Text style={textStyle(theme, 12, true)}>{t("操作")}</Text>
      )}
      <Row gap={7}>
        {visibleActions.map((action) => (
          <Button
            key={action.label}
            label={action.label}
            theme={theme}
            compact={compact}
            tone={action.tone ?? "default"}
            disabled={!toolMap.has(action.tool)}
            onPress={() => {
              if (!toolMap.has(action.tool)) {
                toast.error(t("工具 {{tool}} 不可用", { tool: action.tool }));
                return;
              }
              const preset = action.preset
                ? action.preset(data)
                : { workspaceId, id: data.id };
              onAction(action.tool, preset);
            }}
          />
        ))}
        {ActionsExtra ? (
          <ActionsExtra
            data={data}
            workspaceId={workspaceId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        ) : null}
        {actions.length > 3 ? (
          <Button
            label={actionsExpanded ? "收起" : "更多操作"}
            theme={theme}
            compact={compact}
            icon={actionsExpanded ? "ChevronUp" : "ChevronDown"}
            onPress={() => setActionsExpanded((value) => !value)}
          />
        ) : null}
      </Row>
    </View>
  );
}
