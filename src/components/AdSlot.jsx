import { useEffect, useRef } from "react";

export default function AdSlot({ html, label = "Sponsored", className = "" }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = "";
    if (!html) return;

    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const frag = range.createContextualFragment(html);
      el.appendChild(frag);
    } catch {
      el.innerHTML = html;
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
        className="flex min-h-[50px] items-center justify-center overflow-x-auto no-scrollbar"
      />
    </div>
  );
}
