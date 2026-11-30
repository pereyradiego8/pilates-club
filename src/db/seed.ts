import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { createHash } from "crypto";
import { db } from "./index";
import {
  checkoutAddons,
  cmsSections,
  coaches,
  disciplines,
  discountCoupons,
  events,
  faqs,
  galleryItems,
  packPlans,
  termsVersions,
  testimonials,
  weeklySchedules,
} from "./schema";
import {
  DEFAULT_ABOUT_CONTENT,
  DEFAULT_CONTACT_FOOTER_CONTENT,
  DEFAULT_HERO_CONTENT,
  DEFAULT_IMPORTANT_INFO_CONTENT,
  FALLBACK_CHECKOUT_ADDONS,
  FALLBACK_COACHES,
  FALLBACK_COUPONS,
  FALLBACK_DISCIPLINES,
  FALLBACK_EVENTS,
  FALLBACK_FAQS,
  FALLBACK_GALLERY,
  FALLBACK_PACK_PLANS,
  FALLBACK_TESTIMONIALS,
  INITIAL_TERMS_MARKDOWN,
} from "@/lib/fallback-data";

async function seed() {
  console.log("Iniciando carga integral de Pilates Club ® (Módulos 1 a 4)...");

  const insertedDisciplines = await db
    .insert(disciplines)
    .values(FALLBACK_DISCIPLINES.map(({ id: _id, ...rest }) => rest))
    .onConflictDoNothing()
    .returning();

  const insertedCoaches = await db
    .insert(coaches)
    .values(FALLBACK_COACHES.map(({ id: _id, ...rest }) => rest))
    .onConflictDoNothing()
    .returning();

  const existingPacks = await db.select().from(packPlans);
  if (existingPacks.length === 0) {
    await db
      .insert(packPlans)
      .values(FALLBACK_PACK_PLANS.map(({ id: _id, ...rest }) => rest));
  }

  const existingAddons = await db.select().from(checkoutAddons);
  if (existingAddons.length === 0) {
    await db
      .insert(checkoutAddons)
      .values(FALLBACK_CHECKOUT_ADDONS.map(({ id: _id, ...rest }) => rest));
  }

  await db
    .insert(discountCoupons)
    .values(FALLBACK_COUPONS.map(({ id: _id, ...rest }) => rest))
    .onConflictDoNothing();

  const sha256 = createHash("sha256")
    .update(INITIAL_TERMS_MARKDOWN, "utf8")
    .digest("hex");
  await db
    .insert(termsVersions)
    .values({
      versionNumber: 1,
      title: "Términos y Condiciones y Normas de Pilates Club ®",
      contentMarkdown: INITIAL_TERMS_MARKDOWN,
      contentSha256: sha256,
      isCurrent: true,
    })
    .onConflictDoNothing();

  await db
    .insert(cmsSections)
    .values([
      { sectionKey: "hero", content: DEFAULT_HERO_CONTENT },
      { sectionKey: "about", content: DEFAULT_ABOUT_CONTENT },
      { sectionKey: "important_info", content: DEFAULT_IMPORTANT_INFO_CONTENT },
      { sectionKey: "contact_footer", content: DEFAULT_CONTACT_FOOTER_CONTENT },
    ])
    .onConflictDoNothing();

  await db
    .insert(events)
    .values(
      FALLBACK_EVENTS.map(({ id: _id, coachName: _cn, ...ev }) => ({
        ...ev,
        coachId: insertedCoaches[0]?.id ?? null,
      }))
    )
    .onConflictDoNothing();

  const existingFaqs = await db.select().from(faqs);
  if (existingFaqs.length === 0) {
    await db
      .insert(faqs)
      .values(FALLBACK_FAQS.map(({ id: _id, ...f }) => f));
  }

  const existingTestimonials = await db.select().from(testimonials);
  if (existingTestimonials.length === 0) {
    await db
      .insert(testimonials)
      .values(
        FALLBACK_TESTIMONIALS.map(({ id: _id, ...t }) => ({
          ...t,
          rating: 5,
          isVisible: true,
        }))
      );
  }

  const existingGallery = await db.select().from(galleryItems);
  if (existingGallery.length === 0) {
    await db
      .insert(galleryItems)
      .values(FALLBACK_GALLERY.map(({ id: _id, ...g }) => g));
  }

  if (insertedDisciplines.length > 0 && insertedCoaches.length > 0) {
    const sampleSlots = [1, 2, 3, 4, 5].flatMap((day, idx) => [
      {
        dayOfWeek: day,
        startTime: "09:00:00",
        durationMinutes: 60,
        disciplineId: insertedDisciplines[idx % insertedDisciplines.length].id,
        coachId: insertedCoaches[idx % insertedCoaches.length].id,
        capacity: 8,
        allowsFixedSlot: true,
        isActive: true,
      },
      {
        dayOfWeek: day,
        startTime: "18:00:00",
        durationMinutes: 60,
        disciplineId:
          insertedDisciplines[(idx + 1) % insertedDisciplines.length].id,
        coachId: insertedCoaches[(idx + 1) % insertedCoaches.length].id,
        capacity: 8,
        allowsFixedSlot: true,
        isActive: true,
      },
    ]);
    await db.insert(weeklySchedules).values(sampleSlots);
  }

  console.log("Carga integral de Módulos 1 a 4 completada con éxito.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Error en seed:", err);
  process.exit(1);
});