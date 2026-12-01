/**
 * 记忆抽取预览（redesign-asset-lifecycle T20）
 *
 * spec: asset-lifecycle.spec.md Scenario H3 — 把一条记忆分发到另一工具前，
 * 展示抽取后的规范化内容、目标格式与将写入的绝对路径；明确标注「预览，不写入」；
 * 目标工具不支持记忆时给出具体原因并禁用选择。
 *
 * 边界：
 * - 目标路径完全复用现有分发链路（adapter.resolveHubItems 的 memory 映射），
 *   不自建路径规则、不重写写库逻辑；真正落盘仍由既有分发链路执行；
 * - 本模块只读：不写 Hub、不写任何工具目录。
 */

import { join } from 'node:path';
import type { HubConfig } from './config.js';
import { HubConfigSchema } from './config.js';
import type { ToolAdapter } from './adapters/base.js';
import { getAllAdapters } from './adapters/registry.js';
import type { HubItem, SyncStrategy } from './types.js';
import { readHubFile } from './hub-files.js';
import { getHubRoot } from '../utils/paths.js';

/** 预览固定标注：一期只预览，不写入（H3） */
export const MEMORY_EXTRACT_MARKER = '预览，不写入' as const;

/** 记忆抽取预览请求 */
export interface MemoryExtractRequest {
  /** Hub 内记忆资产相对路径（posix），如 'memory/notes.md' */
  readonly hubRelativePath: string;
  /** 目标工具名（hub.toml tools.<name>，与适配器 name 一致） */
  readonly tool: string;
}

/** 记忆抽取预览结果 */
export interface MemoryExtractPreview {
  readonly tool: string;
  readonly hubRelativePath: string;
  /** false 时 UI 必须禁用该目标的选择，reason 给出具体原因 */
  readonly supported: boolean;
  /** 不可用的具体原因（supported=false 时必有） */
  readonly reason?: string;
  /** 将写入的目标绝对路径（来自分发链路映射） */
  readonly targetPath?: string;
  /** 目标格式说明 */
  readonly targetFormat?: string;
  /** 分发策略（来自分发链路映射） */
  readonly strategy?: SyncStrategy;
  /** 抽取规范化后的预览文本，即确认后将要写入的内容 */
  readonly previewText?: string;
  /** 固定标注「预览，不写入」 */
  readonly marker: typeof MEMORY_EXTRACT_MARKER;
}

/** 可注入依赖（测试注入假适配器与配置） */
export interface MemoryExtractOptions {
  readonly hubConfig?: HubConfig;
  readonly adapters?: readonly ToolAdapter[];
}

/**
 * 生成一条记忆分发到目标工具的抽取预览。纯只读，不做任何写入。
 */
export function extractMemoryPreview(
  request: MemoryExtractRequest,
  options: MemoryExtractOptions = {},
): MemoryExtractPreview {
  const { hubRelativePath, tool } = request;
  const adapters = options.adapters ?? getAllAdapters();
  const hubConfig = options.hubConfig ?? HubConfigSchema.parse({});

  const adapter = adapters.find((candidate) => candidate.name === tool);
  if (!adapter) {
    return unsupported(tool, hubRelativePath, `未找到工具 ${tool} 的适配器，无法生成分发预览`);
  }

  const memoryMapping = adapter
    .resolveHubItems(hubConfig, getHubRoot())
    .find((entry) => entry.item.type === 'memory');
  if (!memoryMapping) {
    return unsupported(
      tool,
      hubRelativePath,
      `${adapter.displayName} 的分发链路未声明记忆（memory）目标映射，无法预览写入路径`,
    );
  }

  const source = readHubFile(hubRelativePath);
  if (!source) {
    return unsupported(tool, hubRelativePath, `Hub 记忆源不存在: ${hubRelativePath}`);
  }

  const targetPath = resolveMemoryTargetPath(memoryMapping, hubRelativePath);
  if (!targetPath) {
    return unsupported(tool, hubRelativePath, `记忆映射与源路径不匹配: ${hubRelativePath}`);
  }

  return {
    tool,
    hubRelativePath,
    supported: true,
    targetPath,
    targetFormat: targetFormatOf(hubRelativePath),
    strategy: memoryMapping.target.strategy,
    previewText: normalizeMemoryContent(source.content),
    marker: MEMORY_EXTRACT_MARKER,
  };
}

/** 不可用结果：只带原因，不带路径与内容 */
function unsupported(tool: string, hubRelativePath: string, reason: string): MemoryExtractPreview {
  return {
    tool,
    hubRelativePath,
    supported: false,
    reason,
    marker: MEMORY_EXTRACT_MARKER,
  };
}

/**
 * 由分发链路映射推导单文件目标路径：
 * 目录映射（如 Hub memory/ → 工具 memory/）按 Hub 内相对路径拼接子文件；
 * 文件映射仅在源路径与映射项完全一致时直接使用目标路径。
 */
function resolveMemoryTargetPath(
  mapping: { item: Pick<HubItem, 'relativePath'>; target: { targetPath: string; isDirectory: boolean } },
  hubRelativePath: string,
): string | undefined {
  const { item, target } = mapping;
  if (target.isDirectory) {
    const prefix = `${item.relativePath.replace(/\/+$/, '')}/`;
    if (!hubRelativePath.startsWith(prefix)) return undefined;
    const relativeWithin = hubRelativePath.slice(prefix.length);
    return join(target.targetPath, ...relativeWithin.split('/'));
  }
  return item.relativePath === hubRelativePath ? target.targetPath : undefined;
}

/** 规范化：去 BOM、CRLF/CR 归一 LF、去行尾空白、收敛尾部为单个换行 */
function normalizeMemoryContent(raw: string): string {
  let text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  text = text.replace(/\r\n?/g, '\n');
  text = text.replace(/[ \t]+$/gm, '');
  text = text.replace(/\n+$/, '');
  return text === '' ? '' : `${text}\n`;
}

/** 目标格式说明：与 Hub 源文件扩展名一致（记忆分发不转换格式） */
function targetFormatOf(hubRelativePath: string): string {
  if (hubRelativePath.endsWith('.md')) return 'markdown';
  if (hubRelativePath.endsWith('.json')) return 'json';
  return 'text';
}
