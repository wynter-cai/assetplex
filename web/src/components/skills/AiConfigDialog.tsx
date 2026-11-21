/**
 * AI 分类配置对话框：OpenAI 兼容 baseUrl / apiKey / model
 *
 * spec add-skill-ai-classification：
 * - 读取时 apiKey 不回传明文（已配置则 placeholder 提示留空保留原值）
 * - 保存校验失败提示后端错误并保持打开；成功后回调 onSaved（续跑触发意图）
 */

import { useEffect, useState } from 'react';
import { toast } from '@/lib/toast-store';
import { errorMessage } from '@/lib/error-message';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import type { DiagnosisDepth } from '@/types/api';

/** 厂商预设（T11）：只填充地址与模型名，绝不预置 Key */
export interface AiConfigPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
}

/** 配置对话框里的连通性测试状态 */
type AiConnectionTestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'ok'; latencyMs: number; model: string }
  | { status: 'fail'; message: string };

/** 常用厂商预设：引导页与设置页共用，保证两处配置体验一致 */
export const AI_PRESETS: AiConfigPreset[] = [
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'doubao', label: '豆包', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-1-6' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'ollama', label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:14b' },
];

export function AiConfigDialog({
  open,
  onOpenChange,
  onSaved,
  presets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  /** 可选厂商预设；不传时与原行为一致 */
  presets?: AiConfigPreset[];
}): JSX.Element {
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [depth, setDepth] = useState<DiagnosisDepth>('quality');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testState, setTestState] = useState<AiConnectionTestState>({ status: 'idle' });

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setTestState({ status: 'idle' });
    api
      .getAiClassifyConfig()
      .then((config) => {
        setBaseUrl(config.baseUrl);
        setModel(config.model);
        setHasApiKey(config.hasApiKey);
        setDepth(config.diagnosisDepth);
        setApiKey('');
      })
      .catch((err: unknown) => {
        toast.error('读取 AI 分类配置失败', { description: errorMessage(err) });
      })
      .finally(() => setLoading(false));
  }, [open]);

  const testConnection = (): void => {
    if (testState.status === 'testing' || loading) return;
    setTestState({ status: 'testing' });
    api
      .testAiConnection({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        model: model.trim(),
      })
      .then((result) => {
        setTestState(
          result.ok
            ? { status: 'ok', latencyMs: result.latencyMs, model: result.model }
            : { status: 'fail', message: result.message ?? '未知错误' },
        );
      })
      .catch((err: unknown) => {
        setTestState({ status: 'fail', message: errorMessage(err) });
      });
  };

  const submit = (): void => {
    if (saving) return;
    setSaving(true);
    api
      .saveAiClassifyConfig({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        model: model.trim(),
        diagnosisDepth: depth,
      })
      .then(() => {
        onOpenChange(false);
        onSaved();
      })
      .catch((err: unknown) => {
        toast.error('保存 AI 分类配置失败', { description: errorMessage(err) });
      })
      .finally(() => setSaving(false));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>AI 分类配置</DialogTitle>
          <DialogDescription>
            OpenAI 兼容接口（baseUrl / apiKey / model），模型由你自选
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="text-xs text-muted-foreground">加载中…</p>
        ) : (
          <div className="space-y-3">
            {presets !== undefined && presets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      setBaseUrl(preset.baseUrl);
                      setModel(preset.model);
                      setTestState({ status: 'idle' });
                    }}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <span className="text-xs font-medium">Base URL</span>
              <Input
                aria-label="AI 分类 Base URL"
                placeholder="https://api.example.com/v1"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setTestState({ status: 'idle' });
                }}
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium">API Key</span>
              <Input
                aria-label="AI 分类 API Key"
                type="password"
                placeholder={hasApiKey ? '已配置，留空保留原值' : 'sk-...'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTestState({ status: 'idle' });
                }}
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium">模型</span>
              <Input
                aria-label="AI 分类模型"
                placeholder="例如 deepseek-chat"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  setTestState({ status: 'idle' });
                }}
              />
            </div>

            <div className="space-y-1.5 border-t pt-3">
              <span className="text-xs font-medium">诊断深度（高级）</span>
              <p className="text-xs text-muted-foreground">
                影响资产诊断与修复建议：优先深度会放开模型思考，结论更细但更慢；优先速度更快更省。
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={depth === 'quality' ? 'default' : 'outline'}
                  onClick={() => setDepth('quality')}
                  data-testid="ai-depth-quality"
                >
                  优先深度（推荐）
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={depth === 'speed' ? 'default' : 'outline'}
                  onClick={() => setDepth('speed')}
                  data-testid="ai-depth-speed"
                >
                  优先速度
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={testConnection}
                disabled={loading || testState.status === 'testing'}
                data-testid="ai-test-connection"
              >
                {testState.status === 'testing' ? '测试中…' : '测试连接'}
              </Button>
              {testState.status === 'ok' && (
                <span className="text-xs text-success" data-testid="ai-test-result">
                  连接成功 · {testState.model} · {testState.latencyMs}ms
                </span>
              )}
              {testState.status === 'fail' && (
                <span className="text-xs text-destructive" data-testid="ai-test-result">
                  连接失败：{testState.message}
                </span>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>取消</Button>
          <Button size="sm" onClick={submit} disabled={loading || saving}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
