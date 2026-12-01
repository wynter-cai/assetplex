/**
 * AssetPlex Web UI HTTP 服务入口
 *
 * 使用 Hono 框架承载 API 与静态前端资源。
 * 用户运行 `assetplex ui` 后启动此服务，浏览器访问即可。
 */

import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { log as appLog } from '../utils/logger.js';
import { hubRoutes } from './routes/hub.js';
import { toolsRoutes } from './routes/tools.js';
import { syncRoutes } from './routes/sync.js';
import { filesRoutes } from './routes/files.js';
import { assetsRoutes } from './routes/assets.js';
import { createAssetVersionRoutes } from './routes/asset-versions.js';
import { assemblyRoutes } from './routes/assembly.js';
import { createCatalogRoutes } from './routes/catalog.js';
import { agentsRoutes } from './routes/agents.js';
import { skillsRoutes } from './routes/skills.js';
import { skillDistributionRoutes } from './routes/skill-distribution.js';
import { githubRoutes } from './routes/github.js';
import { workspacesRoutes } from './routes/workspaces.js';
import { projectsRoutes } from './routes/projects.js';
import { distributionToolsRoutes } from './routes/distribution-tools.js';
import { remediationRollbackRoutes } from './routes/remediation-rollback.js';
import { criteriaRoutes } from './routes/criteria.js';
import { createArbitrationRoutes } from './routes/arbitration.js';
import { createDoctorRoutes } from './routes/doctor.js';
import { createDoctorFixRoutes } from './routes/doctor-fix.js';
import { createDiagnosisRoutes } from './routes/diagnosis.js';
import { identityRoutes } from './routes/identity.js';
import { createIdentityDiagnosisRoutes } from './routes/identity-diagnosis.js';
import { identityApplyRoutes } from './routes/identity-apply.js';
import { loadMergedRuleSet } from './lib/rule-registry.js';
import { createGovernanceRoutes } from './routes/governance.js';
import { createHomeRoutes } from './routes/home.js';
import { createActivityRoutes } from './routes/activity.js';
import { createOnboardingRoutes } from './routes/onboarding.js';
import { errorHandler } from './middleware/error.js';
import { nodeDiagnosisIgnoreStore, nodeDoctorLastRunStore } from './lib/node-ai-classify-store.js';

export interface ServerOptions {
  /** 端口号，默认 17521 */
  port?: number;
  /** 监听地址，默认 127.0.0.1（仅本机） */
  host?: string;
  /** 是否自动打开浏览器，默认 true */
  openBrowser?: boolean;
}

/**
 * 启动 Web UI HTTP 服务
 *
 * - /api/* 由 Hono 路由处理
 * - 其他路径由静态文件服务处理（生产环境，前端产物位于 ./web/dist）
 */
export async function startServer(options: ServerOptions = {}): Promise<void> {
  const { port = 17521, host = '127.0.0.1', openBrowser = true } = options;

  const app = new Hono();

  // 中间件
  app.use('*', logger());
  app.use('*', cors({ origin: [`http://localhost:${port}`, `http://${host}:${port}`] }));
  app.use('*', errorHandler);

  // 健康检查
  app.get('/api/health', (c) => c.json({ status: 'ok', version: '0.1.0' }));

  // 诊断规则：内置 + <Hub>/diagnosis-rules 用户规则合并一次，所有诊断入口共用同一份
  const mergedRules = loadMergedRuleSet();

  // API 路由
  app.route('/api/hub', hubRoutes);
  app.route('/api/tools', toolsRoutes);
  app.route('/api/sync', syncRoutes);
  app.route('/api/files', filesRoutes);
  app.route('/api/assets', assetsRoutes);
  app.route('/api/assets', createAssetVersionRoutes());
  app.route('/api/assembly', assemblyRoutes);
  app.route('/api', createCatalogRoutes());
  app.route('/api/agents', agentsRoutes);
  app.route('/api/skills', skillsRoutes);
  app.route('/api/skills', skillDistributionRoutes);
  app.route('/api/github', githubRoutes);
  app.route('/api/workspaces', workspacesRoutes);
  app.route('/api/projects', projectsRoutes);
  app.route('/api/distributions', distributionToolsRoutes);
  app.route('/api/remediations', remediationRollbackRoutes);
  app.route('/api/criteria', criteriaRoutes);
  app.route('/api/arbitration', createArbitrationRoutes());
  app.route(
    '/api/doctor',
    createDoctorRoutes({
      lastRunStore: nodeDoctorLastRunStore,
      ignoreStore: nodeDiagnosisIgnoreStore,
      ruleSet: mergedRules.ruleSet,
    }),
  );
  app.route('/api/doctor', createDoctorFixRoutes({ ruleSet: mergedRules.ruleSet }));
  app.route('/api/identity', identityRoutes);
  app.route('/api/identity', identityApplyRoutes);
  app.route(
    '/api/identity/diagnosis',
    createIdentityDiagnosisRoutes({
      ruleSet: mergedRules.ruleSet,
      ...(mergedRules.userRules === null ? {} : { ruleOrigins: mergedRules.userRules.origins }),
    }),
  );
  app.route(
    '/api/diagnosis',
    createDiagnosisRoutes({
      ignoreStore: nodeDiagnosisIgnoreStore,
      ruleSet: mergedRules.ruleSet,
      userRules: mergedRules.userRules,
    }),
  );
  app.route(
    '/api/governance',
    createGovernanceRoutes({ ignoreStore: nodeDiagnosisIgnoreStore, ruleSet: mergedRules.ruleSet }),
  );
  app.route('/api/home', createHomeRoutes());
  app.route('/api/activity', createActivityRoutes());
  app.route('/api/onboarding', createOnboardingRoutes());

  // 静态文件服务（前端构建产物）
  // 开发模式下前端跑在 5173 端口，这里只服务 API；
  // 生产模式下前端产物位于 ./web/dist
  app.use(
    '/*',
    serveStatic({
      root: './web/dist',
      // SPA 回退：非静态资源路径（无文件扩展名）回退到 index.html
      rewriteRequestPath: (path) => {
        // 有文件扩展名的是静态资源（.js, .css, .svg, .ico 等），正常查找
        if (path.includes('.') && !path.endsWith('.html')) {
          return path;
        }
        // 无扩展名的是 SPA 路由，回退到 index.html
        return '/index.html';
      },
    }),
  );

  await serve({ fetch: app.fetch, port, hostname: host });

  appLog.success(`AssetPlex Web UI 运行中: http://${host}:${port}`);
  appLog.info('按 Ctrl+C 停止服务');

  if (openBrowser) {
    try {
      const { default: open } = await import('open');
      await open(`http://${host}:${port}`);
    } catch {
      appLog.warn('自动打开浏览器失败，请手动访问上述地址');
    }
  }

  // 保持进程运行
  return new Promise<void>((resolve) => {
    process.on('SIGINT', () => {
      appLog.info('Web UI 已停止');
      resolve();
    });
    process.on('SIGTERM', () => {
      appLog.info('Web UI 已停止');
      resolve();
    });
  });
}
