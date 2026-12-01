/** Technical placeholders are exact tokens, never substrings of real names.
 * In particular, Na and Nan are valid names in several existing libraries. */
export const GENERATED_NAME_PLACEHOLDERS = Object.freeze([
  "unknown", "undefined", "null", "n/a", "n.a.", "n.a", "n-a", "n_a",
  "inconnu", "inconnue", "sans nom", "no name", "noname",
  "not available", "not provided", "not set", "anonymous", "anonyme", "placeholder",
]);

const placeholders = new Set(GENERATED_NAME_PLACEHOLDERS);

/** @param {unknown} value */
export function isPlaceholderGeneratedName(value) {
  return typeof value === "string" && placeholders.has(
    value.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " "),
  );
}

/** @param {unknown} value */
export function isWellFormedGeneratedName(value) {
  if (typeof value !== "string") return false;
  const name = value.trim();
  return name.length > 0 && name.length <= 42
    && /^[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M}'’ .-]*$/u.test(name);
}

/** @param {unknown} value */
export function isUsableGeneratedName(value) {
  return isWellFormedGeneratedName(value) && !isPlaceholderGeneratedName(value);
}
