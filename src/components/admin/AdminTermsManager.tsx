"use client";

import { useState, useTransition } from "react";
import { publishTermsVersionFromAdminAction } from "@/server/actions/terms";

export function AdminTermsManager({
  currentVersionNumber,
  currentTitle,
  currentContent,
  history,
}: {
  currentVersionNumber: number;
  currentTitle: string;
  currentContent: string;
  history: Array<{
    id: string;
    versionNumber: number;
    title: string;
    contentSha256: string;
    isCurrent: boolean;
  }>;
}) {
  const [title, setTitle] = useState(currentTitle);
  const [content, setContent] = useState(currentContent);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-3xl font-serif">Términos y Condiciones Versionados</h1>
        <p className="text-sm text-ink-muted">
          Versión activa actual: <strong>v{currentVersionNumber}</strong>. Al guardar cambios se publica automáticamente <strong>v{currentVersionNumber + 1}</strong> con huella SHA-256 para respaldar compras y reservas.
        </p>
      </div>

      {feedback && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {feedback}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await publishTermsVersionFromAdminAction({
              title,
              contentMarkdown: content,
            });
            if (!res.ok) {
              setFeedback(res.error);
              return;
            }
            setFeedback(
              res.unchanged
                ? `Sin cambios en el texto: se mantiene vigente v${res.version.versionNumber}.`
                : `Nueva versión publicada con éxito: v${res.version.versionNumber}.`
            );
          });
        }}
        className="card-editorial p-6 space-y-4"
      >
        <div className="space-y-1">
          <label className="text-xs font-medium uppercase text-ink-muted">Título legal</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium uppercase text-ink-muted">
            Texto completo (Cancelaciones, Vencimientos, Débito Anticipado y Normas)
          </label>
          <textarea
            required
            rows={16}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-xl border border-border bg-canvas/50 px-4 py-3 text-sm leading-relaxed font-sans"
          />
        </div>

        <button type="submit" disabled={isPending} className="btn-primary">
          {isPending
            ? "Publicando nueva versión..."
            : `Guardar y publicar versión v${currentVersionNumber + 1}`}
        </button>
      </form>

      {history.length > 0 && (
        <div className="card-editorial p-6 space-y-3">
          <h2 className="text-xl font-serif">Historial de versiones auditables</h2>
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-border px-4 py-2.5 flex items-center justify-between text-xs"
              >
                <span>
                  <strong>v{h.versionNumber}</strong> · {h.title}
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  SHA-256: {h.contentSha256.slice(0, 16)}...
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}