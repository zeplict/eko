# Browser control helpers

This folder contains a standalone copy of the DOM-tagging and interaction helpers discussed earlier.  The code in
[`browser_scripts.js`](./browser_scripts.js) can be injected into any page to expose the same globals that Eko uses for
browser automation (`run_build_dom_tree`, `typing`, `do_click`, etc.).

A lightweight Node test script (`tests/browser_controls.test.js`) runs against mocked DOM primitives so you can verify the
helpers without a browser runtime:

```bash
node example/browser-controls/tests/browser_controls.test.js
```

The mock-based tests cover text input, clicks, hovering, select elements, scroll fallbacks, content extraction, and the DOM
indexing bootstrapper.
