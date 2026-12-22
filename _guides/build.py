#!/usr/bin/env python3
"""Build the district bullying guides.

Reads every _guides/districts/*.json, writes
  report-bullying/<state>/<slug>/index.html   one page per district
  report-bullying/index.html                  the list of all guides
  report-bullying/guide-sources.js            public paths and analytics keys
and refreshes the guide entries in sitemap.xml.

Run from anywhere:  python3 _guides/build.py
"""
import glob, html, json, math, os, re, sys
from itertools import combinations
from datetime import date
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SITE = "https://outsidesupport.org"
ORGANIZATION = {"@type": "Organization", "@id": SITE + "/#organization",
                "name": "Outside Support", "url": SITE + "/", "logo": SITE + "/brand-logo.png"}
MONTHS = "January February March April May June July August September October November December".split()

GTAG = """<!-- Google tag (gtag.js) — GA4 + Google Ads -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-EQTMWCMP8Y"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-EQTMWCMP8Y');
  gtag('config', 'AW-18565855510');
  gtag('config', 'AW-18642011636');
  window.OUTSIDE_SUPPORT_ADS = { conversionSendTo: 'AW-18565855510/wOvaCLnKnrUdEJby8ZRF', conversionSendToGrant: 'AW-18642011636/8lNNCLHQvc8dEPSLmrlF' };
</script>
<link rel="stylesheet" href="/group-inquiry.css?v=parent-email">
<script src="/contact-config.js" defer></script>
<script src="/contact.js?v=guide-feedback" defer></script>
"""
FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com" />\n'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n'
         '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600'
         '&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />')

REQUIRED = ["key", "state_code", "state_name", "slug", "index_label", "district_name", "alternate_names",
            "locality", "location", "published", "updated", "title", "meta_description", "og_description", "article_description",
            "breadcrumb_name", "crumb", "eyebrow", "h1", "quick", "steps_heading", "steps", "laws",
            "faq_heading", "faq", "sources"]


def e(s):
    return html.escape(s, quote=True)


def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def nice_date(iso):
    y, m, d = iso.split("-")
    return "%s %d, %s" % (MONTHS[int(m) - 1], int(d), y)


def url_path(d):
    return "/report-bullying/%s/%s/" % (d["state_code"], d["slug"])


def validate(d, name):
    problems = [k for k in REQUIRED if k not in d]
    if "published" in d and "updated" in d:
        try:
            if date.fromisoformat(d["published"]) > date.fromisoformat(d["updated"]):
                problems.append("published must not be later than updated")
        except (ValueError, TypeError):
            problems.append("published and updated must be ISO dates")
    point = d.get("location")
    if not (isinstance(point, list) and len(point) == 2 and
            all(isinstance(n, (float, int)) and abs(n) <= limit for n, limit in zip(point, (90, 180)))):
        problems.append("location must be [latitude, longitude]")
    if len(d.get("steps", [])) != 8:
        problems.append("steps must have exactly 8 entries")
    if d.get("unverified"):
        print("  note: %s lists %d unverified fact(s)" % (name, len(d["unverified"])))
    if problems:
        sys.exit("%s: %s" % (name, "; ".join(problems)))


def block(b):
    if "p" in b:
        return "              <p>%s</p>\n" % b["p"]
    if "ul" in b:
        return "              <ul>\n%s              </ul>\n" % "".join("                <li>%s</li>\n" % x for x in b["ul"])
    if "table" in b:
        t = b["table"]
        rows = "                <tr>%s</tr>\n" % "".join("<th>%s</th>" % x for x in t["head"])
        lab = [html.escape(re.sub(r"<[^>]+>", "", h), quote=True) for h in t["head"]]
        rows += "".join("                <tr>%s</tr>\n" % "".join('<td data-l="%s">%s</td>' % (lab[i] if i < len(lab) else "", x) for i, x in enumerate(r)) for r in t["rows"])
        return '              <div class="tw"><table>\n%s              </table></div>\n' % rows
    if "email" in b:
        return ('              <details class="tpl">\n                <summary>%s</summary>\n'
                '                <pre id="tpl1">%s</pre>\n'
                '                <button class="btn" type="button" data-copy="tpl1">Copy email</button>\n'
                '              </details>\n') % (e(b["email"]["summary"]), e(b["email"]["text"]))
    if "note" in b:
        return '              <div class="note">%s</div>\n' % b["note"]
    raise ValueError("unknown block %r" % list(b))


