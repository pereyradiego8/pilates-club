"use client";

import { useId, useRef } from "react";
import { keepDialogFocus } from "@/lib/dialog-focus";

interface TermsAcceptanceCheckboxProps {
  versionNumber: number;
  title: string;
  contentMarkdown: string;
  checked: boolean;
  staffAttestation?: boolean;
  purpose?: "la compra" | "la reserva";
  onCheckedChange: (checked: boolean) => void;
}

export function TermsAcceptanceCheckbox({
  versionNumber,
  title,
  contentMarkdown,
  checked,
  staffAttestation,
  purpose,
  onCheckedChange,
}: TermsAcceptanceCheckboxProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  if (!versionNumber)
    return (
      <p role="status" className="text-sm">
        {contentMarkdown}
      </p>
    );

  return (
    <div className="rounded-editorial border border-border bg-canvas/70 p-3">
      <label className="flex min-h-11 items-center gap-3 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[#262523]"
        />
        {staffAttestation
          ? "Confirmo que la alumna aceptó los Términos y Condiciones vigentes para este turno."
          : `Leí y acepto los Términos y Condiciones${purpose ? ` de ${purpose}` : ""}.`}
      </label>
      <button
        ref={opener}
        type="button"
        aria-label={`Leer términos${purpose ? ` de ${purpose}` : ""} (v${versionNumber})`}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          heading.current?.focus();
        }}
        className="ml-8 inline-flex min-h-11 min-w-11 items-center rounded px-1 text-xs underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
      >
        Leer términos (v{versionNumber})
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onKeyDown={keepDialogFocus}
        onClose={() => opener.current?.focus({ preventScroll: true })}
        onCancel={(event) => event.stopPropagation()}
        className="m-auto max-h-[85dvh] w-[min(92vw,40rem)] overflow-hidden rounded-editorial border border-border bg-surface p-0 backdrop:bg-black/50"
      >
        <div className="flex max-h-[85dvh] flex-col">
          <h3 ref={heading} id={titleId} tabIndex={-1} className="px-5 pt-5 font-serif text-xl">
            {title} · v{versionNumber}
          </h3>
          <div className="min-h-0 overflow-y-auto overscroll-contain whitespace-pre-line px-5 py-4 text-sm leading-relaxed">
            {contentMarkdown}
          </div>
          <div className="border-t border-border p-4">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Volver
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
