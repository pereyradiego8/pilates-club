export interface HeroCmsContent {
  eyebrow: string;
  brandName: string;
  slogan: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
  heroImageUrl: string;
  heroVideoUrl?: string;
}

export interface AboutCmsContent {
  eyebrow: string;
  title: string;
  lead: string;
  body: string;
  pillars: Array<{ title: string; description: string }>;
  imageUrl: string;
}

export interface ImportantInfoCmsContent {
  title: string;
  subtitle: string;
  items: Array<{ heading: string; body: string; highlight?: string }>;
}

export interface ContactFooterCmsContent {
  address: string;
  neighborhood: string;
  googleMapsUrl: string;
  openingHours: string[];
  whatsappDisplay: string;
  whatsappLink: string;
  email: string;
  instagramHandle: string;
  instagramUrl: string;
}

export const DEFAULT_HERO_CONTENT: HeroCmsContent = {
  eyebrow: "Estudio Boutique en Recoleta · Av. Santa Fe 3138",
  brandName: "Pilates Club ®",
  slogan: "Tu lugar para entrenar, moverte y conectarte",
  subtitle:
    "Clases de Reformer en grupos reducidos con luz natural, equipamiento de precisión y el acompañamiento cercano de tu Coach en cada movimiento.",
  primaryCta: "Reservar clase",
  secondaryCta: "Ver precios",
  heroImageUrl:
    "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1920&q=85",
};

export const DEFAULT_ABOUT_CONTENT: AboutCmsContent = {
  eyebrow: "El Estudio & Nuestro Método",
  title: "Movimiento consciente diseñado para sostenerse en el tiempo.",
  lead:
    "En pleno corazón de Recoleta creamos una pausa luminosa y serena donde la técnica clásica del Reformer dialoga con el entrenamiento contemporáneo.",
  body:
    "Trabajamos con cupos estrictamente limitados por cantidad de camas para que tu Coach pueda cuidar tu alineación, adaptar cargas a tu nivel y proponerte desafíos reales en cada sesión.",
  imageUrl:
    "https://images.unsplash.com/photo-1599901860904-17e6ed7083a0?auto=format&fit=crop&w=1400&q=85",
  pillars: [
    {
      title: "Grupos reducidos por cama",
      description:
        "Cada alumna entrena en su propio reformer con seguimiento personalizado durante los 60 minutos.",
    },
    {
      title: "Elegí tu Coach o tu disciplina",
      description:
        "Armá tu semana combinando estilos más técnicos, dinámicos o de tonificación focalizada.",
    },
    {
      title: "Gestión 100% autónoma",
      description:
        "Reservá varios turnos de corrido, reprogramá con 6 horas de anticipación o asegurá tu horario fijo.",
    },
  ],
};

export const DEFAULT_IMPORTANT_INFO_CONTENT: ImportantInfoCmsContent = {
  title: "Información importante del estudio",
  subtitle:
    "Reglas claras pensadas para cuidar tu lugar, el tiempo de cada Coach y la disponibilidad de camas para toda la comunidad.",
  items: [
    {
      heading: "Política de cancelación: regla de 6 horas",
      highlight: "Sin devolución de dinero",
      body: "En ningún caso se realizan reintegros monetarios. Si cancelás tu turno con al menos 6 horas de anticipación (hora Buenos Aires), no perdés la clase: la sesión vuelve automáticamente a quedar a favor en tu pack para que la reprogrames. Con menos de 6 horas, la sesión se computa como tomada.",
    },
    {
      heading: "Vigencia y activación de tus packs",
      highlight: "30 días corridos",
      body: "La sesión individual tiene una validez de 30 días desde la fecha de compra. Los packs de 4, 6, 8, 10, 12 y 16 sesiones tienen una validez de 30 días contados recién a partir de tu primera clase reservada.",
    },
    {
      heading: "Horarios fijos con débito automático anticipado",
      highlight: "Pre-facturación 8 a 10 días antes",
      body: "La única modalidad para conservar un horario fijo semanal es mediante débito automático. El cobro del nuevo mes se procesa entre 8 y 10 días antes de que finalice tu ciclo vigente: contás con esa ventana previa para darte de baja sin cargos futuros. Si el pago es rechazado al cierre del ciclo, el cupo fijo se libera automáticamente.",
    },
  ],
};