def step(n, s):
    nxt = ('              <div class="next"><b>Move on if:</b> %s</div>\n' % s["move_on"]) if s.get("move_on") else ""
    return ('          <li class="step" id="step-%d">\n            <div class="num">%d</div>\n            <div class="card">\n'
            '              <h3>%s</h3>\n              <p class="who">%s</p>\n%s%s            </div>\n          </li>\n'
            ) % (n, n, e(s["title"]), e(s["who"]), "".join(block(b) for b in s["blocks"]), nxt)


def parent_email_url(d):
    source = d["district_name"] if d else "All district guides"
    return "mailto:team@outsidesupport.org?subject=" + quote("Parent inquiry — " + source, safe="")


def group_trigger(d=None):
    # Direct email remains available if the dialog or the site script is unavailable.
    return ('href="%s" aria-haspopup="dialog" aria-controls="group-inquiry"'
            % parent_email_url(d))


def parent_contact(d=None):
    intro = ("Our groups are for students in grades 6–8." if d else
             'Outside Support runs free online peer-support groups for bullied students in grades 6–8. '
             '<a %s>Ask about a group</a>.' % group_trigger())
    return """<section id="parent-contact">
  <h2>Want to talk to someone?</h2>
  <p>%s</p>
  <p>We’re happy to hear from parents of children of any age.<br>Email <a href="%s" data-parent-email="page_bottom">team@outsidesupport.org</a>.</p>
</section>""" % (intro, parent_email_url(d))


def group_inquiry(d=None):
    key = d["key"] if d else "directory"
    source = ("%s (%s) · District guide" % (d["district_name"], d["state_code"].upper())
              if d else "All district guides")
    return """<dialog id="group-inquiry" aria-labelledby="group-title">
  <div class="inquiry-panel">
    <div class="inquiry-top">
      <span><img src="/brand-logo.png?v=1" alt="">Outside Support</span>
      <button type="button" data-close aria-label="Close" autofocus>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
    <h2 id="group-title">Ask about a free support group</h2>
    <form method="post" data-referral-capture="interest-guide-%s" data-guide="%s" data-source-page="%s"
          data-success="We’ll reach out to answer your questions and talk about whether a group is right for your child.">
      <p>We’ll answer your questions and help you decide if a group is a good fit for your child.</p>
      <label for="group-email">Your email</label>
      <input id="group-email" name="email" type="email" autocomplete="email" required>
      <fieldset>
        <legend>Child’s grade</legend>
        <div class="inquiry-grades">
          <label><input type="radio" name="grade" value="6th grade" required>6th</label>
          <label><input type="radio" name="grade" value="7th grade">7th</label>
          <label><input type="radio" name="grade" value="8th grade">8th</label>
        </div>
        <small>Have questions or a child in another grade?<br>Email <a href="%s" data-parent-email="form">team@outsidesupport.org</a>.</small>
      </fieldset>
      <label for="group-phone">Phone number <span>(optional)</span></label>
      <input id="group-phone" name="phone" type="tel" autocomplete="tel" aria-describedby="phone-hint">
      <small id="phone-hint">Add a number if you’d like a call.</small>
      <button class="inquiry-action" type="submit">Have someone reach out</button>
      <small class="inquiry-note">1 minute · No commitment · <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></small>
    </form>
    <div data-referral-status role="status" tabindex="-1"></div>
    <button type="button" class="inquiry-action" data-close hidden>%s</button>
  </div>
</dialog>
""" % (e(key), e(key), e(source), parent_email_url(d), "Back to the guide" if d else "Back to all guides")


