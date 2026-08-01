import { useEffect, useState } from 'react';
import { useReducedMotion, useSpring } from 'framer-motion';
import { cn } from '../../lib/cn';

interface AnimatedNumberProps {
  value: number;
  format?: (value: number) => string;
  className?: string;
}

/** Counters animate, but with tabular numerals and no reflow. */
export function AnimatedNumber({ value, format, className }: AnimatedNumberProps) {
  const reduced = useReducedMotion();
  const spring = useSpring(value, { stiffness: 260, damping: 30, mass: 0.6 });
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    spring.set(value);
  }, [reduced, spring, value]);

  useEffect(() => {
    const unsubscribe = spring.on('change', (v) => setDisplay(v));
    return () => unsubscribe();
  }, [spring]);

  const shown = reduced ? value : display;
  return <span className={cn('num tabular-nums', className)}>{format ? format(shown) : Math.round(shown)}</span>;
}