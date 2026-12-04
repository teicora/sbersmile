export interface RussianCity {
  code: string;
  name: string;
  region: string;
  aliases?: string[];
}

export const RUSSIAN_CITIES: readonly RussianCity[] = [
  { code: 'yakutsk', name: 'Якутск', region: 'Республика Саха (Якутия)', aliases: ['саха', 'якутия'] },
  { code: 'moscow', name: 'Москва', region: 'Москва и область', aliases: ['мск'] },
  { code: 'spb', name: 'Санкт-Петербург', region: 'Северо-Запад', aliases: ['спб', 'питер', 'ленинград'] },
  { code: 'kazan', name: 'Казань', region: 'Республика Татарстан', aliases: ['татарстан'] },
  { code: 'ekaterinburg', name: 'Екатеринбург', region: 'Свердловская область', aliases: ['екб', 'урал'] },
  { code: 'novosibirsk', name: 'Новосибирск', region: 'Новосибирская область', aliases: ['нск', 'сибирь'] },
  { code: 'vladivostok', name: 'Владивосток', region: 'Приморский край', aliases: ['приморье', 'дв'] },
  { code: 'khabarovsk', name: 'Хабаровск', region: 'Хабаровский край', aliases: ['дальний восток', 'дв'] },
  { code: 'irkutsk', name: 'Иркутск', region: 'Иркутская область', aliases: ['байкал'] },
  { code: 'krasnoyarsk', name: 'Красноярск', region: 'Красноярский край', aliases: ['сибирь'] },
  { code: 'nizhny_novgorod', name: 'Нижний Новгород', region: 'Нижегородская область', aliases: ['нн', 'нижний'] },
  { code: 'samara', name: 'Самара', region: 'Самарская область', aliases: ['поволжье'] },
  { code: 'ufa', name: 'Уфа', region: 'Республика Башкортостан', aliases: ['башкирия'] },
  { code: 'krasnodar', name: 'Краснодар', region: 'Краснодарский край', aliases: ['кубань', 'юг'] },
  { code: 'sochi', name: 'Сочи', region: 'Краснодарский край', aliases: ['адлер', 'юг'] },
  { code: 'rostov', name: 'Ростов-на-Дону', region: 'Ростовская область', aliases: ['ростов', 'дон'] },
  { code: 'chelyabinsk', name: 'Челябинск', region: 'Челябинская область', aliases: ['урал'] },
  { code: 'omsk', name: 'Омск', region: 'Омская область', aliases: ['сибирь'] },
  { code: 'perm', name: 'Пермь', region: 'Пермский край', aliases: ['прикамье', 'урал'] },
  { code: 'voronezh', name: 'Воронеж', region: 'Воронежская область', aliases: ['черноземье'] },
  { code: 'volgograd', name: 'Волгоград', region: 'Волгоградская область', aliases: ['волга'] },
  { code: 'tyumen', name: 'Тюмень', region: 'Тюменская область', aliases: ['сибирь'] },
  { code: 'kaliningrad', name: 'Калининград', region: 'Калининградская область', aliases: ['балтика'] },
  { code: 'tomsk', name: 'Томск', region: 'Томская область', aliases: ['сибирь'] },
  { code: 'yuzhno_sakhalinsk', name: 'Южно-Сахалинск', region: 'Сахалинская область', aliases: ['сахалин'] },
] as const;

export const POPULAR_CITY_CODES = [
  'yakutsk',
  'moscow',
  'spb',
  'kazan',
  'novosibirsk',
  'vladivostok',
] as const;

export function findCityByCode(code: string): RussianCity {
  return RUSSIAN_CITIES.find((c) => c.code === code) ?? RUSSIAN_CITIES[0];
}