GROUP_INSET = """          <li class="step side" id="step-group">
            <div class="num">+</div>
            <div class="card">
              <h3>Meanwhile, get your child support</h3>
              <p>Outside Support runs a free six-week online group for bullied students in grades 6–8, with kids from other schools and never their own.</p>
              <p><a class="btn amber" %s>Ask about a group</a> &nbsp;<a href="#group">How it works ↓</a></p>
            </div>
          </li>
"""

PLUG = """      <section id="group">
        <div class="plug">
          <div>
            <div class="eyebrow" style="color:var(--amber)">Who wrote this guide</div>
            <h2>Outside Support: free peer groups for middle schoolers who've been bullied</h2>
            <p>We're a nonprofit focused on helping kids recover from bullying.</p>
            <a class="btn amber" %s>Ask about a group · 1 minute, no commitment</a>
            <p class="fine">BELONG is a peer-support and skill-building group. It is not therapy or a crisis service.</p>
          </div>
          <ul>
            <li>Free for families</li>
            <li>Six weekly sessions online, outside school hours</li>
            <li>Grades 6–8, small groups, the same trained facilitator each week</li>
            <li>Never grouped with anyone from their own school</li>
          </ul>
        </div>
      </section>
"""


def footer(not_affiliated):
    return """<footer>
  <div class="wrap">
    <p><strong>Outside Support</strong> is a registered 501(c)(3) nonprofit, EIN 42-2256441. %s It is general information, not legal advice. Outside Support is not a mental-health, medical or crisis service.</p>
    <p><a href="/">Home</a> · <a href="/report-bullying/">All district guides</a> · <a href="/outside-support-for-schools.html">For schools</a> · <a href="/outside-support-about.html">About us</a> · <a href="/outside-support-contact.html">Contact</a> · <a href="/research.html">Research</a> · <a href="/privacy.html">Privacy</a></p>
  </div>
</footer>""" % not_affiliated


def data_section(d):
    x = d.get("data")
    if not x:
        return ""
    tiles = "".join('          <div class="tile"><div class="k">%s</div><b>%s</b><span>%s</span></div>\n'
                    % (e(t["label"]), e(t["value"]), e(t["detail"])) for t in x["tiles"])
    return """      <section id="data">
        <h2>%s</h2>
        <p class="verdict">%s</p>

        <div class="tiles">
%s        </div>

        <figure>
          <div class="fig-title">%s</div>
          <div class="fig-sub">%s</div>
          <div class="chart" id="survey"></div>
          <figcaption>%s</figcaption>
        </figure>
      </section>

""" % (e(x["question"]), x["verdict"], tiles, e(x["chart_title"]), e(x["chart_subtitle"]), e(x["chart_source"]))


def link_cost(a, b):
    """Approximate distance in degrees, with a strong preference for in-state guides."""
    lat, lon = a["location"]
    other_lat, other_lon = b["location"]
    x = (lon - other_lon) * math.cos(math.radians((lat + other_lat) / 2))
    return math.hypot(x, lat - other_lat) + (0 if a["state_code"] == b["state_code"] else 360)


