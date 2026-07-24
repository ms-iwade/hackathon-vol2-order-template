import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

export interface SwipeState {
  dx: number; // 中心からの横移動量(px)
  dragging: boolean;
}

interface Handlers {
  onPointerDown: (e: ReactPointerEvent) => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onPointerUp: (e: ReactPointerEvent) => void;
}

// 横ドラッグを検出し、閾値を超えて離したら onDecide(dir) を呼ぶ。
// 閾値未満なら中央へ戻す（dx=0）。
export function useSwipe(
  onDecide: (dir: "like" | "nope") => void,
  threshold = 120,
): { state: SwipeState; handlers: Handlers } {
  const [state, setState] = useState<SwipeState>({ dx: 0, dragging: false });
  const startX = useRef(0);

  return {
    state,
    handlers: {
      onPointerDown: (e) => {
        startX.current = e.clientX;
        setState({ dx: 0, dragging: true });
        (e.target as Element).setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e) => {
        setState((s) => (s.dragging ? { ...s, dx: e.clientX - startX.current } : s));
      },
      onPointerUp: () => {
        setState((s) => {
          if (s.dx > threshold) onDecide("like");
          else if (s.dx < -threshold) onDecide("nope");
          return { dx: 0, dragging: false };
        });
      },
    },
  };
}
