/**
 * Official Four.meme four-finger hand mark from Four.meme's public Brand Kit
 * (https://four-meme.gitbook.io/four.meme/brand/brand-kit -> FOUR-logo4.png), sized for the UI.
 * The mark and the Four.meme name belong to Four.meme; it appears here only to say which platform a raise launches on.
 */
export function FourMemeMark({ className }: { className?: string }) {
  return (
    <img
      src="/partners/four-meme-mark-160.webp"
      alt=""
      aria-hidden="true"
      width={160}
      height={160}
      className={className}
    />
  );
}
