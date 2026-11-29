import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CATEGORY_BY_ID, yen, type CategoryId } from "@/lib/expenses";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const STATIC: boolean = true; // V4: characters stay still

/* One sticker character per spending category. Decorative only (aria-hidden). */

const INK = "#1a2e05";
const S = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

function Face({ y, blink }: { y: number; blink: boolean }) {
  const reduce = useReducedMotion();
  const anim = blink && !reduce && STATIC === false ? { animate: { scaleY: [1, 1, 0.1, 1, 1] }, transition: { duration: 3.6, repeat: Infinity, delay: 0.6 } } : {};
  return (
    <g>
      <motion.g style={{ originY: `${y}px` }} {...anim}>
        <ellipse cx={26} cy={y} rx={2.6} ry={3.3} fill={INK} />
        <ellipse cx={38} cy={y} rx={2.6} ry={3.3} fill={INK} />
        <circle cx={27} cy={y - 1.3} r={0.9} fill="#fff" />
        <circle cx={39} cy={y - 1.3} r={0.9} fill="#fff" />
      </motion.g>
      <circle cx={21} cy={y + 5} r={2.4} fill="#fb7185" opacity={0.55} />
      <circle cx={43} cy={y + 5} r={2.4} fill="#fb7185" opacity={0.55} />
      <path d={`M28.5 ${y + 5} q3.5 4 7 0`} fill="none" {...S} strokeWidth={2} />
    </g>
  );
}

const ART: Record<CategoryId, { body: ReactNode; face: number }> = {
  grocery: {
    face: 41,
    body: (
      <>
        <circle cx={25} cy={22} r={7} fill="#ef4444" {...S} />
        <path d="M38 24 l6 -16" fill="none" {...S} stroke="#16a34a" strokeWidth={4} />
        <path d="M18 28 q14 -26 28 0" fill="none" {...S} />
        <path d="M10 28 h44 l-6 26 h-32z" fill="#fbbf24" {...S} />
        <path d="M14 34 h36" fill="none" {...S} strokeWidth={1.5} opacity={0.5} />
      </>
    ),
  },
  food: {
    face: 30,
    body: (
      <>
        <path d="M32 7 q6 0 21 32 q5 14 -8 14 h-26 q-13 0 -8 -14 q15 -32 21 -32z" fill="#fff" {...S} />
        <rect x={22} y={40} width={20} height={13} fill="#14532d" stroke={INK} strokeWidth={2.5} />
        <circle cx={36} cy={16} r={1.2} fill={INK} opacity={0.4} />
      </>
    ),
  },
  konbini: {
    face: 30,
    body: (
      <>
        <path d="M17 22 h30 l-4 32 h-22z" fill="#fef3c7" {...S} />
        <rect x={13} y={15} width={38} height={8} rx={3} fill="#92400e" {...S} />
        <path d="M19 40 h26 l-1 9 h-24z" fill="#f97316" {...S} strokeWidth={2} />
        <path d="M30 15 q-2 -6 2 -9" fill="none" {...S} strokeWidth={2} opacity={0.6} />
      </>
    ),
  },
  utility: {
    face: 25,
    body: (
      <>
        <circle cx={32} cy={25} r={18} fill="#fde047" {...S} />
        <rect x={24} y={42} width={16} height={12} rx={3} fill="#94a3b8" {...S} />
        <path d="M24 47 h16" {...S} strokeWidth={1.8} />
        <path d="M8 12 l4 3 M56 12 l-4 3 M32 1 v4" {...S} stroke="#ca8a04" />
      </>
    ),
  },
  transport: {
    face: 21,
    body: (
      <>
        <rect x={13} y={7} width={38} height={45} rx={11} fill="#22d3ee" {...S} />
        <rect x={19} y={13} width={26} height={15} rx={4} fill="#e0f2fe" {...S} />
        <circle cx={21} cy={42} r={3} fill="#fde047" {...S} strokeWidth={1.8} />
        <circle cx={43} cy={42} r={3} fill="#fde047" {...S} strokeWidth={1.8} />
        <path d="M20 52 l-4 8 M44 52 l4 8" {...S} />
      </>
    ),
  },
  shopping: {
    face: 37,
    body: (
      <>
        <path d="M24 22 q0 -14 8 -14 q8 0 8 14" fill="none" {...S} />
        <rect x={13} y={20} width={38} height={36} rx={5} fill="#f472b6" {...S} />
        <path d="M44 20 v36" {...S} strokeWidth={1.5} opacity={0.4} />
      </>
    ),
  },
  household: {
    face: 35,
    body: (
      <>
        <rect x={16} y={13} width={32} height={41} rx={6} fill="#fff" {...S} />
        <ellipse cx={32} cy={13} rx={16} ry={5} fill="#f1f5f9" {...S} />
        <ellipse cx={32} cy={13} rx={5} ry={1.8} fill="#cbd5e1" />
        <path d="M48 30 q8 2 6 12 l-6 -2" fill="#fff" {...S} strokeWidth={2} />
      </>
    ),
  },
  health: {
    face: 30,
    body: (
      <>
        <path d="M32 19 h-13 a11 11 0 0 0 0 22 h13z" fill="#f87171" {...S} />
        <path d="M32 19 h13 a11 11 0 0 1 0 22 h-13z" fill="#fff" {...S} />
        <path d="M30 6 h4 v4 h4 v4 h-4 v4 h-4 v-4 h-4 v-4 h4z" fill="#22c55e" {...S} strokeWidth={1.5} />
      </>
    ),
  },
  fun: {
    face: 40,
    body: (
      <>
        <circle cx={22} cy={22} r={7} fill="#fef9c3" {...S} />
        <circle cx={32} cy={17} r={8} fill="#fef9c3" {...S} />
        <circle cx={42} cy={22} r={7} fill="#fef9c3" {...S} />
        <path d="M14 27 h36 l-5 29 h-26z" fill="#ef4444" {...S} />
        <path d="M21 28 l2 27 M43 28 l-2 27" stroke="#fff" strokeWidth={3.5} />
        <path d="M14 27 h36 l-5 29 h-26z" fill="none" {...S} />
      </>
    ),
  },
  other: {
    face: 40,
    body: (
      <>
        <path d="M12 26 l8 -10 h24 l8 10" fill="#e7b98a" {...S} />
        <rect x={12} y={26} width={40} height={29} rx={3} fill="#d6a36b" {...S} />
        <rect x={28} y={26} width={8} height={8} fill="#fef3c7" {...S} strokeWidth={1.8} />
      </>
    ),
  },
};

