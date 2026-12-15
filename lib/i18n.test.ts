import he from "./dictionaries/he.json";
import en from "./dictionaries/en.json";
import { hasLocale, dirOf, switchLocalePath } from "./i18n";

const keys = (o: object, prefix = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));

test("hasLocale rejects non-locales (incl. prototype keys); dirOf and switchLocalePath", () => {
  expect(hasLocale("he")).toBe(true);
  expect(hasLocale("en")).toBe(true);
  for (const bad of ["fr", "", "toString", "__proto__"]) expect(hasLocale(bad)).toBe(false);
  expect(dirOf("he")).toBe("rtl");
  expect(dirOf("en")).toBe("ltr");
  expect(switchLocalePath("/he", "en")).toBe("/en");
  expect(switchLocalePath("/he/gate/1", "en")).toBe("/en/gate/1");
});

test("he and en dictionaries have the same keys", () => {
  expect(keys(he).sort()).toEqual(keys(en).sort());
});
