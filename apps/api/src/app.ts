import Fastify from "fastify";
import { registerProgressionRoutes, type ProgressionRouteDependencies } from "./progression-routes.js";

export type PianoLevel = {
  number: number;
  title: string;
  summary: string;
  focusAreas: string[];
};

export const pianoLevels: PianoLevel[] = [
  { number: 1, title: "Grundlaget", summary: "Etabler grundlæggende spillevaner, enkel teknik og musikalsk orientering.", focusAreas: ["Skalaer & teknik", "Repertoire", "Bladspil", "Hørelære & teori"] },
  { number: 2, title: "Sikkerhed", summary: "Udbyg grundlæggende teknik, koordination og sikkerhed i enkle stykker.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Hørelære & teori"] },
  { number: 3, title: "Kontrol", summary: "Udvikl større kontrol, musikalsk formning og en selvstændig øverutine.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 4, title: "Udvidelse", summary: "Konsolidér teknik og udvid repertoire, læsning og musikalsk udtryk.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 5, title: "Selvstændighed", summary: "Arbejd med større kompleksitet, stilforståelse og selvstændig fortolkning.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 6, title: "Fordybelse", summary: "Udvikl avanceret teknisk kontrol, overblik og nuanceret fortolkning.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 7, title: "Mestring", summary: "Arbejd med krævende repertoire, sikkerhed og selvstændige musikalske valg.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 8, title: "Modenhed", summary: "Konsolidér et højt niveau af teknisk, musikalsk og selvstændig kunnen.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
];

export function buildServer(options: { progression?: ProgressionRouteDependencies } = {}) {
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok", service: "pil-api" }));

  // Pils internal learning framework; not an official EPTA syllabus or certification.
  app.get("/levels", async () => ({
    framework: "pil-eight-levels",
    description: "Pils internal piano learning progression, inspired by publicly described eight-grade structures.",
    levels: pianoLevels,
  }));

  app.get<{ Params: { level: string } }>("/levels/:level", async (request, reply) => {
    const number = Number(request.params.level);
    if (!Number.isInteger(number) || number < 1 || number > 8) {
      return reply.code(400).send({ error: "Level must be an integer from 1 to 8." });
    }
    const level = pianoLevels.find((item) => item.number === number);
    return level ?? reply.code(404).send({ error: "Level not found." });
  });

  if (options.progression) registerProgressionRoutes(app, options.progression);

  return app;
}
