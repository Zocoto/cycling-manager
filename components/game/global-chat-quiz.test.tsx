import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { GlobalChatQuizRound } from "@/lib/game/global-chat-quiz";
import { GlobalChatQuiz, GlobalChatQuizQuestion } from "./global-chat-quiz";

const roundId = "50d9d100-36a0-4314-8d74-9a962f0f4200";
const directorId = "e46d600a-2d22-4de4-a1f3-8d8093ab3487";
const riderId = "ec741924-2b58-4fd1-9579-026c967b6ddb";

it("pins the prompt while it is open and unpins it once the answer is found", () => {
  const now = Date.now();
  const round: GlobalChatQuizRound = {
    id: roundId,
    status: "open",
    questionKind: "portrait",
    questionSubject: null,
    questionSeason: null,
    startsAt: new Date(now - 29 * 60_000).toISOString(),
    endsAt: new Date(now + 60_000).toISOString(),
    portraitPath: `${roundId}.webp`,
    answerName: "Le Nom",
    answerRiderId: riderId,
    winnerUsername: null,
    winnerSportingDirectorId: null,
  };
  const portraitUrl = `https://quiz.example/${round.portraitPath}`;
  const onReply = vi.fn();
  const open = renderToStaticMarkup(<GlobalChatQuiz round={round} portraitUrl={portraitUrl} onReply={onReply} />);
  expect(open).toContain("Top ! Je suis, je suis…");
  expect(open).toContain("Répondre");
  expect(open).not.toContain("<form");
  expect(open).not.toContain("Le Nom");
  expect(open).not.toContain(riderId);

  const elapsedRound = {
    ...round,
    startsAt: new Date(now - 30 * 60_000).toISOString(),
    endsAt: new Date(now).toISOString(),
    answerName: null,
    answerRiderId: null,
  };
  const elapsed = renderToStaticMarkup(<GlobalChatQuiz round={elapsedRound} portraitUrl={portraitUrl} onReply={onReply} />);
  expect(elapsed).toContain("Temps écoulé.");
  expect(elapsed).not.toContain("Répondre");

  const result = renderToStaticMarkup(<GlobalChatQuiz round={{ ...round, status: "won", winnerUsername: "joueur", winnerSportingDirectorId: directorId }} portraitUrl={portraitUrl} onReply={onReply} />);
  expect(result).toBe("");
});

it("keeps archived quiz questions, revealing the answer only after settlement", () => {
  const round: GlobalChatQuizRound = {
    id: roundId,
    startsAt: "2026-11-08T17:00:00Z",
    endsAt: "2026-11-08T17:30:00Z",
    status: "open",
    questionKind: "portrait",
    questionSubject: null,
    questionSeason: null,
    portraitPath: `${roundId}.webp`,
    answerName: "Le Nom",
    answerRiderId: riderId,
    winnerUsername: "joueur",
    winnerSportingDirectorId: directorId,
  };
  const portraitUrl = `https://quiz.example/${round.portraitPath}`;
  const renderQuestion = (status: GlobalChatQuizRound["status"]) =>
    renderToStaticMarkup(<GlobalChatQuizQuestion round={{ ...round, status }} portraitUrl={portraitUrl} timeLabel="18:00" />);

  const open = renderQuestion("open");
  expect(open).toMatch(/<article[^>]*><img[^>]*src="\/images\/chat\/quizz-o-stratege\.svg"[^>]*\/><div[^>]*rounded-tl-sm/);
  expect(open).toContain("Top ! Je suis, je suis…");
  expect(open).toContain(portraitUrl);
  expect(open).toMatch(/<time[^>]*>18:00<\/time>/);
  expect(open).not.toContain("Le Nom");
  expect(open).not.toContain(riderId);
  expect(open).not.toContain("@joueur");

  const won = renderQuestion("won");
  expect(won).toContain("Top ! Je suis, je suis…");
  expect(won).toContain("Oui ! Oui ! Oui !");
  expect(won).toContain("@joueur");
  expect(won).toContain(`href="/jeu/coureurs/${riderId}"`);
  expect(won).toContain(`href="/jeu/directeurs-sportifs/${directorId}"`);
  expect(won).not.toContain("<button");

  const expired = renderQuestion("expired");
  expect(expired).toContain("Temps écoulé.");
  expect(expired).toContain("Le Nom");
  expect(expired).not.toContain("@joueur");
});

it.each([
  { questionKind: "race_winner", questionSubject: "Tour de France", prompt: "Qui a remporté cette édition ?" },
  { questionKind: "award_winner", questionSubject: "Révélation de la saison", prompt: "Quel coureur a remporté cet Award ?" },
] as const)("shows a $questionKind question without a portrait or a premature answer", ({ questionKind, questionSubject, prompt }) => {
  const now = Date.now();
  const round: GlobalChatQuizRound = {
    id: roundId, status: "open",
    startsAt: new Date(now - 29 * 60_000).toISOString(),
    endsAt: new Date(now + 60_000).toISOString(),
    questionKind, questionSubject, questionSeason: 5, portraitPath: null,
    answerName: "Le Nom", answerRiderId: riderId, winnerUsername: "joueur", winnerSportingDirectorId: directorId,
  };
  const portraitUrl = "https://quiz.example/never-render-this.webp";
  const open = renderToStaticMarkup(<GlobalChatQuiz round={round} portraitUrl={portraitUrl} onReply={vi.fn()} />);
  const question = renderToStaticMarkup(<GlobalChatQuizQuestion round={round} portraitUrl={portraitUrl} />);
  for (const html of [open, question]) {
    expect(html).toContain(prompt);
    expect(html).toContain(questionSubject);
    expect(html).toContain("Saison 5");
    expect(html).not.toContain(portraitUrl);
    expect(html).not.toContain("Le Nom");
  }
  const won = renderToStaticMarkup(<GlobalChatQuizQuestion round={{ ...round, status: "won" }} portraitUrl={null} />);
  expect(won).toContain("Le Nom");
  expect(won).toContain("@joueur");
});
