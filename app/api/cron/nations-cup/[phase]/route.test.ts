import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({authorize:vi.fn(),run:vi.fn()}));
vi.mock("@/lib/security/cron-authorization",()=>({isAuthorizedCronRequest:mocks.authorize}));
vi.mock("@/services/nations-cup-showcase",()=>({runNationsCupShowcase:mocks.run}));
import { GET } from "./route";
const request=new Request("https://example.test/api/cron/nations-cup/winter-pre");
beforeEach(()=>{vi.resetAllMocks();mocks.authorize.mockReturnValue(true);mocks.run.mockResolvedValue({skipped:true});});
describe("Nations Cup cron authorization",()=>{
  it("requires cron authorization and a recognized phase",async()=>{
    mocks.authorize.mockReturnValueOnce(false);
    expect((await GET(request,{params:Promise.resolve({phase:"winter-pre"})})).status).toBe(401);
    expect((await GET(request,{params:Promise.resolve({phase:"other"})})).status).toBe(400);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("delegates the recognized phase to its guarded dispatcher",async()=>{
    const response=await GET(request,{params:Promise.resolve({phase:"winter-pre"})});
    expect(await response.json()).toEqual({skipped:true});expect(mocks.run).toHaveBeenCalledExactlyOnceWith("winter-pre");
  });
});
