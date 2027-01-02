"use client";
import PortalShell from "../../components/portal-shell";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LevelsOverview from "../levels-overview";
import TeacherAnalysisReview from "./analysis-review";
import TeacherStudentProfile from "./student-profile";
import TeacherLessonCalendar from "./lesson-calendar";
import MessagesPanel from "../messages-panel";
import TeacherReportsPanel from "./reports-panel";
import AssignmentEditForm from "./assignment-edit-form";
import { goalsFromProgression } from "./assignment-edit";
import { activeStudentIds, recentPracticeSessions, teacherStats } from "../teacher-stats";
import { anchorLabel, type AnchorLike } from "../musical-anchors";
import { formatRecordedSeconds } from "../media-recorder";

const ScoreViewer=dynamic(()=>import("../score-viewer"),{ssr:false});
const ScoreLayersPanel=dynamic(()=>import("../score-layers"),{ssr:false});
const PianoKeyboard=dynamic(()=>import("../piano-keyboard"),{ssr:false});
const Metronome=dynamic(()=>import("../metronome"),{ssr:false});
import type {AnchoredNote} from "../piano-keyboard";
import {
  apiFetch,
  fetchAudioAssetFile,
  fetchAudioAssets,
  fetchFeedback,
  fetchRelationships,
  fetchTeacherProgression,
  deleteAssignment,
  logout,
  useRoleGate,
  postAudioAsset,
  postFeedback,
  patchFeedback,
  postPiece,
  postTeacherDecision,
  probeAudioDuration,
  uploadPieceScore,
  type Assignment,
  type AudioAsset,
  type AudioAssetInput,
  type Feedback,
  type Me,
  type Piece,
  type PracticeSession,
  type Relationship,
  type TeacherProgression,
} from "../../lib/auth";
import { endRelationship, postRelationshipInvitation, resendRelationshipInvitation } from "../../lib/auth";
import { AudioUploadSession } from "../../lib/audio-upload";

const audioKindLabels: Record<string, string> = {
  REFERENCE: "Reference",
  STUDENT_RECORDING: "Elevens optagelse",
};
const audioRightsLabels: Record<AudioAsset["rightsStatus"], string> = {
  UNKNOWN: "Rettigheder ukendte",
  OWN_WORK: "Eget værk",
  LICENSED: "Licenseret",
  THIRD_PARTY: "Tredjepartsrettighed",
};

function initialsOf(name:string|null){
  return (name??"").trim().split(/\s+/).map(part=>part[0]??"").join("").toUpperCase().slice(0,2)||"?";
}

