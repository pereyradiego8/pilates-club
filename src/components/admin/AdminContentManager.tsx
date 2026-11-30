"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import type {
  ContactFooterCmsContent,
  HeroCmsContent,
  ImportantInfoCmsContent,
} from "@/lib/fallback-data";
import {
  deleteFaqAction,
  deleteGalleryItemAction,
  deleteTestimonialAction,
  saveFaqAction,
  saveGalleryItemAction,
  saveTestimonialAction,
  upsertCmsSectionAction,
} from "@/server/actions/admin-cms";

export function AdminContentManager({
  hero,
  importantInfo,
  contactFooter,
  faqs,
  testimonials,
  gallery,
}: {
  hero: HeroCmsContent;
  importantInfo: ImportantInfoCmsContent;
  contactFooter: ContactFooterCmsContent;
  faqs: Array<{ id: string; question: string; answer: string; sortOrder: number }>;
  testimonials: Array<{ id: string; authorName: string; quote: string }>;
  gallery: Array<{ id: string; mediaType: string; mediaUrl: string; caption: string | null }>;
}) {
  const [isPending, startTransition] = useTransition();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Hero state
  const [slogan, setSlogan] = useState(hero.slogan);
  const [subtitle, setSubtitle] = useState(hero.subtitle);
  const [heroImageUrl, setHeroImageUrl] = useState(hero.heroImageUrl);
  const [heroVideoUrl, setHeroVideoUrl] = useState(hero.heroVideoUrl ?? "");

  // Información importante state
  const [infoTitle, setInfoTitle] = useState(importantInfo.title);
  const [infoItems, setInfoItems] = useState(importantInfo.items);

  // Contacto Footer
  const [address, setAddress] = useState(contactFooter.address);
  const [whatsappDisplay, setWhatsappDisplay] = useState(contactFooter.whatsappDisplay);
  const [email, setEmail] = useState(contactFooter.email);
  const [instagramHandle, setInstagramHandle] = useState(contactFooter.instagramHandle);

  // Nuevos ítems rápidos
  const [faqQ, setFaqQ] = useState("");
  const [faqA, setFaqA] = useState("");
  const [testAuthor, setTestAuthor] = useState("");
  const [testQuote, setTestQuote] = useState("");
  const [galType, setGalType] = useState<"IMAGE" | "VIDEO">("IMAGE");
  const [galUrl, setGalUrl] = useState("");
  const [galCaption, setGalCaption] = useState("");

  const notify = (msg: string) => setStatusMsg(msg);

  const handleSaveHero = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCmsSectionAction({
        sectionKey: "hero",
        content: {
          ...hero,
          slogan,
          subtitle,
          heroImageUrl,
          heroVideoUrl: heroVideoUrl.trim() || undefined,
        },
      });
      notify(res.ok ? "Hero actualizado correctamente." : res.error);
    });
  };

  const handleSaveImportantInfo = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCmsSectionAction({
        sectionKey: "important_info",
        content: {
          ...importantInfo,
          title: infoTitle,
          items: infoItems,
        },
      });
      notify(res.ok ? "Sección 'Información importante' guardada." : res.error);
    });
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const digits = whatsappDisplay.replace(/\D/g, "");
      const res = await upsertCmsSectionAction({
        sectionKey: "contact_footer",
        content: {
          ...contactFooter,
          address,
          whatsappDisplay,
          whatsappLink: `https://wa.me/${digits}`,
          email,
          instagramHandle,
        },
      });
      notify(res.ok ? "Datos de contacto actualizados." : res.error);
    });
  };

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <h1 className="text-3xl font-serif">CMS de Contenido Web</h1>
        <p className="text-sm text-ink-muted">
          Modificá textos del Home, reglas visibles del estudio, galería de fotos/videos, FAQs y testimonios.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {statusMsg}
        </div>
      )}

      {/* 1. HERO */}
      <form onSubmit={handleSaveHero} className="card-editorial p-6 space-y-4">
        <h2 className="text-2xl font-serif">1. Portada Principal (Hero)</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium uppercase text-ink-muted">Slogan principal</label>
            <input
              value={slogan}
              onChange={(e) => setSlogan(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium uppercase text-ink-muted">Bajada descriptiva</label>
            <textarea
              rows={2}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">URL Imagen de portada</label>
            <input
              value={heroImageUrl}
              onChange={(e) => setHeroImageUrl(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">URL Video MP4 (opcional)</label>
            <input
              value={heroVideoUrl}
              onChange={(e) => setHeroVideoUrl(e.target.value)}
              placeholder="https://.../estudio.mp4"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
        <button type="submit" disabled={isPending} className="btn-primary !min-h-[40px] text-xs">
          Guardar portada
        </button>
      </form>

      {/* 2. INFORMACIÓN IMPORTANTE */}
      <form onSubmit={handleSaveImportantInfo} className="card-editorial p-6 space-y-4">
        <h2 className="text-2xl font-serif">2. Sección Fija “Información Importante”</h2>
        <div className="space-y-1">
          <label className="text-xs font-medium uppercase text-ink-muted">Título de sección</label>
          <input
            value={infoTitle}
            onChange={(e) => setInfoTitle(e.target.value)}
            className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {infoItems.map((it, idx) => (
            <div key={idx} className="rounded-xl border border-border bg-canvas/40 p-4 space-y-2.5">
              <input
                value={it.heading}
                onChange={(e) => {
                  const copy = [...infoItems];
                  copy[idx] = { ...copy[idx], heading: e.target.value };
                  setInfoItems(copy);
                }}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold"
              />
              <textarea
                rows={5}
                value={it.body}
                onChange={(e) => {
                  const copy = [...infoItems];
                  copy[idx] = { ...copy[idx], body: e.target.value };
                  setInfoItems(copy);
                }}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs leading-relaxed"
              />
            </div>
          ))}
        </div>
        <button type="submit" disabled={isPending} className="btn-primary !min-h-[40px] text-xs">
          Guardar Información Importante
        </button>
      </form>

      {/* 3. CONTACTO Y FOOTER */}
      <form onSubmit={handleSaveContact} className="card-editorial p-6 space-y-4">
        <h2 className="text-2xl font-serif">3. Contacto & Pie de Página</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">Dirección</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">WhatsApp visible</label>
            <input
              value={whatsappDisplay}
              onChange={(e) => setWhatsappDisplay(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">Email</label>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase text-ink-muted">Instagram</label>
            <input
              value={instagramHandle}
              onChange={(e) => setInstagramHandle(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
        <button type="submit" disabled={isPending} className="btn-primary !min-h-[40px] text-xs">
          Guardar contacto
        </button>
      </form>

      {/* 4. GALERÍA MULTIMEDIA */}
      <div className="card-editorial p-6 space-y-5">
        <h2 className="text-2xl font-serif">4. Galería del Estudio (Fotos y Videos)</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          {gallery.map((g) => (
            <div key={g.id} className="rounded-xl border border-border overflow-hidden bg-canvas">
              <div className="h-28 bg-canvas">
                {g.mediaType === "VIDEO" ? (
                  <video src={g.mediaUrl} className="h-full w-full object-cover" muted />
                ) : (
                  <img src={g.mediaUrl} alt={g.caption ?? ""} className="h-full w-full object-cover" />
                )}
              </div>
              <div className="p-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-ink-muted truncate">{g.caption || g.mediaType}</span>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await deleteGalleryItemAction(g.id);
                      notify(res.ok ? "Elemento eliminado de galería." : res.error);
                    })
                  }
                  className="text-status-soldout p-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveGalleryItemAction({
                mediaType: galType,
                mediaUrl: galUrl,
                caption: galCaption,
                sortOrder: gallery.length + 1,
              });
              if (res.ok) {
                setGalUrl("");
                setGalCaption("");
              }
              notify(res.ok ? "Multimedia agregada a la galería." : res.error);
            });
          }}
          className="grid gap-3 sm:grid-cols-4 pt-3 border-t border-border"
        >
          <select
            value={galType}
            onChange={(e) => setGalType(e.target.value as "IMAGE" | "VIDEO")}
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          >
            <option value="IMAGE">Foto (IMAGE)</option>
            <option value="VIDEO">Video MP4 (VIDEO)</option>
          </select>
          <input
            required
            value={galUrl}
            onChange={(e) => setGalUrl(e.target.value)}
            placeholder="URL pública de foto o video"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-2"
          />
          <input
            value={galCaption}
            onChange={(e) => setGalCaption(e.target.value)}
            placeholder="Epígrafe opcional"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <button type="submit" disabled={isPending} className="btn-secondary !min-h-[38px] text-xs">
            Agregar a galería
          </button>
        </form>
      </div>

      {/* 5. FAQS Y TESTIMONIOS */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-editorial p-6 space-y-4">
          <h2 className="text-2xl font-serif">5. Preguntas Frecuentes</h2>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {faqs.map((f) => (
              <div key={f.id} className="rounded-xl border border-border p-3 flex justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-ink">{f.question}</p>
                  <p className="text-xs text-ink-muted line-clamp-2 mt-0.5">{f.answer}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await deleteFaqAction(f.id);
                      notify(res.ok ? "Pregunta eliminada." : res.error);
                    })
                  }
                  className="text-status-soldout shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await saveFaqAction({
                  question: faqQ,
                  answer: faqA,
                  sortOrder: faqs.length + 1,
                  isVisible: true,
                });
                if (res.ok) {
                  setFaqQ("");
                  setFaqA("");
                }
                notify(res.ok ? "Pregunta frecuente agregada." : res.error);
              });
            }}
            className="space-y-2.5 pt-3 border-t border-border"
          >
            <input
              required
              value={faqQ}
              onChange={(e) => setFaqQ(e.target.value)}
              placeholder="Nueva pregunta frecuente"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={2}
              value={faqA}
              onChange={(e) => setFaqA(e.target.value)}
              placeholder="Respuesta clara en voseo"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <button type="submit" disabled={isPending} className="btn-secondary !min-h-[38px] text-xs">
              Agregar pregunta
            </button>
          </form>
        </div>

        <div className="card-editorial p-6 space-y-4">
          <h2 className="text-2xl font-serif">6. Testimonios</h2>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {testimonials.map((t) => (
              <div key={t.id} className="rounded-xl border border-border p-3 flex justify-between gap-3">
                <div>
                  <p className="text-xs italic text-ink">“{t.quote}”</p>
                  <p className="text-[11px] text-ink-muted mt-1">— {t.authorName}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await deleteTestimonialAction(t.id);
                      notify(res.ok ? "Testimonio eliminado." : res.error);
                    })
                  }
                  className="text-status-soldout shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await saveTestimonialAction({
                  authorName: testAuthor,
                  quote: testQuote,
                  sortOrder: testimonials.length + 1,
                });
                if (res.ok) {
                  setTestAuthor("");
                  setTestQuote("");
                }
                notify(res.ok ? "Testimonio publicado." : res.error);
              });
            }}
            className="space-y-2.5 pt-3 border-t border-border"
          >
            <input
              required
              value={testAuthor}
              onChange={(e) => setTestAuthor(e.target.value)}
              placeholder="Nombre (ej. Sofía G.)"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={2}
              value={testQuote}
              onChange={(e) => setTestQuote(e.target.value)}
              placeholder="Comentario de la alumna"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <button type="submit" disabled={isPending} className="btn-secondary !min-h-[38px] text-xs">
              Publicar testimonio
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}