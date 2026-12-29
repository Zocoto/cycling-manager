import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GalaS6RegistrationState, SeasonSixGalaContext } from "@/lib/game/season-six-gala-registration";
import { SEASON_SIX_GALA } from "@/lib/game/season-six-gala";

const runtime = vi.hoisted(() => ({
  states: [] as unknown[], cursor: 0,
  save: vi.fn(), withdraw: vi.fn(), unsaved: vi.fn(),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useId: () => "gala-capacity-test",
  useState: (initial: unknown) => {
    const index = runtime.cursor++;
    if (!(index in runtime.states)) runtime.states[index] = typeof initial === "function" ? initial() : initial;
    return [runtime.states[index], (update: unknown) => {
      runtime.states[index] = typeof update === "function" ? update(runtime.states[index]) : update;
    }];
  },
  useActionState: (action: (state: GalaS6RegistrationState, form: FormData) => Promise<GalaS6RegistrationState>, initial: GalaS6RegistrationState) => {
    const index = runtime.cursor++;
    if (!(index in runtime.states)) runtime.states[index] = { result: initial, pending: false };
    const state = runtime.states[index] as { result: GalaS6RegistrationState; pending: boolean };
    return [state.result, async (form: FormData) => {
      state.pending = true;
      try { state.result = await action(state.result, form); return state.result; }
      finally { state.pending = false; }
    }, state.pending];
  },
}));
vi.mock("@/app/jeu/gala-saison-6/actions", () => ({
  saveSeasonSixGalaRegistrationAction: runtime.save,
  withdrawSeasonSixGalaRegistrationAction: runtime.withdraw,
}));
vi.mock("./use-management-draft", () => ({ useUnsavedManagementChanges: runtime.unsaved }));
import { SeasonSixGalaRegistration } from "./season-six-gala-registration";

