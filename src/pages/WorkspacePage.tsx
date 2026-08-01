import { motion } from 'framer-motion';
import { Bot, Code2, MessageSquare, MonitorPlay } from 'lucide-react';
import { cn } from '../lib/cn';
import { AGENTS } from '../engine/agents';
import { clamp, formatCents, formatTokens } from '../engine/format';
import { getModel } from '../engine/modelCatalog';
import { useStudio } from '../state/store';
import { ResizeHandle } from '../components/shell/ResizeHandle';
import { Inspector } from '../components/inspector/Inspector';
import { ChatTab } from '../components/chat/ChatTab';
import { AgentsTab } from '../components/agents/AgentsTab';
import { CodeTab } from '../components/code/CodeTab';
import { PreviewTab } from '../components/preview/PreviewTab';
import { Button } from '../components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle } from
'../components/ui/Dialog';
import type { WorkspaceTab } from '../state/store';

const TABS: {id: WorkspaceTab;label: string;icon: typeof Bot;}[] = [
{ id: 'chat', label: 'Chat', icon: MessageSquare },
{ id: 'preview', label: 'Preview', icon: MonitorPlay },
{ id: 'code', label: 'Code', icon: Code2 },
{ id: 'agents', label: 'Agents', icon: Bot }];


export function WorkspacePage() {
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const artifacts = useStudio((s) => s.artifacts);
  const pipelines = useStudio((s) => s.pipelines);
  const tasks = useStudio((s) => s.tasks);
  const confirmPendingRun = useStudio((s) => s.confirmPendingRun);
  const cancelPendingRun = useStudio((s) => s.cancelPendingRun);
  const approveThresholdRequests = useStudio((s) => s.settings.approveThresholdRequests);

  const activeTask = tasks.find((t) => t.id === ui.activeTaskId);
  const pipeline = pipelines.find((p) => p.id === activeTask?.pipelineId);
  const proposed = artifacts.filter((a) => a.taskId === activeTask?.id && a.status === 'proposed').length;
  const runningSteps = pipeline?.steps.filter((s) => s.status === 'running').length ?? 0;

  const counts: Record<WorkspaceTab, string | undefined> = {
    chat: undefined,
    preview: undefined,
    code: proposed ? String(proposed) : undefined,
    agents: runningSteps ? '•' : undefined
  };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col">
        <div
          role="tablist"
          aria-label="Workspace views"
          className="flex h-9 shrink-0 items-center gap-0.5 border-b border-[var(--border-subtle)] px-2">
          
          {TABS.map((tab) => {
            const active = ui.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setUi({ activeTab: tab.id })}
                className={cn(
                  'focus-ring relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm transition-colors duration-120',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}>
                
                <tab.icon className="size-3.5" strokeWidth={1.85} aria-hidden />
                {tab.label}
                {counts[tab.id] &&
                <span className="num rounded-full bg-primary/15 px-1.5 text-2xs text-primary">
                    {counts[tab.id]}
                  </span>
                }
                {active &&
                <motion.span
                  layoutId="workspace-tab"
                  className="absolute inset-x-1 -bottom-[5px] h-[2px] rounded-full bg-primary"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }} />

                }
              </button>);

          })}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {ui.activeTab === 'chat' && <ChatTab />}
          {ui.activeTab === 'preview' && <PreviewTab />}
          {ui.activeTab === 'code' && <CodeTab />}
          {ui.activeTab === 'agents' && <AgentsTab />}
        </div>
      </section>

      <ResizeHandle
        label="Resize inspector"
        onDelta={(delta) => setUi({ inspectorWidth: clamp(ui.inspectorWidth - delta, 320, 460) })} />
      

      <aside
        style={{ width: ui.inspectorWidth }}
        className="hidden shrink-0 border-l border-[var(--border-subtle)] bg-sidebar lg:block">
        
        <Inspector />
      </aside>

      <Dialog
        open={Boolean(ui.pendingRun)}
        onOpenChange={(open) => {
          if (!open) cancelPendingRun();
        }}>
        
        <DialogContent className="max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Approve free-tier requests</DialogTitle>
            <DialogDescription>
              This run needs more than your {approveThresholdRequests}-request pre-flight threshold.
              Nothing is sent until you approve. Monetary cost is {formatCents(0)} — the constraint
              is your daily free quota.
            </DialogDescription>
          </DialogHeader>

          {ui.pendingRun &&
          <div className="rounded-lg border border-[var(--border-subtle)] bg-raised">
              <div className="flex items-baseline justify-between border-b border-[var(--border-subtle)] px-3 py-2">
                <span className="text-sm font-medium">Estimate</span>
                <span className="num text-sm font-semibold">
                  {ui.pendingRun.preflight.perAgent.length} requests ·{' '}
                  {formatTokens(ui.pendingRun.preflight.tokens)} tokens · {formatCents(0)}
                </span>
              </div>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {ui.pendingRun.preflight.perAgent.map((row) =>
              <li key={row.agent} className="px-3 py-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs">{AGENTS[row.agent].name}</span>
                      <span className="num shrink-0 text-2xs text-muted-foreground">
                        {getModel(row.modelId).displayName} · {formatTokens(row.tokens)} tok · 1 req
                      </span>
                    </div>
                  </li>
              )}
              </ul>
            </div>
          }

          <DialogFooter>
            <Button variant="ghost" onClick={cancelPendingRun}>
              Cancel
            </Button>
            <Button onClick={() => void confirmPendingRun()}>Approve and run</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>);

}