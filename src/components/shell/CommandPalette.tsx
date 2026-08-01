import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Blocks,
  Bot,
  ChevronRight,
  Cpu,
  FileCode2,
  History,
  LayoutDashboard,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Wrench } from
'lucide-react';
import { cn } from '../../lib/cn';
import { KeyHint } from '../primitives/Bits';
import { AGENT_LIST, MODE_META } from '../../engine/agents';
import { listModels } from '../../engine/modelCatalog';
import { CLASS_META } from '../../engine/modelClasses';
import { formatCents, fuzzyScore } from '../../engine/format';
import { LAB_ROUTES } from '../lab/LabShell';
import { useStudio } from '../../state/store';
import type { AgentId } from '../../engine/types';

interface Row {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  run: () => void;
  nested?: boolean;
}

export function CommandPalette() {
  const open = useStudio((s) => s.ui.paletteOpen);
  const setUi = useStudio((s) => s.setUi);
  const selectMode = useStudio((s) => s.selectMode);
  const setSettings = useStudio((s) => s.setSettings);
  const settings = useStudio((s) => s.settings);
  const projects = useStudio((s) => s.projects);
  const setActiveProject = useStudio((s) => s.setActiveProject);
  const files = useStudio((s) => s.files);
  const components = useStudio((s) => s.components);
  const designPresets = useStudio((s) => s.designPresets);
  const tasks = useStudio((s) => s.tasks);
  const reindex = useStudio((s) => s.reindex);
  const activeProjectId = useStudio((s) => s.activeProjectId);
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [page, setPage] = useState<'root' | 'agents' | 'models'>('root');
  const [agentForModel, setAgentForModel] = useState<AgentId>('component');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setPage('root');
      setCursor(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const close = () => setUi({ paletteOpen: false });

  const rows = useMemo<Row[]>(() => {
    if (page === 'agents') {
      return AGENT_LIST.filter((a) => !a.internal).map((agent) => ({
        id: `agent-${agent.id}`,
        group: 'Pick an agent',
        label: agent.name,
        hint: settings.modelOverrides[agent.id] ?
        `override: ${settings.modelOverrides[agent.id]}` :
        'router decides',
        icon: Bot,
        nested: true,
        run: () => {
          setAgentForModel(agent.id);
          setPage('models');
          setQuery('');
          setCursor(0);
        }
      }));
    }

    if (page === 'models') {
      return [
      {
        id: 'model-auto',
        group: 'Model for this agent',
        label: 'Let the router decide',
        hint: 'removes the override',
        icon: Cpu,
        run: () => {
          const next = { ...settings.modelOverrides };
          delete next[agentForModel];
          setSettings({ modelOverrides: next });
          close();
        }
      },
      ...listModels().map((model) => ({
        id: `model-${model.id}`,
        group: 'Model for this agent',
        label: model.displayName,
        hint: `${CLASS_META[model.modelClass].token} · ${model.limits.rpd} requests/day · free`,
        icon: Cpu,
        run: () => {
          setSettings({
            modelOverrides: { ...settings.modelOverrides, [agentForModel]: model.id }
          });
          close();
        }
      }))];

    }

    const commands: Row[] = [
    {
      id: 'cmd-model',
      group: 'Commands',
      label: 'Switch model',
      hint: 'per agent override',
      icon: Cpu,
      nested: true,
      run: () => {
        setPage('agents');
        setQuery('');
        setCursor(0);
      }
    },
    ...(['text', 'component', 'web'] as const).map((mode) => ({
      id: `cmd-mode-${mode}`,
      group: 'Commands',
      label: `Mode: ${MODE_META[mode].label}`,
      hint: MODE_META[mode].shortcut,
      icon: Sparkles,
      run: () => {
        selectMode(mode);
        navigate('/');
        close();
      }
    })),
    {
      id: 'cmd-theme',
      group: 'Commands',
      label: `Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`,
      icon: Sun,
      run: () => {
        setSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
        close();
      }
    },
    {
      id: 'cmd-reindex',
      group: 'Commands',
      label: 'Re-index project',
      hint: 'skips unchanged files by hash',
      icon: RefreshCw,
      run: () => {
        close();
        void reindex();
      }
    },
    {
      id: 'cmd-cost',
      group: 'Commands',
      label: 'Open cost drawer',
      icon: LayoutDashboard,
      run: () => {
        setUi({ costDrawerOpen: true, paletteOpen: false });
      }
    }];


    const navRows: Row[] = [
    { id: 'nav-workspace', label: 'Workspace', icon: Sparkles, to: '/' },
    { id: 'nav-projects', label: 'Projects', icon: LayoutDashboard, to: '/projects' },
    { id: 'nav-memory', label: 'Project Memory', icon: FileCode2, to: '/memory' },
    { id: 'nav-agents', label: 'AI Agents', icon: Bot, to: '/agents' },
    { id: 'nav-design', label: 'Design Presets', icon: Palette, to: '/design-presets' },
    { id: 'nav-skill', label: 'Skill Presets', icon: Wrench, to: '/skill-presets' },
    { id: 'nav-components', label: 'Components', icon: Blocks, to: '/components' },
    { id: 'nav-history', label: 'History', icon: History, to: '/history' }].
    map((item) => ({
      id: item.id,
      group: 'Go to',
      label: item.label,
      icon: item.icon,
      run: () => {
        navigate(item.to);
        close();
      }
    }));

    const labRows: Row[] = LAB_ROUTES.map((route) => ({
      id: `lab-${route.to}`,
      group: 'AI Lab',
      hint: route.blurb,
      label: route.label,
      icon: route.icon,
      run: () => {
        navigate(route.to);
        close();
      }
    }));

    const projectRows: Row[] = projects.map((p) => ({
      id: `prj-${p.id}`,
      group: 'Projects',
      label: p.name,
      hint: p.indexedAt ? `memory v${p.memoryVersion}` : 'not indexed',
      icon: LayoutDashboard,
      run: () => {
        setActiveProject(p.id);
        navigate('/');
        close();
      }
    }));

    const fileRows: Row[] = files.
    filter((f) => f.projectId === activeProjectId).
    map((f) => ({
      id: `file-${f.id}`,
      group: 'Files',
      label: f.path,
      hint: `${f.language} · ${f.tokens} tok`,
      icon: FileCode2,
      run: () => {
        navigate('/memory');
        close();
      }
    }));

    const componentRows: Row[] = components.
    filter((c) => c.projectId === activeProjectId).
    map((c) => ({
      id: `cmp-${c.id}`,
      group: 'Components',
      label: c.name,
      hint: c.category,
      icon: Blocks,
      run: () => {
        navigate('/components');
        close();
      }
    }));

    const presetRows: Row[] = designPresets.map((p) => ({
      id: `preset-${p.id}`,
      group: 'Presets',
      label: p.name,
      hint: p.isBuiltin ? 'built-in' : 'custom',
      icon: Palette,
      run: () => {
        navigate('/design-presets');
        close();
      }
    }));

    const historyRows: Row[] = tasks.
    slice().
    reverse().
    slice(0, 12).
    map((t) => ({
      id: `task-${t.id}`,
      group: 'History',
      label: t.title,
      hint: `${t.mode} · ${formatCents(t.costCents)}`,
      icon: History,
      run: () => {
        setUi({ activeTaskId: t.id, activeTab: 'chat' });
        navigate('/');
        close();
      }
    }));

    return [
    ...commands,
    ...navRows,
    ...labRows,
    ...projectRows,
    ...componentRows,
    ...presetRows,
    ...historyRows,
    ...fileRows];

  }, [
  activeProjectId,
  agentForModel,
  components,
  designPresets,
  files,
  navigate,
  page,
  projects,
  reindex,
  selectMode,
  setActiveProject,
  setSettings,
  setUi,
  settings.modelOverrides,
  settings.theme,
  tasks]
  );

  const filtered = useMemo(() => {
    if (!query.trim()) {
      const limitPerGroup = new Map<string, number>();
      return rows.filter((row) => {
        const count = limitPerGroup.get(row.group) ?? 0;
        if (count >= 5) return false;
        limitPerGroup.set(row.group, count + 1);
        return true;
      });
    }
    return rows.
    map((row) => ({ row, score: fuzzyScore(query, `${row.label} ${row.hint ?? ''}`) })).
    filter((r) => r.score > 0).
    sort((a, b) => b.score - a.score).
    slice(0, 40).
    map((r) => r.row);
  }, [query, rows]);

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const grouped = useMemo(() => {
    const map = new Map<string, {row: Row;index: number;}[]>();
    filtered.forEach((row, index) => {
      const list = map.get(row.group) ?? [];
      list.push({ row, index });
      map.set(row.group, list);
    });
    return [...map.entries()];
  }, [filtered]);

  return (
    <AnimatePresence>
      {open &&
      <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
          <motion.div
          className="absolute inset-0 bg-[oklch(0_0_0/0.5)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={close} />
        
          <motion.div
          role="dialog"
          aria-label="Command palette"
          aria-modal="true"
          initial={{ opacity: 0, y: -8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.99 }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          className="glass relative z-10 flex w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)]"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              if (page === 'root') close();else
              setPage('root');
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setCursor((c) => (c + 1) % Math.max(1, filtered.length));
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor((c) => (c - 1 + filtered.length) % Math.max(1, filtered.length));
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              filtered[cursor]?.run();
            }
          }}>
          
            <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
              {page !== 'root' ?
            <button
              type="button"
              onClick={() => setPage('root')}
              className="focus-ring flex items-center gap-1 rounded-md bg-overlay px-1.5 py-0.5 text-2xs text-muted-foreground">
              
                  {page === 'agents' ? 'Switch model' : 'Pick model'}
                  <ChevronRight className="size-3" aria-hidden />
                </button> :

            <Search className="size-4 text-muted-foreground" aria-hidden />
            }
              <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
              page === 'root' ? 'Search projects, files, components, commands…' : 'Filter…'
              }
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-tertiary"
              aria-label="Command palette search" />
            
              <KeyHint>esc</KeyHint>
            </div>

            <div ref={listRef} className="scrollbar-slim max-h-[52vh] overflow-y-auto p-1.5">
              {filtered.length === 0 ?
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                  Nothing matches “{query}”.
                </p> :

            grouped.map(([group, items]) =>
            <div key={group} className="mb-1">
                    <p className="px-2.5 py-1 text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">
                      {group}
                    </p>
                    {items.map(({ row, index }) =>
              <button
                key={row.id}
                type="button"
                data-index={index}
                onMouseMove={() => setCursor(index)}
                onClick={row.run}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors duration-120',
                  index === cursor ? 'bg-overlay text-foreground' : 'text-muted-foreground'
                )}>
                
                        <row.icon className="size-3.5 shrink-0" strokeWidth={1.85} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{row.label}</span>
                        {row.hint &&
                <span className="shrink-0 truncate text-2xs text-tertiary">{row.hint}</span>
                }
                        {row.nested && <ArrowRight className="size-3 shrink-0 text-tertiary" aria-hidden />}
                      </button>
              )}
                  </div>
            )
            }
            </div>
          </motion.div>
        </div>
      }
    </AnimatePresence>);

}