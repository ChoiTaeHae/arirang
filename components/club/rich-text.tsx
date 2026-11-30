import { Fragment, type ReactNode } from "react";

/**
 * 에이전트 문구의 `**굵게**`와 http(s) 주소를 해석한다 (DESIGN.md 6장 링크, 7장 문장 속 굵게).
 * 줄바꿈은 감싸는 요소의 `whitespace-pre-line`으로 처리.
 */
export function RichText({ text }: { text: string }) {
  const pieces = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {pieces.map((piece, i) =>
        piece.startsWith("**") && piece.endsWith("**") ? (
          <strong key={i} className="font-[650] text-ink">
            {linkify(piece.slice(2, -2))}
          </strong>
        ) : (
          <Fragment key={i}>{linkify(piece)}</Fragment>
        ),
      )}
    </>
  );
}

/** 주소 = http(s):// 부터 주소에 쓰는 ASCII 글자까지 (바로 붙은 한글 "…입니다"·괄호는 주소에서 뺌) */
const URL_RE = /(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'*+,;=%]+)/g;
/** 주소 끝에 붙은 문장부호는 주소에서 뺀다 ("…/join-form." → 마침표는 글자로) */
const TRAILING = /[.,!?;:'"’”。、]+$/;
/** 화면에 보이는 주소 최대 길이 (넘으면 …) */
const MAX_LABEL = 32;

function linkify(text: string): ReactNode {
  const parts = text.split(URL_RE);
  if (parts.length === 1) return text;
  return parts.map((part, i) => {
    if (i % 2 === 0) return part ? <Fragment key={i}>{part}</Fragment> : null;
    const trail = part.match(TRAILING)?.[0] ?? "";
    const href = trail ? part.slice(0, -trail.length) : part;
    return (
      <Fragment key={i}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={href}
          className="break-all text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink"
        >
          {shortUrl(href)}
        </a>
        {trail}
      </Fragment>
    );
  });
}

/** "https://example.com/arirang/join-form" → "example.com/arirang/join-form", 길면 앞부분 + … */
export function shortUrl(href: string): string {
  let label = href.replace(/^https?:\/\//, "").replace(/^www\./, "");
  label = label.replace(/\/$/, "");
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}
