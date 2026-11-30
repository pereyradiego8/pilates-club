"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

const NAV_LINKS = [
  { href: "#estudio", label: "El estudio" },
  { href: "#disciplinas", label: "Disciplinas" },
  { href: "#coaches", label: "Coaches" },
  { href: "#packs", label: "Packs" },
  { href: "#eventos", label: "Eventos" },
  { href: "#info-importante", label: "Normas" },
  { href: "#faq", label: "FAQ" },
];

export function Navbar({ brandName = "Pilates Club ®" }: { brandName?: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full bg-canvas/90 backdrop-blur-md border-b border-border/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="font-serif text-2xl sm:text-[26px] tracking-tight text-ink shrink-0"
        >
          {brandName}
        </Link>

        <nav className="hidden lg:flex items-center gap-6 text-sm text-ink-muted">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-ink transition-colors py-1"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden sm:flex items-center gap-2.5">
          <Link
            href="/ingresar"
            className="text-sm font-medium text-ink-muted hover:text-ink px-3 py-2 transition-colors"
          >
            Ingresá
          </Link>
          <a href="#packs" className="btn-secondary !min-h-[40px] !px-4 !py-2 text-xs sm:text-sm">
            Comprar pack
          </a>
          <Link href="/reservar" className="btn-primary !min-h-[40px] !px-5 !py-2 text-xs sm:text-sm">
            Reservar
          </Link>
        </div>

        <div className="flex sm:hidden items-center gap-2">
          <Link
            href="/reservar"
            className="btn-primary !min-h-[38px] !px-4 !py-1.5 text-xs"
          >
            Reservar
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
            className="p-2 rounded-full border border-border bg-surface text-ink"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-border bg-surface px-5 py-6 space-y-5 shadow-floating">
          <nav className="grid gap-3">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-base font-medium text-ink py-1.5 border-b border-border/50"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <a
              href="#packs"
              onClick={() => setMobileOpen(false)}
              className="btn-secondary w-full text-center"
            >
              Comprar pack
            </a>
            <Link
              href="/ingresar"
              onClick={() => setMobileOpen(false)}
              className="btn-primary w-full text-center"
            >
              Ingresá a tu cuenta
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}