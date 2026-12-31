"use client";

// Start from a photo of a hand drawing (owner, 2026-12-30). Upload or take the photo, look at the room it
// made beside the photo, fix any length that was read wrong, and go on designing.

import { useEffect, useMemo, useState } from "react";
import { PlanView } from "@/components/drawing/PlanView";
import { parseSketch, sketchDesign, solveWalls, type SketchRead, type Source } from "@/lib/sketch";
import type { Catalog, DesignData } from "@/lib/types";
import { fmtFtIn, parseLength } from "@/lib/units";

const LONGEST = 2400;

/** Turned the right way up, brought to a sensible size, and saved as a JPEG. */
async function asJpeg(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, LONGEST / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/jpeg", 0.88));
}

const TAG: Record<Source, string> = {
  written: "From the drawing", typed: "You typed this", worked: "Worked out from the other walls", guess: "Not written. Estimated, please check", adjusted: "Changed so the room closes, please check",
};

function Length({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  const bad = text !== null && !parseLength(text);
  const done = () => {
    const v = text === null ? null : parseLength(text);
    if (v && v > 0) onChange(v);
    setText(null);
  };
  return <input className={`input wiz-input ${bad ? "input-bad" : ""}`} aria-label={label} value={text ?? fmtFtIn(value)} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

export function DrawingUpload({ first, design, catalog, uploadPhoto, onDone, onClose }: {
  first: File; design: DesignData; catalog: Catalog; uploadPhoto?: (file: File) => Promise<string>;
  onDone: (design: DesignData, notes: string[]) => void; onClose: () => void;
}) {
  const [file, setFile] = useState(first);
  const [tries, setTries] = useState(0);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [read, setRead] = useState<SketchRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<number, number>>({});
  const [ceiling, setCeiling] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    let url = "";
    (async () => {
      let blob: Blob;
      try {
        blob = await asJpeg(file);
      } catch {
        if (!stop.signal.aborted) setError("This browser cannot open that picture. Use a JPEG or PNG, or take the photo again on your phone or tablet.");
        return;
      }
      if (stop.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setPhoto({ blob, url });
      try {
        const res = await fetch("/api/read-drawing", { method: "POST", body: blob, signal: stop.signal });
        const out = JSON.parse(await res.text()) as { read?: unknown; error?: string };
        if (stop.signal.aborted) return;
        const got = parseSketch(out.read);
        if (out.error || !got) setError(out.error ?? "The drawing could not be read this time. Try again.");
        else if (!got.readable) setError(got.problem || "This does not look like a floor plan. Try a clearer photo, straight from above.");
        else if (!solveWalls(got)) setError("No wall lengths could be read on the drawing. Write at least one wall's length on it and take the photo again.");
        else setRead(got);
      } catch {
        if (!stop.signal.aborted) setError("The connection dropped before the drawing was read. Try again.");
      }
    })();
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, tries]);

  const again = (f?: File) => {
    setPhoto(null);
    setRead(null);
    setError(null);
    setTyped({});
    setCeiling(null);
    if (f) setFile(f);
    setTries((t) => t + 1);
  };
  const solved = useMemo(() => (read ? solveWalls(read, typed) : null), [read, typed]);
  const made = useMemo(() => {
    let k = 0;
    return read && solved ? sketchDesign(design, catalog, read, solved, ceiling, () => `sk-${++k}`) : null;
  }, [read, solved, ceiling, design, catalog]);

  const use = async () => {
    if (!read || !solved || !photo) return;
    setSaving(true);
    const r = sketchDesign(design, catalog, read, solved, ceiling, () => crypto.randomUUID());
    const notes = [...solved.warnings, ...r.notes];
    let drawingUrl: string | undefined;
    if (uploadPhoto) {
      try {
        drawingUrl = await uploadPhoto(new File([photo.blob], "hand-drawing.jpg", { type: "image/jpeg" }));
      } catch {
        notes.push("The photo of the drawing did not save with the design. The room did.");
      }
    }
    onDone({ ...r.design, drawingUrl }, notes);
  };
  const picker = (label: string, cls: string) => (
    <label className={`btn ${cls} upload-btn`}>{label}
      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) again(f); e.target.value = ""; }} />
    </label>
  );

  return (
    <div className="preview-back wiz-back" role="dialog" aria-modal="true" aria-label="Hand drawing">
      <div className="preview-bar">
        <div>
          <div className="preview-title">{read ? "Check the room" : "Reading your drawing"}</div>
          <div className="muted">{read ? "Compare it with your drawing. Fix any length that is wrong, then go on." : "The room is drawn to scale from the dimensions you wrote."}</div>
        </div>
        <div className="preview-actions">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          {read && picker("Use another photo", "btn-secondary")}
          {read && <button className="btn btn-primary" onClick={use} disabled={saving}>{saving ? "Saving..." : "Use this room"}</button>}
        </div>
      </div>
      <div className="sketch-body">
        <section className="wiz-section sketch-photo">
          <h2>Your drawing</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <a href={photo.url} target="_blank" rel="noreferrer" title="Open it full size"><img src={photo.url} alt="The hand drawing" /></a> : <p className="muted">Opening the photo...</p>}
        </section>
        <section className="wiz-section sketch-made" aria-live="polite">
          {!read && !error && <><h2>Reading the walls and dimensions...</h2><p className="muted">This can take a minute. Keep this page open.</p><div className="sketch-bar" /></>}
          {error && (
            <>
              <h2>That did not work</h2>
              <p className="wiz-warn">{error}</p>
              <div className="wiz-row">
                <button className="btn btn-primary" onClick={() => again()}>Try again</button>
                {picker("Use another photo", "btn-secondary")}
                <button className="btn btn-secondary" onClick={onClose}>Design without a drawing</button>
              </div>
            </>
          )}
          {read && solved && made && (
            <>
              <h2>To scale</h2>
              <PlanView design={made.design} catalog={catalog} className="sketch-plan" />
              {[...solved.warnings, ...made.notes].length > 0 && (
                <div className="wiz-warn"><b>Please check</b><ul>{[...solved.warnings, ...made.notes].map((x) => <li key={x}>{x}</li>)}</ul></div>
              )}
              {read.notes.length > 0 && <div className="sketch-notes"><b>Also on the drawing</b><ul>{read.notes.map((x) => <li key={x}>{x}</li>)}</ul></div>}
              <h2>Wall lengths</h2>
              <div className="sketch-walls">
                {solved.walls.map((w, i) => {
                  const check = w.source === "guess" || w.source === "adjusted" || !w.sure;
                  return (
                    <div key={i} className={`sketch-wall ${check ? "sketch-check" : ""}`}>
                      <b>Wall {String.fromCharCode(65 + i)}</b>
                      <Length label={`Wall ${String.fromCharCode(65 + i)} length`} value={w.length} onChange={(v) => setTyped((t) => ({ ...t, [i]: v }))} />
                      <span className="muted">{w.source === "written" && !w.sure ? "Hard to read, please check" : TAG[w.source]}{w.text && w.source !== "typed" ? ` (reads: ${w.text})` : ""}</span>
                    </div>
                  );
                })}
                <div className={`sketch-wall ${ceiling === null && read.ceiling === null ? "sketch-check" : ""}`}>
                  <b>Ceiling</b>
                  <Length label="Ceiling height" value={made.design.room.ceiling} onChange={setCeiling} />
                  <span className="muted">{ceiling !== null ? TAG.typed : read.ceiling !== null ? TAG.written : "Not written, please check"}</span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
