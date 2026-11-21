/**
 * 身份工作台的数据层（redesign-identity-workbench T9-T14）
 *
 * 查询键、查询与变更集中在这里；页面只消费结果，不重复拼查询参数。
 * 分发口径见 D39：以 `synced` 判最新，其余判落后；不伪造版本号。
 */

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { AssetSyncStatus } from '@/types/api';

export const MAIN_IDENTITY_PATH = 'identity/profile.md';

export const identityKeys = {
  doc: ['identity', 'doc'] as const,
  versions: ['identity', 'versions'] as const,
  config: ['identity', 'diagnosis', 'config'] as const,
  distribution: ['identity', 'distribution'] as const,
};

/** 主档案不存在时后端返回 404：这是空态，不是可重试错误 */
export function isMissingDoc(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export function useIdentityDoc() {
  return useQuery({
    queryKey: identityKeys.doc,
    queryFn: () => api.getIdentityDoc(),
    retry: (count, error) => !isMissingDoc(error) && count < 2,
  });
}

export function useIdentityVersions(enabled: boolean) {
  return useQuery({
    queryKey: identityKeys.versions,
    queryFn: () => api.listIdentityVersions(),
    enabled,
  });
}

export function useDiagnosisDefaults(enabled: boolean) {
  return useQuery({
    queryKey: identityKeys.config,
    queryFn: () => api.getIdentityDiagnosisConfig(),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export interface IdentityDistributionTarget {
  toolId: string;
  toolName: string;
  status: AssetSyncStatus | 'unknown';
  outdated: boolean;
}

export interface IdentityDistributionView {
  targets: IdentityDistributionTarget[];
  /** 落后工具数；状态未知时按 0 计，不制造假待办 */
  pending: number;
  /** 分发索引整体不可用 */
  unknown: boolean;
}

/** 由支持矩阵 + 分发索引合成目标列表（D39） */
export function useDistributionOverview(enabled: boolean): {
  data: IdentityDistributionView | null;
  isLoading: boolean;
} {
  const toolsQuery = useQuery({
    queryKey: [...identityKeys.distribution, 'tools'],
    queryFn: () => api.getDistributionTools(),
    enabled,
    staleTime: 60_000,
  });
  const indexQuery = useQuery({
    queryKey: [...identityKeys.distribution, 'index'],
    queryFn: () => api.getDistributions(),
    enabled,
    staleTime: 30_000,
  });

  const data = useMemo<IdentityDistributionView | null>(() => {
    if (toolsQuery.data === undefined) return null;
    const entries = indexQuery.data?.index[MAIN_IDENTITY_PATH] ?? [];
    const statusOf = new Map(entries.map((entry) => [entry.toolId, entry.status]));
    const targets: IdentityDistributionTarget[] = toolsQuery.data.tools
      .filter(
        (tool) => tool.installed && tool.supportMatrix.identity.supported === true,
      )
      .map((tool) => {
        const status = statusOf.get(tool.name) ?? 'unknown';
        return {
          toolId: tool.name,
          toolName: tool.displayName,
          status,
          outdated: status !== 'synced' && status !== 'unknown',
        };
      });
    return {
      targets,
      pending: targets.filter((target) => target.outdated).length,
      unknown: indexQuery.data === undefined,
    };
  }, [toolsQuery.data, indexQuery.data]);

  return { data, isLoading: toolsQuery.isLoading || indexQuery.isLoading };
}

function useInvalidateIdentity(): () => void {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: identityKeys.doc });
    void queryClient.invalidateQueries({ queryKey: identityKeys.versions });
    void queryClient.invalidateQueries({ queryKey: identityKeys.distribution });
    void queryClient.invalidateQueries({ queryKey: ['distributions'] });
    void queryClient.invalidateQueries({ queryKey: ['assets'] });
  };
}

/** 写正文的四个入口：手动保存、回退、撤销、采纳 */
export function useIdentityWriteActions() {
  const invalidate = useInvalidateIdentity();
  const save = useMutation({
    mutationFn: (content: string) => api.saveIdentityVersion(content),
    onSuccess: invalidate,
  });
  const restore = useMutation({
    mutationFn: (version: number) => api.restoreIdentityVersion(version),
    onSuccess: invalidate,
  });
  const undo = useMutation({
    mutationFn: (version: number) => api.undoIdentity(version),
    onSuccess: invalidate,
  });
  const apply = useMutation({
    mutationFn: api.applyIdentitySuggestions,
    onSuccess: invalidate,
  });
  const distribute = useMutation({
    mutationFn: (toolIds: string[]) => api.runSync(toolIds, false, { backup: true }),
    onSuccess: invalidate,
  });
  return { save, restore, undo, apply, distribute };
}

/** 诊断的零成本预览与实跑 */
export function useIdentityDiagnosis() {
  const preview = useMutation({ mutationFn: api.previewIdentityPrompt });
  const run = useMutation({ mutationFn: api.runIdentityDiagnosis });
  return { preview, run };
}
