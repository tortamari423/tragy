import { useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { clamp } from '../../engine/format';
import { useStudio } from '../../state/store';
import { FreeTierNotice } from '../onboarding/FreeTierNotice';
import { CommandPalette } from './CommandPalette';
import { QuotaDrawer } from './QuotaDrawer';
import { ResizeHandle } from './ResizeHandle';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const selectMode = useStudio((s) => s.selectMode);
  const settings = useStudio((s) => s.settings);
  const navigate = useNavigate();

  /* theme */
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.style.colorScheme = settings.theme;
  }, [settings.theme]);

  /* global keyboard: palette, mode gate shortcuts, sidebar */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setUi({ paletteOpen: !ui.paletteOpen });
        return;
      }
      if (meta && ['1', '2', '3'].includes(event.key)) {
        event.preventDefault();
        selectMode(event.key === '1' ? 'text' : event.key === '2' ? 'component' : 'web');
        navigate('/');
        return;
      }
      if (meta && event.key === 'b') {
        event.preventDefault();
        setUi({ sidebarCollapsed: !ui.sidebarCollapsed });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, selectMode, setUi, ui.paletteOpen, ui.sidebarCollapsed]);

  /* transient notice */
  useEffect(() => {
    if (!ui.notice) return;
    const timer = setTimeout(() => setUi({ notice: null }), 6000);
    return () => clearTimeout(timer);
  }, [setUi, ui.notice]);

  const sidebarWidth = ui.sidebarCollapsed ? 56 : ui.sidebarWidth;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-base text-foreground">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <div style={{ width: sidebarWidth }} className="shrink-0 transition-[width] duration-200 ease-entrance">
          <Sidebar />
        </div>
        {!ui.sidebarCollapsed &&
        <ResizeHandle
          label="Resize sidebar"
          onDelta={(delta) => setUi({ sidebarWidth: clamp(ui.sidebarWidth + delta, 208, 300) })} />

        }
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <QuotaDrawer />
      <FreeTierNotice />

      <AnimatePresence>
        {ui.notice &&
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          className="glass pointer-events-auto fixed bottom-4 left-1/2 z-50 flex max-w-[560px] -translate-x-1/2 items-center gap-3 rounded-xl border border-[var(--border-subtle)] px-3 py-2"
          role="status">
          
            <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
            <p className="text-xs">{ui.notice}</p>
            <button
            type="button"
            onClick={() => setUi({ notice: null })}
            className="focus-ring rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Dismiss">
            
              <X className="size-3" aria-hidden />
            </button>
          </motion.div>
        }
      </AnimatePresence>
    </div>);

}