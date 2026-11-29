/**
 * 六层装配视图聚合（redesign-asset-lifecycle T7）
 *
 * 纯函数：只消费资产清单、分发索引与工具画像，不扫描文件系统、不调用 LLM。
 * 估算不到一律 null；工具视图只接受分发状态为 synced 的条目。
 */

import { estimateTokens, readDocument } from './diagnosis-evidence.js';
import type { LayerSupport, ToolLayerProfile } from './assembly-profile.js';

export type { LayerSupport } from './assembly-profile.js';

export type AssemblyLayerKey = 'identity' | 'memory' | 'catalog' | 'tools' | 'body' | 'deep';
export type LayerMode = 'always' | 'on-demand';

export interface AssemblyItem {
  id: string;
  name: string;
  category: string;
  path?: string;
  tokens: number | null;
}

export interface AssemblyLayer {
  key: AssemblyLayerKey;
  label: string;
  mode: LayerMode;
  support: LayerSupport;
  reason?: string;
  count: number;
  tokens: number | null;
  items: AssemblyItem[];
}

export interface AssemblyResponse {
  tool: { id: string; name: string };
  layers: AssemblyLayer[];
  totalAlwaysTokens: number;
  incompleteLayers: AssemblyLayerKey[];
}

export interface AssemblyResource {
  id: string;
  name: string;
  path?: string;
  content?: string | null;
}

export interface AssemblyAsset {
  id: string;
  name: string;
  category: string;
  path?: string;
  content?: string | null;
  description?: string | null;
  memoryKind?: 'file' | 'cloud';
  resources?: AssemblyResource[];
}

export interface AssemblyDistribution {
  toolId: string;
  status: string;
  targetPath?: string;
}

export interface BuildAssemblyViewInput {
  tool: { id: string; name: string };
  assets: readonly AssemblyAsset[];
  profile: ToolLayerProfile;
  distributions?: Readonly<Record<string, readonly AssemblyDistribution[]>>;
}

interface LayerDefinition {
  key: AssemblyLayerKey;
  label: string;
  mode: LayerMode;
}

export const ASSEMBLY_LAYER_DEFINITIONS: readonly LayerDefinition[] = [
  { key: 'identity', label: '身份', mode: 'always' },
  { key: 'memory', label: '记忆', mode: 'always' },
  { key: 'catalog', label: '能力目录', mode: 'always' },
  { key: 'tools', label: '工具目录', mode: 'always' },
  { key: 'body', label: '按需正文', mode: 'on-demand' },
  { key: 'deep', label: '深度资源', mode: 'on-demand' },
];

function bodyTokens(content: string | null | undefined): number | null {
  return content === null || content === undefined ? null : estimateTokens(readDocument(content).body);
}

function textTokens(content: string | null | undefined): number | null {
  return content === null || content === undefined ? null : estimateTokens(content);
}

function baseItem(asset: AssemblyAsset, tokens: number | null, path = asset.path): AssemblyItem {
  return {
    id: asset.id,
    name: asset.name,
    category: asset.category,
    ...(path === undefined ? {} : { path }),
    tokens,
  };
}

function descriptionOf(asset: AssemblyAsset): string | null {
  if (asset.description !== undefined && asset.description !== null) return asset.description;
  if (asset.content === null || asset.content === undefined) return null;
  return readDocument(asset.content).frontmatter.fields.description ?? '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mcpItems(asset: AssemblyAsset, path: string | undefined): AssemblyItem[] {
  if (asset.content === null || asset.content === undefined) return [baseItem(asset, null, path)];
  let parsed: unknown;
  try {
    parsed = JSON.parse(asset.content);
  } catch {
    return [baseItem(asset, null, path)];
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) return [baseItem(asset, null, path)];
  return Object.entries(parsed.mcpServers).map(([name, config]) => {
    const description = isRecord(config) && typeof config.description === 'string' ? config.description : '';
    return {
      id: `${asset.id}#${name}`,
      name,
      category: 'mcp',
      ...(path === undefined ? {} : { path }),
      tokens: estimateTokens(`${name}\n${description}`),
    };
  });
}

function sumTokens(items: readonly AssemblyItem[]): number | null {
  if (items.some((item) => item.tokens === null)) return null;
  return items.reduce((sum, item) => sum + (item.tokens ?? 0), 0);
}

function loadedAssets(input: BuildAssemblyViewInput): AssemblyAsset[] {
  if (input.tool.id === 'vault') return [...input.assets];
  const distributions = input.distributions ?? {};
  return input.assets.filter((asset) =>
    distributions[asset.id]?.some(
      (entry) => entry.toolId === input.tool.id && entry.status === 'synced',
    ) ?? false,
  );
}

