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
  OnboardingInsights,
} from '@/types/api';

export type IntakeBucket = 'collect' | 'already' | 'conflict' | 'skip';
/** 重名组的四个结论：保留某版 / 合并 / 两版都留 / 跳过 */
export type ConflictChoice = 'keep' | 'merge' | 'both' | 'skip';

export interface IntakeContext {
  decisions: Map<string, IntakeDecision>;
  skipped: Set<string>;
  choices: Map<string, ConflictChoice>;
  /** 重名组选中的版本：groupKey -> itemKey */
  kept: Map<string, string>;
  /** 两版都留时的自定义文件名：itemKey -> hubTargetPath */
  renames: Map<string, string>;
  /** 用户确认过的合并草案：groupKey -> 内容（未确认时不出现） */
  drafts: Map<string, string>;
}

export interface ItemRow {
  item: DiscoveredItem;
  key: string;
  bucket: IntakeBucket;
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
  /** 仅 strategy==='merge' 且用户已确认草案时出现（spec 02 Scenario 7 的信任边界） */
  mergeDraft?: string;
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
    renames: new Map<string, string>(),
    drafts: new Map<string, string>(),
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

/**
 * 内容一致的重名组（spec 01 Scenario 3 / spec 02 Scenario 1）
 *
 * 只有每个副本都读到内容哈希、且全部相同，才判「一致」自动合并；
 * 拿不到哈希时按「需要人看」处理，不猜。
 */
export function consistentGroupKeys(
  groups: ConflictGroup[],
  insights?: OnboardingInsights,
): Set<string> {
  const copies = new Map<string, string[]>();
  for (const group of insights?.duplicateGroups ?? []) {
    const hashes: string[] = [];
    for (const copy of group.copies ?? []) {
      if (copy.contentHash === undefined) {
        hashes.length = 0;
        break;
      }
      hashes.push(copy.contentHash);
    }
    if (hashes.length >= 2) copies.set(group.hubTargetPath, hashes);
  }

  const result = new Set<string>();
  for (const group of groups) {
    const hashes = copies.get(group.key);
    if (hashes === undefined) continue;
    if (new Set(hashes).size === 1) result.add(group.key);
  }
  return result;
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

/** 单条资产的收进计划：是否收、落到哪、是否覆盖 / 合并 */
export function planFor(item: DiscoveredItem, ctx: IntakeContext): CollectPlan {
  const bucket = bucketFor(item, ctx);
  if (bucket === 'collect') return { collect: true, path: item.hubTargetPath };
  if (bucket !== 'conflict') return { collect: false, path: item.hubTargetPath };

  const groupKey = item.hubTargetPath;
  const choice = ctx.choices.get(groupKey);
  if (choice === 'keep' && ctx.kept.get(groupKey) === itemKey(item)) {
    return { collect: true, path: item.hubTargetPath, strategy: 'overwrite' };
  }
  if (choice === 'merge' && ctx.kept.get(groupKey) === itemKey(item)) {
    const draft = ctx.drafts.get(groupKey);
    return {
      collect: true,
      path: item.hubTargetPath,
      strategy: 'merge',
      // 未采纳草案时显式不带 mergeDraft：落盘走机械合并，不落 AI 内容
      ...(draft !== undefined && draft.trim() !== '' ? { mergeDraft: draft } : {}),
    };
  }
  if (choice === 'both') {
    return { collect: true, path: ctx.renames.get(itemKey(item)) ?? suffixedPath(item) };
  }
  return { collect: false, path: item.hubTargetPath };
}

/** 组装入库请求；两版都留时保证同组后缀不撞名，用户改过名时以改后为准 */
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
    const isRenamed = ctx.renames.has(key);
    const path =
      bucketFor(item, ctx) === 'conflict' && plan.strategy === undefined && !isRenamed
        ? suffixedPath(item, taken)
        : plan.path;
    taken.add(path);
    result.push({
      tool: item.tool,
      absolutePath: item.absolutePath,
      hubTargetPath: path,
      category: item.category,
      conflict: item.conflict,
      binary: item.binary,
      ...(plan.strategy !== undefined ? { strategy: plan.strategy } : {}),
      ...(plan.mergeDraft !== undefined ? { mergeDraft: plan.mergeDraft } : {}),
    });
  }
  return result;
}
