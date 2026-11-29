import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';
import type { AssemblyResponse } from '@/types/api';

const RESPONSE: AssemblyResponse = {
  tool: { id: 'vault', name: '我的资产箱' },
  layers: [],
  totalAlwaysTokens: 0,
  incompleteLayers: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('装配视图 API 客户端', () => {
  it('默认显式请求 tool=vault', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(RESPONSE), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.getAssembly()).resolves.toEqual(RESPONSE);
    expect(fetchMock).toHaveBeenCalledWith('/api/assembly?tool=vault', expect.any(Object));
  });

  it('工具 id 通过查询串编码，不拼接路径', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(RESPONSE), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await api.getAssembly('demo/tool');
    expect(fetchMock).toHaveBeenCalledWith('/api/assembly?tool=demo%2Ftool', expect.any(Object));
  });
});
