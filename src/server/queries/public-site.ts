import { asc, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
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
  scheduleExceptions,
  termsVersions,
  testimonials,
  weeklySchedules,
} from "@/db/schema";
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
  type AboutCmsContent,
  type ContactFooterCmsContent,
  type HeroCmsContent,
  type ImportantInfoCmsContent,
} from "@/lib/fallback-data";
import { getDemoState } from "@/server/demo/local-demo-store";

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return Boolean(
    url && !url.includes("xxxx.supabase.co") && !url.includes("postgres.xxxx")
  );
}

export async function getPublicSiteData() {
  if (!isDatabaseConfigured()) {
    return {
      isLiveDb: false,
      hero: DEFAULT_HERO_CONTENT,
      about: DEFAULT_ABOUT_CONTENT,
      importantInfo: DEFAULT_IMPORTANT_INFO_CONTENT,
      contactFooter: DEFAULT_CONTACT_FOOTER_CONTENT,
      disciplines: FALLBACK_DISCIPLINES,
      coaches: FALLBACK_COACHES,
      packs: FALLBACK_PACK_PLANS,
      events: FALLBACK_EVENTS,
      gallery: FALLBACK_GALLERY,
      testimonials: FALLBACK_TESTIMONIALS,
      faqs: FALLBACK_FAQS,
      terms: {
        versionNumber: 1,
        title: "Términos y Condiciones y Normas de Pilates Club ®",
        contentMarkdown: INITIAL_TERMS_MARKDOWN,
        publishedAt: new Date(),
      },
    };
  }

  try {
    const [
      cmsRows,
      disciplineRows,
      coachRows,
      packRows,
      eventRows,
      galleryRows,
      testimonialRows,
      faqRows,
      currentTermsRows,
    ] = await Promise.all([
      db.select().from(cmsSections),
      db
        .select()
        .from(disciplines)
        .where(eq(disciplines.isActive, true))
        .orderBy(asc(disciplines.sortOrder), asc(disciplines.name)),
      db
        .select()
        .from(coaches)
        .where(eq(coaches.isActive, true))
        .orderBy(asc(coaches.sortOrder), asc(coaches.name)),
      db
        .select()
        .from(packPlans)
        .where(eq(packPlans.isActive, true))
        .orderBy(asc(packPlans.sessionsCount)),
      db
        .select({
          id: events.id,
          slug: events.slug,
          title: events.title,
          eventType: events.eventType,
          description: events.description,
          startsAt: events.startsAt,
          endsAt: events.endsAt,
          priceArs: events.priceArs,
          capacityTotal: events.capacityTotal,
          seatsSold: events.seatsSold,
          coverImageUrl: events.coverImageUrl,
          isPublished: events.isPublished,
          coachId: events.coachId,
        })
        .from(events)
        .where(eq(events.isPublished, true))
        .orderBy(asc(events.startsAt)),
      db
        .select()
        .from(galleryItems)
        .where(eq(galleryItems.isVisible, true))
        .orderBy(asc(galleryItems.sortOrder)),
      db
        .select()
        .from(testimonials)
        .where(eq(testimonials.isVisible, true))
        .orderBy(asc(testimonials.sortOrder)),
      db
        .select()
        .from(faqs)
        .where(eq(faqs.isVisible, true))
        .orderBy(asc(faqs.sortOrder)),
      db
        .select()
        .from(termsVersions)
        .where(eq(termsVersions.isCurrent, true))
        .limit(1),
    ]);

    const cmsMap = new Map(cmsRows.map((r) => [r.sectionKey, r.content]));
    const coachNameById = new Map(coachRows.map((c) => [c.id, c.name]));

    const hero = {
      ...DEFAULT_HERO_CONTENT,
      ...((cmsMap.get("hero") as Partial<HeroCmsContent>) ?? {}),
    };
    const about = {
      ...DEFAULT_ABOUT_CONTENT,
      ...((cmsMap.get("about") as Partial<AboutCmsContent>) ?? {}),
    };
    const importantInfo = {
      ...DEFAULT_IMPORTANT_INFO_CONTENT,
      ...((cmsMap.get("important_info") as Partial<ImportantInfoCmsContent>) ?? {}),
    };
    const contactFooter = {
      ...DEFAULT_CONTACT_FOOTER_CONTENT,
      ...((cmsMap.get("contact_footer") as Partial<ContactFooterCmsContent>) ?? {}),
    };

    const mappedEvents = eventRows.map((ev) => ({
      ...ev,
      coachName: ev.coachId
        ? coachNameById.get(ev.coachId) ?? "Equipo Pilates Club ®"
        : "Equipo Pilates Club ®",
    }));

    return {
      isLiveDb: true,
      hero,
      about,
      importantInfo,
      contactFooter,
      disciplines:
        disciplineRows.length > 0 ? disciplineRows : FALLBACK_DISCIPLINES,
      coaches: coachRows.length > 0 ? coachRows : FALLBACK_COACHES,
      packs: packRows.length > 0 ? packRows : FALLBACK_PACK_PLANS,
      events: mappedEvents.length > 0 ? mappedEvents : FALLBACK_EVENTS,
      gallery: galleryRows.length > 0 ? galleryRows : FALLBACK_GALLERY,
      testimonials:
        testimonialRows.length > 0 ? testimonialRows : FALLBACK_TESTIMONIALS,
      faqs: faqRows.length > 0 ? faqRows : FALLBACK_FAQS,
      terms: currentTermsRows[0] ?? {
        versionNumber: 1,
        title: "Términos y Condiciones y Normas de Pilates Club ®",
        contentMarkdown: INITIAL_TERMS_MARKDOWN,
        publishedAt: new Date(),
      },
    };
  } catch (err) {
    console.warn("Fallback activado en getPublicSiteData:", err);
    return {
      isLiveDb: false,
      hero: DEFAULT_HERO_CONTENT,
      about: DEFAULT_ABOUT_CONTENT,
      importantInfo: DEFAULT_IMPORTANT_INFO_CONTENT,
      contactFooter: DEFAULT_CONTACT_FOOTER_CONTENT,
      disciplines: FALLBACK_DISCIPLINES,
      coaches: FALLBACK_COACHES,
      packs: FALLBACK_PACK_PLANS,
      events: FALLBACK_EVENTS,
      gallery: FALLBACK_GALLERY,
      testimonials: FALLBACK_TESTIMONIALS,
      faqs: FALLBACK_FAQS,
      terms: {
        versionNumber: 1,
        title: "Términos y Condiciones y Normas de Pilates Club ®",
        contentMarkdown: INITIAL_TERMS_MARKDOWN,
        publishedAt: new Date(),
      },
    };
  }
}

