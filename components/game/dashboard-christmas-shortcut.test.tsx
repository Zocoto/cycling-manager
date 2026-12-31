import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {DashboardChristmasShortcut} from "./dashboard-christmas-shortcut";
import {SeasonalThemeSync, useSeasonalDate} from "@/components/layout/seasonal-theme-sync";
import {getGameNavigationEvents} from "@/lib/game/game-navigation";

describe("Christmas public entry",()=>{
  it("uses the same server time for the theme, dashboard shortcut and menu, keeping the New Year gala",()=>{
    function Entries() {
      const events=getGameNavigationEvents("fr",useSeasonalDate());
      return <><DashboardChristmasShortcut/>{events.map(([,href])=><a key={href} href={href}/>)}</>;
    }
    const render=(date:string)=>renderToStaticMarkup(
      <SeasonalThemeSync serverTime={Date.parse(date)}><Entries/></SeasonalThemeSync>
    );
    expect(render("2026-12-31T22:59:59.999Z").match(/href="\/jeu\/noel"/g)).toHaveLength(2);
    const midnight=render("2026-12-31T23:00:00Z");
    expect(midnight).not.toContain("/jeu/noel");
    expect(midnight).toContain("/jeu/gala-saison-6");
  });
  it("does not expose a public shortcut before server opening",()=>{
    const now=new Date("2026-11-30T22:59:59.999Z");
    expect(renderToStaticMarkup(<DashboardChristmasShortcut now={now}/>)).toBe("");
    expect(getGameNavigationEvents("fr",now).some(([,href])=>href==="/jeu/noel")).toBe(false);
  });
  it("adds the event beside the existing events without a new fixed header button",()=>{
    const now=new Date("2026-11-30T23:00:00Z");
    expect(renderToStaticMarkup(<DashboardChristmasShortcut now={now}/>)).toContain('href="/jeu/noel"');
    expect(getGameNavigationEvents("en",now)).toContainEqual(["Christmas in the peloton","/jeu/noel"]);
    expect(getGameNavigationEvents("fr",now)).toContainEqual(["Le Gala des Lumières","/jeu/gala-saison-5"]);
  });
  it("hides the limited-time entry at the end of December",()=>{
    const now=new Date("2026-12-31T23:00:00Z");
    expect(renderToStaticMarkup(<DashboardChristmasShortcut now={now}/>)).toBe("");
    expect(getGameNavigationEvents("fr",now)).not.toContainEqual(["Le Noël du Peloton","/jeu/noel"]);
  });
});
