export function walletAmount(input: string): string | null {
  const text = input.trim();
  // A single comma followed by three digits could be a thousands separator.
  if (/^[1-9]\d{0,2},\d{3}$/.test(text)) return null;
  if (/^\d{1,3}(,\d{3})+\.\d{1,6}$/.test(text) || /^\d{1,3}(,\d{3}){2,}$/.test(text)) {
    return text.replaceAll(",", "");
  }
  if (!/^(?:\d+(?:[.,]\d{0,6})?|[.,]\d{1,6})$/.test(text)) return null;
  return text.replace(",", ".").replace(/^\./, "0.");
}
