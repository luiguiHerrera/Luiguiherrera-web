"""Audit the built site on loopback. Requires Beautiful Soup 4, used only for QA."""
import collections
import hashlib
import json
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from bs4 import BeautifulSoup

origin, output = sys.argv[1:]
assert urlsplit(origin).hostname in ("127.0.0.1", "localhost", "::1")
site = "https://www.luiguiherrera.com"
hosts = {"www.luiguiherrera.com", "luiguiherrera.com", urlsplit(origin).hostname}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def read(path, method="GET"):
    assert path.startswith("/") and not path.startswith(("//", "/api/", "/_next/"))
    try:
        response = client.open(urllib.request.Request(origin + path, method=method), timeout=80)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read()


def load(path):
    return json.loads(Path(path).read_text())


def digest(data):
    return hashlib.sha256(data).hexdigest()


sitemap = ET.fromstring(read("/sitemap.xml")[2])
urls = {}
for entry in sitemap:
    loc = entry.find("{*}loc").text
    urls[urlsplit(loc).path or "/"] = {link.get("hreflang"): link.get("href") for link in entry.findall("{*}link")}
built_paths = load(".next/app-path-routes-manifest.json")
source_paths = {
    "/" + str(p.relative_to("app").with_suffix(""))
    for p in Path("app").rglob("*")
    if p.is_file() and p.stem in {"page", "route"} and p.suffix in {".ts", ".tsx", ".js", ".jsx"}
}
missing_source_routes = source_paths - set(built_paths)
routes = set(built_paths.values())
prerender = load(".next/prerender-manifest.json")
routes.update(prerender["routes"])
redirects = {r["source"] for r in load(".next/routes-manifest.json")["redirects"] if not r.get("internal")}
files = {"/" + str(p.relative_to("public")) for p in Path("public").rglob("*") if p.is_file() and not p.name.startswith(".")}
queue = collections.deque(sorted((set(urls) | routes | redirects) - files))
queue.extend(["/web06-404", "/en/web06-404"])
pages, external, links = {}, set(), {}
while queue:
    p = queue.popleft()
    if p in pages or "[" in p or ":" in p or p.startswith(("/api/", "/_", "/.")):
        continue
    status, headers, raw = read(p)
    page = {"http": status, "bytes": len(raw), "type": headers.get_content_type()}
    pages[p] = page
    if headers.get("Location"):
        page["location"] = headers["Location"]
    if status != 200 or page["type"] != "text/html":
        continue
    soup = BeautifulSoup(raw, "html.parser")
    link = soup.find("link", rel="canonical")
    meta = {n.get("name") or n.get("property"): n.get("content") for n in soup.find_all("meta")}
    page.update(lang=soup.html.get("lang"), title=soup.title.get_text() if soup.title else "",
                description=meta.get("description"), robots=meta.get("robots"), httpRobots=headers.get("X-Robots-Tag"),
                canonical=link.get("href") if link else None, httpLink=headers.get("Link"),
                alternates={n.get("hreflang"): n.get("href") for n in soup.select("link[hreflang]")},
                og=meta.get("og:url"), twitter=meta.get("twitter:card"),
                h1=sum(not h.find_parent(attrs={"hidden": True}) for h in soup.find_all("h1")),
                main=len(soup.find_all("main")), missingAlt=sum(not n.has_attr("alt") for n in soup.find_all("img")),
                schema=[], ids=sorted({n["id"] for n in soup.select("[id]")}))
    for tag in soup.select('script[type="application/ld+json"]'):
        data = json.loads(tag.get_text())
        entities = data if isinstance(data, list) else data.get("@graph", [data])
        page["schema"].extend(n["@type"] for n in entities)
    links[p] = set()
    for a in soup.select("a[href]"):
        target = urlsplit(urljoin(site + p, a["href"]))
        if target.scheme not in ("https", "http"):
            continue
        if target.hostname not in hosts:
            external.add(target._replace(fragment="").geturl())
            continue
        dest = target.path or "/"
        links[p].add((dest, unquote(target.fragment)))
        if dest not in files and dest not in pages:
            queue.append(dest)

seen = {"/"}
todo = ["/"]
while todo:
    current = todo.pop()
    for dest, fragment in links.get(current, ()):
        if dest in pages and dest not in seen:
            seen.add(dest)
            todo.append(dest)
    location = pages[current].get("location")
    if location in pages and location not in seen:
        seen.add(location)
        todo.append(location)

issues = []
def issue(p, reason):
    issues.append([p, reason])


for p in sorted(missing_source_routes):
    issue(p, "source route missing from build")

