/**
 * 身份版本存储（redesign-identity-workbench T2）
 *
 * append-only：任何保存都生成新版本号，回退也生成新版本，不覆盖也不删除历史。
 * 目录形态 `<Hub>/.identity-versions/<version>/{meta.json, content.md}`，与 `.doctor-backup` 分账。
 * 本模块只做纯逻辑，文件读写由注入的 VersionFs 完成（测试用内存实现）。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/specs/identity-workbench.spec.md Scenario 5.3 / 5.4
 */

import type { IdentityVersion, IdentityVersionOrigin } from './types.js';

/** 默认保留版本数；当前版本永远保留 */
export const DEFAULT_VERSION_RETAIN = 20;

/** 版本号上限：防止损坏目录名把版本号推到不可控范围 */
const MAX_VERSION = 1_000_000;

const ORIGINS: readonly IdentityVersionOrigin[] = ['manual', 'diagnosis-apply', 'restore', 'import'];

/** 版本存储的文件系统抽象：路径相对版本根目录，统一用 `/` 分隔 */
export interface VersionFs {
  readText(path: string): string | null;
  writeText(path: string, content: string): void;
  listDirs(): string[];
  removeDir(path: string): void;
}

/** 版本号非法（0 / 负数 / 小数 / 非数字） */
export class InvalidVersionError extends Error {
  constructor(raw: unknown) {
    super(`非法版本号：${String(raw)}`);
    this.name = 'InvalidVersionError';
  }
}

export interface SaveIdentityVersionInput {
  content: string;
  origin: IdentityVersionOrigin;
  summary: string;
  reportId?: string;
  restoredFrom?: number;
  now: string;
  /** 保留上限；缺省 DEFAULT_VERSION_RETAIN */
  retain?: number;
}

interface RawMeta {
  version: number;
  createdAt: string;
  origin: IdentityVersionOrigin;
  summary: string;
  reportId?: string;
  restoredFrom?: number;
  chars: number;
}

function assertVersionNumber(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_VERSION) {
    throw new InvalidVersionError(value);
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

function metaPath(version: number): string {
  return `${version}/meta.json`;
}

function contentPath(version: number): string {
  return `${version}/content.md`;
}

function toVersion(meta: RawMeta): IdentityVersion {
  return {
    version: meta.version,
    createdAt: meta.createdAt,
    origin: meta.origin,
    summary: meta.summary,
    chars: meta.chars,
    ...(meta.reportId === undefined ? {} : { reportId: meta.reportId }),
    ...(meta.restoredFrom === undefined ? {} : { restoredFrom: meta.restoredFrom }),
  };
}

/** 已落盘的合法版本，按版本号倒序（最新在前）；目录名不合法的条目直接忽略 */
export function listIdentityVersions(fs: VersionFs): IdentityVersion[] {
  const versions: IdentityVersion[] = [];
  for (const dir of fs.listDirs()) {
    if (!/^\d+$/.test(dir)) continue;
    const version = Number(dir);
    if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) continue;
    const meta = parseMeta(fs.readText(metaPath(version)), version);
    if (meta !== null) versions.push(toVersion(meta));
  }
  return versions.sort((a, b) => b.version - a.version);
}

/** 读取指定版本的正文；版本不存在或 meta 损坏返回 null */
export function readIdentityVersion(
  fs: VersionFs,
  version: number,
): { version: IdentityVersion; content: string } | null {
  assertVersionNumber(version);
  const meta = parseMeta(fs.readText(metaPath(version)), version);
  if (meta === null) return null;
  const content = fs.readText(contentPath(version));
  if (content === null) return null;
  return { version: toVersion(meta), content };
}

/** 追加一个新版本（号 = 当前最大 + 1），随后按保留上限清理最旧版本 */
export function saveIdentityVersion(fs: VersionFs, input: SaveIdentityVersionInput): IdentityVersion {
  const existing = listIdentityVersions(fs);
  const next = (existing[0]?.version ?? 0) + 1;
  const meta: RawMeta = {
    version: next,
    createdAt: input.now,
    origin: input.origin,
    summary: input.summary,
    chars: input.content.length,
    ...(input.reportId === undefined ? {} : { reportId: input.reportId }),
    ...(input.restoredFrom === undefined ? {} : { restoredFrom: input.restoredFrom }),
  };
  // 先写正文再写 meta：meta 是版本存在的判据，避免出现「有 meta 没正文」的半份版本
  fs.writeText(contentPath(next), input.content);
  fs.writeText(metaPath(next), JSON.stringify(meta, null, 2));

  const saved = toVersion(meta);
  const retain = input.retain ?? DEFAULT_VERSION_RETAIN;
  if (retain > 0) {
    for (const item of [saved, ...existing].slice(retain)) {
      fs.removeDir(String(item.version));
    }
  }
  return saved;
}

/** 删除指定版本（undo 用）；合法但不存在返回 false */
export function removeIdentityVersion(fs: VersionFs, version: number): boolean {
  assertVersionNumber(version);
  if (readIdentityVersion(fs, version) === null) return false;
  fs.removeDir(String(version));
  return true;
}
