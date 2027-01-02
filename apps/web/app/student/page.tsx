"use client";
import PortalShell from "../../components/portal-shell";
import StudentTeacherInbox from "../../components/student-teacher-inbox";
import StudentAccount from "./student-account";
import StudentLessonSchedule from "./lesson-schedule";
import PracticeCoach from "./practice-coach";
import StudentAudioLibrary from "./student-audio-library";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";

const ScoreViewer=dynamic(()=>import("../score-viewer"),{ssr:false});
const PianoKeyboard=dynamic(()=>import("../piano-keyboard"),{ssr:false});
const ScoreLayersPanel=dynamic(()=>import("../score-layers"),{ssr:false});
const Metronome=dynamic(()=>import("../metronome"),{ssr:false});
import type {AnchoredNote} from "../piano-keyboard";
import type {AnchorLike} from "../musical-anchors";
import {formatFromMimeType, formatRecordedSeconds, isRecordingSupported} from "../media-recorder";
import {referenceAssetsForAssignment} from "../reference-audio";
import {
  apiFetch,
  ApiError,
  logout,
  useRoleGate,
  approveAccessGrant,
  fetchAccessGrants,
  revokeAccessGrant,
  fetchAudioAssetFile,
  fetchAudioAssets,
  patchAudioAssetSharing,
  deleteAudioAsset,
  fetchFeedback,
  deleteNote,
  fetchNotes,
  fetchPracticeSessions,
  fetchRelationships,
  fetchStudentProgression,
  postAnalysisJob,
  patchNote,
  postNote,
  probeAudioDuration,
  setStepProgress,
  startPracticeSession,
  updateSessionReflection,
  updateSessionReflectionSharing,
  endPracticeSession,
  type AccessGrant,
  type Assignment,
  type AudioAsset,
  type Feedback,
  type Me,
  type Note,
  type PracticeSession,
  type Relationship,
  type StudentProgression,
} from "../../lib/auth";
import { AudioUploadSession } from "../../lib/audio-upload";
import { acceptRelationship, declineRelationship, endRelationship } from "../../lib/auth";
import { buildStudentProgressionSummary } from "./progression-summary";
import { buildPreviousTeacherHistory, buildStudentHistory } from "./student-history";
import { useStudentAnalysisJobs } from "./use-student-analysis-jobs";

const statusLabels: Record<string, string> = {
  NOT_STARTED: "Ikke påbegyndt",
  IN_PROGRESS: "I gang",
  ACHIEVED: "Gennemført",
};

function initialsOf(name:string|null){
 return (name??"").trim().split(/\s+/).map(part=>part[0]??"").join("").toUpperCase().slice(0,2)||"?";
}

