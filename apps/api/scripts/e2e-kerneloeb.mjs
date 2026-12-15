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
const TEACHER2_EMAIL = "kaj@example.test";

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

  res = await api(student, "GET", "/me");
  const studentId = res.json.user.id;
  res = await api(teacher1, "GET", `/teacher/students/${studentId}/progression`);
  const progression = res.json?.progression;
  ok(res.status === 200 && !!progression?.currentLevel, "lærer ser elevens progression");
  const targetLevelId = res.json.targetLevelId;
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

  console.log("B. Lærerskifte: afslutning, ny lærer, AccessGrant");
  // Ny lærer oprettes via dev-login (nye brugere uden invitation har ikke
  // tilmeldingsvej endnu). Derefter testes selve magic-link-flowet.
  let teacher2 = await devLogin(TEACHER2_EMAIL);
  res = await api(null, "POST", "/auth/magic-link", { email: TEACHER2_EMAIL });
  const link = res.json?.devLink ?? null;
  ok(!!link, "magic link udstedt (devLink uden for produktion)");
  const rawToken = link ? /[?&]token=([A-Za-z0-9._~-]+)/.exec(link)?.[1] ?? null : null;
  res = await api(null, "POST", "/auth/magic-link/verify", { token: rawToken });
  ok(res.status === 200, "magic link kan indløses", JSON.stringify(res.json));
  // Svarer med HttpOnly-session-cookie; værdien kan bruges som Bearer-token
  const setCookie = res.headers?.get("set-cookie") ?? "";
  const cookieToken = /pil\.token=([^;]+)/.exec(setCookie)?.[1] ?? null;
  ok(!!cookieToken, "session-cookie udstedt efter indløsning");
  teacher2 = cookieToken ?? teacher2;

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
