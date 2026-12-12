import {
  Download,
  Package,
  RefreshCw,
  Settings,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';

/** 组按钮徽标的数据来源（只表示「需要行动的数量」，不承载健康分等状态） */
export type NavBadgeSource = 'governance-pending';

/** 一级导航项：单链接，不再有类别子项（redesign-asset-lifecycle T4） */
export interface NavGroup {
  id: string;
  to: string;
  label: string;
  icon: LucideIcon;
  /** 徽标来源；未声明则不显示徽标 */
  badge?: NavBadgeSource;
}

export type NavLinkItem = { to: string; label: string; icon: LucideIcon };

/**
 * 四项一级导航（redesign-asset-lifecycle T4，spec A1）
 *
 * 顺序即侧栏渲染顺序：资产收纳 → 资产查看 → 资产诊断 → 分发同步。
 * 四项都是单链接；「系统设置」不走分组，固定在最底部（SETTINGS_NAV）。
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'intake',
    to: '/intake',
    label: '资产收纳',
    icon: Download,
  },
  {
    id: 'assets',
    to: '/assets',
    label: '资产查看',
    icon: Package,
  },
  {
    id: 'diagnosis',
    to: '/diagnosis',
    label: '资产诊断',
    icon: Stethoscope,
    badge: 'governance-pending',
  },
  {
    id: 'distribution',
    to: '/distribution',
    label: '分发同步',
    icon: RefreshCw,
  },
];

/** 底部固定入口：系统设置（与新手引导、版本号同区） */
export const SETTINGS_NAV: NavLinkItem = { to: '/settings', label: '系统设置', icon: Settings };

/** 单路径命中：`/` 只精确匹配，其余按路径段前缀匹配（`/assets` 命中 `/assets/x`） */
export function isPathHit(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** 组命中：单链接组按自身路径判断 */
export function isNavGroupHit(group: NavGroup, pathname: string): boolean {
  return isPathHit(group.to, pathname);
}

/**
 * 窄屏顶部条摘要：返回当前所属组名（spec A4）
 *
 * 命中组分不出时回退「系统设置」或首个一级项（资产收纳），绝不显示空白。
 */
export function resolveNavSummary(pathname: string): string {
  const hit = NAV_GROUPS.find((group) => isNavGroupHit(group, pathname));
  if (hit !== undefined) return hit.label;
  if (isPathHit(SETTINGS_NAV.to, pathname)) return SETTINGS_NAV.label;
  return NAV_GROUPS[0].label;
}
