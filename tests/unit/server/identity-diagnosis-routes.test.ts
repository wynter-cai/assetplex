/**
 * 身份诊断配置 / 预览 / 运行路由（redesign-identity-workbench T6）
 *
 * spec: specs/identity-diagnosis-prompt.spec.md Requirement 2.3（SEC 不可关）/
 * 2.4（全部关闭 400）/ 3.3（偏好上限）/ 4.2（预览零成本）/ 5.3（同配置复用）。
 */

import { describe, it, expect } from 'vitest';
import { createIdentityDiagnosisRoutes } from '../../../src/server/routes/identity-diagnosis.js';
import { IDENTITY_SYSTEM_PROMPT } from '../../../src/core/identity-prompt.js';
import type { AiConfigStore, AiClassifyConfig } from '../../../src/core/ai-config.js';
import type { LlmClient } from '../../../src/core/skill-ai-classification.js';
import type { DoctorCacheStore, DoctorCacheEntry } from '../../../src/core/doctor-cache.js';
import type { IdentityReportRecord } from '../../../src/core/identity-apply.js';
import type { DiagnosisRuleSet } from '../../../src/core/types.js';
import type { IdentitySourceFile } from '../../../src/core/identity-doc.js';

const RULE_SET: DiagnosisRuleSet = {
  version: '1.0.0',
  updatedAt: '2026-11-21',
  rules: [
    {
      id: 'ID-01',
      category: 'identity',
      severity: 'high',
      mode: 'llm',
      form: 'user-profile',
      signal: '全文找不到角色陈述',
      recommendation: '补职能 + 领域 + 优化目标',
      source: '演示出处',
    },
    {
      id: 'ID-02',
      category: 'identity',
      severity: 'medium',
      mode: 'llm',
      form: 'user-profile',
      signal: '未出现受众',
      recommendation: '补为谁服务',
      source: '演示出处',
    },
    {
      id: 'ID-07',
      category: 'identity',
      severity: 'low',
      mode: 'static',
      form: 'universal',
      signal: '没有示例',
      recommendation: '补 1 至 3 个示例',
      source: '演示出处',
    },
    {
      id: 'SEC-01',
      category: 'cross',
      appliesTo: ['identity'],
      severity: 'high',
      mode: 'static',
      form: 'universal',
      signal: '命中密钥前缀',
      recommendation: '立即移除并轮换',
      source: '演示出处',
    },
  ],
};

const CONTENT = ['# 我的身份', '## 我是谁', '一名架构师。', '## 受众', '一线业务负责人。'].join('\n');
const HUB_PATH = 'identity/profile.md';

const VALID_OUTPUT = JSON.stringify({
  findings: [
    {
      ruleId: 'ID-01',
      severity: 'high',
      confidence: 'high',
      finding: '没有角色陈述',
      impact: '模型无法判断该扮演谁',
      suggestion: '补一句职能与领域',
      evidence: [{ line: 3, snippet: '一名架构师。' }],
    },
  ],
});

interface Harness {
  calls: number;
  cache: DoctorCacheStore;
  reports: Map<string, IdentityReportRecord>;
  prompts: Array<{ system: string; user: string }>;
  get: (path: string) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
  post: (path: string, body: unknown) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
}

