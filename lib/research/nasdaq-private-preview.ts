import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

const editions = {
  es: { file: "index.html", sha256: "2800a7b6ee3fa068283aab7427446819964688fbe2851790c106d44c7123f3bd", from: 'href="en.html?v=11"', to: 'href="/en/research/one-hundred-nasdaq-shares"' },
  en: { file: "en.html", sha256: "d8a5cda335dc4c19a0a55f1780784a3309b6ee5a4ea255304edae6b6cdc29128", from: 'href="index.html?v=11"', to: 'href="/investigacion/cien-acciones-nasdaq"' },
} as const;

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export async function serveNasdaqPreview(request: Request, lang: keyof typeof editions) {
  const notFound = () => new Response(null, { status: 404, headers: privateHeaders });
  const dir = process.env.NASDAQ_PRIVATE_PREVIEW_DIR;
  const host = request.headers.get("host") ?? "";
  if (process.env.NODE_ENV !== "development" ||
      !dir || !isAbsolute(dir) ||
      !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host)) {
    return notFound();
  }

  const edition = editions[lang];
  try {
    const bytes = await readFile(join(dir, edition.file));
    if (createHash("sha256").update(new Uint8Array(bytes)).digest("hex") !== edition.sha256) return notFound();
    const html = bytes.toString("utf8");
    if (html.split(edition.from).length !== 2) return notFound();
    return new Response(html.replace(edition.from, edition.to), {
      headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8", "Content-Language": lang },
    });
  } catch {
    return notFound();
  }
}