export const DEFAULT_CONTACT_FOOTER_CONTENT: ContactFooterCmsContent = {
  address: "Av. Santa Fe 3138, Recoleta, CABA, Argentina",
  neighborhood: "Recoleta, Buenos Aires",
  googleMapsUrl:
    "https://www.google.com/maps/search/?api=1&query=Av.+Santa+Fe+3138,+Recoleta,+Buenos+Aires",
  openingHours: [
    "Lunes a Viernes: 07:30 a 21:00 hs",
    "Sábados: 09:00 a 14:00 hs",
  ],
  whatsappDisplay: "+54 9 11 4181-1763",
  whatsappLink: "https://wa.me/5491141811763",
  email: "pilatesclubb@gmail.com",
  instagramHandle: "@pilatessclub",
  instagramUrl: "https://www.instagram.com/pilatessclub",
};

export const INITIAL_TERMS_MARKDOWN = `1. POLÍTICA DE CANCELACIÓN Y REPROGRAMACIÓN (REGLA DE 6 HORAS)
• En ningún caso se realizan reintegros ni devoluciones de dinero.
• Podés cancelar tu reserva hasta 6 (seis) horas antes del inicio de la clase (huso horario de Buenos Aires). En ese caso no perdés la sesión: queda acreditada automáticamente en tu pack vigente para que vuelvas a agendarla.
• Si cancelás con menos de 6 horas de anticipación o no asistís a la clase, la sesión se computa como tomada y se descuenta automáticamente de tu pack sin excepción.

2. VIGENCIA DE PACKS Y SESIONES SUELTAS
• Clase suelta (1 sesión): válida por 30 días corridos desde la fecha de compra.
• Packs de 4, 6, 8, 10, 12 y 16 sesiones: válidos por 30 días corridos contados a partir de tu primera clase reservada. Las sesiones no utilizadas antes del vencimiento caducan automáticamente y no son acumulables ni transferibles.

3. HORARIOS FIJOS Y DÉBITO AUTOMÁTICO ANTICIPADO
• La reserva de horario fijo semanal requiere adhesión obligatoria a débito automático mensual.
• El cobro de renovación de cada ciclo se procesa entre 8 y 10 días antes del vencimiento de tu ciclo vigente. Contás con esa ventana previa al cobro para solicitar la baja desde tu cuenta sin cargos futuros.
• Si el débito resulta rechazado y no se regulariza antes del último día de tu ciclo pago, el sistema libera automáticamente tu cupo fijo para el ciclo siguiente.

4. NORMAS DE CONVIVENCIA EN EL ESTUDIO
• Te pedimos ingresar puntual y utilizar medias antideslizantes durante toda la práctica junto a tu Coach.`;

