/**
 * Built-in categories have translations under `categories.*`.
 * Folder-specific custom categories are user data, so they are shown as-is
 * instead of leaking the raw translation key.
 */
export function getCategoryLabel(
  t: (key: string, params?: Record<string, string | number | undefined>) => string,
  category: string,
): string {
  if (!category) return '';
  const key = `categories.${category}`;
  const translated = t(key);
  return translated === key ? category : translated;
}
