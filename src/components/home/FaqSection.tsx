"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

export interface PublicFaq {
  id: string;
  question: string;
  answer: string;
}

export function FaqSection({ faqs }: { faqs: PublicFaq[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!faqs.length) return null;

  return (
    <section id="faq" className="py-16 sm:py-24 px-5 sm:px-8 max-w-4xl mx-auto space-y-10">
      <div className="text-center space-y-2">
        <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
          Dudas Frecuentes
        </p>
        <h2 className="text-3xl sm:text-5xl font-serif">Preguntas frecuentes</h2>
      </div>

      <div className="divide-y divide-border rounded-editorial border border-border bg-surface shadow-card">
        {faqs.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div key={item.id} className="p-5 sm:p-6">
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="w-full flex items-center justify-between gap-4 text-left"
              >
                <span className="font-medium text-sm sm:text-base text-ink">
                  {item.question}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {isOpen && (
                <p className="mt-3 text-sm text-ink-muted leading-relaxed pr-6">
                  {item.answer}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}