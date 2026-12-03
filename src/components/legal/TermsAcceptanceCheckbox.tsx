"use client";

import { useId, useRef } from "react";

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
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="ml-8 text-xs underline underline-offset-2"
      >
        Leer términos (v{versionNumber})
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(92vw,40rem)] max-h-[85dvh] rounded-editorial border border-border p-5 backdrop:bg-black/50"
      >
        <h3 id={titleId} className="font-serif text-xl">
          {title} · v{versionNumber}
        </h3>
        <div className="my-4 whitespace-pre-line text-sm leading-relaxed">
          {contentMarkdown}
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => dialog.current?.close()}
        >
          Volver
        </button>
      </dialog>
    </div>
  );
}
