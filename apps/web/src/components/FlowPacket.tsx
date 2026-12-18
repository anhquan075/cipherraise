import { useEffect, useRef } from "react";

/** One cycle of a packet's trip, in seconds: it appears, waits, glides along the connector, waits, and fades. */
const CYCLE = 5.2;
/** Seconds between one packet leaving and the next, when a call carries several. */
const STAGGER = 1.1;
/** Seconds before the first packet leaves, so the connector finishes drawing first. */
const LEAD = 1;

/**
 * A packet that rides a connector. It eases out of the sender, glides, then eases into the receiver, holding still for
 * a moment at each end, and fades in and out there so it never pops. SMIL runs it; begin is set by script so a packet
 * that mounts late still starts from the sender rather than part way along.
 */
export function FlowPacket({ path, index, children }: { path: string; index: number; children: React.ReactNode }) {
  const motion = useRef<SVGAnimateMotionElement>(null);
  const fade = useRef<SVGAnimateElement>(null);

  useEffect(() => {
    const at = LEAD + index * STAGGER;
    motion.current?.beginElementAt(at);
    fade.current?.beginElementAt(at);
  }, [path, index]);

  return (
    <g opacity={0}>
      {children}
      <animateMotion
        ref={motion}
        dur={`${CYCLE}s`}
        begin="indefinite"
        repeatCount="indefinite"
        path={path}
        calcMode="spline"
        keyPoints="0.08;0.08;0.92;0.92"
        keyTimes="0;0.16;0.78;1"
        keySplines="0 0 1 1;0.45 0 0.2 1;0 0 1 1"
      />
      <animate
        ref={fade}
        attributeName="opacity"
        dur={`${CYCLE}s`}
        begin="indefinite"
        repeatCount="indefinite"
        values="0;1;1;0;0"
        keyTimes="0;0.1;0.8;0.92;1"
      />
    </g>
  );
}
