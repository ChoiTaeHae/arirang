import { Fragment } from "react";

/**
 * 에이전트 문구의 `**굵게**`만 해석한다 (DESIGN.md 7장: 근거는 문장 속 굵게).
 * 줄바꿈은 감싸는 요소의 `whitespace-pre-line`으로 처리.
 */
export function RichText({ text }: { text: string }) {
  const pieces = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {pieces.map((piece, i) =>
        piece.startsWith("**") && piece.endsWith("**") ? (
          <strong key={i} className="font-[650] text-ink">
            {piece.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{piece}</Fragment>
        ),
      )}
    </>
  );
}
