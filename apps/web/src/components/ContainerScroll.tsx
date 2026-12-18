import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";

/**
 * A panel that lies back in 3D as it enters from below and settles flat as it reaches the reading position, after the
 * Container Scroll Animation pattern from 21st.dev. The tilt, scale and rise are tied to the scroll position, not to
 * a timer, so they run forward and back with the page. Only transforms change, so nothing reflows; with reduced
 * motion the panel is simply flat.
 */

const NARROW = "(max-width: 768px)";

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function ContainerScroll({ children }: { children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const narrow = useNarrow();
  // Progress runs from the stage's top edge entering the bottom of the screen to it reaching 30% from the top, which
  // is when the panel is flat and the controls inside it are comfortable to use.
  const { scrollYProgress } = useScroll({ target: stageRef, offset: ["start end", "start 30%"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [narrow ? 10 : 22, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [narrow ? 0.94 : 0.92, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [48, 0]);

  return (
    <div ref={stageRef} className="scroll-stage">
      <motion.div className="scroll-stage__card" style={reduced ? undefined : { rotateX, scale, y }}>
        {children}
      </motion.div>
    </div>
  );
}
