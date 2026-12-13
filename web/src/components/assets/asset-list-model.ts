/**
 * 资产清单的聚合、筛选与排序（纯函数，便于单测与复用）
 *
 * spec: redesign-asset-lifecycle D3/D4
 * - 类别 / 职能 / 来源一律从接口数据聚合，前端不写死枚举；
 * - 职能仅技能行参与，按数量降序；
 * - 来源六值在前端有完整标签，但计数为 0 的不渲染选项。
 */

import { FUNCTION_LABELS } from '@/components/skills/skill-labels';
import type { AssetListItem, AssetOrigin, DoctorAssetKind, SkillFunction } from '@/types/api';

/** 来源展示顺序（与 spec D3 的六值一致） */
export const ORIGIN_ORDER: AssetOrigin[] = [
  'vault',
  'builtin',
  'plugin',
  'project',
  'marketplace',
  'unknown',
];

/** 来源标签唯一映射：代码支持六值，界面按数据计数决定显示哪些 */
export const ORIGIN_LABELS: Record<AssetOrigin, string> = {
  vault: '我的资产箱',
  builtin: '内置',
  plugin: '插件',
  project: '项目',
  marketplace: '市场',
  unknown: '未知',
};

export type AssetListSort = 'default' | 'updated';

export interface AssetListFilters {
  /** 类别代码；`all` 表示不限 */
  category: string;
  /** 职能；`all` 表示不限 */
  functionCategory: SkillFunction | 'all';
  /** 来源；`all` 表示不限 */
  origin: AssetOrigin | 'all';
  search: string;
  /** 默认类别 + 名称；updated = 更新时间倒序 */
  sort: AssetListSort;
}

export const DEFAULT_ASSET_LIST_FILTERS: AssetListFilters = {
  category: 'all',
  functionCategory: 'all',
  origin: 'all',
  search: '',
  sort: 'default',
};

/** 下拉/筛选项：计数只用于展示，不参与匹配 */
export interface FilterOption {
  code: string;
  label: string;
  count: number;
}

interface CategoryLike {
  code: string;
  label: string;
}

/** 类别选项：只列当前列表里真正出现的类别，label 取声明源 */
export function categoryOptionsForList(
  items: readonly AssetListItem[],
  categories: readonly CategoryLike[],
): FilterOption[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  const rank = new Map(categories.map((category, index) => [category.code, index]));
  return Array.from(counts.entries())
    .map(([code, count]) => ({
      code,
      label: categories.find((category) => category.code === code)?.label ?? code,
      count,
    }))
    .sort(
      (a, b) =>
        (rank.get(a.code) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.code) ?? Number.MAX_SAFE_INTEGER),
    );
}

/** 职能选项：仅技能行且有职能；按数量降序，同数按闭集顺序 */
export function functionOptionsForList(items: readonly AssetListItem[]): FilterOption[] {
  const counts = new Map<SkillFunction, number>();
  for (const item of items) {
    if (item.category !== 'skill' || item.functionCategory === null) continue;
    counts.set(item.functionCategory, (counts.get(item.functionCategory) ?? 0) + 1);
  }
  const order = Object.keys(FUNCTION_LABELS) as SkillFunction[];
  return Array.from(counts.entries())
    .map(([code, count]) => ({ code, label: FUNCTION_LABELS[code], count }))
    .sort((a, b) => b.count - a.count || order.indexOf(a.code) - order.indexOf(b.code));
}

/** 来源选项：按六值固定顺序，计数为 0 的自然不出现 */
export function originOptionsForList(items: readonly AssetListItem[]): FilterOption[] {
  const counts = new Map<AssetOrigin, number>();
  for (const item of items) counts.set(item.origin, (counts.get(item.origin) ?? 0) + 1);
  return ORIGIN_ORDER.filter((origin) => (counts.get(origin) ?? 0) > 0).map((origin) => ({
    code: origin,
    label: ORIGIN_LABELS[origin],
    count: counts.get(origin) ?? 0,
  }));
}

/** 是否有任何筛选（排序不计入） */
export function isAssetListFilterActive(filters: AssetListFilters): boolean {
  return (
    filters.category !== 'all' ||
    filters.functionCategory !== 'all' ||
    filters.origin !== 'all' ||
    filters.search.trim() !== ''
  );
}

function matches(item: AssetListItem, filters: AssetListFilters): boolean {
  if (filters.category !== 'all' && item.category !== filters.category) return false;
  if (filters.functionCategory !== 'all') {
    if (item.category !== 'skill' || item.functionCategory !== filters.functionCategory) return false;
  }
  if (filters.origin !== 'all' && item.origin !== filters.origin) return false;
  const keyword = filters.search.trim().toLowerCase();
  if (keyword !== '' && !item.name.toLowerCase().includes(keyword)) return false;
  return true;
}

/**
 * 资产类别 → 诊断类别（医生闭集）
 *
 * mcp、criteria 等不在医生闭集内的类别返回 null：调用方据此说明「该类别暂不支持诊断」，
 * 而不是拿一个猜出来的 kind 去请求诊断接口。
 */
export function doctorKindOf(category: string): DoctorAssetKind | null {
  if (category === 'identity') return 'identity';
  if (category === 'skill') return 'skill';
  if (category === 'rule') return 'rule';
  if (category === 'agent') return 'agent';
  if (category === 'memory') return 'memory';
  return null;
}

/** 诊断能力：kind 为医生闭集类别，supported 按类别声明判定 */
export interface DoctorSupport {
  kind: DoctorAssetKind;
  supported: boolean;
}

/**
 * 类别 → 诊断能力
 *
 * kind 为 null 表示该类别根本不在医生闭集（mcp / criteria 等），调用方只说明暂不支持；
 * 类别清单里查不到该 code 时按支持处理，避免首屏清单未就绪就误报「不支持」。
 */
export function doctorSupportOf(
  category: string,
  categories: readonly { code: string; doctorSupported: boolean }[],
): DoctorSupport | null {
  const kind = doctorKindOf(category);
  if (kind === null) return null;
  const declared = categories.find((entry) => entry.code === category);
  return { kind, supported: declared === undefined || declared.doctorSupported };
}

/** 类别 + 名称排序的类别权重：声明顺序优先，未知类别排最后 */
function categoryRank(categories: readonly CategoryLike[]): Map<string, number> {
  return new Map(categories.map((category, index) => [category.code, index]));
}

function timeOf(iso: string): number {
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** 筛选 + 排序：默认类别 + 名称，可切更新时间倒序 */
export function filterAndSortAssets(
  items: readonly AssetListItem[],
  filters: AssetListFilters,
  categories: readonly CategoryLike[],
): AssetListItem[] {
  const rank = categoryRank(categories);
  const filtered = items.filter((item) => matches(item, filters));
  return [...filtered].sort((a, b) => {
    if (filters.sort === 'updated') {
      return timeOf(b.lastModifiedAt) - timeOf(a.lastModifiedAt)
        || a.name.localeCompare(b.name, 'zh-CN');
    }
    const byCategory =
      (rank.get(a.category) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(b.category) ?? Number.MAX_SAFE_INTEGER);
    if (byCategory !== 0) return byCategory;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}
