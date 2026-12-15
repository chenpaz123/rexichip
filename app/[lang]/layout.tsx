import { notFound } from "next/navigation";
import { dirOf, getDictionary, hasLocale, locales } from "@/lib/i18n";
import LocaleToggle from "./locale-toggle";
import "../globals.css";

export const dynamicParams = false;
export const generateStaticParams = () => locales.map((lang) => ({ lang }));

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  return (
    <html lang={lang} dir={dirOf(lang)}>
      <body>
        <header className="flex items-center justify-between p-4">
          <span className="font-bold">{dict.appName}</span>
          <LocaleToggle to={lang === "he" ? "en" : "he"} label={dict.switchLanguage} />
        </header>
        <main className="p-4">{children}</main>
      </body>
    </html>
  );
}