export default function TeacherPage() {
  const [showLevels,setShowLevels]=useState(false);
  const [selectedStudentId,setSelectedStudentId]=useState<string|null>(null);
  const [me,setMe]=useState<Me|null>(null);
  const [apiAssignments,setApiAssignments]=useState<Assignment[]|null>(null);
  const [pieces,setPieces]=useState<Piece[]>([]);
  const [relationshipId,setRelationshipId]=useState("");
  const [pieceVersionId,setPieceVersionId]=useState("");
  const [title,setTitle]=useState("");
  const [assignmentStep,setAssignmentStep]=useState(1);
  const [pieceTitle,setPieceTitle]=useState("");
  const [pieceComposer,setPieceComposer]=useState("");
  const [pieceFile,setPieceFile]=useState<File|null>(null);
  const [pieceUploading,setPieceUploading]=useState(false);
  const [stepsText,setStepsText]=useState("");
  const [apiNote,setApiNote]=useState<string|null>(null);
  const [feedbackNote,setFeedbackNote]=useState<string|null>(null);
  const [progressions,setProgressions]=useState<Record<string,TeacherProgression|null>>({});
  const [feedbackList,setFeedbackList]=useState<Feedback[]>([]);
  const [feedbackAssignmentId,setFeedbackAssignmentId]=useState("");
  const [feedbackText,setFeedbackText]=useState("");
  const [feedbackAudioId,setFeedbackAudioId]=useState("");
  const [feedbackStamp,setFeedbackStamp]=useState("");
  const [feedbackAnchorKey,setFeedbackAnchorKey]=useState("");
  const [editingAssignmentId,setEditingAssignmentId]=useState<string|null>(null);
  const [relationships,setRelationships]=useState<Relationship[]>([]);
  const [inviteEmail,setInviteEmail]=useState("");
  const [inviteName,setInviteName]=useState("");
  const [inviteNote,setInviteNote]=useState<string|null>(null);
  const [confirmEndRelId,setConfirmEndRelId]=useState<string|null>(null);
  const [goalId,setGoalId]=useState("");
  const [confirmDeleteId,setConfirmDeleteId]=useState<string|null>(null);
  const [goalPick,setGoalPick]=useState<Record<string,{goalId:string;status:"NOT_STARTED"|"IN_PROGRESS"|"ACHIEVED"}>>({});
  const [sessions,setSessions]=useState<PracticeSession[]>([]);
  const [scoreAssignmentId,setScoreAssignmentId]=useState<string|null>(null);
  const [visTastatur,setVisTastatur]=useState(true);
  const [scoreNotes,setScoreNotes]=useState<AnchoredNote[]>([]);
  const [audioAssets,setAudioAssets]=useState<AudioAsset[]>([]);
  const [referenceAssignmentId,setReferenceAssignmentId]=useState("");
  const [referenceFormat,setReferenceFormat]=useState("audio/mpeg");
  const [referenceProvenance,setReferenceProvenance]=useState("");
  const [referenceRightsStatus,setReferenceRightsStatus]=useState<AudioAsset["rightsStatus"]>("UNKNOWN");
  const [referenceScope,setReferenceScope]=useState<"TEACHER"|"ASSIGNMENT">("ASSIGNMENT");
  const [referenceFile,setReferenceFile]=useState<File|null>(null);
  const [referenceSaving,setReferenceSaving]=useState(false);
  const referenceUploadRef=useRef<AudioUploadSession|null>(null);
  if(!referenceUploadRef.current)referenceUploadRef.current=new AudioUploadSession();
  const [playingId,setPlayingId]=useState<string|null>(null);
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const audioUrlRef=useRef<string|null>(null);

  const loadProgressions=useCallback(async (teacherMe: Me)=>{
    const entries=await Promise.all(teacherMe.teacherOf.map(async (link)=>{
      const progression=await fetchTeacherProgression(link.student.id).catch(()=>null);
      return [link.student.id,progression] as const;
    }));
    setProgressions(Object.fromEntries(entries));
  },[]);

  const refresh=useCallback(async (teacherMe: Me)=>{
    await Promise.all([
      loadProgressions(teacherMe),
      fetchFeedback().then(setFeedbackList).catch(()=>{}),
    ]);
  },[loadProgressions]);

  const gate=useRoleGate("teacher");

  useEffect(()=>{
    try{const stored=window.localStorage.getItem("pil.visTastatur");if(stored!==null)setVisTastatur(stored==="1");}catch{/* indstilling er kosmetisk */}
  },[]);
  const toggleTastatur=()=>{
    setVisTastatur(current=>{const next=!current;try{window.localStorage.setItem("pil.visTastatur",next?"1":"0");}catch{/* indstilling er kosmetisk */}return next;});
  };

  useEffect(()=>{
    if(!gate.me)return;
    const data=gate.me;
    setMe(data);
    void refresh(data);
    apiFetch<Assignment[]>("/assignments").then(setApiAssignments).catch(()=>setApiNote("Dine lektier kunne ikke hentes. Prøv igen."));
    apiFetch<PracticeSession[]>("/practice-sessions").then(setSessions).catch(()=>{});
    fetchAudioAssets().then(setAudioAssets).catch(()=>{});
    apiFetch<Piece[]>("/pieces").then(setPieces).catch(()=>{});
    fetchRelationships().then(setRelationships).catch(()=>{});
  },[gate.me,refresh]);

  // Invitation delivery is asynchronous. Refresh only while there are pending
  // relationships so the teacher sees FAILED/SENT without reloading the portal.
  useEffect(()=>{
    if(!me||!relationships.some(r=>r.status==="PENDING"))return;
    let cancelled=false;
    let timeout:ReturnType<typeof setTimeout>|undefined;
    const poll=async()=>{
      try{
        const latest=await fetchRelationships();
        if(!cancelled)setRelationships(latest);
      }catch{/* A transient refresh failure must not hide the existing invitation state. */}
      finally{
        if(!cancelled)timeout=setTimeout(()=>void poll(),5000);
      }
    };
    timeout=setTimeout(()=>void poll(),5000);
    return ()=>{
      cancelled=true;
      if(timeout)clearTimeout(timeout);
    };
  },[me,relationships]);

  async function decide(studentId:string,input:Parameters<typeof postTeacherDecision>[1]){
    try{
      await postTeacherDecision(studentId,input);
      if(me)await refresh(me);
      setApiNote("Din vurdering er gemt.");
    }catch{setApiNote("Din vurdering kunne ikke gemmes. Prøv igen.");}
  }
  async function inviteStudent(){
    const email=inviteEmail.trim().toLowerCase();
    if(!email)return;
    try{
      const created=await postRelationshipInvitation({studentEmail:email,studentName:inviteName.trim()||undefined});
      setRelationships(current=>[created,...current]);
      setInviteEmail("");setInviteName("");
      setInviteNote(created.invitationEmailStatus === "SENT" ? "Mailserveren har accepteret invitationsmailen. Eleven skal stadig acceptere invitationen." : created.invitationEmailStatus === "QUEUED" ? "Invitationen er oprettet, og e-mailen ligger i afsendelseskøen." : "Invitationen er oprettet, men e-mailen er ikke sendt.");
    }catch{
      setInviteNote("Kunne ikke sende invitationen – eleven har måske allerede en aktiv lærer eller en versende invitation.");
    }
  }
  async function resendInvitation(id:string){
    try{
      const updated=await resendRelationshipInvitation(id);
      setRelationships(current=>current.map(r=>r.id===id?updated:r));
      setInviteNote(updated.invitationEmailStatus==="QUEUED"?"E-mailen er sat i afsendelseskøen igen.":"Mailserveren har accepteret invitationsmailen.");
    }catch{
      setInviteNote("Kunne ikke gensende invitationen.");
    }
  }
  async function finishRelationship(id:string){
    try{
      const updated=await endRelationship(id);
      setRelationships(current=>current.map(r=>r.id===id?updated:r));
      setConfirmEndRelId(null);
      setApiNote("Relationen er afsluttet.");
    }catch{setApiNote("Kunne ikke afslutte relationen.");}
  }

  function parseStamp(value:string){
    const trimmed=value.trim();
    const match=/^(\d+):(\d{1,2})$/.exec(trimmed);
    if(match)return Number(match[1])*60+Number(match[2]);
    if(/^\d+$/.test(trimmed))return Number(trimmed);
    return null;
  }
  const feedbackAnchorOptions=useMemo(()=>{
    const assignment=(apiAssignments??[]).find(a=>a.id===feedbackAssignmentId);
    if(!assignment)return [];
    const options:{key:string;label:string;anchor:unknown}[]=[];
    for(const passage of assignment.passages){
      const label=anchorLabel(passage.anchor as AnchorLike);
      if(label)options.push({key:`passage:${passage.id}`,label:`Passage · ${label}${passage.instruction?` · ${passage.instruction}`:""}`,anchor:passage.anchor});
    }
    for(const step of assignment.steps){
      const label=anchorLabel(step.anchor as AnchorLike);
      if(label)options.push({key:`step:${step.id}`,label:`Trin · ${step.title} · ${label}`,anchor:step.anchor});
    }
    return options;
  },[apiAssignments,feedbackAssignmentId]);
  async function giveFeedback(){
    if(!feedbackAssignmentId||!feedbackText.trim())return;
    const asset=audioAssets.find(a=>a.id===feedbackAudioId&&a.assignmentId===feedbackAssignmentId);
    let positionSec:number|undefined;
    if(asset&&feedbackStamp.trim()){
      const parsed=parseStamp(feedbackStamp);
      if(parsed===null){setFeedbackNote("Stedet skal skrives som mm:ss eller som sekunder.");return;}
      positionSec=parsed;
    }
    const anchorOption=feedbackAnchorOptions.find(option=>option.key===feedbackAnchorKey);
    const input:{audioAssetId?:string;positionSec?:number;anchor?:unknown}={};
    if(asset){input.audioAssetId=asset.id;if(positionSec!==undefined)input.positionSec=positionSec;}
    if(anchorOption)input.anchor=anchorOption.anchor;
    try{
      const created=await postFeedback(feedbackAssignmentId,feedbackText.trim(),Object.keys(input).length?input:undefined);
      setFeedbackList(current=>[created,...current]);
      setFeedbackText("");
      setFeedbackStamp("");
      setFeedbackAnchorKey("");
      setFeedbackNote("Feedbacken er delt med eleven.");
    }catch{setFeedbackNote("Kunne ikke dele feedbacken.");}
  }

  function stopPlayback(){
    audioRef.current?.pause();
    audioRef.current=null;
    if(audioUrlRef.current){URL.revokeObjectURL(audioUrlRef.current);audioUrlRef.current=null;}
    setPlayingId(null);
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
    }catch{setApiNote("Kunne ikke afspille lydfilen.");}
  }
  function pickReferenceFile(file:File|null){
    setReferenceFile(file);
    if(file){
      const type=file.type.split(";")[0];
      if(type.startsWith("audio/"))setReferenceFormat(type);
    }
  }
  async function addReferenceAudio(){
    if(!referenceAssignmentId||referenceSaving)return;
    setReferenceSaving(true);
    setApiNote(null);
    const pendingFile=referenceUploadRef.current?.pending?.file??null;
    const fileToUpload=referenceFile??pendingFile;
    try{
      const input:AudioAssetInput={
        kind:"REFERENCE",
        assignmentId:referenceAssignmentId,
        format:referenceFormat,
        durationSec:referenceFile?await probeAudioDuration(referenceFile):undefined,
        provenance:referenceProvenance.trim()||undefined,
        rightsStatus:referenceRightsStatus,
        sharingScope:referenceScope,
      };
      const created=fileToUpload
        ?await referenceUploadRef.current!.save(input,referenceFile)
        :await postAudioAsset(input);
      setAudioAssets(current=>[created,...current]);
      setReferenceFile(null);
      setReferenceProvenance("");
      setReferenceRightsStatus("UNKNOWN");
      const fileInput=document.getElementById("reference-fil") as HTMLInputElement|null;
      if(fileInput)fileInput.value="";
      setApiNote(fileToUpload?"Reference-lyden er uploadet og tilknyttet lektien.":"Reference-lyden er tilknyttet lektien.");
    }catch{setApiNote("Kunne ikke tilknytte reference-lyden.");}
    finally{setReferenceSaving(false);}
  }

  async function removeAssignment(id:string){
    try{
      await deleteAssignment(id);
      setApiAssignments(current=>current?.filter(a=>a.id!==id)??current);
      setConfirmDeleteId(null);
      setApiNote("Lektien er slettet.");
    }catch{setApiNote("Lektien kan ikke slettes – den har øvesessioner.");}
  }
  async function publishFeedback(id:string){
    try{
      const updated=await patchFeedback(id,{status:"SHARED"});
      setFeedbackList(current=>current.map(item=>item.id===id?updated:item));
      setFeedbackNote("Feedbacken er udgivet til eleven.");
    }catch{setFeedbackNote("Kunne ikke udgive feedbacken.");}
  }

  async function createPiece(){
    if(!pieceTitle.trim())return;
    setPieceUploading(true);
    try{
      const created=await postPiece({title:pieceTitle.trim(),composer:pieceComposer.trim()||undefined});
      setPieces(current=>[...current,created]);
      setPieceTitle("");setPieceComposer("");
      const file=pieceFile;
      setPieceFile(null);
      const fileInput=document.getElementById("stykke-nodefil") as HTMLInputElement|null;
      if(fileInput)fileInput.value="";
      if(!file){setApiNote("Stykket er gemt i dit repertoire.");return;}
      try{
        const upload=await uploadPieceScore(created.versions[0].id,file);
        setApiNote(`Stykket er gemt i dit repertoire, og noderne er importeret (${upload.measures} takter, ${upload.parts} stemmer).`);
      }catch(error){
        setApiNote(`Stykket er gemt, men noderne kunne ikke importeres: ${error instanceof Error?error.message:"ukendt fejl"}.`);
      }
    }catch{setApiNote("Stykket kunne ikke gemmes. Prøv igen.");}
    finally{setPieceUploading(false);}
  }

  function startAssignmentForStudent(id:string){
    setRelationshipId(id);
    setGoalId("");
    setAssignmentStep(2);
    if(!pieceVersionId&&pieces[0]?.versions[0])setPieceVersionId(pieces[0].versions[0].id);
    document.getElementById("lektier-api")?.scrollIntoView({behavior:"smooth",block:"start"});
    window.setTimeout(()=>document.getElementById("assignment-title")?.focus(),0);
  }
  async function createAssignment(){
    if(!me||!relationshipId||!pieceVersionId||!title.trim())return;
    try{
      const created=await apiFetch<Assignment>("/assignments",{method:"POST",body:JSON.stringify({
        relationshipId,
        pieceVersionId,
        levelGoalId:goalId||undefined,
        title,
        steps:stepsText.split("\n").map(step=>step.trim()).filter(Boolean).map(step=>({title:step})),
      })});
      setApiAssignments(current=>[created,...(current??[])]);
      setTitle("");setStepsText("");setGoalId("");setAssignmentStep(1);setApiNote("Lektien er gemt.");
    }catch{setApiNote("Lektien kunne ikke gemmes. Prøv igen.");}
  }
  const stats=useMemo(()=>{
    if(!me)return null;
    return teacherStats({now:new Date(),teacherOf:me.teacherOf,assignments:apiAssignments,sessions,progressions});
  },[me,progressions,sessions,apiAssignments]);
  const focusAreas=useMemo(()=>{
    if(!me)return [];
    const counts=new Map<string,number>();
    for(const link of me.teacherOf){
      const area=progressions[link.student.id]?.areaProgress.find(item=>item.status==="IN_PROGRESS")?.area.title;
      if(area)counts.set(area,(counts.get(area)??0)+1);
    }
    return [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4);
  },[me,progressions]);
  const recentActivity=useMemo(()=>{
    if(!me)return [];
    const studentNames=new Map(me.teacherOf.map(link=>[link.student.id,link.student.displayName??"Elev"]));
    const assignmentTitles=new Map((apiAssignments??[]).map(a=>[a.id,a.title]));
    return recentPracticeSessions(sessions,activeStudentIds(me.teacherOf))
      .map(session=>({
        key:session.id,
        name:studentNames.get(session.studentId)??"En elev",
        detail:assignmentTitles.get(session.assignmentId)??"Uden titel",
        when:new Date(session.startedAt).toLocaleString("da-DK",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}),
      }));
  },[me,sessions,apiAssignments]);
  const goalOptions=useMemo(()=>{
    const studentId=(me?.teacherOf??[]).find(link=>link.relationshipId===relationshipId)?.student.id;
    const progression=studentId?progressions[studentId]:undefined;
    if(!progression)return [];
    const goals=new Map<string,{id:string;title:string;areaTitle:string}>();
    for(const level of [progression.currentLevel,progression.targetLevel]){
      for(const area of level.areas){
        for(const goal of area.goals){
          if(!goals.has(goal.id))goals.set(goal.id,{id:goal.id,title:goal.title,areaTitle:area.title});
        }
      }
    }
    return [...goals.values()];
  },[me,progressions,relationshipId]);
  return <PortalShell sectionLabel="UNDERVISNING" userLabel={me?.user.email ?? "Lærerarbejdsplads"} onboardingRole="teacher" navigation={[
    { href: "/teacher", label: "Overblik", icon: "⌂", active: true },
    { href: "#elever", label: "Mine elever", icon: "♙" },
    { href: "#kalender", label: "Kalender", icon: "◷" },
    { href: "#beskeder", label: "Beskeder", icon: "✉" },
    { href: "#rapporter", label: "Rapporter", icon: "▥" },
    { href: "#lektier-api", label: "Lektier", icon: "▤" },
    { href: "#niveauer", label: "Niveauer", icon: "↗" },
  ]}>
    <div className="main-area teacher-page">
      <header className="page-head"><div><h1>{me?`Hej, ${me.user.displayName?.split(" ")[0]??"lærer"}`:"Lærerarbejdsplads"}</h1><p className="page-sub">Her er overblikket over dine elever og deres næste skridt.</p></div><div className="head-actions">{me?<><div className="avatar">{initialsOf(me.user.displayName)}</div><button className="text-link" onClick={logout}>Log ud</button></>:<Link className="text-link" href="/login">Log ind ↗</Link>}</div></header>
      {me && <details className="teacher-secondary-tools">
        <summary>Analyse og faglig vurdering</summary>
        <TeacherAnalysisReview />
      </details>}
      <section className="grid-4">
        <div className="stat-card"><div className="stat-label">Aktive elever</div><div className="stat-value">{stats?stats.students:"–"}</div><div className="stat-foot">Aktive undervisningsrelationer</div></div>
        <div className="stat-card"><div className="stat-label">Aktive lektier</div><div className="stat-value">{stats?stats.assignments:"–"}</div><div className="stat-foot">For dine aktive elever</div></div>
        <div className="stat-card"><div className="stat-label">Øvesessioner denne uge</div><div className="stat-value">{stats?stats.sessionsThisWeek:"–"}</div><div className="stat-foot">Siden mandag morgen</div></div>
        <div className="stat-card"><div className="stat-label">Kræver opmærksomhed</div><div className="stat-value">{stats?stats.standingStill:"–"}</div><div className="stat-foot">Uden ny godkendt progression i 14 dage</div></div>
      </section>
      <section className="panel" id="elever">
        <div className="panel-head"><div><h2 className="panel-title">Dine elever</h2><p className="panel-hint">Aktuelt niveau, målniveau og vigtigste fokusområde.</p></div><button className="primary-small" onClick={()=>document.getElementById("lektier-api")?.scrollIntoView({behavior:"smooth",block:"start"})}>＋ Ny lektie</button></div>
        {me?<div className="student-list">{me.teacherOf.map(link=>{
          const progression=progressions[link.student.id];
          const name=link.student.displayName??"Elev";
          const initials=name.split(" ").map(part=>part[0]??"").join("").toUpperCase();
          const achieved=progression?.areaProgress.filter(item=>item.status==="ACHIEVED").length??0;
          const total=progression?.areaProgress.length??0;
          const pct=total>0?Math.round(achieved/total*100):0;
          return <div className="student-row" key={link.student.id}>
            <div className="student-info"><div className="student-avatar">{initials}</div><div><div className="student-name">{name}</div><div className="student-meta">{progression?`${achieved} af ${total} godkendte mål`:"Ingen progression startet"}</div></div></div>
            <div><span className="level-tag">{progression?`Niveau ${progression.currentLevel.number} → ${progression.targetLevel.number}`:"Niveau –"}</span></div>
            <div className="progress-cell"><div className="progress-caption"><span>{progression?.areaProgress[0]?.area.title??"–"}</span><span>{pct}%</span></div><div className="progress-track"><div className="progress-fill" style={{width:pct+"%"}}/></div></div>
            <div className="status-text"><span className="status-dot"/>{progression?"Progression i gang":"Venter på opstart"}</div>
            <span className="head-actions">
              <button className="text-link" type="button" aria-label={`Opret lektie for ${name}`} onClick={()=>startAssignmentForStudent(link.relationshipId)}>Opret lektie</button>
              <button className="text-link" type="button" aria-expanded={selectedStudentId===link.student.id} onClick={()=>setSelectedStudentId(current=>current===link.student.id?null:link.student.id)}>{selectedStudentId===link.student.id?"Luk profil":"Vis profil"}</button>
            </span>
          </div>;
        })}{me.teacherOf.length===0&&<div className="empty-state">Ingen aktive elever på din konto endnu – invitér din første elev nedenfor.</div>}</div>:<div className="student-list"><div className="empty-state">Log ind for at se dine elever. <Link className="text-link" href="/login">Log ind ↗</Link></div></div>}
      </section>
      {me && <MessagesPanel me={me} />}
      {me&&selectedStudentId&&(()=>{
        const link=me.teacherOf.find(item=>item.student.id===selectedStudentId);
        if(!link)return null;
        return <TeacherStudentProfile
          student={link.student}
          relationshipId={link.relationshipId}
          progression={progressions[selectedStudentId]??null}
          assignments={apiAssignments??[]}
          sessions={sessions}
          feedback={feedbackList}
          onClose={()=>setSelectedStudentId(null)}
        />;
      })()}
      {me&&<section className="panel" id="relationer" style={{marginTop:16}}>
        <div className="panel-head"><div><h2 className="panel-title">Invitationer og relationer</h2><p className="panel-hint">Invitér en elev via e-mail. Når eleven accepterer, kan I begynde undervisningen. Der kan kun være én aktiv lærer ad gangen.</p></div></div>
        <form onSubmit={e=>{e.preventDefault();void inviteStudent();}} style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"flex-end"}}>
          <label style={{flex:"1 1 220px"}}>Elevens e-mail<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="elev@eksempel.dk"/></label>
          <label style={{flex:"1 1 180px"}}>Navn (valgfri)<input value={inviteName} onChange={e=>setInviteName(e.target.value)} placeholder="Fx Alma Lorenzen"/></label>
          <button className="primary-small" type="submit">Send invitation</button>
        </form>
        {inviteNote&&<p className="task-desc" style={{marginTop:8}}>{inviteNote}</p>}
        {relationships.filter(r=>r.status==="PENDING"||r.status==="ACTIVE").length>0&&<div className="activity-list" style={{marginTop:12}}>
          {relationships.filter(r=>r.status==="PENDING"||r.status==="ACTIVE").map(r=>{
            const pending=r.status==="PENDING";
            const studentName=r.student.displayName??r.student.email??"Elev";
            return <div className="activity-item" key={r.id}>
              <div className="activity-mark">{pending?"…":"♪"}</div>
              <div className="activity-copy"><strong>{pending?`Invitation til ${studentName}`:`${studentName} · aktiv elev`}</strong><small>{pending?(r.invitationEmailStatus==="SENT"?"Mailserveren har accepteret e-mailen · afventer elevens accept.":r.invitationEmailStatus==="FAILED"?"E-mailafsendelsen fejlede. Invitationen er stadig aktiv og kan gensendes.":r.invitationEmailStatus==="QUEUED"?"E-mailen ligger i afsendelseskøen.":"E-mailen er endnu ikke sendt."):"Relationen er aktiv."}</small></div>
              {pending&&r.invitationEmailStatus==="FAILED"&&<button className="text-link" onClick={()=>void resendInvitation(r.id)}>Gensend e-mail</button>}
              {confirmEndRelId===r.id?<><button className="text-link" onClick={()=>void finishRelationship(r.id)}>{pending?"Ja, træk tilbage":"Ja, afslut"}</button><button className="text-link" onClick={()=>setConfirmEndRelId(null)}>Annullér</button></>:<button className="text-link" onClick={()=>setConfirmEndRelId(r.id)}>{pending?"Træk tilbage":"Afslut"}</button>}
            </div>;
          })}
        </div>}
        {relationships.some(r=>r.status==="ENDED"||r.status==="REVOKED")&&<p className="task-desc" style={{marginTop:10}}>{relationships.filter(r=>r.status==="ENDED"||r.status==="REVOKED").length} tidligere undervisningsforløb i historikken.</p>}
      </section>}
      {me&&<details className="teacher-secondary-tools" id="rapporter">
        <summary>Rapporter og eksport</summary>
        <TeacherReportsPanel />
      </details>}
      {me&&<TeacherLessonCalendar teacherOf={me.teacherOf}/>}
      <section className="panel" id="lektier-api">
        <div className="panel-head"><div><h2 className="panel-title">Lektier og repertoire</h2><p className="panel-hint">{me?"Dine lektier og dit repertoire.":"Log ind for at se og oprette rigtige lektier."}</p></div>{!me&&<Link className="text-link" href="/login">Log ind ↗</Link>}</div>
        {apiAssignments&&apiAssignments.length>0&&<div className="goal-list">{apiAssignments.map(a=><div className="goal-item" key={a.id}>
          {editingAssignmentId===a.id
            ?<AssignmentEditForm assignment={a} goalOptions={goalsFromProgression(progressions[me?.teacherOf.find(link=>link.relationshipId===a.relationship.id)?.student.id ?? ""])} onSaved={(updated)=>{setApiAssignments(current=>current?.map(item=>item.id===updated.id?updated:item)??current);setEditingAssignmentId(null);setApiNote("Lektien er opdateret.");}} onCancel={()=>setEditingAssignmentId(null)}/>
            :<span>{a.title}{a.levelGoal&&<span className="mini-tag" style={{marginLeft:8}}>{a.levelGoal.area.title} · {a.levelGoal.title}</span>}</span>}
          <span>
            {a.pieceVersion?.piece?.title??"—"} · {a.steps.length} trin
            {editingAssignmentId!==a.id&&<button className="text-link" style={{marginLeft:8}} onClick={()=>setEditingAssignmentId(a.id)}>Rediger</button>}
            {a.pieceVersion&&editingAssignmentId!==a.id&&<button className="text-link" style={{marginLeft:8}} onClick={()=>setScoreAssignmentId(scoreAssignmentId===a.id?null:a.id)}>Vis noder</button>}
            {confirmDeleteId===a.id
              ?<button className="text-link" style={{marginLeft:8}} onClick={()=>void removeAssignment(a.id)}>Bekræft sletning?</button>
              :<button className="text-link" style={{marginLeft:8}} onClick={()=>setConfirmDeleteId(a.id)}>Slet</button>}
          </span>
        </div>)}</div>}
        {scoreAssignmentId&&apiAssignments&&(apiAssignments.find(a=>a.id===scoreAssignmentId)?.pieceVersion)&&(()=>{const sa=apiAssignments.find(x=>x.id===scoreAssignmentId)!;return <div style={{marginTop:12}}>
         <div style={{display:"flex",gap:12,alignItems:"center",marginBottom:6}}>
          <button className="text-link" onClick={toggleTastatur} aria-pressed={visTastatur}>{visTastatur?"Skjul tastatur":"Vis tastatur"}</button>
         </div>
         <ScoreViewer pieceVersionId={sa.pieceVersion.id} title={`Noder: ${sa.pieceVersion.piece.title}`} anchors={[...sa.passages.map(p=>p.anchor),...sa.steps.map(s=>s.anchor)].filter(x=>x!=null)} onAnchoredNotes={setScoreNotes}/>
         {visTastatur&&<PianoKeyboard notes={scoreNotes} title="Taster i de fremhævede passager"/>}
         <div style={{marginTop:10}}><Metronome/></div>
         {me&&<ScoreLayersPanel assignmentId={sa.id} pieceVersionId={sa.pieceVersion.id} pieceTitle={sa.pieceVersion.piece.title} role="teacher" userId={me.user.id}/>}
        </div>;})()}
        {apiAssignments&&apiAssignments.length===0&&<p className="task-desc">Ingen lektier endnu.</p>}
        {me&&<div className="assignment-wizard" aria-label="Opret lektie">
          <ol className="assignment-wizard-steps" aria-label="Trin i lektieoprettelsen">
            <li aria-current={assignmentStep===1?"step":undefined}>1. Elev og stykke</li>
            <li aria-current={assignmentStep===2?"step":undefined}>2. Titel og mål</li>
            <li aria-current={assignmentStep===3?"step":undefined}>3. Øvetrin</li>
          </ol>
          {assignmentStep===1&&<div className="composer-form assignment-wizard-step">
            <label>Elev<select required aria-label="Elev" value={relationshipId} onChange={e=>{setRelationshipId(e.target.value);setGoalId("");}}><option value="" disabled>Vælg elev</option>{me.teacherOf.map(r=><option key={r.relationshipId} value={r.relationshipId}>{r.student.displayName??"Elev"}</option>)}</select></label>
            <label>Stykke<select required aria-label="Stykke" value={pieceVersionId} onChange={e=>setPieceVersionId(e.target.value)}><option value="" disabled>Vælg stykke</option>{pieces.flatMap(p=>p.versions.map(v=><option key={v.id} value={v.id}>{p.title} · v{v.version}</option>))}</select></label>
            <div className="assignment-wizard-actions"><button className="primary-small" type="button" disabled={!relationshipId||!pieceVersionId} onClick={()=>setAssignmentStep(2)}>Næste</button></div>
          </div>}
          {assignmentStep===2&&<div className="composer-form assignment-wizard-step">
            <label>Opgavetitel<input id="assignment-title" required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Fx G-dur skala og lille etude"/></label>
            <label>Læringsmål (valgfrit)<select aria-label="Læringsmål" value={goalId} onChange={e=>setGoalId(e.target.value)}><option value="">Intet særligt mål</option>{goalOptions.map(goal=><option key={goal.id} value={goal.id}>{goal.areaTitle} · {goal.title}</option>)}</select></label>
            <div className="assignment-wizard-actions"><button className="secondary-small" type="button" onClick={()=>setAssignmentStep(1)}>Tilbage</button><button className="primary-small" type="button" disabled={!title.trim()} onClick={()=>setAssignmentStep(3)}>Næste</button></div>
          </div>}
          {assignmentStep===3&&<div className="composer-form assignment-wizard-step">
            <label>Øvetrin (valgfrit, ét pr. linje)<textarea aria-label="Øvetrin (valgfrit)" value={stepsText} onChange={e=>setStepsText(e.target.value)} placeholder={"Spil langsomt\nGentag det svære sted"}/></label>
            <p className="assignment-wizard-summary">Lektie til {me.teacherOf.find(r=>r.relationshipId===relationshipId)?.student.displayName??"eleven"}: <strong>{title}</strong></p>
            <div className="assignment-wizard-actions"><button className="secondary-small" type="button" onClick={()=>setAssignmentStep(2)}>Tilbage</button><button className="primary-small" type="button" disabled={!title.trim()} onClick={()=>void createAssignment()}>Opret lektie</button></div>
          </div>}
        </div>}
        {me&&<form className="composer-form" style={{marginTop:8,borderTop:"1px solid rgba(0,0,0,0.08)",paddingTop:16}} onSubmit={e=>{e.preventDefault();void createPiece()}}>
          <label>Titel<input required value={pieceTitle} onChange={e=>setPieceTitle(e.target.value)} placeholder="Fx Lille etude i C-dur"/></label>
          <label>Komponist<input value={pieceComposer} onChange={e=>setPieceComposer(e.target.value)} placeholder="Fx egen komposition"/></label>
          <label>Nodefil (MusicXML eller MXL, valgfri)<input id="stykke-nodefil" type="file" accept=".xml,.musicxml,.mxl" onChange={e=>setPieceFile(e.target.files?.[0]??null)}/></label>
          <button className="primary-small" type="submit" disabled={pieceUploading}>{pieceUploading?"Gemmer…":"Opret stykke i repertoiret"}</button>
        </form>}
        {apiNote&&<p className="task-desc">{apiNote}</p>}
      </section>
      {me&&<section className="panel" id="lyd" style={{marginTop:16}}>
        <div className="panel-head"><div><h2 className="panel-title">Lyd og optagelser</h2><p className="panel-hint">Tilknyt lyd til lektier, og følg elevens optagelser.</p></div></div>
        {audioAssets.length>0?<div className="goal-list" style={{marginBottom:12}}>{audioAssets.map(asset=>
          <div className="goal-item" key={asset.id}>
            <span>{audioKindLabels[asset.kind]??asset.kind}{asset.assignment?` · ${asset.assignment.title}`:""}<small style={{opacity:0.7,marginLeft:6}}>{asset.format}{asset.durationSec?` · ${asset.durationSec} sek`:""}{asset.provenance?` · ${asset.provenance}`:""}</small></span>
            <span>
              <span className="mini-tag" style={{marginRight:8}}>{audioRightsLabels[asset.rightsStatus]??asset.rightsStatus}</span>
              <span className="mini-tag" style={{marginRight:8}}>{asset.sharingScope==="PRIVATE"?"Privat":asset.sharingScope==="TEACHER"?"Delt med lærer":"Delt på lektien"}</span>
              {asset.checksum&&<button className="text-link" onClick={()=>void playAsset(asset)}>{playingId===asset.id?"Stop ■":"Afspil ▶"}</button>}
            </span>
          </div>)}
        </div>:<p className="task-desc">Ingen lyd registreret endnu.</p>}
        <form className="composer-form" onSubmit={e=>{e.preventDefault();void addReferenceAudio()}}>
          <label>Lektie
            <select required value={referenceAssignmentId} onChange={e=>setReferenceAssignmentId(e.target.value)}>
              <option value="" disabled>Vælg lektie</option>
              {(apiAssignments??[]).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </label>
          <label>Lydfil (valgfri)
            <input id="reference-fil" type="file" accept="audio/*" onChange={e=>pickReferenceFile(e.target.files?.[0]??null)}/>
          </label>
          <label>Kilde
            <input value={referenceProvenance} onChange={e=>setReferenceProvenance(e.target.value)} placeholder="Fx egen indspilning eller udgiver"/>
          </label>
          <label>Rettighedsstatus
            <select aria-label="Rettighedsstatus for reference-lyd" value={referenceRightsStatus} onChange={e=>setReferenceRightsStatus(e.target.value as AudioAsset["rightsStatus"])}>
              <option value="UNKNOWN">Rettigheder ukendte</option>
              <option value="OWN_WORK">Eget værk</option>
              <option value="LICENSED">Licenseret</option>
              <option value="THIRD_PARTY">Tredjepartsrettighed</option>
            </select>
          </label>
          <label>Deling
            <select value={referenceScope} onChange={e=>setReferenceScope(e.target.value as "TEACHER"|"ASSIGNMENT")}>
              <option value="ASSIGNMENT">Delt med eleven på lektien</option>
              <option value="TEACHER">Kun for mig</option>
            </select>
          </label>
          <button className="primary-small" type="submit" disabled={!referenceAssignmentId||referenceSaving}>{referenceSaving?"Gemmer…":referenceUploadRef.current?.pending?"Prøv upload igen":"Tilknyt reference-lyd"}</button>
        </form>
      </section>}
      {me&&<section className="panel" id="progression">
        <div className="panel-head"><div><h2 className="panel-title">Progression og feedback</h2><p className="panel-hint">Godkend mål, hjælp eleverne videre, og del feedback.</p></div></div>
        {me.teacherOf.map(link=>{
          const progression=progressions[link.student.id];
          const name=link.student.displayName??"Elev";
          const levels=progression?[progression.currentLevel,...(progression.targetLevel.number!==progression.currentLevel.number?[progression.targetLevel]:[])]:[];
          const goals=levels.flatMap(level=>level.areas.flatMap(area=>area.goals.map(goal=>({goal,area,levelNumber:level.number}))));
          const pick=goalPick[link.student.id];
          return <div key={link.student.id} style={{marginBottom:24}}>
            <h3 style={{margin:"8px 0 4px"}}>{name}{progression?` · niveau ${progression.currentLevel.number} → ${progression.targetLevel.number}`:""}</h3>
            {progression&&progression.areaProgress.length>0&&<div className="goal-list" style={{marginBottom:8}}>{progression.areaProgress.map(item=><div className="goal-item" key={item.id}><span>{item.goal.title} <small style={{opacity:0.7}}>({item.area.title})</small></span><span className="mini-tag">{item.status==="ACHIEVED"?"Gennemført":item.status==="IN_PROGRESS"?"I gang":"Ikke påbegyndt"}</span></div>)}</div>}
            {progression&&goals.length>0&&<div className="composer-form" style={{marginTop:8}}>
              <label>Mål
                <select value={pick?.goalId??""} onChange={e=>setGoalPick(current=>({...current,[link.student.id]:{goalId:e.target.value,status:current[link.student.id]?.status??"ACHIEVED"}}))}>
                  <option value="" disabled>Vælg mål</option>
                  {goals.map(({goal,area,levelNumber})=><option key={goal.id} value={goal.id}>{`Niveau ${levelNumber} · ${area.title} · ${goal.title}`}</option>)}
                </select>
              </label>
              <label>Status
                <select value={pick?.status??"ACHIEVED"} onChange={e=>setGoalPick(current=>({...current,[link.student.id]:{goalId:current[link.student.id]?.goalId??"",status:e.target.value as "NOT_STARTED"|"IN_PROGRESS"|"ACHIEVED"}}))}>
                  <option value="ACHIEVED">Gennemført</option>
                  <option value="IN_PROGRESS">I gang</option>
                  <option value="NOT_STARTED">Ikke påbegyndt</option>
                </select>
              </label>
              <button className="primary-small" type="button" disabled={!pick?.goalId} onClick={()=>{if(pick?.goalId)void decide(link.student.id,{decision:"APPROVE_GOAL",goalId:pick.goalId,approvedStatus:pick.status});}}>Godkend mål</button>
            </div>}
            {progression&&<button className="text-link" style={{marginTop:4}} onClick={()=>void decide(link.student.id,{decision:"ADVANCE_LEVEL",targetLevelId:progression.targetLevelId,reason:"Flyttet op fra lærerportalen."})}>Flyt eleven op til niveau {progression.targetLevel.number} ↑</button>}
            {!progression&&<p className="task-desc">Elevens progression er ikke startet endnu.</p>}
          </div>;
        })}
        <div className="composer-form" style={{marginTop:16,borderTop:"1px solid rgba(0,0,0,0.08)",paddingTop:16}}>
          <label>Lektie
            <select value={feedbackAssignmentId} onChange={e=>{setFeedbackAssignmentId(e.target.value);setFeedbackAudioId("");setFeedbackStamp("");setFeedbackAnchorKey("");}}>
              <option value="" disabled>Vælg lektie</option>
              {(apiAssignments??[]).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </label>
          <label>Feedback til eleven
            <textarea value={feedbackText} onChange={e=>setFeedbackText(e.target.value)} placeholder="Skriv en kort, konkret besked..."/>
          </label>
          <label>Optagelse (valgfri)
            <select value={feedbackAudioId} onChange={e=>{setFeedbackAudioId(e.target.value);setFeedbackStamp("");}}>
              <option value="">Ingen</option>
              {audioAssets.filter(a=>a.assignmentId===feedbackAssignmentId&&a.kind==="STUDENT_RECORDING"&&a.checksum).map(a=><option key={a.id} value={a.id}>{`Elevoptagelse${a.durationSec?` · ${a.durationSec} sek`:""}`}</option>)}
            </select>
          </label>
          {feedbackAudioId&&<label>Sted (mm:ss)
            <span style={{display:"flex",gap:8,alignItems:"center"}}>
              <input value={feedbackStamp} onChange={e=>setFeedbackStamp(e.target.value)} placeholder="Fx 1:23"/>
              <button className="text-link" type="button" onClick={()=>{const sec=audioRef.current?.currentTime;if(sec!=null)setFeedbackStamp(`${Math.floor(sec/60)}:${String(Math.floor(sec%60)).padStart(2,"0")}`);else setFeedbackNote("Afspil en optagelse først – så sætter knappen stedet fra afspilleren.");}}>Sæt fra afspilleren</button>
            </span>
          </label>}
          {feedbackAnchorOptions.length>0&&<label>Sted i noderne (valgfri)
            <select value={feedbackAnchorKey} onChange={e=>setFeedbackAnchorKey(e.target.value)}>
              <option value="">Hele stykket</option>
              {feedbackAnchorOptions.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
          </label>}
          <button className="primary-small" type="button" disabled={!feedbackAssignmentId||!feedbackText.trim()} onClick={()=>void giveFeedback()}>Del feedback</button>
        </div>
        {feedbackList.length>0&&<div className="goal-list" style={{marginTop:12}}>{feedbackList.map(f=>{const fAsset=f.audioAsset?audioAssets.find(a=>a.id===f.audioAsset!.id):undefined;return <div className="goal-item" key={f.id}><span>{f.content}{f.positionSec!=null&&<small style={{opacity:0.7,marginLeft:6}}>kl. {formatRecordedSeconds(f.positionSec)}</small>}{anchorLabel(f.anchor)&&<small style={{opacity:0.7,marginLeft:6}}>📍 {anchorLabel(f.anchor)}</small>}</span><span>{fAsset&&f.positionSec!=null&&<button className="text-link" style={{marginRight:8}} onClick={()=>void playAsset(fAsset,f.positionSec??0)}>Afspil fra {formatRecordedSeconds(f.positionSec)} ▶</button>}{f.assignment?.title??"Generel"} · {f.status==="DRAFT"?"Kladde":"Delt"}{f.status==="DRAFT"&&<button className="text-link" style={{marginLeft:8}} onClick={()=>void publishFeedback(f.id)}>Udgiv</button>}</span></div>;})}</div>}
        {feedbackNote&&<p className="task-desc">{feedbackNote}</p>}
      </section>}

      <div className="two-col">
        <section className="panel" id="niveauer"><div className="panel-head"><div><h2 className="panel-title">Fokus denne uge</h2><p className="panel-hint">Områder, hvor eleverne arbejder mod næste niveau.</p></div><button className="text-link" onClick={()=>setShowLevels(v=>!v)}>{showLevels?"Skjul niveauer":"Se niveauer ↗"}</button></div><div className="goal-list">
          {focusAreas.length>0?focusAreas.map(([area,count])=><div className="goal-item" key={area}><span>{area}</span><span>{count} {count===1?"elev":"elever"}</span></div>):<p className="task-desc">Ingen elever har mål i gang endnu.</p>}
        </div>{showLevels&&<LevelsOverview/>}</section>
        <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Seneste aktivitet</h2><p className="panel-hint">Fra elevens øverum.</p></div></div><div className="activity-list">{recentActivity.length>0?recentActivity.map(item=><div className="activity-item" key={item.key}><div className="activity-mark">♪</div><div className="activity-copy"><strong>{item.name} har startet en øvesession</strong><small>{item.detail} · {item.when}</small></div></div>):<div className="empty-state">Ingen øvesessioner endnu.</div>}</div></section>
      </div>
    </div>
  </PortalShell>;
}
