import { nasdaqArticleResponse } from "@/lib/research/nasdaq-film/article";

export const dynamic = "force-static";

export function GET() {
  return nasdaqArticleResponse("es");
}
