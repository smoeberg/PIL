import Link from "next/link";

const areas = ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"];

export default function Home() {
  return (
    <main className="landing">
      <nav className="topbar"><Link className="brand" href="/">pil<span>.</span></Link><span className="topnote">PIANO LEARNING</span><span className="demo-pill">INTERAKTIV PROTOTYPE</span><Link className="text-link" href="/login">Log ind</Link></nav>
      <section className="hero">
        <p className="eyebrow">MERE RETNING I KLAVERUNDERVISNINGEN</p>
        <h1>God øvning.<br/><em>Større musikglæde.</em></h1>
        <p className="hero-copy">Pil forbinder klaverlærerens plan med elevens øvning – fra den første skala til næste niveau.</p>
        <div className="hero-actions"><Link className="button button-dark" href="/student">Gå til elevens øverum <span>↗</span></Link><Link className="button button-light" href="/teacher">Åbn lærerens arbejdsplads <span>↗</span></Link></div>
        <div className="hero-foot"><span>01 — LÆREREN PLANLÆGGER</span><span>02 — ELEVEN ØVER</span><span>03 — PIL FØLGER UDVIKLINGEN</span></div>
      </section>
      <section className="level-preview">
        <div><p className="eyebrow">EN TYDELIG VEJ FREM</p><h2>Ét niveau ad gangen.</h2><p className="muted">Eleven arbejder mod næste niveau med konkrete mål inden for teknik, repertoire og musikforståelse.</p></div>
        <div className="level-track">{Array.from({length:8},(_,i)=><div className={i===2?"level-node current":i===3?"level-node target":"level-node"} key={i}><span>{i+1}</span><small>{i===2?"NU":i===3?"NÆSTE":""}</small></div>)}</div>
      </section>
      <section className="area-strip">{areas.map((a,i)=><div key={a}><span className="area-number">0{i+1}</span><span>{a}</span></div>)}</section>
      <footer className="landing-footer"><span>pil. · Piano Learning</span><span>Eksempeldata – ingen rigtige elevoplysninger</span></footer>
    </main>
  );
}
