/**
 * 系统设置（refine-ux-p0-p2 T7，spec 05）
 *
 * 六组锚点导航：模型 / 资产箱目录 / 分发行为 / 版本与回退 / 脚本与安全 / 关于。
 * 身份学习与技能市场收进模型组折叠区；模块内部排期不外泄；版本回退资产可搜索。
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { HubConfig } from '@/types/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Save } from 'lucide-react';
import { WorkspaceSettingsCard } from '@/components/settings/WorkspaceSettingsCard';
import { VaultRootSettingsCard } from '@/components/settings/VaultRootSettingsCard';
import { AiModelSettingsCard } from '@/components/settings/AiModelSettingsCard';
import { VersionRollbackCard } from '@/components/settings/VersionRollbackCard';
import { ScriptExecutionCard } from '@/components/settings/ScriptExecutionCard';
import { ModelAdvancedCards } from '@/components/settings/ModelAdvancedCards';
import { SettingsSectionNav, SETTINGS_SECTIONS } from '@/components/settings/SettingsSectionNav';
import { toast } from '@/lib/toast-store';
import { errorMessage } from '@/lib/error-message';
import { settingsSectionFromHash } from '@/lib/settings-hash';
import { APP_VERSION } from '@/lib/app-version';
import { STRATEGY_OPTIONS } from '@/lib/sync-strategy-labels';
import { AUTO_RECHECK_KEY } from '@/components/doctor/DiagnosisPanel';

/** 修复后自动复检：默认开，'0' 为关（与详情摘要栏共用一个键） */
function readAutoRecheck(): boolean {
  try {
    return window.localStorage.getItem(AUTO_RECHECK_KEY) !== '0';
  } catch {
    return true;
  }
}

function Section({ id, children }: { id: string; children: React.ReactNode }): JSX.Element {
  return (
    <section
      id={`settings-${id}`}
      data-testid={`settings-section-${id}`}
      className="scroll-mt-4 space-y-4"
    >
      {children}
    </section>
  );
}

export default function Settings(): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['hub-config'], queryFn: api.getHubConfig });
  const [draft, setDraft] = useState<HubConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [autoRecheck, setAutoRecheck] = useState<boolean>(readAutoRecheck);
  const [activeSection, setActiveSection] = useState<string>(SETTINGS_SECTIONS[0].id);

  useEffect(() => {
    if (data && !draft) {
      // 深拷贝以免直接修改 query 数据
      setDraft(JSON.parse(JSON.stringify(data)));
    }
  }, [data, draft]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0]?.target.id;
        if (first !== undefined) setActiveSection(first.replace('settings-', ''));
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    for (const section of SETTINGS_SECTIONS) {
      const element = document.getElementById(`settings-${section.id}`);
      if (element !== null) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [draft]);

  const patchHub = (patch: Partial<HubConfig['hub']>): void => {
    setDraft((prev) => (prev ? { ...prev, hub: { ...prev.hub, ...patch } } : prev));
    setDirty(true);
  };

  const patchIdentity = (patch: Partial<HubConfig['identity']>): void => {
    setDraft((prev) => (prev ? { ...prev, identity: { ...prev.identity, ...patch } } : prev));
    setDirty(true);
  };

  const patchMarketplace = (patch: Partial<HubConfig['marketplace']>): void => {
    setDraft((prev) => (prev ? { ...prev, marketplace: { ...prev.marketplace, ...patch } } : prev));
    setDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => api.saveHubConfig(draft!),
    onSuccess: () => {
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['hub-config'] });
      toast.success('配置已保存');
    },
    onError: (err: unknown) => {
      toast.error('配置保存失败', { description: errorMessage(err) });
    },
  });

  const jumpTo = (id: string): void => {
    setActiveSection(id);
    document
      .getElementById(`settings-${id}`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  // 深链：收纳完成页的「回退本次写入」直接落到「版本与回退」分组
  useEffect(() => {
    if (!draft) return;
    const target = settingsSectionFromHash(
      window.location.hash,
      SETTINGS_SECTIONS.map((section) => section.id),
    );
    if (target === null) return;
    document.getElementById(`settings-${target}`)?.scrollIntoView?.({ block: 'start' });
  }, [draft]);

  if (!draft) return <div>加载中...</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="系统设置"
        subtitle="模型、资产箱、分发、版本与脚本偏好都在这里，改动只作用于你自己的机器"
        actions={
          <>
            <Link
              to="/settings/activity"
              className="inline-flex items-center rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
            >
              操作记录
            </Link>
            {dirty && <Badge variant="warning">未保存</Badge>}
          </>
        }
      />

      <div className="space-y-4 lg:flex lg:gap-6 lg:space-y-0">
        <SettingsSectionNav active={activeSection} onSelect={jumpTo} />

        <div className="min-w-0 flex-1 space-y-6">
          <Section id="model">
            <AiModelSettingsCard />
            <ModelAdvancedCards
              draft={draft}
              onPatchIdentity={patchIdentity}
              onPatchMarketplace={patchMarketplace}
            />
            <Card>
              <CardHeader>
                <CardTitle className="text-base">资产诊断</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <Label htmlFor="auto-recheck">修复后自动复检</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    保存修复后立刻再诊断一次，确认问题是否真的消失；语义结论已缓存时不会调用模型。
                  </p>
                </div>
                <Switch
                  id="auto-recheck"
                  checked={autoRecheck}
                  onCheckedChange={(value) => {
                    setAutoRecheck(value);
                    try {
                      window.localStorage.setItem(AUTO_RECHECK_KEY, value ? '1' : '0');
                    } catch {
                      // 隐私模式等写不进去：本次会话内仍然按新值生效
                    }
                  }}
                />
              </CardContent>
            </Card>
          </Section>

          <Section id="vault">
            <VaultRootSettingsCard />
            <WorkspaceSettingsCard />
          </Section>

          <Section id="distribution">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">分发行为</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="sync-strategy">默认分发策略</Label>
                  <select
                    id="sync-strategy"
                    value={draft.hub.defaultSyncStrategy}
                    onChange={(e) => patchHub({ defaultSyncStrategy: e.target.value })}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    {STRATEGY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="autowatch">自动监听</Label>
                  <Switch
                    id="autowatch"
                    checked={draft.hub.autoWatch}
                    onCheckedChange={(v) => patchHub({ autoWatch: v })}
                  />
                </div>
              </CardContent>
            </Card>
          </Section>

          <Section id="version">
            <VersionRollbackCard version={APP_VERSION} hub={draft.hub} onPatch={patchHub} />
          </Section>

          <Section id="security">
            <ScriptExecutionCard />
          </Section>

          <Section id="about">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">关于</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  AssetPlex 版本 {APP_VERSION}。所有资产只保存在你自己的机器上，不会上传。
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2">
                  <p className="text-sm text-muted-foreground">
                    重新走一遍「盘点 → 收纳 → 诊断 → 分发」，任何一步都可跳过。
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => navigate('/onboarding')}
                    data-testid="settings-rerun-onboarding"
                  >
                    重新运行首次引导
                  </Button>
                </div>
              </CardContent>
            </Card>
          </Section>

          <div className="flex justify-end">
            <Button onClick={() => saveMutation.mutate()} disabled={!dirty || saveMutation.isPending}>
              <Save className="mr-1 h-4 w-4" />
              保存配置
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
