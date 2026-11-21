/**
 * 身份工作台的加载 / 空态 / 失败态（redesign-identity-workbench T9 / spec 1.3）
 *
 * 空态只给一个主操作：从已安装工具导入；空白骨架是次要文字入口。
 */

import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface IdentityStatesProps {
  loading?: boolean;
  missing?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreateBlank?: () => void;
}

export function IdentityStates({
  loading = false,
  missing = false,
  error = null,
  onRetry,
  onCreateBlank,
}: IdentityStatesProps): JSX.Element {
  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-13 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        正在读取身份档案…
      </div>
    );
  }

  if (missing) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardContent className="space-y-4 p-8 text-center">
          <h1 className="text-24 font-semibold">还没有身份档案</h1>
          <p className="text-14 text-muted-foreground">
            身份档案回答「我是谁、为谁、以什么口径表达、绝不做什么」，是 AI 工具理解你的第一份材料。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild>
              <Link to="/import">从已安装工具导入</Link>
            </Button>
            <Button variant="link" className="text-13" onClick={onCreateBlank}>
              或新建一份空白骨架
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <CardContent className="space-y-3 p-6">
        <h1 className="text-20 font-semibold">身份档案读取失败</h1>
        <p className="text-13 text-destructive">{error ?? '未知错误'}</p>
        <Button size="sm" onClick={onRetry}>
          重试
        </Button>
      </CardContent>
    </Card>
  );
}
