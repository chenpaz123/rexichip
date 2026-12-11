import he from "./dictionaries/he.json";
import en from "./dictionaries/en.json";
const dictionaries = { he, en };
export type Locale = keyof typeof dictionaries;
export const locales = Object.keys(dictionaries) as Locale[];
export const hasLocale = (v: string): v is Locale => Object.hasOwn(dictionaries, v); // not `in`: "toString" would pass
export const getDictionary = (lang: Locale) => dictionaries[lang];
export const dirOf = (lang: Locale) => (lang === "he" ? "rtl" : "ltr");
// "/he/gate" -> "/en/gate": the toggle keeps you on the same page.
export const switchLocalePath = (pathname: string, to: Locale) => pathname.replace(/^\/[^/]*/, `/${to}`);
