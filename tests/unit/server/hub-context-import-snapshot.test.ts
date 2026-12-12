/**
 * server 侧把入库快照接到资产版本存储（refine-intake-v2 T3）
 *
 * 走真实 hubContext 装配：覆盖入库后能在 governance/versions 下读到旧版正文。
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeAssetVersionKey } from '../../../src/core/asset-version.js';
import type { ImportItem } from '../../../src/core/types.js';

let testDir: string;
let originalAssetPlexDir: string | undefined;
let sourcePath: string;

beforeAll(() => {
  testDir = mkdtempSync(join(tmpdir(), 'assetplex-hub-snapshot-'));
  originalAssetPlexDir = process.env.ASSETPLEX_DIR;
  process.env.ASSETPLEX_DIR = testDir;

  mkdirSync(join(testDir, 'rules'), { recursive: true });
  writeFileSync(join(testDir, 'rules', 'demo-rule.md'), '旧版正文\n', 'utf-8');

  const toolDir = join(testDir, 'tool-out');
  mkdirSync(toolDir, { recursive: true });
  sourcePath = join(toolDir, 'demo-rule.md');
  writeFileSync(sourcePath, '新版正文\n', 'utf-8');
});

afterAll(() => {
  if (originalAssetPlexDir === undefined) {
    delete process.env.ASSETPLEX_DIR;
  } else {
    process.env.ASSETPLEX_DIR = originalAssetPlexDir;
  }
  rmSync(testDir, { recursive: true, force: true });
});

describe('hubContext 装配的 SyncEngine', () => {
  it('覆盖入库前留下旧版快照，可在版本目录里找回', async () => {
    const { hubContext } = await import('../../../src/server/lib/hub-context.js');
    const item: ImportItem = {
      tool: 'demo-tool',
      absolutePath: sourcePath,
      hubTargetPath: 'rules/demo-rule.md',
      category: 'rule',
      conflict: 'differs',
      strategy: 'overwrite',
    };

    const result = await hubContext.getEngine().executeImport({ items: [item] });

    expect(result.items[0].status).toBe('overwritten');
    expect(result.items[0].snapshot).toEqual({ version: 1 });

    const versionDir = join(
      testDir,
      'governance',
      'versions',
      encodeAssetVersionKey('rules/demo-rule.md'),
      '1',
    );
    expect(existsSync(join(versionDir, 'meta.json'))).toBe(true);
    expect(readFileSync(join(versionDir, 'content'), 'utf-8')).toBe('旧版正文\n');
    expect(readFileSync(join(testDir, 'rules', 'demo-rule.md'), 'utf-8')).toBe('新版正文\n');
  });
});
