/**
 * 身份文档与版本路由（redesign-identity-workbench T5）
 *
 * GET  /api/identity/doc              主档案（缺失 404，前端据此走空态）
 * GET  /api/identity/versions         版本列表（倒序 + 保留上限）
 * GET  /api/identity/versions/:n      单个版本正文与相对当前版本的 diff
 * POST /api/identity/restore          回退：以旧版内容生成新版本（历史保留）
 * POST /api/identity/undo             撤销最近一次保存：恢复上一版并移除本次版本
 *
 * 错误约定：400 请求体/版本号非法；404 主档案或版本不存在。
 */

import { Hono } from 'hono';
import {
  DEFAULT_VERSION_RETAIN,
  listIdentityVersions,
  readIdentityVersion,
  removeIdentityVersion,
  saveIdentityVersion,
  type VersionFs,
} from '../../core/identity-versions.js';
import { MAIN_PROFILE_PATH, buildIdentityDoc, type IdentitySourceFile } from '../../core/identity-doc.js';
import { buildUnifiedDiff } from '../../core/unified-diff.js';
import type { IdentityVersionList } from '../../core/types.js';
import {
  nodeIdentityProfile,
  nodeIdentitySource,
  nodeIdentityVersionFs,
} from '../lib/node-identity-store.js';

export interface IdentityRouteDeps {
  /** identity 目录文件清单（含正文与 mtime）；缺省读真实 Hub */
  listSourceFiles?: () => IdentitySourceFile[];
  versionFs?: VersionFs;
  writeProfile?: (content: string) => void;
  /** 落后工具数（待分发）；缺省按分发索引统计 pending/conflict */
  pendingDistribution?: (hubPath: string) => Promise<number>;
  now?: () => string;
  retain?: number;
}

/** 解析正整数版本号；非法返回 null */
export function parseVersion(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 ? raw : null;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const value = Number(raw);
    return Number.isInteger(value) && value >= 1 ? value : null;
  }
  return null;
}

function parseBody(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
}

/** 默认待分发数：分发索引里 identity/profile.md 处于 pending / conflict 的工具数 */
async function defaultPendingDistribution(hubPath: string): Promise<number> {
  const { getDistributions } = await import('../lib/distribution-context.js');
  const index = await getDistributions(false);
  return (index.index[hubPath] ?? []).filter(
    (entry) => entry.status === 'pending' || entry.status === 'conflict',
  ).length;
}

export function createIdentityRoutes(deps: IdentityRouteDeps = {}): Hono {
  const routes = new Hono();
  const listSourceFiles = deps.listSourceFiles ?? nodeIdentitySource.list;
  const versionFs = deps.versionFs ?? nodeIdentityVersionFs;
  const writeProfile = deps.writeProfile ?? nodeIdentityProfile.write;
  const pendingDistribution = deps.pendingDistribution ?? defaultPendingDistribution;
  const now = deps.now ?? (() => new Date().toISOString());
  const retain = deps.retain ?? DEFAULT_VERSION_RETAIN;

  const loadVersions = (): IdentityVersionList => {
    const versions = listIdentityVersions(versionFs);
    return { currentVersion: versions[0]?.version ?? 0, versions, retain };
  };

  routes.get('/doc', (c) => {
    const doc = buildIdentityDoc(listSourceFiles(), { currentVersion: loadVersions().currentVersion });
    if (doc === null) return c.json({ error: '还没有身份档案' }, 404);
    return c.json(doc);
  });

  routes.get('/versions', (c) => c.json(loadVersions()));

  routes.get('/versions/:version', (c) => {
    const version = parseVersion(c.req.param('version'));
    if (version === null) return c.json({ error: '版本号必须是正整数' }, 400);
    const detail = readIdentityVersion(versionFs, version);
    if (detail === null) return c.json({ error: `版本不存在：v${version}` }, 404);

    const main = buildIdentityDoc(listSourceFiles());
    const diff = main === null ? '' : buildUnifiedDiff(MAIN_PROFILE_PATH, main.content, detail.content);
    return c.json({ ...detail.version, content: detail.content, ...(diff === '' ? {} : { diffFromCurrent: diff }) });
  });

  routes.post('/save', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseBody(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    if (p['hubPath'] !== undefined && p['hubPath'] !== MAIN_PROFILE_PATH) {
      return c.json({ error: `一期只支持主档案：${MAIN_PROFILE_PATH}` }, 400);
    }
    const content = p['content'];
    if (typeof content !== 'string') return c.json({ error: 'content 必须是字符串' }, 400);

    writeProfile(content);
    const saved = saveIdentityVersion(versionFs, {
      content,
      origin: 'manual',
      summary: '手动编辑',
      now: now(),
      retain,
    });
    return c.json({ version: saved, content, pendingDistribution: await pendingDistribution(MAIN_PROFILE_PATH) });
  });

  routes.post('/restore', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseBody(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    if (p['hubPath'] !== undefined && p['hubPath'] !== MAIN_PROFILE_PATH) {
      return c.json({ error: `一期只支持主档案：${MAIN_PROFILE_PATH}` }, 400);
    }
    const version = parseVersion(p['version']);
    if (version === null) return c.json({ error: 'version 必须是正整数' }, 400);

    const target = readIdentityVersion(versionFs, version);
    if (target === null) return c.json({ error: `版本不存在：v${version}` }, 404);

    writeProfile(target.content);
    const saved = saveIdentityVersion(versionFs, {
      content: target.content,
      origin: 'restore',
      summary: `回退自 v${version}`,
      restoredFrom: version,
      now: now(),
      retain,
    });
    return c.json({ version: saved, content: target.content, pendingDistribution: await pendingDistribution(MAIN_PROFILE_PATH) });
  });

  routes.post('/undo', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseBody(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    const version = parseVersion(p['version']);
    if (version === null) return c.json({ error: 'version 必须是正整数' }, 400);

    const versions = listIdentityVersions(versionFs);
    const current = versions[0];
    if (current === undefined || current.version !== version) {
      return c.json({ error: '只能撤销最近一次保存' }, 400);
    }
    const previous = versions[1];
    if (previous === undefined) {
      return c.json({ error: '没有可恢复的上一版' }, 400);
    }
    const previousDetail = readIdentityVersion(versionFs, previous.version);
    if (previousDetail === null) return c.json({ error: `版本不存在：v${previous.version}` }, 404);

    writeProfile(previousDetail.content);
    removeIdentityVersion(versionFs, version);
    return c.json({ restoredVersion: previous.version, content: previousDetail.content });
  });

  return routes;
}

/** 组合根实例（server/index.ts 挂载用） */
export const identityRoutes = createIdentityRoutes();
