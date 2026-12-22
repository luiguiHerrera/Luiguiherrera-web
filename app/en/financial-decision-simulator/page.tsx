import { InvestmentPractice } from "@/components/protection/InvestmentPractice";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/en/financial-decision-simulator");

export default function DecisionSimulatorPage() {
  return <InvestmentPractice locale="en" />;
}
