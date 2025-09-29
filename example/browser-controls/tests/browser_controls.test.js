const assert = require("node:assert/strict");
const test = require("node:test");

const {
  run_build_dom_tree,
  typing,
  do_click,
  hover_to,
  get_select_options,
  select_option,
  scroll_by,
  extract_page_content,
} = require("../browser_scripts.js");

function createBaseEnvironment() {
  global.Node = {
    ELEMENT_NODE: 1,
    TEXT_NODE: 3,
    DOCUMENT_TYPE_NODE: 10,
  };
  global.Event = class {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  };
  global.KeyboardEvent = class extends Event {};
  global.MouseEvent = class extends Event {};
  global.window = {
    innerHeight: 800,
    innerWidth: 1280,
    location: { origin: "https://example.com" },
    clickable_elements: {},
    scrollBy: () => {},
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      opacity: "1",
      cursor: "default",
      zIndex: "0",
      getPropertyValue: () => "visible",
    }),
  };
  const body = {
    nodeType: Node.ELEMENT_NODE,
    tagName: "BODY",
    childNodes: [],
    getBoundingClientRect: () => ({
      width: 100,
      height: 100,
      top: 0,
      left: 0,
      right: 100,
      bottom: 100,
    }),
    querySelectorAll: () => [],
    parentElement: null,
    parentNode: null,
    hasAttribute: () => false,
    getAttribute: () => null,
    onclick: null,
  };
  global.document = {
    querySelectorAll: () => [],
    getElementById: () => null,
    documentElement: {
      clientHeight: 800,
      clientWidth: 1280,
      scrollHeight: 0,
    },
    body,
  };
}

function createEventEmitterElement(base) {
  const listeners = {};
  return Object.assign(base, {
    addEventListener(type, handler) {
      listeners[type] = listeners[type] || [];
      listeners[type].push(handler);
    },
    dispatchEvent(event) {
      const handlers = listeners[event.type] || [];
      handlers.forEach((fn) => fn(event));
    },
  });
}

test("run_build_dom_tree registers DOM helpers", () => {
  createBaseEnvironment();
  run_build_dom_tree();
  assert.equal(typeof window.get_clickable_elements, "function");
  const result = window.get_clickable_elements(false);
  assert.deepEqual(result.selector_map, {});
});

test("typing fills inputs and emits events", () => {
  createBaseEnvironment();
  const input = createEventEmitterElement({
    tagName: "INPUT",
    childElementCount: 0,
    value: "",
    focusCalled: false,
    focus() {
      this.focusCalled = true;
    },
  });
  window.get_highlight_element = () => input;
  let inputEvents = 0;
  input.addEventListener("input", () => inputEvents++);
  const ok = typing({ index: 0, text: "Alice", enter: true });
  assert.equal(ok, true);
  assert.equal(input.value, "Alice");
  assert.equal(input.focusCalled, true);
  assert.ok(inputEvents > 0);
});

test("do_click triggers click handlers", () => {
  createBaseEnvironment();
  let clickCount = 0;
  const button = createEventEmitterElement({
    tagName: "BUTTON",
    childElementCount: 0,
    focus() {},
    click() {
      clickCount++;
    },
  });
  window.get_highlight_element = () => button;
  const ok = do_click({ index: 1, button: "left", num_clicks: 2 });
  assert.equal(ok, true);
  assert.equal(clickCount, 2);
});

test("hover_to dispatches mouseenter", () => {
  createBaseEnvironment();
  let hoverCount = 0;
  const element = createEventEmitterElement({
    tagName: "DIV",
    childElementCount: 0,
  });
  element.addEventListener("mouseenter", () => hoverCount++);
  window.get_highlight_element = () => element;
  const ok = hover_to({ index: 3 });
  assert.equal(ok, true);
  assert.equal(hoverCount, 1);
});

test("select helpers expose dropdown values", () => {
  createBaseEnvironment();
  const select = createEventEmitterElement({
    tagName: "SELECT",
    name: "role",
    value: "admin",
    options: [
      { index: 0, text: "Admin", value: "admin" },
      { index: 1, text: "User", value: "user" },
    ],
  });
  select.addEventListener("change", () => {});
  window.get_highlight_element = () => select;
  const info = get_select_options({ index: 2 });
  assert.deepEqual(
    info.options.map((o) => o.value),
    ["admin", "user"]
  );
  const result = select_option({ index: 2, option: "User" });
  assert.equal(result.success, true);
  assert.equal(select.value, "user");
});

test("scroll_by falls back to window scrolling", () => {
  createBaseEnvironment();
  const calls = [];
  window.scrollBy = (x, y) => calls.push([x, y]);
  document.documentElement.scrollHeight = 5000;
  const result = scroll_by({ amount: 1 });
  assert.equal(result, undefined);
  assert.equal(calls.length, 1);
});

test("extract_page_content collects text and inputs", () => {
  createBaseEnvironment();
  const paragraph = {
    nodeType: Node.ELEMENT_NODE,
    tagName: "P",
    childNodes: [
      { nodeType: Node.TEXT_NODE, textContent: "Hello world" },
    ],
    querySelectorAll: () => [],
    getAttribute: () => null,
  };
  const input = {
    nodeType: Node.ELEMENT_NODE,
    tagName: "INPUT",
    type: "text",
    value: "Alice",
    childNodes: [],
    querySelectorAll: () => [],
    getAttribute: () => null,
  };
  document.body.childNodes = [paragraph, input];
  document.body.innerText = "Hello world Alice";
  const text = extract_page_content();
  assert.ok(text.includes("Hello world"));
  assert.ok(text.includes("Alice"));
});
