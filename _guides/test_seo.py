"""Run with python3 -B -m unittest discover -s _guides after rebuilding."""
import html
import json
import re
import unittest
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import build

ROOT = Path(build.ROOT)
DISTRICTS = [json.loads(path.read_text()) for path in sorted((ROOT / "_guides/districts").glob("*.json"))]


def structured_data(page, kind=None):
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)
    nodes = [json.loads(block) for block in blocks]
    if kind:
        nodes = [node for node in nodes if node.get("@type") == kind]
    if len(nodes) != 1:
        raise AssertionError(f"Expected one {kind or 'JSON-LD'} block, found {len(nodes)}")
    return nodes[0]


class GuideTests(unittest.TestCase):
    def test_homepage_site_name(self):
        home = (ROOT / "index.html").read_text()
        website = structured_data(home, "WebSite")
        org = structured_data(home, "Organization")
        self.assertEqual(website["name"], "Outside Support")
        self.assertEqual(website["name"], org["name"])
        self.assertEqual(website["url"], build.SITE + "/")
        self.assertEqual(website["publisher"]["@id"], org["@id"])
        self.assertIn(f'rel="canonical" href="{website["url"]}"', home)
        self.assertIn(f'property="og:site_name" content="{website["name"]}"', home)

    def test_printed_parent_flyer_destination(self):
        # The QR code is on school flyers that families may already have saved.
        page = (ROOT / "outside-support-for-parents.html").read_text()
        self.assertIn('http-equiv="refresh" content="0; url=/"', page)
        self.assertIn('rel="canonical" href="https://outsidesupport.org/"', page)
        self.assertIn('<a href="/">', page)
        home = (ROOT / "index.html").read_text()
        self.assertIn('id="form"', home)
        self.assertIn('data-referral-capture="interest-home"', home)

    def test_parent_email_links(self):
        sources = {build.url_path(d): d["district_name"] for d in DISTRICTS}
        sources["/report-bullying/"] = "All district guides"
        for path, source in sources.items():
            with self.subTest(path=path):
                page = (ROOT / path[1:] / "index.html").read_text()
                self.assertEqual(page.count("data-parent-email="), 2)
                for tag, placement in [("fieldset", "form"), ('section id="parent-contact"', "page_bottom")]:
                    block = page.split("<" + tag + ">", 1)[1].split("</" + tag.split()[0] + ">", 1)[0]
                    link = re.search(r'<a href="([^"]+)" data-parent-email="' + placement +
                                     r'">team@outsidesupport\.org</a>', block)
                    self.assertIsNotNone(link)
                    target = urlsplit(html.unescape(link[1]))
                    self.assertEqual((target.scheme, target.path), ("mailto", "team@outsidesupport.org"))
                    self.assertEqual(parse_qs(target.query), {"subject": ["Parent inquiry — " + source]})

    def test_main_navigation(self):
        directory = ROOT / "report-bullying/index.html"
        for path in [*ROOT.glob("*.html"), directory]:
            page = path.read_text()
            if 'http-equiv="refresh"' in page:
                continue
            with self.subTest(path=path):
                nav = re.search(r"<nav\b.*?</nav>", page, re.S)[0]
                self.assertIn('href="/outside-support-for-schools.html"', nav)
                self.assertNotIn('href="/report-bullying/"', nav)
                if path != directory:
                    footer = re.search(r"<footer\b.*?</footer>", page, re.S)[0]
                    self.assertIn('href="/report-bullying/"', footer)

    def test_canonicals(self):
        sitemap = ET.parse(ROOT / "sitemap.xml")
        urls = [loc.text for loc in sitemap.findall(".//{*}loc")]
        self.assertEqual(len(set(urls)), len(urls))
        titles = set()
        for url in urls:
            path = urlsplit(url).path.lstrip("/")
            page = (ROOT / (path + "index.html" if url.endswith("/") else path)).read_text()
            self.assertIn(f'rel="canonical" href="{url}"', page)
            self.assertNotIn('content="noindex"', page)
            titles.add(html.unescape(re.search(r"<title>(.+?)</title>", page)[1]))
        self.assertEqual(len(urls), len(titles))

    def test_guide_actions(self):
        directory = (ROOT / "report-bullying/index.html").read_text()
        for d in DISTRICTS:
            with self.subTest(guide=d["key"]):
                page = (ROOT / build.url_path(d)[1:] / "index.html").read_text()
                self.assertRegex(d["key"], r"^[a-z0-9-]+$")
                self.assertEqual(page.count('var guideKey = ' + json.dumps(d["key"]) + ';'), 1)
                self.assertEqual(page.count('data-copy="tpl1"'), 1)
                for event in ("guide_sample_email_copy", "guide_return_after_click"):
                    self.assertNotIn(event, directory)
                    self.assertEqual(page.count('guideAction("' + event + '")'), 1)

    def test_guide_feedback(self):
        self.assertNotIn("data-guide-feedback", (ROOT / "report-bullying/index.html").read_text())
        for d in DISTRICTS:
            with self.subTest(guide=d["key"]):
                page = (ROOT / build.url_path(d)[1:] / "index.html").read_text()
                self.assertEqual(page.count('id="feedback"'), 1)
                self.assertIn(f'data-guide-feedback="{d["key"]}" hidden', page)
                self.assertIn('href="#feedback"', page)
                self.assertLess(page.index('id="step-8"'), page.index('id="feedback"'))
                self.assertIn('aria-labelledby="feedback-question"', page)
                self.assertIn('id="feedback-question">Did this help you figure out what to do next?', page)
                self.assertIn('type="button" value="yes">Yes</button>', page)
                self.assertIn('type="button" value="not_yet">Not yet</button>', page)
                self.assertIn('id="parent-contact"', page)
                self.assertIn('id="faq"', page)

    def test_published_guides(self):
        org = structured_data((ROOT / "index.html").read_text(), "Organization")
        self.assertEqual(org["@type"], "Organization")
        self.assertTrue((ROOT / urlsplit(org["logo"]).path.lstrip("/")).is_file())
        directory = (ROOT / "report-bullying/index.html").read_text()
        self.assertEqual(structured_data(directory)["publisher"]["@id"], org["@id"])
        self.assertIn('data-referral-capture="interest-guide-directory" data-guide="directory"', directory)
        paths = {build.url_path(d): d for d in DISTRICTS}
        source_map = (ROOT / "report-bullying/guide-sources.js").read_text()
        self.assertEqual(json.loads(source_map.split(" = ", 1)[1].strip().rstrip(";")),
                         {p: d["key"] for p, d in paths.items()})
        incoming = Counter()
        for path, d in paths.items():
            with self.subTest(path=path):
                page = (ROOT / path[1:] / "index.html").read_text()
                nav = re.search(r"<nav\b.*?</nav>", page, re.S)[0]
                self.assertIn('href="/report-bullying/"', nav)
                self.assertNotIn("claude:search", page)
                self.assertNotIn("search_summary", d)
                key = d["key"]
                self.assertIn(f'data-referral-capture="interest-guide-{key}" data-guide="{key}"', page)
                title = html.unescape(re.search(r"<title>(.+?)</title>", page)[1])
                self.assertEqual(title, d.get("search_title", d["title"]))
                self.assertIn(d["alternate_names"][0], title)
                self.assertIn(d["district_name"].lower(), d["title"].lower())
                self.assertIn(d["alternate_names"][0], d["title"])
                self.assertIn(f'property="og:title" content="{html.escape(d["title"])}"', page)
                if "search_title" in d:
                    eyebrow = re.search(r'<div class="eyebrow">([^<]+)</div>', page)[1]
                    self.assertIn(d["district_name"], html.unescape(eyebrow))
                self.assertIn(f'name="description" content="{html.escape(d["meta_description"])}"', page)
                article = next(a for a in structured_data(page)["@graph"] if a["@type"] == "Article")
                for role in ("author", "publisher"):
                    self.assertEqual(article[role]["@id"], org["@id"])
                self.assertEqual(article["datePublished"], d["published"])
                self.assertEqual(article["dateModified"], d["updated"])
                self.assertLessEqual(d["published"], d["updated"])
                related = re.search(r'<ul class="others">(.*?)</ul>', page, re.S)[1]
                links = re.findall(r'href="(/report-bullying/[^"]+/)"', related)
                self.assertNotIn(path, links)
                self.assertEqual(len(links), min(6, len(paths) - 1))
                self.assertEqual(len(set(links)), len(links))
                self.assertTrue(set(links) <= paths.keys())
                local = {p for p, other in paths.items() if p != path and other["state_code"] == d["state_code"]}
                if len(local) <= 6:
                    self.assertTrue(local <= set(links))
                incoming.update(links)
        self.assertEqual(dict(incoming), {p: min(6, len(paths) - 1) for p in paths})

    def test_deterministic_recommendations_and_small_sets(self):
        for size in (1, 2, 4, 6, 7, 8, len(DISTRICTS)):
            group = DISTRICTS[:size]
            actual = build.related_guides(group)
            self.assertEqual(actual, build.related_guides(list(reversed(group))))
            for key, picks in actual.items():
                self.assertEqual(len({p["key"] for p in picks}), min(6, size - 1))
                self.assertNotIn(key, [p["key"] for p in picks])

    def test_published_is_required_and_independent(self):
        original = DISTRICTS[0]
        later = dict(original, updated="2030-01-01")
        page = build.page(later, [], "", "")
        article = next(a for a in structured_data(page)["@graph"] if a["@type"] == "Article")
        self.assertEqual(article["datePublished"], original["published"])
        self.assertEqual(article["dateModified"], "2030-01-01")
        for value in (None, "bad", "2031-01-01"):
            broken = dict(later, published=value)
            if value is None:
                del broken["published"]
            with self.assertRaises(SystemExit):
                build.validate(broken, "fixture")
