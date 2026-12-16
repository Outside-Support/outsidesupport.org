// Exercise the guide script without a real clipboard, district traffic, or Google tags.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const js = readFileSync(join(__dirname, "guide.js"), "utf8").replace("/*GUIDE*/null", '"lausd"');
const report = "https://district.example/form.pdf?private=never-send";
const sample = "Sample email – never send the text to analytics";
const expected = name => ["event", name, {send_to: "G-EQTMWCMP8Y", guide: "lausd"}];
const returned = expected("guide_return_after_click");
const copied = expected("guide_sample_email_copy");

function load({entry = {}, type = "navigate", clipboard, blocked, noNavigation, tagThrows} = {}) {
  const events = [], listeners = {}, timers = new Set();
  const on = (name, f) => { listeners[name] = f; };
  const emit = (name, e = {}) => listeners[name]?.(e);
  const button = {
    addEventListener: (name, f) => { button[name] = f; },
    parentElement: {querySelector: () => ({textContent: ""})},
    getAttribute: () => "tpl1", textContent: "Copy email"
  };
  const document = {
    visibilityState: "visible", addEventListener: on,
    querySelectorAll: selector => selector === "[data-copy]" ? [button] : [],
    getElementById: id => id === "tpl1" && {textContent: sample}
  };
  const window = {
    addEventListener: on, getSelection: () => null,
    navigation: noNavigation ? undefined : {
      currentEntry: {getState: () => entry.state},
      updateCurrentEntry: ({state}) => { entry.state = state; }
    },
    gtag: blocked ? undefined : (...args) => {
      if (tagThrows) throw Error("blocked");
      events.push(JSON.parse(JSON.stringify(args)));
    }
  };
  vm.runInNewContext(js, {
    document, window, navigator: {clipboard}, location: new URL("https://outsidesupport.org/"),
    performance: {getEntriesByType: () => [{type}]},
    setTimeout(f) { timers.add(f); return f; }, clearTimeout(f) { timers.delete(f); }
  });
  function click(href = report, props = {}) {
    const link = Object.assign(new URL(href), {
      target: props.targetName || "", hasAttribute: key => key === "download" && props.download
    });
    const event = {type: "click", button: 0, isTrusted: true, target: {closest: () => link}, ...props};
    emit(event.type, event);
  }
  function visibility(state) { document.visibilityState = state; emit("visibilitychange"); }
  function expire() { for (const f of timers) f(); timers.clear(); }
  return {button, events, entry, click, emit, visibility, expire};
}

test("only a confirmed copy sends the public guide key to GA4", async () => {
  let finish;
  const f = load({clipboard: {writeText(text) {
    assert.equal(text, sample);
    return new Promise(resolve => { finish = resolve; });
  }}});
  const pending = f.button.click();
  assert.deepEqual(f.events, []);
  finish();
  await pending;
  assert.deepEqual(f.events, [copied]);
  assert.equal(f.button.textContent, "Copied");
  f.expire();
  assert.equal(f.button.textContent, "Copy email");
});

test("missing clipboard, denied access and exceptions do not count", async () => {
  for (const clipboard of [undefined, {writeText() { throw Error(); }}, {writeText: async () => { throw Error(); }}]) {
    const f = load({clipboard});
    await f.button.click();
    assert.deepEqual(f.events, []);
    assert.equal(f.button.textContent, "Copy email");
  }
});

test("copy and link navigation remain independent of analytics availability", async () => {
  for (const flags of [{blocked: true}, {tagThrows: true}]) {
    const f = load({...flags, clipboard: {writeText: async () => {}}});
    await f.button.click();
    assert.equal(f.button.textContent, "Copied");
    f.click();
    f.emit("pagehide");
    f.emit("pageshow");
    assert.deepEqual(f.events, []);
  }
});

test("a cached or background guide must become visible, and only reports once", () => {
  for (const noNavigation of [false, true]) {
    const f = load({noNavigation});
    f.click();
    f.visibility("hidden");
    f.emit("pagehide");
    f.expire();
    f.emit("pageshow");
    assert.deepEqual(f.events, []);
    f.visibility("visible");
    f.emit("pageshow");
    f.visibility("hidden");
    f.visibility("visible");
    assert.deepEqual(f.events, [returned]);
    assert.equal(f.entry.state, noNavigation ? undefined : null);
  }
});

test("Back after a fresh document load consumes the marker once, reload does not count", () => {
  for (const type of ["back_forward", "reload", "navigate"]) {
    const f = load();
    f.click();
    f.emit("pagehide");
    assert.equal(f.entry.state, "outside-support:guide-outbound");
    const back = load({entry: f.entry, type});
    back.emit("pageshow");
    back.emit("pageshow");
    assert.deepEqual(back.events, type === "back_forward" ? [returned] : []);
    assert.equal(f.entry.state, null);
  }
});

test("internal, mail, phone, cancelled, download and synthetic clicks are excluded", () => {
  for (const [href, options] of [
    ["https://outsidesupport.org/report-bullying/#step-3"], ["https://www.outsidesupport.org/"],
    ["mailto:team@example.org"], ["tel:123"], [report,{defaultPrevented:true}],
    [report,{button:2}], [report,{download:true}], [report,{isTrusted:false}], [report,{altKey:true}]
  ]) {
    const f = load();
    f.click(href, options);
    f.emit("pagehide");
    f.emit("pageshow");
    assert.deepEqual(f.events, []);
  }
});

test("clicks without a departure expire and unrelated tab changes are ignored", () => {
  for (const reset of [f => f.expire(), f => f.click("https://outsidesupport.org/#steps")]) {
    const f = load();
    f.click();
    f.emit("pageshow");
    reset(f);
    f.visibility("hidden");
    f.visibility("visible");
    assert.deepEqual(f.events, []);
    assert.equal(f.entry.state, null);
  }
});

test("new tabs need an actual switch and never mark a same-tab Back", () => {
  for (const options of [{type:"auxclick",button:1}, {metaKey:true}, {targetName:"_blank"}]) {
    const f = load();
    f.click(report, options);
    assert.equal(f.entry.state, undefined);
    f.visibility("hidden");
    f.visibility("visible");
    assert.deepEqual(f.events, [returned]);
  }
});

test("existing navigation state stays untouched across repeated departures", () => {
  const entry = {state: {existing: 42}};
  const f = load({entry});
  for (let i = 0; i < 2; i++) {
    f.click();
    assert.deepEqual(entry.state, {existing:42});
    f.visibility("hidden");
    f.visibility("visible");
  }
  assert.deepEqual(f.events, [returned, returned]);
  assert.deepEqual(entry.state, {existing:42});
});
