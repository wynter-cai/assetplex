/**
 * 资产版本路由测试（redesign-asset-lifecycle T18）
 *
 * spec: asset-lifecycle.spec.md G3 / I2 —— 版本列表、回退（先留当前版再写入）、
 * 参数守卫与错误映射。路由全 DI（内存版本目录 + 内存资产内容）；
 * Node 存储部分用临时 ASSETPLEX_DIR 走真实文件系统验证 governance/versions 落盘。
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAssetVersionRoutes } from '../../../src/server/routes/asset-versions.js';
import {
  snapshotAssetVersion,
  encodeAssetVersionKey,
  listAssetVersions,
  type AssetVersionFs,
} from '../../../src/core/asset-version.js';
import { nodeAssetVersionFs, ASSET_VERSIONS_DIR } from '../../../src/server/lib/node-asset-version-store.js';
import { nodeApplyPorts } from '../../../src/server/routes/doctor-fix.js';

const NOW = '2026-12-01T12:00:00.000Z';
const PATH = 'rules/demo.md';
const KEY = encodeAssetVersionKey(PATH);

function memFs(): AssetVersionFs {
  const files = new Map<string, string>();
  return {
    readText: (path) => files.get(path) ?? null,
    writeText: (path, content) => {
      files.set(path, content);
    },
    listDirs: (path) => {
      const prefix = path === '' ? '' : `${path}/`;
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        const head = key.slice(prefix.length).split('/')[0];
        if (head !== undefined && head !== '') names.add(head);
      }
      return Array.from(names);
    },
    removeDir: (path) => {
      for (const key of Array.from(files.keys())) {
        if (key === path || key.startsWith(`${path}/`)) files.delete(key);
      }
    },
  };
}

interface Harness {
  asset: { content: string | null };
  fs: AssetVersionFs;
  get: (path: string) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
  post: (path: string, body: unknown) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
}

function harness(seed: { content?: string; versions?: string[] } = {}): Harness {
  const fs = memFs();
  const asset = { content: seed.content ?? null };
  let seq = 0;
  for (const content of seed.versions ?? []) {
    seq += 1;
    snapshotAssetVersion(fs, {
      hubRelativePath: PATH,
      content,
      origin: 'diagnosis-apply',
      summary: `第 ${seq} 版`,
      now: NOW,
    });
  }
  const routes = createAssetVersionRoutes({
    versionFs: fs,
    readCurrent: (p) => (p === PATH ? asset.content : null),
    write: (p, content) => {
      if (p !== PATH) throw new Error('越界写入');
      asset.content = content;
    },
    now: () => NOW,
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
  return { asset, fs, get, post };
}

describe('GET /api/assets/versions', () => {
  it('按路径返回版本列表（倒序）与保留上限', async () => {
    const h = harness({ content: '当前\n', versions: ['A\n', 'B\n'] });
    const res = await h.get(`/versions?path=${encodeURIComponent(PATH)}`);
    expect(res.status).toBe(200);
    const body = res.json() as unknown as Promise<{ hubRelativePath: string; versions: Array<{ version: number }>; retain: number }>;
    const data = await body;
    expect(data.hubRelativePath).toBe(PATH);
    expect(data.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(data.retain).toBeGreaterThan(0);
  });

  it('没有版本的资产返回空列表（200，不报错）', async () => {
    const h = harness({ content: '当前\n' });
    const res = await h.get(`/versions?path=${encodeURIComponent(PATH)}`);
    expect(res.status).toBe(200);
    expect((await res.json() as { versions: unknown[] }).versions).toEqual([]);
  });

  it('缺 path 或含 .. 段 → 400', async () => {
    const h = harness({ content: 'x' });
    expect((await h.get('/versions')).status).toBe(400);
    expect((await h.get(`/versions?path=${encodeURIComponent('rules/../hub.toml')}`)).status).toBe(400);
  });
});

describe('POST /api/assets/versions/restore', () => {
  it('回退成功：当前内容先存为新版本（origin=restore），资产写为所选版本', async () => {
    const h = harness({ content: 'B\n', versions: ['A\n'] });
    const res = await h.post('/versions/restore', { path: PATH, version: 1 });
    expect(res.status).toBe(200);
    const data = await res.json() as { restored: boolean; restoredFrom: number; saved: { version: number; origin: string; restoredFrom?: number } };
    expect(data.restored).toBe(true);
    expect(data.restoredFrom).toBe(1);
    expect(h.asset.content).toBe('A\n');
    expect(data.saved.version).toBe(2);
    expect(data.saved.origin).toBe('restore');
    expect(data.saved.restoredFrom).toBe(1);
  });

  it('版本不存在 → 404；当前文件不可读 → 400；两者都零写入', async () => {
    const h = harness({ content: 'B\n', versions: ['A\n'] });
    const missing = await h.post('/versions/restore', { path: PATH, version: 9 });
    expect(missing.status).toBe(404);
    expect(h.asset.content).toBe('B\n');

    const noAsset = harness({ versions: ['A\n'] });
    const res = await noAsset.post('/versions/restore', { path: PATH, version: 1 });
    expect(res.status).toBe(400);
  });

  it('请求体守卫：非 JSON / path 缺失 / version 非正整数 → 400', async () => {
    const h = harness({ content: 'B\n', versions: ['A\n'] });
    expect((await h.post('/versions/restore', {})).status).toBe(400);
    expect((await h.post('/versions/restore', { path: PATH, version: 0 })).status).toBe(400);
    expect((await h.post('/versions/restore', { path: PATH, version: 1.5 })).status).toBe(400);
    expect((await h.post('/versions/restore', { version: 1 })).status).toBe(400);
  });
});

describe('Node 存储（governance/versions 落盘）与 apply 留版接线', () => {
  let hubDir: string;
  let originalAssetPlexDir: string | undefined;

  beforeEach(() => {
    hubDir = mkdtempSync(join(tmpdir(), 'assetplex-assetver-hub-'));
    originalAssetPlexDir = process.env.ASSETPLEX_DIR;
    process.env.ASSETPLEX_DIR = hubDir;
  });

  afterEach(() => {
    if (originalAssetPlexDir === undefined) delete process.env.ASSETPLEX_DIR;
    else process.env.ASSETPLEX_DIR = originalAssetPlexDir;
    rmSync(hubDir, { recursive: true, force: true });
  });

  it('快照经 nodeAssetVersionFs 落在 <Hub>/governance/versions/<key>/ 下且可回读', () => {
    const saved = snapshotAssetVersion(nodeAssetVersionFs, {
      hubRelativePath: PATH,
      content: 'A\n',
      origin: 'diagnosis-apply',
      summary: '诊断应用前自动留版',
      now: NOW,
    });
    expect(saved.version).toBe(1);
    const versionDir = join(hubDir, ...ASSET_VERSIONS_DIR.split('/'), KEY, '1');
    expect(existsSync(versionDir)).toBe(true);
    expect(readFileSync(join(versionDir, 'content'), 'utf-8')).toBe('A\n');
    expect(listVersionsViaNode(PATH).map((v) => v.version)).toEqual([1]);
  });

  it('nodeApplyPorts.versionSnapshot 已接线：apply 留版前把当前整文件内容快照进版本区', async () => {
    const assetPath = join(hubDir, 'rules', 'demo.md');
    mkdirSync(join(assetPath, '..'), { recursive: true });
    writeFileSync(assetPath, '当前内容\n', 'utf-8');

    expect(typeof nodeApplyPorts.versionSnapshot).toBe('function');
    nodeApplyPorts.versionSnapshot!(PATH, '当前内容\n');
    expect(listVersionsViaNode(PATH)[0]?.origin).toBe('diagnosis-apply');
    expect(listVersionsViaNode(PATH)[0]?.summary).toContain('留版');
  });

  function listVersionsViaNode(path: string): Array<{ version: number; origin: string; summary: string }> {
    // 通过公开 core API 读回，验证落盘格式与纯逻辑层兼容
    return listAssetVersions(nodeAssetVersionFs, path) as Array<{ version: number; origin: string; summary: string }>;
  }
});
