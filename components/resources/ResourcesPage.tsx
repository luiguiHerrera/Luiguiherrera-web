import { JsonLd } from "@/components/seo/JsonLd";
import { absoluteUrl, SITE_URL } from "@/lib/seo/site";
import type { ReactNode } from "react";
import Image from "next/image";
import localFont from "next/font/local";
import { tradingViewScripts } from "@/lib/resources/tradingview-scripts";
import { sources as td3Sources } from "@/components/research/td3/sources";
import { td3Editorial } from "@/lib/research/td3-editorial";
import { tomDecayEditorial } from "@/lib/research/tom-decay/editorial";
import { hasResources, resourcesContent } from "@/lib/resources/resources-content";
import { ResourcesLibrary } from "./ResourcesLibrary";
import styles from "./ResourcesPage.module.css";

const display = localFont({
  src: "../../public/fonts/playfair-display-500.ttf",
  weight: "500",
  style: "normal",
  display: "swap",
  variable: "--font-resources-display",
});

const screenshots: Record<string, string> = {
  "monthly-statistical-levels": "/images/resources/monthly-statistical-levels.webp",
  "jpm-collar-levels-spx": "/images/resources/jpm-collar-levels-spx.webp",
};

type ResourceCardProps = {
  id: string;
  category: string;
  status: string;
  title: string;
  description: string;
  detail: string;
  children: ReactNode;
  image?: { src: string; alt: string; width: number; height: number; caption: string; source: string };
};

function ResourceCard({ id, category, status, title, description, detail, children, image }: ResourceCardProps) {
  return (
    <article className={[styles.tool, image ? styles.withVisual : ""].join(" ")} data-resource={id}>
      <div className={styles.toolCopy}>
        <div className={styles.toolMeta}><p>{category}</p><span>{status}</span></div>
        <h3>{title}</h3>
        <p className={styles.description}>{description}</p>
        <p className={styles.useCase}>{detail}</p>
        {children}
      </div>
      {image && (
        <figure className={styles.toolVisual}>
          <Image src={image.src} alt={image.alt} width={image.width} height={image.height} sizes="(max-width: 850px) 100vw, (min-width: 1440px) 550px, 44vw" />
          <figcaption><span>{image.caption}</span><span>{image.source}</span></figcaption>
        </figure>
      )}
    </article>
  );
}

function ResearchResource({ platform, locale }: { platform: "python" | "stata"; locale: "es" | "en" }) {
  const { replication, td3 } = resourcesContent[locale];
  const isPython = platform === "python";
  const resource = isPython ? {
    id: "drl-portfolio-evaluation",
    status: "Python · PyTorch",
    title: td3.title,
    description: td3.description,
    detail: td3.materials,
    image: {
      src: `/images/resources/td3-v3-seeds-${locale}.webp`,
      alt: td3.alt, width: 1200, height: 700,
      caption: td3.chart, source: "2022–2026",
    },
    code: td3Sources.repo + "#validate-committed-results",
    action: td3.code,
    study: td3Editorial[locale].pathname,
  } : {
    id: "qtomdecay",
    status: "Stata · Python",
    title: "qtomdecay 0.4.0",
    description: replication.description,
    detail: replication.materials,
    image: {
      src: `/research/tom-decay/edition-040/surface-${locale}-desktop.svg`,
      alt: replication.alt, width: 618, height: 362,
      caption: replication.chart, source: "S&P 500",
    },
    code: "/research/tom-decay/downloads/qtomdecay-0.4.0.zip",
    action: replication.download,
    study: tomDecayEditorial[locale].pathname,
  };

  return (
    <ResourceCard id={resource.id} category={replication.category} status={resource.status}
      title={resource.title} description={resource.description} detail={resource.detail} image={resource.image}>
      <div className={styles.toolActions}>
        <a className={styles.toolLink} href={resource.code} download={!isPython}>{resource.action}</a>
        <a className={styles.toolLink} href={resource.study}>{replication.study}</a>
      </div>
    </ResourceCard>
  );
}

export function ResourcesPage({ locale }: { locale: "es" | "en" }) {
  const content = resourcesContent[locale];
  return (
    <div lang={locale} className={[display.variable, styles.page].join(" ")} data-resources-page={locale}>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "SoftwareSourceCode",
        name: "qtomdecay", version: "0.4.0", programmingLanguage: ["Stata", "Python"],
        author: { "@id": SITE_URL + "/#person" }, description: content.replication.description,
        url: absoluteUrl((locale === "es" ? "/recursos" : "/en/resources") + "#stata"),
        isPartOf: { "@id": absoluteUrl(tomDecayEditorial[locale].pathname) + "#technical-article" },
      }} />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "SoftwareSourceCode",
        name: "drl-portfolio-evaluation", programmingLanguage: "Python",
        author: { "@id": SITE_URL + "/#person" }, description: content.td3.description,
        codeRepository: td3Sources.repo,
        url: absoluteUrl((locale === "es" ? "/recursos" : "/en/resources") + "#python"),
        isPartOf: { "@id": absoluteUrl(td3Editorial[locale].pathname) + "#technical-article" },
      }} />
      <header className={styles.hero}>
        <div className={styles.heroVisual} aria-hidden="true">
          <Image src="/images/resources/computational-engineering-hero.webp" alt="" fill preload sizes="(max-width: 767px) 100vw, (min-width: 1440px) 1200px, 90vw" />
        </div>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{content.eyebrow}</p>
          <h1>{content.title}</h1>
          <p className={styles.subtitle}>{content.description}</p>
        </div>
      </header>

      <section id={content.sectionId} aria-labelledby="resources-selector-title" className={styles.catalogue}>
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>{content.sectionEyebrow}</p>
          <h2 id="resources-selector-title">{content.sectionTitle}</h2>
        </div>
        <ResourcesLibrary categories={content.categories} label={content.sectionTitle}>
          {content.categories.map((category) => hasResources(category) ? (
            <div key={category.id}>
              <div className={styles.platformHeading}>
                <h2>{category.name}</h2>
                <p>{category.description}</p>
              </div>
              <div className={styles.tools}>
                {category.id === "python" || category.id === "stata" ? (
                  <ResearchResource platform={category.id} locale={locale} />
                ) : tradingViewScripts.map((script) => (
                  <ResourceCard
                    key={script.id}
                    id={script.id}
                    category={locale === "en" ? script.categoryEn : script.category}
                    status={locale === "en" ? content.published : script.status}
                    title={script.title}
                    description={locale === "en" ? script.descriptionEn : script.description}
                    detail={locale === "en" ? script.useCaseEn : script.useCase}
                    image={screenshots[script.id] ? {
                      src: screenshots[script.id], alt: script.title + " · TradingView",
                      width: 932, height: 550,
                      caption: script.title, source: "TradingView",
                    } : undefined}
                  >
                    <a href={script.tradingViewUrl} target="_blank" rel="noopener noreferrer" className={styles.toolLink}>{content.open}</a>
                  </ResourceCard>
                ))}
              </div>
            </div>
          ) : (
            <div key={category.id} className={styles.coming}>
              <p className={styles.comingStatus}>{category.status}</p>
              <h3>{category.name}</h3>
              <p className={styles.comingDescription}>{category.description}</p>
            </div>
          ))}
        </ResourcesLibrary>
      </section>

      <details className={styles.reading}>
        <summary><h2>{content.readingTitle}</h2><span className={styles.plus} aria-hidden="true" /></summary>
        <dl>{content.reading.map((item) => (
          <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>
        ))}</dl>
      </details>
    </div>
  );
}
