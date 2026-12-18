import { useEffect, useState } from "react";

const GLYPHS = "0123456789abcdef";

interface CipherTextProps {
  text: string;
  active?: boolean;
  className?: string;
}

export function CipherText({ text, active = true, className = "" }: CipherTextProps) {
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !active) {
      setRendered(text);
      return;
    }
    let frame = 0;
    const totalFrames = 14;
    let raf = 0;

    const tick = () => {
      frame += 1;
      const revealCount = Math.floor((frame / totalFrames) * text.length);
      let next = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (i < revealCount || ch === " " || ch === ".") {
          next += ch;
        } else {
          next += GLYPHS[(i * 7 + frame * 3) % GLYPHS.length];
        }
      }
      setRendered(next);
      if (frame < totalFrames) {
        raf = requestAnimationFrame(tick);
      } else {
        setRendered(text);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, active]);

  return (
    <span className={className} aria-label={text}>
      {rendered}
    </span>
  );
}
