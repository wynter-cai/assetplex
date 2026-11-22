import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { homedir } from 'node:os';
import { join, resolve, normalize } from 'node:path';
import {
  expandHome,
  getHubRoot,
  hubPath,
  describeHubRoot,
  resetHubRootCache,
  readVaultRootPointer,
  writeVaultRootPointer,
} from '../../../src/utils/paths.js';

describe('paths utils', () => {
  let originalAssetPlexDir: string | undefined;
  let originalPointer: string | undefined;
  let tempDir: string;
  let pointerPath: string;

  beforeEach(() => {
    originalAssetPlexDir = process.env.ASSETPLEX_DIR;
    originalPointer = process.env.ASSETPLEX_ROOT_POINTER;
    // 指针文件隔离到临时目录：避免读到本机真实配置，测试互不影响
    tempDir = mkdtempSync(join(tmpdir(), 'assetplex-paths-'));
    pointerPath = join(tempDir, 'vault-root.json');
    process.env.ASSETPLEX_ROOT_POINTER = pointerPath;
    resetHubRootCache();
  });

  afterEach(() => {
    if (originalAssetPlexDir === undefined) {
      delete process.env.ASSETPLEX_DIR;
    } else {
      process.env.ASSETPLEX_DIR = originalAssetPlexDir;
    }
    if (originalPointer === undefined) {
      delete process.env.ASSETPLEX_ROOT_POINTER;
    } else {
      process.env.ASSETPLEX_ROOT_POINTER = originalPointer;
    }
    resetHubRootCache();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('expandHome', () => {
    it('空字符串原样返回', () => {
      expect(expandHome('')).toBe('');
    });

    it('~ 返回 home 目录', () => {
      expect(expandHome('~')).toBe(homedir());
    });

    it('~/path 展开 ~ 为 home 目录', () => {
      const expanded = expandHome('~/documents/file.txt');
      expect(expanded).toBe(resolve(homedir(), 'documents/file.txt'));
    });

    it('~\\path (Windows 反斜杠) 展开 ~ 为 home 目录', () => {
      const expanded = expandHome('~\\documents\\file.txt');
      expect(expanded).toBe(resolve(homedir(), 'documents\\file.txt'));
    });

    it('~username 形式原样返回（Windows 不支持）', () => {
      expect(expandHome('~alice/documents')).toBe('~alice/documents');
    });

    it('普通路径调用 normalize', () => {
      expect(expandHome('/usr/local/bin')).toBe(normalize('/usr/local/bin'));
      expect(expandHome('./relative/path')).toBe(normalize('./relative/path'));
    });
  });

  describe('getHubRoot', () => {
    it('无环境变量、无指针时返回默认位置', () => {
      delete process.env.ASSETPLEX_DIR;
      expect(getHubRoot()).toBe(resolve(homedir(), '.assetplex'));
    });

    it('ASSETPLEX_DIR 环境变量覆盖默认路径', () => {
      process.env.ASSETPLEX_DIR = '/custom/hub/path';
      // Windows 上 normalize 会把 / 转为 \
      const result = getHubRoot();
      expect(result.replace(/\\/g, '/')).toBe('/custom/hub/path');
    });

    it('ASSETPLEX_DIR 支持 ~/ 展开', () => {
      process.env.ASSETPLEX_DIR = '~/my-hub';
      expect(getHubRoot()).toBe(resolve(homedir(), 'my-hub'));
    });

    it('指针文件生效：读写都指向指针里的目录', () => {
      delete process.env.ASSETPLEX_DIR;
      writeFileSync(pointerPath, JSON.stringify({ root: join(tempDir, 'vault') }), 'utf-8');
      resetHubRootCache();

      expect(readVaultRootPointer()).toBe(join(tempDir, 'vault'));
      expect(getHubRoot()).toBe(resolve(tempDir, 'vault'));
      expect(describeHubRoot().source).toBe('pointer');
    });

    it('环境变量优先于指针文件', () => {
      process.env.ASSETPLEX_DIR = join(tempDir, 'env-vault');
      writeFileSync(pointerPath, JSON.stringify({ root: join(tempDir, 'pointer-vault') }), 'utf-8');
      resetHubRootCache();

      expect(getHubRoot()).toBe(resolve(tempDir, 'env-vault'));
      expect(describeHubRoot().source).toBe('env');
    });

    it('指针文件损坏时回退默认位置', () => {
      delete process.env.ASSETPLEX_DIR;
      writeFileSync(pointerPath, '{not-json', 'utf-8');
      resetHubRootCache();

      expect(readVaultRootPointer()).toBeNull();
      expect(getHubRoot()).toBe(resolve(homedir(), '.assetplex'));
    });

    it('writeVaultRootPointer 写入后立即生效', () => {
      delete process.env.ASSETPLEX_DIR;
      writeVaultRootPointer(join(tempDir, 'new-vault'));
      expect(getHubRoot()).toBe(resolve(tempDir, 'new-vault'));
      expect(describeHubRoot().source).toBe('pointer');
    });
  });

  describe('hubPath', () => {
    it('拼接 Hub 根目录与子路径', () => {
      delete process.env.ASSETPLEX_DIR;
      const result = hubPath('identity', 'profile.md');
      expect(result).toBe(resolve(homedir(), '.assetplex', 'identity', 'profile.md'));
    });

    it('无参数返回 Hub 根目录', () => {
      delete process.env.ASSETPLEX_DIR;
      expect(hubPath()).toBe(resolve(homedir(), '.assetplex'));
    });

    it('受 ASSETPLEX_DIR 影响', () => {
      process.env.ASSETPLEX_DIR = '/custom';
      const result = hubPath('file.txt');
      expect(result.replace(/\\/g, '/')).toBe(resolve('/custom', 'file.txt').replace(/\\/g, '/'));
    });
  });
});
