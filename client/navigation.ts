export interface NavItem {
  id: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "delivery",
    label: "交付",
    items: [
      { id: "overview", label: "总览", icon: "LayoutDashboard" },
      { id: "workitems", label: "工单", icon: "ClipboardList" },
      { id: "notifications", label: "通知中心", icon: "Bell" },
      { id: "scheduled-tasks", label: "定时任务", icon: "CalendarClock" },
      { id: "executions", label: "执行监控", icon: "Activity" },
    ],
  },
  {
    id: "workers",
    label: "数字员工",
    items: [
      { id: "agents", label: "管理", icon: "Bot" },
      { id: "executors", label: "执行器", icon: "Cpu" },
      { id: "squads", label: "小队", icon: "Users" },
    ],
  },
  {
    id: "knowledge",
    label: "知识",
    items: [
      { id: "repos", label: "仓库", icon: "GitBranch" },
      { id: "memories", label: "记忆", icon: "Brain" },
      { id: "skills", label: "能力", icon: "Boxes" },
      { id: "categories", label: "能力分类", icon: "FolderTree" },
    ],
  },
  {
    id: "configuration",
    label: "配置",
    items: [
      { id: "sdlcs", label: "SDLC 流程", icon: "Workflow" },
      { id: "status-templates", label: "状态模版", icon: "ListTree" },
    ],
  },
  {
    id: "tools",
    label: "工具",
    items: [{ id: "tools", label: "全部工具", icon: "Wrench" }],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export const DEFAULT_SECTION = "workitems";

export function isSectionId(value: string | undefined): value is string {
  return Boolean(value) && NAV_ITEMS.some((item) => item.id === value);
}

export function resolveSectionParam(value: string | undefined): string | null {
  return isSectionId(value) ? value : null;
}

export function navItem(section: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => item.id === section);
}