export const FALLBACK_DISCIPLINES = [
  {
    id: "disc-reformer",
    slug: "pilates-reformer",
    name: "Pilates Reformer",
    shortDescription: "Fuerza consciente, alineación postural y control integral en reformer.",
    fullDescription:
      "Nuestra práctica esencial en cama reformer. Trabajamos movilidad de columna, control del centro (powerhouse), respiración coordinada y fuerza equilibrada en todo el cuerpo con progresiones adaptadas por tu Coach según tu experiencia.",
    intensityLevel: "Todos los niveles",
    durationMinutes: 60,
    defaultCapacity: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1000&q=80",
    isActive: true,
    sortOrder: 1,
  },
  {
    id: "disc-flow",
    slug: "reformer-flow",
    name: "Reformer Flow",
    shortDescription: "Transiciones fluidas, ritmo continuo y conexión mente-cuerpo.",
    fullDescription:
      "Secuencias dinámicas encadenadas donde cada ejercicio prepara el siguiente sin pausas largas. Ideal si buscás elevar pulsaciones suavemente, ganar coordinación y sentir una práctica rítmica y envolvente guiada por tu Coach.",
    intensityLevel: "Intermedio",
    durationMinutes: 60,
    defaultCapacity: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1000&q=80",
    isActive: true,
    sortOrder: 2,
  },
  {
    id: "disc-avanzado",
    slug: "reformer-avanzado",
    name: "Reformer Avanzado",
    shortDescription: "Desafío técnico, estabilidad unilateral y precisión superior.",
    fullDescription:
      "Diseñada para alumnas con dominio previo del reformer. Incorporamos repertorio avanzado, palancas largas, equilibrios de pie sobre carro y secuencias de alta demanda neuromuscular.",
    intensityLevel: "Avanzado",
    durationMinutes: 60,
    defaultCapacity: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1540497077202-7c8a3999166f?auto=format&fit=crop&w=1000&q=80",
    isActive: true,
    sortOrder: 3,
  },
  {
    id: "disc-sculpt",
    slug: "sculpt",
    name: "Sculpt",
    shortDescription: "Tonificación profunda combinando reformer, pulsos y accesorios.",
    fullDescription:
      "Fusión precisa entre el control técnico del Pilates y series de resistencia muscular localizada con mancuernas suaves, aro y banda para definir tren superior, abdomen y piernas.",
    intensityLevel: "Intermedio / Alto",
    durationMinutes: 60,
    defaultCapacity: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=1000&q=80",
    isActive: true,
    sortOrder: 4,
  },
  {
    id: "disc-legs-core",
    slug: "legs-and-core",
    name: "Legs and Core",
    shortDescription: "Foco intensivo en glúteos, tren inferior y centro abdominal.",
    fullDescription:
      "Una hora dedicada a potenciar fuerza de piernas, estabilidad de cadera y activación abdominal profunda en reformer, cuidando la zona lumbar y mejorando tu postura diaria.",
    intensityLevel: "Todos los niveles",
    durationMinutes: 60,
    defaultCapacity: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1599901860904-17e6ed7083a0?auto=format&fit=crop&w=1000&q=80",
    isActive: true,
    sortOrder: 5,
  },
];

export const FALLBACK_COACHES = [
  {
    id: "coach-1",
    slug: "camila-duarte",
    name: "Camila Duarte",
    bio: "Especialista en biomecánica aplicada al Reformer y secuencias fluidas. Sus clases combinan precisión postural, ritmo orgánico y atención al detalle.",
    photoUrl:
      "https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=900&q=80",
    specialties: ["Pilates Reformer", "Reformer Flow", "Reformer Avanzado"],
    instagramHandle: "@pilatessclub",
    isActive: true,
    sortOrder: 1,
  },
  {
    id: "coach-2",
    slug: "martina-soler",
    name: "Martina Soler",
    bio: "Apasionada por el entrenamiento de fuerza consciente. Te acompaña con indicaciones claras para que sientas cada activación muscular con seguridad.",
    photoUrl:
      "https://images.unsplash.com/photo-1548690312-e3b507d8c110?auto=format&fit=crop&w=900&q=80",
    specialties: ["Sculpt", "Legs and Core", "Pilates Reformer"],
    instagramHandle: "@pilatessclub",
    isActive: true,
    sortOrder: 2,
  },
  {
    id: "coach-3",
    slug: "sofia-mendizabal",
    name: "Sofía Mendizábal",
    bio: "Formada en movimiento integral y control motor. Diseña sesiones progresivas ideales tanto para tus primeros pasos como para perfeccionar tu técnica.",
    photoUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=80",
    specialties: ["Pilates Reformer", "Reformer Flow", "Legs and Core"],
    instagramHandle: "@pilatessclub",
    isActive: true,
    sortOrder: 3,
  },
  {
    id: "coach-4",
    slug: "julieta-viale",
    name: "Julieta Viale",
    bio: "Energía cálida y foco técnico en transiciones avanzadas. Sus turnos de tarde y noche son ideales para desconectar la mente y entrenar profundo.",
    photoUrl:
      "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=900&q=80",
    specialties: ["Reformer Avanzado", "Sculpt", "Reformer Flow"],
    instagramHandle: "@pilatessclub",
    isActive: true,
    sortOrder: 4,
  },
];