export default function StudentPage(){
 const [showFeedback,setShowFeedback]=useState(false);
 const [showMore,setShowMore]=useState(false);
 const [myAssignments,setMyAssignments]=useState<Assignment[]|null>(null);
 const [sessions,setSessions]=useState<PracticeSession[]>([]);
 const [reflectionDrafts,setReflectionDrafts]=useState<Record<string,string>>({});
 const [apiNote,setApiNote]=useState<string|null>(null);
 const [noteStatus,setNoteStatus]=useState<string|null>(null);
 const [me,setMe]=useState<Me|null>(null);
 const [progression,setProgression]=useState<StudentProgression|null|undefined>(undefined);
 const [notes,setNotes]=useState<Note[]>([]);
 const [noteText,setNoteText]=useState("");
 const [editingNoteId,setEditingNoteId]=useState<string|null>(null);
 const [noteDraft,setNoteDraft]=useState("");
 const [feedbackList,setFeedbackList]=useState<Feedback[]>([]);
 const [audioAssets,setAudioAssets]=useState<AudioAsset[]>([]);
 const [recordingAssignmentId,setRecordingAssignmentId]=useState("");
  const [scoreTaskId,setScoreTaskId]=useState<string|null>(null);
  const [visTastatur,setVisTastatur]=useState(true);
  const [scoreNotes,setScoreNotes]=useState<AnchoredNote[]>([]);
  const [feedbackAnchor,setFeedbackAnchor]=useState<{taskId:string;anchor:AnchorLike}|null>(null);
 const [recordingFormat,setRecordingFormat]=useState("audio/webm");
 const [recordingDuration,setRecordingDuration]=useState("");
 const [recordingScope,setRecordingScope]=useState<"PRIVATE"|"TEACHER">("PRIVATE");
 const [recordingFile,setRecordingFile]=useState<File|null>(null);
 const [recordingSaving,setRecordingSaving]=useState(false);
 const [recordingError,setRecordingError]=useState<string|null>(null);
 const recordingUploadRef=useRef<AudioUploadSession|null>(null);
 if(!recordingUploadRef.current)recordingUploadRef.current=new AudioUploadSession();
 const [micRecorder,setMicRecorder]=useState<MediaRecorder|null>(null);
 const [micBlob,setMicBlob]=useState<Blob|null>(null);
 const [micSeconds,setMicSeconds]=useState(0);
 const [micError,setMicError]=useState<string|null>(null);
 const micChunksRef=useRef<Blob[]>([]);
 const micTimerRef=useRef<ReturnType<typeof setInterval>|null>(null);
 const micStreamRef=useRef<MediaStream|null>(null);
 const micSecondsRef=useRef(0);
 const [playingId,setPlayingId]=useState<string|null>(null);
 const [relationships,setRelationships]=useState<Relationship[]>([]);
 const [confirmEndRelId,setConfirmEndRelId]=useState<string|null>(null);
 const [confirmDeclineInvite,setConfirmDeclineInvite]=useState(false);
 const [accessGrants,setAccessGrants]=useState<AccessGrant[]>([]);
 const audioRef=useRef<HTMLAudioElement|null>(null);
 const audioUrlRef=useRef<string|null>(null);

 useEffect(()=>{
  try{const stored=window.localStorage.getItem("pil.visTastatur");if(stored!==null)setVisTastatur(stored==="1");}catch{/* instilling er kosmetisk */}
 },[]);
 const toggleTastatur=()=>{
  setVisTastatur(current=>{const next=!current;try{window.localStorage.setItem("pil.visTastatur",next?"1":"0");}catch{/* instilling er kosmetisk */}return next;});
 };

 const gate=useRoleGate("student");
 const {jobs:analysisJobs,error:analysisJobsError,addJob:addAnalysisJob,removeJobsForAsset:removeAnalysisJobsForAsset}=useStudentAnalysisJobs(Boolean(gate.me));

 useEffect(()=>{
  if(!gate.me)return;
  const data=gate.me;
  apiFetch<Assignment[]>("/assignments").then(setMyAssignments).catch(()=>setApiNote("Kunne ikke hente dine lektier. Prøv igen."));
  fetchPracticeSessions().then(setSessions).catch(()=>{});
  fetchRelationships().then(setRelationships).catch(()=>{});
  fetchAccessGrants().then(setAccessGrants).catch(()=>{});
  const loadProfile=async ()=>{
   setMe(data);
   await Promise.all([
    fetchStudentProgression(data.user.id).then(setProgression).catch(()=>setProgression(null)),
    fetchNotes().then(setNotes).catch(()=>{}),
    fetchFeedback().then(setFeedbackList).catch(()=>{}),
    fetchAudioAssets().then(setAudioAssets).catch(()=>{}),
   ]);
  };
  void loadProfile();
 },[gate.me]);

 function stopPlayback(){
  audioRef.current?.pause();
  audioRef.current=null;
  if(audioUrlRef.current){URL.revokeObjectURL(audioUrlRef.current);audioUrlRef.current=null;}
  setPlayingId(null);
 }
 function referenceAssetsFor(assignmentId:string){
  return referenceAssetsForAssignment(audioAssets,assignmentId);
 }
 async function playAsset(asset:AudioAsset,fromSec?:number){
  if(playingId===asset.id&&!fromSec){stopPlayback();return;}
  stopPlayback();
  try{
   const blob=await fetchAudioAssetFile(asset.id);
   const url=URL.createObjectURL(blob);
   const audio=new Audio(url);
   audio.onended=()=>stopPlayback();
   if(fromSec!=null)audio.addEventListener("loadedmetadata",()=>{audio.currentTime=fromSec;},{once:true});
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
 async function startMicRecording(){
  if(micRecorder)return;
  if(!isRecordingSupported()){setMicError("Din browser understøtter ikke optagelse – upload en fil i stedet.");return;}
  setMicError(null);
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   micStreamRef.current=stream;
   const recorder=new MediaRecorder(stream);
   micChunksRef.current=[];
   recorder.ondataavailable=event=>{if(event.data.size>0)micChunksRef.current.push(event.data);};
   recorder.onstop=()=>{
    const type=recorder.mimeType||"audio/webm";
    setMicBlob(new Blob(micChunksRef.current,{type}));
    setRecordingFormat(formatFromMimeType(type));
    setRecordingDuration(String(micSecondsRef.current));
    for(const track of micStreamRef.current?.getTracks()??[])track.stop();
    micStreamRef.current=null;
   };
   recorder.start();
   setMicRecorder(recorder);
   setMicSeconds(0);
   setMicBlob(null);
   micSecondsRef.current=0;
   micTimerRef.current=setInterval(()=>{
    micSecondsRef.current+=1;
    setMicSeconds(micSecondsRef.current);
   },1000);
  }catch{
   setMicError("Mikrofonen kunne ikke startes. Tjek browserens tilladelser.");
   for(const track of micStreamRef.current?.getTracks()??[])track.stop();
   micStreamRef.current=null;
  }
 }
 function stopMicRecording(){
  if(micTimerRef.current){clearInterval(micTimerRef.current);micTimerRef.current=null;}
  if(micRecorder&&micRecorder.state!=="inactive")micRecorder.stop();
  setMicRecorder(null);
 }
 function discardMicRecording(){
  if(micRecorder){stopMicRecording();return;}
  setMicBlob(null);
  setMicSeconds(0);
  setRecordingDuration("");
  micSecondsRef.current=0;
 }
 async function saveRecording(){
  if(!recordingAssignmentId||recordingSaving)return;
  const uploadSession=recordingUploadRef.current;
  if(!uploadSession)return;
  const micReady=micBlob!==null&&!micRecorder;
  setRecordingSaving(true);
  setRecordingError(null);
  setApiNote(null);
  try{
   const created=await uploadSession.save({
    kind:"STUDENT_RECORDING",
    assignmentId:recordingAssignmentId,
    format:recordingFormat,
    durationSec:recordingDuration?Number(recordingDuration):undefined,
    sharingScope:recordingScope,
   },micReady?micBlob:recordingFile);
   const assignment=myAssignments?.find(item=>item.id===recordingAssignmentId);
   setAudioAssets(current=>[{
    ...created,
    assignment:created.assignment??(assignment?{id:assignment.id,title:assignment.title}:null),
   },...current]);
   setRecordingFile(null);
   setRecordingDuration("");
   discardMicRecording();
   const fileInput=document.getElementById("optagelse-fil") as HTMLInputElement|null;
   if(fileInput)fileInput.value="";
   setApiNote("Optagelsen er gemt sikkert.");
  }catch(error){
   const pending=uploadSession.pending;
   if(error instanceof ApiError&&error.status===400)setRecordingError(error.message);
   else setRecordingError(pending?"Filen kunne ikke uploades. Prøv igen – samme optagelse genbruges.":error instanceof Error?error.message:"Kunne ikke oprette optagelsen.");
  }finally{setRecordingSaving(false);}
 }
 async function startAnalysis(asset:AudioAsset){
  try{
   const job=await postAnalysisJob(asset.id,{engineName:"Pil analyse"});
   addAnalysisJob(job);
   setApiNote("Optagelsen er sendt til gennemgang.");
  }catch{setApiNote("Kunne ikke sende optagelsen til gennemgang.");}
 }
 async function updateAudioSharing(asset:AudioAsset,scope:AudioAsset["sharingScope"]){
  const updated=await patchAudioAssetSharing(asset.id,scope);
  setAudioAssets(current=>current.map(item=>item.id===asset.id?{...item,...updated,assignment:item.assignment,pieceVersion:item.pieceVersion}:item));
  setApiNote(scope==="PRIVATE"?"Delingen er tilbagekaldt – lærerens adgang er fjernet.":"Delingsindstillingen er gemt.");
  return updated;
 }
 async function removeAudio(asset:AudioAsset){
  await deleteAudioAsset(asset.id);
  setAudioAssets(current=>current.filter(item=>item.id!==asset.id));
  removeAnalysisJobsForAsset(asset.id);
  setFeedbackList(current=>current.map(item=>item.audioAsset?.id===asset.id?{...item,audioAsset:null}:item));
  if(playingId===asset.id)stopPlayback();
  setApiNote("Optagelsen er slettet.");
 }
 async function saveNote(){
  if(!noteText.trim())return;
  try{
   const created=await postNote(noteText.trim());
   setNotes(current=>[created,...current]);
   setNoteText("");
   setNoteStatus("Noten er gemt.");
  }catch{setNoteStatus("Kunne ikke gemme noten. Prøv igen.");}
 }
 async function saveNoteEdit(noteId:string){
  if(!noteDraft.trim())return;
  try{
   const updated=await patchNote(noteId,{content:noteDraft.trim()});
   setNotes(current=>current.map(n=>n.id===noteId?updated:n));
   setEditingNoteId(null);setNoteDraft("");
   setNoteStatus("Noten er opdateret.");
  }catch{setNoteStatus("Kunne ikke opdatere noten.");}
 }
 async function removeNote(noteId:string){
  try{
   await deleteNote(noteId);
   setNotes(current=>current.filter(n=>n.id!==noteId));
   setNoteStatus("Noten er slettet.");
  }catch{setNoteStatus("Kunne ikke slette noten.");}
 }
 function activeSessionFor(assignmentId:string){
  return sessions.find(s=>s.assignmentId===assignmentId&&!s.endedAt);
 }
 async function refreshSessions(){
  try{setSessions(await apiFetch<PracticeSession[]>("/practice-sessions"));}catch{setApiNote("Kunne ikke hente dine øvesessioner.");}
 }
 async function beginSession(assignmentId:string){
  try{
   await startPracticeSession(assignmentId);
   await refreshSessions();
   setApiNote("Øvepasset er startet – sæt flueben, efterhånden som du gennemfører trinene.");
  }catch{setApiNote("Kunne ikke starte øvesessionen.");}
 }
 async function toggleStep(assignmentId:string,stepId:string,completed:boolean){
  const session=activeSessionFor(assignmentId);
  if(!session)return;
  try{
   await setStepProgress(session.id,stepId,completed);
   await refreshSessions();
  }catch{setApiNote("Kunne ikke gemme trinnets status.");}
 }
 async function saveReflection(assignmentId:string){
  const session=activeSessionFor(assignmentId);
  const text=(reflectionDrafts[assignmentId]??"").trim();
  if(!session||!text)return;
  try{
   await updateSessionReflection(session.id,text);
   setReflectionDrafts(current=>({...current,[assignmentId]:""}));
   await refreshSessions();
   setApiNote("Din refleksion er gemt.");
  }catch{setApiNote("Kunne ikke gemme refleksionen.");}
 }
 async function toggleReflectionSharing(sessionId:string,share:boolean){
  try{
   await updateSessionReflectionSharing(sessionId,share);
   await refreshSessions();
   setApiNote(share?"Refleksionen er delt med din nuværende lærer.":"Delingen af refleksionen er tilbagekaldt.");
  }catch{setApiNote(share?"Kunne ikke dele refleksionen. Kontrollér, at du har en aktiv lærer.":"Kunne ikke tilbagekalde delingen.");}
 }
 async function finishSession(assignmentId:string){
  const session=activeSessionFor(assignmentId);
  if(!session)return;
  try{
   const endedAt=new Date().toISOString();
   await endPracticeSession(session.id,endedAt);
   setSessions(current=>current.map(item=>item.id===session.id?{...item,endedAt}:item));
   setApiNote("Øvepasset er afsluttet og gemt i din historik.");
  }catch{setApiNote("Kunne ikke afslutte øvesessionen. Prøv igen.");}
 }
 function showCoachScore(assignmentId:string){
  setShowMore(true);
  setScoreTaskId(assignmentId);
  window.setTimeout(()=>document.getElementById("mine-lektier")?.scrollIntoView({behavior:"smooth"}),0);
 }
 function openCoachRecording(assignmentId:string){
  setShowMore(true);
  setRecordingAssignmentId(assignmentId);
  window.setTimeout(()=>document.getElementById("mine-optagelser")?.scrollIntoView({behavior:"smooth"}),0);
 }
 const pendingInvite=relationships.find(r=>r.status==="PENDING");
 const activeTeacherRel=relationships.find(r=>r.status==="ACTIVE");
 async function acceptInvite(){
  if(!pendingInvite)return;
  try{
   await acceptRelationship(pendingInvite.id);
   await fetchRelationships().then(setRelationships).catch(()=>{});
   setApiNote("Velkommen – din lærer kan nu følge din progression.");
  }catch{setApiNote("Kunne ikke acceptere invitationen.");}
 }
 async function declineInvite(){
  if(!pendingInvite)return;
  try{
   const updated=await declineRelationship(pendingInvite.id);
   setRelationships(current=>current.map(item=>item.id===updated.id?updated:item));
   setConfirmDeclineInvite(false);
   setApiNote("Invitationen er afvist. Der er ikke oprettet en aktiv undervisningsrelation.");
   try{
    await fetchRelationships().then(setRelationships);
   }catch{
    setApiNote("Invitationen er afvist, men listen kunne ikke opdateres. Genindlæs siden.");
   }
  }catch{setApiNote("Kunne ikke afvise invitationen. Opdatér siden, og prøv igen.");}
 }
 async function finishRelationship(){
  if(!activeTeacherRel)return;
  try{
   const updated=await endRelationship(activeTeacherRel.id);
   setRelationships(current=>current.map(r=>r.id===activeTeacherRel.id?updated:r));
   setConfirmEndRelId(null);
   setApiNote("Relationen er afsluttet. En ny lærer kan invitere dig via din e-mail.");
  }catch{setApiNote("Kunne ikke afslutte relationen.");}
 }
 async function approveGrant(id:string){
  try{
   const updated=await approveAccessGrant(id);
   setAccessGrants(current=>current.map(g=>g.id===id?updated:g));
   setApiNote("Adgangen til din historik er godkendt.");
  }catch{setApiNote("Kunne ikke godkende adgangen.");}
 }
 async function revokeGrant(id:string){
  try{
   const updated=await revokeAccessGrant(id);
   setAccessGrants(current=>current.map(g=>g.id===id?updated:g));
   setApiNote("Adgangen til din historik er tilbagekaldt.");
  }catch{setApiNote("Kunne ikke tilbagekalde adgangen.");}
 }
 const grantStatusLabels:Record<AccessGrant["status"],string>={PENDING:"Afventer dit svar",GRANTED:"Adgang givet",REVOKED:"Adgang tilbagekaldt"};
 const planSteps=useMemo(()=>{
  return (myAssignments??[]).flatMap(a=>{
   const session=activeSessionFor(a.id);
   if(!session)return [];
   return a.steps.map(step=>({assignmentId:a.id,title:step.title,instruction:step.instruction,checked:session.progress.some(p=>p.stepId===step.id&&p.completed),stepId:step.id}));
  });
 },[myAssignments,sessions]);
 const planDone=planSteps.filter(item=>item.checked).length;
 const progressionSummary=useMemo(()=>progression?buildStudentProgressionSummary(progression,myAssignments):null,[progression,myAssignments]);
 const studentHistory=useMemo(()=>buildStudentHistory({sessions,progressionEvents:progression?.history??[],feedback:feedbackList,notes,assignments:myAssignments??[]}),[sessions,progression,feedbackList,notes,myAssignments]);
 const previousTeacherHistory=useMemo(()=>buildPreviousTeacherHistory({relationships,assignments:myAssignments}),[relationships,myAssignments]);
 return <PortalShell sectionLabel="MIT KLAVER" userLabel={me?.user.email ?? "Elevprofil"} onboardingRole="student" showAccountLink={false} navigation={[
    { href: "#opgaver", label: "I dag", icon: "⌂", active: true },
    { href: "#beskeder", label: "Min lærer", icon: "✉" },
    { href: "#ovecoach", label: "Øv nu", icon: "♫" },
    { href: "#mere", label: showMore ? "Skjul mere" : "Mere", icon: "⚙" },
  ]}>
  <div className="main-area student-page">
   <header className="page-head"><div><h1>{me?`Hej, ${me.user.displayName?.split(" ")[0]??"elev"}`:"Mit øverum"}</h1><p className="page-sub">Små, fokuserede øvepas gør dig stærkere – ét trin ad gangen.</p></div><div className="head-actions">{me?<><div className="avatar">{initialsOf(me.user.displayName)}</div><button className="text-link" onClick={logout}>Log ud</button></>:<Link className="text-link" href="/login">Log ind ↗</Link>}</div></header>
   <section className="student-next-action" aria-labelledby="student-next-action-title">
    <div><span className="section-kicker">DIT NÆSTE SKRIDT</span><h2 id="student-next-action-title">Øv ét lille stykke nu</h2><p>Start med din guidede øvelse. Du kan tage det i dit eget tempo.</p></div>
    <Link className="primary-small" href="#ovecoach">Øv nu</Link>
   </section>
   {pendingInvite&&<section className="panel" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Invitation til undervisning</h2></div></div>
    <p className="task-desc">{pendingInvite.teacher.displayName??pendingInvite.teacher.email} har inviteret dig som elev. Accepter for at starte jeres undervisningsrelation.</p>
    <div className="head-actions">
     <button className="primary-small" onClick={()=>void acceptInvite()}>Accepter invitation</button>
     {confirmDeclineInvite?<>
      <button className="text-link" onClick={()=>void declineInvite()}>Ja, afvis invitation</button>
      <button className="text-link" onClick={()=>setConfirmDeclineInvite(false)}>Annullér</button>
     </>:<button className="text-link" onClick={()=>setConfirmDeclineInvite(true)}>Afvis invitation</button>}
    </div>
   </section>}
   {showMore&&<>
   {activeTeacherRel&&<section className="panel" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Din lærer</h2><p className="panel-hint">{activeTeacherRel.teacher.displayName??activeTeacherRel.teacher.email}</p></div>
    {confirmEndRelId===activeTeacherRel.id?<><button className="text-link" onClick={()=>void finishRelationship()}>Ja, afslut</button><button className="text-link" onClick={()=>setConfirmEndRelId(null)}>Annullér</button></>:<button className="text-link" onClick={()=>setConfirmEndRelId(activeTeacherRel.id)}>Afslut relation</button>}</div>
    <p className="task-desc">Afslut kun relationen, hvis du skifter lærer. En ny lærer kan invitere dig via din e-mail, og din historik følger dig.</p>
   </section>}
   {previousTeacherHistory.length>0&&<section className="panel" id="tidligere-laerere" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Tidligere lærere</h2><p className="panel-hint">Afsluttede undervisningsforløb og deres tilknyttede lektier.</p></div></div>
    <div className="goal-list">{previousTeacherHistory.map(item=><div className="goal-item" key={item.relationshipId} style={{alignItems:"flex-start"}}>
     <div style={{flex:1}}>
      <strong>{item.teacherName}</strong>
      <small style={{display:"block",opacity:0.7}}>{item.startsAt?new Date(item.startsAt).toLocaleDateString("da-DK"):"Ukendt start"} – {item.endsAt?new Date(item.endsAt).toLocaleDateString("da-DK"):"Afsluttet"}</small>
      {item.assignments.length>0?<div style={{marginTop:5}}>{item.assignments.map(assignment=><span className="mini-tag" key={assignment.id} style={{marginRight:6,marginTop:4}}>{assignment.title}</span>)}</div>:<p className="task-desc">Ingen tilknyttede lektier registreret.</p>}
     </div>
    </div>)}</div>
   </section>}
   {me&&accessGrants.length>0&&<section className="panel" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Adgang til din historik</h2><p className="panel-hint">En ny lærer kan bede om adgang til dine tidligere lektier og optagelser. Du bestemmer selv.</p></div></div>
    <div className="goal-list">{accessGrants.map(grant=>{
     const teacherName=grant.teacher.displayName??grant.teacher.email??"ukendt lærer";
     return <div className="goal-item" key={grant.id}>
      <span>{teacherName} <small style={{opacity:0.7}}>({grantStatusLabels[grant.status]})</small></span>
      <span style={{display:"flex",gap:12,alignItems:"center"}}>
       {grant.status==="PENDING"&&<button className="primary-small" onClick={()=>void approveGrant(grant.id)}>Godkend adgang</button>}
       {grant.status==="GRANTED"&&<button className="text-link" onClick={()=>void revokeGrant(grant.id)}>Tilbagekald</button>}
      </span>
     </div>;
    })}</div>
   </section>}
   </>}
   {me&&myAssignments&&<PracticeCoach
    assignments={myAssignments}
    sessions={sessions}
    audioAssets={audioAssets}
    playingId={playingId}
    reflectionDrafts={reflectionDrafts}
    onPlayAsset={(asset)=>void playAsset(asset)}
    onShowScore={showCoachScore}
    onRecord={openCoachRecording}
    onStartSession={(assignmentId)=>void beginSession(assignmentId)}
    onToggleStep={(assignmentId,stepId,completed)=>void toggleStep(assignmentId,stepId,completed)}
    onSaveReflection={(assignmentId)=>void saveReflection(assignmentId)}
    onFinishSession={(assignmentId)=>void finishSession(assignmentId)}
    onReflectionChange={(assignmentId,value)=>setReflectionDrafts(current=>({...current,[assignmentId]:value}))}
   />}
   {me&&<StudentTeacherInbox me={me} />}
   <section className="panel" id="opgaver">
    <div className="panel-head"><div><h2 className="panel-title">Dagens øveplan</h2><p className="panel-hint">Sæt flueben, når du har arbejdet med opgaven.</p></div><div className="practice-count">{planDone}/{planSteps.length}</div></div>
    <div className="progress-track" style={{height:8,marginBottom:16}}><div className="progress-fill" style={{width:(planSteps.length?planDone/planSteps.length*100:0)+"%",background:"#527b58"}}/></div>
    {planSteps.length>0?<div className="task-list">{planSteps.map(item=><label className="task-card" key={item.stepId}><input className="task-check" type="checkbox" checked={item.checked} onChange={()=>void toggleStep(item.assignmentId,item.stepId,!item.checked)}/><div className="task-content"><div className="task-title">{item.title}</div>{item.instruction&&<div className="task-desc">{item.instruction}</div>}</div></label>)}</div>:<p className="task-desc">Start et øvepas ovenfor, så vises trinene her.</p>}
   </section>
   <section className="panel" id="mine-lektier" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Lektier fra din lærer</h2><p className="panel-hint">{myAssignments?"Hentet fra din lærer.":"Log ind for at se dine rigtige lektier."}</p></div>{!myAssignments&&<Link className="text-link" href="/login">Log ind ↗</Link>}</div>
    {myAssignments&&myAssignments.length>0?<div className="task-list">{myAssignments.map(a=>{
     const session=activeSessionFor(a.id);
     const completedCount=session?session.progress.filter(p=>p.completed).length:0;
     return <div className="task-card" key={a.id}><div className="task-content">
      <div className="task-title">{a.title}</div>
      {a.instructions&&<div className="task-desc">{a.instructions}</div>}
      <div className="task-meta"><span className="mini-tag">{a.pieceVersion?.piece?.title??"Uden noder"}</span>{a.levelGoal&&<span className="mini-tag">Mål · {a.levelGoal.title}</span>}<span className="task-time">{a.steps.length} trin</span>{a.pieceVersion&&<button className="text-link" onClick={()=>setScoreTaskId(scoreTaskId===a.id?null:a.id)}>{scoreTaskId===a.id?"Skjul noder":"Vis noder"}</button>}{referenceAssetsFor(a.id).map(asset=><button key={asset.id} className="text-link" title={asset.provenance??undefined} onClick={()=>void playAsset(asset)}>{playingId===asset.id?"Stop eksempeloptagelse ■":"Hør eksempeloptagelse ▶"}{asset.durationSec?` (${formatRecordedSeconds(asset.durationSec)})`:""}</button>)}</div>
      <div className="task-list" style={{marginTop:10}}>{a.steps.map(step=>{
       const checked=session?session.progress.some(p=>p.stepId===step.id&&p.completed):false;
       return <label className="task-card" key={step.id} style={{boxShadow:"none",padding:"8px 12px"}}><input className="task-check" type="checkbox" checked={checked} disabled={!session} onChange={()=>void toggleStep(a.id,step.id,!checked)}/><div className="task-content"><div className="task-title" style={{fontSize:18,textDecoration:checked?"line-through":"none",color:checked?"#52635a":"inherit"}}>{step.position}. {step.title}</div>{step.instruction&&<div className="task-desc">{step.instruction}</div>}</div></label>;
      })}</div>
      {scoreTaskId===a.id&&a.pieceVersion&&<div style={{marginTop:10}}>
       <div style={{display:"flex",gap:12,alignItems:"center",marginBottom:6}}>
        <button className="text-link" onClick={toggleTastatur} aria-pressed={visTastatur}>{visTastatur?"Skjul tastatur":"Vis tastatur"}</button>
       </div>
       <ScoreViewer pieceVersionId={a.pieceVersion.id} title={`Noder: ${a.pieceVersion.piece.title}`} anchors={feedbackAnchor&&feedbackAnchor.taskId===a.id?[feedbackAnchor.anchor]:[...a.passages.map(p=>p.anchor),...a.steps.map(s=>s.anchor)].filter(x=>x!=null)} onAnchoredNotes={setScoreNotes}/>
       {visTastatur&&<PianoKeyboard notes={scoreNotes} title="Taster i de fremhævede passager"/>}
       <div style={{marginTop:10}}><Metronome/></div>
       {me&&<ScoreLayersPanel assignmentId={a.id} pieceVersionId={a.pieceVersion.id} pieceTitle={a.pieceVersion.piece.title} role="student" userId={me.user.id}/>}
      </div>}
      <div style={{display:"flex",alignItems:"center",gap:12,marginTop:10}}>
       {!session&&<button className="primary-small" onClick={()=>void beginSession(a.id)}>Start øvesession</button>}
       {session&&<span className="mini-tag">Session i gang · {completedCount}/{a.steps.length} trin</span>}
       {session&&<button className="primary-small" onClick={()=>void finishSession(a.id)}>Afslut øvesession</button>}
      </div>
      {session&&<div style={{marginTop:10}}>
       <textarea className="reflection" aria-label="Din refleksion til øveopgaven" value={reflectionDrafts[a.id]??""} onChange={e=>setReflectionDrafts(current=>({...current,[a.id]:e.target.value}))} placeholder="Hvordan gik det? Skriv en refleksion til din øvesession..."/>
       <div style={{marginTop:8}}><button className="primary-small" disabled={!(reflectionDrafts[a.id]??"").trim()} onClick={()=>void saveReflection(a.id)}>Gem din tekst</button></div>
      </div>}

     </div></div>;
    })}</div>:myAssignments&&<p className="task-desc">Ingen lektier endnu – din lærer opretter dem.</p>}
    {apiNote&&<p className="task-desc">{apiNote}</p>}
   </section>
   <section className="panel student-more-toggle" id="mere">
    <button className="primary-small" type="button" aria-expanded={showMore} aria-controls="student-extra-panels" onClick={()=>setShowMore((current)=>!current)}>{showMore?"Skjul mine mål, optagelser og historik":"Mere: mine mål, optagelser og historik"}</button>
   </section>
   {showMore&&<div id="student-extra-panels">
   <section className="student-hero"><div><span className="section-kicker">DIN KLAVERREJSE</span><h2>{progression?`Du arbejder mod niveau ${progression.targetLevel.number}.`:"Du arbejder mod dit næste niveau."}</h2><p>{progression?`Du er på niveau ${progression.currentLevel.number} – ${progression.currentLevel.title}. Fortsæt med dine mål – du er godt på vej.`:"Din lærer har ikke startet din progression endnu."}</p></div><div className="level-badge"><strong>{progression?`${progression.currentLevel.number} → ${progression.targetLevel.number}`:"–"}</strong><span>DIT NÆSTE MÅL</span></div></section>
   <section className="panel" id="progression" style={{marginTop:16}}>
    {progression&&progression.areaProgress.length>0 ? <><div className="panel-head"><div><h2 className="panel-title">Dine mål</h2><p className="panel-hint">Mål, som din lærer har godkendt for dig – ikke automatiske AI-vurderinger.</p></div><span className="mini-tag">{progressionSummary?.achievedCount??0} af {progressionSummary?.totalCount??0} mål opnået</span></div>
     {progressionSummary&&<div className="student-focus-grid">
      <div className="student-focus-card"><span className="student-focus-kicker">DET ARBEJDER DU MED NU</span>
       {progressionSummary.activeGoals.length>0?progressionSummary.activeGoals.map(item=><div className="student-focus-goal" key={item.id}><strong>{item.goal.title}</strong><span>{item.area.title}</span>{item.goal.description&&<p>{item.goal.description}</p>}{item.assignment?<Link href="#mine-lektier" className="text-link">Øveopgave: {item.assignment.title} ↗</Link>:<small>Din lærer har endnu ikke knyttet en øveopgave til målet.</small>}</div>):<p className="task-desc">Din lærer har ikke valgt et aktivt fokusområde endnu.</p>}
      </div>
      <div className="student-focus-card"><span className="student-focus-kicker">ET MULIGT NÆSTE SKRIDT</span>
       {progressionSummary.nextGoals.length>0?progressionSummary.nextGoals.map(item=><div className="student-focus-goal" key={item.id}><strong>{item.goal.title}</strong><span>{item.area.title}</span>{item.goal.description&&<p>{item.goal.description}</p>}</div>):<p className="task-desc">Der er ikke registreret et næste mål endnu. Tal med din lærer om, hvad I skal arbejde videre med.</p>}
      </div>
     </div>}
     <div className="goal-list" style={{marginTop:18}}>{progression.areaProgress.map(item=><div className="goal-item" key={item.id}><span>{item.goal.title} <small style={{opacity:0.7}}>({item.area.title})</small></span><span className="mini-tag">{statusLabels[item.status]}</span></div>)}</div>
    </> : <div className="empty-state">Der er endnu ikke godkendte mål at vise.</div>}
   </section>
   {me&&<section className="panel" id="mine-optagelser" style={{marginTop:16}}><div className="panel-head"><div><h2 className="panel-title">Dine optagelser</h2><p className="panel-hint">Optag dit spil og send det til gennemgang, når du vil have feedback.</p></div></div>
    <form className="composer-form" onSubmit={e=>{e.preventDefault();void saveRecording()}}>
     <label>Lektie<select required value={recordingAssignmentId} onChange={e=>setRecordingAssignmentId(e.target.value)}><option value="" disabled>Vælg lektie</option>{(myAssignments??[]).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
     <div>Mikrofon{micRecorder?<button type="button" className="primary-small" style={{marginLeft:8}} onClick={stopMicRecording}>Stop optagelse ■</button>:<button type="button" className="text-link" style={{marginLeft:8}} onClick={()=>void startMicRecording()}>Start optagelse ●</button>}{micRecorder&&<span className="mini-tag" style={{marginLeft:8}}>{formatRecordedSeconds(micSeconds)}</span>}{micBlob&&!micRecorder&&<span className="mini-tag" style={{marginLeft:8}}>Optagelse klar · {formatRecordedSeconds(micSeconds)}<button type="button" className="text-link" style={{marginLeft:6}} onClick={discardMicRecording}>Kassér</button></span>}</div>
     {micError&&<p className="task-desc">{micError}</p>}
     <label>Eller upload en lydfil<input id="optagelse-fil" type="file" accept="audio/*" onChange={e=>pickRecordingFile(e.target.files?.[0]??null)}/></label>
     <label>Varighed i sekunder<input inputMode="numeric" value={recordingDuration} onChange={e=>setRecordingDuration(e.target.value.replace(/[^0-9]/g,""))} placeholder="Udfyldes automatisk"/></label>
     <label>Deling<select value={recordingScope} onChange={e=>setRecordingScope(e.target.value as "PRIVATE"|"TEACHER")}><option value="PRIVATE">Kun mig</option><option value="TEACHER">Del med min lærer</option></select></label>
     <button className="primary-small" type="submit" disabled={!recordingAssignmentId||(micRecorder!==null)||recordingSaving}>{recordingSaving?"Gemmer…":recordingUploadRef.current?.pending?"Prøv upload igen":micBlob?"Gem optagelsen":"Upload optagelse"}</button>
     {recordingError&&<p className="task-desc" role="alert">{recordingError}</p>}
    </form>
    <StudentAudioLibrary
     assets={audioAssets}
     currentUserId={me.user.id}
     analysisJobs={analysisJobs}
     analysisJobsError={analysisJobsError}
     playingId={playingId}
     canShare={Boolean(activeTeacherRel)}
     onPlay={(asset)=>void playAsset(asset)}
     onStartAnalysis={(asset)=>void startAnalysis(asset)}
     onUpdateSharing={updateAudioSharing}
     onDelete={removeAudio}
    />
    <p className="task-desc" style={{marginTop:10}}>Optagelserne er private. Kun du og din lærer, når du deler, kan høre dem.</p>
   </section>}
   {me&&<StudentLessonSchedule />}
   {me&&<StudentAccount displayName={me.user.displayName} email={me.user.email} />}
   <section className="grid-4" style={{marginTop:16}}>
    <div className="stat-card"><div className="stat-label">Øvesessioner i gang</div><div className="stat-value">{sessions.filter(s=>!s.endedAt).length}</div><div className="stat-foot">Startet af dig</div></div>
    <div className="stat-card"><div className="stat-label">Mine lektier</div><div className="stat-value">{myAssignments?myAssignments.length:"–"}</div><div className="stat-foot">Fra din lærer</div></div>
    <div className="stat-card"><div className="stat-label">Gennemførte sessioner</div><div className="stat-value">{sessions.filter(s=>s.endedAt).length}</div><div className="stat-foot">øvesessioner, du har afsluttet</div></div>
    <div className="stat-card"><div className="stat-label">Din lærer</div><div className="stat-value" style={{fontSize:19,marginTop:13}}>{me?.studentOf[0]?.teacher.displayName??"–"}</div><div className="stat-foot">Din underviser i Pil</div></div>
   </section>
   <section className="panel" id="historik" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Din samlede historik</h2><p className="panel-hint">Øvesessioner, lærerens delte feedback, dine private noter og godkendte fremskridt – samlet efter dato.</p></div><span className="mini-tag">{studentHistory.length} hændelser</span></div>
    {studentHistory.length>0?<ol className="student-history-list">{studentHistory.slice(0,40).map(event=><li className="student-history-item" key={event.id}>
     <span className="student-history-dot" aria-hidden="true"/>
     <div><strong>{event.title}</strong><span>{event.description}</span>
      <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString("da-DK",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"})}</time>
      {event.kind==="feedback"&&event.feedback&&<div className="head-actions" style={{marginTop:4}}>
       {event.feedback.audioAsset&&event.feedback.positionSec!=null&&(()=>{const asset=audioAssets.find(item=>item.id===event.feedback!.audioAsset!.id);return asset?<button className="text-link" onClick={()=>void playAsset(asset,event.feedback!.positionSec??0)}>Afspil feedback ▶</button>:null;})()}
       {event.feedback.anchor&&event.feedback.assignment&&myAssignments?.some(a=>a.id===event.feedback!.assignment!.id&&a.pieceVersion)&&<button className="text-link" onClick={()=>{setScoreTaskId(event.feedback!.assignment!.id);setFeedbackAnchor({taskId:event.feedback!.assignment!.id,anchor:event.feedback!.anchor as AnchorLike});window.setTimeout(()=>document.getElementById("mine-lektier")?.scrollIntoView({behavior:"smooth",block:"start"}),0);}}>Vis i noderne ↗</button>}
      </div>}
      {event.kind==="note"&&<span className="mini-tag" style={{width:"fit-content"}}>Kun synlig for dig</span>}
     </div>
    </li>)}</ol>:<p className="task-desc">Din historik bliver samlet her, efterhånden som du øver, får feedback og når dine læringsmål.</p>}
    {studentHistory.length>40&&<p className="task-desc">Viser de 40 seneste hændelser.</p>}
   </section>
   <section className="panel" id="refleksionsdeling" style={{marginTop:16}}>
    <div className="panel-head"><div><h2 className="panel-title">Mine øverefleksioner</h2><p className="panel-hint">Dine refleksioner er private som standard. Du vælger, om din aktuelle lærer må se hver enkelt refleksion – også fra tidligere undervisningsforløb.</p></div></div>
    {sessions.some(item=>item.reflection?.trim())?<div className="goal-list">{sessions.filter(item=>item.reflection?.trim()).map(item=>{
     const title=myAssignments?.find(assignment=>assignment.id===item.assignmentId)?.title??"Tidligere øvesession";
     return <div className="goal-item" key={item.id} style={{alignItems:"flex-start"}}>
      <span style={{flex:1}}><strong>{title}</strong><small style={{display:"block",opacity:0.7}}>{new Date(item.startedAt).toLocaleDateString("da-DK")}</small><span style={{display:"block",marginTop:5}}>{item.reflection}</span><small style={{display:"block",marginTop:5}}>{item.reflectionShared?"Delt med din nuværende lærer":"Privat – kun synlig for dig"}</small></span>
      <button className="text-link" disabled={!activeTeacherRel} onClick={()=>void toggleReflectionSharing(item.id,!item.reflectionShared)}>
       {item.reflectionShared?"Tilbagekald deling":"Del med min lærer"}
      </button>
     </div>;
    })}</div>:<p className="task-desc">Dine refleksioner vises her, når du har gemt dem efter en øvesession.</p>}
    {!activeTeacherRel&&<p className="task-desc">Deling kræver en aktiv lærerrelation. Dine refleksioner forbliver private, indtil du vælger at dele dem.</p>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Tænk over din øvning</h2><p className="panel-hint">{me?"Dine private noter kan kun ses af dig.":"Hvad gik godt? Hvad vil du prøve næste gang?"}</p></div></div>
    <textarea className="reflection" aria-label="Privat note til dig selv" value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="Skriv en lille note til dig selv..."/>
    <div style={{display:"flex",alignItems:"center",gap:12,marginTop:10}}><button className="primary-small" onClick={()=>void saveNote()} disabled={!noteText.trim()}>Gem note</button>{noteStatus&&<span className="status-text">{noteStatus}</span>}</div>
    {notes.length>0&&<div className="goal-list" style={{marginTop:12}}>{notes.map(n=><div className="goal-item" key={n.id}>
     {editingNoteId===n.id
      ?<span style={{display:"flex",gap:8,flex:1}}><input value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} style={{flex:1}}/><button className="text-link" onClick={()=>void saveNoteEdit(n.id)}>Gem</button><button className="text-link" onClick={()=>{setEditingNoteId(null);setNoteDraft("");}}>Annuller</button></span>
      :<span>{n.content}</span>}
     <span>{n.assignment?.title??"Fri note"} · {new Date(n.createdAt).toLocaleDateString("da-DK")}
      {editingNoteId!==n.id&&<button className="text-link" style={{marginLeft:8}} onClick={()=>{setEditingNoteId(n.id);setNoteDraft(n.content);}}>Rediger</button>}
      <button className="text-link" style={{marginLeft:8}} onClick={()=>void removeNote(n.id)}>Slet</button>
     </span>
    </div>)}</div>}
   </section>
   <section className="feedback-card"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><strong>Et tip fra Pil</strong><button className="text-link" onClick={()=>setShowFeedback(v=>!v)}>{showFeedback?"Skjul":"Læs tip"} ↗</button></div><p>{showFeedback?"Prøv at spille de første to takter langsomt tre gange. Hold en lille pause, og prøv derefter at sætte takterne sammen. Det er bedre at spille roligt og sikkert end hurtigt og usikkert.":"Når en passage driller, så gør den mindre. To gode takter er et fint sted at begynde."}</p></section>
   </div>}
  </div>
 </PortalShell>;
}
