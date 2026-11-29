import { PackageOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function AssemblyEmptyState(): JSX.Element {
  return (
    <div className="flex min-h-72 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-6 py-12 text-center">
      <PackageOpen aria-hidden="true" className="mb-4 h-9 w-9 text-muted-foreground" />
      <h2 className="text-base font-semibold">我的资产箱还没有资产</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        先盘点本机工具中的身份、记忆、技能与配置，收进资产箱后即可查看六层装配。
      </p>
      <Button asChild className="mt-5">
        <Link to="/intake">去盘点</Link>
      </Button>
    </div>
  );
}
