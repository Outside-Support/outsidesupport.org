// node --test _guides/test_contact.js. No network or Google tags are used.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const site = "https://outsidesupport.org";
const guide = site + "/report-bullying/ca/lausd-los-angeles/";

function formFixture({ type = "interest-home", referrer = guide, body = '{"ok":true}',
                       ok = true, endpoint = "https://example.invalid/", blocked = false, poll } = {}) {
  const events = [];
  const button = {};
  const status = { focus() {}, querySelector: () => ({}) };
  const key = type.startsWith("interest-guide-") ? type.slice("interest-guide-".length) : undefined;
  let submit, open, posts = 0;
  const form = {
    hidden: false,
    dataset: { guide: key },
    elements: { namedItem: () => ({ value: "6th grade" }) },
    reset() {},
    parentNode: { querySelector: () => status },
    getAttribute: key => key === "data-referral-capture" ? type : null,
    addEventListener: (name, handler) => { submit = handler; },
    querySelector: key => key.startsWith("button") ? button : { value: "fixture@example.invalid" }
  };
  const dialog = { showModal() {}, querySelector: () => form, addEventListener() {} };
  const trigger = { addEventListener: (name, handler) => { open = handler; } };
  const emailLinks = ["form", "page_bottom"].map(parentEmail => ({
    dataset: { parentEmail },
    addEventListener(name, handler) { this[name] = handler; }
  }));
  const sandbox = {
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    document: {
      referrer,
      addEventListener: (name, handler) => handler(),
      getElementById: id => id === "group-inquiry" ? (key ? dialog : null) : {},
      querySelector: selector => selector === "[data-feedback-link]" ? poll.link : { href: guide },
      querySelectorAll: selector => {
        if (selector === "[data-guide-feedback]") return poll ? [poll] : [];
        if (selector === "[data-referral-capture]") return [form];
        if (selector === '[aria-controls="group-inquiry"]') return [trigger];
        if (selector === "[data-parent-email]") return emailLinks;
        return [];
      }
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
  return { submit: () => submit({ preventDefault() {} }), open: () => open({ preventDefault() {} }),
           events, form, button, emailLinks, posts: () => posts };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test("guide feedback counts a single choice, separate from inquiries, even on a double tap", () => {
  for (const blocked of [false, true]) {
    for (const answer of ["yes", "not_yet"]) {
      const choices = { hidden: false }, resources = { hidden: true };
      const thanks = { hidden: true, querySelector: () => resources, focus() { this.focused = true; } };
      const buttons = ["yes", "not_yet"].map(value => ({
        value, addEventListener(name, handler) { this[name] = handler; }
      }));
      const poll = {
        hidden: true, link: { hidden: true }, dataset: { guideFeedback: "ccsd" },
        querySelector: selector => selector === '[role="group"]' ? choices : thanks,
        querySelectorAll: () => buttons
      };
      const f = formFixture({ poll, blocked, endpoint: "" });
      assert.equal(poll.hidden, false);
      assert.equal(poll.link.hidden, false);
      buttons.find(button => button.value === answer).click();
      for (const button of buttons) button.click();
      assert.equal(choices.hidden, true);
      assert.equal(thanks.hidden, false);
      assert.equal(thanks.focused, true);
      assert.equal(resources.hidden, answer === "yes");
      assert.equal(f.posts(), 0);
      assert.deepEqual(f.events, blocked ? [] : [["event", "guide_feedback_" + answer,
        { send_to: "G-EQTMWCMP8Y", guide: "ccsd", lead_source: "district_guide" }]]);
    }
  }
});

test("parent email links report their placement and guide without submitting or claiming a lead", () => {
  for (const key of ["lausd", "directory"]) {
    const f = formFixture({ type: "interest-guide-" + key });
    for (const link of f.emailLinks) link.click();
    assert.deepEqual(f.events, ["form", "page_bottom"].map(placement => [
      "event", "guide_email_click", {
        send_to: "G-EQTMWCMP8Y", guide: key, email_placement: placement,
        lead_source: key === "directory" ? "guide_directory" : "district_guide"
      }
    ]));
    assert.equal(f.posts(), 0);
    assert.equal(f.form.hidden, false);
  }
});

test("in-page inquiries use the current guide or directory, with one lead per success", async () => {
  for (const key of ["lausd", "directory"]) {
    const f = formFixture({ type: "interest-guide-" + key, referrer: site + "/report-bullying/" });
    const params = { send_to: "G-EQTMWCMP8Y", guide: key,
                     lead_source: key === "directory" ? "guide_directory" : "district_guide" };
    f.open();
    f.submit();
    f.submit();
    assert.deepEqual(f.events, [["event", "guide_cta_click", params]]);
    await settle();
    f.open();
    f.submit();
    assert.equal(f.posts(), 1);
    assert.deepEqual(f.events, [
      ["event", "guide_cta_click", params], ["event", "generate_lead", params],
      ["event", "conversion", { send_to: "test-ads" }]
    ]);
  }
});

test("a failed guide request leaves the form available and records no lead", async () => {
  const f = formFixture({ type: "interest-guide-lausd", body: '{"ok":false}' });
  f.open();
  f.submit();
  await settle();
  assert.deepEqual(f.events.map(e => e[1]), ["guide_cta_click"]);
  assert.equal(f.form.hidden, false);
  assert.equal(f.button.disabled, false);
});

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
