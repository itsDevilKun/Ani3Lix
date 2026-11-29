import { useEffect, useRef } from "react";

export default function AdSlot({ html, label = "Sponsored", className = "" }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = "";
    if (!html) return;

    const tpl = document.createElement("template");
    tpl.innerHTML = html;

    const scripts = [];
    const nodes = Array.from(tpl.content.childNodes);
    for (const node of nodes) {
      if (node.nodeName === "SCRIPT") {
        scripts.push(node);
      } else {
        el.appendChild(node.cloneNode(true));
      }
    }

    // Append container divs first, then create fresh <script> elements so browsers always execute them
    for (const oldScript of scripts) {
      const s = document.createElement("script");
      for (const attr of Array.from(oldScript.attributes)) {
        s.setAttribute(attr.name, attr.value);
      }
      if (oldScript.textContent) {
        s.textContent = oldScript.textContent;
      }
      el.appendChild(s);
    }
  }, [html]);

  if (!html) return null;

  return (
    <div className={`overflow-hidden rounded-2xl glass-panel p-2.5 sm:p-3 text-center ${className}`}>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
        {label}
      </p>
      <div
        ref={hostRef}
        className="flex min-h-[50px] w-full flex-col items-center justify-center overflow-x-auto no-scrollbar"
      />
    </div>
  );
}