export const FALLBACK_PACK_PLANS = [
  {
    id: "pack-1",
    name: "1 sesión",
    sessionsCount: 1,
    priceArs: 25000,
    validityDays: 30,
    activationTrigger: "ON_PURCHASE" as const,
    isSingleClass: true,
    supportsFixedSchedule: false,
    fixedWeeklySlots: null,
    allowBankTransfer: false,
    badgeText: "Clase individual",
    isActive: true,
  },
  {
    id: "pack-4",
    name: "Pack 4 sesiones",
    sessionsCount: 4,
    priceArs: 72000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: true,
    fixedWeeklySlots: 1,
    allowBankTransfer: false,
    badgeText: null,
    isActive: true,
  },
  {
    id: "pack-6",
    name: "Pack 6 sesiones",
    sessionsCount: 6,
    priceArs: 85000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: false,
    fixedWeeklySlots: null,
    allowBankTransfer: false,
    badgeText: null,
    isActive: true,
  },
  {
    id: "pack-8",
    name: "Pack 8 sesiones",
    sessionsCount: 8,
    priceArs: 98000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: true,
    fixedWeeklySlots: 2,
    allowBankTransfer: false,
    badgeText: "Más elegido",
    isActive: true,
  },
  {
    id: "pack-10",
    name: "Pack 10 sesiones",
    sessionsCount: 10,
    priceArs: 122000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: false,
    fixedWeeklySlots: null,
    allowBankTransfer: false,
    badgeText: null,
    isActive: true,
  },
  {
    id: "pack-12",
    name: "Pack 12 sesiones",
    sessionsCount: 12,
    priceArs: 143000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: true,
    fixedWeeklySlots: 3,
    allowBankTransfer: false,
    badgeText: null,
    isActive: true,
  },
  {
    id: "pack-16",
    name: "Pack 16 sesiones",
    sessionsCount: 16,
    priceArs: 175000,
    validityDays: 30,
    activationTrigger: "ON_FIRST_BOOKING" as const,
    isSingleClass: false,
    supportsFixedSchedule: true,
    fixedWeeklySlots: 4,
    allowBankTransfer: true, // Ejemplo de pack mayor con opción de transferencia habilitada
    badgeText: "Entrenamiento intensivo",
    isActive: true,
  },
];

export const FALLBACK_CHECKOUT_ADDONS = [
  {
    id: "addon-facial-glow",
    title: "Limpieza Facial Profunda Glow",
    subtitle: "Alianza exclusiva · Maison Spa Recoleta",
    description:
      "Higiene facial botánica de 50 minutos con punta de diamante suave, máscara descongestiva e hidratación luminosa.",
    conditionsText:
      "Voucher válido por 45 días corridos desde la compra. Turno previo por WhatsApp presentando tu código Pilates Club ®.",
    imageUrl:
      "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=600&q=80",
    priceArs: 20000,
    partnerName: "Maison Spa Recoleta",
    partnerNotifyEmail: "pilatesclubb@gmail.com",
    partnerNotifyWhatsapp: "+5491141811763",
    voucherValidityDays: 45,
    maxQtyPerOrder: 2,
    isActive: true,
    sortOrder: 1,
  },
  {
    id: "addon-masaje-45",
    title: "Masaje Descontracturante 45 min",
    subtitle: "Recuperación post-entrenamiento · Maison Spa Recoleta",
    description:
      "Sesión focalizada en cuello, hombros y espalda con aceites esenciales cálidos para complementar tu práctica en Reformer.",
    conditionsText:
      "Voucher válido por 45 días corridos desde la compra. No acumulable con otras promociones del spa.",
    imageUrl:
      "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80",
    priceArs: 24000,
    partnerName: "Maison Spa Recoleta",
    partnerNotifyEmail: "pilatesclubb@gmail.com",
    partnerNotifyWhatsapp: "+5491141811763",
    voucherValidityDays: 45,
    maxQtyPerOrder: 2,
    isActive: true,
    sortOrder: 2,
  },
];

export const FALLBACK_COUPONS = [
  {
    id: "coup-bienvenida10",
    code: "BIENVENIDA10",
    discountType: "PERCENTAGE" as const,
    discountValue: 10,
    appliesTo: "ALL",
    minOrderArs: 25000,
    validFrom: new Date(Date.now() - 86400000),
    validUntil: new Date(Date.now() + 90 * 86400000),
    maxUsesTotal: 200,
    maxUsesPerUser: 1,
    usesCount: 14,
    isActive: true,
  },
  {
    id: "coup-recoleta15",
    code: "RECOLETA15000",
    discountType: "FIXED_ARS" as const,
    discountValue: 15000,
    appliesTo: "PACKS",
    minOrderArs: 90000,
    validFrom: new Date(Date.now() - 86400000),
    validUntil: new Date(Date.now() + 60 * 86400000),
    maxUsesTotal: 50,
    maxUsesPerUser: 1,
    usesCount: 6,
    isActive: true,
  },
];

