export function JsonLd({ data }: { data: object | object[] }) {
  // A JSON-LD graph keeps related entities together and exposes a root context to readers.
  const document = Array.isArray(data) ? { "@context": "https://schema.org", "@graph": data } : data;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(document).replace(/</g, "\\u003c") }} />;
}
