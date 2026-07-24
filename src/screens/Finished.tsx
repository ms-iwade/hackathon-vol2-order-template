import type { CommittedItem } from "../domain/types";
import { Header } from "../components/Header";

interface Props {
  course: CommittedItem[];
  onReset: () => void;
}

export function Finished({ course, onReset }: Props) {
  const total = course.reduce((s, c) => s + c.item.price, 0);
  return (
    <div className="screen finished" data-testid="finished">
      <Header />
      <h1>コース、完走しました</h1>
      <ol className="dish-list">
        {course.map((c, i) => (
          <li key={i}>
            {c.item.name}（{c.item.price}円）
          </li>
        ))}
      </ol>
      <p className="grand-total">合計 {total}円</p>
      <button type="button" data-testid="reset-button" onClick={onReset}>
        最初から
      </button>
    </div>
  );
}
