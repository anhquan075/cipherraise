/**
 * True when `amount` (a whole number such as "1234") shows up in `text`:
 * - as a number: `1234`, `1,234`, `1234.0`, but not inside another number (`1,234,567`, `12,345`, `1234.5`);
 * - in the contract's 6-decimal units, as a decimal integer (`1234000000`);
 * - as hex, unpadded (`0x498d5880`) or as a 32-byte word anywhere, including inside ABI-encoded data.
 */
export function mentions(text: string, amount: string): boolean {
  const grouped = Number(amount).toLocaleString("en-US");
  const number = new RegExp(`(?<![0-9A-Za-z.,])(?:${amount}|${grouped})(?:\\.0+)?(?![0-9A-Za-z]|,\\d|\\.\\d)`);
  const units = BigInt(amount) * 1_000_000n;
  const unitsDecimal = new RegExp(`(?<![0-9A-Za-z])${units}(?![0-9A-Za-z])`);
  const hexUnpadded = new RegExp(`(?<![0-9a-fA-F])(?:0x)?0*${units.toString(16)}(?![0-9a-fA-F])`, "i");
  const hexWord = new RegExp(units.toString(16).padStart(64, "0"), "i");
  return number.test(text) || unitsDecimal.test(text) || hexUnpadded.test(text) || hexWord.test(text);
}
