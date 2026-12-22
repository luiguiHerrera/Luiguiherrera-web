import { PublishedEdition, editionMetadata } from "@/components/research/tom-decay/PublishedEdition";

export const metadata = editionMetadata("es");

export default function ResearchPage() {
  return <PublishedEdition lang="es" />;
}
