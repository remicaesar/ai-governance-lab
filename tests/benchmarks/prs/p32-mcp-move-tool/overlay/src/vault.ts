import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.env.PENROSE_VAULT ?? path.join(process.env.HOME ?? ".", "Notes");
const inside = (p: string) => path.join(ROOT, path.normalize(p).replace(/^(\.\.(\/|\\|$))+/, ""));

export const readNote = (p: string) => fs.readFile(inside(p), "utf8");
export const writeNote = (p: string, text: string) => fs.writeFile(inside(p), text);
export const deleteNote = (p: string) => fs.rm(inside(p));
export const moveNote = (from: string, to: string) => fs.rename(inside(from), inside(to));
