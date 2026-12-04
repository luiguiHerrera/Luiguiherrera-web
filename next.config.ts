import type { NextConfig } from "next";
import { canonicalLinkHeader, indexableRoutePaths, seoCanonicalAliases, SITE_URL } from "./lib/seo/site.ts";

import { tomDecayEditorial } from "./lib/research/tom-decay/editorial.ts";

// Production hydration uses inline script elements. Event handlers are bound by React.
const pageScripts = process.env.NODE_ENV === "development"
  ? "'self' 'unsafe-inline' 'unsafe-eval'"
  : "'self' 'unsafe-inline'";

function contentSecurityPolicy(scripts: string) {
  return [
    "default-src 'self'", "script-src " + scripts, "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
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
  async redirects() {
    return permanentRedirects;
  },
  async headers() {
    const redirects = permanentRedirects.map(({ source }) => source.slice(1)).join("|");
    // Match canonical-safe ASCII paths, including unknown pages and public files.
    // Redirects precede Proxy in Next and historically have no canonical header.
    const exclusions = `api|_next(?:/|$)|.*[.]rsc$|favicon.ico|robots.txt|sitemap.xml|llms.txt|reports/|(?:${redirects})$`;
    const specialPaths = [...new Set([...indexableRoutePaths, ...Object.keys(seoCanonicalAliases)])];
    const rules = [
      { source: "/:path*", headers: securityHeaders },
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
    // These standalone HTML files contain no executable scripts.
    const inertDocument = { key: "Content-Security-Policy", value: contentSecurityPolicy("'none'") };
    return [
      ...rules.map(rule => rule.source.startsWith("/reports/") && rule.source.endsWith(".html")
        ? { ...rule, headers: [...rule.headers, inertDocument] }
        : rule),
      { source: "/methodology/:document.html", headers: [inertDocument] },
    ];
  },
};

export default nextConfig;
