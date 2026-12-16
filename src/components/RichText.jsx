export default function RichText({ text, onMentionClick }) {
  const parts = String(text || "").split(/(@[a-zA-Z0-9_.-]{2,32})/g);
  return (
    <>
      {parts.map((part, idx) =>
        /^@[a-zA-Z0-9_.-]{2,32}$/.test(part) ? (
          onMentionClick ? (
            <button
              key={idx}
              type="button"
              onClick={() => onMentionClick(part)}
              className="font-semibold text-violet-300 hover:underline"
            >
              {part}
            </button>
          ) : (
            <span key={idx} className="font-semibold text-violet-300">
              {part}
            </span>
          )
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}
