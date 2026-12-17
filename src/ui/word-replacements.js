export const CENSORED_WORDS = Object.freeze({
  fuck: 'duck',
  fucking: 'ducking',
  fucked: 'ducked',
  cunt: 'C Bomb',
  bastard: 'bazza',
  bastards: 'bazzas',
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchCase(replacement, matchedWord) {
  if (matchedWord === matchedWord.toUpperCase())
    return replacement.toUpperCase();
  if (
    matchedWord[0] === matchedWord[0]?.toUpperCase() &&
    matchedWord.slice(1) === matchedWord.slice(1).toLowerCase()
  ) {
    return replacement[0]?.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function replaceWordsWithSegments(value, replacements = CENSORED_WORDS) {
  const text = String(value);
  const entries = Object.entries(replacements)
    .filter(([word, replacement]) => word && typeof replacement === "string")
    .sort(([left], [right]) => right.length - left.length);
  if (!entries.length) return [{ text, replaced: false }];

  const lookup = new Map(
    entries.map(([word, replacement]) => [word.toLowerCase(), replacement]),
  );
  const alternatives = entries.map(([word]) => escapeRegExp(word)).join("|");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${alternatives})(?![\\p{L}\\p{N}_])`,
    "giu",
  );
  const segments = [];
  let cursor = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), replaced: false });

    const replacement = lookup.get(match[0].toLowerCase());
    segments.push({
      text: replacement === undefined ? match[0] : matchCase(replacement, match[0]),
      replaced: replacement !== undefined,
    });
    cursor = start + match[0].length;
  }

  if (cursor < text.length) segments.push({ text: text.slice(cursor), replaced: false });
  return segments;
}

export function replaceWords(value, replacements = CENSORED_WORDS) {
  return replaceWordsWithSegments(value, replacements)
    .map(({ text }) => text)
    .join("");
}
