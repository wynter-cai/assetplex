import { describe, it, expect } from 'vitest';
import { friendlyAssetName } from './asset-name';

describe('friendlyAssetName 展示层可读名（refine-intake-v2 T4）', () => {
  it('UUID 文件名：主标题为 类别 · 工具 跨会话记忆，原名进次要行', () => {
    expect(
      friendlyAssetName('memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md', 'workbuddy', 'memory'),
    ).toEqual({
      title: '记忆 · WorkBuddy 跨会话记忆',
      originalName: 'f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
    });
  });

  it('普通文件名：主标题去扩展名，不产生次要行', () => {
    expect(friendlyAssetName('rules/commit.md', 'trae-cn', 'rule')).toEqual({
      title: 'commit',
      originalName: null,
    });
  });

  it('未收录工具与类别不静默变空', () => {
    const result = friendlyAssetName(
      'preference/0b7f1c52-1111-2222-3333-444455556666.json',
      'unknown-tool',
      'preference',
    );
    expect(result.title).toContain('unknown-tool');
    expect(result.title).toContain('preference');
    expect(result.originalName).not.toBeNull();
  });

  it('无扩展名与深层路径都能取到可读名', () => {
    expect(friendlyAssetName('agents/reviewer', 'trae-cn', 'agent').title).toBe('reviewer');
  });
});
