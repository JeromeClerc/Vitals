import React, { useRef, useState } from 'react';
import type { MobileDashboardSlide } from '../../types';
import { resolveSwipeIndex, SWIPE_AXIS_THRESHOLD } from '../../utils/swipe';

interface MobileDashboardProps {
  activeSlide: MobileDashboardSlide;
  onSelectSlide: (slide: MobileDashboardSlide) => void;
  slides: Record<MobileDashboardSlide, React.ReactNode>;
}

const SLIDES: Array<{ id: MobileDashboardSlide; label: string }> = [
  { id: 'weekly', label: 'Semainier' },
  { id: 'overview', label: 'État général' },
  { id: 'stats', label: 'Statistiques' },
];

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  isHorizontal: boolean;
}

/**
 * Dashboard mobile (bouton « Accueil ») : trois pages accessibles par swipe
 * gauche/droite, avec un indicateur à points (point actif allongé).
 */
export const MobileDashboard: React.FC<MobileDashboardProps> = ({
  activeSlide,
  onSelectSlide,
  slides,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  // null = aucun geste horizontal en cours (les transitions sont alors actives)
  const [dragX, setDragX] = useState<number | null>(null);

  const activeIndex = SLIDES.findIndex((slide) => slide.id === activeSlide);

  const goTo = (index: number) => {
    if (index === activeIndex) return;
    onSelectSlide(SLIDES[index].id);
    // Les pages ont des hauteurs différentes : la nouvelle s'affiche depuis le haut.
    window.scrollTo({ top: 0 });
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: event.timeStamp,
      isHorizontal: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;

    if (!gesture.isHorizontal) {
      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < SWIPE_AXIS_THRESHOLD) return;
      if (Math.abs(deltaX) <= Math.abs(deltaY)) {
        gestureRef.current = null; // défilement vertical : géré par le navigateur
        return;
      }
      gesture.isHorizontal = true;
    }

    // Résistance élastique aux extrémités
    const isPastEdge =
      (activeIndex === 0 && deltaX > 0) ||
      (activeIndex === SLIDES.length - 1 && deltaX < 0);
    setDragX(isPastEdge ? deltaX * 0.25 : deltaX);
  };

  const handlePointerUp = (event: React.PointerEvent) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setDragX(null);
    if (!gesture.isHorizontal) return;
    goTo(
      resolveSwipeIndex({
        index: activeIndex,
        count: SLIDES.length,
        deltaX: event.clientX - gesture.startX,
        durationMs: event.timeStamp - gesture.startTime,
        width: viewportRef.current?.clientWidth ?? window.innerWidth,
      })
    );
  };

  const handlePointerCancel = () => {
    gestureRef.current = null;
    setDragX(null);
  };

  return (
    <section aria-label="Dashboard">
      <div className="mb-1 flex items-center justify-center">
        {SLIDES.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => goTo(index)}
              aria-label={slide.label}
              aria-current={isActive ? 'true' : undefined}
              className="group flex h-7 items-center px-1.5 focus:outline-none"
            >
              <span
                className={`h-2 rounded-full transition-all duration-300 group-focus-visible:ring-2 group-focus-visible:ring-sky-500/50 motion-reduce:transition-none ${
                  isActive
                    ? 'w-6 bg-sky-600 dark:bg-sky-400'
                    : 'w-2 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* touch-pan-y : le navigateur garde le défilement vertical, l'horizontal nous revient */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative -mx-3 min-h-[calc(100dvh-18rem)] touch-pan-y overflow-hidden"
      >
        {SLIDES.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            // Seule la page active est dans le flux : elle fixe la hauteur du Dashboard.
            <div
              key={slide.id}
              {...(isActive ? {} : { inert: '' })}
              style={{
                transform: `translateX(calc(${(index - activeIndex) * 100}% + ${dragX ?? 0}px))`,
              }}
              className={`px-3 pb-1 ${isActive ? 'relative' : 'absolute inset-x-0 top-0'} ${
                dragX === null
                  ? 'transition-transform duration-300 ease-out motion-reduce:transition-none'
                  : ''
              }`}
            >
              <div className="min-h-[calc(100dvh-18.5rem)] rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {slides[slide.id]}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
