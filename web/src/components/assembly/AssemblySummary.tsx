import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import type { AssemblyResponse } from '@/types/api';

const numberFormat = new Intl.NumberFormat('zh-CN');

interface AssemblySummaryProps {
  data: AssemblyResponse;
  connectedToolCount: number | null;
}

interface SummaryCardProps {
  label: string;
  value: string;
  highlighted?: boolean;
  children?: ReactNode;
}

function SummaryCard({ label, value, highlighted = false, children }: SummaryCardProps): JSX.Element {
  return (
    <Card className={`min-w-0 px-4 py-3.5 ${highlighted ? 'border-primary/30 bg-info-soft/40' : ''}`}>
      <p className={`text-xl font-semibold tracking-tight ${highlighted ? 'text-primary' : ''}`}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
      {children}
    </Card>
  );
}

export function AssemblySummary({
  data,
  connectedToolCount,
}: AssemblySummaryProps): JSX.Element {
  const consumers = connectedToolCount === null ? '—' : String(connectedToolCount);

  return (
    <section aria-label="装配概览" className="min-w-0">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="当前工具" value={data.tool.name} />
        <SummaryCard label="每轮固定开销" value={`每轮常驻 ≈ ${numberFormat.format(data.totalAlwaysTokens)} tokens`} highlighted>
          <span
            tabIndex={0}
            title="仅统计前四层中可估算的常驻 token；无法估算的层不计入合计。"
            className="ml-1 cursor-help border-b border-dotted border-muted-foreground text-[11px] font-normal text-muted-foreground"
          >
            估算
          </span>
        </SummaryCard>
        <SummaryCard label="装配层级" value={String(data.layers.length)} />
        <SummaryCard label="已连接消费端" value={consumers} />
      </div>
      {data.incompleteLayers.length > 0 && (
        <p role="note" className="mt-3 rounded-md border border-warning/30 bg-warning-soft/50 px-3 py-2 text-xs text-warning">
          部分层无法估算，未计入合计
        </p>
      )}
    </section>
  );
}
