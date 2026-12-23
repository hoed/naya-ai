import React from "react";

const SAFE_URL_REGEX = /^https?:\/\//i;

// Source string used to instantiate a fresh RegExp per renderInline call
// (reusing a single global /g RegExp recursively resets lastIndex and causes an infinite loop)
const INLINE_TOKEN_SOURCE =
  "(\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)|\\*\\*\\*([^*]+)\\*\\*\\*|\\*\\*([^*]+)\\*\\*|\\*([^*\\n]+)\\*|`([^`\\n]+)`|(https?:\\/\\/[^\\s<>\"')]+))";

const stripTrailingPunctuation = (url: string): { cleanUrl: string; trailing: string } => {
  const match = url.match(/^(.*?)([.,;:!?]+)$/);
  if (!match) return { cleanUrl: url, trailing: "" };
  return { cleanUrl: match[1], trailing: match[2] };
};

const renderInline = (text: string, keyPrefix: string, depth = 0): React.ReactNode[] => {
  if (depth > 3) return [text];

  const regex = new RegExp(INLINE_TOKEN_SOURCE, "g");
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${tokenIdx++}`;

    if (match[2] && match[3]) {
      // [label](url)
      const href = match[3];
      if (SAFE_URL_REGEX.test(href)) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 decoration-current/60 hover:opacity-80 font-medium break-words"
          >
            {match[2]}
          </a>
        );
      } else {
        nodes.push(match[0]);
      }
    } else if (match[4]) {
      // ***bold italic***
      nodes.push(
        <strong key={key} className="font-bold">
          <em className="italic">{renderInline(match[4], `${key}-bi`, depth + 1)}</em>
        </strong>
      );
    } else if (match[5]) {
      // **bold**
      nodes.push(
        <strong key={key} className="font-bold">
          {renderInline(match[5], `${key}-b`, depth + 1)}
        </strong>
      );
    } else if (match[6]) {
      // *italic*
      nodes.push(
        <em key={key} className="italic">
          {renderInline(match[6], `${key}-i`, depth + 1)}
        </em>
      );
    } else if (match[7]) {
      // `code`
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-black/15 dark:bg-white/10 text-xs font-mono"
        >
          {match[7]}
        </code>
      );
    } else if (match[8]) {
      // Bare URL
      const { cleanUrl, trailing } = stripTrailingPunctuation(match[8]);
      nodes.push(
        <React.Fragment key={key}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 decoration-current/60 hover:opacity-80 font-medium break-all"
          >
            {cleanUrl}
          </a>
          {trailing}
        </React.Fragment>
      );
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
};

export const FormattedMessageContent: React.FC<{ content: string }> = React.memo(({ content }) => {
  const lines = content.split("\n");

  return (
    <div className="text-sm leading-relaxed space-y-1 break-words">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`line-${index}`} className="h-1.5" />;
        }

        // Heading ### or ## or #
        const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p key={`line-${index}`} className="font-bold pt-1">
              {renderInline(headingMatch[1], `h-${index}`)}
            </p>
          );
        }

        // Bullet list: "* item" or "- item"
        const bulletMatch = line.match(/^(\s*)[*-]\s+(.+)$/);
        if (bulletMatch) {
          const indentLevel = Math.min(Math.floor(bulletMatch[1].length / 2), 3);
          return (
            <div
              key={`line-${index}`}
              className="flex items-start gap-2"
              style={{ paddingLeft: `${indentLevel * 12}px` }}
            >
              <span className="select-none leading-relaxed">•</span>
              <span className="flex-1">{renderInline(bulletMatch[2], `li-${index}`)}</span>
            </div>
          );
        }

        return (
          <p key={`line-${index}`} className="whitespace-pre-wrap">
            {renderInline(line, `p-${index}`)}
          </p>
        );
      })}
    </div>
  );
});

FormattedMessageContent.displayName = "FormattedMessageContent";
