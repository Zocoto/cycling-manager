import { postRaceLiveMessageAction } from "@/app/jeu/resultats/chat-actions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveGlobalChatPreviewPalette } from "@/services/global-chat-preview";
import { editGlobalChatMessageAction, postGlobalChatMessageAction } from "./actions";

const mock = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mock.getUser }, rpc: mock.rpc }),
}));
vi.mock("@/services/global-chat-preview", () => ({ resolveGlobalChatPreviewPalette: vi.fn() }));

const zocotoAuthId = "58140add-54c6-40af-9528-f823d0051d0f";
const zocotoDirectorId = "3161715a-ad6a-4335-b820-45fc1969a849";
const memberId = "12345678-1234-4234-8234-123456789abc";
const messageId = "32345678-1234-4234-8234-123456789abc";
const external = `Voir https://external.example/jeu/coureurs/${memberId}`;

describe("external links in global chat", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.getUser.mockResolvedValue({ data: { user: { id: zocotoAuthId } }, error: null });
    mock.rpc.mockResolvedValue({ data: { id: messageId, message: external }, error: null });
  });

  it.each([
    ["ordinary account", { id: memberId }],
    ["public director ID", { id: zocotoDirectorId }],
    ["forged metadata", { id: memberId, user_metadata: { id: zocotoAuthId, display_name: "Zocoto" } }],
  ])("rejects links in posts, replies and edits with %s", async (_, user) => {
    mock.getUser.mockResolvedValue({ data: { user }, error: null });
    await expect(postGlobalChatMessageAction(external)).rejects.toThrow(/liens?/i);
    await expect(postGlobalChatMessageAction(external, messageId)).rejects.toThrow(/liens?/i);
    await expect(editGlobalChatMessageAction(messageId, external)).rejects.toThrow(/liens?/i);
    expect(resolveGlobalChatPreviewPalette).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["Replay http://external.example/watch?v=12&lang=fr", null],
    [external, messageId],
  ])("accepts Zocoto's post or reply without an internal preview for %s", async (message, reply) => {
    await postGlobalChatMessageAction(message, reply);
    expect(mock.getUser).toHaveBeenCalledOnce();
    expect(mock.rpc).toHaveBeenCalledOnce();
    expect(resolveGlobalChatPreviewPalette).not.toHaveBeenCalled();
    expect(mock.rpc).toHaveBeenCalledWith("post_global_chat_message_v4", expect.objectContaining({
      p_message: message, p_reply_to_message_id: reply,
      p_preview_type: null, p_preview_entity_identifier: null,
    }));
  });

  it("allows Zocoto to edit a message to an external URL and clears any internal preview", async () => {
    await editGlobalChatMessageAction(messageId, external);
    expect(mock.getUser).toHaveBeenCalledOnce();
    expect(mock.rpc).toHaveBeenCalledOnce();
    expect(mock.rpc).toHaveBeenCalledWith("edit_current_global_chat_message", {
      p_message_id: messageId, p_message: external,
      p_preview_type: null, p_preview_entity_identifier: null,
    });
  });

  it("applies the same permission to a live race post in the public feed", async () => {
    mock.rpc.mockResolvedValueOnce({ data: {
      id: messageId, message: external, sporting_director_id: zocotoDirectorId,
      source_stage_id: memberId, source_race_edition_id: messageId,
    }, error: null });
    await expect(postRaceLiveMessageAction(memberId, external)).resolves.toMatchObject({ message: external });
    mock.getUser.mockResolvedValueOnce({ data: { user: { id: memberId } }, error: null });
    await expect(postRaceLiveMessageAction(memberId, external)).rejects.toThrow(/liens?/i);
    expect(mock.rpc).toHaveBeenCalledOnce();
  });

  it("retains internal rider previews for ordinary members", async () => {
    mock.getUser.mockResolvedValue({ data: { user: { id: memberId } }, error: null });
    await postGlobalChatMessageAction(`Voir https://cyclostratege.fr/jeu/coureurs/${memberId}`);
    expect(resolveGlobalChatPreviewPalette).toHaveBeenCalledOnce();
    expect(mock.rpc).toHaveBeenCalledWith("post_global_chat_message_v4", expect.objectContaining({
      p_preview_type: "rider", p_preview_entity_identifier: memberId,
    }));
  });
});
