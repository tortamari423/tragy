import { motion } from 'framer-motion';
import { ShieldAlert } from 'lucide-react';
import { listModels } from '../../engine/modelCatalog';
import { useStudio } from '../../state/store';
import { Button } from '../ui/Button';

/**
 * Mandatory onboarding disclosure for the free tier. Shown once, cannot be
 * dismissed without acknowledging, and stays discoverable afterwards in
 * Settings → Privacy and the FREE TIER badge in the top bar.
 */
export function FreeTierNotice() {
  const acknowledged = useStudio((s) => s.settings.privacyAcknowledgedAt);
  const setSettings = useStudio((s) => s.setSettings);

  if (acknowledged) return null;

  const models = listModels();

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[oklch(0_0_0/0.6)]" aria-hidden />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="free-tier-title"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="glass relative z-10 w-full max-w-[520px] rounded-xl border border-[var(--border-strong)] p-5">
        
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--warning)_18%,transparent)]">
            <ShieldAlert className="size-4 text-warning" aria-hidden />
          </span>
          <div>
            <h2 id="free-tier-title" className="text-md font-semibold tracking-tight">
              This studio runs on the Google Gemini free tier
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Before you start, three things you should know.
            </p>
          </div>
        </div>

        <ul className="mt-4 space-y-2.5 text-xs">
          <li className="rounded-lg border border-[var(--border-subtle)] px-3 py-2.5">
            <p className="font-medium">Your inputs may train the model.</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              Google may use free-tier prompts, project context and outputs to improve its products.
              Do not send anything you cannot share. You can restrict context to summaries only in
              Settings → Privacy.
            </p>
          </li>
          <li className="rounded-lg border border-[var(--border-subtle)] px-3 py-2.5">
            <p className="font-medium">Requests are the budget, not dollars.</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              Total spend is $0.00. Instead, {models.length} free models share per-minute and
              per-day request limits. Runs are paced against them and you will see a "queued — free
              quota pacing" state rather than a silent stall.
            </p>
          </li>
          <li className="rounded-lg border border-[var(--border-subtle)] px-3 py-2.5">
            <p className="font-medium">Safety filters can block legitimate code.</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              When that happens the studio names the block reason and offers a rephrased retry — it
              is not presented as a model failure.
            </p>
          </li>
        </ul>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-2xs text-tertiary">
            This notice stays available in Settings → Privacy.
          </p>
          <Button size="sm" onClick={() => setSettings({ privacyAcknowledgedAt: Date.now() })}>
            I understand
          </Button>
        </div>
      </motion.div>
    </div>);

}