import { useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { useFocusTrap } from '@/lib/use-focus-trap';
import { HOME_DASHBOARD_QUERY_KEY } from '@/lib/use-home-dashboard';
import { APP_VERSION } from '@/lib/app-version';
import { NAV_GROUPS, SETTINGS_NAV } from './nav-items';

interface SidebarProps {
  /** 窄屏抽屉是否打开（≥lg 恒为 false，侧栏常驻） */
  drawerOpen?: boolean;
  /** 请求关闭抽屉（Esc / 遮罩 / 点选导航项），由调用方负责焦点归还 */
  onClose?: () => void;
}

const ROW_BASE = 'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors';
const ROW_IDLE = 'text-muted-foreground hover:bg-accent hover:text-accent-foreground';
const ROW_ACTIVE = 'bg-primary text-primary-foreground';

/**
 * 资产诊断徽标：只读首页聚合缓存（['home-dashboard']），不自己发请求、不轮询。
 * 未加载 / 读取失败 / 为 0 时返回 null（navigation Scenario 3.2/3.3）。
 */
function useGovernancePending(): number | null {
  const { data } = useQuery({
    queryKey: HOME_DASHBOARD_QUERY_KEY,
    queryFn: () => api.getHomeDashboard(),
    enabled: false,
    staleTime: Infinity,
  });
  const total = data?.issues.total;
  return typeof total === 'number' && total > 0 ? total : null;
}

/**
 * 侧栏（redesign-asset-lifecycle T4，spec A1）
 *
 * 主区只剩四项单链接：资产收纳 / 资产查看 / 资产诊断 / 分发同步。
 * 类别筛选已下沉到资产查看页内，侧栏不再有动态类别子项。
 */
export function Sidebar({ drawerOpen = false, onClose }: SidebarProps = {}): JSX.Element {
  const pending = useGovernancePending();
  const asideRef = useRef<HTMLElement>(null);
  // 抽屉打开时才锁焦点（enhance-a11y-responsive T9/T10）：桌面无汉堡，drawerOpen 恒 false
  useFocusTrap(asideRef, drawerOpen, onClose);

  return (
    <aside
      ref={asideRef}
      id="app-sidebar"
      aria-label="侧边栏"
      className={cn(
        'w-60 shrink-0 border-r bg-muted/40 h-screen flex flex-col',
        // <lg：抽屉（滑入覆盖内容）；≥lg：常驻文档流
        'fixed inset-y-0 left-0 z-40 transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0',
        drawerOpen ? 'translate-x-0' : '-translate-x-full',
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-2 px-6 h-16 border-b shrink-0">
        <Boxes className="h-6 w-6 text-primary" />
        <span className="font-semibold text-lg">AssetPlex</span>
      </div>

      {/* 四项一级导航 */}
      <nav aria-label="主导航" className="px-3 py-4 space-y-1 flex-1 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const Icon = group.icon;
          const badge = group.badge === 'governance-pending' ? pending : null;
          return (
            <NavLink
              key={group.id}
              to={group.to}
              end={group.to === '/'}
              onClick={onClose}
              className={({ isActive }) => cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">{group.label}</span>
              {badge !== null && (
                <span
                  aria-label={`${badge} 项待治理`}
                  className="rounded-full bg-primary px-1.5 py-0.5 text-11 leading-none text-primary-foreground"
                >
                  {badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* 底部固定区：新手引导 / 系统设置 / 版本号 */}
      <div className="px-3 py-3 border-t space-y-1 shrink-0">
        <NavLink
          to="/onboarding"
          onClick={onClose}
          data-testid="nav-onboarding"
          className={({ isActive }) => cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)}
        >
          <Sparkles className="h-4 w-4" />
          新手引导
        </NavLink>
        <NavLink
          to={SETTINGS_NAV.to}
          onClick={onClose}
          className={({ isActive }) => cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)}
        >
          <SETTINGS_NAV.icon className="h-4 w-4" />
          {SETTINGS_NAV.label}
        </NavLink>
        <div className="px-3 pt-1 text-xs text-muted-foreground">AssetPlex v{APP_VERSION}</div>
      </div>
    </aside>
  );
}