def related_guides(everyone):
    """Give each guide the same number of incoming and outgoing recommendations."""
    districts = {d["key"]: d for d in everyone}
    if len(districts) != len(everyone):
        sys.exit("District keys must be unique")
    size = min(6, len(everyone) - 1)
    costs = {a: {b: link_cost(d, other) for b, other in districts.items() if a != b}
             for a, d in districts.items()}
    # Prefer to keep the three closest choices even when a region is crowded.
    for row in costs.values():
        for b in sorted(row, key=lambda b: (row[b], b))[:3]:
            row[b] -= 25

    # Begin with a balanced ring ordered west to east. Exchange destinations
    # only if the pair improves and both lists stay unique and free of self-links.
    order = sorted(districts, key=lambda a: (districts[a]["location"][1], a))
    links = {a: {order[(i + step) % len(order)] for step in range(-(size // 2), size - size // 2 + 1) if step}
             for i, a in enumerate(order)}
    improved = True
    while improved:
        improved = False
        for a, b in combinations(order, 2):
            left, right = links[a], links[b]
            swaps = ((costs[a][y] + costs[b][x] - costs[a][x] - costs[b][y], x, y)
                     for x in left - right - {b} for y in right - left - {a})
            best = min(swaps, default=None)
            if best and best[0] < -1e-8:
                _, x, y = best
                left.remove(x)
                right.remove(y)
                left.add(y)
                right.add(x)
                improved = True
    return {a: [districts[b] for b in sorted(picks, key=lambda b: (costs[a][b], b))]
            for a, picks in links.items()}


def others(picks):
    items = "".join('          <li><a href="%s">%s</a></li>\n' % (url_path(o), e(o["index_label"])) for o in picks)
    return items + '          <li><a href="/report-bullying/">All district guides</a></li>\n'


def page(d, related, css, js):
    url = SITE + url_path(d)
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Outside Support", "item": SITE + "/"},
            {"@type": "ListItem", "position": 2, "name": "Report bullying by school district", "item": SITE + "/report-bullying/"},
            {"@type": "ListItem", "position": 3, "name": d["breadcrumb_name"], "item": url}]},
        {"@type": "Article", "headline": d["h1"], "description": d["article_description"],
         "datePublished": d["published"], "dateModified": d["updated"], "mainEntityOfPage": url,
         "author": ORGANIZATION, "publisher": ORGANIZATION,
         "about": {"@type": "EducationalOrganization", "name": d["district_name"], "alternateName": d["alternate_names"],
                   "address": {"@type": "PostalAddress", "addressLocality": d["locality"], "addressRegion": d["state_code"].upper()}}},
        {"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": strip_tags(f["a"])}} for f in d["faq"]]}]}
    q = d["quick"]
    buttons = "".join('        <a class="btn%s" href="%s" rel="noopener">%s ↗</a>\n' % (" primary" if i == 0 else "", e(b["href"]), e(b["label"]))
                      for i, b in enumerate(q["buttons"]))
    toc = "".join('        <li><a href="#step-%d"><span>%d</span>%s</a></li>\n' % (i + 1, i + 1, e(s["toc"])) for i, s in enumerate(d["steps"]))
    steps = ""
    for i, s in enumerate(d["steps"]):
        steps += step(i + 1, s)
        if i == 2:
            steps += GROUP_INSET % group_trigger(d)
    has_data = bool(d.get("data"))
    chart_cfg = json.dumps(d["data"]["chart"], ensure_ascii=False) if has_data else "null"
    script = js.replace("/*CHART*/null", chart_cfg)
    script = script.replace("/*GUIDE*/null", json.dumps(d["key"]).replace("</", "<\\/"))
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>%(search_title)s</title>
<meta name="description" content="%(desc)s" />
<link rel="canonical" href="%(url)s" />
<meta property="og:type" content="article" />
<meta property="og:title" content="%(title)s" />
<meta property="og:description" content="%(og)s" />
<meta property="og:url" content="%(url)s" />
<meta property="og:site_name" content="Outside Support" />
<meta property="og:image" content="%(site)s/video-poster.jpg" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" type="image/png" href="/favicon.png?v=3" />
%(fonts)s
<script type="application/ld+json">
%(ld)s
</script>
<style>
%(css)s</style>
%(gtag)s</head>
<body>

<div class="crisis">If a child is in immediate danger call <a href="tel:911">911</a>. Thoughts of self-harm: call or text <a href="tel:988">988</a>.</div>

<header class="top">
  <div class="wrap">
    <a class="logo" href="/" aria-label="Outside Support home"><img src="/brand-logo.png?v=1" alt=""><span>Outside Support</span></a>
    <nav aria-label="Site">
      <a href="/report-bullying/">All guides</a>
      <a class="pill" href="#group">Free support group</a>
    </nav>
  </div>
</header>

