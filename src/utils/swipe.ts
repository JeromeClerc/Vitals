/** Distance (px) avant de décider si le geste est horizontal ou vertical. */
export const SWIPE_AXIS_THRESHOLD = 10;
/** Part de la largeur à parcourir pour changer de page lors d'un geste lent. */
const DISTANCE_RATIO = 0.25;
/** Un geste rapide (px/ms) change de page même sur une courte distance. */
const FLICK_VELOCITY = 0.4;
const FLICK_MIN_DISTANCE = 30;

interface SwipeGesture {
  index: number;
  count: number;
  /** Déplacement horizontal en px (négatif = vers la gauche = page suivante). */
  deltaX: number;
  durationMs: number;
  width: number;
}

/** Retourne l'index de la page à afficher à la fin d'un geste horizontal. */
export function resolveSwipeIndex({
  index,
  count,
  deltaX,
  durationMs,
  width,
}: SwipeGesture): number {
  const distance = Math.abs(deltaX);
  const isFlick =
    distance >= FLICK_MIN_DISTANCE && distance / Math.max(durationMs, 1) >= FLICK_VELOCITY;
  if (!isFlick && distance < width * DISTANCE_RATIO) return index;
  const target = deltaX < 0 ? index + 1 : index - 1;
  return Math.min(count - 1, Math.max(0, target));
}
