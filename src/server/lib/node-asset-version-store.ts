/**
 * 资产版本的 Node 文件实现（redesign-asset-lifecycle T18）
 *
 * 版本根目录：<Hub>/governance/versions（资产箱内，spec 任务指定位置）。
 * governance/ 不在资产类别目录映射内，不会被资产清单误列为资产。
 * 路径必须落在版本根内（绝对路径与越界一律拒绝）。
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { getHubRoot } from '../../utils/paths.js';
import { ensureDir, safeRemove } from '../../utils/fs.js';
import type { AssetVersionFs } from '../../core/asset-version.js';

/** 版本根目录（Hub 内相对路径） */
export const ASSET_VERSIONS_DIR = 'governance/versions';

function versionRoot(): string {
  return resolve(getHubRoot(), ...ASSET_VERSIONS_DIR.split('/'));
}

/** 版本根内路径守卫：绝对路径与越界一律拒绝 */
function versionPath(relativePath: string): string {
  const root = versionRoot();
  const full = resolve(root, relativePath);
  if (full !== root && full.startsWith(root + sep)) return full;
  throw new Error(`版本路径越界：${relativePath}`);
}

export const nodeAssetVersionFs: AssetVersionFs = {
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
  listDirs: (path) => {
    const full = versionPath(path);
    try {
      return readdirSync(full, { withFileTypes: true })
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
