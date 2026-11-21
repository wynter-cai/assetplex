/**
 * 设置页 · AI 诊断模型卡片
 *
 * 语义诊断、技能分类、修复建议都需要用户自己的 OpenAI 兼容端点。
 * 本卡片是全局配置入口：展示当前是否已配置，弹窗复用 AiConfigDialog。
 */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AiConfigDialog, AI_PRESETS } from '@/components/skills/AiConfigDialog';
import { api } from '@/lib/api';

export function AiModelSettingsCard(): JSX.Element {
  const [open, setOpen] = useState(false);
  const configQuery = useQuery({
    queryKey: ['ai-classify-config'],
    queryFn: () => api.getAiClassifyConfig(),
    retry: 1,
  });

  const config = configQuery.data;
  const configured = Boolean(config?.hasApiKey && config?.baseUrl && config?.model);
  const statusLabel = configQuery.isLoading ? '读取中…' : configured ? '已配置' : '未配置';

  return (
    <Card data-testid="settings-ai-model">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4" />
          AI 诊断模型
          <Badge variant={configured ? 'secondary' : 'outline'} data-testid="settings-ai-status">
            {statusLabel}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            语义规则诊断、技能分类与修复建议需要接入 OpenAI 兼容模型；不配置时仅运行静态规则。
          </p>
          {configured ? (
            <p className="mt-2 text-xs text-muted-foreground" data-testid="settings-ai-detail">
              {config?.model} · {config?.baseUrl} ·{' '}
              {config?.diagnosisDepth === 'speed' ? '优先速度' : '优先深度'}
            </p>
          ) : (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Key 只存本机 ~/.assetplex/ai-config.json，请求直发你填写的端点</span>
            </p>
          )}
        </div>
        <Button variant="outline" onClick={() => setOpen(true)} data-testid="settings-ai-config-open">
          {configured ? '修改配置' : '配置模型'}
        </Button>
      </CardContent>

      <AiConfigDialog
        open={open}
        onOpenChange={setOpen}
        onSaved={() => void configQuery.refetch()}
        presets={AI_PRESETS}
      />
    </Card>
  );
}
