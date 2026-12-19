import type { CxRider } from "./cyclocross-types";

export function practiceField() {
  const profiles: [string, string, string, number, number, number, number][] = [
    ["Léo Vasseur", "Équipe d’essai", "#077959", 85, 72, 78, 79],
    ["Axel Martin", "Équipe d’essai", "#077959", 72, 87, 75, 82],
    ["Hugo Bernier", "Équipe d’essai", "#077959", 76, 77, 84, 74],
    ["Nils Evrard", "Équipe d’essai", "#077959", 74, 79, 74, 85],
    ["Lars Verbeek", "Flandres", "#b63046", 82, 78, 74, 79],
    ["Jonas Maes", "Flandres", "#b63046", 75, 81, 78, 72],
    ["Mats Claes", "Flandres", "#b63046", 77, 74, 81, 74],
    ["Tom Pauwels", "Flandres", "#b63046", 71, 78, 70, 83],
    ["Piet Kuiper", "Dunes", "#4264be", 81, 82, 75, 74],
    ["Noé Dumas", "Dunes", "#4264be", 76, 77, 82, 77],
    ["Sven Willems", "Dunes", "#4264be", 74, 75, 74, 80],
    ["Remco Blom", "Dunes", "#4264be", 79, 76, 74, 73],
    ["Eli Novak", "Éperviers", "#8353aa", 78, 84, 76, 80],
    ["Pavel Havel", "Éperviers", "#8353aa", 80, 72, 83, 75],
    ["Gregor Malik", "Éperviers", "#8353aa", 75, 75, 77, 81],
    ["Marc Vidal", "Éperviers", "#8353aa", 81, 73, 72, 74],
    ["Ivo De Wit", "Faucons", "#b88916", 80, 78, 79, 78],
    ["Milo Riva", "Faucons", "#b88916", 73, 81, 77, 83],
    ["Bram Jans", "Faucons", "#b88916", 79, 75, 78, 71],
    ["Gino Fabbri", "Faucons", "#b88916", 72, 75, 81, 76],
  ];
  return profiles.map(([name, teamName, color, ter, rel, hills, flat], i): CxRider => ({
    id: "demo-" + i, teamId: "demo-team-" + Math.floor(i / 4), name, teamName, color,
    ter, rel, hills, flat, mountain: hills - 2, downhill: Math.round((ter + hills) / 2),
    acceleration: rel + 1, sprint: flat + 1, resistance: ter - 1, endurance: hills,
  }));
}
