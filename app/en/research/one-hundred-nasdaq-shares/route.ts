import { serveNasdaqPreview } from "@/lib/research/nasdaq-private-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return serveNasdaqPreview(request, "en");
}
