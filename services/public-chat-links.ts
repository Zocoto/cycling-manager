import "server-only";

// Use only the id returned by Supabase auth.getUser(), never the display
// name, client role or submitted director id. The database also checks ownership.
export function canPostPublicChatLinks(authenticatedUserId: string) {
  return authenticatedUserId === "58140add-54c6-40af-9528-f823d0051d0f";
}
