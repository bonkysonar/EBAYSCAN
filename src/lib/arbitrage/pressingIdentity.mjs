import { normalizedGtin } from "../../../scripts/lib/normalizedGtin.mjs";

// Compare the whole set. "Vol. I" is not "Volumes 1 & 2", even when
// removing punctuation would make the base title an exact substring.
function volumes(text) {
  const numbers = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  const words = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const token = "(?:\\d{1,3}|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\\b";
  const list = new RegExp("\\b(?:vol(?:ume)?s?|parts?|pts?)\\.?\\s*#?\\s*("+token+"(?:\\s*(?:&|and|\\+|,|/|[-–])\\s*"+token+")*)", "gi");
  const values = new Set();
  for (const match of String(text).toLowerCase().matchAll(list)) {
    for (const n of match[1].match(new RegExp(token, "g")) ?? []) {
      const ordinal = Math.max(numbers.indexOf(n), words.indexOf(n));
      values.add(String(ordinal > 0 ? ordinal : Number(n) || n));
    }
  }
  return [...values].sort().join("/");
}

export function pressingFacts(text, barcode) {
  const cleaned = String(text ?? "").toLowerCase();
  const codes = [...new Set([barcode, ...cleaned.match(/\b\d{12,14}\b/g) ?? []].map(normalizedGtin).filter(Boolean))];
  const countText = cleaned.replace(/\b(?:vol(?:ume)?s?|part|pt)\.?\s*\d+\b/g,"");
  const counts = new Set();
  for (const match of countText.matchAll(/\b([1-9]\d?)\s*(?:[x×-]\s*)?(?:lps?|vinyl\s+(?:lps?|records?|discs?)|discs?|records?)\b/g))
    counts.add(Number(match[1]));
  if (/\b(?:double|dbl)\s*[- ]?(?:lp|vinyl|album)\b/.test(cleaned)) counts.add(2);
  if (/\btriple\s*[- ]?(?:lp|vinyl|album)\b/.test(cleaned)) counts.add(3);
  const anniversary = cleaned.match(/\b(\d+)(?:th|rd|st|nd)?\s*(?:anniversary|anniv|ann|anni)\b/);
  return { codes, volume: volumes(cleaned), counts: [...counts].sort(),
    anniversary: anniversary?.[1] ?? (/\b(?:anniversary|anniv)\b/.test(cleaned) ? "unspecified" : "") };
}

export function pressingConflict(expected, observed, distinctive = false) {
  if (expected.codes.length > 1 || observed.codes.length > 1 ||
      (expected.codes.length && observed.codes.length && expected.codes[0] !== observed.codes[0])) return true;
  if (expected.volume !== observed.volume) return true;
  const eitherGeneric = [expected.anniversary, observed.anniversary].includes("unspecified");
  if (expected.anniversary !== observed.anniversary &&
      !(expected.anniversary && observed.anniversary && eitherGeneric) &&
      !(distinctive && expected.anniversary && !observed.anniversary)) return true;
  return expected.counts.length > 1 || observed.counts.length > 1 ||
    (expected.counts[0] ?? 1) !== (observed.counts[0] ?? 1);
}
