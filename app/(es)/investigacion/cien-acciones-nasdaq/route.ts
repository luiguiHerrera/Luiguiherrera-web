import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(join(process.cwd(), "app/(es)/investigacion/cien-acciones-nasdaq/article.html"), "utf8");
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Language": "es" } });
}
