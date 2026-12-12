/**
 * GET /api/sync/diff-pair 只读对比接口测试（refine-intake-v2 T2）
 *
 * 三条契约：
 * - 两个绝对路径都在用户目录下且存在 → 200，返回两侧内容
 * - 越界（相对路径 / 不在 homedir 下）→ 403
 * - 任一文件不存在 → 404
 * - 只读：调用前后文件内容与 mtime 不变
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Hono } from 'hono';
import { mkdtempSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { syncRoutes } from '../../../src/server/routes/sync.js';

function buildApp(): Hono {
  const app = new Hono();
  app.route('/api/sync', syncRoutes);
  return app;
}

interface DiffPairBody {
  leftPath: string;
  rightPath: string;
  leftContent: string;
  rightContent: string;
  truncated: { left: boolean; right: boolean };
}

let dir: string;
let leftFile: string;
let rightFile: string;

beforeAll(() => {
  // 必须落在 homedir 下才可能通过越界校验
  dir = mkdtempSync(join(homedir(), '.assetplex-diff-pair-'));
  leftFile = join(dir, 'left.md');
  rightFile = join(dir, 'right.md');
  writeFileSync(leftFile, '# 左侧\nA\n', 'utf-8');
  writeFileSync(rightFile, '# 右侧\nB\n', 'utf-8');
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/sync/diff-pair', () => {
  it('两个路径都在用户目录下：返回两侧内容，不写盘', async () => {
    const before = statSync(leftFile).mtimeMs;
    const res = await buildApp().request(
      `/api/sync/diff-pair?leftPath=${encodeURIComponent(leftFile)}&rightPath=${encodeURIComponent(rightFile)}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as DiffPairBody;
    expect(body.leftPath).toBe(leftFile);
    expect(body.rightPath).toBe(rightFile);
    expect(body.leftContent).toContain('# 左侧');
    expect(body.rightContent).toContain('# 右侧');
    expect(body.truncated).toEqual({ left: false, right: false });
    expect(readFileSync(leftFile, 'utf-8')).toBe('# 左侧\nA\n');
    expect(statSync(leftFile).mtimeMs).toBe(before);
  });

  it('越界路径返回 403：相对路径与用户目录之外', async () => {
    const outside = resolve(homedir(), '..', 'assetplex-outside', 'x.md');
    const relative = 'relative/asset.md';

    const resOutside = await buildApp().request(
      `/api/sync/diff-pair?leftPath=${encodeURIComponent(outside)}&rightPath=${encodeURIComponent(rightFile)}`,
    );
    expect(resOutside.status).toBe(403);

    const resRelative = await buildApp().request(
      `/api/sync/diff-pair?leftPath=${encodeURIComponent(relative)}&rightPath=${encodeURIComponent(rightFile)}`,
    );
    expect(resRelative.status).toBe(403);
  });

  it('任一文件不存在返回 404', async () => {
    const missing = join(dir, 'missing.md');
    const res = await buildApp().request(
      `/api/sync/diff-pair?leftPath=${encodeURIComponent(leftFile)}&rightPath=${encodeURIComponent(missing)}`,
    );
    expect(res.status).toBe(404);
  });

  it('缺少参数返回 400', async () => {
    const res = await buildApp().request(`/api/sync/diff-pair?leftPath=${encodeURIComponent(leftFile)}`);
    expect(res.status).toBe(400);
  });
});
