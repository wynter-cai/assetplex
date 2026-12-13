/**
 * 展示层资产可读名（refine-intake-v2 T4）
 *
 * 收纳与装配视图里，记忆类资产的库内文件名常是 UUID 形态，直接当标题等于让用户读乱码。
 * 本模块只做展示映射：库内路径（hubTargetPath）一律不改，原名降为次要行。
 *
 * spec: 设计文档/changes/refine-intake-v2/specs/01-intake-four-steps.spec.md Scenario 10
 */

import { toolDisplayName } from '@/components/sync/sync-display';

/** 记忆类资产常见的 UUID 文件名形态（带扩展名或后缀也算命中） */
const UUID_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const CATEGORY_LABELS: Record<string, string> = {
  identity: '身份',
  skill: '技能',
  rule: '规则',
  mcp: 'MCP 工具',
  agent: '子智能体',
  memory: '记忆',
};

export interface FriendlyAssetName {
  /** 主标题：人类可读名 */
  title: string;
  /** 原始文件名（UUID 形态时给出，便于复制核对）；其余情况为 null */
  originalName: string | null;
}

/** 取路径最后一段文件名 */
function baseFileName(hubTargetPath: string): string {
  const segments = hubTargetPath.split('/');
  return segments[segments.length - 1] ?? hubTargetPath;
}

/** 去掉扩展名（无扩展名原样返回） */
function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/**
 * 库内路径 + 来源工具 + 类别 → 可读名
 *
 * - 文件名是 UUID 形态：主标题为「<类别> · <工具> 跨会话记忆」，原名进次要行
 * - 其余：主标题为去扩展名的文件名
 */
export function friendlyAssetName(
  hubTargetPath: string,
  tool: string,
  category: string,
): FriendlyAssetName {
  const fileName = baseFileName(hubTargetPath);
  const categoryLabel = CATEGORY_LABELS[category] ?? category;

  if (UUID_FILENAME.test(fileName)) {
    return {
      title: `${categoryLabel} · ${toolDisplayName(tool)} 跨会话记忆`,
      originalName: fileName,
    };
  }

  return { title: stripExtension(fileName), originalName: null };
}

/**
 * 收纳结果列表 / 弹窗用的组名（对齐高保真原型：普通文件保留扩展名）
 *
 * - UUID 记忆类：主标题用可读名，原始文件名放在 originalName 供次要行/弹窗区分
 * - 其余：主标题直接用文件名（如 profile.md / SKILL.md），不再去扩展名
 */
export function intakeAssetName(
  hubTargetPath: string,
  tool: string,
  category: string,
): FriendlyAssetName {
  const friendly = friendlyAssetName(hubTargetPath, tool, category);
  if (friendly.originalName !== null) return friendly;
  return { title: baseFileName(hubTargetPath), originalName: null };
}
