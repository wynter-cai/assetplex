/**
 * 收纳重复识别与部分失败测试（redesign-asset-lifecycle T6，spec B3/B4）
 *
 * - 内容相同 → 已在箱内（默认不勾）；同名不同内容 → 重名（不得覆盖）
 * - 5 项里 1 项写入失败：其余 4 项入库、失败项留可读原因、可只重试失败项
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  classifyIntakeItem,
  buildIntakeDecisions,
  type IntakeDedupeInput,
  type IntakeHashReader,
} from '../../../src/core/import-dedupe.js';
import { SyncEngine } from '../../../src/core/sync-engine.js';
import { HubConfigSchema } from '../../../src/core/config.js';
import type { HubConfig } from '../../../src/core/config.js';
import type { ImportItem } from '../../../src/core/types.js';

function makeInput(over: Partial<IntakeDedupeInput> = {}): IntakeDedupeInput {
  return {
    tool: 'demo-tool',
    hubTargetPath: 'skills/demo-skill/SKILL.md',
    absolutePath: 'd:/demo/toolA/skills/demo-skill/SKILL.md',
    category: 'skill',
    ...over,
  };
}

describe('收纳重复识别（B3）', () => {
  const hashes = new Map<string, string>();
  const readHash: IntakeHashReader = (path) => hashes.get(path);

  beforeEach(() => {
    hashes.clear();
  });

  it('箱内没有同名文件时判定为可收进', () => {
    hashes.set('d:/demo/toolA/skills/demo-skill/SKILL.md', 'hash-source');
    const decision = classifyIntakeItem(makeInput(), readHash, () => undefined);

    expect(decision.disposition).toBe('new');
  });

  it('内容哈希相同时判定「已在箱内」（默认不勾由前端落实）', () => {
    hashes.set('d:/demo/toolA/skills/demo-skill/SKILL.md', 'same-hash');
    hashes.set('d:/demo/vault/skills/demo-skill/SKILL.md', 'same-hash');

    const decision = classifyIntakeItem(
      makeInput(),
      readHash,
      () => 'd:/demo/vault/skills/demo-skill/SKILL.md',
    );

    expect(decision.disposition).toBe('already-in-vault');
    expect(decision.reason).toContain('相同');
  });

  it('同名但内容不同判定「重名」，不得覆盖', () => {
    hashes.set('d:/demo/toolA/skills/demo-skill/SKILL.md', 'hash-source');
    hashes.set('d:/demo/vault/skills/demo-skill/SKILL.md', 'hash-vault');

    const decision = classifyIntakeItem(
      makeInput(),
      readHash,
      () => 'd:/demo/vault/skills/demo-skill/SKILL.md',
    );

    expect(decision.disposition).toBe('name-conflict');
    expect(decision.reason).toContain('改名');
  });

  it('读不到哈希时不宣称内容相同，按重名保守处理', () => {
    const decision = classifyIntakeItem(
      makeInput(),
      readHash,
      () => 'd:/demo/vault/skills/demo-skill/SKILL.md',
    );

    expect(decision.disposition).toBe('name-conflict');
  });

  it('批量判定：逐项给出 disposition，不丢条目', () => {
    hashes.set('d:/demo/toolA/skills/demo-skill/SKILL.md', 'same-hash');
    hashes.set('d:/demo/vault/skills/demo-skill/SKILL.md', 'same-hash');
    const second = makeInput({
      hubTargetPath: 'skills/other-skill/SKILL.md',
      absolutePath: 'd:/demo/toolA/skills/other-skill/SKILL.md',
    });
    hashes.set(second.absolutePath, 'source-only');

    const decisions = buildIntakeDecisions(
      [makeInput(), second],
      readHash,
      (path) => (path === 'skills/demo-skill/SKILL.md'
        ? 'd:/demo/vault/skills/demo-skill/SKILL.md'
        : undefined),
    );

    expect(decisions).toHaveLength(2);
    expect(decisions[0].disposition).toBe('already-in-vault');
    expect(decisions[1].disposition).toBe('new');
  });
});

describe('executeImport 部分失败（B4）', () => {
  let testDir: string;
  let originalAssetPlexDir: string | undefined;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'assetplex-intake-'));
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

  function makeConfig(): HubConfig {
    return HubConfigSchema.parse({
      hub: { version: '1.0', default_sync_strategy: 'symlink' },
      tools: {},
    });
  }

  it('5 项中 1 项源文件不存在：其余 4 项入库，失败项留可读原因，可只重试失败项', async () => {
    const toolDir = join(testDir, 'tool-in');
    mkdirSync(toolDir, { recursive: true });
    const engine = new SyncEngine(makeConfig(), []);

    const items: ImportItem[] = Array.from({ length: 5 }, (_, index) => ({
      tool: 'demo-tool',
      absolutePath: join(toolDir, `item-${index + 1}.md`),
      hubTargetPath: `rules/item-${index + 1}.md`,
      category: 'rule',
      conflict: 'none',
    }));
    for (const item of items.slice(0, 4)) {
      writeFileSync(item.absolutePath, `# 内容 ${item.hubTargetPath}\n`, 'utf-8');
    }
    // 第 5 项源文件刻意缺失，模拟权限/读取失败

    const first = await engine.executeImport({ items });
    expect(first.created).toBe(4);
    expect(first.errors).toBe(1);
    expect(first.success).toBe(false);
    const failed = first.items.filter((entry) => entry.status === 'error');
    expect(failed).toHaveLength(1);
    expect(failed[0].hubTargetPath).toBe('rules/item-5.md');
    expect(failed[0].message).toBeTruthy();
    for (const item of items.slice(0, 4)) {
      expect(existsSync(join(testDir, item.hubTargetPath))).toBe(true);
    }

    // 只重试失败项：补上源文件后单独重发，已成功项内容不被回滚
    const before = readFileSync(join(testDir, 'rules/item-1.md'), 'utf-8');
    writeFileSync(items[4].absolutePath, '# 重试内容\n', 'utf-8');
    const retry = await engine.executeImport({ items: [items[4]] });
    expect(retry.created).toBe(1);
    expect(retry.errors).toBe(0);
    expect(readFileSync(join(testDir, 'rules/item-5.md'), 'utf-8')).toBe('# 重试内容\n');
    expect(readFileSync(join(testDir, 'rules/item-1.md'), 'utf-8')).toBe(before);
  });
});
