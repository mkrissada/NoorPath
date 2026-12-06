const DATA_IMAGE_SEGMENT_RE = /(data:image\/[^)\s\]]+)/gi;

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchRegex(find: string, caseSensitive: boolean, global: boolean): RegExp {
  const flags = `${global ? 'g' : ''}${caseSensitive ? '' : 'i'}`;
  return new RegExp(escapeRegExp(find), flags);
}

function splitPreservingDataImages(text: string): Array<{ isImageData: boolean; value: string }> {
  const parts = text.split(DATA_IMAGE_SEGMENT_RE);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => ({
      isImageData: /^data:image\//i.test(p),
      value: p,
    }));
}

export function countTextOccurrences(
  text: string,
  find: string,
  caseSensitive = false
): number {
  if (!find) return 0;
  const segments = splitPreservingDataImages(text);
  const re = buildSearchRegex(find, caseSensitive, true);
  let total = 0;
  for (const seg of segments) {
    if (seg.isImageData) continue;
    re.lastIndex = 0;
    const matches = seg.value.match(re);
    if (matches) total += matches.length;
  }
  return total;
}

export function replaceAllOccurrences(
  text: string,
  find: string,
  replaceWith: string,
  options?: { caseSensitive?: boolean }
): { result: string; count: number } {
  if (!find) return { result: text, count: 0 };
  const caseSensitive = Boolean(options?.caseSensitive);
  const segments = splitPreservingDataImages(text);
  const re = buildSearchRegex(find, caseSensitive, true);

  let count = 0;
  const result = segments
    .map((seg) => {
      if (seg.isImageData) return seg.value;
      re.lastIndex = 0;
      return seg.value.replace(re, () => {
        count += 1;
        return replaceWith;
      });
    })
    .join('');

  return { result, count };
}

export function replaceFirstOccurrence(
  text: string,
  find: string,
  replaceWith: string,
  options?: { caseSensitive?: boolean }
): { result: string; replaced: boolean } {
  if (!find) return { result: text, replaced: false };
  const caseSensitive = Boolean(options?.caseSensitive);
  const segments = splitPreservingDataImages(text);
  const re = buildSearchRegex(find, caseSensitive, false);

  let replaced = false;
  const result = segments
    .map((seg) => {
      if (seg.isImageData || replaced) return seg.value;
      re.lastIndex = 0;
      return seg.value.replace(re, () => {
        replaced = true;
        return replaceWith;
      });
    })
    .join('');

  return { result, replaced };
}
