"use client";

import { useRef, useState, type DragEvent } from "react";
import { Upload } from "lucide-react";

export interface FileDropProps {
  /** Accepted types, e.g. ".csv,.xlsx" or "image/*". */
  accept?: string;
  onFile: (file: File) => void;
  hint?: string;
}

export function FileDrop({ accept, onFile, hint }: FileDropProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setHover(false);
    const f = e.dataTransfer.files[0];
    if (f) {
      setFile(f);
      onFile(f);
    }
  }

  function pick(f: File | undefined) {
    if (f) {
      setFile(f);
      onFile(f);
    }
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload file"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setHover(true);
        }}
        onDragLeave={() => setHover(false)}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-bubble border border-dashed px-6 py-8 text-center transition-colors ${
          hover ? "border-blue-strong bg-selected-row" : "border-border-3 bg-panel hover:bg-cloud-grey"
        }`}
      >
        <Upload size={20} strokeWidth={1.7} className="text-text-muted" />
        <span className="text-[13px] text-charcoal">Click or drop a file here</span>
        {hint ? <span className="text-[12px] text-text-muted">{hint}</span> : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {file ? (
        <p className="mt-2 font-mono text-[12px] text-text-secondary">
          {file.name} · {(file.size / 1024).toFixed(1)} KB
        </p>
      ) : null}
    </div>
  );
}
