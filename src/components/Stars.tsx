import { starText } from '../game/stars';

interface StarsProps {
  stars: number;
  className?: string;
  label?: string;
}

/** 用像素风星星展示 0–3 星。 */
export function Stars({ stars, className = '', label }: StarsProps) {
  const filled = Math.max(0, Math.min(3, Math.round(stars)));
  return (
    <span
      className={`stars ${className}`}
      aria-label={label ?? `星级 ${filled} / 3`}
      title={label ?? `${filled} 星`}
    >
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < filled ? 'star star--on' : 'star star--off'} aria-hidden="true">
          {i < filled ? '★' : '☆'}
        </span>
      ))}
    </span>
  );
}

export { starText };
