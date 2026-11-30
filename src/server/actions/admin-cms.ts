"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { cmsSections, faqs, galleryItems, testimonials } from "@/db/schema";
import { requireAdminOrStaff } from "./admin-guard";

const cmsPayloadSchema = z.object({
  sectionKey: z.enum(["hero", "about", "important_info", "contact_footer"]),
  content: z.record(z.unknown()),
});

export async function upsertCmsSectionAction(rawInput: unknown) {
  try {
    const admin = await requireAdminOrStaff();
    const parsed = cmsPayloadSchema.parse(rawInput);

    await db
      .insert(cmsSections)
      .values({
        sectionKey: parsed.sectionKey,
        content: parsed.content,
        updatedBy: admin.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: cmsSections.sectionKey,
        set: {
          content: parsed.content,
          updatedBy: admin.id,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al guardar la sección.",
    };
  }
}

const faqSchema = z.object({
  id: z.string().uuid().optional(),
  question: z.string().trim().min(5, "Ingresá la pregunta."),
  answer: z.string().trim().min(10, "Ingresá la respuesta."),
  sortOrder: z.coerce.number().int().default(0),
  isVisible: z.boolean().default(true),
});

export async function saveFaqAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = faqSchema.parse(rawInput);

    if (data.id) {
      await db
        .update(faqs)
        .set({
          question: data.question,
          answer: data.answer,
          sortOrder: data.sortOrder,
          isVisible: data.isVisible,
        })
        .where(eq(faqs.id, data.id));
    } else {
      await db.insert(faqs).values({
        question: data.question,
        answer: data.answer,
        sortOrder: data.sortOrder,
        isVisible: data.isVisible,
      });
    }

    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar la pregunta frecuente.",
    };
  }
}

export async function deleteFaqAction(id: string) {
  try {
    await requireAdminOrStaff();
    await db.delete(faqs).where(eq(faqs.id, id));
    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo eliminar.",
    };
  }
}

const testimonialSchema = z.object({
  id: z.string().uuid().optional(),
  authorName: z.string().trim().min(2, "Ingresá el nombre de la alumna."),
  quote: z.string().trim().min(10, "Ingresá el testimonio."),
  sortOrder: z.coerce.number().int().default(0),
});

export async function saveTestimonialAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = testimonialSchema.parse(rawInput);

    if (data.id) {
      await db
        .update(testimonials)
        .set({
          authorName: data.authorName,
          quote: data.quote,
          sortOrder: data.sortOrder,
        })
        .where(eq(testimonials.id, data.id));
    } else {
      await db.insert(testimonials).values({
        authorName: data.authorName,
        quote: data.quote,
        rating: 5,
        sortOrder: data.sortOrder,
        isVisible: true,
      });
    }

    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar el testimonio.",
    };
  }
}

export async function deleteTestimonialAction(id: string) {
  try {
    await requireAdminOrStaff();
    await db.delete(testimonials).where(eq(testimonials.id, id));
    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo eliminar.",
    };
  }
}

const gallerySchema = z.object({
  mediaType: z.enum(["IMAGE", "VIDEO"]),
  mediaUrl: z.string().url("Ingresá una URL válida de imagen o video."),
  caption: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().default(0),
});

export async function saveGalleryItemAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = gallerySchema.parse(rawInput);

    await db.insert(galleryItems).values({
      mediaType: data.mediaType,
      mediaUrl: data.mediaUrl,
      caption: data.caption || null,
      sortOrder: data.sortOrder,
      isVisible: true,
    });

    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo agregar el archivo a la galería.",
    };
  }
}

export async function deleteGalleryItemAction(id: string) {
  try {
    await requireAdminOrStaff();
    await db.delete(galleryItems).where(eq(galleryItems.id, id));
    revalidatePath("/");
    revalidatePath("/admin/contenido");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo eliminar el ítem de galería.",
    };
  }
}