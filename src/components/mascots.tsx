import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/*
 * Hand-drawn sticker characters for Chi Tiêu Gọn (decorative only: always aria-hidden).
 * Fixed sticker colours on purpose — they read like printed stickers in light and dark themes.
 */

const INK = "#1a2e05"; // lime-950 outline
const LIME = "#a3e635"; // lime-400
const PAPER = "#fefce8";

function useLoop() {
  const reduce = true; // V4: static stickers
  void useReducedMotion;
  return (anim: Record<string, number[]>, duration: number, delay = 0) =>
    reduce
      ? {}
      : {
          animate: anim,
          transition: { duration, delay, repeat: Infinity, ease: "easeInOut" as const },
        };
}

function Eyes({ cx1, cx2, cy, r = 3.6 }: { cx1: number; cx2: number; cy: number; r?: number }) {
  const loop = useLoop();
  return (
    <motion.g style={{ originY: `${cy}px` }} {...loop({ scaleY: [1, 1, 0.1, 1, 1] }, 4, 1)}>
      <ellipse cx={cx1} cy={cy} rx={r} ry={r * 1.25} fill={INK} />
      <ellipse cx={cx2} cy={cy} rx={r} ry={r * 1.25} fill={INK} />
      <circle cx={cx1 + 1.2} cy={cy - 1.5} r={1.1} fill="#fff" />
      <circle cx={cx2 + 1.2} cy={cy - 1.5} r={1.1} fill="#fff" />
    </motion.g>
  );
}

/** A walking receipt with sneakers that waves hello. */
export function ReceiptBuddy({ className }: { className?: string }) {
  const loop = useLoop();
  return (
    <motion.svg viewBox="0 0 120 150" className={cn("overflow-visible", className)} aria-hidden="true" focusable="false" {...loop({ y: [0, -5, 0] }, 1.6)}>
      {/* legs + sneakers */}
      <g stroke={INK} strokeWidth={3} strokeLinecap="round">
        <motion.path d="M48 118 L44 136" {...loop({ rotate: [0, 8, 0, -8, 0] }, 1.6)} style={{ originX: "48px", originY: "118px" }} />
        <motion.path d="M72 118 L76 136" {...loop({ rotate: [0, -8, 0, 8, 0] }, 1.6)} style={{ originX: "72px", originY: "118px" }} />
      </g>
      <path d="M32 136 q0 -8 12 -6 l6 2 q4 4 -2 8 h-14 q-3 0 -2 -4z" fill={LIME} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <path d="M70 132 l6 -2 q12 -2 12 6 q1 4 -2 4 h-14 q-6 -4 -2 -8z" fill={LIME} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      {/* left arm, waving */}
      <motion.path
        d="M28 64 q-14 -6 -16 -22"
        fill="none"
        stroke={INK}
        strokeWidth={3}
        strokeLinecap="round"
        style={{ originX: "28px", originY: "64px" }}
        {...loop({ rotate: [0, -18, 6, -18, 0] }, 1.2)}
      />
      <circle cx={12} cy={40} r={6} fill="#fff" stroke={INK} strokeWidth={2.5} />
      {/* right arm */}
      <path d="M92 70 q14 6 14 20" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <circle cx={106} cy={92} r={6} fill="#fff" stroke={INK} strokeWidth={2.5} />
      {/* receipt body with torn bottom */}
      <path
        d="M30 14 h60 v104 l-7.5 -6 -7.5 6 -7.5 -6 -7.5 6 -7.5 -6 -7.5 6 -7.5 -6 -7.5 6z"
        fill={PAPER}
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <g stroke={INK} strokeWidth={2} strokeLinecap="round" opacity={0.35}>
        <path d="M40 74 h40" />
        <path d="M40 84 h28" />
        <path d="M40 94 h36" />
      </g>
      <text x={60} y={33} textAnchor="middle" fontSize={11} fontWeight={800} fill={INK} fontFamily="ui-sans-serif, system-ui">¥</text>
      <Eyes cx1={50} cx2={70} cy={48} />
      <circle cx={42} cy={58} r={3.5} fill="#fb7185" opacity={0.6} />
      <circle cx={78} cy={58} r={3.5} fill="#fb7185" opacity={0.6} />
      <path d="M53 57 q7 7 14 0" fill="#ef4444" stroke={INK} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </motion.svg>
  );
}

