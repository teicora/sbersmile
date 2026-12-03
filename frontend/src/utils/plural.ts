export function pluralRu(count: number, forms: [string, string, string]): string {
  const abs = Math.abs(Math.trunc(count)) % 100;
  const tail = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (tail === 1) return forms[0];
  if (tail >= 2 && tail <= 4) return forms[1];
  return forms[2];
}
