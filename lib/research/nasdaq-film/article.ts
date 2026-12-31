import { readFile } from "node:fs/promises";
import { join } from "node:path";
import track from "./track.json";

const media = "public/media/nasdaq";

export async function nasdaqArticleResponse(locale: "es" | "en") {
  const directory = locale === "es"
    ? "app/(es)/investigacion/cien-acciones-nasdaq"
    : "app/en/research/one-hundred-nasdaq-shares";
  const [article, poster, movie, controls] = await Promise.all([
    readFile(join(process.cwd(), directory, "article.html"), "utf8"),
    readFile(join(process.cwd(), media, "seis-jornadas.jpg")),
    readFile(join(process.cwd(), media, "seis-jornadas-a5dceff2.mp4")),
    readFile(join(process.cwd(), "lib/research/nasdaq-film/player.js"), "utf8"),
  ]);
  // The standalone article permits inline playback only. Share the same H.264
  // samples as the downloadable film without requesting a second media origin.
  const packets = track.samples.map(([timestamp, key, offset, length]) => [
    timestamp, key, movie.subarray(Number(offset), Number(offset) + Number(length)).toString("base64"),
  ]);
  const data = JSON.stringify([track.codec, track.description, packets]);
  const html = article.replace("NASDAQ_POSTER_BASE64", () => poster.toString("base64"))
    .replace("/* NASDAQ_FILM_PLAYER */", () => controls)
    .replace("/* NASDAQ_PACKETS */", () => data);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Language": locale } });
}
