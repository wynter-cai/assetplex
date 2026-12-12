/**
 * 资产版本管理（redesign-asset-lifecycle T18）
 *
 * 每个资产的整文件快照：`<Hub>/governance/versions/<key>/<version>/{meta.json, content}`，
 * key = Hub 相对路径的 base64url（单段目录名，无分隔符、无穿越）。
 * 应用诊断建议前自动留版（G3）；回退前自动把当前内容存为新版本，回退后可再次回退（I2）。
 * 本模块只做纯逻辑，文件读写由注入的 AssetVersionFs 完成（测试用内存实现，Node 实现在 server 层）。
 *
 * spec: 设计文档/changes/redesign-asset-lifecycle/specs/asset-lifecycle.spec.md G3 / I2
 */

import type { AssetVersion, AssetVersionOrigin } from './types.js';

/** 默认保留版本数（每资产独立计数） */
export const ASSET_VERSION_RETAIN = 10;

/** 版本号上限：防止损坏目录名把版本号推到不可控范围 */
const MAX_VERSION = 1_000_000;

const ORIGINS: readonly AssetVersionOrigin[] = ['diagnosis-apply', 'restore', 'manual', 'import'];

/** 版本存储的文件系统抽象：路径相对版本根目录，统一用 `/` 分隔 */
export interface AssetVersionFs {
  readText(path: string): string | null;
  writeText(path: string, content: string): void;
  /** 列出某相对路径下的直接子目录名；目录不存在返回空数组 */
  listDirs(path: string): string[];
  removeDir(path: string): void;
}

/** 版本号非法（0 / 负数 / 小数 / 非数字） */
export class InvalidAssetVersionError extends Error {
  constructor(raw: unknown) {
    super(`非法版本号：${String(raw)}`);
    this.name = 'InvalidAssetVersionError';
  }
}

/** 要回退的版本不存在（可能已被保留策略清理） */
export class AssetVersionNotFoundError extends Error {
  constructor(version: number, hubRelativePath: string) {
    super(`版本不存在或已被清理：v${version}（${hubRelativePath}）`);
    this.name = 'AssetVersionNotFoundError';
  }
}

/** 回退前置条件不满足：当前文件读不到，无法先留当前版 */
export class AssetCurrentMissingError extends Error {
  constructor(hubRelativePath: string) {
    super(`当前文件不可读，回退中止：${hubRelativePath}`);
    this.name = 'AssetCurrentMissingError';
  }
}

export interface SnapshotAssetVersionInput {
  hubRelativePath: string;
  content: string;
  origin: AssetVersionOrigin;
  summary: string;
  now: string;
  /** 保留上限；缺省 ASSET_VERSION_RETAIN */
  retain?: number;
  /** 回退来源版本号（仅 restore 来源传入） */
  restoredFrom?: number;
}

interface RawMeta {
  version: number;
  createdAt: string;
  origin: AssetVersionOrigin;
  summary: string;
  restoredFrom?: number;
  chars: number;
}

/** 资产路径编码为单段目录名：base64url 无分隔符，杜绝穿越与同名前缀碰撞 */
export function encodeAssetVersionKey(hubRelativePath: string): string {
  if (hubRelativePath === '') throw new Error('资产路径不能为空');
  return Buffer.from(hubRelativePath, 'utf-8').toString('base64url');
}

function assertVersionNumber(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_VERSION) {
    throw new InvalidAssetVersionError(value);
  }
}

function parseMeta(text: string | null, expectedVersion: number): RawMeta | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (p['version'] !== expectedVersion) return null;
  if (typeof p['createdAt'] !== 'string' || p['createdAt'] === '') return null;
  if (typeof p['summary'] !== 'string' || p['summary'] === '') return null;
  if (typeof p['chars'] !== 'number' || !Number.isFinite(p['chars'])) return null;
  if (!(ORIGINS as readonly string[]).includes(String(p['origin']))) return null;
  return raw as RawMeta;
}

function metaPath(key: string, version: number): string {
  return `${key}/${version}/meta.json`;
}

function contentPath(key: string, version: number): string {
  return `${key}/${version}/content`;
}

function toVersion(meta: RawMeta): AssetVersion {
  return {
    version: meta.version,
    createdAt: meta.createdAt,
    origin: meta.origin,
    summary: meta.summary,
    chars: meta.chars,
    ...(meta.restoredFrom === undefined ? {} : { restoredFrom: meta.restoredFrom }),
  };
}

