import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

interface MotionSwapProps {
  /** Key that triggers a smooth exit/enter transition whenever the active tab, mode, or step changes. */
  swapKey: string | number;
  className?: string;
  children: ReactNode;
}

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Smooth GPU-only transition for switched panels, tabs, and mode changes.
 * Collapses to an instant swap when the user prefers reduced motion.
 */
export function MotionSwap({ swapKey, className, children }: MotionSwapProps) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={swapKey}
        className={className}
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0, pointerEvents: "auto" }}
        exit={reduced ? { opacity: 1, pointerEvents: "none" } : { opacity: 0, y: -4, pointerEvents: "none" }}
        transition={reduced ? { duration: 0 } : { duration: 0.2, ease: EASE }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
