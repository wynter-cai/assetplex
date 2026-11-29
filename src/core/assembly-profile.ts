/**
 * 工具装载画像（redesign-asset-lifecycle T8）
 *
 * 只根据适配器中已有实现或明确机制声明 supported；没有证据的一律 unknown。
 * 画像不读取资产箱，也不根据 resolveHubItems 的缺失结果反推 unsupported。
 */

import type { AssemblyLayerKey } from './assembly-view.js';

export type LayerSupport = 'supported' | 'unsupported' | 'unknown';

export interface LayerProfile {
  support: LayerSupport;
  reason?: string;
}

export type ToolLayerProfile = Record<AssemblyLayerKey, LayerProfile>;

const UNKNOWN: LayerProfile = { support: 'unknown', reason: '该工具未提供此层信息' };
const SUPPORTED: LayerProfile = { support: 'supported' };

/** 未声明的层一律 unknown；覆盖值必须来自适配器中的明确机制。 */
export function profile(overrides: Partial<ToolLayerProfile> = {}): ToolLayerProfile {
  return {
    identity: UNKNOWN,
    memory: UNKNOWN,
    catalog: UNKNOWN,
    tools: UNKNOWN,
    body: UNKNOWN,
    deep: UNKNOWN,
    ...overrides,
  };
}

/**
 * 当前内置适配器静态画像；键以 registerBuiltinAdapters() 为准。
 * 证据行号对应 adapters/ 下实现；技能目录经 base.ts:191-208 递归链接或复制，因此深度资源随目录分发。
 */
export const BUILTIN_TOOL_LAYER_PROFILES: Readonly<Record<string, ToolLayerProfile>> = {
  'trae-cn': profile({
    identity: SUPPORTED, // trae-cn.ts:98-110，identity/profile.md → memory/user_profile.md
    memory: SUPPORTED, // trae-cn.ts:225-240，明确扫描 memory/ 为跨会话文件记忆
    catalog: SUPPORTED, // trae-cn.ts:112-124，skills/ 目录映射
    tools: SUPPORTED, // trae-cn.ts:138-149，mcp.sources.json → mcp.json
    body: SUPPORTED, // trae-cn.ts:112-137，skills/ 与 rules/ 目录映射
    deep: SUPPORTED, // trae-cn.ts:112-124，skills/ 整目录映射保留 references/scripts/assets
  }),
  'claude-code': profile({
    identity: SUPPORTED, // claude-code.ts:138-153、281-291，CLAUDE.md native-import 聚合身份
    memory: UNKNOWN, // claude-code.ts:134-221、336-372，未声明本地记忆文件或目录
    catalog: SUPPORTED, // claude-code.ts:155-167，skills/ 目录映射
    tools: SUPPORTED, // claude-code.ts:207-219，mcp.sources.json → .claude.json
    body: SUPPORTED, // claude-code.ts:155-180，skills/ 与 rules/ 目录映射
    deep: SUPPORTED, // claude-code.ts:155-167，skills/ 整目录映射保留深度资源
  }),
  codex: profile({
    identity: SUPPORTED, // codex.ts:119-132、214-238，AGENTS.md 聚合身份
    memory: UNKNOWN, // codex.ts:116-160、295-323，未声明本地记忆文件或目录
    catalog: SUPPORTED, // codex.ts:133-145，skills/ 目录映射
    tools: SUPPORTED, // codex.ts:147-158、243-247，MCP JSON → config.toml
    body: SUPPORTED, // codex.ts:31-52、119-145，AGENTS.md 聚合规则且映射 skills/
    deep: SUPPORTED, // codex.ts:133-145，skills/ 整目录映射保留深度资源
  }),
  workbuddy: profile({
    identity: SUPPORTED, // workbuddy.ts:106-119，identity/profile.md → IDENTITY.md
    memory: SUPPORTED, // workbuddy.ts:120-132、308-309，memory/ 目录映射与扫描
    catalog: SUPPORTED, // workbuddy.ts:146-158，skills/ 目录映射
    tools: SUPPORTED, // workbuddy.ts:159-172、234-250，MCP JSON 写入 .mcp.json
    body: SUPPORTED, // workbuddy.ts:133-158，rules/ 与 skills/ 目录映射
    deep: SUPPORTED, // workbuddy.ts:146-158，skills/ 整目录映射保留深度资源
  }),
  qoder: profile({
    identity: SUPPORTED, // qoder.ts:153-166、235-256，项目 AGENTS.md 聚合身份
    memory: UNKNOWN, // qoder.ts:107-170、284-330，未声明记忆文件或目录
    catalog: SUPPORTED, // qoder.ts:138-151，.qoder/skills 目录映射
    tools: UNKNOWN, // qoder.ts:63、107-170，mcp.json 仅用于安装检测，未声明 MCP 分发映射
    body: SUPPORTED, // qoder.ts:32-49、123-151，AGENTS.md 聚合规则且映射 skills/
    deep: SUPPORTED, // qoder.ts:138-151、217-225，.qoder/skills 整目录链接或递归复制
  }),
};

function unknownProfile(): ToolLayerProfile {
  return profile();
}

/** 返回独立副本，避免调用方修改静态声明。 */
export function getToolLayerProfile(toolId: string): ToolLayerProfile {
  const declared = BUILTIN_TOOL_LAYER_PROFILES[toolId];
  const source = declared ?? unknownProfile();
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, { ...value }]),
  ) as ToolLayerProfile;
}
