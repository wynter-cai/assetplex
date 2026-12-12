import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SyncEngine, type ImportSnapshotInput } from '../../../src/core/sync-engine.js';
import { HubConfigSchema } from '../../../src/core/config.js';
import type { HubConfig } from '../../../src/core/config.js';
import type { ImportItem } from '../../../src/core/types.js';

/**
 * 入库覆盖前留旧版快照（refine-intake-v2 T3）
 * spec: 设计文档/changes/refine-intake-v2/specs/04-overwrite-snapshot.spec.md
 */
describe('SyncEngine.executeImport 覆盖前快照', () => {
  let testDir: string;
  let originalAssetPlexDir: string | undefined;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'assetplex-import-snapshot-'));
    originalAssetPlexDir = process.env.ASSETPLEX_DIR;
    process.env.ASSETPLEX_DIR = testDir;
  });

  afterEach(() => {
    if (originalAssetPlexDir === undefined) {
      delete process.env.ASSETPLEX_DIR;
    } else {
      process.env.ASSETPLEX_DIR = originalAssetPlexDir;
    }
    rmSync(testDir, { recursive: true, force: true });
  });

  function makeTestConfig(): HubConfig {
    return HubConfigSchema.parse({
      hub: { version: '1.0', default_sync_strategy: 'symlink' },
      tools: {},
    });
  }

  function makeFiles(existingContent: string | null, sourceContent: string): string {
    if (existingContent !== null) {
      mkdirSync(join(testDir, 'rules'), { recursive: true });
      writeFileSync(join(testDir, 'rules', 'demo-rule.md'), existingContent, 'utf-8');
    }
    const toolDir = join(testDir, 'tool-out');
    mkdirSync(toolDir, { recursive: true });
    const sourcePath = join(toolDir, 'demo-rule.md');
    writeFileSync(sourcePath, sourceContent, 'utf-8');
    return sourcePath;
  }

  function makeItem(sourcePath: string, strategy: ImportItem['strategy']): ImportItem {
    return {
      tool: 'demo-tool',
      absolutePath: sourcePath,
      hubTargetPath: 'rules/demo-rule.md',
      category: 'rule',
      conflict: 'differs',
      strategy,
    };
  }

  function recordingSnapshotter(calls: ImportSnapshotInput[]) {
    return (input: ImportSnapshotInput): { version: number } => {
      calls.push(input);
      return { version: calls.length };
    };
  }

  it('strategy=overwrite：写入前把箱内旧内容存成快照，结果带版本号', async () => {
    const sourcePath = makeFiles('旧内容\n', '新内容\n');
    const calls: ImportSnapshotInput[] = [];
    const engine = new SyncEngine(makeTestConfig(), [], recordingSnapshotter(calls));

    const result = await engine.executeImport({ items: [makeItem(sourcePath, 'overwrite')] });

    expect(calls).toEqual([{ hubTargetPath: 'rules/demo-rule.md', content: '旧内容\n' }]);
    expect(result.items[0].status).toBe('overwritten');
    expect(result.items[0].snapshot).toEqual({ version: 1 });
    expect(result.items[0].snapshotWarning).toBeUndefined();
    expect(readFileSync(join(testDir, 'rules', 'demo-rule.md'), 'utf-8')).toBe('新内容\n');
  });

  it('strategy=merge（覆盖已有文件）同样先快照', async () => {
    const sourcePath = makeFiles('HUB-MARKER\n', 'SOURCE-MARKER\n');
    const calls: ImportSnapshotInput[] = [];
    const engine = new SyncEngine(makeTestConfig(), [], recordingSnapshotter(calls));

    const result = await engine.executeImport({ items: [makeItem(sourcePath, 'merge')] });

    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain('HUB-MARKER');
    expect(result.items[0].status).toBe('merged');
    expect(result.items[0].snapshot).toEqual({ version: 1 });
  });

  it('箱内没有同名文件：不快照、结果不带快照标识', async () => {
    const sourcePath = makeFiles(null, '新内容\n');
    const calls: ImportSnapshotInput[] = [];
    const engine = new SyncEngine(makeTestConfig(), [], recordingSnapshotter(calls));

    const result = await engine.executeImport({ items: [makeItem(sourcePath, 'overwrite')] });

    expect(calls).toHaveLength(0);
    expect(result.items[0].status).toBe('created');
    expect(result.items[0].snapshot).toBeUndefined();
  });

  it('快照失败只给警告，写入照常完成', async () => {
    const sourcePath = makeFiles('旧内容\n', '新内容\n');
    const engine = new SyncEngine(makeTestConfig(), [], () => {
      throw new Error('磁盘只读');
    });

    const result = await engine.executeImport({ items: [makeItem(sourcePath, 'overwrite')] });

    expect(result.items[0].status).toBe('overwritten');
    expect(result.items[0].snapshot).toBeUndefined();
    expect(result.items[0].snapshotWarning).toContain('磁盘只读');
    expect(result.errors).toBe(0);
    expect(readFileSync(join(testDir, 'rules', 'demo-rule.md'), 'utf-8')).toBe('新内容\n');
  });

  it('同批次同一路径只快照一次，保留最初旧版', async () => {
    const sourcePath = makeFiles('最初旧版\n', '第一次写入\n');
    const secondSource = join(testDir, 'tool-out', 'second.md');
    writeFileSync(secondSource, '第二次写入\n', 'utf-8');
    const calls: ImportSnapshotInput[] = [];
    const engine = new SyncEngine(makeTestConfig(), [], recordingSnapshotter(calls));

    const result = await engine.executeImport({
      items: [makeItem(sourcePath, 'overwrite'), makeItem(secondSource, 'overwrite')],
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].content).toBe('最初旧版\n');
    expect(result.items[0].snapshot).toEqual({ version: 1 });
    expect(result.items[1].snapshot).toBeUndefined();
  });

  it('未接入快照能力时静默跳过（CLI 直接调引擎不受影响）', async () => {
    const sourcePath = makeFiles('旧内容\n', '新内容\n');
    const engine = new SyncEngine(makeTestConfig(), []);

    const result = await engine.executeImport({ items: [makeItem(sourcePath, 'overwrite')] });

    expect(result.items[0].status).toBe('overwritten');
    expect(result.items[0].snapshot).toBeUndefined();
    expect(result.items[0].snapshotWarning).toBeUndefined();
  });
});
