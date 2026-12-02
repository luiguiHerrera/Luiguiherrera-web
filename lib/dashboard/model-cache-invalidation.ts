import {revalidatePath, revalidateTag} from "next/cache";
import {editionTag} from "./private-operation-edition";
import type { ModelPublications } from "./operation-edition";
import type { OperationalOutcome } from "../operations/receipts";

export function invalidatePublishedModel(id: keyof ModelPublications, result: OperationalOutcome): OperationalOutcome {
  // A first migration may have materialized an economically unchanged cut.
  if (!result.stages?.persisted || !result.stages.readBack) return result;
  try {
    revalidateTag(editionTag(id), {expire:0});
    for (const path of ["/", "/en", "/dashboard", "/en/dashboard"]) revalidatePath(path);
    if (id === "historical-risk") {
      revalidatePath("/dashboard/preview-riesgo"); revalidatePath("/en/dashboard/risk-preview");
    }
  } catch {
    return {...result, status:"VERIFICATION_FAILED",error:"READER"};
  }
  return result;
}
