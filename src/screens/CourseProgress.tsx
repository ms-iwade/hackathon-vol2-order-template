import { useEffect } from "react";
import type { CommittedItem } from "../domain/types";
import { useCourseRunner, type DishState } from "../orders/runner";
import { Header } from "../components/Header";

const STATUS_LABEL: Record<DishState["status"], string> = {
  PENDING: "待機",
  PLACED: "受付待ち",
  ACCEPTED: "受付済み",
  COOKING: "調理中",
  SERVED: "提供済み",
  ERROR: "エラー（止まっています）",
};

interface Props {
  course: CommittedItem[];
  onAllDone: () => void;
}

export function CourseProgress({ course, onAllDone }: Props) {
  const { dishes, allDone } = useCourseRunner(course);

  useEffect(() => {
    if (allDone) onAllDone();
  }, [allDone, onAllDone]);

  return (
    <div className="screen course-progress" data-testid="course-progress">
      <Header />
      <h1>コース進行中</h1>
      <ol className="dish-list">
        {dishes.map((d) => (
          <li key={d.index} className={`dish status-${d.status}`} data-testid="dish-row">
            <span className="dish-name">{d.item.item.name}</span>
            <span className="dish-status-group">
              {d.status === "COOKING" && (
                <span className="cooking-anim" aria-hidden="true">
                  <span className="steam" />
                  <span className="steam" />
                  <span className="steam" />
                  <span className="pot">🍳</span>
                </span>
              )}
              <span className="dish-status">{STATUS_LABEL[d.status]}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