<main class="wrap">

  <div class="hero">
    <div class="crumbs"><a href="/">Outside Support</a> › <a href="/report-bullying/">Report bullying by district</a> › %(crumb)s</div>
    <div class="eyebrow">%(eyebrow)s</div>
    <h1>%(h1)s</h1>
    <p class="dek">And what to do if the school doesn't act.</p>
    <div class="meta">Published <time datetime="%(published)s">%(published_nice)s</time>%(revision)s</div>

    <div class="quick" id="form">
      <h2>%(qh)s</h2>
      <p>%(qbody)s</p>
      <div class="btns">
%(buttons)s        <a class="btn" href="#step-4">%(esc)s ↓</a>
      </div>
      <p class="small">%(qnote)s</p>
    </div>
  </div>

  <div class="layout">
    <aside class="toc" aria-label="On this page">
      <b>The escalation path</b>
      <ol>
%(toc)s      </ol>
      <b>Also here</b>
      <ol>
%(toc_data)s        <li><a href="#laws">The laws behind this</a></li>
        <li><a href="#group">Support for your child</a></li>
        <li><a href="#faq">Questions parents ask</a></li>
        <li hidden data-feedback-link><a href="#feedback">Give feedback</a></li>
      </ol>
    </aside>

    <article>

      <section id="steps">
        <h2>%(steps_heading)s</h2>
        <ol class="steps">
%(steps)s        </ol>
        <div id="feedback" class="feedback" data-guide-feedback="%(guide_key)s" hidden>
          <div role="group" aria-labelledby="feedback-question">
            <p id="feedback-question">Did this help you figure out what to do next?</p>
            <div class="feedback-actions">
              <button class="btn" type="button" value="yes">Yes</button>
              <button class="btn" type="button" value="not_yet">Not yet</button>
            </div>
          </div>
          <p tabindex="-1" hidden>Thanks for your feedback.<span hidden> Still unsure? <a href="#faq">Browse common questions</a> or <a href="#parent-contact">contact us</a>.</span></p>
        </div>
      </section>

%(data)s      <section id="laws">
        <h2>The laws behind this</h2>
        <ul>
%(laws)s        </ul>
      </section>

%(plug)s
      <section id="faq" class="faq">
        <h2>%(faq_heading)s</h2>
%(faq)s      </section>

      <section>
        <h2 style="font-size:1.25rem">Guides for other districts</h2>
        <ul class="others">
%(others)s        </ul>
      </section>

      <section id="sources" class="small">
        <p><strong>Sources.</strong> %(sources)s</p>
        <p>Something out of date? <a href="mailto:team@outsidesupport.org?subject=%(mailsubj)s">Tell us</a> at team@outsidesupport.org.</p>
      </section>

      %(parent_contact)s
    </article>
  </div>
</main>

%(footer)s
%(inquiry)s

