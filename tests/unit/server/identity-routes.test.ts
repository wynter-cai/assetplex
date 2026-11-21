/**
 * 身份文档与版本路由（redesign-identity-workbench T5）
 *
 * spec: specs/identity-workbench.spec.md Scenario 1.3 / 2.3 / 5.1 / 5.3；
 * api-contract：正常读取、版本不存在 404、回退生成新版本、undo 恢复并移除本次版本。
 * 全依赖注入：内存版本目录 + 假文件清单，不碰真实 Hub。
 */

import { describe, it, expect } from 'vitest';
import { createIdentityRoutes } from '../../../src/server/routes/identity.js';
import { saveIdentityVersion, type VersionFs } from '../../../src/core/identity-versions.js';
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

const NOW = '2026-11-21T12:00:00.000Z';

interface Harness {
  profile: { content: string | null };
  fs: MemFs;
  get: (path: string) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
  post: (path: string, body: unknown) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
}

function harness(seed: { profile?: string | null; versions?: string[] } = {}): Harness {
  const fs = memFs();
  const profile = { content: seed.profile === undefined ? null : seed.profile };
  for (const content of seed.versions ?? []) {
    saveIdentityVersion(fs, { content, origin: 'manual', summary: '手动编辑', now: NOW, retain: 20 });
  }
  if (seed.profile === undefined && seed.versions !== undefined && seed.versions.length > 0) {
    profile.content = seed.versions[seed.versions.length - 1] ?? null;
  }
  const sources = (): IdentitySourceFile[] => {
    if (profile.content === null) return [];
    return [{ hubPath: 'identity/profile.md', content: profile.content, modifiedAt: NOW }];
  };
  const routes = createIdentityRoutes({
    listSourceFiles: sources,
    versionFs: fs,
    writeProfile: (content) => {
      profile.content = content;
    },
    pendingDistribution: async () => 2,
    now: () => NOW,
    retain: 20,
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
  return { profile, fs, get, post };
}

describe('GET /doc', () => {
  it('返回主档案与当前版本号', async () => {
    const h = harness({ versions: ['# 身份\n我是谁', '# 身份\n我是谁（改）'] });
    const res = await h.get('/doc');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ hubPath: 'identity/profile.md', name: '身份', currentVersion: 2 });
    expect(body.content).toBe('# 身份\n我是谁（改）');
  });

  it('没有主档案 → 404（前端走空态）', async () => {
    const h = harness();
    const res = await h.get('/doc');
    expect(res.status).toBe(404);
  });
});

describe('GET /versions', () => {
  it('倒序列出全部版本并透出保留上限', async () => {
    const h = harness({ versions: ['v1', 'v2', 'v3'] });
    const res = await h.get('/versions');
    const body = await res.json();
    expect(body.currentVersion).toBe(3);
    expect(body.retain).toBe(20);
    expect((body.versions as Array<{ version: number }>).map((item) => item.version)).toEqual([3, 2, 1]);
  });
});

describe('GET /versions/:version', () => {
  it('返回正文与相对当前版本的 diff', async () => {
    const h = harness({ versions: ['旧正文', '当前正文'] });
    const res = await h.get('/versions/1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ version: 1, content: '旧正文' });
    expect(String(body.diffFromCurrent)).toContain('-当前正文');
    expect(String(body.diffFromCurrent)).toContain('+旧正文');
  });

  it('版本不存在 → 404；非法版本号 → 400', async () => {
    const h = harness({ versions: ['v1'] });
    expect((await h.get('/versions/99')).status).toBe(404);
    expect((await h.get('/versions/abc')).status).toBe(400);
  });
});

describe('POST /save（Scenario 2.3 手动保存）', () => {
  it('写入正文并生成 manual 版本，返回待分发数', async () => {
    const h = harness({ versions: ['v1', 'v2'] });
    const res = await h.post('/save', { hubPath: 'identity/profile.md', content: 'v3 正文' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ pendingDistribution: 2 });
    expect(body.version).toMatchObject({ version: 3, origin: 'manual', summary: '手动编辑' });
    expect(body.content).toBe('v3 正文');
    expect(h.profile.content).toBe('v3 正文');
  });

  it('content 不是字符串 → 400；hubPath 不是主档案 → 400', async () => {
    const h = harness({ versions: ['v1'] });
    expect((await h.post('/save', { content: 42 })).status).toBe(400);
    expect((await h.post('/save', { content: 'x', hubPath: 'identity/other.md' })).status).toBe(400);
  });
});

describe('POST /restore（Scenario 5.3）', () => {
  it('回退生成新版本，历史保留，返回待分发数', async () => {
    const h = harness({ versions: ['v1', 'v2', 'v3'] });
    const res = await h.post('/restore', { hubPath: 'identity/profile.md', version: 1 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ pendingDistribution: 2 });
    expect(body.version).toMatchObject({ version: 4, origin: 'restore', restoredFrom: 1, summary: '回退自 v1' });
    expect(body.content).toBe('v1');
    expect(h.profile.content).toBe('v1');
    expect((await (await h.get('/versions')).json()).currentVersion).toBe(4);
  });

  it('版本不存在 → 404；hubPath 不是主档案 → 400', async () => {
    const h = harness({ versions: ['v1'] });
    expect((await h.post('/restore', { version: 9 })).status).toBe(404);
    expect((await h.post('/restore', { version: 1, hubPath: 'identity/other.md' })).status).toBe(400);
  });
});

describe('POST /undo（Scenario 2.3）', () => {
  it('撤销最近一次保存：恢复上一版正文并移除本次版本', async () => {
    const h = harness({ versions: ['v1', 'v2', 'v3'] });
    const res = await h.post('/undo', { version: 3 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ restoredVersion: 2, content: 'v2' });
    expect(h.profile.content).toBe('v2');
    expect((await (await h.get('/versions')).json()).currentVersion).toBe(2);
    expect((await h.get('/versions/3')).status).toBe(404);
  });

  it('只能撤销最近一次保存；没有上一版 → 400', async () => {
    const h = harness({ versions: ['v1', 'v2'] });
    expect((await h.post('/undo', { version: 1 })).status).toBe(400);
    const single = harness({ versions: ['v1'] });
    expect((await single.post('/undo', { version: 1 })).status).toBe(400);
  });
});
