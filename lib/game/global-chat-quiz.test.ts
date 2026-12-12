import { describe, expect, it, vi } from "vitest";
import { loadGlobalChatQuizHistory, mergeGlobalChatQuizRound, readGlobalChatQuizRound } from "./global-chat-quiz";

const roundId = "50d9d100-36a0-4314-8d74-9a962f0f4200";
const directorId = "e46d600a-2d22-4de4-a1f3-8d8093ab3487";
const riderId = "ec741924-2b58-4fd1-9579-026c967b6ddb";
const round = {
  id: roundId,
  status: "open",
  startsAt: "2026-11-08T20:00:00Z",
  endsAt: "2026-11-08T20:05:00Z",
  portraitPath: `${roundId}.webp`,
};

describe("global chat quiz projections", () => {
  it("uses the opaque portrait path and hides any answer and winner fields while open", () => {
    expect(readGlobalChatQuizRound({ ...round, answerName: "Le Nom", answerRiderId: riderId, winnerUsername: "joueur", winnerSportingDirectorId: directorId })).toMatchObject({
      questionKind: "portrait",
      portraitPath: `${roundId}.webp`,
      answerName: null,
      answerRiderId: null,
      winnerUsername: null,
      winnerSportingDirectorId: null,
    });
    expect(readGlobalChatQuizRound({ ...round, portraitPath: "Le-Nom.webp" })).toBeNull();
  });

  it("reads public text questions from realtime and RPC without making an answer visible before settlement", () => {
    const award = {
      ...round, portraitPath: null, questionKind: "award_winner", questionSubject: "Révélation de la saison",
      questionSeason: 5, answerName: "Le Nom", answerRiderId: riderId, winnerUsername: "joueur",
    };
    expect(readGlobalChatQuizRound(award)).toMatchObject({
      questionKind: "award_winner", questionSubject: "Révélation de la saison", questionSeason: 5,
      portraitPath: null, answerName: null, answerRiderId: null, winnerUsername: null,
    });
    expect(readGlobalChatQuizRound({ ...award, questionSubject: "" })).toBeNull();
    expect(readGlobalChatQuizRound({ ...award, portraitPath: round.portraitPath })).toBeNull();
    expect(readGlobalChatQuizRound({
      id: round.id, status: "expired", starts_at: round.startsAt, ends_at: round.endsAt, portrait_path: null,
      question_kind: "race_winner", question_subject: "Tour de France", question_season: 4, answer_name: "Le Nom",
    })).toMatchObject({
      questionKind: "race_winner", questionSubject: "Tour de France", questionSeason: 4, answerName: "Le Nom",
    });
  });

  it("reads the real winner mention and will not reopen a round after a delayed read", () => {
    const open = readGlobalChatQuizRound(round)!;
    const won = readGlobalChatQuizRound({
      id: roundId,
      starts_at: round.startsAt,
      ends_at: round.endsAt,
      portrait_path: round.portraitPath,
      status: "won",
      answer_name: "Le Nom",
      answer_rider_id: riderId,
      winner_username: "joueur",
      winner_sporting_director_id: directorId,
    });
    expect(won).toMatchObject({ status: "won", answerName: "Le Nom", answerRiderId: riderId, winnerUsername: "joueur", winnerSportingDirectorId: directorId });
    expect(mergeGlobalChatQuizRound(won, open)).toBe(won);
    expect(mergeGlobalChatQuizRound(open, won!)).toBe(won);
  });

  it("loads the current history projection with question details and the existing cursor", async () => {
    const episode = {
      id: round.id, status: "expired", starts_at: round.startsAt, ends_at: round.endsAt, portrait_path: null,
      question_kind: "race_winner", question_subject: "Tour de France", question_season: 4, answer_name: "Le Nom",
    };
    const abortSignal = vi.fn().mockResolvedValue({ data: [episode], error: null });
    const rpc = vi.fn().mockReturnValue({ abortSignal });
    const from = round.startsAt;
    expect(await loadGlobalChatQuizHistory({ rpc }, { from })).toMatchObject([
      { questionKind: "race_winner", questionSubject: "Tour de France", questionSeason: 4 },
    ]);
    expect(rpc).toHaveBeenCalledWith("get_global_chat_quiz_history_v2", { p_from: from, p_before: null });
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
});