for p, xml_languages in urls.items():
    data = pages[p]
    canonical = site + ("" if p == "/" else p)
    if data["http"] != 200 or data.get("canonical", "").rstrip("/") != canonical.rstrip("/"):
        issue(p, "canonical or HTTP")
    http_links = data.get("httpLink") or ""
    if not re.search("<" + re.escape(canonical.rstrip("/")) + '/?>; rel="canonical"', http_links):
        issue(p, "missing or contradictory HTTP canonical")
    http_languages = {lang: target for target, lang in re.findall(
        r'<([^>]+)>; rel="alternate"; hreflang="([^"]+)"', http_links
    )}
    if http_languages != xml_languages:
        issue(p, "HTTP and sitemap hreflang")
    if data.get("og", "").rstrip("/") != canonical.rstrip("/"):
        issue(p, "Open Graph URL")
    if data.get("alternates") != xml_languages or set(xml_languages) != {"es", "en", "x-default"}:
        issue(p, "sitemap and HTML hreflang")
    if xml_languages.get("es") != xml_languages.get("x-default"):
        issue(p, "incorrect x-default")
    if p not in [urlsplit(href).path or "/" for href in xml_languages.values()]:
        issue(p, "missing self hreflang")
    for lang in ("es", "en"):
        other = urlsplit(xml_languages.get(lang, "")).path or "/"
        if urls.get(other) != xml_languages:
            issue(p, "non-reciprocal " + lang)
    if not data.get("title") or not data.get("description") or not data.get("twitter") or not data.get("og"):
        issue(p, "missing social or descriptive metadata")
    if data.get("h1") != 1 or data.get("main") != 1 or data.get("missingAlt"):
        issue(p, "heading, landmark or alt")
    if "noindex" in str([data.get("robots"), data.get("httpRobots")]) or data.get("lang") != ("en" if p == "/en" or p.startswith("/en/") else "es"):
        issue(p, "robots or html lang")
    if p not in seen:
        issue(p, "not reachable from home in server HTML")
for p, refs in links.items():
    for dest, frag in sorted(refs):
        if dest in pages and pages[dest]["http"] >= 400:
            issue(p, "broken link " + dest)
        elif frag and dest in urls and frag not in pages[dest]["ids"]:
            issue(p, "fragment " + dest + "#" + frag)

for key in ("title", "description"):
    by_text = collections.defaultdict(list)
    for p in urls:
        by_text[pages[p].get(key)].append(p)
    for group in by_text.values():
        if len(group) > 1:
            issue(group[0], "duplicate " + key + ": " + ", ".join(sorted(group)))
for p in ("/web06-404", "/en/web06-404"):
    if pages[p]["http"] != 404:
        issue(p, "missing page returned the wrong status")
for p in redirects:
    if p in pages:
        target = pages[p].get("location")
        if not target or pages.get(target, {}).get("http") != 200:
            issue(p, "redirect chain or missing target")
robots_text = read("/robots.txt")[2].decode("utf-8")
if "Sitemap: " + site + "/sitemap.xml" not in robots_text:
    issue("/robots.txt", "canonical sitemap missing")
for p in ("/", "/en/resources", "/investigacion", "/en/weekly-report"):
    status, _, body = read(p + "?utm_source=web06")
    link = BeautifulSoup(body, "html.parser").find("link", rel="canonical")
    if status != 200 or not link or link.get("href") != pages[p].get("canonical"):
        issue(p, "tracking parameter changed the canonical")
for href in re.findall(r"https://www[.]luiguiherrera[.]com/[^\s)<>]*", read("/llms.txt")[2].decode()):
    dest = urlsplit(href).path or "/"
    if dest not in files and pages.get(dest, {}).get("http") != 200:
        issue("/llms.txt", "noncanonical or unavailable " + dest)

inventory = {}
for p in sorted((routes | files | redirects | set(pages)) - {"/web06-404", "/en/web06-404"}):
    if p in urls:
        kind = "indexable"
    elif p.startswith("/api/"):
        kind = "endpoint operativo"
    elif p in files:
        kind = "descarga" if Path(p).suffix in {".pdf",".zip",".csv",".ics",".html",".md",".do",".py",".txt",".xlsx"} else "recurso público"
    elif p in redirects or pages.get(p, {}).get("location"):
        kind = "redirección"
    elif p == "/dashboard/preview-flujos-eth":
        kind = "desarrollo (404 con build de producción)"
    elif "[" in p or p.startswith("/_") or "preview" in p:
        kind = "interna o desarrollo"
    else:
        kind = "pública no indexable"
    inventory[p] = kind
assets = {}
for p in sorted(files):
    status, hdr, data = read(p)
    local = Path("public" + p).read_bytes()
    assets[p] = {"http":status, "bytes":len(data), "equal":data == local, "sha256":digest(data)}
    if data != local or status != 200:
        issue(p, "asset bytes")
out = {"inventory":inventory, "pages":pages, "sitemap":urls, "assets":assets, "external":sorted(external),
       "links":{k:sorted(v) for k,v in links.items()}, "sourceRouteCount":len(source_paths), "issues":issues}
Path(output).write_text(json.dumps(out, ensure_ascii=False))
print(len(urls), "sitemap URLs,", len(inventory), "inventory entries,",len(external),"external URLs,",len(issues),"observations")
if issues:
    sys.exit(1)
