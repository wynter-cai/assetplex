/**
 * 资产版本路由（redesign-asset-lifecycle T18）
 *
 * GET  /api/assets/versions?path=<hubRelativePath>  某资产的版本列表（倒序 + 保留上限）
 * POST /api/assets/versions/restore                  回退：当前内容先存为新版本，再写入所选版本（I2）
 *
 * 回退与写库同通道（writeHubFile），写后失效分发索引；全依赖注入，core 不碰 fs。
 * spec: 设计文档/changes/redesign-asset-lifecycle/specs/asset-lifecycle.spec.md G3 / I2
 */

import { Hono } from 'hono';
import {
  restoreAssetVersion,
  listAssetVersions,
  InvalidAssetVersionError,
  AssetVersionNotFoundError,
  AssetCurrentMissingError,
  ASSET_VERSION_RETAIN,
  type AssetVersionFs,
} from '../../core/asset-version.js';
import { readHubFile, writeHubFile } from '../../core/hub-files.js';
import { invalidateDistributionIndex } from '../../core/distribution-index.js';
import { nodeAssetVersionFs } from '../lib/node-asset-version-store.js';

export interface AssetVersionRouteDeps {
  versionFs?: AssetVersionFs;
  /** 读资产当前内容（回退前先留当前版）；缺省走 hub-files */
  readCurrent?: (hubRelativePath: string) => string | null;
  /** 写资产（与写库同通道）；缺省走 hub-files */
  write?: (hubRelativePath: string, content: string) => void;
  now?: () => string;
  retain?: number;
}

/** 路径守卫：非空、Hub 相对形态（无 .. 段、无盘符、无反斜杠） */
function parseAssetPath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw === '') return null;
  if (raw.includes('\\') || /^[a-zA-Z]:/.test(raw) || raw.startsWith('/')) return null;
  const segments = raw.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return null;
  return raw;
}

function parseVersion(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1) return null;
  return raw;
}

export function createAssetVersionRoutes(deps: AssetVersionRouteDeps = {}): Hono {
  const routes = new Hono();
  const versionFs = deps.versionFs ?? nodeAssetVersionFs;
  const readCurrent = deps.readCurrent ?? ((path: string) => readHubFile(path)?.content ?? null);
  const write = deps.write ?? ((path: string, content: string) => writeHubFile(path, content));
  const now = deps.now ?? (() => new Date().toISOString());
  const retain = deps.retain ?? ASSET_VERSION_RETAIN;

  routes.get('/versions', (c) => {
    const path = parseAssetPath(c.req.query('path'));
    if (path === null) return c.json({ error: 'path 必须是合法的 Hub 相对路径' }, 400);
    // 只读版本区（key 查找），资产本体是否存在不影响列表（被删资产的历史仍可查）
    return c.json({ hubRelativePath: path, versions: listAssetVersions(versionFs, path), retain });
  });

  routes.post('/versions/restore', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = (body ?? {}) as Record<string, unknown>;
    const path = parseAssetPath(p['path']);
    if (path === null) return c.json({ error: 'path 必须是合法的 Hub 相对路径' }, 400);
    const version = parseVersion(p['version']);
    if (version === null) return c.json({ error: 'version 必须是正整数' }, 400);

    try {
      const result = restoreAssetVersion(
        versionFs,
        { hubRelativePath: path, version, now: now(), retain },
        { readCurrent: () => readCurrent(path), write: (content) => write(path, content) },
      );
      // 回退可能改写资产内容，分发状态需重算（与 doctor apply 同口径）
      invalidateDistributionIndex();
      return c.json(result);
    } catch (err) {
      if (err instanceof InvalidAssetVersionError) return c.json({ error: err.message }, 400);
      if (err instanceof AssetVersionNotFoundError) return c.json({ error: err.message }, 404);
      if (err instanceof AssetCurrentMissingError) return c.json({ error: err.message }, 400);
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  return routes;
}
