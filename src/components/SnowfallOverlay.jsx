const FLAKES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: `${((i * 41 + 7) % 98) + 1}%`,
  size: `${(i % 3) * 2 + 3}px`,
  duration: `${8 + (i % 7) * 1.8}s`,
  delay: `${-((i * 1.3) % 10)}s`,
  opacity: 0.25 + (i % 4) * 0.14,
}));

export default function SnowfallOverlay() {
  return (
    <div
      aria-hidden="true"
      className="ani3lix-snow pointer-events-none fixed inset-0 z-20 overflow-hidden"
    >
      {FLAKES.map((f) => (
        <span
          key={f.id}
          className="ani3lix-flake absolute -top-3 rounded-full bg-white"
          style={{
            left: f.left,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: f.duration,
            animationDelay: f.delay,
            boxShadow: "0 0 6px rgba(186, 230, 253, 0.65)",
          }}
        />
      ))}
    </div>
  );
}
