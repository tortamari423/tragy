import { useCallback, useEffect, useRef } from 'react';
import { cn } from '../../lib/cn';

interface ResizeHandleProps {
  onDelta: (delta: number) => void;
  label: string;
  className?: string;
}

/** 1px visual seam with an 8px draggable hit area, keyboard-operable. */
export function ResizeHandle({ onDelta, label, className }: ResizeHandleProps) {
  const dragging = useRef(false);
  const lastX = useRef(0);

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      if (!dragging.current) return;
      const delta = event.clientX - lastX.current;
      lastX.current = event.clientX;
      if (delta !== 0) onDelta(delta);
    },
    [onDelta]
  );

  const stop = useCallback(() => {
    dragging.current = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stop);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stop);
    };
  }, [onPointerMove, stop]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      onPointerDown={(event) => {
        dragging.current = true;
        lastX.current = event.clientX;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          onDelta(event.shiftKey ? -32 : -8);
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          onDelta(event.shiftKey ? 32 : 8);
        }
      }}
      className={cn(
        'group relative z-10 flex w-2 shrink-0 cursor-col-resize items-stretch justify-center outline-none',
        className
      )}>
      
      <span className="h-full w-px bg-[var(--border-subtle)] transition-colors duration-120 group-hover:bg-[var(--primary)] group-focus-visible:bg-[var(--primary)]" />
    </div>);

}