<script>
%(script)s</script>
</body>
</html>
""" % dict(
        title=e(d["title"]), search_title=e(d.get("search_title", d["title"])),
        desc=e(d["meta_description"]), url=url, h1=e(d["h1"]), og=e(d["og_description"]),
        site=SITE, fonts=FONTS, ld=json.dumps(ld, indent=1, ensure_ascii=False).replace("</", "<\\/"), css=css, gtag=GTAG,
        crumb=e(d["crumb"]), eyebrow=e(d["eyebrow"]), published=d["published"], published_nice=nice_date(d["published"]),
        revision=(' · Updated <time datetime="%s">%s</time>' % (d["updated"], nice_date(d["updated"]))
                  if d["updated"] != d["published"] else ""),
        qh=e(q["heading"]), qbody=q["body"], buttons=buttons, esc=e(q["escalate_label"]), qnote=q["note"],
        toc=toc, toc_data='        <li><a href="#data">Is it getting better or worse?</a></li>\n' if has_data else "",
        steps_heading=e(d["steps_heading"]), steps=steps, guide_key=e(d["key"]), data=data_section(d),
        laws="".join("          <li>%s</li>\n" % x for x in d["laws"]), faq_heading=e(d["faq_heading"]),
        plug=PLUG % group_trigger(d), inquiry=group_inquiry(d), parent_contact=parent_contact(d),
        faq="".join("        <details><summary>%s</summary><p>%s</p></details>\n" % (e(f["q"]), f["a"]) for f in d["faq"]),
        others=others(related), sources=d["sources"],
        mailsubj=e("Correction: %s bullying guide" % d["crumb"]).replace(" ", "%20").replace(":", "%3A"),
        footer=footer("This guide is not affiliated with or endorsed by %s." % e(d["district_name"])), script=script)


def hub(everyone):
    states = {}
    for d in everyone:
        states.setdefault(d["state_name"], []).append(d)
    body = ""
    for name in sorted(states):
        body += "  <h2>%s</h2>\n  <ul class=\"d\">\n" % e(name)
        for d in sorted(states[name], key=lambda o: o["index_label"]):
            body += '    <li><a href="%s">%s<span>%s</span></a></li>\n' % (url_path(d), e(d["index_label"]), e(d["district_name"]))
        body += "  </ul>\n"
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>How to Report Bullying in Your School District | Outside Support</title>
<meta name="description" content="Step-by-step guides to reporting bullying in your school district: the form, the deadlines the school must meet, and how to escalate if the school doesn't act." />
<link rel="canonical" href="%(site)s/report-bullying/" />
<meta property="og:type" content="website" />
<meta property="og:title" content="How to Report Bullying in Your School District | Outside Support" />
<meta property="og:url" content="%(site)s/report-bullying/" />
<meta property="og:site_name" content="Outside Support" />
<meta property="og:image" content="%(site)s/video-poster.jpg" />
<link rel="stylesheet" href="/site-nav.css" />
<script type="application/ld+json">
%(ld)s
</script>
<link rel="icon" type="image/png" href="/favicon.png?v=3" />
%(fonts)s
<style>
:root{--teal:#2E7D78;--teal-dark:#1F5956;--mid-gray:#51625F;--rule:#D9E4E2;--amber:#E8A84C}
*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,sans-serif;background:#F9F7F4;color:#1C2B2A;font-size:17px;line-height:1.6}
.wrap{max-width:760px;margin:0 auto;padding:0 1.25rem}a{color:#1F5956}
h1{font-family:Fraunces,Georgia,serif;font-size:clamp(2rem,4.6vw,2.8rem);line-height:1.2;margin:2rem 0 .5rem}
h2{font-family:Fraunces,Georgia,serif;font-size:1.3rem;margin:2rem 0 .4rem}
ul.d{list-style:none;padding:0}ul.d a{display:block;background:#fff;border:1px solid #D9E4E2;border-radius:12px;padding:.8rem 1rem;margin:.5rem 0;text-decoration:none;font-weight:600}
ul.d span{display:block;font-weight:400;font-size:.88rem;color:#52625F}
footer{border-top:1px solid #D9E4E2;margin-top:3rem;padding:1.5rem 0 3rem;font-size:.84rem;color:#52625F}
</style>
%(gtag)s</head>
<body>
<nav class="site-nav" aria-label="Main">
  <a href="/" class="nav-logo"><img src="/brand-logo.png?v=1" alt=""><span class="nm">Outside Support</span></a>
  <ul class="nav-links">
    <li><a href="/">Home</a></li>
    <li><a href="/outside-support-for-schools.html">For Schools</a></li>
    <li><a href="/outside-support-about.html">About Us</a></li>
  </ul>
  <a class="nav-cta" %(trigger)s>Get started</a>
</nav>
<main class="wrap">
  <h1>How to report bullying, by school district</h1>
  <p>Each guide has the district's bullying form, the deadlines the school must meet, and every step above the principal.</p>
%(body)s  %(parent_contact)s
</main>
<footer><div class="wrap"><p><strong>Outside Support</strong> is a registered 501(c)(3) nonprofit, EIN 42-2256441. These guides are independent and are general information, not legal advice.</p>
<p><a href="/">Home</a> · <a href="/outside-support-about.html">About us</a> · <a href="/outside-support-contact.html">Contact</a> · <a href="/privacy.html">Privacy</a></p></div></footer>
%(inquiry)s
</body>
</html>
""" % dict(site=SITE, fonts=FONTS, gtag=GTAG, body=body,
           trigger=group_trigger(), inquiry=group_inquiry(), parent_contact=parent_contact(),
           ld=json.dumps({"@context": "https://schema.org", "@type": "CollectionPage",
                          "name": "How to report bullying by school district",
                          "url": SITE + "/report-bullying/", "publisher": ORGANIZATION}, indent=2))


