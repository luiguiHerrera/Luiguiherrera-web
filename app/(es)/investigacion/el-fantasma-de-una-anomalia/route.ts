import { researchDocument } from "@/lib/research/tom-decay/edition/document";

export const dynamic = "force-static";

export function GET() {
  return researchDocument("es");
}
