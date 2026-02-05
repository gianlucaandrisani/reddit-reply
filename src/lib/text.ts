export function stripHtml(html: string): string {
  const withoutScripts = html.replace(/<script[\s\S]*?<\/script>/gi, " ");
  const withoutStyles = withoutScripts.replace(/<style[\s\S]*?<\/style>/gi, " ");
  const withoutTags = withoutStyles.replace(/<[^>]+>/g, " ");
  return withoutTags
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function clampText(text: string, maxLength = 12000): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength);
}

export function extractJson<T>(text: string): T | null {
  const direct = tryParseJson<T>(text.trim());
  if (direct) return direct;

  const objectStart = text.indexOf("{");
  const objectEnd = text.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    const slice = text.slice(objectStart, objectEnd + 1);
    const parsed = tryParseJson<T>(slice);
    if (parsed) return parsed;
  }

  const arrayStart = text.indexOf("[");
  const arrayEnd = text.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    const slice = text.slice(arrayStart, arrayEnd + 1);
    const parsed = tryParseJson<T>(slice);
    if (parsed) return parsed;
  }

  return null;
}

function tryParseJson<T>(payload: string): T | null {
  try {
    return JSON.parse(payload) as T;
  } catch {
    return null;
  }
}
