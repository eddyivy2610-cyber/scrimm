export interface StudyMaterialItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  description: string;
  pages: number;
  fileSize: string;
  fileName: string;
  href: string;
  tags: string[];
  addedAt: string;
}

export interface StudyMaterialFolder {
  id: string;
  name: string;
  shortName: string;
  description: string;
  items: StudyMaterialItem[];
}

export const STUDY_MATERIAL_FOLDERS: StudyMaterialFolder[] = [
  {
    id: "literature",
    name: "Literature-in-English",
    shortName: "Literature",
    description:
      "Prescribed text summaries, character guides, themes, symbols, and revision toolkits for JAMB UTME.",
    items: [
      {
        id: "so-the-path-does-not-die-extended-summary",
        title: "So the Path Does Not Die — Extended Study Summary",
        subtitle: "Pede Hollist · African Prose",
        category: "Extended Summary",
        description:
          "Complete chapter-by-chapter walkthrough (Prologue, Chapters 1–24 & Epilogue), full character guide, 10 major themes, symbols & motifs, revision toolkit, and cultural glossary.",
        pages: 21,
        fileSize: "140 KB",
        fileName: "So-the-Path-Does-Not-Die-Extended-Study-Summary.pdf",
        href: "/materials/literature/so-the-path-does-not-die-extended-summary.pdf",
        tags: ["JAMB 2026–2030", "African Prose", "PDF Guide"],
        addedAt: "2026",
      },
    ],
  },
];
