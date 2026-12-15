import { getDictionary, hasLocale } from "@/lib/i18n";
import { notFound } from "next/navigation";

const oldPages = ["index", "uploadfiles", "vet-interface", "manager-login"];

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { home } = getDictionary(lang);
  return (
    <>
      <h1 className="text-2xl font-bold">{home.title}</h1>
      <p>{home.intro}</p>
      <ul>
        {oldPages.map((p) => (
          <li key={p}>
            {/* plain <a>: these are static files outside the Next router */}
            <a href={`/pages/${p}.html`}>{home.oldSite}: {p}</a>
          </li>
        ))}
      </ul>
    </>
  );
}
