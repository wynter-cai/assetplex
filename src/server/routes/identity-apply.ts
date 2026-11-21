/**
 * 身份诊断采纳应用路由（redesign-identity-workbench T7）
 *
 * POST /api/identity/apply
 * 按用户勾选顺序把 patch 落到 identity/profile.md，并生成 diagnosis-apply 版本。
 * 部分失败不阻塞其余条目，失败原因随响应如实返回；全部失败时 400。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/api-contract.ts「采纳与应用」
 */

import { Hono } from 'hono';
import { MAIN_PROFILE_PATH, buildIdentityDoc, type IdentitySourceFile } from '../../core/identity-doc.js';
import {
  applySuggestionPatches,
  isValidReportId,
  type IdentityReportStore,
} from '../../core/identity-apply.js';
import { DEFAULT_VERSION_RETAIN, saveIdentityVersion, type VersionFs } from '../../core/identity-versions.js';
import { nodeIdentityProfile, nodeIdentityReportStore, nodeIdentitySource, nodeIdentityVersionFs } from '../lib/node-identity-store.js';

export interface IdentityApplyRouteDeps {
  listSourceFiles?: () => IdentitySourceFile[];
  versionFs?: VersionFs;
  reportStore?: IdentityReportStore;
  writeProfile?: (content: string) => void;
  pendingDistribution?: (hubPath: string) => Promise<number>;
  now?: () => string;
  retain?: number;
}

function parseObject(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
}

function parseOverrides(raw: unknown): Array<{ suggestionId: string; after: string }> | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const out: Array<{ suggestionId: string; after: string }> = [];
  for (const item of raw) {
    const p = parseObject(item);
    if (p === null || typeof p['suggestionId'] !== 'string' || typeof p['after'] !== 'string') return null;
    out.push({ suggestionId: p['suggestionId'], after: p['after'] });
  }
  return out;
}

async function defaultPendingDistribution(hubPath: string): Promise<number> {
  const { getDistributions } = await import('../lib/distribution-context.js');
  const index = await getDistributions(false);
  return (index.index[hubPath] ?? []).filter(
    (entry) => entry.status === 'pending' || entry.status === 'conflict',
  ).length;
}

export function createIdentityApplyRoutes(deps: IdentityApplyRouteDeps = {}): Hono {
  const routes = new Hono();
  const listSourceFiles = deps.listSourceFiles ?? nodeIdentitySource.list;
  const versionFs = deps.versionFs ?? nodeIdentityVersionFs;
  const reportStore = deps.reportStore ?? nodeIdentityReportStore;
  const writeProfile = deps.writeProfile ?? nodeIdentityProfile.write;
  const pendingDistribution = deps.pendingDistribution ?? defaultPendingDistribution;
  const now = deps.now ?? (() => new Date().toISOString());
  const retain = deps.retain ?? DEFAULT_VERSION_RETAIN;

  routes.post('/apply', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseObject(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    if (p['hubPath'] !== MAIN_PROFILE_PATH) {
      return c.json({ error: `hubPath 必须是主档案：${MAIN_PROFILE_PATH}` }, 400);
    }
    if (!isValidReportId(p['reportId'])) return c.json({ error: 'reportId 非法' }, 400);
    if (!Array.isArray(p['suggestionIds']) || p['suggestionIds'].some((id) => typeof id !== 'string')) {
      return c.json({ error: 'suggestionIds 必须是字符串数组' }, 400);
    }
    const overrides = parseOverrides(p['overrides']);
    if (overrides === null) {
      return c.json({ error: 'overrides 必须是 { suggestionId, after } 数组' }, 400);
    }
    const suggestionIds = (p['suggestionIds'] as string[]).filter((id) => id !== '');
    if (suggestionIds.length === 0) return c.json({ error: '至少选择一条建议' }, 400);

    const report = reportStore.read(p['reportId']);
    if (report === null) return c.json({ error: `报告不存在或已过期：${p['reportId']}` }, 404);

    const doc = buildIdentityDoc(listSourceFiles());
    if (doc === null) return c.json({ error: '还没有身份档案' }, 404);

    const outcome = applySuggestionPatches(doc.content, report.suggestions, suggestionIds, overrides);
    if (outcome.applied.length === 0) {
      return c.json({ error: '没有可应用的改动', failed: outcome.failed }, 400);
    }

    writeProfile(outcome.content);
    const version = saveIdentityVersion(versionFs, {
      content: outcome.content,
      origin: 'diagnosis-apply',
      summary: `AI 诊断采纳 ${outcome.applied.length} 条`,
      reportId: report.reportId,
      now: now(),
      retain,
    });

    return c.json({
      version,
      content: outcome.content,
      undoToken: String(version.version),
      pendingDistribution: await pendingDistribution(MAIN_PROFILE_PATH),
      applied: outcome.applied,
      failed: outcome.failed,
    });
  });

  return routes;
}

/** 组合根实例（server/index.ts 挂载用） */
export const identityApplyRoutes = createIdentityApplyRoutes();
