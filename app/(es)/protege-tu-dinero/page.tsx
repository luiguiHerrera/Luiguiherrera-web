import { ProtectMoney } from "@/components/due-diligence/ProtectMoney";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/protege-tu-dinero");

export default function ProtectYourMoneyPage() {
  return <ProtectMoney locale="es" />;
}
