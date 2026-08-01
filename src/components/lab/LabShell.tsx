import { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  Beaker,
  Database,
  FlaskConical,
  GitBranch,
  Route,
  ScrollText,
  Stethoscope,
  Trophy,
  UsersRound } from
'lucide-react';
import type { BoxIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useLab } from '../../state/labStore';

export const LAB_ROUTES: {to: string;label: string;icon: BoxIcon;blurb: string;}[] = [
{ to: '/lab/providers', label: 'Providers', icon: Stethoscope, blurb: 'Doctor, capability matrix and free-tier quota.' },
{ to: '/lab/playground', label: 'Playground', icon: FlaskConical, blurb: 'Side-by-side streaming comparison.' },
{ to: '/lab/prompts', label: 'Prompts', icon: ScrollText, blurb: 'Version tree, diff and promotion.' },
{ to: '/lab/datasets', label: 'Datasets', icon: Database, blurb: 'Golden, regression and captured sets.' },
{ to: '/lab/experiments', label: 'Experiments', icon: Beaker, blurb: 'Builder, preflight and live run grid.' },
{ to: '/lab/results', label: 'Results', icon: Trophy, blurb: 'Leaderboard, Pareto frontier, failure clusters.' },
{ to: '/lab/router', label: 'Router', icon: Route, blurb: 'Calibration heatmap and policy versions.' },
{ to: '/lab/observe', label: 'Observe', icon: Activity, blurb: 'Production cost, acceptance and canaries.' },
{ to: '/lab/review', label: 'Review', icon: UsersRound, blurb: 'Blind human review queue.' }];


export function LabTabs() {
  return (
    <nav
      aria-label="Lab sections"
      className="scrollbar-slim -mx-1 flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)] px-1 pb-2">
      
      {LAB_ROUTES.map((route) =>
      <NavLink
        key={route.to}
        to={route.to}
        className={({ isActive }) =>
        cn(
          'focus-ring flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors duration-120',
          isActive ?
          'bg-overlay text-foreground shadow-[inset_0_0_0_1px_var(--border-subtle)]' :
          'text-muted-foreground hover:bg-overlay/60 hover:text-foreground'
        )
        }>
        
          <route.icon className="size-3.5" strokeWidth={1.9} aria-hidden />
          {route.label}
        </NavLink>
      )}
    </nav>);

}

export function LabPage({
  title,
  description,
  actions,
  children,
  maxWidth = 1240






}: {title: string;description: string;actions?: ReactNode;children: ReactNode;maxWidth?: number;}) {
  const notice = useLab((s) => s.ui.notice);

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto px-6 py-6" style={{ maxWidth }}>
        <div className="mb-4">
          <LabTabs />
        </div>

        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitBranch className="size-3.5 text-tertiary" aria-hidden />
              <span className="text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">AI Lab</span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1 max-w-[720px] text-sm text-muted-foreground">{description}</p>
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>

        {notice &&
        <div
          role="status"
          className="mb-4 animate-fade-up rounded-lg border border-[var(--border-subtle)] bg-overlay px-3 py-2 text-xs">
          
            {notice}
          </div>
        }

        {children}
      </div>
    </div>);

}