/** A yen coin. Happy gives a thumbs-up; worried sweats and wobbles. */
export function CoinBuddy({ mood = "happy", className }: { mood?: "happy" | "worried"; className?: string }) {
  const loop = useLoop();
  const worried = mood === "worried";
  return (
    <motion.svg
      viewBox="0 0 130 130"
      className={cn("overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      {...(worried ? loop({ rotate: [0, -4, 4, -4, 0] }, 1.4) : loop({ y: [0, -6, 0] }, 1.8))}
    >
      {/* legs */}
      <g stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none">
        <path d="M54 108 v14" />
        <path d="M76 108 v14" />
      </g>
      <ellipse cx={50} cy={124} rx={9} ry={4.5} fill="#fff" stroke={INK} strokeWidth={2.5} />
      <ellipse cx={80} cy={124} rx={9} ry={4.5} fill="#fff" stroke={INK} strokeWidth={2.5} />
      {/* arms */}
      <path d="M24 66 q-12 8 -10 22" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <circle cx={14} cy={90} r={6} fill="#fff" stroke={INK} strokeWidth={2.5} />
      {worried ? (
        <>
          <path d="M106 66 q12 8 10 22" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <circle cx={116} cy={90} r={6} fill="#fff" stroke={INK} strokeWidth={2.5} />
        </>
      ) : (
        <motion.g style={{ originX: "106px", originY: "62px" }} {...loop({ rotate: [0, -10, 0] }, 1.8)}>
          <path d="M106 62 q12 -6 12 -20" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <rect x={110} y={30} width={14} height={14} rx={4} fill="#fff" stroke={INK} strokeWidth={2.5} />
          <path d="M117 30 v-8" stroke={INK} strokeWidth={4} strokeLinecap="round" />
          <path d="M117 30 v-8" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" />
        </motion.g>
      )}
      {/* coin */}
      <circle cx={65} cy={62} r={44} fill="#facc15" stroke={INK} strokeWidth={3} />
      <circle cx={65} cy={62} r={35} fill="none" stroke="#ca8a04" strokeWidth={3} />
      <text x={65} y={96} textAnchor="middle" fontSize={14} fontWeight={900} fill="#a16207" fontFamily="ui-sans-serif, system-ui">¥</text>
      <Eyes cx1={53} cx2={77} cy={54} r={4} />
      <circle cx={44} cy={68} r={4} fill="#fb7185" opacity={0.55} />
      <circle cx={86} cy={68} r={4} fill="#fb7185" opacity={0.55} />
      {worried ? (
        <>
          <path d="M56 78 q9 -7 18 0" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <motion.path
            d="M98 32 q5 8 0 12 q-5 -4 0 -12z"
            fill="#7dd3fc"
            stroke={INK}
            strokeWidth={2}
            {...loop({ y: [0, 6, 0], opacity: [1, 0.4, 1] }, 1.2)}
          />
        </>
      ) : (
        <path d="M55 72 q10 12 20 0 z" fill="#ef4444" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      )}
    </motion.svg>
  );
}

/** A small four-point twinkle star. */
export function Sparkle({ className, delay = 0 }: { className?: string; delay?: number }) {
  const loop = useLoop();
  return (
    <motion.svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...loop({ scale: [0.7, 1.1, 0.7], rotate: [0, 20, 0] }, 2.2, delay)}>
      <path d="M12 1 C13 9 15 11 23 12 C15 13 13 15 12 23 C11 15 9 13 1 12 C9 11 11 9 12 1Z" fill="currentColor" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
    </motion.svg>
  );
}
