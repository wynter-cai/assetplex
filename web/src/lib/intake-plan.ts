/**
 * 收纳引导流派生逻辑（refine-ux-p0-p2 T1）
 *
 * 只在前端做分组与决策映射，不改扫描 / 入库契约：
 * - 桶位沿用四态 collect / already / conflict / skip
 * - 重名按 hubTargetPath 聚成组，组内每个工具一版
 * - 「保留某版」显式选一版覆盖箱内同名文件（strategy=overwrite）
 * - 「两版都留」给每版加工具后缀，走既有改名通道，不覆盖
 */

import type {
  ConflictStrategy,
  DiscoveredCategory,
  DiscoveredItem,
  ImportItem,
  IntakeDecision,
} from '@/types/api';

export type IntakeBucket = 'collect' | 'already' | 'conflict' | 'skip';
export type ConflictChoice = 'keep' | 'both' | 'skip';

export interface IntakeContext {
  decisions: Map<string, IntakeDecision>;
  skipped: Set<string>;
  choices: Map<string, ConflictChoice>;
  /** 重名组选中的版本：groupKey -> itemKey */
  kept: Map<string, string>;
}

export interface ItemRow {
  item: DiscoveredItem;
  key: string;
  bucket: IntakeBucket;
}

export interface ToolGroup {
  tool: string;
  rows: ItemRow[];
  collect: ItemRow[];
  already: ItemRow[];
}

export interface ConflictGroup {
  key: string;
  name: string;
  category: DiscoveredCategory;
  versions: ItemRow[];
}

export interface CollectPlan {
  collect: boolean;
  path: string;
  strategy?: ConflictStrategy;
}

export function itemKey(item: DiscoveredItem): string {
  return `${item.tool}:${item.absolutePath}`;
}

export function decisionKey(tool: string, hubTargetPath: string): string {
  return `${tool}:${hubTargetPath}`;
}

export function emptyContext(): IntakeContext {
  return {
    decisions: new Map<string, IntakeDecision>(),
    skipped: new Set<string>(),
    choices: new Map<string, ConflictChoice>(),
    kept: new Map<string, string>(),
  };
}

export function decisionContext(decisions: IntakeDecision[]): IntakeContext {
  const ctx = emptyContext();
  for (const decision of decisions) {
    ctx.decisions.set(decisionKey(decision.tool, decision.hubTargetPath), decision);
  }
  return ctx;
}

export function bucketFor(item: DiscoveredItem, ctx: IntakeContext): IntakeBucket {
  const key = itemKey(item);
  if (ctx.skipped.has(key)) return 'skip';
  const decision = ctx.decisions.get(decisionKey(item.tool, item.hubTargetPath));
  if (decision !== undefined) {
    if (decision.disposition === 'already-in-vault') return 'already';
    if (decision.disposition === 'name-conflict') return 'conflict';
    return 'collect';
  }
  // 旧接口未带逐项判定时回退到扫描的 conflict 字段
  if (item.conflict === 'exists') return 'already';
  if (item.binary || item.conflict === 'differs') return 'skip';
  return 'collect';
}

export function toRows(items: DiscoveredItem[], ctx: IntakeContext): ItemRow[] {
  return items.map((item) => ({ item, key: itemKey(item), bucket: bucketFor(item, ctx) }));
}

/** 按工具分组；重名项不进入普通工具组，由重名区单独处理 */
export function groupByTool(rows: ItemRow[]): ToolGroup[] {
  const order: string[] = [];
  const map = new Map<string, ToolGroup>();
  for (const row of rows) {
    if (row.bucket === 'conflict') continue;
    let group = map.get(row.item.tool);
    if (group === undefined) {
      group = { tool: row.item.tool, rows: [], collect: [], already: [] };
      map.set(row.item.tool, group);
      order.push(row.item.tool);
    }
    group.rows.push(row);
    if (row.bucket === 'collect') group.collect.push(row);
    else if (row.bucket === 'already') group.already.push(row);
  }
  return order.map((tool) => map.get(tool)!);
}

/** 重名按 hubTargetPath 聚组，组内每个工具一版 */
export function groupConflicts(rows: ItemRow[]): ConflictGroup[] {
  const map = new Map<string, ConflictGroup>();
  for (const row of rows) {
    if (row.bucket !== 'conflict') continue;
    const key = row.item.hubTargetPath;
    let group = map.get(key);
    if (group === undefined) {
      group = {
        key,
        name: key.slice(key.lastIndexOf('/') + 1),
        category: row.item.category,
        versions: [],
      };
      map.set(key, group);
    }
    group.versions.push(row);
  }
  return Array.from(map.values());
}

/** 重名两版都留：在扩展名前加工具后缀，避免覆盖箱内同名文件 */
export function suffixedPath(item: DiscoveredItem, taken: Set<string> = new Set()): string {
  const path = item.hubTargetPath;
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
  const file = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = file.lastIndexOf('.');
  const base = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : '';
  const tool = item.tool.replace(/[^a-zA-Z0-9_-]+/g, '-');
  let candidate = `${dir}${base}-${tool}${ext}`;
  let index = 2;
  while (taken.has(candidate)) {
    candidate = `${dir}${base}-${tool}-${index}${ext}`;
    index += 1;
  }
  taken.add(candidate);
  return candidate;
}

/** 单条资产的收进计划：是否收、落到哪、是否覆盖 */
export function planFor(item: DiscoveredItem, ctx: IntakeContext): CollectPlan {
  const bucket = bucketFor(item, ctx);
  if (bucket === 'collect') return { collect: true, path: item.hubTargetPath };
  if (bucket !== 'conflict') return { collect: false, path: item.hubTargetPath };

  const groupKey = item.hubTargetPath;
  const choice = ctx.choices.get(groupKey);
  if (choice === 'keep' && ctx.kept.get(groupKey) === itemKey(item)) {
    return { collect: true, path: item.hubTargetPath, strategy: 'overwrite' };
  }
  if (choice === 'both') {
    return { collect: true, path: suffixedPath(item) };
  }
  return { collect: false, path: item.hubTargetPath };
}

/** 组装入库请求；两版都留时保证同组后缀不撞名 */
export function buildImportItems(
  items: DiscoveredItem[],
  ctx: IntakeContext,
  selected: Set<string>,
): ImportItem[] {
  const taken = new Set<string>();
  const result: ImportItem[] = [];
  for (const item of items) {
    const key = itemKey(item);
    if (!selected.has(key)) continue;
    const plan = planFor(item, ctx);
    if (!plan.collect) continue;
    const path =
      bucketFor(item, ctx) === 'conflict' && plan.strategy === undefined
        ? suffixedPath(item, taken)
        : plan.path;
    result.push({
      tool: item.tool,
      absolutePath: item.absolutePath,
      hubTargetPath: path,
      category: item.category,
      conflict: item.conflict,
      binary: item.binary,
      ...(plan.strategy !== undefined ? { strategy: plan.strategy } : {}),
    });
  }
  return result;
}
