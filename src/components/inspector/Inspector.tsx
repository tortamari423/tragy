import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Coins, Files, ScanSearch, Sigma, BoxIcon } from "lucide-react";
import { cn } from "../../lib/cn";
import { useStudio, InspectorSection } from "../../state/store";
import { ContextPanel } from "./ContextPanel";
import { FilesPanel, PipelinePanel, QuotaPanel, TokensPanel } from "./panels";
const SECTIONS: {
  id: InspectorSection;
  label: string;
  hint: string;
  icon: typeof Files;
  render: () => JSX.Element;
}[] = [{
  id: 'context',
  label: 'Context',
  hint: 'exactly what gets sent',
  icon: ScanSearch,
  render: () => <ContextPanel />
}, {
  id: 'files',
  label: 'Files',
  hint: 'index & staleness',
  icon: Files,
  render: () => <FilesPanel />
}, {
  id: 'tokens',
  label: 'Tokens',
  hint: 'in / out / cached',
  icon: Sigma,
  render: () => <TokensPanel />
}, {
  id: 'cost',
  label: 'Quota',
  hint: 'requests and reset',
  icon: Coins,
  render: () => <QuotaPanel />
}, {
  id: 'pipeline',
  label: 'Pipeline',
  hint: 'models & quality dial',
  icon: BoxIcon,
  render: () => <PipelinePanel />
}];
export function Inspector() {
  const section = useStudio((s) => s.ui.inspectorSection);
  const setUi = useStudio((s) => s.setUi);
  return <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center px-3">
        <h2 className="text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">Inspector</h2>
      </div>
      <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto pb-6">
        {SECTIONS.map((item) => {
        const open = section === item.id;
        return <section key={item.id} className="border-t border-[var(--border-subtle)]">
              <button type="button" aria-expanded={open} onClick={() => setUi({
            inspectorSection: item.id
          })} className="focus-ring flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors duration-120 hover:bg-overlay/50">
                <item.icon className={cn('size-3.5 shrink-0', open ? 'text-primary' : 'text-tertiary')} strokeWidth={1.85} aria-hidden />
                <span className="text-sm font-medium">{item.label}</span>
                <span className="truncate text-2xs text-tertiary">{item.hint}</span>
                <span className="flex-1" />
                <ChevronDown className={cn('size-3 shrink-0 text-tertiary transition-transform duration-200 ease-entrance', open && 'rotate-180')} aria-hidden />
              </button>
              <AnimatePresence initial={false}>
                {open && <motion.div initial={{
              height: 0,
              opacity: 0
            }} animate={{
              height: 'auto',
              opacity: 1
            }} exit={{
              height: 0,
              opacity: 0
            }} transition={{
              duration: 0.2,
              ease: [0.32, 0.72, 0, 1]
            }} className="overflow-hidden">
                    <div className="px-3 pb-4">{item.render()}</div>
                  </motion.div>}
              </AnimatePresence>
            </section>;
      })}
      </div>
    </div>;
}