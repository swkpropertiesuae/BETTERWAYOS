import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BETTERWAY_WEBSITE_CORP_DATA } from '@/lib/domain/staff';
import { formatDisplayPhone, getStaffBySlug } from '@/lib/assets/staff-digital-assets';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const staff = getStaffBySlug(slug);
  if (!staff) return { title: 'Betterway Mortgages — Verified Advisor Card' };
  const title = `${staff.name} — ${staff.designation} | Betterway Mortgages`;
  const description = `Verified digital business card for ${staff.name}, ${staff.designation} at Betterway Mortgage Broker L.L.C (Dubai DET 1193921).`;
  return {
    title,
    description,
    openGraph: {
      type: 'website',
      siteName: 'Betterway Mortgages',
      locale: 'en_AE',
      url: `/card/${encodeURIComponent(staff.slug)}`,
      title,
      description,
      images: [
        {
          url: '/brand/og-betterway-os.jpg?v=20261221',
          width: 1200,
          height: 630,
          type: 'image/jpeg',
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/brand/og-betterway-os.jpg?v=20261221'],
    },
  };
}

export default async function PublicStaffNfcCardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const staff = getStaffBySlug(slug);
  if (!staff) notFound();

  const phoneDisplay = formatDisplayPhone(staff.phone);
  const telHref = `tel:${staff.phone.replace(/[^\d+]/g, '')}`;
  const waHref = `https://wa.me/${staff.phone.replace(/\D/g, '')}`;
  const vcardHref = `/api/v1/public/vcard/${encodeURIComponent(staff.slug)}`;
  const portrait = staff.mainPortraitUrl || staff.portraitUrl || staff.avatarUrl || '/brand/betterway-icon.svg';

  return (
    <div
      className="min-h-[100dvh] flex items-center justify-center px-4 py-10"
      style={{
        background: 'radial-gradient(circle at 50% 0%, #1C2028 0%, #0E1015 62%, #08090C 100%)',
        color: '#F5F3EE',
      }}
    >
      <main
        className="w-full max-w-[420px] rounded-[28px] overflow-hidden shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]"
        style={{
          background: 'linear-gradient(165deg, #15181F 0%, #0F1116 100%)',
          border: '1px solid rgba(199, 169, 107, 0.28)',
        }}
      >
        {/* Minimal Quiet Top Header */}
        <div className="px-7 pt-7 pb-5 flex items-center justify-between border-b border-white/8">
          <div>
            <div className="text-[14px] tracking-[0.3em] font-serif text-[#F5F3EE]">BETTERWAY</div>
            <div className="text-[9.5px] tracking-[0.26em] uppercase text-[#C7A96B] mt-0.5">
              Mortgage Broker L.L.C · Dubai
            </div>
          </div>
          <span className="text-[10px] font-mono tracking-widest uppercase px-2.5 py-1 rounded-full border border-[#C7A96B]/30 text-[#C7A96B]">
            Verified
          </span>
        </div>

        {/* Studio Portrait + Identity */}
        <div className="px-7 pt-7 pb-6 text-center space-y-4">
          <div className="mx-auto size-28 rounded-full p-[2px]" style={{ background: 'linear-gradient(145deg, #C7A96B, rgba(199,169,107,0.18))' }}>
            <img
              src={portrait}
              alt={staff.name}
              className="w-full h-full rounded-full object-cover object-top bg-[#171A20]"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#F5F3EE] m-0">{staff.name}</h1>
            <p className="text-[11.5px] uppercase tracking-[0.18em] text-[#C7A96B] font-medium m-0">
              {staff.designation}
            </p>
            <p className="text-xs text-[#9CA3AF] pt-1 m-0">{staff.department}</p>
          </div>

          {staff.bio && (
            <p className="text-[12.5px] leading-relaxed text-[#CBD5E1]/85 max-w-[330px] mx-auto m-0">
              {staff.bio}
            </p>
          )}
        </div>

        {/* Primary Action: 1-Tap Save Contact (.VCF) */}
        <div className="px-7 pb-6 space-y-2.5">
          <a
            href={vcardHref}
            className="flex items-center justify-center w-full py-3.5 rounded-xl text-[13px] font-semibold tracking-wide no-underline transition"
            style={{
              backgroundColor: '#C7A96B',
              color: '#0F1116',
            }}
          >
            Save Contact to Phone
          </a>

          <div className="grid grid-cols-3 gap-2 text-center text-[12px] font-medium">
            <a
              href={telHref}
              className="py-2.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-[#F5F3EE] no-underline"
            >
              Call
            </a>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-[#F5F3EE] no-underline"
            >
              WhatsApp
            </a>
            <a
              href={`mailto:${staff.email}`}
              className="py-2.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-[#F5F3EE] no-underline"
            >
              Email
            </a>
          </div>
        </div>

        {/* Contact Details List */}
        <div className="px-7 py-5 border-t border-white/8 space-y-3 text-[12.5px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#9CA3AF] text-[11px] uppercase tracking-wider">Direct</span>
            <a href={telHref} className="text-[#F5F3EE] font-mono no-underline">
              {phoneDisplay}
            </a>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#9CA3AF] text-[11px] uppercase tracking-wider shrink-0">Email</span>
            <a href={`mailto:${staff.email}`} className="text-[#F5F3EE] min-w-0 truncate text-right no-underline">
              {staff.email}
            </a>
          </div>
          {staff.linkedin && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#9CA3AF] text-[11px] uppercase tracking-wider shrink-0">LinkedIn</span>
              <a
                href={staff.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C7A96B] no-underline hover:underline text-right"
              >
                View Executive Profile →
              </a>
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <span className="text-[#9CA3AF] text-[11px] uppercase tracking-wider shrink-0">Office</span>
            <span className="text-right text-[#CBD5E1]/90 text-[12px] leading-snug">
              Office 603, B1, Bu Haleeba Building, Umm Hurair 2, Dubai, UAE
            </span>
          </div>
        </div>

        {/* Regulatory Footer */}
        <footer className="px-7 py-4 border-t border-white/8 bg-black/25 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#9CA3AF]">
          <span>
            DET #{BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL {BETTERWAY_WEBSITE_CORP_DATA.dulNumber}
          </span>
          <a
            href={BETTERWAY_WEBSITE_CORP_DATA.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#C7A96B] no-underline"
          >
            betterwaymortgages.ae
          </a>
        </footer>
      </main>
    </div>
  );
}
