import "server-only";
import {unstable_cache} from "next/cache";
import {operationStatusTag} from "../operations/status-tag";
import {privateVxStore} from "./private-vx-publication";
import {readVerifiedVx} from "./vx-publication";

// Only the public reader uses this cache. The producer reads the private object
// directly before and after each write. Its final receipt expires this tag.
export const readPublishedVx = unstable_cache(
  readVerifiedVx.bind(undefined, privateVxStore("production")),
  ["dashboard-production-verified-vx-v1"],
  {revalidate:86400, tags:[operationStatusTag("cboe-vx")]},
);
