/* global console, fetch, Buffer, process */

const BASE = "http://localhost:4100";
let passed = 0;
let failed = 0;

function ok(condition, label, extra = "") {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} ${extra}`);
  }
}

async function api(token, method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined && !(body instanceof Buffer) ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body instanceof Buffer ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* tomt svar er tilladt */ }
  return { status: res.status, json, headers: res.headers };
}

async function devLogin(email) {
  const res = await api(null, "POST", "/auth/dev-login", { email });
  ok(res.status === 200, `login ${email}`);
  return res.json.token;
}

const RUN = Date.now().toString(36);
const STUDENT_EMAIL = `elev-${RUN}@example.test`;
const TEACHER2_EMAIL = `kaj-${RUN}@example.test`;

/** Bygger en minimal MXL-fil (stored ZIP) med container.xml og noden. */
function buildMxl(xml) {
  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
    return (crc ^ 0xffffffff) >>> 0;
  };
  const container = `<?xml version="1.0" encoding="UTF-8"?>
<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;
  const entries = [
    { name: "META-INF/container.xml", bytes: Buffer.from(container, "utf-8") },
    { name: "score.musicxml", bytes: Buffer.from(xml, "utf-8") },
  ];
  const chunks = [];
  const central = [];
  let localOffset = 0;
  for (const item of entries) {
    const nameBytes = Buffer.from(item.name, "ascii");
    const crc = crc32(item.bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(item.bytes.length, 18);
    local.writeUInt32LE(item.bytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const localRecord = Buffer.concat([local, nameBytes, item.bytes]);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(item.bytes.length, 20);
    cd.writeUInt32LE(item.bytes.length, 24);
    cd.writeUInt16LE(nameBytes.length, 28);
    cd.writeUInt32LE(localOffset, 42);
    central.push(Buffer.concat([cd, nameBytes]));
    chunks.push(localRecord);
    localOffset += localRecord.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...chunks, centralBuf, end]);
}

