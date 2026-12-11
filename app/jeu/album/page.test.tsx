import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({auth:vi.fn(),header:vi.fn(),client:vi.fn(),publicReady:false,publicAlbum:vi.fn(),library:vi.fn(),pendingIncoming:vi.fn(),leaderboard:vi.fn().mockResolvedValue(null),redirect:vi.fn((url:string)=>{throw new Error(`redirect:${url}`);}),notFound:vi.fn(()=>{throw new Error("not-found");})}));
vi.mock("next/navigation",()=>({redirect:mocks.redirect,notFound:mocks.notFound}));
vi.mock("@/lib/supabase/authenticated-user",()=>({getAuthenticatedUser:mocks.auth}));
vi.mock("@/lib/supabase/server",()=>({createSupabaseServerClient:mocks.client}));
vi.mock("@/services/game-header-data",()=>({getGameHeaderData:mocks.header}));
vi.mock("@/components/game/game-header",()=>({GameHeader:()=>null}));
vi.mock("@/components/game/collector-album",()=>({CollectorAlbum:()=>null}));
vi.mock("@/components/game/cyclo-stickers-persistent-album",()=>({CycloStickersPersistentAlbum:()=>null}));
vi.mock("@/services/cyclo-stickers-album",()=>({getPublicCycloStickersAlbum:mocks.publicAlbum,getCycloStickersLibrary:mocks.library,getCycloStickersPendingIncomingCount:mocks.pendingIncoming}));
vi.mock("@/lib/game/cyclo-stickers-leaderboard",()=>({getCycloStickersLeaderboard:mocks.leaderboard}));
vi.mock("@/lib/game/cyclo-stickers-release",async importOriginal=>{
  const original=await importOriginal<typeof import("@/lib/game/cyclo-stickers-release")>();
  return {...original,CYCLO_STICKERS_RELEASE:{...original.CYCLO_STICKERS_RELEASE,get publicReady(){return mocks.publicReady;}}};
});
import Page from "./page";
const publishedS4 = {editionId:"final-s4",sourceSeasonId:"s4",collectionSeasonId:"s5",sourceSeason:4,collectionSeason:5,totalCards:72,pastedCount:18,ownedCount:23,completionPercent:25};
describe("collector album server-side authorization",()=>{
  beforeEach(()=>{vi.clearAllMocks();mocks.publicReady=false;mocks.publicAlbum.mockReset().mockResolvedValue(null);mocks.library.mockReset().mockResolvedValue([publishedS4]);mocks.pendingIncoming.mockReset().mockResolvedValue(0);mocks.client.mockResolvedValue({});mocks.header.mockResolvedValue({displayName:"owner",teamSponsorVisual:null});});
  it("redirects unauthenticated users before loading the album",async()=>{
    mocks.auth.mockResolvedValue({data:{user:null},error:null});
    await expect(Page({})).rejects.toThrow("redirect:/connexion");
    expect(mocks.header).not.toHaveBeenCalled();
  });
  it.each([{ onglet: "succes" }, { onglet: "succes", edition: "final-s4" }, { onglet: "succes", saison: "4" }])(
    "redirects old public achievement links to general achievements %j",
    async (searchParams) => {
      mocks.publicReady = true;
      mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
      await expect(Page({searchParams:Promise.resolve(searchParams)})).rejects.toThrow(
        "redirect:/jeu/objectifs?onglet=objectifs&groupe=cyclo_stickers#objectives-list",
      );
      expect(mocks.library).not.toHaveBeenCalled();
      expect(mocks.publicAlbum).not.toHaveBeenCalled();
    },
  );
  it("is unavailable to every other player, even with the direct URL",async()=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player",email:"paul.leblanc22@gmail.com"}},error:null});
    await expect(Page({})).rejects.toThrow("not-found");
    expect(mocks.header).not.toHaveBeenCalled();
  });
  it("loads the private snapshot for the authenticated owner without a new DB service",async()=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    expect(await Page({})).toBeTruthy();
    expect(mocks.header).toHaveBeenCalledTimes(1);
  });
  it("serves all 72 genuine provisional S4 cards without falling back to the S3 catalogue",async()=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    const page=await Page({searchParams:Promise.resolve({saison:"4",onglet:"introduction"})});
    const children=page.props.children;
    expect(children[0].props.collectorAlbumAvailable).toBe(true);
    expect(children[0].props.floatingChatOnMobile).toBe(false);
    expect(children[1].props.initialTab).toBe("album");
    expect(children[1].props.initialIntroduction).toBe(true);
    expect(children[1].props.snapshot).toMatchObject({sourceSeason:4,ratingsFrozenFromSeason:4,presentationSeason:4,collectionSeason:5,launchSeason:5,sourceSeasonStatus:"active"});
    expect(children[1].props.snapshot.cards).toHaveLength(72);
    expect(children[1].props.snapshot.cards.slice(69).every((card:{kind?:string;profileKey:string;rank:number})=>!card.kind&&card.profileKey==="breakaway"&&card.rank>50)).toBe(true);
    expect(children[1].props.snapshot.cards.some((card:{specimen?:boolean})=>card.specimen)).toBe(false);
  });
  it("accepts source-season edition S3 and the legacy S4 URL without mixing another catalogue",async()=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    await expect(Page({searchParams:Promise.resolve({saison:"5"})})).rejects.toThrow("not-found");
    expect(mocks.header).not.toHaveBeenCalled();
    expect(await Page({searchParams:Promise.resolve({saison:"3",onglet:"boosters"})})).toBeTruthy();
    expect(await Page({searchParams:Promise.resolve({saison:"4",onglet:"boosters"})})).toBeTruthy();
    expect(mocks.header).toHaveBeenCalledTimes(2);
  });
  it.each(["3", "4"])("keeps the private owner guard for edition URL %s",async(saison)=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    await expect(Page({searchParams:Promise.resolve({saison})})).rejects.toThrow("not-found");
    expect(mocks.header).not.toHaveBeenCalled();
  });
  it("routes the owner's S4 incoming trade mail to the persistent collection only after public approval",async()=>{
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    const searchParams=Promise.resolve({saison:"4",onglet:"echanges"});
    const preview=await Page({searchParams});
    expect(preview.props.children[1].props.snapshot.sourceSeason).toBe(4);
    expect(mocks.publicAlbum).not.toHaveBeenCalled();
    mocks.publicReady=true;
    const album={snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}};
    mocks.publicAlbum.mockResolvedValue(album);
    const page=await Page({searchParams});
    expect(mocks.publicAlbum).toHaveBeenCalledTimes(1);
    expect(page.props.children[2].props.initialState).toBe(album.state);
    expect(page.props.children[2].props.snapshot).toBe(album.snapshot);
    expect(page.props.children[2].props.initialTab).toBe("trades");
  });
  it("loads S3 only from its explicit owner URL and uses genuine S4 while publication is pending",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    const legacy=await Page({searchParams:Promise.resolve({saison:"3",onglet:"echanges"})});
    expect(legacy.props.children[1].props.snapshot.sourceSeason).toBe(3);
    const preview=await Page({searchParams:Promise.resolve({saison:"4"})});
    expect(preview.props.children[1].props.snapshot.sourceSeason).toBe(4);
    expect(mocks.publicAlbum).toHaveBeenCalledTimes(1);
  });
  it.each(["58140add-54c6-40af-9528-f823d0051d0f","another-player"])("opens the summary-only library by default after DB publication: %s",async userId=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:userId}},error:null});
    const album={snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}};
    mocks.publicAlbum.mockResolvedValue(album);
    const page=await Page({});
    expect(mocks.publicAlbum).not.toHaveBeenCalled();
    expect(page.props.children[0].props.floatingChatOnMobile).toBe(false);
    expect(page.props.children[1].props).toMatchObject({ editions: [publishedS4], tab: "library" });
    expect(page.props.children[2].props.ownerPreview).toBe(userId==="58140add-54c6-40af-9528-f823d0051d0f");
  });
  it("keeps the explicit S3 owner archive out of the public collection even after publication",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4},state:{directorId:"real-owner"}});
    const page=await Page({searchParams:Promise.resolve({saison:"3",onglet:"succes"})});
    expect(page.props.children[1].props.snapshot.sourceSeason).toBe(3);
    expect(page.props.children[1].props.snapshot.cards).toHaveLength(50);
    expect(page.props.children[1].props.initialTab).toBe("achievements");
    expect(mocks.publicAlbum).not.toHaveBeenCalled();
  });
  it("refuses incoming mail if the public catalogue is unavailable instead of falling back to the demo",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    mocks.publicAlbum.mockResolvedValue(null);
    await expect(Page({searchParams:Promise.resolve({saison:"4",onglet:"echanges"})})).rejects.toThrow("not-found");
    expect(mocks.header).not.toHaveBeenCalled();
  });

  it("selects an explicit future edition without replacing it with the latest album",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6};
    mocks.library.mockResolvedValue([publishedS5,publishedS4]);
    const album={snapshot:{edition:"final-s5",sourceSeason:5,collectionSeason:6},state:{directorId:"real-owner"}};
    mocks.publicAlbum.mockResolvedValue(album);
    const page=await Page({searchParams:Promise.resolve({edition:"final-s5",onglet:"echanges",vue:"recues"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s5");
    expect(page.props.children[2].props.initialState).toBe(album.state);
    expect(page.props.children[2].props.initialTradeView).toBe("inbox");
    expect(page.props.children[1].props.selectedEditionId).toBe("final-s5");
  });

  it.each(["4","5"])("keeps the historical S%s URL pinned to the original S4 collection",async saison=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    mocks.library.mockResolvedValue([{...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6},publishedS4]);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}});
    await Page({searchParams:Promise.resolve({saison})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s4");
  });

  it("keeps a bare incoming-offer link direct instead of stopping at the shelf",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}});
    const page=await Page({searchParams:Promise.resolve({onglet:"echanges",vue:"recues"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s4");
    expect(page.props.children[2].props.initialTradeView).toBe("inbox");
  });

  it("never substitutes a private preview for an unavailable explicit edition",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"58140add-54c6-40af-9528-f823d0051d0f"}},error:null});
    await expect(Page({searchParams:Promise.resolve({edition:"unpublished-s5"})})).rejects.toThrow("not-found");
    expect(mocks.header).not.toHaveBeenCalled();
  });

  it.each(["boosters","echanges"])("opens the newest published edition from a bare %s link",async onglet=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6};
    mocks.library.mockResolvedValue([publishedS5,publishedS4]);
    const album={snapshot:{edition:"final-s5",sourceSeason:5,collectionSeason:6},state:{directorId:"real-owner"}};
    mocks.publicAlbum.mockResolvedValue(album);
    const page=await Page({searchParams:Promise.resolve({onglet})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s5");
    expect(page.props.children[2].props.snapshot).toBe(album.snapshot);
    expect(page.props.children[2].props.initialTab).toBe(onglet==="boosters"?"boosters":"trades");
  });

  it("does not turn an unknown historical season into the newest album",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}});
    await expect(Page({searchParams:Promise.resolve({saison:"99",onglet:"echanges"})})).rejects.toThrow("not-found");
    expect(mocks.publicAlbum).not.toHaveBeenCalled();
  });

  it("opens unclaimed older packs from a bare boosters link rather than an empty newer album",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6,unopenedBoosterCount:0};
    mocks.library.mockResolvedValue([publishedS5,{...publishedS4,unopenedBoosterCount:3}]);
    const album={snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}};
    mocks.publicAlbum.mockResolvedValue(album);
    const page=await Page({searchParams:Promise.resolve({onglet:"boosters"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s4");
    expect(page.props.children[2].props.snapshot).toBe(album.snapshot);
    expect(page.props.children[2].props.initialTab).toBe("boosters");
  });

  it("honours an explicit edition even if a different album still contains packs",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6,unopenedBoosterCount:0};
    mocks.library.mockResolvedValue([publishedS5,{...publishedS4,unopenedBoosterCount:3}]);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s5",sourceSeason:5,collectionSeason:6},state:{directorId:"real-owner"}});
    await Page({searchParams:Promise.resolve({edition:"final-s5",onglet:"boosters"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s5");
  });

  it.each(["4","5"])("keeps legacy season %s pinned when the newer collection has unopened packs",async saison=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6,unopenedBoosterCount:4};
    mocks.library.mockResolvedValue([publishedS5,publishedS4]);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner"}});
    await Page({searchParams:Promise.resolve({saison,onglet:"boosters"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s4");
  });

  it("does not redirect an incoming-offer link towards an old album merely because it contains packs",async()=>{
    mocks.publicReady=true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6,unopenedBoosterCount:0};
    mocks.library.mockResolvedValue([publishedS5,{...publishedS4,unopenedBoosterCount:3}]);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s5",sourceSeason:5,collectionSeason:6},state:{directorId:"real-owner"}});
    const page=await Page({searchParams:Promise.resolve({onglet:"echanges",vue:"recues"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s5");
    expect(page.props.children[2].props.initialTradeView).toBe("inbox");
  });

  it("uses the global incoming count on the shelf and in the local album even when edition offers are empty", async () => {
    mocks.publicReady = true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    mocks.pendingIncoming.mockResolvedValue(2);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4,collectionSeason:5},state:{directorId:"real-owner",incomingOffers:[]}});
    const shelf = await Page({});
    expect(shelf.props.children[1].props.pendingIncomingCount).toBe(2);
    const page = await Page({searchParams:Promise.resolve({edition:"final-s4",onglet:"echanges"})});
    expect(page.props.children[2].props.initialPendingIncomingCount).toBe(2);
    expect(page.props.children[2].props.initialTradeView).toBeUndefined();
    const compose = await Page({searchParams:Promise.resolve({edition:"final-s4",onglet:"echanges",vue:"proposer"})});
    expect(compose.props.children[2].props.initialTradeView).toBe("compose");
  });

  it.each([
    [{vue:"coller"}, "paste"],
    [{onglet:"coller"}, "paste"],
    [{onglet:"doubles"}, "duplicates"],
  ] as const)("opens the relevant older collection in the workspace from an action link %j", async (params, tab) => {
    mocks.publicReady = true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6,readyToPasteCount:0,tradableDuplicateCount:0};
    mocks.library.mockResolvedValue([publishedS5,{...publishedS4,readyToPasteCount:2,tradableDuplicateCount:1}]);
    mocks.publicAlbum.mockImplementation(async (_supabase, edition: string) => ({
      snapshot:{edition,sourceSeason:edition === "final-s5" ? 5 : 4},state:{directorId:"real-owner"},
    }));
    const page = await Page({searchParams:Promise.resolve(params)});
    expect(mocks.publicAlbum).toHaveBeenLastCalledWith({}, "final-s4");
    expect(page.props.children[1].props).toMatchObject({tab, selectedEditionId:"final-s4"});
    expect(page.props.children[2].props).toMatchObject({initialTab:tab});
    expect(mocks.leaderboard).not.toHaveBeenCalled();
    await Page({searchParams:Promise.resolve({...params,edition:"final-s5"})});
    expect(mocks.publicAlbum).toHaveBeenLastCalledWith({}, "final-s5");
  });

  it("opens the converter for exactly the selected published edition", async () => {
    mocks.publicReady = true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const publishedS5={...publishedS4,editionId:"final-s5",sourceSeason:5,collectionSeason:6};
    mocks.library.mockResolvedValue([publishedS5,publishedS4]);
    mocks.publicAlbum.mockImplementation(async (_supabase, edition: string) => ({
      snapshot:{edition,sourceSeason:edition === "final-s5" ? 5 : 4},state:{directorId:"real-owner"},
    }));
    const page=await Page({searchParams:Promise.resolve({edition:"final-s4",onglet:"convertisseur"})});
    expect(mocks.publicAlbum).toHaveBeenLastCalledWith({},"final-s4");
    expect(page.props.children[2].props.initialTab).toBe("converter");
    expect(page.props.children[2].props.snapshot.edition).toBe("final-s4");
  });

  it("keeps all seasons in the menu but loads only the selected inventory", async () => {
    mocks.publicReady = true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    const editions = [6, 5, 4].map(year => ({ ...publishedS4, editionId: `final-s${year}`,
      sourceSeason: year, collectionSeason: year + 1, unopenedBoosterCount: year - 3 }));
    mocks.library.mockResolvedValue(editions);
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s5",sourceSeason:5},state:{directorId:"real-owner"}});

    const page = await Page({searchParams:Promise.resolve({edition:"final-s5",onglet:"boosters"})});
    expect(mocks.publicAlbum).toHaveBeenCalledExactlyOnceWith({},"final-s5");
    expect(mocks.leaderboard).not.toHaveBeenCalled();
    expect(page.props.children[1].props).toMatchObject({editions, selectedEditionId:"final-s5", tab:"boosters"});
    expect(page.props.children[2].props.workspace.otherBoosterCount).toBe(4);
  });

  it("preserves the sticker and edition when opening a page or preparing an exchange", async () => {
    mocks.publicReady = true;
    mocks.auth.mockResolvedValue({data:{user:{id:"another-player"}},error:null});
    mocks.publicAlbum.mockResolvedValue({snapshot:{edition:"final-s4",sourceSeason:4},state:{directorId:"real-owner"}});

    const book = await Page({searchParams:Promise.resolve({edition:"final-s4",carte:"23"})});
    expect(book.props.children[2].props.workspace.initialCard).toBe(23);
    const trade = await Page({searchParams:Promise.resolve({edition:"final-s4",onglet:"echanges",vue:"proposer",carte:"24",offre:"25"})});
    expect(trade.props.children[2].props.workspace).toMatchObject({initialTarget:24,initialOffer:25});
    expect(trade.props.children[2].props.initialTradeView).toBe("compose");
  });
});
