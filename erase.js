import { b64, bytes } from "./group.js";

// Only the commitment accompanies text. Its one-use proof stays on this page
// until the sender authorizes erasure, even across MLS membership changes.
export async function commitment(proof) {
  if (typeof proof !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(proof))
    return null;
  return b64(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(proof))),
  );
}

export async function batch() {
  const proof = b64(crypto.getRandomValues(new Uint8Array(32)));
  return { proof, tag: await commitment(proof) };
}

export function dissolve(nodes) {
  const animate =
    !matchMedia("(prefers-reduced-motion: reduce)").matches && !document.hidden;
  const visible = [];
  for (const node of nodes) {
    if (animate && visible.length < 16) {
      const r = node.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) {
        const bubble = node.querySelector("div").getBoundingClientRect();
        visible.push({
          node,
          h: r.height,
          w: bubble.width,
          align: node.classList.contains("mine"),
        });
      }
    }
  }
  const keep = new Set(visible.map((v) => v.node));
  for (const node of nodes) {
    node.replaceChildren();
    if (!keep.has(node)) node.remove();
  }
  for (const { node, h, w, align } of visible) {
    node.className = "dissolve";
    node.removeAttribute("data-tag");
    node.setAttribute("aria-hidden", "true");
    node.style.height = h + "px";
    node.style.width = w + "px";
    if (align) node.style.marginLeft = "auto";
    for (let i = 0; i < 16; i++) node.append(document.createElement("i"));
    setTimeout(() => node.remove(), 300);
  }
}
