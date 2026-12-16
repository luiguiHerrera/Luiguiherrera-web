"""Check the policy actually served with each standalone HTML document on loopback."""
import argparse
import base64
import hashlib
import http.client
from html.parser import HTMLParser
from pathlib import Path


class Document(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.blocks = {"script": [], "style": []}
        self.block = None
        self.attributes = 0
        self.meta = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.attributes += "style" in attrs
        if tag in self.blocks:
            assert "src" not in attrs
            self.block = tag
            self.blocks[tag].append("")
        if tag == "meta" and attrs.get("http-equiv", "").lower() == "content-security-policy":
            self.meta = attrs["content"]

    def handle_data(self, data):
        if self.block:
            self.blocks[self.block][-1] += data

    def handle_endtag(self, tag):
        if tag == self.block:
            self.block = None


def directives(header):
    return {parts[0]: parts[1:] for raw in header.split(";") if (parts := raw.split())}


def verify(document, policy):
    for kind, blocks in document.blocks.items():
        permits = policy.get(kind + "-src", policy["default-src"])
        assert "'unsafe-inline'" not in permits
        if not blocks:
            assert permits == ["'none'"]
        for block in blocks:
            digest = base64.b64encode(hashlib.sha256(block.encode()).digest()).decode()
            assert "'sha256-" + digest + "'" in permits
    attributes = policy.get("style-src-attr", policy["style-src"])
    assert ("'unsafe-inline'" in attributes) == bool(document.attributes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    public = Path(__file__).resolve().parents[2] / "public"
    paths = sorted(public.rglob("*.html"))
    for path in paths:
        route = "/" + path.relative_to(public).as_posix()
        conn = http.client.HTTPConnection("127.0.0.1", args.port, timeout=15)
        try:
            conn.request("GET", route)
            response = conn.getresponse()
            body = response.read()
            assert response.status == 200 and body == path.read_bytes(), route
            assert not response.getheader("Content-Security-Policy-Report-Only"), route
            policy = directives(response.getheader("Content-Security-Policy"))
            doc = Document()
            doc.feed(body.decode("utf-8"))
            verify(doc, policy)
            assert policy["frame-ancestors"] == ["'none'"]
            if path.name == "ibkr-private-check.html":
                local = directives(doc.meta)
                verify(doc, local)
                for key in ("default-src", "script-src", "style-src", "connect-src", "form-action", "base-uri"):
                    assert local[key] == policy[key], key
                assert policy["connect-src"] == ["'none'"]
            print(route, len(doc.blocks["script"]), len(doc.blocks["style"]), doc.attributes)
        finally:
            conn.close()


if __name__ == "__main__":
    main()
