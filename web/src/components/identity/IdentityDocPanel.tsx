/**
 * 身份正文面板（redesign-identity-workbench T10）
 *
 * 渲染态按二级标题折叠；编辑态切源码模式，未保存时离开/取消先确认。
 */

import { useState } from 'react';
import { ChevronDown, Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Markdown, stripFrontmatter } from '@/components/common/Markdown';
import { cn } from '@/lib/utils';

interface Section {
  title: string;
  body: string;
}

/** 按 `## ` 切节；首个 H1 与卡片标题重复，直接去掉 */
export function splitSections(raw: string): { intro: string; sections: Section[] } {
  const content = stripFrontmatter(raw).replace(/^\s*# [^\n]*\r?\n?/, '');
  const lines = content.split('\n');
  const intro: string[] = [];
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (current !== null) sections.push(current);
      current = { title: line.slice(3).trim(), body: '' };
      continue;
    }
    if (current === null) intro.push(line);
    else current.body += `${line}\n`;
  }
  if (current !== null) sections.push(current);
  return { intro: intro.join('\n').trim(), sections };
}

interface IdentityDocPanelProps {
  content: string;
  currentVersion: number;
  editing: boolean;
  dirty: boolean;
  saving: boolean;
  onStartEdit: () => void;
  onChange: (next: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

export function IdentityDocPanel({
  content,
  currentVersion,
  editing,
  dirty,
  saving,
  onStartEdit,
  onChange,
  onSave,
  onCancel,
}: IdentityDocPanelProps): JSX.Element {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const { intro, sections } = splitSections(content);

  const toggle = (title: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  const handleCancel = (): void => {
    if (dirty && !window.confirm('有未保存的修改，确定丢弃？')) return;
    onCancel();
  };

  return (
    <Card className="flex min-h-[520px] flex-col">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b px-5 py-3.5">
        <div className="flex items-center gap-2 text-16 font-semibold">
          身份档案
          <span className="rounded-full border px-2 py-0.5 text-12 font-normal text-muted-foreground">
            v{currentVersion}
          </span>
          {dirty && <Badge variant="warning">未保存</Badge>}
        </div>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={onStartEdit}>
            <Pencil className="mr-1 h-3.5 w-3.5" />
            编辑
          </Button>
        )}
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        {editing ? (
          <>
            <Textarea
              aria-label="身份档案源码"
              value={content}
              spellCheck={false}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') handleCancel();
              }}
              className="min-h-[440px] flex-1 resize-none rounded-none border-0 font-mono text-13 leading-relaxed focus-visible:ring-0"
            />
            <div className="flex items-center justify-end gap-2 border-t bg-muted/20 px-4 py-2.5">
              {dirty && <span className="mr-auto text-12 text-warning">有未保存修改</span>}
              <Button variant="ghost" size="sm" onClick={handleCancel} disabled={saving}>
                取消
              </Button>
              <Button size="sm" onClick={onSave} disabled={!dirty || saving}>
                {saving ? '保存中…' : '保存为新版本'}
              </Button>
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4" data-testid="identity-doc-render">
            {intro !== '' && <Markdown content={intro} />}
            {sections.map((section) => {
              const isCollapsed = collapsed.has(section.title);
              return (
                <section key={section.title} className="border-b border-border/60 py-2 last:border-0">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggle(section.title)}
                    className="flex w-full items-center justify-between gap-2 py-1 text-left"
                  >
                    <span className="text-16 font-semibold">{section.title}</span>
                    <ChevronDown
                      className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', isCollapsed && '-rotate-90')}
                    />
                  </button>
                  {!isCollapsed && <Markdown content={section.body} />}
                </section>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
