import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("assistant mounts and renders with the actual bundled React 16.0 runtime", async () => {
  const context = vm.createContext({ console });
  vm.runInContext(
    readFileSync(
      new URL(
        "../apps/web/public/vendor/react.production.min.js",
        import.meta.url,
      ),
      "utf8",
    ),
    context,
  );
  globalThis.React = context.React;
  try {
    const { Assistant } = await import("../apps/web/src/features/assistant.js");
    const { rating } = await import("../apps/web/src/features/reviews.js");
    const score = rating({ mean: 4.43, count: 1248 }).props.children;
    assert.equal(score[0].props["aria-label"], "4.4 / 5");
    assert.equal(score[1].props.children, "4.4");
    assert.match(score[2], /1,200[+]개/);
    assert.equal(rating({ count: 0 }).props.children, "리뷰 없음");
    const props = { visible: false, lang: "ko", close() {} };
    const instance = new Assistant(props);
    assert.equal(instance.render(), null);
    instance.props = { ...props, visible: true };
    const tree = instance.render();
    function walk(node) {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (!node || typeof node !== "object") return;
      assert.ok(node.type, "invalid React element type");
      if (node.props) walk(node.props.children);
    }
    walk(tree);
    assert.equal(tree.type, "div");
    assert.ok(tree.props.children.some((n) => n?.type === "form"));
    assert.ok(
      tree.props.children.some((n) => n?.props?.className === "chat-body"),
    );
    const handlers = new Map();
    const el = {
      addEventListener: (k, v) => handlers.set(k, v),
      removeEventListener: (k, v) => {
        if (handlers.get(k) === v) handlers.delete(k);
      },
    };
    instance.setHeadRef(el);
    assert.equal(handlers.size, 5);
    instance.setHeadRef(null);
    assert.equal(handlers.size, 0);
  } finally {
    delete globalThis.React;
  }
});
