import Link from "next/link";
import { Instagram, Mail, MapPin, MessageCircle } from "lucide-react";
import type { ContactFooterCmsContent } from "@/lib/fallback-data";

export function Footer({
  contact,
  termsVersionNumber,
}: {
  contact: ContactFooterCmsContent;
  termsVersionNumber: number;
}) {
  return (
    <footer id="contacto" className="bg-ink text-[#F5F4F0] border-t border-border pb-24 sm:pb-12">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 sm:py-16 grid gap-10 md:grid-cols-12">
        <div className="md:col-span-5 space-y-4">
          <span className="font-serif text-3xl tracking-tight block">
            Pilates Club ®
          </span>
          <p className="text-sm text-[#F5F4F0]/75 max-w-sm leading-relaxed">
            Tu lugar para entrenar, moverte y conectarte en el corazón de Recoleta, Buenos Aires.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link href="/reservar" className="btn-primary !min-h-[40px] !px-5 text-xs">
              Reservar clase
            </Link>
            <a
              href={contact.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-pill border border-[#F5F4F0]/25 text-xs text-[#F5F4F0] hover:bg-[#F5F4F0]/10 transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5 text-brand" />
              Escribinos por WhatsApp
            </a>
          </div>
        </div>

        <div className="md:col-span-4 space-y-3 text-sm">
          <h3 className="text-xs uppercase tracking-[0.2em] text-brand font-sans font-semibold">
            Estudio & Horarios
          </h3>
          <a
            href={contact.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-2 text-[#F5F4F0]/85 hover:text-white underline-offset-4 hover:underline"
          >
            <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-brand" />
            <span>{contact.address} (Ver en Google Maps)</span>
          </a>
          <div className="space-y-1 text-xs text-[#F5F4F0]/70 pt-1">
            {(contact.openingHours ?? []).map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        </div>

        <div className="md:col-span-3 space-y-3 text-sm">
          <h3 className="text-xs uppercase tracking-[0.2em] text-brand font-sans font-semibold">
            Contacto & Legal
          </h3>
          <ul className="space-y-2 text-[#F5F4F0]/85 text-xs sm:text-sm">
            <li>
              <a
                href={contact.whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-brand transition-colors"
              >
                <MessageCircle className="h-4 w-4 text-brand" />
                {contact.whatsappDisplay}
              </a>
            </li>
            <li>
              <a
                href={contact.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-brand transition-colors"
              >
                <Instagram className="h-4 w-4 text-brand" />
                {contact.instagramHandle}
              </a>
            </li>
            <li>
              <a
                href={`mailto:${contact.email}`}
                className="inline-flex items-center gap-2 hover:text-brand transition-colors"
              >
                <Mail className="h-4 w-4 text-brand" />
                {contact.email}
              </a>
            </li>
            <li className="pt-2">
              <Link
                href="/terminos"
                className="underline underline-offset-4 text-xs text-[#F5F4F0]/75 hover:text-white"
              >
                Términos y Condiciones{termsVersionNumber > 0 ? ` (v${termsVersionNumber})` : ""}
              </Link>
            </li>
            <li>
              <Link
                href="/admin"
                className="text-xs text-[#F5F4F0]/45 hover:text-[#F5F4F0]/80"
              >
                Acceso Administración
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#F5F4F0]/10 py-5 px-5 sm:px-8 max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#F5F4F0]/50">
        <p>© {new Date().getFullYear()} Pilates Club ®. Todos los derechos reservados.</p>
        <p>Recoleta · Ciudad Autónoma de Buenos Aires</p>
      </div>
    </footer>
  );
}