import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

interface MotionSwapProps {
  /** Key that triggers a smooth enter transition whenever the active tab, mode, or step changes. */
  swapKey: string | number;
  className?: string;
  children: ReactNode;
}

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Smooth GPU-only transition for switched panels, tabs, and mode changes.
 * Mounts the incoming panel immediately so keyboard focus (e.g. ArrowRight -> Tab)
 * and button actions never target an exiting panel.
 */
export function MotionSwap({ swapKey, className, children }: MotionSwapProps) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      key={swapKey}
      className={className}
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.2, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

interface MotionCollapseProps {
  open: boolean;
  className?: string;
  children: ReactNode;
}

function CollapseInner({ className, children }: { className?: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const isPresent = useIsPresent();
  return (
    <motion.div
      className={className}
      style={{ overflow: "hidden", pointerEvents: isPresent ? "auto" : "none" }}
      inert={!isPresent ? true : undefined}
      initial={reduced ? false : { opacity: 0, height: 0, y: -4 }}
      animate={{ opacity: 1, height: "auto", y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
      transition={reduced ? { duration: 0 } : { duration: 0.22, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Smooth open/close disclosure transition for collapsible drawers (reduced-motion safe). */
export function MotionCollapse({ open, className, children }: MotionCollapseProps) {
  return (
    <AnimatePresence initial={false}>
      {open && <CollapseInner className={className}>{children}</CollapseInner>}
    </AnimatePresence>
  );
}