type Element = { type: unknown; props: Record<string, unknown> };
function all(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...all(element.props.children)];
}
function find(node: unknown, predicate: (element: Element) => boolean): Element {
  const element = all(node).find(predicate);
  if (!element) throw new Error("Expected gala control");
  return element;
}
function text(node: unknown): string {
  if (Array.isArray(node)) return node.map(text).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object" || !("props" in node)) return "";
  return text((node as Element).props.children);
}
const ids = Array.from({ length: 8 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
const context: SeasonSixGalaContext = {
  isOpen: true, closesAt: SEASON_SIX_GALA.registrationClosesAt,
  team: { id: "local-team", name: "Local team" }, program: null, selections: {},
  riders: ids.map((rider_id, index) => ({ rider_id, first_name: "Local", last_name: String(index), mountain: 70, hills: 70, flat: 70, time_trial: 70, cobbles: 70, sprint: 70 })),
  courseCounts: { "pt-strade": 21, "pt-sanremo": 21, "pt-angliru": 21, "ct-e3": 21, "ct-sestriere": 21, "ct-champs": 22 },
};
function render(value = context) {
  runtime.cursor = 0;
  const editor = SeasonSixGalaRegistration({ context: value });
  return editor.type(editor.props);
}
function openEditor(tree: unknown) {
  (find(tree, element => element.type === "details").props.onToggle as (event: unknown) => void)({ currentTarget: { open: true } });
}
function toggle(tree: unknown, riderId: string) {
  (find(tree, element => (element.props.rider as { rider_id?: string } | undefined)?.rider_id === riderId).props.onToggle as () => void)();
}
function saveButton(tree: unknown) {
  return find(tree, element => element.type === "button" && element.props.type === "submit" && text(element).includes("Valider"));
}
function draft(tree: unknown) {
  return String(find(tree, element => element.type === "input" && element.props.name === "selections").props.value);
}
function submit(tree: unknown) {
  const form = find(tree, element => element.type === "form");
  const data = new FormData();
  for (const element of all(form)) {
    if (element.type === "input" && typeof element.props.name === "string") data.set(element.props.name, String(element.props.value));
  }
  return (form.props.action as (data: FormData) => Promise<unknown>)(data);
}
beforeEach(() => {
  vi.clearAllMocks(); runtime.states = []; runtime.cursor = 0;
  runtime.save.mockResolvedValue({ status: "success", message: "Enregistré." });
  runtime.withdraw.mockResolvedValue({ status: "success", message: "Retiré." });
});

function category(tree: unknown, key: string) {
  return find(tree, node => node.props["data-gala-program-capacity"] === key).props;
}

function tab(tree: unknown, key: string) {
  return find(tree, node => node.props["data-gala-course-capacity"] === key);
}

describe("inscriptions au gala S6", () => {
  it("verrouille le programme à l’enregistrement puis le libère après retrait confirmé", async () => {
    openEditor(render());
    const before = render();
    ids.slice(0, 6).forEach(id => toggle(before, id));
    expect(saveButton(render()).props.disabled).toBe(true);
    toggle(render(), ids[6]);
    const ready = render();
    expect(saveButton(ready).props.disabled).toBe(false);
    expect(JSON.parse(draft(ready))).toEqual({ "pt-strade": ids.slice(0, 7), "pt-sanremo": [], "pt-angliru": [] });
    await submit(ready);
    const saved = render();
    expect(category(saved, "continental").disabled).toBe(true);
    expect(text(saved)).toContain("Inscription confirmée en Pro Tour");
    (find(saved, node => text(node) === "Retirer toutes mes inscriptions").props.onClick as () => void)();
    await submit(render());
    expect(runtime.withdraw).toHaveBeenCalledOnce();
    expect(category(render(), "continental").disabled).toBe(false);
  });

  it("inscrit une nouvelle équipe à Harelbeke et au Finestre sans prendre de place sur les Champs déjà complets", async () => {
    (category(render(), "continental").onClick as () => void)();
    openEditor(render());
    const before = render();
    expect(text(before)).toContain("2 / 3 courses disponibles");
    expect(text(tab(before, "ct-e3"))).toContain("21 / 22 équipes · 1 place");
    expect(text(tab(before, "ct-sestriere"))).toContain("21 / 22 équipes · 1 place");
    expect(text(tab(before, "ct-champs"))).toContain("22 / 22 équipes · Complète");
    ids.slice(0, 7).forEach(id => toggle(before, id));
    (tab(render(), "ct-sestriere").props.onClick as () => void)();
    ids.forEach(id => toggle(render(), id));
    (tab(render(), "ct-champs").props.onClick as () => void)();
    const ready = render();
    expect(find(ready, element => "rider" in element.props).props.disabled).toBe(true);
    expect(text(ready)).toContain("Cette course est complète.");
    expect(saveButton(ready).props.disabled).toBe(false);
    expect(JSON.parse(draft(ready))).toEqual({ "ct-e3": ids.slice(0, 7), "ct-sestriere": ids, "ct-champs": [] });
    await submit(ready);
    expect(runtime.save).toHaveBeenCalledOnce();
    expect(category(render(), "pro-tour").disabled).toBe(true);
  });

  it("garde le brouillon en cas de perte de la dernière place et permet de vider la seule course complète", async () => {
    openEditor(render());
    ids.forEach(id => toggle(render(), id));
    (tab(render(), "pt-sanremo").props.onClick as () => void)();
    ids.forEach(id => toggle(render(), id));
    const ready = render();
    runtime.save.mockResolvedValue({ status: "error", message: "Cette course est complète." });
    await submit(ready);
    const refreshed = { ...context, courseCounts: { ...context.courseCounts, "pt-strade": 22 } };
    const full = render(refreshed);
    expect(saveButton(full).props.disabled).toBe(true);
    expect(draft(full)).toBe(draft(ready));
    expect(category(full, "continental").disabled).toBe(false);
    expect(runtime.unsaved).toHaveBeenLastCalledWith(true);
    (tab(full, "pt-strade").props.onClick as () => void)();
    const clear = find(render(refreshed), node => text(node) === "Vider cette course");
    expect(clear.props.disabled).toBe(false);
    (clear.props.onClick as () => void)();
    const remaining = render(refreshed);
    expect(saveButton(remaining).props.disabled).toBe(false);
    expect(JSON.parse(draft(remaining))).toEqual({ "pt-strade": [], "pt-sanremo": ids, "pt-angliru": [] });
  });

  it("laisse modifier une course complète déjà réservée sans permettre d’en ajouter une autre complète", () => {
    const saved: SeasonSixGalaContext = { ...context, program: "continental",
      courseCounts: { ...context.courseCounts, "ct-e3": 22, "ct-sestriere": 22 },
      selections: { "ct-e3": ids.slice(0, 7) },
      riders: context.riders.map((rider, i) => ({ ...rider, sprint: 76, continentalAdmitted: i < 7 })) };
    openEditor(render(saved));
    const tree = render(saved);
    const riders = all(tree).filter(element => "rider" in element.props);
    expect(riders.slice(0,7).every(r => r.props.disabled === false)).toBe(true);
    expect(riders[7].props.disabled).toBe(true);
    expect(category(tree, "pro-tour").disabled).toBe(true);
    expect(text(tree)).toContain("E3 Harelbeke");
    expect(text(tree)).toContain("PAV ↓");
    const edit = { ...saved, riders: context.riders };
    toggle(render(edit), ids[7]);
    expect(saveButton(render(edit)).props.disabled).toBe(false);
    (tab(render(edit), "ct-sestriere").props.onClick as () => void)();
    const other = render(edit);
    expect(find(other, element => "rider" in element.props).props.disabled).toBe(true);
    expect(saveButton(other).props.disabled).toBe(false);
  });

  it("ouvre la première course disponible et bloque uniquement les courses sans compteur", () => {
    const partial = { ...context, courseCounts: { "pt-sanremo": 21, "pt-angliru": 22 } };
    openEditor(render(partial));
    expect(tab(render(partial), "pt-sanremo").props["aria-pressed"]).toBe(true);
    (tab(render(partial), "pt-strade").props.onClick as () => void)();
    const unknown = render(partial);
    expect(text(unknown)).toContain("Rechargez la page pour vérifier les places disponibles");
    expect(find(unknown, element => "rider" in element.props).props.disabled).toBe(true);
  });

  it("bascule de catégorie avant validation et isole les deux brouillons", () => {
    const both = context;
    openEditor(render(both));
    toggle(render(both), ids[0]);
    (category(render(both), "continental").onClick as () => void)();
    expect(JSON.parse(draft(render(both)))).toEqual({ "ct-e3": [], "ct-sestriere": [], "ct-champs": [] });
    (category(render(both), "pro-tour").onClick as () => void)();
    expect(JSON.parse(draft(render(both)))["pt-strade"]).toEqual([ids[0]]);
  });

  it("inverse le tri actif dès le premier clic et adopte la note du parcours suivant", () => {
    openEditor(render());
    (find(render(), node => node.type === "button" && text(node) === "VAL ↓").props.onClick as () => void)();
    expect(text(render())).toContain("VAL ↑");
    (find(render(), node => node.type === "button" && text(node).includes("Angliru")).props.onClick as () => void)();
    expect(text(render())).toContain("MON ↓");
  });

  it("n’ouvre pas d’éditeur sans équipe ou après la clôture", () => {
    for (const value of [{ ...context, team: null }, { ...context, isOpen: false }, { ...context, unavailable: true }]) {
      runtime.states = [];
      expect(text(render(value))).not.toContain("Composer mon équipe");
    }
  });
});
