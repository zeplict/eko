// Standalone browser control helpers extracted from Eko.
// These functions can be injected into a page without the rest of the framework.

function run_build_dom_tree() {
  var computedStyleCache = new WeakMap();

  function getCachedComputedStyle(element) {
    if (!element) return null;
    if (computedStyleCache.has(element)) {
      return computedStyleCache.get(element);
    }
    try {
      const style = window.getComputedStyle(element);
      if (style) {
        computedStyleCache.set(element, style);
      }
      return style;
    } catch (e) {
      return null;
    }
  }

  function get_clickable_elements(doHighlightElements = true, includeAttributes) {
    window.clickable_elements = {};
    computedStyleCache = new WeakMap();
    document
      .querySelectorAll("[eko-user-highlight-id]")
      .forEach((ele) => ele.removeAttribute("eko-user-highlight-id"));
    let page_tree = build_dom_tree(doHighlightElements);
    let element_tree = parse_node(page_tree);
    let selector_map = create_selector_map(element_tree);
    let element_str = clickable_elements_to_string(element_tree, includeAttributes);
    return { element_str, selector_map };
  }

  function get_highlight_element(highlightIndex) {
    let element = document.querySelector(
      `[eko-user-highlight-id="eko-highlight-${highlightIndex}"]`
    );
    return element || window.clickable_elements[highlightIndex];
  }

  function remove_highlight() {
    let highlight = document.getElementById("eko-highlight-container");
    if (highlight) {
      highlight.remove();
    }
    computedStyleCache = new WeakMap();
  }

  function clickable_elements_to_string(element_tree, includeAttributes) {
    if (!includeAttributes) {
      includeAttributes = [
        "id",
        "title",
        "type",
        "name",
        "role",
        "class",
        "src",
        "href",
        "aria-label",
        "placeholder",
        "value",
        "alt",
        "aria-expanded",
      ];
    }

    function get_all_text_till_next_clickable_element(element_node) {
      let text_parts = [];
      function collect_text(node) {
        if (node.tagName && node != element_node && node.highlightIndex != null) {
          return;
        }
        if (!node.tagName && node.text) {
          text_parts.push(node.text);
        } else if (node.tagName) {
          for (let i = 0; i < node.children.length; i++) {
            collect_text(node.children[i]);
          }
        }
      }
      collect_text(element_node);
      return text_parts.join("\n").trim().replace(/\n+/g, " ");
    }

    function has_parent_with_highlight_index(node) {
      let current = node.parent;
      while (current) {
        if (current.highlightIndex != null) {
          return true;
        }
        current = current.parent;
      }
      return false;
    }

    let formatted_text = [];
    function process_node(node, depth) {
      if (node.text == null) {
        if (node.highlightIndex != null) {
          let attributes_str = "";
          if (includeAttributes) {
            for (let i = 0; i < includeAttributes.length; i++) {
              let key = includeAttributes[i];
              let value = node.attributes[key];
              if (key == "class" && value && value.length > 30) {
                let classList = value.split(" ").slice(0, 3);
                value = classList.join(" ");
              } else if ((key == "src" || key == "href") && value && value.length > 200) {
                continue;
              } else if ((key == "src" || key == "href") && value && value.startsWith("/")) {
                value = window.location.origin + value;
              }
              if (key && value) {
                attributes_str += ` ${key}="${value}"`;
              }
            }
            attributes_str = attributes_str.replace(/\n+/g, " ");
          }
          let text = get_all_text_till_next_clickable_element(node);
          formatted_text.push(
            `[${node.highlightIndex}]:<${node.tagName}${attributes_str}>${text}</${node.tagName}>`
          );
        }
        for (let i = 0; i < node.children.length; i++) {
          let child = node.children[i];
          process_node(child, depth + 1);
        }
      } else if (!has_parent_with_highlight_index(node)) {
        formatted_text.push(`[]:${node.text}`);
      }
    }
    process_node(element_tree, 0);
    return formatted_text.join("\n");
  }

  function create_selector_map(element_tree) {
    let selector_map = {};
    function process_node(node) {
      if (node.tagName) {
        if (node.highlightIndex != null) {
          selector_map[node.highlightIndex] = node;
        }
        for (let i = 0; i < node.children.length; i++) {
          process_node(node.children[i]);
        }
      }
    }
    process_node(element_tree);
    return selector_map;
  }

  function parse_node(node_data, parent) {
    if (!node_data) {
      return;
    }
    if (node_data.type == "TEXT_NODE") {
      return {
        text: node_data.text || "",
        isVisible: node_data.isVisible || false,
        parent: parent,
      };
    }
    let element_node = {
      tagName: node_data.tagName,
      xpath: node_data.xpath,
      highlightIndex: node_data.highlightIndex,
      attributes: node_data.attributes || {},
      isVisible: node_data.isVisible || false,
      isInteractive: node_data.isInteractive || false,
      isTopElement: node_data.isTopElement || false,
      shadowRoot: node_data.shadowRoot || false,
      children: [],
      parent: parent,
    };
    if (node_data.children) {
      let children = [];
      for (let i = 0; i < node_data.children.length; i++) {
        let child = node_data.children[i];
        if (child) {
          let child_node = parse_node(child, element_node);
          if (child_node) {
            children.push(child_node);
          }
        }
      }
      element_node.children = children;
    }
    return element_node;
  }

  function build_dom_tree(doHighlightElements) {
    let highlightIndex = 0;

    function shouldHighlight(element) {
      const excludedTags = ["HTML", "HEAD", "META", "SCRIPT", "STYLE", "TITLE"];
      if (excludedTags.includes(element.tagName)) {
        return false;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return false;
      }
      const style = getCachedComputedStyle(element);
      if (!style || style.visibility == "hidden" || style.display == "none" || style.opacity == "0") {
        return false;
      }
      return isInteractiveElement(element);
    }

    function isInteractiveElement(element) {
      if (!element) {
        return false;
      }
      const tagName = element.tagName;
      const interactiveTags = [
        "A",
        "BUTTON",
        "INPUT",
        "TEXTAREA",
        "SELECT",
        "OPTION",
        "SUMMARY",
        "DETAILS",
        "IFRAME",
      ];
      if (interactiveTags.includes(tagName)) {
        return true;
      }
      if (element.hasAttribute("contenteditable")) {
        return true;
      }
      const role = element.getAttribute("role");
      const interactiveRoles = [
        "button",
        "link",
        "textbox",
        "checkbox",
        "menuitem",
        "tab",
        "switch",
      ];
      if (role && interactiveRoles.includes(role)) {
        return true;
      }
      const style = getCachedComputedStyle(element);
      if (!style || style.pointerEvents === "none") {
        return false;
      }
      const hasClickHandlers =
        element.onclick ||
        element.getAttribute("onclick") ||
        element.getAttribute("role") === "button";
      if (hasClickHandlers) {
        return true;
      }
      const cursor = style.cursor;
      if (cursor === "pointer") {
        return true;
      }
      return false;
    }

    function getElementAttributes(element) {
      let attrs = {};
      if (!element || !element.attributes) {
        return attrs;
      }
      for (let i = 0; i < element.attributes.length; i++) {
        let attr = element.attributes[i];
        attrs[attr.name] = attr.value;
      }
      return attrs;
    }

    function traverse(element, depth = 0) {
      if (!element) {
        return null;
      }
      const isVisible = isElementVisible(element);
      const isInteractive = isInteractiveElement(element);
      const highlightable = isInteractive && shouldHighlight(element);
      const node = {
        type: "ELEMENT_NODE",
        tagName: element.tagName,
        xpath: getElementXPath(element),
        attributes: getElementAttributes(element),
        isVisible,
        isInteractive,
        isTopElement: highlightable,
        highlightIndex: null,
        children: [],
        shadowRoot: element.shadowRoot ? true : false,
      };

      if (highlightable) {
        node.highlightIndex = highlightIndex;
        if (doHighlightElements) {
          element.setAttribute("eko-user-highlight-id", `eko-highlight-${highlightIndex}`);
          window.clickable_elements[highlightIndex] = element;
        }
        highlightIndex += 1;
      }

      const childNodes = element.childNodes;
      for (let i = 0; i < childNodes.length; i++) {
        const child = childNodes[i];
        if (child.nodeType === Node.TEXT_NODE) {
          const textContent = child.textContent.trim();
          if (textContent) {
            node.children.push({
              type: "TEXT_NODE",
              text: textContent,
              isVisible: true,
            });
          }
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const childNode = traverse(child, depth + 1);
          if (childNode) {
            node.children.push(childNode);
          }
        }
      }
      return node;
    }

    function isElementVisible(element) {
      const rect = element.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return false;
      }
      const style = getCachedComputedStyle(element);
      if (!style) {
        return false;
      }
      if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") {
        return false;
      }
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
      return (
        rect.bottom >= 0 &&
        rect.right >= 0 &&
        rect.top <= viewportHeight &&
        rect.left <= viewportWidth
      );
    }

    function getElementXPath(element) {
      if (element.id) {
        return `//*[@id="${element.id}"]`;
      }
      const parts = [];
      while (element && element.nodeType === Node.ELEMENT_NODE) {
        let nbOfPreviousSiblings = 0;
        let hasNextSiblings = false;
        let sibling = element.previousSibling;
        while (sibling) {
          if (sibling.nodeType !== Node.DOCUMENT_TYPE_NODE && sibling.nodeName === element.nodeName) {
            nbOfPreviousSiblings++;
          }
          sibling = sibling.previousSibling;
        }
        sibling = element.nextSibling;
        while (sibling) {
          if (sibling.nodeName === element.nodeName) {
            hasNextSiblings = true;
            break;
          }
          sibling = sibling.nextSibling;
        }
        const prefix = element.prefix ? element.prefix + ":" : "";
        const nth = nbOfPreviousSiblings || hasNextSiblings ? `[${nbOfPreviousSiblings + 1}]` : "";
        parts.push(prefix + element.localName + nth);
        element = element.parentNode;
      }
      return parts.length ? "/" + parts.reverse().join("/") : null;
    }

    window.clickable_elements = window.clickable_elements || {};
    const root = traverse(document.body);
    return root;
  }

  window.get_clickable_elements = get_clickable_elements;
  window.get_highlight_element = get_highlight_element;
  window.remove_highlight = remove_highlight;
  window.build_dom_tree = build_dom_tree;
}

