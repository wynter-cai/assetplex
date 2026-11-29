/**
 * 技能出处（provenance）与库状态（inLibrary）推导
 *
 * spec: 设计文档/changes/refactor-skill-origin-taxonomy/specs/skill-origin-taxonomy.spec.md
 *
 * 内部 SkillOrigin 六值枚举与 vault 物理目录、source frontmatter 格式全部不变；
 * 本模块只做对外语义投影：
 * - provenance：五值纯出处（self / marketplace / plugin / builtin / github，MECE）
 * - inLibrary：是否已入我的库（等价于内部 origin=vault）
 */

/** 纯出处五类（MECE：按最初从哪来，互斥且穷尽） */
export type SkillProvenance = 'self' | 'marketplace' | 'plugin' | 'builtin' | 'github';

/** 库状态（管理轴，独立于出处） */
export type LibraryStatus = 'in' | 'out';

/** 出处五值全集（参数校验与计数初始化用） */
export const SKILL_PROVENANCES: SkillProvenance[] = ['self', 'marketplace', 'plugin', 'builtin', 'github'];

/** 库状态两值全集 */
export const LIBRARY_STATUSES: LibraryStatus[] = ['in', 'out'];

/**
 * 视图口径（资产 / 工作区 / 环境）：三集合互斥穷尽。
 * spec: 设计文档/changes/refactor-skill-overview/specs/skill-overview.spec.md（定义节）
 */
export type SkillAssetScope = 'asset' | 'workspace' | 'environment';

/** 视图口径三值全集 */
export const SKILL_ASSET_SCOPES: SkillAssetScope[] = ['asset', 'workspace', 'environment'];

/**
 * 推导纯出处（内部 origin 六值 → 对外五值）：
 * - personal|project → self
 * - vault：source 以 `marketplace:` 开头 → marketplace；以 `plugin:` 开头 → plugin；以 `github:` 开头 → github；其余/无 → self
 * - plugin → plugin；marketplace → marketplace；builtin → builtin
 * - 未知 origin → builtin 兜底并 console.warn（防御脏数据）
 */
export function deriveProvenance(origin: string, curateSource?: string): SkillProvenance {
  if (origin === 'personal' || origin === 'project') return 'self';
  if (origin === 'vault') {
    if (typeof curateSource === 'string' && curateSource.startsWith('marketplace:')) {
      return 'marketplace';
    }
    if (typeof curateSource === 'string' && curateSource.startsWith('plugin:')) {
      return 'plugin';
    }
    if (typeof curateSource === 'string' && curateSource.startsWith('github:')) {
      return 'github';
    }
    return 'self';
  }
  if (origin === 'plugin') return 'plugin';
  if (origin === 'marketplace') return 'marketplace';
  if (origin === 'builtin') return 'builtin';
  console.warn(`[skill-provenance] 未知技能来源：${origin}，按官方内置兜底`);
  return 'builtin';
}

/** 是否已入我的库（等价于内部 origin=vault 判定，契约行为零迁移） */
export function deriveInLibrary(origin: string): boolean {
  return origin === 'vault';
}

/**
 * 推导视图口径：
 * - asset：已入库，或来源为个人目录（personal，TRAE / WorkBuddy / Qoder）
 * - workspace：项目级未入库（散落在各项目工作区的副本）
 * - environment：其余（市场 / 插件 / 内置未入库）
 * 三集合互斥穷尽，并集为全量盘点。
 */
export function deriveScope(origin: string, inLibrary: boolean): SkillAssetScope {
  if (inLibrary || origin === 'personal') return 'asset';
  if (origin === 'project') return 'workspace';
  return 'environment';
}
