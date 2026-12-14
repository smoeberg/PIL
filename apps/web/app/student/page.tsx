"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  fetchAudioAssetFile,
  fetchAudioAssets,
  fetchFeedback,
  fetchNotes,
  fetchStudentProgression,
  getToken,
  postAnalysisJob,
  postAudioAsset,
  postNote,
  probeAudioDuration,
  uploadAudioAssetFile,
  type AnalysisJob,
  type Assignment,
  type AudioAsset,
  type Feedback,
  type Me,
  type Note,
  type StudentProgression,
} from "../../lib/auth";

const audioKindLabels: Record<string, string> = {
  REFERENCE: "Reference fra l\u00e6reren",
  STUDENT_RECORDING: "Min optagelse",
};

const analysisStatusLabels: Record<string, string> = {
  PENDING: "Analyse i k\u00f8",
  RUNNING: "Analyse k\u00f8rer",
  COMPLETED: "Analyse gennemf\u00f8rt",
  FAILED: "Analyse fejlede",
};

const statusLabels: Record<string, string> = {
  NOT_STARTED: "Ikke påbegyndt",
  IN_PROGRESS: "I gang",
  ACHIEVED: "Gennemført",
};

const initialTasks=[
 {id:1,title:"G-dur skala",desc:"Spil med begge hænder. Lyt efter jævn puls og afslappede håndled.",area:"Skalaer & teknik",time:"5 min",done:false},
 {id:2,title:"Lille etude – takt 1–8",desc:"Øv højre hånd langsomt. Sæt tempoet op, når det føles sikkert.",area:"Etuder",time:"8 min",done:false},
 {id:3,title:"Menuet i G",desc:"Arbejd med frasering. Lyt til referenceeksemplet før du spiller.",area:"Repertoire",time:"10 min",done:true},
 {id:4,title:"Læs en ny melodi",desc:"Find tonearten, klap rytmen og spil melodien uden at stoppe.",area:"Bladspil",time:"5 min",done:false},
];
export default function StudentPage(){
 const [tasks,setTasks]=useState(initialTasks);
 const [showFeedback,setShowFeedback]=useState(false);
 const [myAssignments,setMyAssignments]=useState<Assignment[]|null>(null);
 const [apiNote,setApiNote]=useState<string|null>(null);
 const [me,setMe]=useState<Me|null>(null);
 const [progression,setProgression]=useState<StudentProgression|null|undefined>(undefined);
 const [notes,setNotes]=useState<Note[]>([]);
 const [noteText,setNoteText]=useState("");
 const [feedbackList,setFeedbackList]=useState<Feedback[]>([]);
 const [audioAssets,setAudioAssets]=useState<AudioAsset[]>([]);
 const [recordingAssignmentId,setRecordingAssignmentId]=useState("");
 const [recordingFormat,setRecordingFormat]=useState("audio/webm");
 const [recordingDuration,setRecordingDuration]=useState("");
 const [recordingScope,setRecordingScope]=useState<"PRIVATE"|"TEACHER">("PRIVATE");
 const [recordingFile,setRecordingFile]=useState<File|null>(null);
 const [analysisJobs,setAnalysisJobs]=useState<AnalysisJob[]>([]);
 const [playingId,setPlayingId]=useState<string|null>(null);
 const audioRef=useRef<HTMLAudioElement|null>(null);
 const audioUrlRef=useRef<string|null>(null);

 useEffect(()=>{
  if(!getToken())return;
  apiFetch<Assignment[]>("/assignments").then(setMyAssignments).catch(()=>setApiNote("Kunne ikke hente dine lektier fra API'et."));
  apiFetch<Me>("/me").then(async (data)=>{
   setMe(data);
   await Promise.all([
    fetchStudentProgression(data.user.id).then(setProgression).catch(()=>setProgression(null)),
    fetchNotes().then(setNotes).catch(()=>{}),
    fetchFeedback().then(setFeedbackList).catch(()=>{}),
    fetchAudioAssets().then(setAudioAssets).catch(()=>{}),
   ]);
  }).catch(()=>setApiNote("Kunne ikke hente din profil fra API'et."));
 },[]);

 function stopPlayback(){
  audioRef.current?.pause();
  audioRef.current=null;
  if(audioUrlRef.current){URL.revokeObjectURL(audioUrlRef.current);audioUrlRef.current=null;}
  setPlayingId(null);
 }
 async function playAsset(asset:AudioAsset){
  if(playingId===asset.id){stopPlayback();return;}
  stopPlayback();
  try{
   const blob=await fetchAudioAssetFile(asset.id);
   const url=URL.createObjectURL(blob);
   const audio=new Audio(url);
   audio.onended=()=>stopPlayback();
   audioRef.current=audio;
   audioUrlRef.current=url;
   setPlayingId(asset.id);
   await audio.play();
  }catch{setApiNote("Kunne ikke afspille optagelsen.");}
 }
 function pickRecordingFile(file:File|null){
  setRecordingFile(file);
  if(file){
   const type=file.type.split(";")[0];
   if(type.startsWith("audio/"))setRecordingFormat(type);
   void probeAudioDuration(file).then(seconds=>{if(seconds)setRecordingDuration(String(seconds));});
  }
 }
 async function saveRecording(){
  if(!recordingAssignmentId)return;
  try{
   const created=await postAudioAsset({
    kind:"STUDENT_RECORDING",
    assignmentId:recordingAssignmentId,
    format:recordingFormat,
    durationSec:recordingDuration?Number(recordingDuration):undefined,
    sharingScope:recordingScope,
   });
   if(recordingFile)await uploadAudioAssetFile(created.id,recordingFile);
   setAudioAssets(current=>[{...created,checksum:recordingFile?"uploadet":null},...current]);
   setRecordingFile(null);
   setRecordingDuration("");
   const fileInput=document.getElementById("optagelse-fil") as HTMLInputElement|null;
   if(fileInput)fileInput.value="";
   setApiNote(recordingFile?"Optagelsen er uploadet og gemt i databasen.":"Optagelsen er registreret i databasen.");
  }catch{setApiNote("Kunne ikke registrere optagelsen i API'et.");}
 }
 async function startAnalysis(asset:AudioAsset){
  try{
   const job=await postAnalysisJob(asset.id,{engineName:"Pil analyse"});
   setAnalysisJobs(current=>[job,...current]);
   setApiNote("Analysen er startet \u2013 den ligger i k\u00f8 hos Pils analysemotor.");
  }catch{setApiNote("Kunne ikke starte analysen.");}
 }
 async function saveNote(){
  if(!noteText.trim())return;
  try{
   const created=await postNote(noteText.trim());
   setNotes(current=>[created,...current]);
   setNoteText("");
   setApiNote("Noten er gemt i databasen.");
  }catch{setApiNote("Kunne ikke gemme noten i API'et.");}
 }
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
   <section className="student-hero"><div><span className="section-kicker">DIN KLAVERREJSE</span><h2>{progression?`Du arbejder mod niveau ${progression.targetLevel.number}.`:"Du arbejder mod dit næste niveau."}</h2><p>{progression?`Du er på niveau ${progression.currentLevel.number} – ${progression.currentLevel.title}. Fortsæt med dine mål – du er godt på vej.`:"Din lærer har ikke startet din progression endnu."}</p></div><div className="level-badge"><strong>{progression?`${progression.currentLevel.number} → ${progression.targetLevel.number}`:"–"}</strong><span>DIT NÆSTE MÅL</span></div></section>
   {progression&&progression.areaProgress.length>0&&<section className="panel" id="progression" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Din godkendte progression</h2><p className="panel-hint">Mål, som din lærer har godkendt for dig.</p></div></div>
    <div className="goal-list">{progression.areaProgress.map(item=><div className="goal-item" key={item.id}><span>{item.goal.title} <small style={{opacity:0.7}}>({item.area.title})</small></span><span className="mini-tag">{statusLabels[item.status]}</span></div>)}</div>
   </section>}
   <section className="panel" id="mine-lektier" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Lektier fra din lærer</h2><p className="panel-hint">{myAssignments?"Hentet fra Pils API.":"Log ind for at se dine rigtige lektier."}</p></div>{!myAssignments&&<Link className="text-link" href="/login">Log ind ↗</Link>}</div>
    {myAssignments&&myAssignments.length>0?<div className="task-list">{myAssignments.map(a=><div className="task-card" key={a.id}><div className="task-content"><div className="task-title">{a.title}</div>{a.instructions&&<div className="task-desc">{a.instructions}</div>}<div className="task-meta"><span className="mini-tag">{a.pieceVersion?.piece?.title??"Uden noder"}</span><span className="task-time">{a.steps.length} trin</span></div></div></div>)}</div>:myAssignments&&<p className="task-desc">Ingen lektier endnu – din lærer opretter dem.</p>}
    {apiNote&&<p className="task-desc">{apiNote}</p>}
   </section>
   {me&&<section className="panel" id="mine-optagelser" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Dine optagelser</h2><p className="panel-hint">Registr\u00e9r dine \u00f8veoptagelser og lad Pils analyse kigge p\u00e5 dem.</p></div></div>
    <form className="composer-form" onSubmit={e=>{e.preventDefault();void saveRecording()}}>
     <label>Lektie<select required value={recordingAssignmentId} onChange={e=>setRecordingAssignmentId(e.target.value)}><option value="" disabled>V\u00e6lg lektie</option>{(myAssignments??[]).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
     <label>Lydoptagelse<input id="optagelse-fil" type="file" accept="audio/*" onChange={e=>pickRecordingFile(e.target.files?.[0]??null)}/></label>
     <label>Varighed i sekunder<input inputMode="numeric" value={recordingDuration} onChange={e=>setRecordingDuration(e.target.value.replace(/[^0-9]/g,""))} placeholder="Udfyldes automatisk"/></label>
     <label>Deling<select value={recordingScope} onChange={e=>setRecordingScope(e.target.value as "PRIVATE"|"TEACHER")}><option value="PRIVATE">Kun mig</option><option value="TEACHER">Del med min l\u00e6rer</option></select></label>
     <button className="primary-small" type="submit" disabled={!recordingAssignmentId}>Upload optagelse</button>
    </form>
    {audioAssets.length>0?<div className="goal-list" style={{marginTop:12}}>{audioAssets.map(asset=>{
     const job=analysisJobs.find(candidate=>candidate.audioAssetId===asset.id);
     return <div className="goal-item" key={asset.id}>
      <span>{audioKindLabels[asset.kind]??asset.kind}{asset.assignment?` \u00b7 ${asset.assignment.title}`:""}<small style={{opacity:0.7,marginLeft:6}}>{asset.format}{asset.durationSec?` \u00b7 ${asset.durationSec} sek`:""}</small></span>
      <span>
       {job&&<span className="mini-tag" style={{marginRight:8}}>{analysisStatusLabels[job.status]??job.status}</span>}
       <span className="mini-tag" style={{marginRight:8}}>{asset.sharingScope==="PRIVATE"?"Kun mig":asset.sharingScope==="TEACHER"?"Delt med l\u00e6rer":"Delt p\u00e5 lektien"}</span>
       {asset.checksum&&<button className="text-link" style={{marginRight:8}} onClick={()=>void playAsset(asset)}>{playingId===asset.id?"Stop \u25a0":"Afspil \u25b6"}</button>}
       {asset.kind==="STUDENT_RECORDING"&&!job&&<button className="text-link" onClick={()=>void startAnalysis(asset)}>Start analyse \u2197</button>}
      </span>
     </div>;
    })}</div>:<p className="task-desc">Ingen optagelser endnu \u2013 registr\u00e9r din f\u00f8rste \u00f8veoptagelse her.</p>}
    <p className="task-desc" style={{marginTop:10}}>Optagelserne gemmes privat i Pils fillagring \u2013 kun du (og din l\u00e6rer, n\u00e5r du deler) kan afspille dem.</p>
   </section>}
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
   <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Tænk over din øvning</h2><p className="panel-hint">{me?"Dine private noter gemmes i Pils database – din lærer ser dem ikke.":"Hvad gik godt? Hvad vil du prøve næste gang?"}</p></div></div>
    <textarea className="reflection" value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="Skriv en lille note til dig selv..."/>
    <div style={{display:"flex",alignItems:"center",gap:12,marginTop:10}}><button className="primary-small" onClick={()=>void saveNote()} disabled={!noteText.trim()}>Gem note</button>{apiNote&&<span className="status-text">{apiNote}</span>}</div>
    {notes.length>0&&<div className="goal-list" style={{marginTop:12}}>{notes.map(n=><div className="goal-item" key={n.id}><span>{n.content}</span><span>{n.assignment?.title??"Fri note"} · {new Date(n.createdAt).toLocaleDateString("da-DK")}</span></div>)}</div>}
   </section>
   {me&&<section className="panel" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Feedback fra din lærer</h2><p className="panel-hint">Beskeder, din lærer har delt med dig.</p></div></div>
    {feedbackList.length>0?<div className="feedback-list">{feedbackList.map(f=><div className="feedback-card" key={f.id}><strong>{f.createdBy?.displayName??"Lærer"}{f.assignment?` · ${f.assignment.title}`:""}</strong><p>{f.content}</p></div>)}</div>:<p className="task-desc">Ingen feedback endnu – din lærer skriver, når der er noget at høre.</p>}
   </section>}
   <section className="feedback-card"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><strong>Et tip fra Pil</strong><button className="text-link" onClick={()=>setShowFeedback(v=>!v)}>{showFeedback?"Skjul":"Læs tip"} ↗</button></div><p>{showFeedback?"Prøv at spille de første to takter langsomt tre gange. Hold en lille pause, og prøv derefter at sætte takterne sammen. Det er bedre at spille roligt og sikkert end hurtigt og usikkert.":"Når en passage driller, så gør den mindre. To gode takter er et fint sted at begynde."}</p></section>
  </main>
 </div>;
}
