/**
 * A structural hairline grid behind the hero copy, with four corner registration ticks. The grid is quiet around the
 * copy and gathers its detail toward the edges. It is static: no motion, so nothing here needs a reduced-motion path.
 */
export function HeroGrid() {
  return (
    <div className="hero-grid" aria-hidden="true">
      <span className="hero-grid__tick" data-pos="top-start" />
      <span className="hero-grid__tick" data-pos="top-end" />
      <span className="hero-grid__tick" data-pos="bottom-start" />
      <span className="hero-grid__tick" data-pos="bottom-end" />
    </div>
  );
}
