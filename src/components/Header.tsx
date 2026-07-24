import { SAIZERIYA_LOGO_URL } from "../branding";

export function Header() {
  return (
    <header className="app-header">
      <img className="brand-mark" src={SAIZERIYA_LOGO_URL} alt="サイゼリヤ" />
    </header>
  );
}
