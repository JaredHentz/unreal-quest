export const directions = [
  "A · Grounded High Fantasy",
  "B · Stylized High Fantasy",
  "C · Stylized Realism",
  "D · Mythic Fantasy",
  "E · Classical Storybook",
  "F · Faithful Modernization",
];
export const kinds = ["reference", "concept"];
export const classes = [
  "Unknown",
  "Original game",
  "Remake",
  "Fan art",
  "Real-world photography",
  "AI-generated inspiration",
];
export const stages = ["Exploration", "Refinement", "Production"];
export const sourceFields = [
  "origin",
  "url",
  "sourceType",
  "creator",
  "client",
  "location",
  "view",
  "captured",
  "rights",
  "attribution",
];
export const common = ["title", "description", "notes"];
export const concept = [
  "direction",
  "stage",
  "prompt",
  "generator",
  "model",
  "seed",
  "settings",
];
export const groups = ["subjects", "tags", "collections"] as const;
export type Group = (typeof groups)[number];
export type Term = {
  id: number;
  name: string;
  parent: number | null;
  category: Group;
  description?: string;
};
export type Fields = Record<string, string>;
export type Asset = {
  id: string;
  kind: string;
  path: string;
  original: string;
  hash: string;
  width: number;
  height: number;
  bytes: number;
  created: string;
  updated: string;
  meta: Fields;
  sources: Fields[];
  inputs: string[];
  status: string;
  score: number | null;
  recommendation: string;
  rationale: string;
  thumbnail: string;
  file: string;
  history: Fields[];
} & Record<Group, string[]>;
export type Results = {
  items: Asset[];
  total: number;
  counts: Record<string, number>;
};
