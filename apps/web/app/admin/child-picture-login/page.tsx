"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ChildPictureLoginControl from "../../../components/child-picture-login-control";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type Student = { id: string; displayName: string | null; email: string | null };
type StudentResult = { users: Student[] };

export default function AdminChildPictureLoginPage() {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<Me>("/me")
      .then((me) => {
        if (!active) return null;
        if (me.user.role !== "PIL_ADMIN") {
          router.replace(destinationForMe(me));
          return null;
        }
        return apiFetch<StudentResult>("/admin/users?role=STUDENT&status=ACTIVE&page=1");
      })
      .then((result) => {
        if (!active || !result) return;
        setStudents(result.users);
        setSelectedId(result.users[0]?.id ?? "");
      })
      .catch(() => { if (active) setError("Elevlisten kunne ikke hentes."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  const selected = students.find((student) => student.id === selectedId);

  return (
    <main className="main-area" style={{ maxWidth: 1120 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Billedlogin for børn</h1>
          <p className="page-sub">Vælg en elev og aktivér et separat billedlogin. Kun aktive elevkonti vises.</p>
        </div>
        <Link className="text-link" href="/admin">Tilbage til PIL-admin</Link>
      </header>
      {loading && <p role="status">Henter elever…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && (
        <>
          <label className="account-form" htmlFor="child-picture-student">
            <span className="form-label">Elev</span>
            <select id="child-picture-student" className="form-input" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              {students.map((student) => <option key={student.id} value={student.id}>{student.displayName ?? student.email ?? "Uden navn"}</option>)}
            </select>
          </label>
          {selected ? <ChildPictureLoginControl studentId={selected.id} studentName={selected.displayName ?? selected.email ?? "elev"} /> : <p className="empty-state">Der er ingen aktive elevkonti.</p>}
        </>
      )}
    </main>
  );
}
