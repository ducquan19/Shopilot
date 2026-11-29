import { splitNumbers } from "../answer-format";

/** Answer sentence with numbers in bold. */
export function AnswerText({ text }: { text: string }) {
  return (
    <p>
      {splitNumbers(text).map((segment, index) =>
        segment.number ? <strong key={index}>{segment.text}</strong> : segment.text,
      )}
    </p>
  );
}