export function CategoryBuddy({ id, className, animated = false }: { id: CategoryId; className?: string; animated?: boolean }) {
  const reduce = useReducedMotion();
  const art = ART[id];
  const bob = animated && !reduce && STATIC === false ? { animate: { y: [0, -3, 0], rotate: [0, -4, 0, 4, 0] }, transition: { duration: 1.8, repeat: Infinity, ease: "easeInOut" as const } } : {};
  return (
    <motion.svg viewBox="0 0 64 64" className={cn("overflow-visible", className)} aria-hidden="true" focusable="false" {...bob}>
      {art.body}
      <Face y={art.face} blink={animated} />
    </motion.svg>
  );
}

/* ---------- Celebration shown after an expense is saved ---------- */

const CONFETTI = ["#a3e635", "#facc15", "#f472b6", "#22d3ee", "#f97316", "#4d7c0f"];

export function SaveCelebration({
  shown,
  onDone,
}: {
  shown: { category: CategoryId; amount: number; key: number } | null;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(onDone, 1900);
    return () => window.clearTimeout(t);
  }, [shown, onDone]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-0 z-50 grid place-items-center">
      <AnimatePresence>
        {shown && (
          <motion.div
            key={shown.key}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 320, damping: 18 }}
            className="relative"
          >
            {!reduce &&
              Array.from({ length: 22 }, (_, i) => {
                const a = (i / 22) * Math.PI * 2;
                const d = 110 + (i % 4) * 22;
                return (
                  <motion.span
                    key={i}
                    aria-hidden="true"
                    className="absolute top-1/2 left-1/2 block h-3 w-2 rounded-sm border border-lime-950"
                    style={{ backgroundColor: CONFETTI[i % CONFETTI.length] }}
                    initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
                    animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d + 40, rotate: 360 + i * 30, opacity: 0 }}
                    transition={{ duration: 1.4, ease: "easeOut" }}
                  />
                );
              })}
            <div className="brutal flex w-60 flex-col items-center rounded-3xl bg-card px-5 pt-3 pb-4 text-center">
              <motion.div
                animate={undefined}
                transition={{ duration: 0.9, ease: "easeOut" }}
              >
                <CategoryBuddy id={shown.category} className="size-20" />
              </motion.div>
              <p className="mt-1 text-lg font-extrabold">{t("saved")}</p>
              <p className="text-sm">
                <span className="font-semibold tabular-nums">{yen(shown.amount)}</span> · {CATEGORY_BY_ID[shown.category].label}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
