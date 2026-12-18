export interface EditorSelectionResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

export type LinePrefixFormat = '## ' | '### ' | '- ' | '> ';

function clampRange(
  contentLength: number,
  selectionStart: number,
  selectionEnd: number
): [number, number] {
  const start = Math.max(0, Math.min(selectionStart, contentLength));
  const end = Math.max(start, Math.min(selectionEnd, contentLength));
  return [start, end];
}

export function applyLinePrefixFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: LinePrefixFormat
): EditorSelectionResult {
  const [start, end] = clampRange(content.length, selectionStart, selectionEnd);
  const isHeading = prefix === '## ' || prefix === '### ';

  if (start === end) {
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const lineEndIdx = content.indexOf('\n', start);
    const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
    const line = content.slice(lineStart, lineEnd);

    let newLine: string;
    let delta: number;

    if (line.startsWith(prefix)) {
      newLine = line.slice(prefix.length);
      delta = -prefix.length;
    } else if (isHeading && /^#{1,6}\s+/.test(line)) {
      const matched = line.match(/^#{1,6}\s+/)![0];
      newLine = prefix + line.slice(matched.length);
      delta = prefix.length - matched.length;
    } else {
      newLine = prefix + line;
      delta = prefix.length;
    }

    const nextContent = content.slice(0, lineStart) + newLine + content.slice(lineEnd);
    const nextCursor = Math.max(lineStart, start + delta);
    return {
      content: nextContent,
      selectionStart: nextCursor,
      selectionEnd: nextCursor,
    };
  }

  const effectiveEnd = content[end - 1] === '\n' && end > start ? end - 1 : end;
  const blockStart = content.lastIndexOf('\n', start - 1) + 1;
  const blockEndIdx = content.indexOf('\n', effectiveEnd);
  const blockEnd = blockEndIdx === -1 ? content.length : blockEndIdx;
  const lines = content.slice(blockStart, blockEnd).split('\n');
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);

  if (nonEmptyLines.length === 0) {
    const nextContent = content.slice(0, blockStart) + prefix + content.slice(blockEnd);
    const nextCursor = blockStart + prefix.length;
    return {
      content: nextContent,
      selectionStart: nextCursor,
      selectionEnd: nextCursor,
    };
  }

  const allHavePrefix = nonEmptyLines.every((l) => l.startsWith(prefix));
  const nextLines = lines.map((l) => {
    if (l.trim().length === 0) return l;
    if (allHavePrefix) return l.slice(prefix.length);
    if (isHeading && /^#{1,6}\s+/.test(l)) {
      return prefix + l.replace(/^#{1,6}\s+/, '');
    }
    if (!l.startsWith(prefix)) return prefix + l;
    return l;
  });

  const replaced = nextLines.join('\n');
  const nextContent = content.slice(0, blockStart) + replaced + content.slice(blockEnd);
  return {
    content: nextContent,
    selectionStart: blockStart,
    selectionEnd: blockStart + replaced.length,
  };
}

export function applyBlockWrapFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  openLine: string,
  closeLine: string
): EditorSelectionResult {
  const [start, end] = clampRange(content.length, selectionStart, selectionEnd);
  const needLeadingNl = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
  const needTrailingNl = end < content.length && content[end] !== '\n' ? '\n' : '';
  const selected = content.slice(start, end);

  const openPart = `${needLeadingNl}${openLine}\n`;
  const closePart = `\n${closeLine}${needTrailingNl}`;
  const nextContent =
    content.slice(0, start) + openPart + selected + closePart + content.slice(end);
  const innerStart = start + openPart.length;
  const innerEnd = innerStart + selected.length;

  return {
    content: nextContent,
    selectionStart: innerStart,
    selectionEnd: innerEnd,
  };
}

export function insertSnippetAtSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string
): EditorSelectionResult {
  const [start, end] = clampRange(content.length, selectionStart, selectionEnd);
  const nextContent = content.slice(0, start) + snippet + content.slice(end);
  const nextPos = start + snippet.length;
  return {
    content: nextContent,
    selectionStart: nextPos,
    selectionEnd: nextPos,
  };
}
