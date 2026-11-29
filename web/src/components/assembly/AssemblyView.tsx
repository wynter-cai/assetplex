import type { AssemblyItem, AssemblyResponse } from '@/types/api';
import { AssemblyLayerCard } from './AssemblyLayerCard';
import { AssemblySummary } from './AssemblySummary';

interface AssemblyViewProps {
  data: AssemblyResponse;
  connectedToolCount?: number | null;
  /** T12 接入详情抽屉；本批只保留回调，不渲染假抽屉。 */
  onSelect?: (item: AssemblyItem) => void;
}

export function AssemblyView({
  data,
  connectedToolCount = 0,
  onSelect,
}: AssemblyViewProps): JSX.Element {
  return (
    <div data-testid="assembly-view" className="flex min-w-0 flex-col gap-4">
      <AssemblySummary data={data} connectedToolCount={connectedToolCount} />
      <ol className="ml-4 min-w-0 max-w-[860px] space-y-3 border-l border-border/70 pl-6 sm:ml-6 sm:pl-8">
        {data.layers.map((layer, index) => (
          <li key={layer.key} className="relative min-w-0">
            <AssemblyLayerCard layer={layer} order={index + 1} onSelect={onSelect} />
          </li>
        ))}
      </ol>
    </div>
  );
}
