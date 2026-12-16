import { Td3InteractivePaper } from "@/components/research/Td3InteractivePaper";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/en/research/td3");

export default function EnglishTd3ResearchPage() {
  return <Td3InteractivePaper lang="en" />;
}
