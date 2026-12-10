"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { apiFetch, getToken, type Assignment } from "../../lib/auth";

const initialTasks=[
 {id:1,title:"G-dur skala",desc:"Spil med begge hænder. Lyt efter jævn puls og afslappede håndled.",area:"Skalaer & teknik",time:"5 min",done:false},
 {id:2,title:"Lille etude – takt 1–8",desc:"Øv højre hånd langsomt. Sæt tempoet op, når det føles sikkert.",area:"Etuder",time:"8 min",done:false},
 {id:3,title:"Menuet i G",desc:"Arbejd med frasering. Lyt til referenceeksemplet før du spiller.",area:"Repertoire",time:"10 min",done:true},
 {id:4,title:"Læs en ny melodi",desc:"Find tonearten, klap rytmen og spil melodien uden at stoppe.",area:"Bladspil",time:"5 min",done:false},
];
export default function StudentPage(){
 const [tasks,setTasks]=useState(initialTasks);
 const [reflection,setReflection]=useState("");
 const [saved,setSaved]=useState(false);
 const [showFeedback,setShowFeedback]=useState(false);
 const [myAssignments,setMyAssignments]=useState<Assignment[]|null>(null);
 const [apiNote,setApiNote]=useState<string|null>(null);

 useEffect(()=>{
  if(!getToken())return;
  apiFetch<Assignment[]>("/assignments").then(setMyAssignments).catch(()=>setApiNote("Kunne ikke hente dine lektier fra API'et."));
 },[]);
 const done=useMemo(()=>tasks.filter(t=>t.done).length,[tasks]);
 const toggle=(id:number)=>setTasks(current=>current.map(t=>t.id===id?{...t,done:!t.done}:t));
 return <div className="app-shell">
  <aside className="sidebar"><Link href="/" className="side-brand">pil<span>.</span></Link><div className="side-label">MIT KLAVER</div><nav className="side-nav">
   <Link className="active" href="/student"><span className="nav-icon">⌂</span><span className="nav-text">Mit øverum</span></Link>
   <Link href="#opgaver"><span className="nav-icon">♫</span><span className="nav-text">Mine opgaver</span></Link>
   <Link href="#progression"><span className="nav-icon">↗</span><span className="nav-text">Min progression</span></Link>
  </nav><div className="side-bottom">Elevprofil<br/>Eksempelprofil · demo</div></aside>
  <main className="main-area">
   <header className="page-head"><div><span className="demo-note">DEMO · EKSEMPELDATA</span><h1>Hej, Alma!</h1><p className="page-sub">Små, fokuserede øvepas gør dig stærkere – ét trin ad gangen.</p></div><div className="head-actions"><div className="avatar">AJ</div></div></header>
   <section className="student-hero"><div><span className="section-kicker">DIN KLAVERREJSE</span><h2>Du arbejder mod niveau 4.</h2><p>Du er på niveau 3. Fortsæt med dine mål – du er godt på vej.</p></div><div className="level-badge"><strong>3 → 4</strong><span>DIT NÆSTE MÅL</span></div></section>
   <section className="panel" id="mine-lektier" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Lektier fra din lærer</h2><p className="panel-hint">{myAssignments?"Hentet fra Pils API.":"Log ind for at se dine rigtige lektier."}</p></div>{!myAssignments&&<Link className="text-link" href="/login">Log ind ↗</Link>}</div>
    {myAssignments&&myAssignments.length>0?<div className="task-list">{myAssignments.map(a=><div className="task-card" key={a.id}><div className="task-content"><div className="task-title">{a.title}</div>{a.instructions&&<div className="task-desc">{a.instructions}</div>}<div className="task-meta"><span className="mini-tag">{a.pieceVersion?.piece?.title??"Uden noder"}</span><span className="task-time">{a.steps.length} trin</span></div></div></div>)}</div>:myAssignments&&<p className="task-desc">Ingen lektier endnu – din lærer opretter dem.</p>}
    {apiNote&&<p className="task-desc">{apiNote}</p>}
   </section>
   <section className="grid-4" style={{marginTop:16}}>
    <div className="stat-card"><div className="stat-label">Dagens øveopgaver</div><div className="stat-value">{done}/{tasks.length}</div><div className="stat-foot">Gennemført</div></div>
    <div className="stat-card"><div className="stat-label">Denne uge</div><div className="stat-value">4</div><div className="stat-foot">Øvedage registreret</div></div>
    <div className="stat-card"><div className="stat-label">Dit fokus</div><div className="stat-value" style={{fontSize:19,marginTop:13}}>Bladspil</div><div className="stat-foot">Næste lille skridt</div></div>
    <div className="stat-card"><div className="stat-label">Din lærer</div><div className="stat-value" style={{fontSize:19,marginTop:13}}>Maria</div><div className="stat-foot">Sidste lektion: mandag</div></div>
   </section>
   <div className="practice-layout">
    <section className="panel" id="opgaver"><div className="panel-head"><div><h2 className="panel-title">Dagens øveplan</h2><p className="panel-hint">Sæt flueben, når du har arbejdet med opgaven.</p></div><div className="practice-count">{done}/{tasks.length}</div></div>
     <div className="progress-track" style={{height:8,marginBottom:16}}><div className="progress-fill" style={{width:(done/tasks.length*100)+"%",background:"#527b58"}}/></div>
     <div className="task-list">{tasks.map(t=><label className="task-card" key={t.id}><input className="task-check" type="checkbox" checked={t.done} onChange={()=>toggle(t.id)}/><div className="task-content"><div className="task-title" style={{textDecoration:t.done?"line-through":"none",color:t.done?"#89958c":"inherit"}}>{t.title}</div><div className="task-desc">{t.desc}</div><div className="task-meta"><span className="mini-tag">{t.area}</span><span className="task-time">{t.time}</span></div></div></label>)}</div>
    </section>
    <div>
     <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Dagens stykke</h2><p className="panel-hint">Menuet i G · Repertoire</p></div></div>
      <div className="sheet-placeholder"><span className="section-kicker">NODEVISNING · DEMO</span><div className="staff"/><div className="staff"/><div className="staff"/></div>
      <div className="player"><button className="play-button" disabled aria-label="Referenceafspiller ikke tilsluttet">▶</button><div className="player-line"><span/></div><span className="player-time">Lyd ikke tilsluttet</span></div>
      <p className="task-desc" style={{marginTop:10}}>Reference-lyd og rigtige noder tilknyttes, når materialerne er forbundet.</p>
     </section>
     <section className="panel" id="progression"><div className="panel-head"><div><h2 className="panel-title">Din progression</h2><p className="panel-hint">Du udvikler dig på flere områder.</p></div></div>
      {[["Skalaer & teknik",75],["Etuder",60],["Repertoire",85],["Bladspil",40]].map(([name,value])=><div className="progress-cell" style={{marginBottom:13}} key={name as string}><div className="progress-caption"><span>{name}</span><span>{value}%</span></div><div className="progress-track"><div className="progress-fill" style={{width:value+"%"}}/></div></div>)}
      <p className="task-desc">Procenterne er kun en visning af demoens øveprogression – ikke karakterer eller en officiel prøvebedømmelse.</p>
     </section>
    </div>
   </div>
   <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Tænk over din øvning</h2><p className="panel-hint">Hvad gik godt? Hvad vil du prøve næste gang?</p></div></div>
    <textarea className="reflection" value={reflection} onChange={e=>{setReflection(e.target.value);setSaved(false)}} placeholder="Skriv en lille note til dig selv eller din lærer..."/>
    <div style={{display:"flex",alignItems:"center",gap:12,marginTop:10}}><button className="primary-small" onClick={()=>setSaved(true)} disabled={!reflection.trim()}>Gem refleksion i demo</button>{saved&&<span className="status-text">Noten er gemt i denne visning (ikke på en server).</span>}</div>
   </section>
   <section className="feedback-card"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><strong>Et tip fra Pil</strong><button className="text-link" onClick={()=>setShowFeedback(v=>!v)}>{showFeedback?"Skjul":"Læs tip"} ↗</button></div><p>{showFeedback?"Prøv at spille de første to takter langsomt tre gange. Hold en lille pause, og prøv derefter at sætte takterne sammen. Det er bedre at spille roligt og sikkert end hurtigt og usikkert.":"Når en passage driller, så gør den mindre. To gode takter er et fint sted at begynde."}</p></section>
  </main>
 </div>;
}
