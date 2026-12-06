/**
 * 设置页 · 脚本执行开关（redesign-asset-lifecycle T14，spec I1）
 *
 * 技能与规则里可能附带脚本文件，是否放行是**本机**偏好，不进资产库配置，
 * 所以与「修复后自动复检」一样存 localStorage，只记录选择，不假装已经拦截。
 */

import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

/** 脚本执行偏好：默认关（不放行），'1' 为允许 */
export const SCRIPT_EXECUTION_KEY = 'assetplex.script-execution';

function readScriptExecution(): boolean {
  try {
    return window.localStorage.getItem(SCRIPT_EXECUTION_KEY) === '1';
  } catch {
    return false;
  }
}

export function ScriptExecutionCard(): JSX.Element {
  const [enabled, setEnabled] = useState<boolean>(readScriptExecution);

  return (
    <Card data-testid="settings-script-execution">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4" />
          脚本执行开关
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <Label htmlFor="script-execution">脚本执行</Label>
          <p className="mt-1 text-xs text-muted-foreground">
            技能与规则里附带的脚本，是否允许 AI 工具直接执行。开关只保存在本机，用于记录你的选择，不会上传，也不会改写资产。
          </p>
        </div>
        <Switch
          id="script-execution"
          checked={enabled}
          onCheckedChange={(value) => {
            setEnabled(value);
            try {
              window.localStorage.setItem(SCRIPT_EXECUTION_KEY, value ? '1' : '0');
            } catch {
              // 隐私模式等写不进去：本次会话内仍按新值生效
            }
          }}
        />
      </CardContent>
    </Card>
  );
}
