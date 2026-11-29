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

function profile(overrides: Partial<ToolLayerProfile> = {}): ToolLayerProfile {
  return {
    identity: SUPPORTED,
    memory: UNKNOWN,
    catalog: SUPPORTED,
    tools: SUPPORTED,
    body: SUPPORTED,
    deep: SUPPORTED,
    ...overrides,
  };
}

/** 当前内置适配器静态画像；键以 registerBuiltinAdapters() 为准。 */
export const BUILTIN_TOOL_LAYER_PROFILES: Readonly<Record<string, ToolLayerProfile>> = {
  'trae-cn': profile({ memory: SUPPORTED }),
  'claude-code': profile(),
  codex: profile(),
  workbuddy: profile({ memory: SUPPORTED }),
  qoder: profile({ tools: UNKNOWN }),
};

function unknownProfile(): ToolLayerProfile {
  return {
    identity: { ...UNKNOWN },
    memory: { ...UNKNOWN },
    catalog: { ...UNKNOWN },
    tools: { ...UNKNOWN },
    body: { ...UNKNOWN },
    deep: { ...UNKNOWN },
  };
}

/** 返回独立副本，避免调用方修改静态声明。 */
export function getToolLayerProfile(toolId: string): ToolLayerProfile {
  const declared = BUILTIN_TOOL_LAYER_PROFILES[toolId];
  const source = declared ?? unknownProfile();
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, { ...value }]),
  ) as ToolLayerProfile;
}
