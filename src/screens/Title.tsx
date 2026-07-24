import { SAIZERIYA_LOGO_URL } from "../branding";

interface Props {
  onStart: () => void;
}

export function Title({ onStart }: Props) {
  return (
    <div
      className="screen title-screen"
      data-testid="title-screen"
      role="button"
      tabIndex={0}
      onClick={onStart}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onStart();
      }}
    >
      <img className="title-logo" src={SAIZERIYA_LOGO_URL} alt="サイゼリヤ" />
      <p className="title-hint">画面をタップしてはじめる</p>
    </div>
  );
}