export const FALLBACK_WEEKLY_FIXED_SLOTS = [
  {
    id: "wslot-mon-09",
    dayOfWeek: 1,
    startTime: "09:00",
    disciplineName: "Pilates Reformer",
    coachName: "Camila Duarte",
    capacity: 8,
  },
  {
    id: "wslot-tue-18",
    dayOfWeek: 2,
    startTime: "18:00",
    disciplineName: "Reformer Flow",
    coachName: "Martina Soler",
    capacity: 8,
  },
  {
    id: "wslot-wed-09",
    dayOfWeek: 3,
    startTime: "09:00",
    disciplineName: "Sculpt",
    coachName: "Sofía Mendizábal",
    capacity: 8,
  },
  {
    id: "wslot-thu-18",
    dayOfWeek: 4,
    startTime: "18:00",
    disciplineName: "Reformer Flow",
    coachName: "Martina Soler",
    capacity: 8,
  },
  {
    id: "wslot-fri-10",
    dayOfWeek: 5,
    startTime: "10:00",
    disciplineName: "Legs and Core",
    coachName: "Julieta Viale",
    capacity: 8,
  },
];

export const FALLBACK_EVENTS = [
  {
    id: "evt-1",
    slug: "workshop-centro-y-respiracion",
    title: "Workshop: Centro Profundo & Movilidad Espinal",
    eventType: "WORKSHOP",
    description:
      "Encuentro especial de 90 minutos en estudio para perfeccionar activación lumbopélvica, respiración tridimensional y transiciones en Reformer.",
    coachName: "Camila Duarte",
    startsAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000 + 90 * 60 * 1000),
    priceArs: 34000,
    capacityTotal: 8,
    seatsSold: 5,
    coverImageUrl:
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1000&q=80",
    isPublished: true,
  },
  {
    id: "evt-2",
    slug: "clase-abierta-reformer-flow",
    title: "Clase Abierta · Sunset Reformer Flow + Té Botánico",
    eventType: "OPEN_CLASS",
    description:
      "Una práctica especial de viernes al atardecer para moverte, elongar y compartir una infusión orgánica en comunidad.",
    coachName: "Sofía Mendizábal",
    startsAt: new Date(Date.now() + 16 * 24 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 16 * 24 * 60 * 60 * 1000 + 75 * 60 * 1000),
    priceArs: 28000,
    capacityTotal: 8,
    seatsSold: 8,
    coverImageUrl:
      "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1000&q=80",
    isPublished: true,
  },
  {
    id: "evt-3",
    slug: "instructorado-pilates-reformer-intensivo",
    title: "Instructorado Pilates Reformer · Edición Recoleta",
    eventType: "INSTRUCTOR_COURSE",
    description:
      "Formación teórico-práctica con horas de observación, práctica en camas y mentoría directa junto a nuestro equipo de Coaches.",
    coachName: "Equipo Pilates Club ®",
    startsAt: new Date(Date.now() + 28 * 24 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 28 * 24 * 60 * 60 * 1000 + 240 * 60 * 1000),
    priceArs: 290000,
    capacityTotal: 12,
    seatsSold: 9,
    coverImageUrl:
      "https://images.unsplash.com/photo-1540497077202-7c8a3999166f?auto=format&fit=crop&w=1000&q=80",
    isPublished: true,
  },
];

