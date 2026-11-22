/**
 * Hub 配置相关路由
 */

import { Hono } from 'hono';
import { existsSync } from 'node:fs';
import { HubConfigSchema } from '../../core/config.js';
import { getVaultRootInfo, changeVaultRoot, VaultRootError } from '../../core/vault-root.js';
import { getHubRoot } from '../../utils/paths.js';
import { hubContext } from '../lib/hub-context.js';
import { nodeProjectOpener } from '../lib/node-project-opener.js';
import { checkHubHealth } from '../../core/hub-files.js';
import { getOverview } from '../../core/overview.js';
import { listAssets } from '../../core/assets.js';
import { buildCounts, alignAssetStats, getDistributions } from '../lib/distribution-context.js';

export const hubRoutes = new Hono();

/** 读取 hub.toml 配置 */
hubRoutes.get('/config', (c) => {
  return c.json(hubContext.getConfig());
});

/** 保存 hub.toml 配置 */
hubRoutes.put('/config', async (c) => {
  const body = await c.req.json();
  const config = HubConfigSchema.parse(body);
  hubContext.saveConfig(config);
  return c.json({ success: true });
});

/** 资产库存储位置：当前路径、来源、资产统计 */
hubRoutes.get('/vault-root', (c) => {
  return c.json(getVaultRootInfo());
});

/** 切换资产库存储位置（可选把现有资产复制过去） */
hubRoutes.put('/vault-root', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体必须是 JSON' }, 400);
  }
  const payload = (body ?? {}) as { path?: unknown; migrate?: unknown };
  if (typeof payload.path !== 'string') {
    return c.json({ error: '必须提供 path 字段（目标绝对路径）' }, 400);
  }

  try {
    const result = changeVaultRoot({ path: payload.path, migrate: payload.migrate === true });
    // 根目录变了，配置与引擎缓存一并失效，后续请求重新加载
    hubContext.reloadConfig();
    return c.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof VaultRootError) {
      return c.json({ error: err.message, code: err.code }, 400);
    }
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

/** 在本机文件管理器中打开资产库目录 */
hubRoutes.post('/vault-root/open', (c) => {
  const root = getHubRoot();
  if (!existsSync(root)) {
    return c.json({ error: `资产库目录不存在：${root}` }, 404);
  }
  nodeProjectOpener(root, 'explorer');
  return c.json({ ok: true });
});

/** Hub 健康度 */
hubRoutes.get('/health', (c) => {
  return c.json(checkHubHealth());
});

/** 首页聚合数据（资产统计 + 连接状态 + 最近活动） */
hubRoutes.get('/overview', async (c) => {
  try {
    const data = await getOverview({
      adapters: hubContext.getAllAdapters(),
      hubConfig: hubContext.getConfig(),
    });
    // 口径真值：我的库计数与已同步计数都来自分发索引，禁止前端就地统计（proposal D4）
    const [distribution, assets] = await Promise.all([getDistributions(), listAssets()]);
    const summary = buildCounts(assets.items, distribution);
    // 连接卡不再恒 0：已同步数取自分发索引；项目级工具按项目同步，不冒充「资产数」
    const syncedByTool = new Map(summary.toolSynced.map((item) => [item.toolId, item.total]));
    const projectToolIds = new Set(distribution.projectTools.map((item) => item.toolId));
    const connections = data.connections.map((conn) =>
      projectToolIds.has(conn.toolId)
        ? conn
        : { ...conn, assetCount: syncedByTool.get(conn.toolId) ?? 0 },
    );
    return c.json({
      ...data,
      connections,
      // assetStats 收敛到同一口径，避免响应内两个数字打架（proposal D4）
      assetStats: alignAssetStats(data.assetStats, summary.counts),
      generatedAt: distribution.generatedAt,
      counts: summary.counts,
      toolSynced: summary.toolSynced,
      partial: distribution.partial,
      failedTools: distribution.failedTools,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});
