import { InvestmentPractice } from "@/components/protection/InvestmentPractice";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/simuladordedecisiones");

export default function DecisionSimulatorPage() {
  return <InvestmentPractice locale="es" />;
}
