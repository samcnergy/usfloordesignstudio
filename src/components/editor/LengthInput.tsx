"use client";

// Text input for inch values. Accepts 34 1/2, 34.5, 12'6", 3/4 and similar.
// Shows the stored value as inches with fractions; a size it cannot take stays, with the reason.

import { useRef, useState } from "react";
import { fmtIn, parseLength, round8 } from "@/lib/units";

export function LengthInput({
  value,
  onChange,
  min,
  max,
  label,
  id,
  hint,
  maxIs,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  id: string;
  hint?: string;
  /** What the most is, when it is something in the room: "the ceiling height". */
  maxIs?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null); // why the size typed was not taken; it stays in the box to be fixed
  const [shown, setShown] = useState(value);
  const cancelled = useRef(false);
  if (shown !== value) {
    // changed somewhere else: what was typed no longer applies
    setShown(value);
    setDraft(null);
    setBad(null);
  }

  const commit = () => {
    if (cancelled.current || draft === null) {
      cancelled.current = false;
      return;
    }
    const parsed = parseLength(draft);
    const why =
      parsed === null ? 'Type inches, like 78 or 34 1/2, or feet and inches, like 6\'6"'
      : max !== undefined && parsed > max ? `The most is ${fmtIn(max)}${maxIs ? `, ${maxIs}` : ""}`
      : min !== undefined && parsed < min ? `The least is ${fmtIn(min)}`
      : null;
    setBad(why);
    if (why || parsed === null) return;
    setDraft(null);
    const v = round8(parsed);
    if (v !== value) onChange(v);
  };

  return (
    <label htmlFor={id} className="field">
      <span className="field-label">{label}</span>
      <input
        id={id}
        className={`input tabular ${bad ? "input-bad" : ""}`}
        value={draft ?? fmtIn(value)}
        inputMode="text"
        aria-invalid={!!bad}
        onFocus={(e) => {
          cancelled.current = false;
          if (!bad) setDraft(fmtIn(value, false));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => { setDraft(e.target.value); setBad(null); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            setDraft(null);
            setBad(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {bad ? <span className="field-hint field-hint-bad" role="alert">{bad}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}
