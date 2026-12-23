import React, { useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Send } from 'lucide-react';
import { useCatalogStore } from '../../store/useCatalogStore';
import { buildSafeMailtoHref } from '../../utils/security';
import { buildGeneralQuoteMessage, buildWhatsAppUrl } from '../../utils/whatsapp';

const MAX_CONTACT_NAME_LENGTH = 120;
const MAX_CONTACT_MESSAGE_LENGTH = 1000;

export const ContactSection: React.FC = () => {
  const brandConfig = useCatalogStore((s) => s.brandConfig);
  const trainingTracks = useCatalogStore((s) => s.trainingTracks);
  const [name, setName] = useState('');
  const [service, setService] = useState('Diseño CAD & Modelado Mecánico');
  const [message, setMessage] = useState('');
  const [copiedBrief, setCopiedBrief] = useState(false);

  const handleCopyBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = `Hola ${brandConfig.brandName}, soy ${name || 'un cliente interesado'}.\nServicio de interés: ${service}\nDetalle: ${message || 'Quisiera cotizar un proyecto / capacitación.'}`;
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      // Fallback ignored
    }
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 3000);
  };

  const quoteMessage = buildGeneralQuoteMessage(brandConfig.brandName, {
    name,
    service,
    detail: message,
  });
  const whatsappUrl = buildWhatsAppUrl(brandConfig.whatsappNumber, quoteMessage);
  const mailtoHref = buildSafeMailtoHref(
    brandConfig.contactEmail,
    `Cotización ${brandConfig.brandName}: ${service}`,
    `Hola ${brandConfig.brandName},\n\nSoy ${name || 'un interesado'}.\nServicio: ${service}\n\nDetalle:\n${message}`
  );
  const hasDirectChannel = Boolean(whatsappUrl || mailtoHref);

  return (
    <section id="contacto" className="py-2 sm:py-4">
      <div className="grid items-start gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="inline-flex items-center rounded-xl border border-[#5db8bb]/25 bg-[#050505] px-4 py-2.5">
            <img
              src="./cadco-logo.png"
              alt={brandConfig.brandName}
              draggable={false}
              className="h-10 w-auto max-w-[160px] object-contain select-none"
            />
          </div>
          <h2 className="mt-5 font-display text-3xl font-bold text-[#edecf2]">
            {brandConfig.contactTitle}
          </h2>
          <div className="cadco-divider-accent mt-4 h-px w-full" />
          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
            {brandConfig.contactSubtitle}
          </p>

          {brandConfig.contactEmail && (
            <div className="mt-6 flex min-w-0 items-center gap-2.5 text-sm text-slate-300">
              <Mail className="h-4 w-4 shrink-0 text-[#5db8bb]" />
              <span className="break-all">{brandConfig.contactEmail}</span>
            </div>
          )}
        </div>

        <form
          onSubmit={handleCopyBrief}
          className="cadco-card p-6 sm:p-8 lg:col-span-7"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Nombre o Empresa
              </label>
              <input
                type="text"
                maxLength={MAX_CONTACT_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Industrias Alfa / Estudiante"
                className="cadco-input min-h-[44px] w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Servicio Requerido
              </label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="cadco-input min-h-[44px] w-full px-3.5 py-2.5 text-sm"
              >
                <option>Diseño CAD & Modelado Mecánico</option>
                <option>Planimetría Técnica & GD&T</option>
                <option>Ensambles SolidWorks & Chapa Metálica</option>
                {trainingTracks.map((track) => (
                  <option
                    key={track.code}
                    value={`Capacitación ${track.code} — ${track.title}`}
                  >
                    Capacitación {track.code} — {track.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Descripción del Requerimiento
            </label>
            <textarea
              rows={4}
              maxLength={MAX_CONTACT_MESSAGE_LENGTH}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe brevemente tu pieza, ensamble, tolerancias o nivel actual en SolidWorks..."
              className="cadco-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          {/* Symmetrical unified action row (max 2 clean actions) */}
          <div
            className={`mt-6 grid grid-cols-1 gap-3 ${
              whatsappUrl && mailtoHref ? 'sm:grid-cols-2' : ''
            }`}
          >
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="cadco-btn-primary min-h-[46px] w-full px-4 py-2.5 text-sm whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Enviar por WhatsApp</span>
              </a>
            )}
            {mailtoHref && (
              <a
                href={mailtoHref}
                className={
                  whatsappUrl
                    ? 'cadco-btn-secondary min-h-[46px] w-full px-4 py-2.5 text-sm whitespace-nowrap'
                    : 'cadco-btn-primary min-h-[46px] w-full px-4 py-2.5 text-sm whitespace-nowrap'
                }
              >
                <Send className={`h-4 w-4 shrink-0 ${whatsappUrl ? 'text-[#5db8bb]' : ''}`} />
                <span>Enviar por Correo</span>
              </a>
            )}
            {!hasDirectChannel && (
              <button
                type="submit"
                className="cadco-btn-primary min-h-[46px] w-full px-4 py-2.5 text-sm whitespace-nowrap"
              >
                {copiedBrief ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Resumen Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" />
                    <span>Copiar Resumen</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
};
