import { formatEditorialDate, type EditorialLocale } from "@/lib/editorial/dates";

type EditorialBylineProps = {
  automaticDataCutoffAt?: string;
  marketCutoffLabel?: string;
  editorialCutoffAt?: string;
  locale: EditorialLocale;
  linksOpenNewTab?: boolean;
  modifiedAt: string;
  publishedAt: string | null;
  editionAt?: string;
};

export function EditorialByline({
  linksOpenNewTab,
  marketCutoffLabel,
  automaticDataCutoffAt,
  editorialCutoffAt,
  locale,
  modifiedAt,
  publishedAt,
  editionAt,
}: EditorialBylineProps) {
  const isSpanish = locale === "es";

  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 text-muted">
      <p>
        {isSpanish ? "Por" : "By"}{" "}
        <a target={linksOpenNewTab ? "_blank" : undefined} rel={linksOpenNewTab ? "noopener noreferrer" : undefined} className="font-semibold text-petrol underline decoration-petrol/30 underline-offset-4" href={isSpanish ? "/sobre-mi" : "/en/about"}>
          Luigui Herrera
        </a>
      </p>
      {editionAt ? <p>{isSpanish ? "Edición" : "Edition"}: <time dateTime={editionAt}>{formatEditorialDate(editionAt, locale)}</time></p> : null}
      <p>
        {editionAt ? (isSpanish ? "Publicación web" : "Web publication") : (isSpanish ? "Publicado" : "Published")}:{" "}
        {publishedAt ? <time dateTime={publishedAt}>{formatEditorialDate(publishedAt, locale)}</time> : <span>{isSpanish ? "Pendiente de publicación" : "Pending publication"}</span>}
      </p>
      {!editionAt ? <p>
        {isSpanish ? "Actualizado" : "Updated"}:{" "}
        <time dateTime={modifiedAt}>{formatEditorialDate(modifiedAt, locale)}</time>
      </p> : null}
      {editorialCutoffAt ? (
        <p>
          {isSpanish ? "Corte editorial" : "Editorial cutoff"}:{" "}
          <time dateTime={editorialCutoffAt}>{formatEditorialDate(editorialCutoffAt, locale)}</time>
        </p>
      ) : null}
      {automaticDataCutoffAt ? (
        <p>
          {marketCutoffLabel ?? (isSpanish ? "Datos automáticos con corte a" : "Automatic data through")}:{" "}
          <time dateTime={automaticDataCutoffAt}>{formatEditorialDate(automaticDataCutoffAt, locale)}</time>
        </p>
      ) : null}
    </div>
  );
}
