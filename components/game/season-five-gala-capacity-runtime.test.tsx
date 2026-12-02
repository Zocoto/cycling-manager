import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GalaS5RegistrationState, SeasonFiveGalaContext } from "@/lib/game/season-five-gala-registration";
import { SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";

const runtime = vi.hoisted(() => ({
  states: [] as unknown[], cursor: 0,
  save: vi.fn(), withdraw: vi.fn(), changed: vi.fn(), unsaved: vi.fn(),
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
  useActionState: (action: (state: GalaS5RegistrationState, form: FormData) => Promise<GalaS5RegistrationState>, initial: GalaS5RegistrationState) => {
    const index = runtime.cursor++;
    if (!(index in runtime.states)) runtime.states[index] = { result: initial, pending: false };
    const state = runtime.states[index] as { result: GalaS5RegistrationState; pending: boolean };
    return [state.result, async (form: FormData) => {
      state.pending = true;
      try { state.result = await action(state.result, form); return state.result; }
      finally { state.pending = false; }
    }, state.pending];
  },
}));
vi.mock("@/app/jeu/gala-saison-5/actions", () => ({
  saveSeasonFiveGalaRegistrationAction: runtime.save,
  withdrawSeasonFiveGalaRegistrationAction: runtime.withdraw,
}));
vi.mock("./use-management-draft", () => ({ useUnsavedManagementChanges: runtime.unsaved }));
import { SeasonFiveGalaRegistration } from "./season-five-gala-registration";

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
const context: SeasonFiveGalaContext = {
  isOpen: true, closesAt: SEASON_FIVE_GALA.registrationClosesAt,
  team: { id: "local-team", name: "Local team" }, program: null, selections: {},
  riders: ids.map((rider_id, index) => ({ rider_id, first_name: "Local", last_name: String(index), mountain: 70, hills: 70, flat: 70, time_trial: 70, cobbles: 70, sprint: 70 })),
  programCapacity: { limit: 22, counts: { "pro-tour": 21, continental: 22 } },
};
function render(value = context, program: "pro-tour" | "continental" = "pro-tour") {
  runtime.cursor = 0;
  return SeasonFiveGalaRegistration({ context: value, program, onRegistrationChange: runtime.changed });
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

describe("gala category capacity during editing", () => {
  it.each([22, 23, null])("blocks new admissions at a count of %s without inventing an available place", count => {
    const value = { ...context, programCapacity: count === null ? undefined : { limit: 22 as const, counts: { "pro-tour": count, continental: 0 } } };
    openEditor(render(value));
    const tree = render(value);
    expect(saveButton(tree).props.disabled).toBe(true);
    expect(all(tree).filter(element => "rider" in element.props).every(element => element.props.disabled === true)).toBe(true);
    expect(text(tree)).toContain(count === null ? "Le nombre de places est temporairement indisponible." : "Cette catégorie est complète.");
    expect(text(tree)).not.toContain("0 / 22 équipes");
  });

  it("keeps a rejected last-place composition as a draft when the refreshed count reaches 22", async () => {
    openEditor(render());
    const choices = render();
    ids.slice(0, 7).forEach(id => toggle(choices, id));
    const ready = render();
    expect(saveButton(ready).props.disabled).toBe(false);
    const before = draft(ready);
    runtime.save.mockResolvedValue({ status: "error", message: "Cette catégorie est complète (22 équipes). Votre inscription n’a pas été enregistrée." });
    await submit(ready);
    const refreshed = render({ ...context, programCapacity: { limit: 22, counts: { "pro-tour": 22, continental: 22 } } });
    expect(draft(refreshed)).toBe(before);
    expect(saveButton(refreshed).props.disabled).toBe(true);
    expect(text(refreshed)).toContain("22 / 22 équipes");
    expect(text(find(refreshed, element => element.props.role === "alert"))).toContain("n’a pas été enregistrée");
    expect(text(refreshed)).not.toContain("Votre équipe est inscrite.");
    expect(runtime.changed).not.toHaveBeenCalled();
    expect(runtime.unsaved).toHaveBeenLastCalledWith(true);
  });

  it("allows an existing team to edit at 22 and releases its category only after confirmed withdrawal", async () => {
    const registered: SeasonFiveGalaContext = { ...context, program: "pro-tour",
      selections: { "pt-zoncolan": ids.slice(0, 7), "pt-liege": [], "pt-hamburg": [] },
      programCapacity: { limit: 22, counts: { "pro-tour": 22, continental: 21 } },
    };
    openEditor(render(registered));
    toggle(render(registered), ids[7]);
    const changed = render(registered);
    expect(saveButton(changed).props.disabled).toBe(false);
    expect(text(changed)).toContain("Votre place est réservée");
    await submit(changed);
    expect(runtime.changed).toHaveBeenLastCalledWith("pro-tour");
    const saved = render(registered);
    (find(saved, element => element.type === "button" && text(element) === "Retirer toutes mes inscriptions").props.onClick as () => void)();
    const confirming = render(registered);
    const withdrawal = find(confirming, element => element.type === "form");
    let finish!: (result: GalaS5RegistrationState) => void;
    runtime.withdraw.mockImplementation(() => new Promise<GalaS5RegistrationState>(resolve => { finish = resolve; }));
    const pending = (withdrawal.props.action as (form: FormData) => Promise<unknown>)(new FormData());
    expect(text(render(registered))).toContain("Votre équipe est inscrite.");
    expect(runtime.changed).not.toHaveBeenCalledWith(null);
    finish({ status: "success", message: "Retiré." });
    await pending;
    expect(runtime.changed).toHaveBeenLastCalledWith(null);
    const withdrawn: SeasonFiveGalaContext = { ...registered, program: null, selections: {},
      programCapacity: { limit: 22, counts: { "pro-tour": 21, continental: 21 } },
    };
    openEditor(render(withdrawn, "continental"));
    const otherProgram = render(withdrawn, "continental");
    expect(text(otherProgram)).toContain("21 / 22 équipes");
    expect(text(otherProgram)).not.toContain("Retirez d’abord votre inscription actuelle");
    expect(all(otherProgram).filter(element => "rider" in element.props).every(element => element.props.disabled === false)).toBe(true);
  });
});
