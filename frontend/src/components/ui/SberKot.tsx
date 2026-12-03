export type SberKotMood =
  | 'happy'
  | 'cozy'
  | 'hearts'
  | 'newyear'
  | 'cool'
  | 'facepalm'
  | 'thumbsup'
  | 'charity';

interface SberKotProps {
  mood: SberKotMood;
  className?: string;
  alt?: string;
}

const LABELS: Record<SberKotMood, string> = {
  happy: 'СберКот подмигивает',
  cozy: 'СберКот в зимнем пледе',
  hearts: 'СберКот с сердечками',
  newyear: 'Новогодний СберКот',
  cool: 'СберКот в очках',
  facepalm: 'СберКот переживает за стрик',
  thumbsup: 'СберКот показывает класс',
  charity: 'Добрый СберКот',
};

export function SberKot({ mood, className = 'w-20 h-20', alt }: SberKotProps) {
  return (
    <img
      src={`/mascots/${mood}.png`}
      alt={alt ?? LABELS[mood]}
      draggable={false}
      className={`object-contain select-none pointer-events-none ${className}`}
    />
  );
}