/** 已落盘的合法版本，按版本号倒序（最新在前）；目录名不合法的条目直接忽略 */
export function listAssetVersions(fs: AssetVersionFs, hubRelativePath: string): AssetVersion[] {
  const key = encodeAssetVersionKey(hubRelativePath);
  const versions: AssetVersion[] = [];
  for (const dir of fs.listDirs(key)) {
    if (!/^\d+$/.test(dir)) continue;
    const version = Number(dir);
    if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) continue;
    const meta = parseMeta(fs.readText(metaPath(key, version)), version);
    if (meta !== null) versions.push(toVersion(meta));
  }
  return versions.sort((a, b) => b.version - a.version);
}

/** 读取指定版本的正文；版本不存在或 meta 损坏返回 null */
export function readAssetVersion(
  fs: AssetVersionFs,
  hubRelativePath: string,
  version: number,
): { version: AssetVersion; content: string } | null {
  assertVersionNumber(version);
  const key = encodeAssetVersionKey(hubRelativePath);
  const meta = parseMeta(fs.readText(metaPath(key, version)), version);
  if (meta === null) return null;
  const content = fs.readText(contentPath(key, version));
  if (content === null) return null;
  return { version: toVersion(meta), content };
}

/**
 * 追加一个整文件快照（号 = 该资产当前最大版本号 + 1），随后按保留上限清理最旧版本。
 * 先写正文再写 meta：meta 是版本存在的判据，避免出现「有 meta 没正文」的半份版本。
 */
export function snapshotAssetVersion(fs: AssetVersionFs, input: SnapshotAssetVersionInput): AssetVersion {
  const key = encodeAssetVersionKey(input.hubRelativePath);
  const existing = listAssetVersions(fs, input.hubRelativePath);
  const next = (existing[0]?.version ?? 0) + 1;
  const meta: RawMeta = {
    version: next,
    createdAt: input.now,
    origin: input.origin,
    summary: input.summary,
    chars: input.content.length,
    ...(input.restoredFrom === undefined ? {} : { restoredFrom: input.restoredFrom }),
  };
  fs.writeText(contentPath(key, next), input.content);
  fs.writeText(metaPath(key, next), JSON.stringify(meta, null, 2));

  const saved = toVersion(meta);
  const retain = input.retain ?? ASSET_VERSION_RETAIN;
  if (retain > 0) {
    for (const item of [saved, ...existing].slice(retain)) {
      fs.removeDir(`${key}/${item.version}`);
    }
  }
  return saved;
}

export interface RestoreAssetVersionPorts {
  /** 读资产当前内容（回退前要把它先存为新版本）；null = 当前文件不可读 */
  readCurrent(): string | null;
  /** 把所选版本内容写回资产（与写库同一通道） */
  write(content: string): void;
}

export interface RestoreAssetVersionInput {
  hubRelativePath: string;
  /** 要回退到的版本号 */
  version: number;
  now: string;
  /** 保留上限；缺省 ASSET_VERSION_RETAIN */
  retain?: number;
}

export interface RestoreAssetVersionResult {
  restored: true;
  /** 回退前为当前内容自动留的版本 */
  saved: AssetVersion;
  restoredFrom: number;
  content: string;
}

/**
 * 回退到指定版本（I2）：当前内容先被存为一个新版本（origin=restore），再写入所选版本。
 * 顺序即规格——先留版后写入；目标版本不存在或当前不可读都不写库、不留版。
 * 回退本身也是一次快照，因此回退后可再次回退到操作前的状态。
 */
export function restoreAssetVersion(
  fs: AssetVersionFs,
  input: RestoreAssetVersionInput,
  ports: RestoreAssetVersionPorts,
): RestoreAssetVersionResult {
  assertVersionNumber(input.version);
  const target = readAssetVersion(fs, input.hubRelativePath, input.version);
  if (target === null) throw new AssetVersionNotFoundError(input.version, input.hubRelativePath);
  const current = ports.readCurrent();
  if (current === null) throw new AssetCurrentMissingError(input.hubRelativePath);

  const saved = snapshotAssetVersion(fs, {
    hubRelativePath: input.hubRelativePath,
    content: current,
    origin: 'restore',
    summary: `回退自 v${input.version} 前自动留版`,
    now: input.now,
    ...(input.retain === undefined ? {} : { retain: input.retain }),
    restoredFrom: input.version,
  });
  ports.write(target.content);
  return { restored: true, saved, restoredFrom: input.version, content: target.content };
}
