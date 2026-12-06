import { useState, useEffect } from 'react';
import { X, Save, Eye, Edit3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getCategoryConfig } from '@/config/asset-categories';
import { DiagnosisPanel } from '@/components/doctor/DiagnosisPanel';
import type { Asset, DoctorAssetKind } from '@/types/api';

/**
 * 医生入口覆盖的类别（mcp 一期不做诊断，skill 走技能页专属视图）
 *
 * 写成闭集查找而不是 `asset.category === 'rule'`：`Asset.category` 已放宽为声明源
 * 下发的类别代码（tasks I3），字符串比较不会把宽类型收窄成字面量类型。
 */
const DOCTOR_KINDS: readonly DoctorAssetKind[] = ['rule', 'identity', 'memory'];

function doctorKindOf(category: string): DoctorAssetKind | null {
  return DOCTOR_KINDS.find((kind) => kind === category) ?? null;
}

interface AssetEditorProps {
  asset?: (Asset & { content?: string }) | null;
  category?: string;
  mode: 'view' | 'edit' | 'create';
  /** 资产库根目录（展示实际落盘位置；不可用时只显示相对路径） */
  vaultRoot?: string;
  onClose: () => void;
  onSave: (data: { name: string; category: string; content: string }) => Promise<void>;
  onSwitchToEdit?: () => void;
  /** 详情内分发：复用资产库既有的分发管理对话框（refactor-asset-pipeline T10） */
  onDistribute?: (asset: Asset) => void;
  /** 抽屉复用只读正文时隐藏自身标题栏（默认显示，保持旧行为） */
  showHeader?: boolean;
  /** 抽屉复用只读正文时隐藏底部操作（默认显示，保持旧行为） */
  showFooter?: boolean;
  /** 只读正文时是否显示医生面板（抽屉自带「去诊断」入口，默认显示） */
  showDoctor?: boolean;
}

/** 把 Hub 相对路径拼成绝对路径展示（Windows 用反斜杠，其余用正斜杠） */
export function joinDisplayPath(root: string, relative: string): string {
  const sep = /^[A-Za-z]:/.test(root) ? '\\' : '/';
  const trimmedRoot = root.replace(/[\\/]+$/, '');
  const trimmedRel = relative.replace(/^[\\/]+/, '');
  return `${trimmedRoot}${sep}${trimmedRel.split(/[\\/]/).join(sep)}`;
}

export function AssetEditor({
  asset,
  category,
  mode,
  vaultRoot,
  onClose,
  onSave,
  onSwitchToEdit,
  onDistribute,
  showHeader = true,
  showFooter = true,
  showDoctor = true,
}: AssetEditorProps): JSX.Element {
  const isReadOnly = mode === 'view';
  const [name, setName] = useState(asset?.name ?? '');
  const [content, setContent] = useState(asset?.content ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(asset?.name ?? '');
    setContent(asset?.content ?? '');
  }, [asset]);

  const cat = getCategoryConfig(asset?.category ?? category ?? 'skill');

  // 新建时预告实际落盘位置，避免「不知道存到哪」（add-vault-root-setting）
  const createCategory = asset?.category ?? category ?? 'skill';
  const createHubDir = getCategoryConfig(createCategory)?.hubDir ?? createCategory;
  const createExt = createCategory === 'mcp' ? '.json' : '.md';
  const createTargetPath =
    vaultRoot !== undefined && vaultRoot !== ''
      ? joinDisplayPath(vaultRoot, `${createHubDir}/${name.trim() === '' ? '<名称>' : name.trim()}${createExt}`)
      : null;
  const absoluteAssetPath =
    vaultRoot !== undefined && vaultRoot !== '' && asset ? joinDisplayPath(vaultRoot, asset.hubPath) : null;

  // 医生入口（add-asset-doctor G3 走查缺口）：只读视图的 rule/identity 类提供诊断
  const doctorKind = isReadOnly && asset ? doctorKindOf(asset.category) : null;

  const handleSave = async (): Promise<void> => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        category: asset?.category ?? category ?? 'skill',
        content,
      });
    } finally {
      setSaving(false);
    }
  };

  const title = mode === 'create' ? '新建资产' : isReadOnly ? '查看资产' : '编辑资产';

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg">
      {showHeader && (
      <Card className="flex-shrink-0 rounded-none border-0 border-b">
        <CardHeader className="py-3 px-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              {cat && <cat.icon className="h-4 w-4" />}
              {title}
            </CardTitle>
            <Button variant="ghost" size="sm" onClick={onClose} className="h-7 w-7 p-0">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-3 pt-0 space-y-2">
          {mode === 'create' ? (
            <>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="资产名称（如 react-expert）"
                className="h-8 text-sm"
              />
              {createTargetPath !== null && (
                <p className="text-xs text-muted-foreground font-mono break-all" data-testid="create-target-path">
                  将保存到：{createTargetPath}
                </p>
              )}
            </>
          ) : (
            <div className="text-sm font-medium">{asset?.name}</div>
          )}
          {isReadOnly && asset && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>最后修改：{new Date(asset.lastModifiedAt).toLocaleString('zh-CN')}</span>
              <span>·</span>
              <span className="break-all">路径：{absoluteAssetPath ?? asset.hubPath}</span>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      <div className="flex-1 overflow-hidden">
        {isReadOnly ? (
          <div className="h-full overflow-auto p-4 prose prose-sm max-w-none">
            {showDoctor && doctorKind !== null && asset !== undefined && asset !== null && (
              <div className="mb-3 max-w-none">
                <DiagnosisPanel
                  kind={doctorKind}
                  hubRelativePath={asset.hubPath}
                  {...(onDistribute === undefined
                    ? {}
                    : { onDistribute: () => onDistribute(asset) })}
                />
              </div>
            )}
            <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed bg-muted p-4 rounded-md">{content}</pre>
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="在此输入 Markdown 内容..."
            className="w-full h-full resize-none p-4 font-mono text-sm leading-relaxed bg-transparent outline-none"
          />
        )}
      </div>

      {showFooter && (
      <div className="border-t p-3 flex items-center justify-end gap-2 flex-shrink-0">
        {isReadOnly ? (
          <Button size="sm" onClick={onSwitchToEdit}>
            <Edit3 className="h-3.5 w-3.5 mr-1.5" />
            编辑
          </Button>
        ) : (
          <>
            {asset && (
              <Button variant="ghost" size="sm" onClick={onSwitchToEdit}>
                <Eye className="h-3.5 w-3.5 mr-1.5" />
                查看
              </Button>
            )}
            <Button size="sm" onClick={handleSave} disabled={saving || !name.trim()}>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              {saving ? '保存中...' : '保存'}
            </Button>
          </>
        )}
      </div>
      )}
    </div>
  );
}
