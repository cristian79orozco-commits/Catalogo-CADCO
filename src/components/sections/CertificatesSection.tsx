import React from 'react';
import { motion } from 'framer-motion';
import { Award, CheckCircle2, ShieldCheck } from 'lucide-react';
import { DEFAULT_SECTION_COPY } from '../../data/catalogData';
import { useCatalogStore } from '../../store/useCatalogStore';
import { ProtectedWatermark } from '../gallery/ProtectedWatermark';
import { CadcoHexMark } from '../common/CadcoHexMark';

export const CertificatesSection: React.FC = () => {
  const certificates = useCatalogStore((s) => s.certificates);
  const rawSectionCopy = useCatalogStore((s) => s.brandConfig.sectionCopy);
  const sectionCopy = { ...DEFAULT_SECTION_COPY, ...(rawSectionCopy ?? {}) };

  return (
    <section id="certificados" className="py-2 sm:py-4">
      <div>
        <div className="max-w-2xl">
          <div className="cadco-badge px-3.5 py-1 text-xs font-medium">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{sectionCopy.certificatesBadge}</span>
          </div>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#edecf2] sm:text-4xl">
            {sectionCopy.certificatesTitlePrefix}{' '}
            <span className="text-[#5db8bb]">{sectionCopy.certificatesTitleHighlight}</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            {sectionCopy.certificatesSubtitle}
          </p>
        </div>

        <div className="cadco-divider-accent mt-6 h-px w-full" />

        <div className="mt-8 grid items-stretch gap-6 md:grid-cols-2">
          {certificates.map((cert, index) => (
            <motion.article
              key={cert.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: index * 0.08 }}
              className="cadco-card group flex h-full flex-col overflow-hidden"
            >
              {/* Protected Certificate Visual (static, no fullscreen copy) */}
              <div
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                className="cadco-protected-media relative aspect-[16/10] w-full overflow-hidden border-b border-white/10 bg-gradient-to-br from-[#0e1520] via-[#080b10] to-[#050505] select-none"
              >
                {cert.imageDataUrl ? (
                  <>
                    <img
                      src={cert.imageDataUrl}
                      alt={cert.title}
                      loading="lazy"
                      draggable={false}
                      onContextMenu={(e) => e.preventDefault()}
                      className="pointer-events-none h-full w-full object-contain p-3"
                    />
                    <ProtectedWatermark projectCode={cert.code} compact />
                  </>
                ) : (
                  <div className="relative flex h-full w-full flex-col items-center justify-center p-6 text-center">
                    <CadcoHexMark
                      variant="watermark"
                      className="pointer-events-none absolute -right-8 -bottom-8 h-36 w-36 opacity-25"
                    />
                    <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#5db8bb]/40 bg-[#5db8bb]/10 text-[#5db8bb]">
                      <Award className="h-8 w-8" />
                    </div>
                    <span className="relative z-10 mt-4 font-mono-tech text-xs tracking-widest text-[#5db8bb] uppercase">
                      {cert.issuer}
                    </span>
                    <h4 className="relative z-10 mt-1.5 font-display text-xl font-bold text-[#edecf2]">
                      {cert.title}
                    </h4>
                    <span className="relative z-10 mt-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-0.5 font-mono-tech text-[11px] text-emerald-300">
                      {cert.issueDate}
                    </span>
                  </div>
                )}

                <span className="absolute left-3 top-3 z-20 rounded-md bg-[#5db8bb] px-2.5 py-0.5 font-mono-tech text-xs font-bold text-slate-950">
                  {cert.code}
                </span>
              </div>

              {/* Certificate Metadata */}
              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-[#edecf2]">
                      {cert.title}
                    </h3>
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#5db8bb]" />
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#5db8bb]">{cert.issuer}</p>
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">
                    {cert.description}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5 text-xs">
                  <span className="font-mono-tech text-slate-400">
                    ID: <strong className="text-[#edecf2]">{cert.credentialId}</strong>
                  </span>
                  <span className="font-mono-tech text-[#5db8bb]">{cert.issueDate}</span>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
};
