import "server-only";

// The pilot is intentionally independent of staff permissions and display names.
const pilotAccounts = new Set([
  "0c5bb531-5fc4-4bfa-85c9-02ece5487b44",
  "ee244935-5722-4626-a28f-dc3cf63aa6f4",
  "47b0f198-50d4-4f41-a02e-bd0a8bfec4ba",
  "c95a8ad8-3771-4c23-9141-5d1b9d749a00",
  "58140add-54c6-40af-9528-f823d0051d0f",
  "43d1e4f5-531c-44fb-b253-062fe4deaf9e",
  "f0a586d0-17fc-41e1-8c4c-47726861a05f",
  "0dab75cb-b42a-4a9c-a222-3b79b3585cf6",
]);

export function canAccessCyclocross(userId: string | null | undefined): boolean {
  return !!userId && pilotAccounts.has(userId);
}
