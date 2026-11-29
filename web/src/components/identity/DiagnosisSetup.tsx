/**
 * 诊断设置（redesign-identity-workbench T11）
 *
 * 三块：诊断对象、诊断规则、诊断偏好；成本行由外层底栏展示。
 * 安全规则（SEC-*）锁定不可关；偏好上限 600 字，超出禁止发起。
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LockKeyhole } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { DiagnosisConfig, DiagnosisConfigDefaults } from '@/types/api';

export const PREFERENCE_MAX_CHARS = 600;

const SEVERITY_LABEL = { high: '高', medium: '中', low: '低' } as const;
const SEVERITY_VARIANT = { high: 'destructive', medium: 'warning', low: 'outline' } as const;

interface DiagnosisSetupProps {
  doc: { hubPath: string; currentVersion: number; lines: number; chars: number };
  defaults: DiagnosisConfigDefaults;
  config: DiagnosisConfig;
  onChange: (next: DiagnosisConfig) => void;
  /** 递增令牌：弹层里点「编辑规则」时展开全部规则 */
  expandRulesToken: number;
  /** 递增令牌：弹层里点「编辑偏好」时聚焦输入框 */
  focusPrefToken: number;
}

export function DiagnosisSetup({
  doc,
  defaults,
  config,
  onChange,
  expandRulesToken,
  focusPrefToken,
}: DiagnosisSetupProps): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const prefRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (expandRulesToken > 0) setExpanded(true);
  }, [expandRulesToken]);

  useEffect(() => {
    if (focusPrefToken > 0) {
      prefRef.current?.focus();
      prefRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [focusPrefToken]);

  const enabled = new Set(config.enabledRuleIds);
  const effectiveCount = defaults.rules.filter((rule) => !rule.lockable || enabled.has(rule.id)).length;
  const visibleRules = expanded ? defaults.rules : defaults.rules.slice(0, 4);
  const overLimit = config.preference.length > PREFERENCE_MAX_CHARS;

  const toggleRule = (id: string, checked: boolean): void => {
    const next = new Set(enabled);
    if (checked) next.add(id);
    else next.delete(id);
    onChange({ ...config, enabledRuleIds: defaults.rules.filter((rule) => next.has(rule.id)).map((rule) => rule.id) });
  };

  const applyPreset = (presetId: (typeof defaults.presets)[number]['id']): void => {
    const preset = defaults.presets.find((item) => item.id === presetId);
    if (preset === undefined) return;
    onChange({ ...config, presetId, preference: preset.preference });
  };

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-13 font-semibold">诊断对象</h3>
        <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2.5 text-13">
          <b className="font-medium">身份档案 v{doc.currentVersion}</b>
          <span className="text-12 text-muted-foreground">
            {doc.lines} 行 · {doc.chars.toLocaleString()} 字
          </span>
        </div>
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-2 text-13 font-semibold">
          诊断规则
          <span className="text-12 font-normal text-muted-foreground">{effectiveCount} 条生效</span>
        </h3>
        <p className="mb-2 text-12 text-muted-foreground">
          AI 语义 {defaults.counts.llm} 条 · 本地 {defaults.counts.static} 条 · 安全规则不可关闭
        </p>
        {defaults.detectedForm !== undefined && (
          <p className="mb-2 text-12 text-muted-foreground">
            按{defaults.detectedForm === 'persona' ? 'AI 人设' : '用户档案'}诊断
            {defaults.detectedBy === 'heuristic'
              ? `（自动判定：${defaults.detectedReason ?? '未出现「你是」类陈述'}）`
              : ''}
          </p>
        )}
        <div className="overflow-hidden rounded-md border">
          {visibleRules.map((rule) => {
            const checked = !rule.lockable || enabled.has(rule.id);
            return (
              <label
                key={rule.id}
                className={cn(
                  'flex items-center gap-2 border-b px-3 py-2 text-12 last:border-b-0',
                  !checked && 'opacity-60',
                )}
              >
                <input
                  type="checkbox"
                  aria-label={`${rule.id} ${rule.signal}`}
                  checked={checked}
                  disabled={!rule.lockable}
                  onChange={(event) => toggleRule(rule.id, event.target.checked)}
                />
                <span className="w-14 shrink-0 font-mono">{rule.id}</span>
                <span className="min-w-0 flex-1 truncate">{rule.signal}</span>
                <Badge variant={SEVERITY_VARIANT[rule.severity]} className="text-12">
                  {SEVERITY_LABEL[rule.severity]}
                </Badge>
                <Badge variant="outline" className="text-12">
                  {rule.mode === 'llm' ? 'AI 语义' : '静态'}
                </Badge>
                {rule.origin === 'user' && (
                  <Badge variant="secondary" className="text-12">
                    {rule.overridesBuiltin ? '覆盖内置' : '我的规则'}
                  </Badge>
                )}
                {!rule.lockable && (
                  <span className="flex items-center gap-0.5 text-12 text-muted-foreground">
                    <LockKeyhole className="h-3 w-3" />
                    锁定
                  </span>
                )}
              </label>
            );
          })}
        </div>
        {defaults.rules.length > 4 && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="mt-1 h-auto px-0 text-12"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? '收起规则' : `展开全部规则（${defaults.rules.length} 条）`}
            <ChevronDown className={cn('ml-1 h-3 w-3 transition-transform', expanded && 'rotate-180')} />
          </Button>
        )}
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-2 text-13 font-semibold">
          诊断偏好
          <span className="text-12 font-normal text-muted-foreground">只影响关注点，不改判定标准</span>
        </h3>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {defaults.presets.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant={config.presetId === preset.id ? 'default' : 'outline'}
              className="h-7 px-2.5 text-12"
              onClick={() => applyPreset(preset.id)}
            >
              {preset.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2.5 text-12"
            onClick={() => applyPreset('default')}
          >
            恢复默认
          </Button>
        </div>
        <Textarea
          ref={prefRef}
          aria-label="诊断偏好"
          value={config.preference}
          maxLength={PREFERENCE_MAX_CHARS}
          placeholder="告诉诊断器这次多关注什么…"
          className="min-h-[96px] text-13"
          onChange={(event) =>
            onChange({ ...config, preference: event.target.value, presetId: 'custom' })
          }
        />
        <div className="mt-1 flex justify-between text-12 text-muted-foreground">
          <span>平台预置文案来自身份编写最佳实践，可修改</span>
          <span className={cn(overLimit && 'text-destructive')}>
            {config.preference.length} / {PREFERENCE_MAX_CHARS}
          </span>
        </div>
      </section>
    </div>
  );
}
