import Link from "next/link";
import type { Locale } from "@/lib/i18n/locales";
import styles from "./research-links.module.css";

export function ResearchLinks({ locale }: { locale: Locale }) {
  const es = locale === "es";
  return (
    <nav className={styles.links} aria-label={es ? "Investigación y perfil" : "Research and profile"}>
      <Link href={es ? "/investigacion" : "/en/research"}>
        {es ? "Investigación cuantitativa" : "Quantitative research"}
      </Link>
      <Link href={es ? "/sobre-mi" : "/en/about"}>{es ? "Quién soy" : "About me"}</Link>
    </nav>
  );
}
