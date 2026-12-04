export type MiniGameIconKey =
  | 'sberjump'
  | 'catch-luchiki'
  | 'match3'
  | 'blitz-quiz'
  | 'eco-sort'
  | 'cat-run'
  | 'fin-memory'
  | 'charity-wheel';

export type MiniGameMode = 'tap-rush' | 'memory' | 'quiz';

export interface MiniGameQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface MiniGameDefinition {
  id: string;
  title: string;
  tagline: string;
  rewardLuchiki: number;
  icon: MiniGameIconKey;
  mode: MiniGameMode;
  defaultCompleted?: boolean;
  targetTaps?: number;
  quiz?: MiniGameQuiz;
}

export const MINI_GAMES: MiniGameDefinition[] = [
  {
    id: 'sber-jump',
    title: 'СберПрыг',
    tagline: 'Помоги СберКоту перепрыгнуть через препятствия',
    rewardLuchiki: 15,
    icon: 'sberjump',
    mode: 'tap-rush',
    targetTaps: 5,
  },
  {
    id: 'luchiki-catch',
    title: 'Лови лучи',
    tagline: 'Поймай сияющие лучики на лету',
    rewardLuchiki: 20,
    icon: 'catch-luchiki',
    mode: 'tap-rush',
    defaultCompleted: true,
    targetTaps: 6,
  },
  {
    id: 'match-three',
    title: '3 в ряд',
    tagline: 'Найди три одинаковые пары символов СберУлыбки',
    rewardLuchiki: 20,
    icon: 'match3',
    mode: 'memory',
  },
  {
    id: 'blitz-quiz',
    title: 'Блиц-квиз',
    tagline: 'Один быстрый вопрос об оплате улыбкой',
    rewardLuchiki: 10,
    icon: 'blitz-quiz',
    mode: 'quiz',
    quiz: {
      question: 'Сколько улыбок в неделю нужно, чтобы не потерять текущий стрик чистоты?',
      options: ['Минимум 1 улыбка', 'Только 5 подряд', 'Не меньше 10'],
      correctIndex: 0,
      explanation: 'Достаточно одной оплаты улыбкой в неделю, чтобы сохранить стрик и множитель.',
    },
  },
  {
    id: 'eco-sort',
    title: 'Эко-сбор',
    tagline: 'Быстро отсортируй полезные находки для города',
    rewardLuchiki: 15,
    icon: 'eco-sort',
    mode: 'tap-rush',
    targetTaps: 5,
  },
  {
    id: 'cat-run',
    title: 'Кот-бегун',
    tagline: 'Собери следы добра на утренней пробежке',
    rewardLuchiki: 15,
    icon: 'cat-run',
    mode: 'tap-rush',
    targetTaps: 5,
  },
  {
    id: 'fin-memory',
    title: 'Память',
    tagline: 'Тренируй внимание и открывай парные карточки',
    rewardLuchiki: 15,
    icon: 'fin-memory',
    mode: 'memory',
    defaultCompleted: true,
  },
  {
    id: 'charity-quiz',
    title: 'Добро-квиз',
    tagline: 'Вопрос о благотворительных округленях в СберУлыбке',
    rewardLuchiki: 10,
    icon: 'charity-wheel',
    mode: 'quiz',
    quiz: {
      question: 'Куда идут округления с покупок улыбкой в проекте «СберУлыбка»?',
      options: ['На проекты помощи в вашем регионе', 'На комиссию банка', 'Сгорают в конце месяца'],
      correctIndex: 0,
      explanation: 'Каждое округление поддерживает выбранные благотворительные инициативы.',
    },
  },
];

export const FEATURED_MINI_GAMES_COUNT = 4;

export function getTodayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `sbersmile_v2_minigames_done_${year}-${month}-${day}`;
}

export function loadCompletedMiniGamesToday(): Set<string> {
  const defaults = MINI_GAMES.filter((g) => g.defaultCompleted).map((g) => g.id);
  try {
    const raw = localStorage.getItem(getTodayKey());
    if (!raw) return new Set(defaults);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set(defaults);
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set(defaults);
  }
}

export function saveCompletedMiniGamesToday(ids: Set<string>): void {
  try {
    localStorage.setItem(getTodayKey(), JSON.stringify(Array.from(ids)));
  } catch {
    return;
  }
}
