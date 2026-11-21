/**
 * 身份工作台页头（redesign-identity-workbench T9/T17/T18）
 *
 * 只放一个主按钮（按旅程状态切换）+「更多」菜单；
 * 菜单不重复主按钮当前动作，避免同一动作出现两次。
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { HealthMeta, NextAction } from '@/lib/identity-status';

interface IdentityHeaderProps {
  name: string;
  hubPath: string;
  currentVersion: number;
  lastModifiedAt: string;
  health: HealthMeta;
  action: NextAction;
  onNext: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onDiagnose: () => void;
  onDistribute: () => void;
}

const BADGE_VARIANT = {
  ok: 'success',
  warn: 'warning',
  danger: 'destructive',
  muted: 'outline',
} as const;

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function IdentityHeader({
  name,
  hubPath,
  currentVersion,
  lastModifiedAt,
  health,
  action,
  onNext,
  onEdit,
  onHistory,
  onDiagnose,
  onDistribute,
}: IdentityHeaderProps): JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (event: MouseEvent): void => {
      if (wrapRef.current !== null && !wrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const runMenu = (fn: () => void): void => {
    setMenuOpen(false);
    fn();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-24 font-semibold leading-tight tracking-tight">{name}</h1>
          <p className="mt-1 text-14 text-muted-foreground">
            你的人设、背景与身份资料。只有一份，改完可分发到所有 AI 工具。
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div ref={wrapRef} className="relative">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontal className="mr-1 h-4 w-4" />
              更多
              <ChevronDown className={cn('ml-1 h-3.5 w-3.5 transition-transform', menuOpen && 'rotate-180')} />
            </Button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="更多操作"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-44 rounded-md border bg-popover p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full rounded px-2.5 py-1.5 text-left text-14 hover:bg-accent"
                  onClick={() => runMenu(onEdit)}
                >
                  编辑正文
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full rounded px-2.5 py-1.5 text-left text-14 hover:bg-accent"
                  onClick={() => runMenu(onHistory)}
                >
                  历史版本
                </button>
                {action.kind !== 'diagnose' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full rounded px-2.5 py-1.5 text-left text-14 hover:bg-accent"
                    onClick={() => runMenu(onDiagnose)}
                  >
                    重新诊断
                  </button>
                )}
                {action.kind !== 'distribute' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full rounded px-2.5 py-1.5 text-left text-14 hover:bg-accent"
                    onClick={() => runMenu(onDistribute)}
                  >
                    管理分发
                  </button>
                )}
              </div>
            )}
          </div>
          <Button
            type="button"
            variant={action.primary ? 'default' : 'outline'}
            size="sm"
            data-testid="identity-primary-action"
            onClick={onNext}
          >
            {action.label}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Badge variant={BADGE_VARIANT[health.tone]}>{health.label}</Badge>
        <span className="text-12 text-muted-foreground">
          v{currentVersion} · {formatTime(lastModifiedAt)} 修改 · {hubPath}
        </span>
      </div>
    </div>
  );
}
