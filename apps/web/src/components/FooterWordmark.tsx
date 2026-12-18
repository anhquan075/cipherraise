import { useLayoutEffect, useRef, type PointerEvent } from "react";

/**
 * The brand name set edge to edge. Its size is solved from the measured width, so it fills the row exactly at any
 * screen size, and a soft gold light follows the pointer across the letters. Decoration only, so it is hidden from
 * the accessibility tree. The technique, a measured fit plus a pointer-masked second copy, follows the Prestige UI
 * footer wordmark; the code is written for this project's plain CSS tokens.
 */
export function FooterWordmark({ text }: { text: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const riseRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    const rise = riseRef.current;
    if (!box || !measure || !rise) return;

    // The size is written straight to the element, so resizing never re-renders.
    const fit = () => {
      // Negative tracking also follows the last letter, so add it back or the glyphs overhang on the right.
      const natural = measure.getBoundingClientRect().width + 3.5;
      if (natural <= 3.5) return;
      box.style.setProperty("--wordmark-size", `${(box.clientWidth / natural) * 100}px`);
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(box);
    document.fonts?.ready.then(fit).catch(() => {});

    if (!("IntersectionObserver" in window)) return () => resize.disconnect();
    // The .js class scopes the hidden state, so the wordmark stays visible whenever scripting is off.
    document.documentElement.classList.add("js");
    // Arm the hidden state only now, so the wordmark is visible whenever this script does not get this far.
    rise.dataset.reveal = "pending";
    const reveal = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          rise.dataset.reveal = "done";
          reveal.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    reveal.observe(box);
    return () => {
      resize.disconnect();
      reveal.disconnect();
    };
  }, [text]);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--wx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--wy", `${event.clientY - rect.top}px`);
  };

  return (
    <div ref={boxRef} className="footer-wordmark" aria-hidden="true" onPointerMove={move}>
      <span ref={measureRef} className="footer-wordmark__measure">
        {text}
      </span>
      <div ref={riseRef} className="footer-wordmark__rise">
        <span className="footer-wordmark__letters footer-wordmark__ink">{text}</span>
        <span className="footer-wordmark__letters footer-wordmark__lit">{text}</span>
      </div>
    </div>
  );
}
