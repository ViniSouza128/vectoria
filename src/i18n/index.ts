import { createSignal } from "solid-js";
import * as i18n from "@solid-primitives/i18n";
import ptBR from "./pt-BR.json";
import en from "./en.json";

/**
 * Tiny wrapper around `@solid-primitives/i18n`. Exposes:
 *   - `t(key, params?)` translator (reactive on locale)
 *   - `locale()` / `setLocale(locale)` signal
 *   - `AVAILABLE_LOCALES` list (single source of truth for the
 *     Settings → General dropdown).
 *
 * The Settings page reads `settings.general.language`; `App.tsx`
 * applies that to `setLocale()` at boot, and the General tab calls
 * `setLocale()` directly when the user picks another option so the
 * UI flips before the next paint. See DECISIONS 071.
 *
 * The `t()` return type is narrowed to `string` regardless of the
 * key. The underlying translator may return a sub-tree when the key
 * happens to name a parent ("nav") — we coerce those to the JSON
 * string form so callers always get something `<span>` will accept.
 * Misuse like `t("nav")` shows the JSON dump in the UI, which is a
 * visible-enough signal during dev.
 */

const dictionaries = { "pt-BR": ptBR, en } as const;
export type Locale = keyof typeof dictionaries;

const flat = {
  "pt-BR": i18n.flatten(ptBR),
  en: i18n.flatten(en),
} as const;

const [locale, setLocale] = createSignal<Locale>("pt-BR");

// Plain accessor instead of createMemo so the translator can be
// constructed at module load (outside a Solid root) without the
// "computations created outside createRoot" warning. The translator
// itself tracks `locale()` reactively inside `t()`.
const dict = () => flat[locale()];

const rawTranslator = i18n.translator(dict, i18n.resolveTemplate);

export function t(key: string, params?: Record<string, string | number>): string {
  // Cast to any to bypass the literal-union key constraint — TS is
  // unable to flow string-typed keys from runtime arrays into the
  // translator's strict union, but the runtime lookup tolerates
  // missing keys (returns "").
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const v = (rawTranslator as any)(key, params);
  if (typeof v === "string") return v;
  if (v == null) return "";
  return JSON.stringify(v);
}

export { locale, setLocale };

export const AVAILABLE_LOCALES: { value: Locale; label: string }[] = [
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "en", label: "English" },
];