export async function getAdminWorkspaceData() {
  const publicData = await getPublicSiteData();

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    return {
      ...publicData,
      allDisciplines: FALLBACK_DISCIPLINES,
      allCoaches: FALLBACK_COACHES,
      allPacks: FALLBACK_PACK_PLANS,
      allEvents: FALLBACK_EVENTS,
      allAddons: demo.addons,
      allCoupons: demo.coupons,
      weeklySchedules: [],
      scheduleExceptions: [],
      termsHistory: [
        {
          id: "terms-v1",
          versionNumber: 1,
          title: publicData.terms.title,
          contentMarkdown: publicData.terms.contentMarkdown,
          contentSha256: "preview-sha256-local",
          isCurrent: true,
          publishedAt: new Date(),
        },
      ],
    };
  }

  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const [
      allDisciplines,
      allCoaches,
      allPacks,
      allEvents,
      allAddons,
      allCoupons,
      schedules,
      exceptions,
      termsHistory,
    ] = await Promise.all([
      db.select().from(disciplines).orderBy(asc(disciplines.sortOrder)),
      db.select().from(coaches).orderBy(asc(coaches.sortOrder)),
      db.select().from(packPlans).orderBy(asc(packPlans.sessionsCount)),
      db.select().from(events).orderBy(desc(events.startsAt)),
      db
        .select()
        .from(checkoutAddons)
        .orderBy(asc(checkoutAddons.sortOrder), desc(checkoutAddons.createdAt)),
      db
        .select()
        .from(discountCoupons)
        .orderBy(desc(discountCoupons.createdAt)),
      db
        .select()
        .from(weeklySchedules)
        .orderBy(asc(weeklySchedules.dayOfWeek), asc(weeklySchedules.startTime)),
      db
        .select()
        .from(scheduleExceptions)
        .where(gte(scheduleExceptions.exceptionDate, todayStr))
        .orderBy(asc(scheduleExceptions.exceptionDate)),
      db
        .select()
        .from(termsVersions)
        .orderBy(desc(termsVersions.versionNumber)),
    ]);

    const coachMap = new Map(allCoaches.map((c) => [c.id, c.name]));

    return {
      ...publicData,
      allDisciplines,
      allCoaches,
      allPacks,
      allEvents: allEvents.map((ev) => ({
        ...ev,
        coachName: ev.coachId
          ? coachMap.get(ev.coachId) ?? "Sin asignar"
          : "Equipo Pilates Club ®",
      })),
      allAddons:
        allAddons.length > 0 ? allAddons : FALLBACK_CHECKOUT_ADDONS,
      allCoupons: allCoupons.length > 0 ? allCoupons : FALLBACK_COUPONS,
      weeklySchedules: schedules,
      scheduleExceptions: exceptions,
      termsHistory,
    };
  } catch {
    return {
      ...publicData,
      allDisciplines: FALLBACK_DISCIPLINES,
      allCoaches: FALLBACK_COACHES,
      allPacks: FALLBACK_PACK_PLANS,
      allEvents: FALLBACK_EVENTS,
      allAddons: FALLBACK_CHECKOUT_ADDONS,
      allCoupons: FALLBACK_COUPONS,
      weeklySchedules: [],
      scheduleExceptions: [],
      termsHistory: [],
    };
  }
}