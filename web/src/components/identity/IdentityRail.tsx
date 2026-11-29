/**
 * 身份工作台右栏（redesign-identity-workbench T9/T17）
 *
 * 呈现状态数值；分发卡片带一个显式入口，避免诊断完后找不到分发按钮。
 * 未知状态写「未知 / 未诊断」，不编数字。
 */

import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { HealthMeta } from '@/lib/identity-status';
import type { IdentitySupplement } from '@/types/api';

const BADGE_VARIANT = {
  ok: 'success',
  warn: 'warning',
  danger: 'destructive',
  muted: 'outline',
} as const;

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface IdentityRailProps {
  health: HealthMeta;
  lastDiagnosisAt: string | null;
  suggestionCount: number;
  currentVersion: number;
  versionCount: number;
  distribution: { current: number; total: number; note: string } | null;
  supplements: IdentitySupplement[];
  onDistribute: () => void;
}

function RailCard({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="text-12 text-muted-foreground">{title}</div>
        {children}
      </CardContent>
    </Card>
  );
}

export function IdentityRail({
  health,
  lastDiagnosisAt,
  suggestionCount,
  currentVersion,
  versionCount,
  distribution,
  supplements,
  onDistribute,
}: IdentityRailProps): JSX.Element {
  return (
    <aside className="flex flex-col gap-3" aria-label="身份状态">
      <RailCard title="诊断状态">
        <div className="flex items-center gap-2 text-13 font-medium">
          <Badge variant={BADGE_VARIANT[health.tone]}>{health.label}</Badge>
          <span>{health.note}</span>
        </div>
        <p className="text-12 text-muted-foreground">
          {lastDiagnosisAt === null
            ? '上次诊断：未诊断'
            : `上次诊断：${formatDay(lastDiagnosisAt)} · ${suggestionCount} 条建议`}
        </p>
      </RailCard>

      <RailCard title="版本">
        <div className="flex items-baseline gap-2">
          <span className="text-20 font-semibold">v{currentVersion}</span>
          <span className="text-12 text-muted-foreground">共 {versionCount} 个版本</span>
        </div>
        <p className="text-12 text-muted-foreground">当前 v{currentVersion} 已保存在资产箱；每次保存生成新版本，可随时回退</p>
      </RailCard>

      <RailCard title="分发">
        <div className="flex items-baseline gap-2">
          <span className="text-20 font-semibold">
            {distribution === null ? '未知' : `${distribution.current} / ${distribution.total}`}
          </span>
          <span className="text-12 text-muted-foreground">
            {distribution === null ? '工具状态暂不可用' : '个工具已是最新'}
          </span>
        </div>
        <p className="text-12 text-muted-foreground">
          {distribution === null ? '刷新后重试' : distribution.note}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-12"
          data-testid="rail-distribute"
          disabled={distribution === null}
          onClick={onDistribute}
        >
          {distribution === null ? '分发状态未知' : distribution.current < distribution.total ? '去分发' : '管理分发'}
        </Button>
      </RailCard>

      <RailCard title="补充来源">
        {supplements.length === 0 ? (
          <p className="text-12 text-muted-foreground">暂无补充来源</p>
        ) : (
          <ul className="space-y-1">
            {supplements.map((item) => (
              <li key={item.hubPath} className="flex justify-between gap-2 text-12">
                <span className="truncate">{item.sourceTool}</span>
                <span className="shrink-0 text-muted-foreground">{formatDay(item.importedAt)} 导入</span>
              </li>
            ))}
          </ul>
        )}
      </RailCard>
    </aside>
  );
}
