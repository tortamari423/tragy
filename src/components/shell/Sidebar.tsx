import { Activity, Beaker, Blocks, BookText, Bot, ChevronLeft, Database, FlaskConical, History, LayoutDashboard, Palette, Route as RouteIcon, ScrollText, Settings as SettingsIcon, Sparkles, Stethoscope, Trophy, UsersRound, Wrench, BoxIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "../../lib/cn";
import { AnimatedNumber } from "../primitives/AnimatedNumber";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/Tooltip";
import { formatCents } from "../../engine/format";
import { formatResetIn } from "../../engine/quota";
import { useQuota } from "../../state/useQuota";
import { useStudio } from "../../state/store";
interface NavItem {
  to: string;
  label: string;
  icon: BoxIcon;
}
const PRIMARY: NavItem[] = [{
  to: '/',
  label: 'Workspace',
  icon: Sparkles
}, {
  to: '/projects',
  label: 'Projects',
  icon: LayoutDashboard
}, {
  to: '/memory',
  label: 'Project Memory',
  icon: BookText
}];
const LIBRARY: NavItem[] = [{
  to: '/agents',
  label: 'AI Agents',
  icon: Bot
}, {
  to: '/design-presets',
  label: 'Design Presets',
  icon: Palette
}, {
  to: '/skill-presets',
  label: 'Skill Presets',
  icon: Wrench
}, {
  to: '/components',
  label: 'Components',
  icon: Blocks
}];
const LAB: NavItem[] = [{
  to: '/lab/providers',
  label: 'Providers',
  icon: Stethoscope
}, {
  to: '/lab/playground',
  label: 'Playground',
  icon: FlaskConical
}, {
  to: '/lab/prompts',
  label: 'Prompts',
  icon: ScrollText
}, {
  to: '/lab/datasets',
  label: 'Datasets',
  icon: Database
}, {
  to: '/lab/experiments',
  label: 'Experiments',
  icon: Beaker
}, {
  to: '/lab/results',
  label: 'Results',
  icon: Trophy
}, {
  to: '/lab/router',
  label: 'Router',
  icon: RouteIcon
}, {
  to: '/lab/observe',
  label: 'Observe',
  icon: Activity
}, {
  to: '/lab/review',
  label: 'Review',
  icon: UsersRound
}];
const FOOTER_NAV: NavItem[] = [{
  to: '/history',
  label: 'History',
  icon: History
}, {
  to: '/settings',
  label: 'Settings',
  icon: SettingsIcon
}];
function Item({
  item,
  collapsed



}: {item: NavItem;collapsed: boolean;}) {
  const content = <NavLink to={item.to} end={item.to === '/'} className={({
    isActive
  }) => cn('focus-ring group relative flex items-center gap-2.5 rounded-lg py-1.5 text-sm transition-colors duration-120', collapsed ? 'justify-center px-0' : 'px-2.5', isActive ? 'bg-overlay text-foreground shadow-[inset_0_1px_0_var(--border-subtle)]' : 'text-muted-foreground hover:bg-overlay/60 hover:text-foreground')}>
      {({
      isActive
    }) => <>
          {isActive && <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-primary" aria-hidden />}
          <item.icon className="size-4 shrink-0" strokeWidth={1.85} aria-hidden />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>}
    </NavLink>;
  if (!collapsed) return content;
  return <Tooltip>
      <TooltipTrigger asChild>{content}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>;
}
export function Sidebar() {
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const collapsed = ui.sidebarCollapsed;
  const quota = useQuota();
  const remaining = quota.requestsRemainingToday;
  const total = quota.requestsUsedToday + remaining;
  return <nav aria-label="Primary" className={cn('scrollbar-slim flex h-full flex-col gap-4 overflow-y-auto border-r border-[var(--border-subtle)] bg-sidebar py-2.5', collapsed ? 'items-stretch px-2' : 'px-2')}>
      <div className="flex flex-col gap-0.5">
        {PRIMARY.map((item) => <Item key={item.to} item={item} collapsed={collapsed} />)}
      </div>

      <div className="flex flex-col gap-0.5">
        {!collapsed && <p className="px-2.5 pb-1 text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">
            Library
          </p>}
        {LIBRARY.map((item) => <Item key={item.to} item={item} collapsed={collapsed} />)}
      </div>

      <div className="flex flex-col gap-0.5">
        {!collapsed && <p className="px-2.5 pb-1 text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">
            Lab
          </p>}
        {LAB.map((item) => <Item key={item.to} item={item} collapsed={collapsed} />)}
      </div>

      <div className="flex flex-col gap-0.5">
        {!collapsed && <p className="px-2.5 pb-1 text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">
            Activity
          </p>}
        {FOOTER_NAV.map((item) => <Item key={item.to} item={item} collapsed={collapsed} />)}
      </div>

      <div className="flex-1" />

      <button type="button" onClick={() => setUi({
      costDrawerOpen: true
    })} className={cn('focus-ring flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-raised px-2 py-1.5 text-left transition-colors duration-120 hover:bg-overlay', collapsed && 'justify-center px-0')} aria-label="Open quota drawer">
        <span className={cn('size-1.5 shrink-0 rounded-full', remaining > total * 0.2 ? 'bg-success' : 'bg-warning')} aria-hidden />
        {!collapsed && <span className="min-w-0 flex-1">
            <span className="num block text-xs font-medium">
              <AnimatedNumber value={remaining} format={(v) => `${Math.round(v)}`} /> requests left
            </span>
            <span className="num block text-2xs text-muted-foreground">
              resets in {formatResetIn(quota.resetAt)} · {formatCents(0)}
            </span>
          </span>}
      </button>

      <button type="button" onClick={() => setUi({
      sidebarCollapsed: !collapsed
    })} className={cn('focus-ring flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground transition-colors duration-120 hover:bg-overlay hover:text-foreground', collapsed && 'justify-center px-0')} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        <ChevronLeft className={cn('size-3.5 transition-transform duration-200 ease-entrance', collapsed && 'rotate-180')} aria-hidden />
        {!collapsed && 'Collapse'}
      </button>
    </nav>;
}