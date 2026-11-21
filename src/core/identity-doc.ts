/**
 * 身份主档案解析（redesign-identity-workbench T3）
 *
 * 一期主档案固定为 `identity/profile.md`；同目录其余文件只作为「补充来源」说明，
 * 不参与默认诊断。文件读取由调用方注入（读不到用 null），坏编码只影响该条，不抛错。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/specs/identity-workbench.spec.md Scenario 1.3 / 1.4
 */

import { isBackupOrTempFile } from './hub-files.js';
import type { IdentityDoc, IdentitySupplement } from './types.js';

/** 主档案 Hub 相对路径（一期唯一真相） */
export const MAIN_PROFILE_PATH = 'identity/profile.md';

/** 主档案候选：数组首项即主档案，其余为补充来源 */
export interface IdentitySourceFile {
  hubPath: string;
  /** null = 读取失败 / 编码不可用；该条按不可读处理 */
  content: string | null;
  modifiedAt: string;
  sourceTool?: string;
  importedAt?: string;
}

export interface BuildIdentityDocOptions {
  /** 当前版本号；由版本存储提供，缺省 0（无版本记录） */
  currentVersion?: number;
}

/** 行数：末尾换行不多算一行，CRLF 与 LF 口径一致 */
export function countLines(content: string): number {
  if (content === '') return 0;
  const normalized = content.replace(/\r\n/g, '\n');
  return normalized.endsWith('\n') ? normalized.split('\n').length - 1 : normalized.split('\n').length;
}

function fileNameOf(hubPath: string): string {
  const parts = hubPath.split('/');
  const file = parts[parts.length - 1] ?? hubPath;
  return file.replace(/\.[^.]+$/, '');
}

/** 展示名：首个一级标题优先，缺失时退回文件名 */
export function identityDisplayName(hubPath: string, content: string): string {
  const match = /^#\s+(.+?)\s*$/m.exec(content);
  if (match !== null && match[1] !== undefined && match[1].trim() !== '') return match[1].trim();
  return fileNameOf(hubPath);
}

function isCandidate(file: IdentitySourceFile): boolean {
  if (!file.hubPath.startsWith('identity/')) return false;
  const name = file.hubPath.split('/').pop() ?? '';
  return !isBackupOrTempFile(name);
}

function toSupplement(file: IdentitySourceFile): IdentitySupplement | null {
  if (file.content === null) return null;
  return {
    hubPath: file.hubPath,
    sourceTool: file.sourceTool ?? 'unknown',
    importedAt: file.importedAt ?? file.modifiedAt,
    chars: file.content.length,
  };
}

/** 由 identity 目录下的文件清单组装主档案视图；主档案缺失或不可读返回 null */
export function buildIdentityDoc(
  files: IdentitySourceFile[],
  options: BuildIdentityDocOptions = {},
): IdentityDoc | null {
  const candidates = files.filter(isCandidate);
  const main = candidates.find((file) => file.hubPath === MAIN_PROFILE_PATH);
  if (main === undefined || main.content === null) return null;

  const supplements = candidates
    .filter((file) => file.hubPath !== MAIN_PROFILE_PATH)
    .map(toSupplement)
    .filter((item): item is IdentitySupplement => item !== null)
    .sort((a, b) => a.hubPath.localeCompare(b.hubPath));

  return {
    hubPath: main.hubPath,
    name: identityDisplayName(main.hubPath, main.content),
    content: main.content,
    lines: countLines(main.content),
    chars: main.content.length,
    lastModifiedAt: main.modifiedAt,
    currentVersion: options.currentVersion ?? 0,
    supplements,
  };
}
