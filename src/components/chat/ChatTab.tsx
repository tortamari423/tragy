import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MessagesSquare } from 'lucide-react';
import { MODE_META } from '../../engine/agents';
import { formatCents, relativeTime } from '../../engine/format';
import { useStudio } from '../../state/store';
import { EmptyState } from '../primitives/EmptyState';
import { ModeBadge } from '../primitives/Bits';
import { Composer } from './Composer';
import { MessageRow } from './Message';
import type { Mode } from '../../engine/types';

const SUGGESTIONS: {mode: Mode;label: string;prompt: string;}[] = [
{
  mode: 'text',
  label: 'Explain a tradeoff',
  prompt: 'Explain when to virtualise a table versus paginate it, and what breaks at scale.'
},
{
  mode: 'component',
  label: 'Generate a component',
  prompt: 'Create a usage summary card with a delta, sparkline and an alerting state.'
},
{
  mode: 'web',
  label: 'Build a feature',
  prompt:
  'Build a reports experience with a schedule list, a builder drawer and export states for CSV and PDF, using the existing registry.'
}];


export function ChatTab() {
  const projectId = useStudio((s) => s.activeProjectId);
  const messages = useStudio((s) => s.messages);
  const tasks = useStudio((s) => s.tasks);
  const setUi = useStudio((s) => s.setUi);
  const selectMode = useStudio((s) => s.selectMode);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const thread = useMemo(
    () => messages.filter((m) => m.projectId === projectId).sort((a, b) => a.createdAt - b.createdAt),
    [messages, projectId]
  );

  const lastLength = thread[thread.length - 1]?.content.length ?? 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.length, lastLength]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto">
        {thread.length === 0 ?
        <div className="flex h-full items-center justify-center">
            <EmptyState
            icon={MessagesSquare}
            title="No task in this thread yet"
            description="Pick a mode below — the composer stays locked until you do, because the mode decides which agents may run and what context they receive."
            action={
            <div className="flex flex-wrap justify-center gap-1.5">
                  {SUGGESTIONS.map((s) =>
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  selectMode(s.mode);
                  setDraft(s.prompt);
                }}
                className="focus-ring rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-muted-foreground transition-colors duration-120 hover:bg-overlay hover:text-foreground">
                
                      <span
                  className="mr-1.5 inline-block size-1.5 rounded-full align-middle"
                  style={{ background: MODE_META[s.mode].accentVar }}
                  aria-hidden />
                
                      {s.label}
                    </button>
              )}
                </div>
            } />
          
          </div> :

        <div className="mx-auto max-w-[860px] space-y-4 px-4 py-5">
            {thread.map((message, index) => {
            const previous = thread[index - 1];
            const newTask = !previous || previous.taskId !== message.taskId;
            const task = tasks.find((t) => t.id === message.taskId);
            return (
              <div key={message.id} className="space-y-4">
                  {newTask && task &&
                <div className="flex items-center gap-2 pt-1">
                      <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden />
                      <button
                    type="button"
                    onClick={() => setUi({ activeTaskId: task.id })}
                    className="focus-ring flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-raised px-2.5 py-1">
                    
                        <ModeBadge mode={task.mode} />
                        <span className="max-w-[280px] truncate text-2xs text-muted-foreground">
                          {task.title}
                        </span>
                        <span className="num text-2xs text-tertiary">
                          {formatCents(task.costCents)} · {relativeTime(task.createdAt)}
                        </span>
                      </button>
                      <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden />
                    </div>
                }
                  <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1], delay: Math.min(index, 6) * 0.028 }}>
                  
                    <MessageRow message={message} onReuse={setDraft} />
                  </motion.div>
                </div>);

          })}
            <div ref={bottomRef} className="h-1" />
          </div>
        }
      </div>

      <Composer draft={draft} setDraft={setDraft} />
    </div>);

}