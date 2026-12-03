"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface CartClassItem {
  classSessionId: string;
  disciplineSlug: string;
  disciplineName: string;
  coachSlug: string;
  coachName: string;
  startsAtIso: string;
  endsAtIso: string;
  durationMinutes: number;
}

interface BookingCartState {
  items: CartClassItem[];
  selectedPackId: string | null;
  addOrRemoveClass: (item: CartClassItem) => {
    action: "ADDED" | "REMOVED" | "OVERLAP_ERROR";
    conflictWith?: string;
  };
  replaceClasses: (items: CartClassItem[]) => void;
  removeClass: (classSessionId: string) => void;
  clearClasses: () => void;
  setSelectedPackId: (packId: string | null) => void;
}

export const useBookingCartStore = create<BookingCartState>()(
  persist(
    (set, get) => ({
      items: [],
      selectedPackId: null,

      addOrRemoveClass: (incoming) => {
        const current = get().items;
        const exists = current.some(
          (i) => i.classSessionId === incoming.classSessionId
        );

        if (exists) {
          set({
            items: current.filter(
              (i) => i.classSessionId !== incoming.classSessionId
            ),
          });
          return { action: "REMOVED" };
        }

        // Verifica que no se solape en horario con otra clase ya agregada al carrito
        const incomingStart = new Date(incoming.startsAtIso).getTime();
        const incomingEnd = new Date(incoming.endsAtIso).getTime();

        const conflict = current.find((existing) => {
          const exStart = new Date(existing.startsAtIso).getTime();
          const exEnd = new Date(existing.endsAtIso).getTime();
          return incomingStart < exEnd && incomingEnd > exStart;
        });

        if (conflict) {
          return {
            action: "OVERLAP_ERROR",
            conflictWith: conflict.disciplineName,
          };
        }

        const nextItems = [...current, incoming].sort(
          (a, b) =>
            new Date(a.startsAtIso).getTime() -
            new Date(b.startsAtIso).getTime()
        );

        set({ items: nextItems });
        return { action: "ADDED" };
      },

      replaceClasses: (items) => set({ items }),

      removeClass: (classSessionId) =>
        set({
          items: get().items.filter((i) => i.classSessionId !== classSessionId),
        }),

      clearClasses: () => set({ items: [] }),

      setSelectedPackId: (packId) => set({ selectedPackId: packId }),
    }),
    {
      name: "pilates-club-booking-cart-v1",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);