def sitemap(everyone):
    path = os.path.join(ROOT, "sitemap.xml")
    xml = open(path).read()
    xml = re.sub(r"  <url>\s*<loc>[^<]*/report-bullying/[^<]*</loc>.*?</url>\n", "", xml, flags=re.S)
    newest = max(d["updated"] for d in everyone)
    entries = [("/report-bullying/", newest)] + [(url_path(d), d["updated"]) for d in everyone]
    add = "".join("  <url>\n    <loc>%s%s</loc>\n    <lastmod>%s</lastmod>\n    <priority>0.7</priority>\n  </url>\n" % (SITE, u, m)
                  for u, m in entries)
    open(path, "w").write(xml.replace("</urlset>", add + "</urlset>"))


def check(path):
    """Validate one district file and render it to a scratch file without touching the site."""
    css = open(os.path.join(HERE, "guide.css")).read()
    js = open(os.path.join(HERE, "guide.js")).read()
    d = json.load(open(path))
    validate(d, os.path.basename(path))
    x = d.get("data")
    if x:
        c = x["chart"]
        n = len(c["xs"])
        assert len(c["labels"]) == n, "chart labels and xs differ in length"
        assert sum(1 for s in c["series"] if s.get("me")) == 1, "exactly one chart series needs me:1"
        for s in c["series"]:
            assert len(s["v"]) == n and all(isinstance(v, (int, float)) for v in s["v"]), "series %s needs %d numbers" % (s["k"], n)
        assert len(x["tiles"]) == 3, "data needs exactly 3 tiles"
    if not d.get("facts"):
        print("  warning: no facts recorded")
    out = page(d, [], css, js)
    import tempfile
    t = os.path.join(tempfile.gettempdir(), "guide-check-%s.html" % d["slug"])
    open(t, "w").write(out)
    words = len(strip_tags(re.sub(r"<(script|style).*?</\1>", "", out, flags=re.S)).split())
    print("OK %s: %d words, %d facts, %d unverified -> %s" % (d["slug"], words, len(d.get("facts", [])), len(d.get("unverified", [])), t))


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--check":
        return check(sys.argv[2])
    css = open(os.path.join(HERE, "guide.css")).read()
    js = open(os.path.join(HERE, "guide.js")).read()
    everyone = []
    for f in sorted(glob.glob(os.path.join(HERE, "districts", "*.json"))):
        d = json.load(open(f))
        validate(d, os.path.basename(f))
        everyone.append(d)
    related = related_guides(everyone)
    for d in everyone:
        out = os.path.join(ROOT, "report-bullying", d["state_code"], d["slug"])
        os.makedirs(out, exist_ok=True)
        open(os.path.join(out, "index.html"), "w").write(page(d, related[d["key"]], css, js))
        print("built", url_path(d))
    open(os.path.join(ROOT, "report-bullying", "index.html"), "w").write(hub(everyone))
    sources = {url_path(d): d["key"] for d in everyone}
    with open(os.path.join(ROOT, "report-bullying", "guide-sources.js"), "w") as f:
        f.write("// Generated by _guides/build.py\nwindow.OUTSIDE_SUPPORT_GUIDES = " + json.dumps(sources, indent=2) + ";\n")
    sitemap(everyone)
    print("built /report-bullying/ and sitemap.xml (%d guides)" % len(everyone))


if __name__ == "__main__":
    main()
