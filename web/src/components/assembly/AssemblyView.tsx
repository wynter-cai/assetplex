/**
 * 装配视图（refine-ux-p0-p2 T2，spec 02）
 *
 * 默认只展开身份 / 记忆 / 能力目录三层，其余折叠成一行；
 * 摘要压成一行内联信息，重名与 token 构成等细节按需展开。
 */

import { useState } from 'react';
import type { AssemblyItem, AssemblyResponse } from '@/types/api';
import { AssemblyLayerCard } from './AssemblyLayerCard';
import { AssemblySummary } from './AssemblySummary';

/** 默认展开的层：先看模型每轮实际读什么，按需正文与深度资源收起 */
const DEFAULT_OPEN = new Set(['identity', 'memory', 'catalog']);

interface AssemblyViewProps {
  data: AssemblyResponse;
  connectedToolCount?: number | null;
  undistributedCount?: number | null;
  /** T12 接入详情抽屉；本批只保留回调，不渲染假抽屉。 */
  onSelect?: (item: AssemblyItem) => void;
}

export function AssemblyView({
  data,
  connectedToolCount = 0,
  undistributedCount = null,
  onSelect,
}: AssemblyViewProps): JSX.Element {
  const [openKeys, setOpenKeys] = useState<Set<string>>(
    () => new Set(data.layers.filter((layer) => DEFAULT_OPEN.has(layer.key)).map((layer) => layer.key)),
  );

  const toggle = (key: string): void => {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div data-testid="assembly-view" className="flex min-w-0 flex-col gap-4">
      <AssemblySummary
        data={data}
        connectedToolCount={connectedToolCount}
        undistributedCount={undistributedCount}
      />
      <ol className="ml-4 min-w-0 max-w-[860px] space-y-3 border-l border-border/70 pl-6 sm:ml-6 sm:pl-8">
        {data.layers.map((layer, index) => (
          <li key={layer.key} className="relative min-w-0">
            <AssemblyLayerCard
              layer={layer}
              order={index + 1}
              open={openKeys.has(layer.key)}
              onToggle={() => toggle(layer.key)}
              totalAlwaysTokens={data.totalAlwaysTokens}
              layers={data.layers}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
