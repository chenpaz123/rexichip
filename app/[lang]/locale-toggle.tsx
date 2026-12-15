"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { switchLocalePath, type Locale } from "@/lib/i18n";

export default function LocaleToggle({ to, label }: { to: Locale; label: string }) {
  return (
    <Link href={switchLocalePath(usePathname(), to)} hrefLang={to} lang={to}>
      {label}
    </Link>
  );
}
