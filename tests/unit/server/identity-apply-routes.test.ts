/**
 * 身份诊断采纳应用（redesign-identity-workbench T7）
 *
 * spec: api-contract.ts「采纳与应用」；tasks T7：
 * 应用 1 条 / 多条；patch 的 before 找不到时该条失败并如实报告；成功后 pendingDistribution 正确。
 */

import { describe, it, expect } from 'vitest';
import { createIdentityApplyRoutes } from '../../../src/server/routes/identity-apply.js';
import type { VersionFs } from '../../../src/core/identity-versions.js';
import type { IdentityReportRecord } from '../../../src/core/identity-apply.js';
import type { DiagnosisSuggestion } from '../../../src/core/types.js';
import type { IdentitySourceFile } from '../../../src/core/identity-doc.js';

interface MemFs extends VersionFs {
  files: Map<string, string>;
}

function memFs(): MemFs {
  const files = new Map<string, string>();
  return {
    files,
    readText: (path) => files.get(path) ?? null,
    writeText: (path, content) => {
      files.set(path, content);
    },
    listDirs: () => Array.from(new Set(Array.from(files.keys()).map((key) => key.split('/')[0] ?? ''))).filter(Boolean),
    removeDir: (path) => {
      for (const key of Array.from(files.keys())) {
        if (key.startsWith(`${path}/`)) files.delete(key);
      }
    },
  };
}

const CONTENT = ['# 我的身份', '## 我是谁', '一名架构师。', '## 受众', '一线业务负责人。'].join('\n');
const REPORT_ID = 'abcdef0123456789';

function suggestion(id: string, before: string, after: string): DiagnosisSuggestion {
  return {
    id,
    ruleId: 'ID-01',
    severity: 'high',
    confidence: 'high',
    title: '结论',
    finding: '问题',
    impact: '影响',
    suggestion: '改法',
    evidence: [{ snippet: before }],
    patch: { before, after },
  };
}

const SUGGESTIONS = [
  suggestion('s1', '一名架构师。', '一名 AI 方案架构师。'),
  suggestion('s2', '一线业务负责人。', '一线业务负责人与开发者。'),
  suggestion('s3', '已经不存在的内容', '替换值'),
];

interface Harness {
  profile: { content: string };
  fs: MemFs;
  post: (body: unknown) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
}

function harness(report: IdentityReportRecord | null = {
  reportId: REPORT_ID,
  generatedAt: '2026-11-21T12:00:00.000Z',
  contentHash: 'hash',
  suggestions: SUGGESTIONS,
}): Harness {
  const fs = memFs();
  const profile = { content: CONTENT };
  const sources = (): IdentitySourceFile[] => [{ hubPath: 'identity/profile.md', content: profile.content, modifiedAt: '2026-11-21T00:00:00.000Z' }];
  const routes = createIdentityApplyRoutes({
    listSourceFiles: sources,
    versionFs: fs,
    reportStore: {
      save: () => undefined,
      read: (id) => (report !== null && report.reportId === id ? report : null),
    },
    writeProfile: (content) => {
      profile.content = content;
    },
    pendingDistribution: async () => 3,
    now: () => '2026-11-21T12:30:00.000Z',
  });
  const post = async (body: unknown) => {
    const res = await routes.fetch(
      new Request('http://local/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, json: () => res.json() as Promise<Record<string, unknown>> };
  };
  return { profile, fs, post };
}

const BASE = { hubPath: 'identity/profile.md', reportId: REPORT_ID, suggestionIds: ['s1'] };

describe('应用 1 条', () => {
  it('落正文、生成 diagnosis-apply 版本、返回待分发数与 undoToken', async () => {
    const h = harness();
    const res = await h.post(BASE);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.content).toContain('一名 AI 方案架构师。');
    expect(body).toMatchObject({ undoToken: '1', pendingDistribution: 3, applied: ['s1'], failed: [] });
    expect(body.version).toMatchObject({ version: 1, origin: 'diagnosis-apply', reportId: REPORT_ID, summary: 'AI 诊断采纳 1 条' });
    expect(h.profile.content).toContain('一名 AI 方案架构师。');
    expect(h.fs.files.get('1/content.md')).toBe(h.profile.content);
  });
});

describe('应用多条（按顺序链式生效）', () => {
  it('后一条可以基于前一条产生的文本继续替换', async () => {
    const h = harness();
    const res = await h.post({ ...BASE, suggestionIds: ['s1', 's2'] });
    const body = await res.json();
    expect(body.applied).toEqual(['s1', 's2']);
    expect(body.content).toContain('一名 AI 方案架构师。');
    expect(body.content).toContain('一线业务负责人与开发者。');
    expect(body.version).toMatchObject({ summary: 'AI 诊断采纳 2 条' });
  });

  it('用户二次编辑 after 时以编辑稿为准', async () => {
    const h = harness();
    const body = await (await h.post({
      ...BASE,
      suggestionIds: ['s1'],
      overrides: [{ suggestionId: 's1', after: '一名写代码的架构师。' }],
    })).json();
    expect(body.content).toContain('一名写代码的架构师。');
    expect(body.content).not.toContain('一名 AI 方案架构师。');
  });
});

describe('失败如实报告', () => {
  it('before 找不到：该条失败，其余照常应用，200 返回失败明细', async () => {
    const h = harness();
    const res = await h.post({ ...BASE, suggestionIds: ['s1', 's3'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.applied).toEqual(['s1']);
    expect(body.failed).toEqual([{ suggestionId: 's3', reason: '原文片段已变化，找不到可替换的位置' }]);
  });

  it('全部失败时 400，不写正文也不生成版本', async () => {
    const h = harness();
    const res = await h.post({ ...BASE, suggestionIds: ['s3'] });
    expect(res.status).toBe(400);
    expect((await res.json()).failed).toHaveLength(1);
    expect(h.profile.content).toBe(CONTENT);
    expect(h.fs.files.size).toBe(0);
  });

  it('条目没有 patch 时给出明确原因', async () => {
    const noPatch: DiagnosisSuggestion = { ...suggestion('s4', 'x', 'y'), patch: undefined };
    const h = harness({
      reportId: REPORT_ID,
      generatedAt: '2026-11-21T12:00:00.000Z',
      contentHash: 'hash',
      suggestions: [noPatch],
    });
    const body = await (await h.post({ ...BASE, suggestionIds: ['s4'] })).json();
    expect((body.failed as Array<{ reason: string }>)[0]?.reason).toContain('没有可直接替换');
  });
});

describe('入参与报告校验', () => {
  it('报告不存在 → 404；reportId 非法 → 400', async () => {
    const h = harness(null);
    expect((await h.post(BASE)).status).toBe(404);
    expect((await h.post({ ...BASE, reportId: '../etc/passwd' })).status).toBe(400);
  });

  it('hubPath 不是主档案 → 400；空 suggestionIds → 400', async () => {
    const h = harness();
    expect((await h.post({ ...BASE, hubPath: 'identity/other.md' })).status).toBe(400);
    expect((await h.post({ ...BASE, suggestionIds: [] })).status).toBe(400);
  });
});
