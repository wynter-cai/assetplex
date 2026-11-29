/**
 * AI 分类内容 hash 缓存纯逻辑测试
 *
 * spec: 设计文档/changes/add-skill-ai-classification/specs/skill-ai-classification.spec.md
 * - 缓存 key = SKILL.md 原文 sha256；同内容跨技能复用；内容变更旧条目自然失效
 */

import { describe, expect, it } from 'vitest';
import {
  getCachedByHash,
  hashSkillContent,
  normalizeLegacyCategory,
  saveCacheEntry,
  sanitizeCacheEntries,
  type AiClassifyCacheEntry,
  type AiClassifyCacheStore,
} from '../../../src/core/skill-ai-cache.js';

class MemoryCacheStore implements AiClassifyCacheStore {
  data: Record<string, AiClassifyCacheEntry> = {};
  saves = 0;

  load(): Record<string, AiClassifyCacheEntry> {
    return this.data;
  }

  save(entries: Record<string, AiClassifyCacheEntry>): void {
    this.data = entries;
    this.saves += 1;
  }
}

const ENTRY: AiClassifyCacheEntry = { category: 'research', model: 'lite', classifiedAt: '2026-10-06T00:00:00.000Z' };
const LEGACY_ENTRY: AiClassifyCacheEntry = { ...ENTRY, category: 'workflow' };

describe('hashSkillContent', () => {
  it('同内容 hash 相同（同内容跨技能复用的前提）', () => {
    expect(hashSkillContent('---\nname: a\n---\nbody')).toBe(hashSkillContent('---\nname: a\n---\nbody'));
  });

  it('不同内容 hash 不同（内容变更后缓存失效的前提）', () => {
    expect(hashSkillContent('内容A')).not.toBe(hashSkillContent('内容B'));
  });

  it('输出为 64 位十六进制（sha256）', () => {
    expect(hashSkillContent('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('getCachedByHash / saveCacheEntry', () => {
  it('保存后按 hash 读取命中', () => {
    const store = new MemoryCacheStore();
    const hash = hashSkillContent('内容A');
    saveCacheEntry(store, hash, ENTRY);
    expect(getCachedByHash(store, hash)).toEqual(ENTRY);
  });

  it('同 hash 重复保存覆盖同一条目，不新增（同内容技能复用一条缓存）', () => {
    const store = new MemoryCacheStore();
    const hash = hashSkillContent('内容A');
    saveCacheEntry(store, hash, ENTRY);
    saveCacheEntry(store, hash, { ...ENTRY, category: 'design' });
    expect(Object.keys(store.load())).toHaveLength(1);
    expect(getCachedByHash(store, hash)?.category).toBe('design');
  });

  it('不同 hash 互相隔离，且既有条目不被增量保存丢失', () => {
    const store = new MemoryCacheStore();
    const hashA = hashSkillContent('内容A');
    const hashB = hashSkillContent('内容B');
    saveCacheEntry(store, hashA, ENTRY);
    saveCacheEntry(store, hashB, { ...ENTRY, category: 'coding' });
    expect(Object.keys(store.load())).toHaveLength(2);
    expect(getCachedByHash(store, hashA)?.category).toBe('research');
    expect(getCachedByHash(store, hashB)?.category).toBe('coding');
  });

  it('未保存的 hash 返回 null（缓存未命中）', () => {
    expect(getCachedByHash(new MemoryCacheStore(), hashSkillContent('x'))).toBeNull();
  });

  it('旧 workflow 缓存读时映射为 devops，不触发保存且保留原条目', () => {
    const store = new MemoryCacheStore();
    const hash = hashSkillContent('legacy');
    store.data[hash] = LEGACY_ENTRY;

    expect(getCachedByHash(store, hash)?.category).toBe('devops');
    expect(store.saves).toBe(0);
    expect(store.data[hash]?.category).toBe('workflow');
  });

  it('未知分类读时返回 null，不触发保存', () => {
    const store = new MemoryCacheStore();
    const hash = hashSkillContent('dirty');
    store.data[hash] = { ...ENTRY, category: 'foo' as AiClassifyCacheEntry['category'] };

    expect(getCachedByHash(store, hash)).toBeNull();
    expect(store.saves).toBe(0);
  });

  it('正常分类读时原样返回', () => {
    const store = new MemoryCacheStore();
    const hash = hashSkillContent('normal');
    store.data[hash] = ENTRY;

    expect(getCachedByHash(store, hash)).toEqual(ENTRY);
    expect(store.saves).toBe(0);
  });

  it('增量保存新条目时保留旧 workflow 条目', () => {
    const store = new MemoryCacheStore();
    const legacyHash = hashSkillContent('legacy');
    const nextHash = hashSkillContent('next');
    store.data[legacyHash] = LEGACY_ENTRY;

    saveCacheEntry(store, nextHash, { ...ENTRY, category: 'coding' });

    expect(store.data[legacyHash]?.category).toBe('workflow');
    expect(store.data[nextHash]?.category).toBe('coding');
    expect(store.saves).toBe(1);
  });
});

describe('sanitizeCacheEntries', () => {
  it('保留 legacy workflow，丢弃其它非法 category 或字段残缺的条目', () => {
    const entries = sanitizeCacheEntries({
      ok: ENTRY,
      legacy: LEGACY_ENTRY,
      badCategory: { category: 'travel', model: 'm', classifiedAt: 't' },
      noModel: { category: 'coding', model: '', classifiedAt: 't' },
      notObject: 'junk',
    });
    expect(Object.keys(entries)).toEqual(['ok', 'legacy']);
    expect(entries.legacy.category).toBe('workflow');
  });

  it('空输入返回空记录', () => {
    expect(sanitizeCacheEntries({})).toEqual({});
  });
});

describe('normalizeLegacyCategory', () => {
  it('workflow 映射为 devops，正常值不变，未知值为 null', () => {
    expect(normalizeLegacyCategory('workflow')).toBe('devops');
    expect(normalizeLegacyCategory('coding')).toBe('coding');
    expect(normalizeLegacyCategory('foo')).toBeNull();
  });
});
