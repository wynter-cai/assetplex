/**
 * 合并方式调度（refine-intake-v2 T6，spec 02 Scenario 4.2）
 *
 * 界面上只有一个「合并」入口，内部按文件类型自动选最稳的方式：
 * 结构化配置交给规则引擎（保住格式与 key 结构），文本 / Markdown 交给模型起草。
 * 纯函数，便于单测与在预览区如实标注本次实际方式。
 */

export type MergeKind = 'ai' | 'rule';

/** 结构化配置扩展名：这些文件按结构合并，不能让模型改格式 */
const STRUCTURED_EXTENSIONS = ['.json', '.toml', '.yaml', '.yml'];

export function mergePlanFor(category: string, hubTargetPath: string): MergeKind {
  const lower = hubTargetPath.toLowerCase();
  if (STRUCTURED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return 'rule';
  // MCP 配置在各工具里形态不一，统一按结构合并
  if (category === 'mcp') return 'rule';
  return 'ai';
}

/** 预览区 / 结论行的展示标注 */
export function mergeKindLabel(kind: MergeKind): string {
  return kind === 'ai' ? 'AI 合并' : '程序合并';
}