export const FALLBACK_GALLERY = [
  {
    id: "gal-1",
    mediaType: "IMAGE",
    mediaUrl:
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1200&q=85",
    thumbnailUrl: null,
    caption: "Sala principal bañada en luz natural · Av. Santa Fe 3138",
    sortOrder: 1,
    isVisible: true,
  },
  {
    id: "gal-2",
    mediaType: "IMAGE",
    mediaUrl:
      "https://images.unsplash.com/photo-1599901860904-17e6ed7083a0?auto=format&fit=crop&w=1200&q=85",
    thumbnailUrl: null,
    caption: "Reformers alineados para grupos reducidos",
    sortOrder: 2,
    isVisible: true,
  },
  {
    id: "gal-3",
    mediaType: "IMAGE",
    mediaUrl:
      "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=85",
    thumbnailUrl: null,
    caption: "Acompañamiento personalizado de tu Coach en cada clase",
    sortOrder: 3,
    isVisible: true,
  },
  {
    id: "gal-4",
    mediaType: "IMAGE",
    mediaUrl:
      "https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=1200&q=85",
    thumbnailUrl: null,
    caption: "Elementos de precisión para Sculpt y Legs & Core",
    sortOrder: 4,
    isVisible: true,
  },
];

export const FALLBACK_TESTIMONIALS = [
  {
    id: "test-1",
    authorName: "Lucía F.",
    quote:
      "El estudio tiene una paz única en plena Av. Santa Fe. Poder elegir mi Coach y reservar toda mi semana de corrido desde el celu me cambió la rutina.",
    rating: 5,
    sortOrder: 1,
    isVisible: true,
  },
  {
    id: "test-2",
    authorName: "Agustina R.",
    quote:
      "Arranqué en Pilates Reformer sin experiencia previa y hoy combino Reformer Flow con Sculpt. Cada Coach está pendiente de tu postura todo el tiempo.",
    rating: 5,
    sortOrder: 2,
    isVisible: true,
  },
  {
    id: "test-3",
    authorName: "Clara M.",
    quote:
      "Tener mi horario fijo martes y jueves a las 18 hs sin preocuparme por renovar manualmente me ayudó a no faltar ni una sola semana en todo el año.",
    rating: 5,
    sortOrder: 3,
    isVisible: true,
  },
];

export const FALLBACK_FAQS = [
  {
    id: "faq-1",
    question: "¿Necesito experiencia previa para empezar?",
    answer:
      "No hace falta experiencia previa. Si recién empezás, te recomendamos agendar Pilates Reformer o Legs and Core: tu Coach va a regular los resortes y guiarte paso a paso desde el primer día.",
    sortOrder: 1,
    isVisible: true,
  },
  {
    id: "faq-2",
    question: "¿Puedo combinar distintas disciplinas y Coaches con un mismo pack?",
    answer:
      "Sí. Con cualquiera de nuestros packs podés reservar de corrido combinando Pilates Reformer, Reformer Flow, Avanzado, Sculpt o Legs and Core en los días y con la Coach que prefieras.",
    sortOrder: 2,
    isVisible: true,
  },
  {
    id: "faq-3",
    question: "¿Cuándo empieza a correr el vencimiento de mi pack?",
    answer:
      "Si comprás 1 sesión individual, tenés 30 días desde la fecha de compra. En todos los packs de 4, 6, 8, 10, 12 y 16 sesiones, los 30 días de vigencia empiezan a correr recién desde la fecha de tu primera reserva.",
    sortOrder: 3,
    isVisible: true,
  },
  {
    id: "faq-4",
    question: "¿Cómo funciona la cancelación con 6 horas de anticipación?",
    answer:
      "No realizamos devoluciones de dinero. Si cancelás desde tu cuenta hasta 6 horas antes del comienzo de la clase, recuperás automáticamente esa sesión en tu pack para usarla en otro horario. Si faltan menos de 6 horas, la sesión queda consumida.",
    sortOrder: 4,
    isVisible: true,
  },
  {
    id: "faq-5",
    question: "¿Cómo aseguro un horario fijo todas las semanas?",
    answer:
      "Los horarios fijos semanales se habilitan exclusivamente con adhesión a débito automático. El cobro de renovación se programa entre 8 y 10 días antes de terminar tu ciclo actual; antes de esa fecha podés darte de baja en un clic si el mes siguiente no vas a continuar.",
    sortOrder: 5,
    isVisible: true,
  },
  {
    id: "faq-6",
    question: "¿Qué tengo que llevar a mi clase?",
    answer:
      "Ropa cómoda para moverte con libertad y medias antideslizantes (obligatorias por higiene y seguridad sobre el reformer). En el estudio contás con hidratación y vestidor.",
    sortOrder: 6,
    isVisible: true,
  },
];