function harness(opts: { ai?: boolean; llmOutput?: string; llmError?: string } = {}): Harness {
  let calls = 0;
  let entries: Record<string, DoctorCacheEntry> = {};
  const prompts: Array<{ system: string; user: string }> = [];
  const storeData: Partial<AiClassifyConfig> =
    opts.ai === false ? {} : { baseUrl: 'https://demo.local/v1', apiKey: 'k', model: 'demo-model' };
  const aiConfigStore: AiConfigStore = { load: () => ({ ...storeData }), save: () => undefined };
  const cache: DoctorCacheStore = {
    load: () => ({ ...entries }),
    save: (next) => {
      entries = { ...next };
    },
  };
  const llm: LlmClient = {
    chat: async (req) => {
      calls += 1;
      prompts.push({ system: req.system, user: req.user });
      if (opts.llmError !== undefined) throw new Error(opts.llmError);
      return opts.llmOutput ?? VALID_OUTPUT;
    },
  };
  const sources = (): IdentitySourceFile[] => [{ hubPath: HUB_PATH, content: CONTENT, modifiedAt: '2026-11-21T00:00:00.000Z' }];
  const reports = new Map<string, IdentityReportRecord>();
  const routes = createIdentityDiagnosisRoutes({
    ruleSet: RULE_SET,
    aiConfigStore,
    cache,
    llmClient: llm,
    listSourceFiles: sources,
    reportStore: {
      save: (record) => {
        reports.set(record.reportId, record);
      },
      read: (id) => reports.get(id) ?? null,
    },
    now: () => '2026-11-21T12:00:00.000Z',
  });
  const get = async (path: string) => {
    const res = await routes.fetch(new Request(`http://local${path}`));
    return { status: res.status, json: () => res.json() as Promise<Record<string, unknown>> };
  };
  const post = async (path: string, body: unknown) => {
    const res = await routes.fetch(
      new Request(`http://local${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, json: () => res.json() as Promise<Record<string, unknown>> };
  };
  return {
    get calls() {
      return calls;
    },
    cache,
    reports,
    prompts,
    get,
    post,
  };
}

async function defaults(h: Harness): Promise<Record<string, unknown>> {
  return (await h.get('/config')).json();
}

describe('GET /config', () => {
  it('默认启用全部适用规则，SEC-* 锁定，计数同源', async () => {
    const body = await defaults(harness());
    const rules = body.rules as Array<{ id: string; lockable: boolean; origin: string }>;
    expect(rules.map((rule) => rule.id)).toEqual(['ID-01', 'ID-02', 'ID-07', 'SEC-01']);
    expect(rules.find((rule) => rule.id === 'SEC-01')?.lockable).toBe(false);
    expect(rules.find((rule) => rule.id === 'ID-01')?.lockable).toBe(true);
    expect(body.counts).toEqual({ builtin: 4, user: 0, llm: 2, static: 2, locked: 1 });
    expect(body.config).toMatchObject({ presetId: 'default', charBudget: 10000 });
    expect((body.config as { enabledRuleIds: string[] }).enabledRuleIds).toEqual(['ID-01', 'ID-02', 'ID-07', 'SEC-01']);
    expect((body.presets as Array<{ id: string }>).map((preset) => preset.id)).toEqual(['default', 'strict', 'light']);
  });

  it('披露形态判定：无「你是」类陈述时按用户档案，并给出可读依据', async () => {
    const body = await defaults(harness());
    expect(body.detectedForm).toBe('user-profile');
    expect(body.detectedBy).toBe('heuristic');
    expect(String(body.detectedReason)).toContain('用户档案');
  });
});

describe('POST /preview（Requirement 4）', () => {
  it('返回 L1/L2/DOC 三段与逐字 system，不调用模型也不写缓存', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const res = await h.post('/preview', { config });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.system).toBe(IDENTITY_SYSTEM_PROMPT);
    expect((body.segments as Array<{ layer: string }>).map((segment) => segment.layer)).toEqual(['L1', 'L2', 'DOC']);
    expect(body.model).toBe('demo-model');
    expect(Number(body.sentChars)).toBeGreaterThan(0);
    expect(h.calls).toBe(0);
    expect(Object.keys(h.cache.load())).toHaveLength(0);
  });

  it('关闭全部可关闭规则 → 400；SEC-* 无法被关闭', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const allOff = { ...config, enabledRuleIds: ['SEC-01'] };
    const res = await h.post('/preview', { config: allOff });
    expect(res.status).toBe(400);

    const withoutSec = { ...config, enabledRuleIds: ['ID-01', 'ID-02', 'ID-07'] };
    const preview = await h.post('/preview', { config: withoutSec });
    expect(preview.status).toBe(200);
    const body = await preview.json();
    const rulesSegment = (body.segments as Array<{ layer: string; text: string }>).find((s) => s.layer === 'L1');
    expect(rulesSegment?.text).toContain('SEC-01');
  });

  it('偏好超过 600 字 → 400 并提示上限与当前字数', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const res = await h.post('/preview', { config: { ...config, preference: '字'.repeat(601) } });
    expect(res.status).toBe(400);
    expect(String((await res.json()).error)).toContain('600');
  });

  it('主档案不存在 → 404', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const res = await createIdentityDiagnosisRoutes({
      ruleSet: RULE_SET,
      listSourceFiles: () => [],
      now: () => '2026-11-21T12:00:00.000Z',
    }).fetch(
      new Request('http://local/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ config }),
      }),
    );
    expect(res.status).toBe(404);
  });
});

describe('POST /run（Requirement 5.3）', () => {
  it('同配置复用：第二次 cached=true 且不再调模型', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const first = await h.post('/run', { hubPath: HUB_PATH, config });
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.disclosure).toMatchObject({ model: 'demo-model', cached: false, rulesVersion: '1.0.0' });
    expect((firstBody.suggestions as unknown[]).length).toBeGreaterThan(0);
    expect(h.calls).toBe(1);

    const second = await (await h.post('/run', { hubPath: HUB_PATH, config })).json();
    expect((second.disclosure as { cached: boolean }).cached).toBe(true);
    expect(h.calls).toBe(1);
  });

  it('报告留档：run 返回的 reportId 可按 id 取回同批建议', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const body = await (await h.post('/run', { hubPath: HUB_PATH, config })).json();
    const stored = h.reports.get(String(body.reportId));
    expect(stored).toBeDefined();
    expect(stored?.suggestions).toEqual(body.suggestions);
  });

  it('偏好变化让缓存失效（指纹入 key）', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    await h.post('/run', { hubPath: HUB_PATH, config });
    await h.post('/run', { hubPath: HUB_PATH, config: { ...config, preference: '只关注受众' } });
    expect(h.calls).toBe(2);
    expect(h.prompts[1]?.user).toContain('只关注受众');
  });

  it('AI 超时降级：mechanicalOnly=true 且不写缓存（避免降级结果被当成 AI 结论复用）', async () => {
    const h = harness({ llmError: 'LLM 请求失败：timeout' });
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const body = await (await h.post('/run', { hubPath: HUB_PATH, config })).json();
    expect(body.mechanicalOnly).toBe(true);
    expect(h.calls).toBe(1);
    expect(Object.keys(h.cache.load())).toHaveLength(0);
  });

  it('未配置 AI：只跑静态，mechanicalOnly=true，零调用零缓存', async () => {
    const h = harness({ ai: false });
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const body = await (await h.post('/run', { hubPath: HUB_PATH, config })).json();
    expect(body.mechanicalOnly).toBe(true);
    expect(body.disclosure).toMatchObject({ model: '', cached: false });
    expect(h.calls).toBe(0);
    expect(Object.keys(h.cache.load())).toHaveLength(0);
  });

  it('hubPath 与主档案不一致 → 400', async () => {
    const h = harness();
    const { config } = (await defaults(h)) as { config: Record<string, unknown> };
    const res = await h.post('/run', { hubPath: 'identity/other.md', config });
    expect(res.status).toBe(400);
  });
});
