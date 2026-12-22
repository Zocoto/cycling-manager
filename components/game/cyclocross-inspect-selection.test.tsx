import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCxState } from "@/lib/game/cyclocross-engine";
import { practiceField } from "@/lib/game/cyclocross-practice";
import { CX_TICKS } from "@/lib/game/cyclocross-types";
import { CxInspector } from "./cyclocross-inspect";

// Exercise the real interaction handlers in the project's DOM-free test runner.
const cursor = vi.hoisted(() => ({ hit: undefined as { id: string; tagBottom?: number } | undefined }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: () => [cursor.hit, (hit?: typeof cursor.hit) => { cursor.hit = hit; }],
  useEffect: () => {},
  useCallback: (callback: unknown) => callback,
  useId: () => "inspection",
  useRef: (current: unknown) => ({ current }),
}));

const riders = practiceField();
const [self, mate, , , rival] = riders;
const { standings } = createCxState("forest", riders, 4);
const inspection = { current: {
  spots: [{ id: self.id, x: 50, y: 80, scale: 1 }, { id: rival.id, x: 130, y: 80, scale: 1 }],
  tags: [{ id: mate.id, x: 50, y: 26, width: 75 }],
} };
const onSelectRider = vi.fn();
const event = (clientX: number, clientY: number) => ({
  clientX, clientY, pointerType: "mouse",
  currentTarget: { getBoundingClientRect: () => ({ top: 0, left: 0 }) },
});
const enter = { key: "Enter", preventDefault: vi.fn() };

function list(tick = 1, teamId = self.teamId) {
  const view = CxInspector({ inspection, standings, riders, tick, teamId, course: "forest",
    highlight: vi.fn(), onSelectRider });
  return view.props.children[0].props;
}

describe("Sélection d’un coureur dans la scène CX", () => {
  beforeEach(() => {
    cursor.hit = undefined;
    vi.clearAllMocks();
    vi.stubGlobal("window", { clearTimeout });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("conserve l’inspection au survol et sélectionne un équipier par clic ou toucher", () => {
    const target = list();
    target.onPointerMove(event(50, 80));
    expect(cursor.hit?.id).toBe(self.id);
    expect(onSelectRider).not.toHaveBeenCalled();
    target.onPointerDown({ pointerType: "mouse" });
    target.onClick(event(50, 80));
    target.onPointerDown({ pointerType: "touch" });
    target.onClick(event(50, 26));
    expect(cursor.hit).toEqual({ id: mate.id, tagBottom: 41 });
    list().onClick(event(50, 26));
    expect(cursor.hit).toBeUndefined();
    expect(onSelectRider.mock.calls).toEqual([[self.id], [mate.id]]);
  });

  it("réserve Entrée aux coureurs du DS et respecte la navigation au clavier", () => {
    list().onClick(event(130, 80));
    expect(cursor.hit?.id).toBe(rival.id);
    list().onKeyDown(enter);
    list().onKeyDown({ ...enter, key: "ArrowRight" });
    expect(onSelectRider).not.toHaveBeenCalled();
    cursor.hit = { id: self.id };
    list().onKeyDown(enter);
    list().onKeyDown({ ...enter, repeat: true });
    expect(onSelectRider.mock.calls).toEqual([[self.id]]);
  });

  it("empêche une sélection après l’arrivée ou en spectateur", () => {
    list(CX_TICKS).onClick(event(50, 80));
    list(CX_TICKS).onKeyDown(enter);
    list(1, "spectateur").onClick(event(50, 26));
    list(1, "spectateur").onKeyDown(enter);
    expect(onSelectRider).not.toHaveBeenCalled();
  });
});
