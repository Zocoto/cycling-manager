export const RIDER_GROUP_NAME_MAX_LENGTH = 40;
export const MAX_RIDER_GROUPS = 20;

export type RiderGroup = {
  id: string;
  name: string;
  riderIds: string[];
};
