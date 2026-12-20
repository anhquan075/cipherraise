/**
 * Official Four.meme four-finger hand mark from Four.meme's public Brand Kit
 * (https://four-meme.gitbook.io/four.meme/brand/brand-kit -> FOUR-logo4.png), unmodified.
 * The mark and the Four.meme name belong to Four.meme; it appears here only to say which platform a raise launches on.
 */
export function FourMemeMark({ className }: { className?: string }) {
  return (
    <img
      src="/partners/four-meme-mark.png"
      alt=""
      aria-hidden="true"
      width={500}
      height={500}
      className={className}
    />
  );
}