function typing(params) {
  let { index, text, enter } = params;
  let element = window.get_highlight_element(index);
  if (!element) {
    return false;
  }
  let input;
  if (element.tagName == "IFRAME") {
    let iframeDoc = element.contentDocument || element.contentWindow.document;
    input =
      iframeDoc.querySelector("textarea") ||
      iframeDoc.querySelector('*[contenteditable="true"]') ||
      iframeDoc.querySelector("input");
  } else if (
    element.tagName == "INPUT" ||
    element.tagName == "TEXTAREA" ||
    element.childElementCount == 0
  ) {
    input = element;
  } else {
    input = element.querySelector("input") || element.querySelector("textarea");
    if (!input) {
      input = element.querySelector('*[contenteditable="true"]') || element;
      if (input.tagName == "DIV") {
        input =
          input.querySelector("span") || input.querySelector("div") || input;
      }
    }
  }
  input.focus && input.focus();
  if (!text && enter) {
    ["keydown", "keypress", "keyup"].forEach((eventType) => {
      const event = new KeyboardEvent(eventType, {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
    });
    return true;
  }
  if (input.value == undefined) {
    input.textContent = text;
  } else {
    input.value = text;
    if (input.__proto__) {
      let value_setter = Object.getOwnPropertyDescriptor(
        input.__proto__,
        "value"
      )?.set;
      value_setter && value_setter.call(input, text);
    }
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  if (enter) {
    ["keydown", "keypress", "keyup"].forEach((eventType) => {
      const event = new KeyboardEvent(eventType, {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
    });
  }
  return true;
}

function do_click(params) {
  let { index, button, num_clicks } = params;
  function simulateMouseEvent(eventTypes, buttonCode) {
    let element = window.get_highlight_element(index);
    if (!element) {
      return false;
    }
    for (let n = 0; n < num_clicks; n++) {
      for (let i = 0; i < eventTypes.length; i++) {
        const eventType = eventTypes[i];

        const event = new MouseEvent(eventType, {
          view: window,
          bubbles: true,
          cancelable: true,
          button: buttonCode,
        });

        if (eventType === "click" && element.click) {
          element.click();
        } else {
          element.dispatchEvent(event);
        }

        element.focus?.();
      }
    }
    return true;
  }
  if (button == "right") {
    return simulateMouseEvent(["mousedown", "mouseup", "contextmenu"], 2);
  } else if (button == "middle") {
    return simulateMouseEvent(["mousedown", "mouseup", "click"], 1);
  } else {
    return simulateMouseEvent(["mousedown", "mouseup", "click"], 0);
  }
}

function hover_to(params) {
  let element = window.get_highlight_element(params.index);
  if (!element) {
    return false;
  }
  const event = new MouseEvent("mouseenter", {
    bubbles: true,
    cancelable: true,
    view: window,
  });
  element.dispatchEvent(event);
  return true;
}

function get_select_options(params) {
  let element = window.get_highlight_element(params.index);
  if (!element || element.tagName.toUpperCase() !== "SELECT") {
    return "Error: Not a select element";
  }
  return {
    options: Array.from(element.options).map((opt) => ({
      index: opt.index,
      text: opt.text.trim(),
      value: opt.value,
    })),
    name: element.name,
  };
}

function select_option(params) {
  let element = window.get_highlight_element(params.index);
  if (!element || element.tagName.toUpperCase() !== "SELECT") {
    return "Error: Not a select element";
  }
  let text = params.option.trim();
  let option = Array.from(element.options).find(
    (opt) => opt.text.trim() === text
  );
  if (!option) {
    option = Array.from(element.options).find(
      (opt) => opt.value.trim() === text
    );
  }
  if (!option) {
    return {
      success: false,
      error: "Select Option not found",
      availableOptions: Array.from(element.options).map((o) =>
        o.text.trim()
      ),
    };
  }
  element.value = option.value;
  element.dispatchEvent(new Event("change"));
  return {
    success: true,
    selectedValue: option.value,
    selectedText: option.text.trim(),
  };
}

function scroll_by(params) {
  const amount = params.amount;
  const documentElement = document.documentElement || document.body;
  if (documentElement.scrollHeight > window.innerHeight * 1.2) {
    const y = Math.max(
      20,
      Math.min((window.innerHeight || documentElement.clientHeight) / 10, 200)
    );
    window.scrollBy(0, y * amount);
    return;
  }

  function findNodes(element = document, nodes = []) {
    for (const node of Array.from(element.querySelectorAll("*"))) {
      if (node.tagName === "IFRAME" && node.contentDocument) {
        findNodes(node.contentDocument, nodes);
      } else {
        nodes.push(node);
      }
    }
    return nodes;
  }

  function findScrollableElements() {
    const allElements = findNodes();
    let elements = allElements.filter((el) => {
      const style = window.getComputedStyle(el);
      const overflowY = style.getPropertyValue("overflow-y");
      return (
        (overflowY === "auto" || overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight
      );
    });
    if (elements.length == 0) {
      elements = allElements.filter((el) => {
        const style = window.getComputedStyle(el);
        const overflowY = style.getPropertyValue("overflow-y");
        return (
          overflowY === "auto" ||
          overflowY === "scroll" ||
          el.scrollHeight > el.clientHeight
        );
      });
    }
    return elements;
  }

  function getVisibleArea(element) {
    const rect = element.getBoundingClientRect();
    const viewportHeight = window.innerHeight || documentElement.clientHeight;
    const viewportWidth = window.innerWidth || documentElement.clientWidth;
    const visibleLeft = Math.max(0, Math.min(rect.left, viewportWidth));
    const visibleRight = Math.max(0, Math.min(rect.right, viewportWidth));
    const visibleTop = Math.max(0, Math.min(rect.top, viewportHeight));
    const visibleBottom = Math.max(0, Math.min(rect.bottom, viewportHeight));
    const visibleWidth = visibleRight - visibleLeft;
    const visibleHeight = visibleBottom - visibleTop;
    return visibleWidth * visibleHeight;
  }

  function getComputedZIndex(element) {
    while (
      element &&
      element !== document.body &&
      element !== document.body.parentElement
    ) {
      const style = window.getComputedStyle(element);
      let zIndex = style.zIndex === "auto" ? 0 : parseInt(style.zIndex) || 0;
      if (zIndex > 0) {
        return zIndex;
      }
      element = element.parentElement;
    }
    return 0;
  }

  const scrollableElements = findScrollableElements();
  if (scrollableElements.length === 0) {
    const y = Math.max(
      20,
      Math.min((window.innerHeight || documentElement.clientHeight) / 10, 200)
    );
    window.scrollBy(0, y * amount);
    return false;
  }
  const sortedElements = scrollableElements.sort((a, b) => {
    let z = getComputedZIndex(b) - getComputedZIndex(a);
    if (z > 0) {
      return 1;
    } else if (z < 0) {
      return -1;
    }
    let v = getVisibleArea(b) - getVisibleArea(a);
    if (v > 0) {
      return 1;
    } else if (v < 0) {
      return -1;
    }
    return 0;
  });
  const largestElement = sortedElements[0];
  const viewportHeight = largestElement.clientHeight;
  const y = Math.max(20, Math.min(viewportHeight / 10, 200));
  largestElement.scrollBy(0, y * amount);
  const maxHeightElement = sortedElements.sort(
    (a, b) =>
      b.getBoundingClientRect().height - a.getBoundingClientRect().height
  )[0];
  if (maxHeightElement != largestElement) {
    const viewportHeight = maxHeightElement.clientHeight;
    const y = Math.max(20, Math.min(viewportHeight / 10, 200));
    maxHeightElement.scrollBy(0, y * amount);
  }
  return true;
}

function extract_page_content(max_url_length = 200) {
  let result = "";
  max_url_length = max_url_length || 200;
  try {
    function traverse(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toLowerCase();
        if (["script", "style", "noscript"].includes(tagName)) {
          return;
        }
        const style = window.getComputedStyle(node);
        if (
          style.display == "none" ||
          style.visibility == "hidden" ||
          style.opacity == "0"
        ) {
          return;
        }
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        if (text) {
          result += text + " ";
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toLowerCase();
        if (["input", "select", "textarea"].includes(tagName)) {
          if (tagName == "input" && node.type == "checkbox") {
            result += node.checked + " ";
          } else if (tagName == "input" && node.type == "radio") {
            if (node.checked && node.value) {
              result += node.value + " ";
            }
          } else if (node.value) {
            result += node.value + " ";
          }
        } else if (tagName === "img") {
          const src =
            node.src ||
            node.getAttribute("src") ||
            node.getAttribute("data-src");
          const alt = node.alt || node.title || "";
          if (
            src &&
            src.length <= max_url_length &&
            node.width * node.height >= 10000 &&
            src.startsWith("http")
          ) {
            result += `![${alt ? alt : "image"}](${src.trim()}) `;
          }
        } else if (tagName === "a" && node.children.length == 0) {
          const href = node.href || node.getAttribute("href");
          const text = node.innerText.trim() || node.title;
          if (
            text &&
            href &&
            href.length <= max_url_length &&
            href.startsWith("http")
          ) {
            result += `[${text}](${href.trim()}) `;
          } else {
            result += text + " ";
          }
        } else if (tagName === "video" || tagName == "audio") {
          let src = node.src || node.getAttribute("src");
          const sources = node.querySelectorAll("source");
          if (sources.length > 0 && sources[0].src) {
            src = sources[0].src;
            if (src && src.startsWith("http") && sources[0].type) {
              result += sources[0].type + " ";
            }
          }
          if (src && src.startsWith("http")) {
            result += src.trim() + " ";
          }
        } else if (tagName === "br") {
          result += "\n";
        } else if (
          ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tagName)
        ) {
          result += "\n";
          for (let child of node.childNodes) {
            traverse(child);
          }
          result += "\n";
          return;
        } else if (tagName === "hr") {
          result += "\n--------\n";
        } else {
          for (let child of node.childNodes) {
            traverse(child);
          }
        }
      }
    }

    traverse(document.body);
  } catch (e) {
    result = document.body.innerText;
  }
  return result.replace(/\s*\n/g, "\n").replace(/\n+/g, "\n").trim();
}

module.exports = {
  run_build_dom_tree,
  typing,
  do_click,
  hover_to,
  get_select_options,
  select_option,
  scroll_by,
  extract_page_content,
};
