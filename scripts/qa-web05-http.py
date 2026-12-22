"""Compare two local, isolated Next production builds. Use servers without credentials."""
import argparse
import hashlib
import http.client
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ('content-security-policy', 'content-security-policy-report-only',
          'strict-transport-security', 'x-content-type-options', 'x-frame-options',
          'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy',
          'cross-origin-embedder-policy', 'cross-origin-resource-policy',
          'cache-control', 'link', 'content-type', 'location', 'content-language')
EXTRA = ['/proteccion', '/en/protection', '/web05-unknown-page', '/pfl/ibkr-private-check.html',
         '/api/dashboard/capital-flows/status', '/api/dashboard/risk/status', '/api/operations/status',
         '/api/statistical-levels/asset', '/research/tom-decay/downloads/qtomdecay-0.4.0.zip']


def read(port, route):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=30)
    try:
        connection.request('GET', route, headers={'Accept-Encoding': 'identity'})
        response = connection.getresponse()
        return response.status, {f: response.getheader(f) for f in FIELDS}, response.read()
    finally:
        connection.close()


class Visible(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = False
        self.text = []
        self.inline = 0
        self.in_jsonld = False
        self.jsonld = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.skip = True
        self.in_jsonld = tag == 'script' and dict(attrs).get('type') == 'application/ld+json'
        if tag == 'script' and 'src' not in dict(attrs):
            self.inline += 1

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.skip = False
            self.in_jsonld = False

    def handle_data(self, data):
        if self.in_jsonld:
            document = json.loads(data)
            nodes = document.get('@graph', [document]) if isinstance(document, dict) else document
            self.jsonld.extend(nodes)
        if not self.skip and data.strip():
            self.text.append(' '.join(data.split()))


def inspect(port, route):
    status, headers, body = read(port, route)
    visible = Visible()
    projection = body
    if 'html' in (headers['content-type'] or ''):
        visible.feed(body.decode())
        projection = '\n'.join(visible.text).encode()
    elif route == '/api/dashboard/capital-flows/status' and status == 200:
        report = json.loads(body)
        del report['checkedAt']  # Request time changes between two valid reads.
        projection = json.dumps(report, sort_keys=True).encode()
    schemas = json.dumps(visible.jsonld, sort_keys=True).encode()
    return {'status': status, 'headers': headers, 'bytes': len(body), 'inline': visible.inline,
            'schemaNodes': len(visible.jsonld), 'schemaSHA256': hashlib.sha256(schemas).hexdigest(),
            'contentSHA256': hashlib.sha256(projection).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-port', type=int, required=True)
    parser.add_argument('--candidate-port', type=int, required=True)
    args = parser.parse_args()
    _, _, xml = read(args.base_port, '/sitemap.xml')
    discovered = {urlsplit(el.text).path or '/' for el in ElementTree.fromstring(xml).iter()
                  if el.tag.endswith('}loc') and el.text}
    documents = {'/' + p.relative_to(ROOT / 'public').as_posix()
                 for directory in ['reports', 'methodology']
                 for p in (ROOT / 'public' / directory).iterdir() if p.suffix in {'.pdf', '.html'}}
    policies = []
    def compact(row):
        headers = row.pop('headers')
        if headers not in policies:
            policies.append(headers)
        return {**row, 'headers': policies.index(headers)}
    rows = {route: [compact(inspect(port, route)) for port in (args.base_port, args.candidate_port)]
            for route in sorted(discovered | documents | set(EXTRA))}
    print(json.dumps({'order': ['base', 'candidate'], 'headers': policies, 'routes': rows},
                     ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
