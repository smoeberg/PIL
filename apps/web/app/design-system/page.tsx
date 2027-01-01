import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";

const swatches = [
  ["Forest", "#1e3028", "Brand / navigation"], ["Pine", "#315f4c", "Primary action"],
  ["Sage", "#a7c58c", "Focus / accent"], ["Lime", "#d8e6a8", "Progression"],
  ["Paper", "#f4f5f0", "Application background"], ["Ink", "#17231e", "Primary text"],
  ["Muted", "#75817a", "Secondary text"], ["Border", "#e2e6df", "Dividers / outlines"],
];

export default function DesignSystemPage() {
  return <main className="pil-ds-page"><div className="pil-ds-wrap">
    <header className="pil-ds-top"><div className="pil-ds-brand" aria-label="PIL">pil<span>.</span></div><Badge tone="success">Design system · første version</Badge></header>
    <section className="pil-ds-hero" id="design-system-overblik"><div className="pil-ds-kicker">PIL · Designprincipper og komponenter</div>
      <h1>Et roligt og tydeligt arbejdsrum for læring.</h1>
      <p>PILs eksisterende skovgrønne identitet bevares. Designsystemet samler farver, typografi, afstande og genbrugelige komponenter, så elev-, lærer-, organisations- og platformportaler opleves som ét produkt.</p>
    </section>
    <section className="pil-ds-section" id="design-system-farver"><h2>Farver</h2><p>Farverne er løftet fra den eksisterende brugerflade og navngivet som fælles tokens.</p>
      <div className="pil-ds-grid">{swatches.map(([name,color,usage])=><div className="pil-ds-swatch" key={name}><span className="pil-ds-swatch-color" style={{backgroundColor:color}}/><span><strong>{name}</strong><small>{color} · {usage}</small></span></div>)}</div>
    </section>
    <section className="pil-ds-section"><h2>Typografi</h2><p>Manrope bruges til overskrifter og tal. DM Sans bruges til navigation, formularer og brødtekst.</p>
      <Card><div className="pil-ds-kicker">Manrope · overskrift</div><div className="pil-ds-type-sample" style={{fontSize:34,fontWeight:700,letterSpacing:"-.05em"}}>Læring med overblik</div><p style={{margin:0,color:"var(--pil-color-muted)",fontSize:14,lineHeight:1.7}}>DM Sans · Klar tekst hjælper elever, lærere og administratorer med at forstå næste handling.</p></Card>
    </section>
    <section className="pil-ds-section" id="design-system-komponenter"><h2>Knapper og handlinger</h2><p>Primær handling, sekundær handling og diskret navigation har hver sin visuelle vægt.</p>
      <Card><div className="pil-ds-row"><Button>Gem ændringer</Button><Button variant="secondary">Annuller</Button><Button variant="quiet">Se detaljer</Button><Button disabled>Deaktiveret</Button></div></Card>
    </section>
    <section className="pil-ds-section"><h2>Status og feedback</h2><p>Statusfarver bruges konsekvent og ledsages altid af læsbar tekst.</p>
      <Card><div className="pil-ds-row"><Badge tone="success">Gennemført</Badge><Badge tone="warning">Afventer</Badge><Badge tone="danger">Kræver handling</Badge><Badge tone="neutral">Kladde</Badge></div></Card>
    </section>
    <section className="pil-ds-section"><h2>Formularer og data</h2><p>Felter har synlige labels, hjælpetekst og tydelig tastaturfokus.</p>
      <div className="pil-ds-grid"><Card><div className="pil-ds-field"><label htmlFor="ds-student-name">Elevens navn</label><input className="pil-ds-input" id="ds-student-name" defaultValue="Anna Jensen"/><span className="pil-ds-help">Eksempel på et tekstfelt med hjælpetekst.</span></div></Card>
        <div className="pil-ds-stat"><span>Aktive elever</span><strong>24</strong></div><div className="pil-ds-stat"><span>Ventende lektier</span><strong>08</strong></div></div>
    </section>
    <section className="pil-ds-section"><h2>Portalens grundlayout</h2><p>Den eksisterende mørke navigation og lyse arbejdsflade bliver fælles fundament for alle roller.</p>
      <div className="pil-ds-nav-preview"><aside className="pil-ds-nav-side"><strong>pil.</strong><a href="#design-system-overblik" aria-current="page">Overblik</a><a href="#design-system-farver">Farver</a><a href="#design-system-komponenter">Komponenter</a></aside>
        <div className="pil-ds-nav-main"><div className="pil-ds-kicker">Lærerarbejdsplads</div><h3>God eftermiddag</h3><p>Her får du overblik over elever, aktiviteter og næste skridt.</p><div className="pil-ds-grid"><div className="pil-ds-stat"><span>Elever</span><strong>12</strong></div><div className="pil-ds-stat"><span>Aktive forløb</span><strong>09</strong></div></div></div></div>
    </section>
    <footer className="pil-ds-section" style={{paddingTop:20,borderTop:"1px solid var(--pil-color-border)"}}><p>Dette er første referenceversion. Komponenterne udvides og indføres gradvist i de fire portaler efter visuel og funktionel kontrol.</p></footer>
  </div></main>;
}
