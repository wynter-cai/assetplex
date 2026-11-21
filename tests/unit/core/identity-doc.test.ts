/**
 * 主档案解析（redesign-identity-workbench T3）
 *
 * spec: specs/identity-workbench.spec.md Scenario 1.3（空态）/ 1.4（补充来源不并列）
 * 与「定义」：一期主档案为 identity/profile.md，其余同目录文件只做来源说明。
 */

import { describe, it, expect } from 'vitest';
import {
  MAIN_PROFILE_PATH,
  buildIdentityDoc,
  countLines,
  type IdentitySourceFile,
} from '../../../src/core/identity-doc.js';

const PROFILE = ['# 我的身份', '', '## 我是谁', '一名方案架构师。', ''].join('\n');

function file(hubPath: string, content: string | null, extra: Partial<IdentitySourceFile> = {}): IdentitySourceFile {
  return { hubPath, content, modifiedAt: '2026-11-20T08:00:00.000Z', ...extra };
}

describe('只有主档案（Scenario 1.3 / 1.4）', () => {
  it('识别 profile.md 为主档案，名称取一级标题', () => {
    const doc = buildIdentityDoc([file(MAIN_PROFILE_PATH, PROFILE)]);
    expect(doc).not.toBeNull();
    expect(doc).toMatchObject({
      hubPath: 'identity/profile.md',
      name: '我的身份',
      content: PROFILE,
      chars: PROFILE.length,
      currentVersion: 0,
      supplements: [],
    });
    expect(doc?.lines).toBe(4);
  });

  it('没有一级标题时退回文件名；自定义当前版本号透出', () => {
    const doc = buildIdentityDoc([file(MAIN_PROFILE_PATH, '没有标题\n正文\n', { modifiedAt: '2026-11-21T00:00:00.000Z' })], {
      currentVersion: 7,
    });
    expect(doc?.name).toBe('profile');
    expect(doc?.lastModifiedAt).toBe('2026-11-21T00:00:00.000Z');
    expect(doc?.currentVersion).toBe(7);
  });
});

describe('主档案 + 补充来源（Scenario 1.4）', () => {
  it('其余文件进入 supplements，带来源工具、时间与字符数', () => {
    const doc = buildIdentityDoc([
      file(MAIN_PROFILE_PATH, PROFILE),
      file('identity/trae.md', '来自trae的旧人设', { sourceTool: 'trae', importedAt: '2026-11-01T00:00:00.000Z' }),
      file('identity/notes.md', '随手记'),
    ]);
    expect(doc?.supplements).toEqual([
      { hubPath: 'identity/notes.md', sourceTool: 'unknown', importedAt: '2026-11-20T08:00:00.000Z', chars: 3 },
      {
        hubPath: 'identity/trae.md',
        sourceTool: 'trae',
        importedAt: '2026-11-01T00:00:00.000Z',
        chars: 10,
      },
    ]);
  });

  it('备份/临时文件不算补充来源', () => {
    const doc = buildIdentityDoc([
      file(MAIN_PROFILE_PATH, PROFILE),
      file('identity/profile.md.bak', '旧版'),
      file('identity/~$lock.md', '锁文件'),
    ]);
    expect(doc?.supplements).toEqual([]);
  });
});

describe('空目录与坏编码（降级不崩溃）', () => {
  it('没有任何文件返回 null（前端据此走空态）', () => {
    expect(buildIdentityDoc([])).toBeNull();
  });

  it('主档案读不出来（null）返回 null，不抛错', () => {
    expect(buildIdentityDoc([file(MAIN_PROFILE_PATH, null)])).toBeNull();
  });

  it('补充来源读不出来时跳过该条，主档案照常可用', () => {
    const doc = buildIdentityDoc([file(MAIN_PROFILE_PATH, PROFILE), file('identity/broken.md', null)]);
    expect(doc?.supplements).toEqual([]);
  });
});

describe('计数口径', () => {
  it('末尾换行不多算一行；CRLF 与 LF 一致', () => {
    expect(countLines('a\nb\n')).toBe(2);
    expect(countLines('a\r\nb\r\n')).toBe(2);
    expect(countLines('a')).toBe(1);
    expect(countLines('')).toBe(0);
  });
});
