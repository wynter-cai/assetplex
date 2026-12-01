import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import Assets from './pages/Assets';
import Connections from './pages/Connections';
import Distribution from './pages/Distribution';
import Intake from './pages/Intake';
import Discover from './pages/Discover';
import Settings from './pages/Settings';
import Projects from './pages/Projects';
import Duplicates from './pages/Duplicates';
import QualityCenter from './pages/QualityCenter';
import Diagnosis from './pages/Diagnosis';
import QualityRules from './pages/QualityRules';
import QualityBatch from './pages/QualityBatch';
import Activities from './pages/Activities';
import Onboarding from './pages/Onboarding';
import IdentityWorkbench from './pages/IdentityWorkbench';
import { CriteriaView } from './components/criteria/CriteriaView';
import { FirstRunGate } from './components/onboarding/FirstRunGate';
import { Toaster } from './components/ui/toast';

/**
 * 旧资产库地址 → 新地址（redesign-asset-lifecycle T4，spec A2）
 *
 * `/vault` → `/assets`；`/vault/identity` → `/identity`；
 * `/vault/criteria` → `/diagnosis/criteria`；其余 `/vault/:category` → `/assets?category=:category`。
 * 用 `<Navigate replace>`：旧地址被替换出历史，浏览器后退不会弹回。
 */
function LegacyVaultRedirect(): JSX.Element {
  const location = useLocation();
  const suffix = location.pathname.slice('/vault'.length);

  if (suffix === '') {
    return <Navigate to={`/assets${location.search}${location.hash}`} replace />;
  }

  const category = suffix.replace(/^\//, '');
  if (category === 'identity') {
    return <Navigate to="/identity" replace />;
  }
  if (category === 'criteria') {
    return <Navigate to="/diagnosis/criteria" replace />;
  }

  const next = new URLSearchParams(location.search);
  next.set('category', category);
  return <Navigate to={`/assets?${next.toString()}${location.hash}`} replace />;
}

/**
 * 旧治理地址 → 资产诊断（redesign-asset-lifecycle T4，spec A2）
 *
 * `/quality` 与 `/governance` 前缀统一换成 `/diagnosis`，后缀、查询串与锚点原样保留。
 */
function LegacyQualityRedirect(): JSX.Element {
  const location = useLocation();
  const prefix = location.pathname.startsWith('/governance') ? '/governance' : '/quality';
  const suffix = location.pathname.slice(prefix.length);
  return <Navigate to={`/diagnosis${suffix}${location.search}${location.hash}`} replace />;
}

export default function App(): JSX.Element {
  return (
    <>
    <Routes>
      {/* 首次使用向导：独立全屏，不套侧边栏（add-zero-config-onboarding T16） */}
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<AppLayout />}>
        {/* 首屏：首跑守卫放行后进入资产查看（redesign-asset-lifecycle T4，spec A3） */}
        <Route
          path="/"
          element={
            <FirstRunGate>
              <Navigate to="/assets" replace />
            </FirstRunGate>
          }
        />

        {/* 四项一级页：本轮先桥接旧页面，后续任务再替换本体 */}
        <Route path="/assets" element={<Assets />} />
        <Route path="/intake" element={<Intake />} />
        {/* 诊断首页：四类对象分区（redesign-asset-lifecycle T16，spec G2）；体检报告降为子页 */}
        <Route path="/diagnosis" element={<Diagnosis />} />
        <Route path="/diagnosis/report" element={<QualityCenter />} />
        <Route path="/diagnosis/batch" element={<QualityBatch />} />
        <Route path="/diagnosis/rules" element={<QualityRules />} />
        <Route path="/diagnosis/criteria" element={<CriteriaView />} />
        {/* 重复项入口并入诊断页，不新增一级导航（spec G1） */}
        <Route path="/diagnosis/duplicates" element={<Duplicates />} />
        <Route path="/distribution" element={<Distribution />} />
        <Route path="/distribution/tools" element={<Connections />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/activity" element={<Activities />} />

        {/* 保留为二级页 */}
        <Route path="/identity" element={<IdentityWorkbench />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/discover" element={<Discover />} />

        {/* 旧地址：全部替换式跳转，不新增历史记录（spec A2） */}
        <Route path="/vault" element={<LegacyVaultRedirect />} />
        <Route path="/vault/:category" element={<LegacyVaultRedirect />} />
        <Route path="/rules" element={<Navigate to="/assets?category=rule" replace />} />
        <Route path="/skills" element={<Navigate to="/assets?category=skill" replace />} />
        <Route path="/mcp" element={<Navigate to="/assets?category=mcp" replace />} />
        <Route path="/quality" element={<LegacyQualityRedirect />} />
        <Route path="/quality/*" element={<LegacyQualityRedirect />} />
        <Route path="/governance" element={<LegacyQualityRedirect />} />
        <Route path="/governance/*" element={<LegacyQualityRedirect />} />
        <Route path="/connections" element={<Navigate to="/distribution/tools" replace />} />
        <Route path="/tools" element={<Navigate to="/distribution/tools" replace />} />
        <Route path="/sync" element={<Navigate to="/distribution" replace />} />
        <Route path="/swap" element={<Navigate to="/distribution" replace />} />
        <Route path="/activities" element={<Navigate to="/settings/activity" replace />} />
        <Route path="/duplicates" element={<Navigate to="/diagnosis/duplicates" replace />} />
        <Route path="/import" element={<Navigate to="/intake" replace />} />
        <Route path="/legacy/dashboard" element={<Navigate to="/assets" replace />} />

        <Route path="*" element={<Navigate to="/assets" replace />} />
      </Route>
    </Routes>
    <Toaster />
    </>
  );
}