async function main() {
  console.log("A. Kerneløb: ny elev fra invitation til feedback");
  const teacher1 = await devLogin("maria@example.test");

  let res = await api(teacher1, "POST", "/relationships", { studentEmail: STUDENT_EMAIL, studentName: "Grete Jensen" });
  ok(res.status === 201, "lærer inviterer ny elev", JSON.stringify(res.json));
  const relId = res.json.id;
  ok(res.json.status === "PENDING", "relationen starter som PENDING");

  const student = await devLogin(STUDENT_EMAIL);
  res = await api(student, "POST", `/relationships/${relId}/accept`);
  ok(res.status === 200, "elev accepterer invitationen");
  ok(!!res.json.progressionProfile, "progressionsprofil oprettes automatisk ved accept");

  res = await api(student, "GET", "/me");
  ok(res.json.studentOf?.length === 1, "elevens /me viser aktive relation");

  // Stykke med MusicXML (inkl. nodestruktur → ankre kan bruges)
  const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1"><attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`;
  res = await api(teacher1, "POST", "/pieces", { title: "Menuet i G", composer: "Christian Petzold" });
  ok(res.status === 201, "lærer opretter stykke", JSON.stringify(res.json));
  const piece = res.json;
  const versionId = piece.versions[0].id;

  res = await api(teacher1, "POST", `/piece-versions/${versionId}/score`, Buffer.from(musicXml, "utf-8"), { "content-type": "application/octet-stream" });
  ok(res.status === 201, "lærer uploader MusicXML til nodeversion", JSON.stringify(res.json));

  res = await api(teacher1, "GET", `/piece-versions/${versionId}/structure`);
  ok(res.status === 200 && (res.json.measures?.length ?? 0) >= 2, "normaliseret struktur kan hentes (measureId + events)");
  const measureId = res.json.measures[0].id;

  res = await api(teacher1, "POST", "/pieces", { title: "Menuet i G (MXL)", composer: "Christian Petzold" });
  const mxlVersionId = res.json.versions[0].id;
  res = await api(teacher1, "POST", `/piece-versions/${mxlVersionId}/score`, buildMxl(musicXml), { "content-type": "application/octet-stream" });
  ok(res.status === 201 && res.json.sourceKind === "MXL", "MXL-pakke importeres (container.xml + rootfile)", JSON.stringify(res.json));

  res = await api(teacher1, "POST", `/piece-versions/${mxlVersionId}/score`, Buffer.from("dette er ikke xml"), { "content-type": "application/octet-stream" });
  ok(res.status === 400, "ugyldigt nodegrundlag afvises med 400", JSON.stringify(res.json));

  res = await api(student, "GET", "/me");
  const studentId = res.json.user.id;
  res = await api(teacher1, "GET", `/teacher/students/${studentId}/progression`);
  const progression = res.json?.progression;
  ok(res.status === 200 && !!progression?.currentLevel, "lærer ser elevens progression");
  res = await api(teacher1, "GET", "/levels");
  const level1 = res.json.levels.find((l) => l.number === 1);
  ok(Array.isArray(level1?.focusAreas) && level1.focusAreas.length > 0, "niveaukatalog med fokusområder");

  const anchor = {
    schema: "pil.musical-anchor", version: 1, pieceVersionId: versionId,
    selection: { type: "range", start: { measureId }, end: { measureId } }, hand: "both",
  };
  res = await api(teacher1, "POST", "/assignments", {
    relationshipId: relId, pieceVersionId: versionId, title: "Menuet, 1. del",
    instructions: "Øv langsomt med metronom.",
    passages: [{ anchor, hand: "both", instruction: "Første takt" }],
    steps: [{ title: "Højre hånd alene", anchor }, { title: "Begge hænder" }],
  });
  ok(res.status === 201, "lærer opretter lektie med passager + ankre", JSON.stringify(res.json));
  const assignmentId = res.json.id;
  const steps = res.json.steps;

  res = await api(teacher1, "POST", `/piece-versions/${versionId}/score`, Buffer.from(musicXml, "utf-8"), { "content-type": "application/octet-stream" });
  ok(res.status === 409, "nodegrundlag er låst, når lektien bruger det (409)", JSON.stringify(res.json));

  let bad = await api(teacher1, "POST", "/assignments", {
    relationshipId: relId, pieceVersionId: versionId, title: "Ugyldigt anker",
    passages: [{ anchor: { ...anchor, pieceVersionId: "11111111-1111-4111-8111-111111111111" } }],
  });
  ok(bad.status === 400, "ankre mod fremmed nodeversion afvises med 400");

  res = await api(student, "POST", "/practice-sessions", { assignmentId });
  ok(res.status === 201, "elev starter øvesession");
  const sessionId = res.json.id;

  res = await api(student, "PUT", `/practice-sessions/${sessionId}/progress`, { stepId: steps[0].id, completed: true });
  ok(res.status === 200 || res.status === 201, "elev sætter flueben ved trin 1");

  res = await api(student, "PATCH", `/practice-sessions/${sessionId}`, { reflection: "Skalaen siger mig noget nu." });
  ok(res.status === 200, "elev skriver refleksion");

  res = await api(student, "POST", "/audio-assets", {
    kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 42, sharingScope: "TEACHER",
  });
  ok(res.status === 201, "elev registrerer optagelse");
  const assetId = res.json.id;
  res = await api(student, "POST", `/audio-assets/${assetId}/file`, Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00]), { "content-type": "application/octet-stream" });
  ok(res.status === 201 || res.status === 200, "elev uploader lydfil", JSON.stringify(res.json));

  res = await api(teacher1, "POST", `/assignments/${assignmentId}/feedback`, {
    content: "Lyt til takt 1 – hold tempoet.", audioAssetId: assetId, positionSec: 12, anchor,
  });
  ok(res.status === 201, "lærer giver feedback med tidsstempel + nodeanker", JSON.stringify(res.json));

  res = await api(student, "GET", "/feedback");
  ok(res.status === 200 && res.json.some((f) => f.anchor && f.positionSec === 12), "elevens feedbackliste viser anker + tidsstempel");

  // Referencelyd: delt på lektien kan eleven høre; lærer-privat kan hun ikke
  res = await api(teacher1, "POST", "/audio-assets", {
    kind: "REFERENCE", assignmentId, format: "audio/mp4", durationSec: 30,
    sharingScope: "ASSIGNMENT", provenance: "Lærerens egen indspilning",
  });
  ok(res.status === 201, "lærer registrerer referencelyd delt på lektien");
  const refId = res.json.id;
  res = await api(teacher1, "POST", `/audio-assets/${refId}/file`, Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]), { "content-type": "application/octet-stream" });
  ok(res.status === 201 || res.status === 200, "lærer uploader referencefilen");
  res = await api(teacher1, "POST", "/audio-assets", {
    kind: "REFERENCE", assignmentId, format: "audio/mp4", sharingScope: "TEACHER",
  });
  const privateRefId = res.json.id;
  res = await api(student, "GET", "/audio-assets");
  ok(res.status === 200 && res.json.some((asset) => asset.id === refId), "elevens lydliste viser referencen");
  res = await api(student, "GET", `/audio-assets/${refId}/file`);
  ok(res.status === 200, "elev kan hente referencelydfilen");
  res = await api(student, "GET", `/audio-assets/${privateRefId}/file`);
  ok(res.status === 403 || res.status === 404, "elev kan ikke hente lærerens private lyd", JSON.stringify(res.json));

  // Målgodkendelse
  res = await api(teacher1, "GET", `/teacher/students/${studentId}/progression`);
  const goals = [];
  const prog = res.json.progression;
  for (const level of [prog.currentLevel, prog.targetLevel]) {
    for (const area of level.areas) for (const goal of area.goals) goals.push(goal);
  }
  ok(goals.length > 0, "læringsmål findes i kataloget");
  res = await api(teacher1, "POST", `/teacher/students/${studentId}/progression-decisions`, {
    decision: "APPROVE_GOAL", goalId: goals[0].id, approvedStatus: "ACHIEVED",
  });
  ok(res.status === 201, "lærer godkender mål", JSON.stringify(res.json));

  res = await api(student, "GET", `/students/${studentId}/progression`);
  ok(res.status === 200 && (res.json.progression ?? res.json).areaProgress.some((a) => a.status === "ACHIEVED"), "elev ser godkendt mål (uden procenter)", JSON.stringify(res.json).slice(0, 200));

  console.log("C. Nodevia-lag: elevrettelse, lærerforslag og elevbeslutning");
  res = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  ok(res.status === 200 && res.json.layers?.length === 2, "elev ser begge nodevia-lag", JSON.stringify(res.json));
  ok(res.json.basePieceVersionId === versionId, "lagene er bundet til lektiens nodeversion");
  const layers = res.json.layers;
  const studentLayer = layers.find((l) => l.kind === "STUDENT");
  const teacherLayer = layers.find((l) => l.kind === "TEACHER");
  ok(studentLayer.currentRevision === 1 && teacherLayer.currentRevision === 1, "begge lag starter på revision 1");

  res = await api(teacher1, "GET", `/assignments/${assignmentId}/score-layers`);
  ok(res.status === 200, "lærer ser nodevia-lagene");

  const structure = await api(teacher1, "GET", `/piece-versions/${versionId}/structure`);
  const baseEvent = structure.json.events.find((event) => event.pitch);
  ok(!!baseEvent, "struktur har et nodeevent med tonehøjde");

  const correctedPitch = { ...baseEvent.pitch, alter: (baseEvent.pitch.alter + 1) > 2 ? 0 : baseEvent.pitch.alter + 1 };
  const correction = {
    id: "elev-rettelse-1", type: "correction", operation: "set_pitch",
    target: {
      type: "event", pieceVersionId: versionId, partId: baseEvent.partId, measureId: baseEvent.measureId,
      staffId: baseEvent.staffId, voiceId: baseEvent.voiceId, eventId: baseEvent.id,
    },
    pitch: correctedPitch,
  };
  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/student/revisions`, {
    expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [correction] },
  });
  ok(res.status === 403, "lærer må ikke skrive i elevlaget", JSON.stringify(res.json));

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/revisions`, {
    expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [correction] },
  });
  ok(res.status === 201 && res.json.revision === 2, "elevrettelse opretter revision 2", JSON.stringify(res.json));

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/revisions`, {
    expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [correction] },
  });
  ok(res.status === 409, "stale revision afvises med 409 (ingen automatisk rebasering)");

  const proposal = {
    schema: "pil.score-layer-proposal", version: 1, targetEntryId: correction.id,
    changes: [{
      id: "forslag-1", type: "correction", operation: "set_pitch",
      target: correction.target, pitch: { ...correctedPitch, octave: correctedPitch.octave + 1 },
    }],
  };
  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals`, {
    expectedRevision: 2, proposal,
  });
  ok(res.status === 403, "elev må ikke oprette lærerforslag", JSON.stringify(res.json));

  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/student/proposals`, {
    expectedRevision: 2, proposal, reason: "Tonen skal op en oktav.",
  });
  ok(res.status === 201, "lærer foreslår rettelse af elevens correction", JSON.stringify(res.json));
  const proposalId = res.json.id;

  let proposalList = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  ok(proposalList.json.layers.find((l) => l.kind === "STUDENT").proposals.some((p) => p.id === proposalId && p.status === "PENDING"), "forslag venter hos eleven");

  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${proposalId}/decision`, { decision: "accept" });
  ok(res.status === 403, "lærer må ikke beslutte forslag");

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${proposalId}/decision`, { decision: "accept" });
  ok(res.status === 200 && res.json.revision?.revision === 3, "elevens godkendelse opretter revision 3", JSON.stringify(res.json));
  ok(res.json.proposal.status === "ACCEPTED" && !!res.json.proposal.acceptedRevisionId, "forslaget peger på acceptrevisionen (provenance)");

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${proposalId}/decision`, { decision: "accept" });
  ok(res.status === 409, "dubletbeslutning afvises med 409");

  // Accept erstatter den målrettede correction med forslagets change-id, så det
  // næste forslag skal pege på den nu gældende indgang ("forslag-1").
  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/student/proposals`, {
    expectedRevision: 3,
    proposal: { ...proposal, targetEntryId: "forslag-1", changes: [{ ...proposal.changes[0], id: "forslag-2" }] },
    reason: "Andet forslag",
  });
  ok(res.status === 201, "nyt lærerforslag på revision 3", JSON.stringify(res.json));
  const staleProposalId = res.json.id;

  // Eleven ændrer eget lag, så forslaget bliver stale og skal udløbe.
  let current = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  const currentEntries = current.json.layers
    .find((l) => l.kind === "STUDENT")
    .revisions.find((revision) => revision.revision === 3).content.entries;
  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/revisions`, {
    expectedRevision: 3,
    content: {
      schema: "pil.score-layer-content", version: 1,
      entries: [
        ...currentEntries,
        { id: "elev-note-1", type: "annotation", anchor: { type: "measure", pieceVersionId: versionId, partId: baseEvent.partId, measureId: baseEvent.measureId }, kind: "comment", text: "Husk roligt tempo" },
      ],
    },
  });
  ok(res.status === 201 && res.json.revision === 4, "elevrettelse opretter revision 4", JSON.stringify(res.json));

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${staleProposalId}/decision`, { decision: "accept" });
  ok(res.status === 409, "stale forslag udløber i stedet for at blive anvendt", JSON.stringify(res.json));

  res = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  const layersAfter = res.json.layers;
  const studentLayerAfter = layersAfter.find((l) => l.kind === "STUDENT");
  ok(studentLayerAfter.currentRevision === 4, "elevlagets gældende revision er 4");
  ok(studentLayerAfter.revisions.length === 4, "hele revisionhistorikken bevares");
  ok(studentLayerAfter.proposals.find((p) => p.id === staleProposalId)?.status === "EXPIRED", "udløbet forslag er registreret");
  ok(
    studentLayerAfter.revisions[3].content.entries.some((entry) => entry.type === "annotation" && entry.text === "Husk roligt tempo"),
    "elevlagets revision 4 indeholder elevens note og rettelse",
  );

  // Historikkens provenance: hver revision peger på sin forælder, og det
  // godkendte forslag peger på acceptrevisionen – GUI'ens historik bygger herpå.
  const historyChain = studentLayerAfter.revisions.map((revision) => ({
    id: revision.id,
    revision: revision.revision,
    parentRevisionId: revision.parentRevisionId,
    createdAt: revision.createdAt,
    createdById: revision.createdById,
  }));
  ok(historyChain.every((item, index) => index === 0 ? item.parentRevisionId === null : item.parentRevisionId === historyChain[index - 1].id && typeof item.createdAt === "string"), "revisionkæden er intakt med forældrerevisioner og tidsstempel", JSON.stringify(historyChain));
  ok(studentLayerAfter.proposals.some((p) => p.status === "ACCEPTED" && !!p.acceptedRevisionId && !!p.reason), "godkendt forslag har acceptrevision og begrundelse til historikken");

  // Two decisions racing for the same pending proposal must have exactly one winner.
  const concurrentProposal = {
    ...proposal,
    targetEntryId: "forslag-1",
    changes: [{ ...proposal.changes[0], id: "forslag-concurrent" }],
  };
  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/student/proposals`, {
    expectedRevision: 4, proposal: concurrentProposal, reason: "Samtidighedstest",
  });
  ok(res.status === 201, "opretter proposal til samtidig accept/afvisning", JSON.stringify(res.json));
  const concurrentProposalId = res.json.id;
  const [acceptRace, rejectRace] = await Promise.all([
    api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${concurrentProposalId}/decision`, { decision: "accept" }),
    api(student, "POST", `/assignments/${assignmentId}/score-layers/student/proposals/${concurrentProposalId}/decision`, { decision: "reject" }),
  ]);
  const raceResponses = [acceptRace, rejectRace];
  const winner = raceResponses.find((response) => response.status === 200);
  const loser = raceResponses.find((response) => response.status === 409);
  ok(!!winner && !!loser, "samtidig accept/afvisning giver præcis én beslutningsvinder", JSON.stringify(raceResponses.map((response) => response.status)));
  res = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  const concurrentLayer = res.json.layers.find((item) => item.kind === "STUDENT");
  const concurrentResult = concurrentLayer?.proposals.find((item) => item.id === concurrentProposalId);
  ok(
    concurrentResult?.status === (acceptRace.status === 200 ? "ACCEPTED" : "REJECTED"),
    "proposal-status svarer til den eneste beslutning, der blev accepteret",
    JSON.stringify(concurrentResult),
  );
  ok(
    concurrentResult?.status !== "ACCEPTED" || !!concurrentResult.acceptedRevisionId,
    "accepteret samtidig proposal har provenance til sin revision",
    JSON.stringify(concurrentResult),
  );

  // Lærerlaget: lærerens egen annotation er adskilt fra elevlaget.
  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/teacher/revisions`, {
    expectedRevision: 1,
    content: {
      schema: "pil.score-layer-content", version: 1,
      entries: [{ id: "laerer-note-1", type: "annotation", anchor: { type: "measure", pieceVersionId: versionId, partId: baseEvent.partId, measureId: baseEvent.measureId }, kind: "instruction", text: "Spil roligt her" }],
    },
  });
  ok(res.status === 201 && res.json.revision === 2, "lærerlaget får egen revision uafhængigt af elevlaget");

  // Lærerens set_pitch-correction i lærerlaget (GUI'en bruger samme operation som eleven).
  res = await api(teacher1, "POST", `/assignments/${assignmentId}/score-layers/teacher/revisions`, {
    expectedRevision: 2,
    content: {
      schema: "pil.score-layer-content", version: 1,
      entries: [
        { id: "laerer-note-1", type: "annotation", anchor: { type: "measure", pieceVersionId: versionId, partId: baseEvent.partId, measureId: baseEvent.measureId }, kind: "instruction", text: "Spil roligt her" },
        { id: "laerer-rettelse-1", type: "correction", operation: "set_pitch", target: correction.target, pitch: { ...correction.pitch, octave: correction.pitch.octave + 1 } },
      ],
    },
  });
  ok(res.status === 201 && res.json.revision === 3, "lærerens rettelse gemmes i lærerlaget (revision 3)");

  res = await api(student, "GET", `/assignments/${assignmentId}/score-layers`);
  const layersAfterTeacherWrite = res.json.layers;
  ok(
    layersAfterTeacherWrite.find((l) => l.kind === "STUDENT").currentRevision === 4,
    "lærerens rettelse ændrer ikke elevens gældende revision",
  );
  ok(
    layersAfterTeacherWrite.find((l) => l.kind === "TEACHER").revisions[2].content.entries
      .some((entry) => entry.id === "laerer-rettelse-1" && entry.operation === "set_pitch"),
    "lærerlaget indeholder lærerens set_pitch-correction",
  );

  res = await api(student, "POST", `/assignments/${assignmentId}/score-layers/teacher/revisions`, { expectedRevision: 3, content: { schema: "pil.score-layer-content", version: 1, entries: [] } });
  ok(res.status === 403, "elev må ikke skrive i lærerlaget");


  console.log("B. Lærerskifte: afslutning, ny lærer, AccessGrant");
  // Ny lærer tilmelder sig selv (register-teacher) og får et magic link
  res = await api(null, "POST", "/auth/register-teacher", { email: TEACHER2_EMAIL, displayName: "Kaj Møller" });
  const link = res.json?.devLink ?? null;
  ok(res.status === 202 && !!link, "ny lærer tilmelder sig og får magic link", JSON.stringify(res.json));
  const rawToken = link ? /[?&]token=([A-Za-z0-9._~-]+)/.exec(link)?.[1] ?? null : null;
  res = await api(null, "POST", "/auth/register-teacher", { email: TEACHER2_EMAIL, displayName: "Kaj Møller" });
  ok(res.status === 409, "dublet-tilmelding afvises med 409");
  res = await api(null, "POST", "/auth/magic-link/verify", { token: rawToken });
  ok(res.status === 200, "magic link kan indløses", JSON.stringify(res.json));
  // Svarer med HttpOnly-session-cookie; værdien kan bruges som Bearer-token
  const setCookie = res.headers?.get("set-cookie") ?? "";
  const teacher2 = /pil\.token=([^;]+)/.exec(setCookie)?.[1] ?? null;
  ok(!!teacher2, "session-cookie udstedt efter indløsning");

  res = await api(teacher2, "POST", "/relationships", { studentEmail: STUDENT_EMAIL, studentName: "Grete Jensen" });
  ok(res.status === 409, "elev med aktiv lærer kan ikke inviteres igen", JSON.stringify(res.json));

  res = await api(student, "POST", `/relationships/${relId}/end`);
  ok(res.status === 200, "elev afslutter relationen (ADR 0007)");

  res = await api(teacher1, "GET", "/assignments");
  ok(res.json.every((a) => a.id !== assignmentId), "tidligere lærer mister adgang til lektien straks");

  res = await api(student, "GET", "/assignments");
  ok(res.json.some((a) => a.id === assignmentId), "elevens historik følger eleven efter afslutning");

  res = await api(teacher2, "POST", "/relationships", { studentEmail: STUDENT_EMAIL, studentName: "Grete Jensen" });
  ok(res.status === 201, "ny lærer kan invitere den frigjorte elev");
  const rel2Id = res.json.id;
  res = await api(student, "POST", `/relationships/${rel2Id}/accept`);
  ok(res.status === 200, "elev accepterer ny lærer");

  res = await api(student, "GET", "/access-grants");
  const grant = res.json.find((g) => g.status === "PENDING");
  ok(!!grant, "adgangsanmodning venter hos eleven (ADR 0007)");
  res = await api(student, "POST", `/access-grants/${grant.id}/approve`);
  ok(res.status === 200, "elev godkender historikadgang");

  res = await api(teacher2, "GET", "/assignments");
  ok(res.json.some((a) => a.id === assignmentId), "ny lærer ser elevens historik efter godkendelse");

  res = await api(teacher1, "GET", `/teacher/students/${studentId}/progression`);
  ok(res.status === 403 || res.status === 404, "tidligere lærer ser ikke progressionen");

  console.log(`\nResultat: ${passed} bestået, ${failed} fejlet`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("E2E-fejl:", error);
  process.exit(1);
});
