import { PublishedEdition, editionMetadata } from "@/components/research/tom-decay/PublishedEdition";

export const metadata = editionMetadata("en");

export default function ResearchPage() {
  return <PublishedEdition lang="en" />;
}
