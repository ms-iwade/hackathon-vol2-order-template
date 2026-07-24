import type { CommittedItem } from "../domain/types";
import { Header } from "../components/Header";

interface Props {
  course: CommittedItem[];
  onStart: () => void;
  onRetry: () => void;
}

export function CourseReady({ course, onStart, onRetry }: Props) {
  const total = course.reduce((s, c) => s + c.item.price, 0);

  return (
    <div className="screen course-ready" data-testid="course-ready">
      <Header />
      <h1>コースが完成しました</h1>
      <ol className="dish-list">
        {course.map((c, i) => (
          <li key={i}>
            {c.item.name}（{c.item.price}円）
          </li>
        ))}
      </ol>
      <p className="grand-total">合計 {total}円</p>
      <button
        type="button"
        className="primary-cta"
        data-testid="course-ready-confirm"
        onClick={onStart}
      >
        注文をはじめる
      </button>
      <button
        type="button"
        className="secondary"
        data-testid="course-ready-retry"
        onClick={onRetry}
      >
        やり直す
      </button>
    </div>
  );
}
