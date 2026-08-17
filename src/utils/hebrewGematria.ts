const GEMATRIA_LETTER_VALUES: Array<[number, string]> = [
  [400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"],
  [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"],
  [40, "מ"], [30, "ל"], [20, "כ"], [10, "י"],
  [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"],
  [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"],
];

function toHebrewLetters(value: number): string {
  let remaining = value;
  let letters = "";

  for (const [amount, letter] of GEMATRIA_LETTER_VALUES) {
    while (remaining >= amount) {
      letters += letter;
      remaining -= amount;
    }
  }

  // 15/16 spell out God's name (יה/יו) in straight gematria — avoided as ט"ו/ט"ז.
  return letters.replace(/יה/g, "טו").replace(/יו/g, "טז");
}

function withGereshPunctuation(letters: string): string {
  if (letters.length <= 1) {
    return `${letters}'`;
  }

  return `${letters.slice(0, -1)}"${letters.slice(-1)}`;
}

/** Renders a positive integer as Hebrew letter-numeral (gematria) with geresh/gershayim punctuation. */
export function toHebrewGematria(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "";
  }

  return withGereshPunctuation(toHebrewLetters(Math.trunc(value)));
}
