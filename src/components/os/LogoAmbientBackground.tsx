'use client';

import React from 'react';

/**
 * Floating ambient background animation using the exact gradient palette of the
 * Betterway Mortgages logo icon (public/brand/betterway-icon.svg):
 *   - Emerald Teal stem & arch: #22E2AD, #119C78, #095E4A, #34F0BC
 *   - Metallic Champagne Gold bowl & roof: #D4AE52, #FBE8A4, #CFA547
 *   - Deep Midnight Teal depth: #053B2E, #12233D
 *
 * Pure GPU-composited transforms (translate3d / scale), pointer-events-none,
 * automatically suppressed for print and prefers-reduced-motion.
 */
export function LogoAmbientBackground({
  variant = 'os',
  enabled = true,
}: {
  variant?: 'os' | 'login';
  enabled?: boolean;
}) {
  if (!enabled) return null;

  const isLogin = variant === 'login';

  return (
    <div
      aria-hidden="true"
      className="bw-logo-ambient no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Top-left luminous emerald-teal orb (#22E2AD -> #119C78) */}
      <div
        className="bw-float-orb bw-float-orb-1"
        style={{
          width: isLogin ? '46vmax' : '40vmax',
          height: isLogin ? '46vmax' : '40vmax',
          top: '-14vmax',
          left: '-10vmax',
          background:
            'radial-gradient(circle at 38% 38%, rgba(34, 226, 173, 0.32) 0%, rgba(17, 156, 120, 0.18) 46%, rgba(9, 94, 74, 0) 74%)',
        }}
      />

      {/* Top-right champagne gold orb (#FBE8A4 -> #D4AE52) */}
      <div
        className="bw-float-orb bw-float-orb-2"
        style={{
          width: isLogin ? '42vmax' : '36vmax',
          height: isLogin ? '42vmax' : '36vmax',
          top: '-10vmax',
          right: '-8vmax',
          background:
            'radial-gradient(circle at 55% 42%, rgba(251, 232, 164, 0.36) 0%, rgba(212, 174, 82, 0.20) 48%, rgba(140, 101, 29, 0) 74%)',
        }}
      />

      {/* Bottom-center deep Betterway emerald-gold confluence orb */}
      <div
        className="bw-float-orb bw-float-orb-3"
        style={{
          width: isLogin ? '44vmax' : '38vmax',
          height: isLogin ? '44vmax' : '38vmax',
          bottom: '-16vmax',
          left: '28%',
          background:
            'radial-gradient(circle at 50% 50%, rgba(52, 240, 188, 0.22) 0%, rgba(17, 156, 120, 0.14) 44%, rgba(5, 59, 46, 0) 75%)',
        }}
      />

      {/* Bottom-right warm metallic gold glow (#CFA547 -> #FBE8A4) */}
      <div
        className="bw-float-orb bw-float-orb-4"
        style={{
          width: isLogin ? '34vmax' : '30vmax',
          height: isLogin ? '34vmax' : '30vmax',
          bottom: '-10vmax',
          right: '6%',
          background:
            'radial-gradient(circle at 50% 50%, rgba(212, 174, 82, 0.26) 0%, rgba(251, 232, 164, 0.14) 50%, rgba(207, 165, 71, 0) 76%)',
        }}
      />

      {/* Floating translucent logo-inspired geometric ribbons & bokeh motes */}
      <div
        className="bw-float-mote bw-float-mote-a"
        style={{
          top: '18%',
          left: '12%',
          width: 140,
          height: 140,
          borderRadius: '38% 62% 58% 42% / 44% 38% 62% 56%',
          background: 'linear-gradient(135deg, rgba(34, 226, 173, 0.14), rgba(212, 174, 82, 0.10))',
          border: '1px solid rgba(34, 226, 173, 0.18)',
        }}
      />
      <div
        className="bw-float-mote bw-float-mote-b"
        style={{
          top: '56%',
          right: '14%',
          width: 112,
          height: 112,
          borderRadius: '60% 40% 45% 55% / 52% 60% 40% 48%',
          background: 'linear-gradient(145deg, rgba(251, 232, 164, 0.18), rgba(212, 174, 82, 0.10))',
          border: '1px solid rgba(212, 174, 82, 0.22)',
        }}
      />
      <div
        className="bw-float-mote bw-float-mote-c"
        style={{
          bottom: '22%',
          left: '7%',
          width: 84,
          height: 84,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, rgba(17, 156, 120, 0.15), rgba(52, 240, 188, 0.08))',
          border: '1px solid rgba(17, 156, 120, 0.18)',
        }}
      />
      <div
        className="bw-float-mote bw-float-mote-d"
        style={{
          top: '32%',
          left: '58%',
          width: 66,
          height: 66,
          borderRadius: '44% 56% 52% 48% / 58% 42% 58% 42%',
          background: 'linear-gradient(135deg, rgba(212, 174, 82, 0.16), rgba(34, 226, 173, 0.10))',
          border: '1px solid rgba(212, 174, 82, 0.16)',
        }}
      />
    </div>
  );
}
