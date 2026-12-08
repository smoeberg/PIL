export type PianoLevelSeed = {
  number: number;
  title: string;
  summary: string;
  focusAreas: string[];
};

export const frameworkDescription =
  "Pils internal piano learning progression, inspired by publicly described eight-grade structures.";

export const pianoLevelCatalog: PianoLevelSeed[] = [
  { number: 1, title: "Grundlaget", summary: "Etabler grundlæggende spillevaner, enkel teknik og musikalsk orientering.", focusAreas: ["Skalaer & teknik", "Repertoire", "Bladspil", "Hørelære & teori"] },
  { number: 2, title: "Sikkerhed", summary: "Udbyg grundlæggende teknik, koordination og sikkerhed i enkle stykker.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Hørelære & teori"] },
  { number: 3, title: "Kontrol", summary: "Udvikl større kontrol, musikalsk formning og en selvstændig øverutine.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 4, title: "Udvidelse", summary: "Konsolidér teknik og udvid repertoire, læsning og musikalsk udtryk.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 5, title: "Selvstændighed", summary: "Arbejd med større kompleksitet, stilforståelse og selvstændig fortolkning.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 6, title: "Fordybelse", summary: "Udvikl avanceret teknisk kontrol, overblik og nuanceret fortolkning.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 7, title: "Mestring", summary: "Arbejd med krævende repertoire, sikkerhed og selvstændige musikalske valg.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
  { number: 8, title: "Modenhed", summary: "Konsolidér et højt niveau af teknisk, musikalsk og selvstændig kunnen.", focusAreas: ["Skalaer & teknik", "Etuder", "Repertoire", "Bladspil", "Sammenspil", "Hørelære & teori"] },
];
