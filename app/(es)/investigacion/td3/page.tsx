import { Td3InteractivePaper } from "@/components/research/Td3InteractivePaper";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/investigacion/td3");

export default function Td3ResearchPage() {
  return <Td3InteractivePaper lang="es" />;
}
