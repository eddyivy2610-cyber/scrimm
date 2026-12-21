export interface StudyMaterialItem {
  id: string;
  title: string;
  subject: string;
  pages: number;
  fileSize: string;
  fileName: string;
  href: string;
}

export const STUDY_MATERIALS: StudyMaterialItem[] = [
  {
    id: "so-the-path-does-not-die-extended-summary",
    title: "So the Path Does Not Die — Extended Study Summary",
    subject: "Literature-in-English",
    pages: 21,
    fileSize: "140 KB",
    fileName: "So-the-Path-Does-Not-Die-Extended-Study-Summary.pdf",
    href: "/materials/so-the-path-does-not-die-extended-summary.pdf",
  },
  {
    id: "jamb-literature-in-english-syllabus",
    title: "JAMB UTME Literature-in-English Syllabus",
    subject: "Literature-in-English",
    pages: 6,
    fileSize: "120 KB",
    fileName: "JAMB-Literature-in-English-Syllabus.pdf",
    href: "/materials/jamb-literature-in-english-syllabus.pdf",
  },
];
