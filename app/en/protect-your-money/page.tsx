import { ProtectMoney } from "@/components/due-diligence/ProtectMoney";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/en/protect-your-money");

export default function EnglishProtectYourMoneyPage() {
  return <ProtectMoney locale="en" />;
}
