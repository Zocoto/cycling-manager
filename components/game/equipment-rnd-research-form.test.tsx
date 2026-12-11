import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,it,expect,vi } from "vitest";
import { EquipmentRndResearchForm } from "./equipment-rnd-research-form";
import { normalizeEquipmentEffects } from "@/lib/game/equipment";
vi.mock("@/app/jeu/materiel/laboratoire/actions",()=>({startEquipmentRndAction:async()=>{}}));
vi.mock("next/image",()=>({default:({src,alt}:{src:string;alt:string})=>createElement("img",{src,alt})}));
const item={id:"item",name:"Prototype Alpine",slot:"frame" as const,channel:"research_prototype",bonusTotal:6,baseDurationDays:12,availableQuantity:1,imagePath:"/images/equipment/products/echelon-altitude-rs.webp",effects:normalizeEquipmentEffects({ratingBonuses:{mountain:3,endurance:3}}),originEffects:normalizeEquipmentEffects({ratingBonuses:{mountain:2,endurance:1}}),previousEffects:normalizeEquipmentEffects({ratingBonuses:{mountain:3,endurance:2}})};
const engineer={contractId:"engineer",name:"Ada Lab",level:4,specialties:["research_success" as const],specialty:"research_success" as const,nationalityMultiplier:1.1,federalMultiplier:1.04,exceptionalChancePercentage:1};
const props = { items: [item], engineers: [engineer], labLevel: 6, labEfficiencyBonusPercentage: 10, balance: 100_000, currency: "EUR" };
describe("R&D configurable research",()=>{
  it("puts real item stats and staff/national benefits in the choices and recap",()=>{
    const html=renderToStaticMarkup(<EquipmentRndResearchForm {...props} />);
    expect(html).toContain("+3 MON · +3 END");expect(html).toContain("10 % affinité");expect(html).toContain("+14 points de réussite");expect(html).toContain("92");expect(html).toContain("R&amp;D +2");expect(html).toContain("conserve son nom");expect(html).not.toContain('name="prototypeName"');
    expect(html).toContain('name="researchFocus"');expect(html).toContain("Montagne");expect(html).toContain("Vallons");expect(html).toContain("Pavés");expect(html).toContain("Plaine");
    expect(html).toContain("Succès modéré : 20 %");expect(html).toContain("+1 sur deux statistiques du secteur choisi");
  });
  it("asks for a name only on a new piece and does not invent a guaranteed outcome",()=>{
    const html=renderToStaticMarkup(<EquipmentRndResearchForm {...props} items={[{...item,channel:"commercial"}]} />);
    expect(html).toContain('name="prototypeName"');expect(html).toContain("% de revers");expect(html).toContain("statistique tirée");
  });
  it("disables launch until both choices are present",()=>{
    const html=renderToStaticMarkup(<EquipmentRndResearchForm {...props} items={[item,{...item,id:"other"}]} />);
    expect(html).toContain("disabled");expect(html).toContain("Choisissez une pièce");
  });
  it("starts free and ends the slider at the first tier that reaches the success cap", () => {
    const html = renderToStaticMarkup(<EquipmentRndResearchForm {...props} />);
    expect(html).toContain('name="researchInvestment" value="0"');
    expect(html).toContain('type="range" min="0" max="25000" step="25000"');
    expect(html).toContain("La recherche est gratuite");
  });
  it("keeps the affordable tiers and does not spend the team's balance by default", () => {
    const html = renderToStaticMarkup(<EquipmentRndResearchForm {...props} labLevel={1} balance={74_000} currency="USD" />);
    expect(html).toContain('type="range" min="0" max="50000" step="25000"');
    expect(html).toContain(new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(50_000));
    const noFunding = renderToStaticMarkup(<EquipmentRndResearchForm {...props} balance={24_999} />);
    expect(noFunding).toContain("Solde insuffisant pour le premier palier.");
    expect(noFunding).toContain('name="researchInvestment" value="0"');
    expect(noFunding).toContain("Relancer gratuitement la R&amp;D sur ce prototype");
  });
});
