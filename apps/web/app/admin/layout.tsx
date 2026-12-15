import Link from "next/link";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="side-brand" href="/">pil<span>.</span></Link>
        <div className="side-label">PIL ADMINISTRATION</div>
        <nav className="side-nav" aria-label="Administration">
          <Link className="active" href="/admin/mail"><span className="nav-icon">✉</span>E-mail</Link>
        </nav>
        <div className="side-bottom">Global platformadministration<br />Kun for PIL-administratorer</div>
      </aside>
      <div>{children}</div>
    </div>
  );
}
