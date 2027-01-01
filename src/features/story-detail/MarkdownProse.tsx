import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizePreviewUrl } from './markdownSanitize';

const FENCE_RE = /^(\s*)(`{3,}|~{3,})/;
const ORDERED_ITEM_RE = /^(\s*)(\d+[.)])(\s+)/;
const LIST_ITEM_RE = /^(\s*)([-+*]|\d+[.)])(\s+)/;

/**
 * Display-only normalization for nested lists indented with 2 spaces under an
 * ordered list item (e.g. `1. Item\n  - Subitem`). CommonMark expects the
 * sublist to align with the parent item's content column (3+ spaces), so a
 * 2-space sublist is otherwise folded into the parent `<li>` text.
 *
 * IMPORTANT: Never pass the output of this function back into the editor or
 * API PATCH payload — raw stored Markdown must remain byte-for-byte lossless.
 */
export function normalizeSublistIndentForRender(source: string): string {
  if (!source) return source;
  const lines = source.split(/\r?\n/);
  const listStack: Array<{ indent: number; contentCol: number; ordered: boolean }> = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const normalized = lines.map((line) => {
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[2];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      return line;
    }
    if (inFence) return line;

    if (line.trim().length === 0) {
      return line;
    }

    const listMatch = LIST_ITEM_RE.exec(line);
    if (listMatch) {
      const indent = listMatch[1].length;
      const marker = listMatch[2];
      const trailingSpace = listMatch[3].length;
      const isOrdered = /^\d+[.)]$/.test(marker);

      // Pop any deeper or sibling list levels at or beyond this indent
      while (listStack.length > 0 && indent < listStack[listStack.length - 1].indent) {
        listStack.pop();
      }

      const parent = listStack[listStack.length - 1];
      let outputLine = line;
      let effectiveIndent = indent;

      if (
        parent &&
        parent.ordered &&
        indent >= parent.indent + 2 &&
        indent < parent.contentCol
      ) {
        // Bump 2-space sublist under an ordered item to its content column.
        effectiveIndent = parent.contentCol;
        outputLine = `${' '.repeat(effectiveIndent)}${line.slice(indent)}`;
      } else {
        while (listStack.length > 0 && listStack[listStack.length - 1].indent === effectiveIndent) {
          listStack.pop();
        }
      }

      const contentCol = effectiveIndent + marker.length + trailingSpace;
      listStack.push({ indent: effectiveIndent, contentCol, ordered: isOrdered });
      return outputLine;
    }

    // Non-list, non-blank line: reset deeper list context if dedented
    const leadingSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
    while (listStack.length > 0 && leadingSpaces < listStack[listStack.length - 1].contentCol) {
      // Check if this is an ordered item continuation line
      const orderedMatch = ORDERED_ITEM_RE.exec(line);
      if (orderedMatch) break;
      listStack.pop();
    }

    return line;
  });

  return normalized.join('\n');
}

export interface MarkdownProseProps {
  content: string;
  className?: string;
}

/**
 * Shared safe GFM Markdown renderer used by both the Story Description preview
 * pane and the Comments list.
 */
export function MarkdownProse({ content, className }: MarkdownProseProps) {
  const rendered = normalizeSublistIndentForRender(content);
  return (
    <div className={className ? `sd-prose ${className}` : 'sd-prose'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) =>
          sanitizePreviewUrl(url, key === 'src' ? 'image' : 'link')
        }
        components={{
          a: ({ href, children }) => {
            const safeHref = href ? sanitizePreviewUrl(href, 'link') : '';
            if (!safeHref) {
              return <span>{children}</span>;
            }
            const isExternal = /^https?:\/\//i.test(safeHref);
            return (
              <a
                href={safeHref}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            const safeSrc = src ? sanitizePreviewUrl(src, 'image') : '';
            if (!safeSrc) return null;
            return (
              <img
                src={safeSrc}
                alt={alt ?? ''}
                className="media-outline sd-prose-image"
              />
            );
          },
        }}
      >
        {rendered}
      </ReactMarkdown>
    </div>
  );
}
