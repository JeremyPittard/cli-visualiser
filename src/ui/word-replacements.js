import { config } from '../config.js';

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

export function replaceWords(value, replacements = config.censoredWords) {
  const entries = Object.entries(replacements)
    .filter(([word, replacement]) => word && typeof replacement === "string")
    .sort(([left], [right]) => right.length - left.length);
  if (!entries.length) return String(value);

  const lookup = new Map(
    entries.map(([word, replacement]) => [word.toLowerCase(), replacement]),
  );
  const alternatives = entries.map(([word]) => escapeRegExp(word)).join("|");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${alternatives})(?![\\p{L}\\p{N}_])`,
    "giu",
  );

  return String(value).replace(pattern, (match) => {
    const replacement = lookup.get(match.toLowerCase());
    return replacement === undefined ? match : matchCase(replacement, match);
  });
}
