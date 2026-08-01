import { Check, ChevronsUpDown, Command, Layers, Loader2, Moon, Square, Sun, Timer } from 'lucide-react';
import { Button } from '../ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger } from
'../ui/DropdownMenu';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/Tooltip';
import { AnimatedNumber } from '../primitives/AnimatedNumber';
import { KeyHint, Meter, ModeBadge } from '../primitives/Bits';
import { formatCents } from '../../engine/format';
import { formatResetIn } from '../../engine/quota';
import { useActiveProject, useActiveTask, useStudio } from '../../state/store';
import { useQuota } from '../../state/useQuota';

export function TopBar() {
  const workspace = useStudio((s) => s.workspace);
  const projects = useStudio((s) => s.projects);
  const project = useActiveProject();
  const setActiveProject = useStudio((s) => s.setActiveProject);
  const settings = useStudio((s) => s.settings);
  const setSettings = useStudio((s) => s.setSettings);
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const cancelRun = useStudio((s) => s.cancelRun);
  const activeTask = useActiveTask();
  const quota = useQuota();

  const totalToday = quota.requestsUsedToday + quota.requestsRemainingToday;
  const ratio = totalToday ? quota.requestsUsedToday / totalToday : 0;
  const mode = ui.composerMode ?? activeTask?.mode ?? null;

  return (
    <header className="glass relative z-30 flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] px-2.5">
      <div className="flex items-center gap-1.5">
        <span className="flex size-5 items-center justify-center rounded bg-primary text-primary-foreground">
          <Layers className="size-3" strokeWidth={2.5} aria-hidden />
        </span>
        <span className="hidden text-sm font-semibold tracking-tight sm:inline">Studio</span>
      </div>

      <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" aria-hidden />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1.5 px-2 text-muted-foreground">
            {workspace.name}
            <ChevronsUpDown className="size-3" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel>Workspace</DropdownMenuLabel>
          <DropdownMenuItem>
            <Check className="size-3.5" aria-hidden />
            {workspace.name}
            <span className="ml-auto text-2xs text-muted-foreground">{workspace.plan}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled>Create workspace…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <span className="text-tertiary" aria-hidden>
        /
      </span>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1.5 px-2">
            {project.name}
            <ChevronsUpDown className="size-3 text-muted-foreground" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          {projects.map((p) =>
          <DropdownMenuItem key={p.id} onSelect={() => setActiveProject(p.id)}>
              {p.id === project.id ?
            <Check className="size-3.5" aria-hidden /> :

            <span className="size-3.5" aria-hidden />
            }
              <span className="truncate">{p.name}</span>
              <span className="ml-auto text-2xs text-muted-foreground">
                {p.indexedAt ? `v${p.memoryVersion}` : 'not indexed'}
              </span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {mode && <ModeBadge mode={mode} className="ml-1" />}

      <div className="flex-1" />

      {ui.running ?
      <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-overlay px-2 py-1">
          <Loader2 className="size-3 animate-spin text-primary" aria-hidden />
          <span className="text-2xs text-muted-foreground">Pipeline running</span>
          <button
          type="button"
          onClick={cancelRun}
          className="focus-ring flex items-center gap-1 rounded-full px-1.5 text-2xs text-muted-foreground hover:text-foreground">
          
            <Square className="size-2.5" aria-hidden />
            Stop
          </button>
        </div> :
      null}

      {quota.queuedRequests > 0 &&
      <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-overlay px-2 py-0.5 text-2xs text-warning">
              <Timer className="size-2.5" aria-hidden />
              {quota.queuedRequests} queued
            </span>
          </TooltipTrigger>
          <TooltipContent>Queued — free quota pacing. Nothing is stalled silently.</TooltipContent>
        </Tooltip>
      }

      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className="cursor-default rounded-full border border-[var(--border-subtle)] bg-overlay px-2 py-0.5 text-2xs font-medium uppercase tracking-[0.08em] text-muted-foreground"
            tabIndex={0}>
            
            Free tier
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-[260px]">
          Google Gemini free tier. Total spend {formatCents(0)}. Google may use free-tier inputs and
          outputs to improve its products — see Settings → Providers.
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setUi({ costDrawerOpen: true })}
            aria-label="Open quota analytics"
            className="focus-ring group flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-2 py-1 transition-colors duration-120 hover:bg-overlay">
            
            <span className="num text-2xs text-muted-foreground">
              <AnimatedNumber value={quota.requestsUsedToday} format={(v) => `${Math.round(v)}`} />
              <span className="text-tertiary"> / {totalToday} req</span>
            </span>
            <Meter
              value={quota.requestsUsedToday}
              max={Math.max(1, totalToday)}
              tone={ratio > 0.9 ? 'danger' : ratio > 0.7 ? 'warning' : 'primary'}
              className="w-14" />
            
          </button>
        </TooltipTrigger>
        <TooltipContent>
          {quota.requestsRemainingToday} free requests left today · resets in{' '}
          {formatResetIn(quota.resetAt)}
          {quota.projectedExhaustionAt ?
          ` · projected exhaustion in ${formatResetIn(quota.projectedExhaustionAt)}` :
          ''}
        </TooltipContent>
      </Tooltip>

      <Button
        variant="outline"
        size="sm"
        onClick={() => setUi({ paletteOpen: true })}
        className="gap-1.5 text-muted-foreground">
        
        <Command className="size-3" aria-hidden />
        <KeyHint>⌘K</KeyHint>
      </Button>

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => setSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}>
        
        {settings.theme === 'dark' ?
        <Sun className="size-3.5" aria-hidden /> :

        <Moon className="size-3.5" aria-hidden />
        }
      </Button>

      <span
        className="ml-0.5 flex size-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-overlay text-2xs font-medium"
        aria-label="Signed in as Dana Reyes"
        title="Dana Reyes">
        
        DR
      </span>
    </header>);

}