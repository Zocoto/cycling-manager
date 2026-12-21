"use server";

import { canPostPublicChatLinks } from "@/services/public-chat-links";
import {
  extractPublicChatPreview,
  GLOBAL_CHAT_MENTION_MAX_RECIPIENTS,
  GLOBAL_CHAT_MESSAGE_MAX_LENGTH,
  hasForbiddenGlobalChatLink,
  publicChatLinkError,
  isGlobalChatMessageReactionEmoji,
  normalizeGlobalChatMessage,
  type GlobalChatMessageReactionEmoji,
} from "@/lib/game/global-chat";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapGlobalChatMessage,
  type GlobalChatMessage,
  type GlobalChatMessageRow,
} from "@/services/global-chat";
import { resolveGlobalChatPreviewPalette } from "@/services/global-chat-preview";
import { readChatGifAttachment, type ChatGifAttachment } from "@/lib/game/chat-gifs";

export async function postGlobalChatGifMessageAction(
  rawMessage: string, rawGif: ChatGifAttachment, requestId: string,
  replyToMessageId: string | null = null, mentionedSportingDirectorIds: string[] = [],
): Promise<GlobalChatMessage> {
  const message = normalizeGlobalChatMessage(rawMessage);
  const gif = readChatGifAttachment(rawGif);
  const mentions = [...new Set(mentionedSportingDirectorIds)];
  if (!gif || !isUuid(requestId) || message.length > GLOBAL_CHAT_MESSAGE_MAX_LENGTH ||
    (replyToMessageId !== null && !isUuid(replyToMessageId)) || mentions.length > GLOBAL_CHAT_MENTION_MAX_RECIPIENTS || mentions.some(id => !isUuid(id))) {
    throw new Error("Le GIF ou son message est invalide.");
  }
  const supabase = await createSupabaseServerClient();
  const user = await requireAuthenticatedUser(supabase);
  if (hasForbiddenGlobalChatLink(message, canPostPublicChatLinks(user.id))) {
    throw new Error("Le GIF ou son message est invalide.");
  }
  const { data, error } = await supabase.rpc("post_global_chat_gif_message", {
    p_message: message, p_gif: gif, p_request_id: requestId,
    p_reply_to_message_id: replyToMessageId, p_mentioned_sporting_director_ids: mentions,
  });
  if (error || !data) throw new Error(error?.message ?? "Le GIF n’a pas pu être envoyé. Votre brouillon est conservé.");
  return mapGlobalChatMessage(data as GlobalChatMessageRow);
}

export async function postGlobalChatMessageAction(
  rawMessage: string,
  replyToMessageId: string | null = null,
  mentionedSportingDirectorIds: string[] = [],
): Promise<GlobalChatMessage> {
  const message = normalizeGlobalChatMessage(rawMessage);

  if (
    message.length < 1 ||
    message.length > GLOBAL_CHAT_MESSAGE_MAX_LENGTH
  ) {
    throw new Error(
      `Le message doit contenir entre 1 et ${GLOBAL_CHAT_MESSAGE_MAX_LENGTH} caractères.`,
    );
  }
  if (replyToMessageId !== null && !isUuid(replyToMessageId)) {
    throw new Error("Le message auquel vous répondez est invalide.");
  }

  const uniqueMentionIds = [...new Set(mentionedSportingDirectorIds)];
  if (
    uniqueMentionIds.length > GLOBAL_CHAT_MENTION_MAX_RECIPIENTS ||
    uniqueMentionIds.some((directorId) => !isUuid(directorId))
  ) {
    throw new Error("Les membres à notifier sont invalides.");
  }

  const supabase = await createSupabaseServerClient();
  await requireAuthenticatedUser(supabase, message);
  const preview = extractPublicChatPreview(message);
  const previewPalette = preview
    ? await resolvePreviewPaletteWithoutBlockingMessage(preview)
    : null;

  const { data, error } = await supabase.rpc(
    "post_global_chat_message_v4",
    {
      p_message: message,
      p_preview_type: preview?.type ?? null,
      p_preview_entity_identifier: preview?.entityId ?? null,
      p_reply_to_message_id: replyToMessageId,
      p_mentioned_sporting_director_ids: uniqueMentionIds,
      p_preview_team_primary_color:
        previewPalette?.primaryColor ?? null,
      p_preview_team_secondary_color:
        previewPalette?.secondaryColor ?? null,
      p_preview_team_accent_color: previewPalette?.accentColor ?? null,
      p_preview_jersey_pattern: previewPalette?.jerseyPattern ?? null,
      p_preview_jersey_status: previewPalette?.jerseyStatus ?? null,
    },
  );
  const row = data as GlobalChatMessageRow | null;

  if (error || !row) {
    throw new Error(
      error?.message ??
        "Le message n’a pas pu être envoyé. Réessayez dans un instant.",
    );
  }

  return mapGlobalChatMessage(row);
}

export async function editGlobalChatMessageAction(
  messageId: string,
  rawMessage: string,
): Promise<GlobalChatMessage> {
  if (!isUuid(messageId)) {
    throw new Error("Ce message est invalide.");
  }

  const message = normalizeGlobalChatMessage(rawMessage);
  if (
    message.length < 1 ||
    message.length > GLOBAL_CHAT_MESSAGE_MAX_LENGTH
  ) {
    throw new Error(
      `Le message doit contenir entre 1 et ${GLOBAL_CHAT_MESSAGE_MAX_LENGTH} caractères.`,
    );
  }

  const supabase = await createSupabaseServerClient();
  await requireAuthenticatedUser(supabase, message);
  const preview = extractPublicChatPreview(message);
  const { data, error } = await supabase.rpc(
    "edit_current_global_chat_message",
    {
      p_message_id: messageId,
      p_message: message,
      p_preview_type: preview?.type ?? null,
      p_preview_entity_identifier: preview?.entityId ?? null,
    },
  );
  const row = data as GlobalChatMessageRow | null;

  if (error || !row) {
    throw new Error(
      error?.message ?? "Le message n’a pas pu être modifié.",
    );
  }

  return mapGlobalChatMessage(row);
}

async function resolvePreviewPaletteWithoutBlockingMessage(
  preview: NonNullable<ReturnType<typeof extractPublicChatPreview>>,
) {
  try {
    return await resolveGlobalChatPreviewPalette(preview);
  } catch (error) {
    console.error(
      "Global chat preview palette unavailable; using database colors.",
      error,
    );
    return null;
  }
}

export async function toggleGlobalChatMessageReactionAction(
  messageId: string,
  emoji: GlobalChatMessageReactionEmoji,
) {
  if (!isUuid(messageId) || !isGlobalChatMessageReactionEmoji(emoji)) {
    throw new Error("Cette réaction est invalide.");
  }

  const supabase = await createSupabaseServerClient();
  await requireAuthenticatedUser(supabase);
  const { data, error } = await supabase.rpc(
    "toggle_global_chat_message_reaction",
    {
      p_message_id: messageId,
      p_emoji: emoji,
    },
  );

  if (error) {
    throw new Error(
      error.message || "La réaction n’a pas pu être enregistrée.",
    );
  }

  return { active: Boolean(data) };
}

async function requireAuthenticatedUser(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  message?: string,
) {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("Vous devez être connecté pour utiliser le chat.");
  }
  const allowWebLinks = canPostPublicChatLinks(user.id);
  if (message && hasForbiddenGlobalChatLink(message, allowWebLinks)) {
    throw new Error(publicChatLinkError(allowWebLinks));
  }
  return user;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
