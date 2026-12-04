import { readFileSync } from "node:fs";
import { join } from "node:path";

export const alt = "El fantasma de una anomalía · S&P 500";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const image = readFileSync(join(process.cwd(), "public/research/tom-decay/edition-040/card-es.png"));
  return new Response(image, { headers: { "Content-Type": contentType } });
}
