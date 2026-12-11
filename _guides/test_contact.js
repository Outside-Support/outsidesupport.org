// node --test _guides/test_contact.js. No network or Google tags are used.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const site = "https://outsidesupport.org";
const guide = site + "/report-bullying/ca/lausd-los-angeles/";

function formFixture({ type = "interest-home", referrer = guide, body = '{"ok":true}',
                       ok = true, endpoint = "https://example.invalid/", blocked = false } = {}) {
  const events = [];
  const button = {};
  const status = {};
  let submit, posts = 0;
  const form = {
    hidden: false,
    parentNode: { querySelector: () => status },
    getAttribute: key => key === "data-referral-capture" ? type : null,
    addEventListener: (name, handler) => { submit = handler; },
    querySelector: key => key.startsWith("button") ? button : { value: "fixture@example.invalid" }
  };
  const sandbox = {
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    document: {
      referrer,
      addEventListener: (name, handler) => handler(),
      querySelectorAll: key => key === "[data-referral-capture]" ? [form] : []
    },
    window: {
      location: { origin: site, href: site + "/#form" },
      OUTSIDE_SUPPORT_CONTACT_CONFIG: { endpoint },
      OUTSIDE_SUPPORT_ADS: { conversionSendTo: "test-ads" },
      gtag: blocked ? undefined : (...args) => events.push(JSON.parse(JSON.stringify(args)))
    },
    fetch: async () => {
      posts++;
      if (body instanceof Error) throw body;
      return { ok, text: async () => body };
    }
  };
  for (const script of ["report-bullying/guide-sources.js", "contact.js"]) {
    vm.runInNewContext(readFileSync(join(__dirname, "..", script), "utf8"), sandbox);
  }
  return { submit: () => submit({ preventDefault() {} }), events, form, button, posts: () => posts };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test("one confirmed parent inquiry, no form or query data, Ads preserved", async () => {
  const f = formFixture({ referrer: guide + "?email=private#form", body: '{"ok":true,"alertSent":false}' });
  f.submit();
  f.submit();
  assert.deepEqual(f.events, []);
  await settle();
  assert.equal(f.posts(), 1);
  assert.deepEqual(f.events, [
    ["event", "generate_lead", { send_to: "G-EQTMWCMP8Y", lead_source: "district_guide", guide: "lausd" }],
    ["event", "conversion", { send_to: "test-ads" }]
  ]);
});

test("server failure, rejected payload, mail fallback and transport errors don't count", async () => {
  for (const options of [{ ok: false }, { body: '{"ok":false}' }, { body: "invalid" },
                         { body: new Error("offline") }, { endpoint: "" }]) {
    const f = formFixture(options);
    f.submit();
    await settle();
    assert.deepEqual(f.events, []);
    assert.equal(f.form.hidden, false);
    assert.ok(!f.button.disabled);
  }
});

test("school referrals keep Ads tracking and never count as parent inquiries", async () => {
  const f = formFixture({ type: "referral-schools" });
  f.submit();
  await settle();
  assert.deepEqual(f.events, [["event", "conversion", { send_to: "test-ads" }]]);
});

test("missing, external and unrecognized referrers never supply guide data", async () => {
  for (const referrer of ["", guide.replace(site, "https://example.invalid"), site + "/report-bullying/ca/unknown/"]) {
    const f = formFixture({ referrer });
    f.submit();
    await settle();
    assert.deepEqual(f.events[0][2], { send_to: "G-EQTMWCMP8Y", lead_source: "website" });
  }
});

test("directory referrals are separate and blocking analytics cannot break signups", async () => {
  const directory = formFixture({ referrer: site + "/report-bullying/" });
  directory.submit();
  await settle();
  assert.equal(directory.events[0][2].lead_source, "guide_directory");
  const blocked = formFixture({ blocked: true });
  blocked.submit();
  await settle();
  assert.equal(blocked.form.hidden, true);
});
