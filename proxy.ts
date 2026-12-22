import { NextRequest, NextResponse } from "next/server";
import { canonicalLinkHeader } from "@/lib/seo/site";

export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const pathname = request.nextUrl.pathname.replace(/\/$/, "") || "/";
  response.headers.set("Link", canonicalLinkHeader(pathname));
  return response;
}

export const config = {
  // Next normalizes flight suffixes and /_next/data before calling Proxy.
  // Lowercase ASCII paths without those markers are covered by static headers.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|llms.txt|reports/|$|(?!_next(?:/|$)|.*[.]rsc/?$)[a-z0-9._/-]*[a-z0-9._-]/?$).*)"],
};
