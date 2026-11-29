/**
 * refactor-skill-overview API 契约
 *
 * 只列本次变更涉及的字段；其余沿用 refactor-skill-catalog/api-contract.ts。
 */

/** 视图口径三值（MECE，并集 = 全量盘点） */
export type SkillAssetScope = 'asset' | 'workspace' | 'environment';

/** 列表 scope 参数（'all'/缺省不过滤） */
export type SkillScopeFilter = SkillAssetScope | 'all';

/** 视图口径计数（分面：随 function/provenance/status/search 联动，不含 scope 自身维度） */
export interface SkillScopeCounts {
  /** 已入库 ∪ 个人目录未入库 */
  asset: number;
  /** 项目级未入库 */
  workspace: number;
  /** 市场/插件/内置未入库 */
  environment: number;
}

/** GET /api/skills 响应（变更部分） */
export interface SkillListResultPatch {
  countByScope: SkillScopeCounts;
}

/** 用途分组行（结构沿用 refactor-skill-catalog，不在此重定义语义） */
export interface SkillCatalogGroupPatch {
  key: string;
  label: string;
  count: number;
  latestModifiedAt: string | null;
  diagnosis: {
    unchecked: number;
    stale: number;
    healthy: number;
    needsAttention: number;
    atRisk: number;
  };
}

/** GET /api/skills/catalog 响应（变更部分） */
export interface SkillCatalogOverviewPatch {
  /** 看板所属口径，固定 asset */
  scope: 'asset';
  /** 资产总数 */
  total: number;
  /** 用途分组：仅 function；本次移除 provenance 三分组 */
  groups: {
    function: SkillCatalogGroupPatch[];
  };
  /** 看板 chips 数据源：我的库(in) / 个人目录(out) */
  countByStatus: { in: number; out: number };
  /** 看板 chips 数据源：工作区 / 本机环境入口计数 */
  countByScope: SkillScopeCounts;
  // 移除：countByProvenanceGroup
}

/** 看板来源 chips 投影（前端由 overview 派生，不新增后端字段） */
export interface SkillSourceChips {
  library: number;
  personal: number;
  workspace: number;
  environment: number;
}

/**
 * 由 overview 派生 chips：
 * library = countByStatus.in
 * personal = countByStatus.out
 * workspace = countByScope.workspace
 * environment = countByScope.environment
 */
export type DeriveSourceChips = (overview: SkillCatalogOverviewPatch) => SkillSourceChips;
