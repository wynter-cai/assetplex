/**
 * 设置页分组导航（refine-ux-p0-p2 T7，spec 05）
 *
 * 六组锚点：窄屏横向置顶，宽屏左侧常驻；当前分组高亮由页面传入。
 */

export interface SettingsSection {
  id: string;
  label: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'model', label: '模型' },
  { id: 'vault', label: '资产箱目录' },
  { id: 'distribution', label: '分发行为' },
  { id: 'version', label: '版本与回退' },
  { id: 'security', label: '脚本与安全' },
  { id: 'about', label: '关于' },
];

export function SettingsSectionNav({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}): JSX.Element {
  const itemClass = (id: string): string =>
    `whitespace-nowrap rounded-md px-3 py-1.5 text-left text-sm transition-colors ${
      active === id ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60'
    }`;

  return (
    <nav aria-label="设置分组" className="lg:w-40 lg:shrink-0">
      <div className="flex gap-1 overflow-x-auto pb-1 lg:hidden">
        {SETTINGS_SECTIONS.map((section) => (
          <button
            key={section.id}
            type="button"
            aria-current={active === section.id ? 'true' : undefined}
            className={itemClass(section.id)}
            onClick={() => onSelect(section.id)}
          >
            {section.label}
          </button>
        ))}
      </div>
      <ul className="sticky top-4 hidden space-y-1 lg:block">
        {SETTINGS_SECTIONS.map((section) => (
          <li key={section.id}>
            <button
              type="button"
              aria-current={active === section.id ? 'true' : undefined}
              className={`w-full ${itemClass(section.id)}`}
              onClick={() => onSelect(section.id)}
            >
              {section.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
