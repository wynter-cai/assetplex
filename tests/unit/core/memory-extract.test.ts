/**
 * 记忆抽取预览测试（redesign-asset-lifecycle T20）
 *
 * spec: asset-lifecycle.spec.md Scenario H3 — 把一条记忆分发到另一工具前，
 * 展示抽取后的规范化内容、目标格式与将写入的绝对路径；明确标注「预览，不写入」；
 * 目标工具不支持记忆时给出具体原因并禁用选择。
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BaseAdapter } from '../../../src/core/adapters/base.js';
import type { HubConfig } from '../../../src/core/config.js';
import type { HubItem, SyncTarget } from '../../../src/core/types.js';
import { extractMemoryPreview } from '../../../src/core/memory-extract.js';

/** 分发链路声明了 memory 目录映射的假适配器（布局与 workbuddy 一致） */
class MemoryToolAdapter extends BaseAdapter {
  readonly name = 'memorytool';
  readonly displayName = 'Memory Tool';
  protected defaultConfigDir = '';
  protected signatureFiles = ['sig.txt'];
  protected supportedTargets: string[] = [];

  constructor(private readonly dir: string) {
    super();
  }

  override getConfigDir(): string {
    return this.dir;
  }

  targets(): SyncTarget[] {
    return [];
  }

  override resolveHubItems(
    _hubConfig: HubConfig,
    hubRoot: string,
  ): Array<{ item: HubItem; target: SyncTarget }> {
    return [
      {
        item: {
          type: 'memory',
          relativePath: 'memory',
          absolutePath: resolve(hubRoot, 'memory'),
        } as HubItem,
        target: {
          tool: this.name,
          targetPath: resolve(this.dir, 'memory'),
          strategy: 'symlink',
          isDirectory: true,
        } as SyncTarget,
      },
    ];
  }
}

/** 分发链路只有 rule、没有 memory 映射的假适配器（布局与 claude-code/codex/qoder 一致） */
class NoMemoryToolAdapter extends BaseAdapter {
  readonly name = 'nomemorytool';
  readonly displayName = 'No Memory Tool';
  protected defaultConfigDir = '';
  protected signatureFiles = ['sig.txt'];
  protected supportedTargets: string[] = [];

  constructor(private readonly dir: string) {
    super();
  }

  override getConfigDir(): string {
    return this.dir;
  }

  targets(): SyncTarget[] {
    return [];
  }

  override resolveHubItems(
    _hubConfig: HubConfig,
    hubRoot: string,
  ): Array<{ item: HubItem; target: SyncTarget }> {
    return [
      {
        item: {
          type: 'rule',
          relativePath: 'rules',
          absolutePath: resolve(hubRoot, 'rules'),
        } as HubItem,
        target: {
          tool: this.name,
          targetPath: resolve(this.dir, 'rules'),
          strategy: 'symlink',
          isDirectory: true,
        } as SyncTarget,
      },
    ];
  }
}

describe('记忆抽取预览（redesign-asset-lifecycle T20）', () => {
  let hubDir: string;
  let toolDir: string;
  let originalAssetPlexDir: string | undefined;

  beforeEach(() => {
    hubDir = mkdtempSync(join(tmpdir(), 'assetplex-memx-hub-'));
    toolDir = mkdtempSync(join(tmpdir(), 'assetplex-memx-tool-'));
    originalAssetPlexDir = process.env.ASSETPLEX_DIR;
    process.env.ASSETPLEX_DIR = hubDir;
  });

  afterEach(() => {
    if (originalAssetPlexDir === undefined) delete process.env.ASSETPLEX_DIR;
    else process.env.ASSETPLEX_DIR = originalAssetPlexDir;
    rmSync(hubDir, { recursive: true, force: true });
    rmSync(toolDir, { recursive: true, force: true });
  });

  function writeHub(relPosix: string, content: string): void {
    const abs = join(hubDir, ...relPosix.split('/'));
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, content, 'utf-8');
  }

  it('支持记忆的工具：返回规范化预览文本、目标格式与分发链路目标路径', () => {
    writeHub('memory/notes.md', '# 记事\n\n- 偏好 A\n');
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/notes.md', tool: 'memorytool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(true);
    expect(preview.reason).toBeUndefined();
    expect(preview.targetPath).toBe(resolve(toolDir, 'memory', 'notes.md'));
    expect(preview.targetFormat).toBe('markdown');
    expect(preview.strategy).toBe('symlink');
    expect(preview.previewText).toBe('# 记事\n\n- 偏好 A\n');
    expect(preview.marker).toBe('预览，不写入');
    expect(preview.tool).toBe('memorytool');
    expect(preview.hubRelativePath).toBe('memory/notes.md');
  });

  it('目标路径复用分发链路映射，按 Hub 内相对路径拼接子目录文件', () => {
    writeHub('memory/team/decisions.md', '内容');
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/team/decisions.md', tool: 'memorytool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(true);
    expect(preview.targetPath).toBe(resolve(toolDir, 'memory', 'team', 'decisions.md'));
  });

  it('规范化：去 BOM、CRLF 归一为 LF、去行尾空白、收敛尾部换行', () => {
    writeHub('memory/messy.md', '\uFEFF# 标题   \r\n\r\n正文\t\r\n\r\n\r\n');
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/messy.md', tool: 'memorytool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.previewText).toBe('# 标题\n\n正文\n');
  });

  it('目标工具分发链路无记忆映射：给出具体原因并禁用', () => {
    writeHub('memory/notes.md', '# 记事');
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/notes.md', tool: 'nomemorytool' },
      { adapters: [new NoMemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(false);
    expect(preview.reason).toContain('记忆');
    expect(preview.reason).toContain('No Memory Tool');
    expect(preview.targetPath).toBeUndefined();
    expect(preview.previewText).toBeUndefined();
    expect(preview.marker).toBe('预览，不写入');
  });

  it('适配器不存在：给出具体原因并禁用', () => {
    writeHub('memory/notes.md', '# 记事');
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/notes.md', tool: 'ghosttool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(false);
    expect(preview.reason).toContain('ghosttool');
    expect(preview.targetPath).toBeUndefined();
    expect(preview.previewText).toBeUndefined();
  });

  it('Hub 记忆源不存在：给出具体原因并禁用', () => {
    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/ghost.md', tool: 'memorytool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(false);
    expect(preview.reason).toContain('memory/ghost.md');
    expect(preview.targetPath).toBeUndefined();
    expect(preview.previewText).toBeUndefined();
  });

  it('零写入：预览不创建目标目录与文件，Hub 源内容不变', () => {
    writeHub('memory/notes.md', '# 记事');
    const before = readFileSync(join(hubDir, 'memory', 'notes.md'), 'utf-8');

    const preview = extractMemoryPreview(
      { hubRelativePath: 'memory/notes.md', tool: 'memorytool' },
      { adapters: [new MemoryToolAdapter(toolDir)] },
    );

    expect(preview.supported).toBe(true);
    expect(existsSync(preview.targetPath ?? '')).toBe(false);
    expect(existsSync(resolve(toolDir, 'memory'))).toBe(false);
    expect(readFileSync(join(hubDir, 'memory', 'notes.md'), 'utf-8')).toBe(before);
  });
});