function targetPath(input: BuildAssemblyViewInput, assetId: string): string | undefined {
  if (input.tool.id === 'vault') return undefined;
  return input.distributions?.[assetId]?.find(
    (entry) => entry.toolId === input.tool.id && entry.status === 'synced',
  )?.targetPath;
}

function resourcePath(
  input: BuildAssemblyViewInput,
  asset: AssemblyAsset,
  resource: AssemblyResource,
): string | undefined {
  if (input.tool.id === 'vault') return resource.path;
  const target = targetPath(input, asset.id);
  const separatorIndex = asset.id.lastIndexOf('/');
  const skillDirectory = separatorIndex === -1 ? '' : asset.id.slice(0, separatorIndex);
  const prefix = [asset.id, skillDirectory].find((candidate) =>
    candidate !== '' && resource.id.startsWith(`${candidate}/`),
  );
  if (target === undefined || prefix === undefined) return undefined;

  const relativePath = resource.id.slice(prefix.length + 1);
  // 索引不携带 isDirectory；技能入口统一为 SKILL.md，其余 targetPath 视为技能目录。
  const base = /(?:^|[\\/])SKILL\.md$/i.test(target) ? target.slice(0, -'SKILL.md'.length) : target;
  const separator = /[\\/]$/.test(base) ? '' : '/';
  return `${base}${separator}${relativePath}`;
}

function layerItems(key: AssemblyLayerKey, input: BuildAssemblyViewInput, assets: readonly AssemblyAsset[]): AssemblyItem[] {
  if (key === 'identity') {
    return assets.filter((asset) => asset.category === 'identity')
      .map((asset) => baseItem(asset, bodyTokens(asset.content), targetPath(input, asset.id)));
  }
  if (key === 'memory') {
    return assets.filter((asset) => asset.category === 'memory').map((asset) =>
      baseItem(
        asset,
        asset.memoryKind === 'cloud' ? null : bodyTokens(asset.content),
        targetPath(input, asset.id),
      ),
    );
  }
  if (key === 'catalog') {
    return assets.filter((asset) => asset.category === 'skill').map((asset) => {
      const description = descriptionOf(asset);
      return baseItem(
        asset,
        description === null ? null : estimateTokens(`${asset.name}\n${description}`),
        targetPath(input, asset.id),
      );
    });
  }
  if (key === 'tools') {
    return assets.filter((asset) => asset.category === 'mcp')
      .flatMap((asset) => mcpItems(asset, targetPath(input, asset.id)));
  }
  if (key === 'body') {
    return assets.filter((asset) => asset.category === 'skill' || asset.category === 'rule')
      .map((asset) => baseItem(asset, bodyTokens(asset.content), targetPath(input, asset.id)));
  }
  return assets.filter((asset) => asset.category === 'skill').flatMap((asset) =>
    (asset.resources ?? []).map((resource) => {
      const path = resourcePath(input, asset, resource);
      return {
        id: resource.id,
        name: resource.name,
        category: 'skill-resource',
        ...(path === undefined ? {} : { path }),
        tokens: textTokens(resource.content),
      };
    }),
  );
}

function cloudMemoryReason(assets: readonly AssemblyAsset[]): string | undefined {
  return assets.some((asset) => asset.category === 'memory' && asset.memoryKind === 'cloud')
    ? '包含云端记忆，本机不可读取，未计入 token'
    : undefined;
}

function makeLayer(
  definition: LayerDefinition,
  input: BuildAssemblyViewInput,
  assets: readonly AssemblyAsset[],
): AssemblyLayer {
  const declaration = input.profile[definition.key];
  if (declaration.support !== 'supported') {
    return {
      ...definition,
      support: declaration.support,
      ...(declaration.reason === undefined
        ? { reason: '该工具未提供此层信息' }
        : { reason: declaration.reason }),
      count: 0,
      tokens: null,
      items: [],
    };
  }
  const items = layerItems(definition.key, input, assets);
  const reason = definition.key === 'memory' ? cloudMemoryReason(assets) : undefined;
  return {
    ...definition,
    support: 'supported',
    ...(reason === undefined ? {} : { reason }),
    count: items.length,
    tokens: sumTokens(items),
    items,
  };
}

/** 聚合固定六层；前四层为常驻预算，后两层不参与合计。 */
export function buildAssemblyView(input: BuildAssemblyViewInput): AssemblyResponse {
  const assets = loadedAssets(input);
  const layers = ASSEMBLY_LAYER_DEFINITIONS.map((definition) => makeLayer(definition, input, assets));
  const incompleteLayers: AssemblyLayerKey[] = [];
  let totalAlwaysTokens = 0;
  for (const layer of layers.slice(0, 4)) {
    if (layer.tokens === null) incompleteLayers.push(layer.key);
    else totalAlwaysTokens += layer.tokens;
  }
  return {
    tool: input.tool,
    layers,
    totalAlwaysTokens,
    incompleteLayers,
  };
}
