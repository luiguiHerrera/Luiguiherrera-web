import type { NextConfig } from "next";
import { canonicalLinkHeader, indexableRoutePaths, seoCanonicalAliases, SITE_URL } from "./lib/seo/site.ts";

import { reportLanguagePairs } from "./lib/reports/english-report-paths.ts";
import { tomDecayEditorial } from "./lib/research/tom-decay/editorial.ts";

// Production hydration uses inline script elements. Event handlers are bound by React.
const pageScripts = process.env.NODE_ENV === "development"
  ? "'self' 'unsafe-inline' 'unsafe-eval'"
  : "'self' 'unsafe-inline'";

function contentSecurityPolicy(scripts: string, styles = "'self' 'unsafe-inline'", styleAttributes?: string) {
  return [
    "default-src 'self'", "script-src " + scripts, "script-src-attr 'none'",
    "style-src " + styles, ...(styleAttributes ? ["style-src-attr " + styleAttributes] : []),
    "img-src 'self' data: blob:", "font-src 'self' data:",
    "connect-src 'self'", "object-src 'none'", "frame-ancestors 'none'",
    "base-uri 'none'", "form-action 'none'",
  ].join("; ") + ";";
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy(pageScripts) },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
];

const permanentRedirects = [
  { source: "/proteccion", destination: "/simuladordedecisiones", permanent: true },
  { source: "/en/protection", destination: "/en/financial-decision-simulator", permanent: true },
  { source: "/informes", destination: "/analisisyperpectivas", permanent: true },
  { source: "/niveles-estadisticos", destination: "/analisiscuantitativo", permanent: true },
  { source: "/en/statistical-levels", destination: "/en/quantitative-analysis", permanent: true },
  ];

