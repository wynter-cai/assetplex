/**
 * 修复流四步指示条（refine-asset-view-detail）
 *
 * 纯展示组件：把 FixFlow 的状态机视图映射成「1 选定问题 › 2 草案 › 3 确认应用 › 4 完成」。
 * 视觉真相源：设计文档/changes/refine-asset-view-detail/prototype.html 的 .steps / .st。
 * 只做视觉，不参与任何状态机语义。
 */

import { Fragment } from 'react';

export type FixStep = 1 | 2 | 3 | 4;

/** 与 FixFlow.tsx 中 FlowView['kind'] 完全对齐；不引入跨文件依赖以免循环 */
export type FixFlowKind =
  | 'select'
  | 'drafting'
  | 'draftError'
  | 'draft'
  | 'confirm'
  | 'applying'
  | 'applyError'
  | 'result';

export function stepOf(kind: FixFlowKind): FixStep {
  switch (kind) {
    case 'select':
      return 1;
    case 'drafting':
    case 'draftError':
    case 'draft':
      return 2;
    case 'confirm':
    case 'applying':
    case 'applyError':
      return 3;
    case 'result':
      return 4;
  }
}

const STEPS: ReadonlyArray<{ step: FixStep; label: string }> = [
  { step: 1, label: '1 选定问题' },
  { step: 2, label: '2 草案' },
  { step: 3, label: '3 确认应用' },
  { step: 4, label: '4 完成' },
];

function stepClassName(step: FixStep, current: FixStep): string {
  if (step < current) {
    // 主题里没有 success-foreground 变量，用浅底 + success 文字表达「已完成」
    return 'rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-xs text-success';
  }
  if (step === current) {
    return 'rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground';
  }
  return 'rounded-full border px-2 py-0.5 text-xs';
}

export function FixStepBar({ current }: { current: FixStep }): JSX.Element {
  return (
    <div
      data-testid="fix-step-bar"
      className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
    >
      {STEPS.map(({ step, label }) => (
        <Fragment key={step}>
          {step > 1 && <span aria-hidden="true">›</span>}
          <span
            className={stepClassName(step, current)}
            aria-current={step === current ? 'step' : undefined}
          >
            {label}
          </span>
        </Fragment>
      ))}
    </div>
  );
}
