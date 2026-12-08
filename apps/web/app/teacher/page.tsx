"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import LevelsOverview from "../levels-overview";

type Student = { name: string; initials: string; level: number; target: number; area: string; progress: number; status: "I god udvikling" | "Kræver opmærksomhed" | "Stabil"; last: string };
const initialStudents: Student[] = [
  {name:"Alma Jensen",initials:"AJ",level:3,target:4,area:"Bladspil",progress:72,status:"I god udvikling",last:"I går"},
  {name:"William Sørensen",initials:"WS",level:2,target:3,area:"Skalaer & teknik",progress:48,status:"Kræver opmærksomhed",last:"For 3 dage siden"},
  {name:"Freja Nielsen",initials:"FN",level:5,target:6,area:"Repertoire",progress:84,status:"I god udvikling",last:"I dag"},
  {name:"Noah Larsen",initials:"NL",level:1,target:2,area:"Koordination",progress:35,status:"Stabil",last:"I går"},
];
const filters = ["Alle", "I god udvikling", "Kræver opmærksomhed"];

export default function TeacherPage() {
  const [filter,setFilter]=useState("Alle");
  const [students]=useState(initialStudents);
  const [composer,setComposer]=useState(false);
  const [saved,setSaved]=useState(false);
  const [showLevels,setShowLevels]=useState(false);
  const visible=useMemo(()=>filter==="Alle"?students:students.filter(s=>s.status===filter),[filter,students]);
  return <div className="app-shell">
    <aside className="sidebar">
      <Link href="/" className="side-brand">pil<span>.</span></Link>
      <div className="side-label">UNDERVISNING</div>
      <nav className="side-nav">
        <Link className="active" href="/teacher"><span className="nav-icon">⌂</span><span className="nav-text">Overblik</span></Link>
        <Link href="#elever"><span className="nav-icon">♙</span><span className="nav-text">Mine elever</span></Link>
        <Link href="#lektier"><span className="nav-icon">▤</span><span className="nav-text">Lektier</span></Link>
        <Link href="#niveauer"><span className="nav-icon">↗</span><span className="nav-text">Niveauer</span></Link>
      </nav>
      <div className="side-bottom">Lærerarbejdsplads<br/>Eksempelprofil · demo</div>
    </aside>
    <main className="main-area">
      <header className="page-head"><div><span className="demo-note">DEMO · EKSEMPELDATA</span><h1>Godmorgen, Maria</h1><p className="page-sub">Her er overblikket over dine elever og deres næste skridt.</p></div><div className="head-actions"><button className="icon-button" aria-label="Notifikationer">♧</button><div className="avatar">ML</div></div></header>
      <section className="grid-4">
        <div className="stat-card"><div className="stat-label">Aktive elever</div><div className="stat-value">12</div><div className="stat-foot">På tværs af niveau 1–6</div></div>
        <div className="stat-card"><div className="stat-label">Aktive lektier</div><div className="stat-value">18</div><div className="stat-foot">Fordelt på 12 elever</div></div>
        <div className="stat-card"><div className="stat-label">Øvesessioner denne uge</div><div className="stat-value">34</div><div className="stat-foot positive">↑ 6 fra sidste uge</div></div>
        <div className="stat-card"><div className="stat-label">Kræver opmærksomhed</div><div className="stat-value">2</div><div className="stat-foot">Elever med mål, der står stille</div></div>
      </section>
      <section className="panel" id="elever">
        <div className="panel-head"><div><h2 className="panel-title">Dine elever</h2><p className="panel-hint">Aktuelt niveau, målniveau og vigtigste fokusområde.</p></div><button className="primary-small" onClick={()=>{setComposer(v=>!v);setSaved(false)}}>＋ Ny lektie</button></div>
        <div className="filter-row">{filters.map(f=><button key={f} className={filter===f?"filter-chip selected":"filter-chip"} onClick={()=>setFilter(f)}>{f}</button>)}</div>
        <div className="student-list">{visible.map(s=><div className="student-row" key={s.name}>
          <div className="student-info"><div className="student-avatar">{s.initials}</div><div><div className="student-name">{s.name}</div><div className="student-meta">Senest øvet: {s.last}</div></div></div>
          <div><span className="level-tag">Niveau {s.level} → {s.target}</span></div>
          <div className="progress-cell"><div className="progress-caption"><span>{s.area}</span><span>{s.progress}%</span></div><div className="progress-track"><div className="progress-fill" style={{width:s.progress+"%"}}/></div></div>
          <div className="status-text"><span className="status-dot"/>{s.status}</div>
        </div>)}{visible.length===0&&<div className="empty-state">Ingen elever i denne kategori.</div>}</div>
      </section>
      {composer&&<section className="panel" id="lektier"><div className="panel-head"><div><h2 className="panel-title">Opret en lektie</h2><p className="panel-hint">En enkel prototype af lærerens lektieflow.</p></div><button className="icon-button" onClick={()=>setComposer(false)} aria-label="Luk">×</button></div>
        {saved?<div className="feedback-card"><strong>Lektiekladde oprettet i demoen.</strong><p>Den er ikke gemt på en server endnu. Næste trin er at forbinde formularen til Pils API og database.</p></div>:<form onSubmit={e=>{e.preventDefault();setSaved(true)}} className="composer-form">
          <label>Elev<select required defaultValue=""><option value="" disabled>Vælg elev</option>{students.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
          <label>Opgave<input required placeholder="Fx G-dur skala og lille etude"/></label>
          <label>Fagområde<select defaultValue="Skalaer & teknik"><option>Skalaer & teknik</option><option>Etuder</option><option>Repertoire</option><option>Bladspil</option><option>Hørelære & teori</option></select></label>
          <button className="primary-small" type="submit">Opret lektiekladde</button>
        </form>}
      </section>}
      <div className="two-col">
        <section className="panel" id="niveauer"><div className="panel-head"><div><h2 className="panel-title">Fokus denne uge</h2><p className="panel-hint">Områder, hvor eleverne arbejder mod næste niveau.</p></div><button className="text-link" onClick={()=>setShowLevels(v=>!v)}>{showLevels?"Skjul niveauer":"Se niveauer ↗"}</button></div><div className="goal-list">
          {[["Skalaer & teknik","7 elever"],["Repertoire","6 elever"],["Bladspil","4 elever"],["Hørelære & teori","3 elever"]].map(([a,b])=><div className="goal-item" key={a}><span>{a}</span><span>{b}</span></div>)}
        </div>{showLevels&&<LevelsOverview/>}</section>
        <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Seneste aktivitet</h2><p className="panel-hint">Fra elevens øverum.</p></div></div><div className="activity-list">
          <div className="activity-item"><div className="activity-mark">♪</div><div className="activity-copy"><strong>Freja har øvet sit repertoire</strong><small>12 min. · I dag kl. 08.42</small></div></div>
          <div className="activity-item"><div className="activity-mark">✓</div><div className="activity-copy"><strong>Alma har gennemført en øveopgave</strong><small>Skalaer · I går kl. 17.15</small></div></div>
          <div className="activity-item"><div className="activity-mark">✎</div><div className="activity-copy"><strong>William har skrevet en refleksion</strong><small>Etude · I går kl. 16.30</small></div></div>
        </div></section>
      </div>
    </main>
  </div>;
}