const nextConfig: NextConfig = {
  // unzipper loads its optional AWS client only when opening an archive from S3.
  serverExternalPackages: ["unzipper"],
  async redirects() {
    return permanentRedirects;
  },
  async headers() {
    const redirects = permanentRedirects.map(({ source }) => source.slice(1)).join("|");
    // Match canonical-safe ASCII paths, including unknown pages and public files.
    // Redirects precede Proxy in Next and historically have no canonical header.
    const exclusions = `api|_next(?:/|$)|.*[.]rsc$|favicon.ico|robots.txt|sitemap.xml|llms.txt|reports/|(?:${redirects})$`;
    const specialPaths = [...new Set([...indexableRoutePaths, ...reportLanguagePairs.flatMap(pair => [pair.es, pair.en]), ...Object.keys(seoCanonicalAliases)])];
    const rules = [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/reports/:edition.en.:format(md|ics)", headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }] },
      {
        source: `/:pathname((?!(?:${exclusions}))[a-z0-9._/-]*[a-z0-9._-])($)`,
        headers: [{ key: "Link", value: `<${SITE_URL}/:pathname>; rel="canonical"` }],
      },
      ...Object.entries(tomDecayEditorial).map(([locale, issue]) => ({
        source: issue.pathname,
        headers: [{ key: "Content-Language", value: locale }],
      })),
      ...specialPaths.map((source) => ({
        source: source === "/" ? source : source + "($)",
        headers: [{ key: "Link", value: canonicalLinkHeader(source) }],
      })),
      { source: "/reports/segundo-informe-diciembre-2026-chart-data.json", headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }] },
      ...[
        "primer-informe-diciembre-2026.html", "primer-informe-diciembre-2026.pdf", "first-december-2026.pdf",
        "segundo-informe-diciembre-2026.html", "segundo-informe-diciembre-2026.pdf",
        "second-december-2026.html", "second-december-2026.pdf",
      ].map((filename) => ({
        source: `/reports/${filename}`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
      { source: "/reports/primer-informe-diciembre-2026-chart-data.json", headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }] },
      ...["html", "pdf"].map((extension) => ({
        source: `/reports/segundo-informe-noviembre-2026.${extension}`,
        headers: [{ key: "Link", value: '<https://www.luiguiherrera.com/informes/segundo-informe-noviembre-2026>; rel="canonical"' }],
      })),
      ...[".md", "-calendar.ics"].map((suffix) => ({
        source: `/reports/segundo-informe-noviembre-2026${suffix}`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      })),
{
  "source": "/reports/primer-informe-noviembre-2026.html",
  "headers": [
    {
      "key": "Link",
      "value": "<https://www.luiguiherrera.com/informes/primer-informe-noviembre-2026>; rel=\"canonical\""
    }
  ]
},
{
  "source": "/reports/primer-informe-noviembre-2026.pdf",
  "headers": [
    {
      "key": "Link",
      "value": "<https://www.luiguiherrera.com/informes/primer-informe-noviembre-2026>; rel=\"canonical\""
    }
  ]
},
{
  "source": "/reports/primer-informe-noviembre-2026.md",
  "headers": [
    {
      "key": "X-Robots-Tag",
      "value": "noindex, follow"
    }
  ]
},
{
  "source": "/reports/primer-informe-noviembre-2026-calendar.ics",
  "headers": [
    {
      "key": "X-Robots-Tag",
      "value": "noindex, follow"
    }
  ]
},
{
  "source": "/reports/segundo-informe-octubre-2026.html",
  "headers": [
    {
      "key": "Link",
      "value": "<https://www.luiguiherrera.com/informes/segundo-informe-octubre-2026>; rel=\"canonical\""
    }
  ]
},
{
  "source": "/reports/segundo-informe-octubre-2026.pdf",
  "headers": [
    {
      "key": "Link",
      "value": "<https://www.luiguiherrera.com/informes/segundo-informe-octubre-2026>; rel=\"canonical\""
    }
  ]
},
{
  "source": "/reports/segundo-informe-octubre-2026.md",
  "headers": [
    {
      "key": "X-Robots-Tag",
      "value": "noindex, follow"
    }
  ]
},
{
  "source": "/reports/segundo-informe-octubre-2026-calendar.ics",
  "headers": [
    {
      "key": "X-Robots-Tag",
      "value": "noindex, follow"
    }
  ]
},
      {
        source: "/reports/primer-informe-julio-2026.html",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-julio-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-julio-2026.pdf",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-julio-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-julio-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-julio-2026-calendar.ics",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/segundo-informe-julio-2026.html",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/segundo-informe-julio-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/segundo-informe-julio-2026.pdf",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/segundo-informe-julio-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/segundo-informe-julio-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-agosto-2026.html",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-agosto-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-agosto-2026.pdf",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-agosto-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-agosto-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-agosto-2026-calendar.ics",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/segundo-informe-agosto-2026.html",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/segundo-informe-agosto-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/segundo-informe-agosto-2026.pdf",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/segundo-informe-agosto-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/segundo-informe-agosto-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/segundo-informe-agosto-2026-calendar.ics",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-septiembre-2026.html",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-septiembre-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-septiembre-2026.pdf",
        headers: [
          {
            key: "Link",
            value:
              '<https://www.luiguiherrera.com/informes/primer-informe-septiembre-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-septiembre-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-septiembre-2026-calendar.ics",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      ...["html", "pdf"].map((extension) => ({
        source: `/reports/segundo-informe-septiembre-2026.${extension}`,
        headers: [{ key: "Link", value: '<https://www.luiguiherrera.com/informes/segundo-informe-septiembre-2026>; rel="canonical"' }],
      })),
      ...[".md", "-calendar.ics"].map((suffix) => ({
        source: `/reports/segundo-informe-septiembre-2026${suffix}`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      })),
      {
        source: "/reports/primer-informe-octubre-2026.html",
        headers: [
          {
            key: "Link",
            value: '<https://www.luiguiherrera.com/informes/primer-informe-octubre-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-octubre-2026.pdf",
        headers: [
          {
            key: "Link",
            value: '<https://www.luiguiherrera.com/informes/primer-informe-octubre-2026>; rel="canonical"',
          },
        ],
      },
      {
        source: "/reports/primer-informe-octubre-2026.md",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
      {
        source: "/reports/primer-informe-octubre-2026-calendar.ics",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, follow",
          },
        ],
      },
    ];
    // These immutable standalone reports use two shared stylesheets embedded in the HTML.
    const reportStyles = "'sha256-togzRPE3WLnYTyk0JyIj3HIavEM73w7hmSQowQ+yFOg=' 'sha256-w7i+Jz2S4Nupr0R6PEVs9Q0UNMM1wuJdWKj3JVKDo2A='";
    const reportsWithStyleAttributes = new Set([
      "/reports/primer-informe-septiembre-2026.html", "/reports/segundo-informe-septiembre-2026.html",
      "/reports/primer-informe-octubre-2026.html", "/reports/primer-informe-noviembre-2026.html",
    ]);
    const policy = (value: string) => ({ key: "Content-Security-Policy", value });
    return [
      ...rules.map(rule => {
        if (!rule.source.startsWith("/reports/") || !rule.source.endsWith(".html")) return rule;
        const attributes = reportsWithStyleAttributes.has(rule.source) ? "'unsafe-inline'" : "'none'";
        return { ...rule, headers: [...rule.headers, policy(contentSecurityPolicy("'none'", reportStyles, attributes))] };
      }),
      { source: "/methodology/:document.html", headers: [policy(contentSecurityPolicy("'none'",
        "'sha256-S+8/WYSG5Yv4jiB032lx2RYJozA9mA3zNwazpZp2Vr4='", "'none'"))] },
      // The downloaded file enforces the same script and style hashes through its meta policy.
      { source: "/pfl/ibkr-private-check.html", headers: [policy([
        "default-src 'none'", "script-src 'sha256-obY8/RMEYvh3g17q9ZMnOQTkYH7Dx804YaCUhNT5H1c='",
        "style-src 'sha256-a2FW+eH6SD10UfTqn9P5hbQv78/pHZL9HSo48gcz8js='",
        "frame-ancestors 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'",
      ].join("; "))] },
    ];
  },
};

export default nextConfig;
