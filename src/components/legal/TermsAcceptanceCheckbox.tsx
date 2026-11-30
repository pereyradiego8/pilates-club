"use client";

import { useState } from "react";
import { X } from "lucide-react";

interface TermsAcceptanceCheckboxProps {
  versionNumber: number;
  title: string;
  contentMarkdown: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function TermsAcceptanceCheckbox({
  versionNumber,
  title,
  contentMarkdown,
  checked,
  onCheckedChange,
}: TermsAcceptanceCheckboxProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <div className="rounded-editorial border border-border bg-canvas/70 p-4">
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onCheckedChange(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-border accent-[#262523] cursor-pointer"
          />
          <span className="text-sm leading-relaxed text-ink">
            Leí y acepto los{" "}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setIsModalOpen(true);
              }}
              className="font-medium underline underline-offset-4 hover:text-ink-muted transition-colors"
            >
              Términos y Condiciones y las normas del estudio
            </button>{" "}
            <span className="text-xs text-ink-muted">(v{versionNumber})</span>, incluyendo la
            política de cancelación con 6 horas de anticipación sin devolución de dinero.
          </span>
        </label>
      </div>

      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-editorial bg-surface border border-border shadow-floating">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div>
                <h3 id="terms-modal-title" className="text-xl font-serif font-medium text-ink">
                  {title}
                </h3>
                <p className="text-xs text-ink-muted">Versión vigente v{versionNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar términos y condiciones"
                className="p-2 rounded-full hover:bg-canvas transition-colors"
              >
                <X className="h-5 w-5 text-ink" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-3 text-sm leading-relaxed text-ink whitespace-pre-line">
              {contentMarkdown}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-end px-6 py-4 border-t border-border bg-canvas/50">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="btn-secondary"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  onCheckedChange(true);
                  setIsModalOpen(false);
                }}
                className="btn-primary"
              >
                Aceptar normas y continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}