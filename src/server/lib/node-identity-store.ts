/**
 * 身份工作台的 Node 文件实现（redesign-identity-workbench T5）
 *
 * - nodeIdentitySource：列出 Hub/identity 下的文件与正文（读不到用 null，不抛错）
 * - nodeIdentityVersionFs：<Hub>/.identity-versions 的读写（路径必须落在版本根内）
 * - nodeIdentityProfile：主档案 profile.md 的读写
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { getHubRoot } from '../../utils/paths.js';
import { ensureDir, safeRemove } from '../../utils/fs.js';
import { listHubFiles, readHubFile, writeHubFile } from '../../core/hub-files.js';
import { MAIN_PROFILE_PATH, type IdentitySourceFile } from '../../core/identity-doc.js';
import type { VersionFs } from '../../core/identity-versions.js';
import {
  readIdentityReport,
  saveIdentityReport,
  type IdentityReportStore,
} from '../../core/identity-apply.js';

/** 版本根目录（Hub 内） */
export const IDENTITY_VERSIONS_DIR = '.identity-versions';

function versionRoot(): string {
  return resolve(getHubRoot(), IDENTITY_VERSIONS_DIR);
}

/** 版本根内路径守卫：绝对路径与越界一律拒绝 */
function versionPath(relativePath: string): string {
  const root = versionRoot();
  const full = resolve(root, relativePath);
  if (full !== root && full.startsWith(root + sep)) return full;
  throw new Error(`版本路径越界：${relativePath}`);
}

export const nodeIdentityVersionFs: VersionFs = {
  readText: (path) => {
    const full = versionPath(path);
    if (!existsSync(full)) return null;
    try {
      return readFileSync(full, 'utf-8');
    } catch {
      return null;
    }
  },
  writeText: (path, content) => {
    const full = versionPath(path);
    ensureDir(dirname(full));
    writeFileSync(full, content, 'utf-8');
  },
  listDirs: () => {
    const root = versionRoot();
    try {
      return readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  },
  removeDir: (path) => {
    const full = versionPath(path);
    if (existsSync(full)) safeRemove(full);
  },
};

export const nodeIdentitySource = {
  list(): IdentitySourceFile[] {
    return listHubFiles('identity')
      .filter((file) => !file.isDirectory)
      .map((file) => {
        let content: string | null;
        try {
          content = readFileSync(file.absolutePath, 'utf-8');
        } catch {
          content = null;
        }
        return { hubPath: file.relativePath, content, modifiedAt: file.modified };
      });
  },
};

export const nodeIdentityReportStore: IdentityReportStore = {
  save: (record) => saveIdentityReport(nodeIdentityVersionFs, record),
  read: (reportId) => readIdentityReport(nodeIdentityVersionFs, reportId),
};

export const nodeIdentityProfile = {
  read: (): string | null => readHubFile(MAIN_PROFILE_PATH)?.content ?? null,
  write: (content: string): void => writeHubFile(MAIN_PROFILE_PATH, content),
};
