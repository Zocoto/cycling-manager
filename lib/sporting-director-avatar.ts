import {
  AMBULANCIER_AVATAR_OUTFIT_KEY,
  EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
} from "@/lib/game/medical-trophies";

export {
  AMBULANCIER_AVATAR_OUTFIT_KEY,
  EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
};

export const SPORTING_DIRECTOR_AVATARS = [
  { key: "director_m_01", label: "Directeur classique" },
  { key: "director_m_02", label: "Directeur expérimenté" },
  { key: "director_m_03", label: "Directeur moderne" },
  { key: "director_m_04", label: "Directeur décontracté" },
  { key: "director_m_05", label: "Directeur élégant" },
  { key: "director_m_06", label: "Directeur vétéran" },
  { key: "director_f_01", label: "Directrice classique" },
  { key: "director_f_02", label: "Directrice expérimentée" },
  { key: "director_f_03", label: "Directrice moderne" },
  { key: "director_f_04", label: "Directrice décontractée" },
  { key: "director_f_05", label: "Directrice élégante" },
  { key: "director_f_06", label: "Directrice dynamique" },
] as const;

export const AVATAR_SKIN_TONES = [
  { key: "porcelain", label: "Porcelaine", color: "#F6D7C6", shadow: "#DDAA91", blush: "#E8A3A0" },
  { key: "fair", label: "Claire", color: "#EDC09F", shadow: "#D69A75", blush: "#DF918B" },
  { key: "golden", label: "Dorée", color: "#D9A174", shadow: "#BC7953", blush: "#CF7E75" },
  { key: "olive", label: "Olive", color: "#BD825E", shadow: "#9B6044", blush: "#B96B68" },
  { key: "bronze", label: "Bronze", color: "#9A6043", shadow: "#78442F", blush: "#985556" },
  { key: "mahogany", label: "Acajou", color: "#824B37", shadow: "#603326", blush: "#86494C" },
  { key: "deep", label: "Foncée", color: "#683E2E", shadow: "#4C2A21", blush: "#744044" },
  { key: "ebony", label: "Ébène", color: "#4B2D24", shadow: "#351D19", blush: "#60353B" },
] as const;

export const AVATAR_FACE_SHAPES = [
  { key: "oval", label: "Ovale" },
  { key: "round", label: "Rond" },
  { key: "square", label: "Carré" },
  { key: "heart", label: "Cœur" },
  { key: "long", label: "Allongé" },
  { key: "diamond", label: "Diamant" },
  { key: "triangle", label: "Triangulaire" },
] as const;

export const AVATAR_HAIR_STYLES = [
  { key: "bald", label: "Crâne rasé" },
  { key: "buzz", label: "Très court" },
  { key: "crop", label: "Coupe courte" },
  { key: "side", label: "Raie de côté" },
  { key: "waves", label: "Ondulés" },
  { key: "curls", label: "Bouclés" },
  { key: "afro", label: "Afro" },
  { key: "braids", label: "Tresses" },
  { key: "bob", label: "Carré" },
  { key: "long", label: "Longs" },
  { key: "bun", label: "Chignon" },
  { key: "ponytail", label: "Queue-de-cheval" },
  { key: "pixie", label: "Coupe pixie" },
  { key: "undercut", label: "Undercut" },
  { key: "lob", label: "Carré long" },
  { key: "curtain", label: "Frange rideau" },
  { key: "twists", label: "Vanilles" },
  { key: "locs", label: "Locks" },
  { key: "double-buns", label: "Double chignon" },
] as const;

export const AVATAR_HAIR_COLORS = [
  { key: "black", label: "Noir", color: "#171313" },
  { key: "espresso", label: "Brun", color: "#3B2821" },
  { key: "chestnut", label: "Châtain", color: "#70452F" },
  { key: "auburn", label: "Auburn", color: "#9A4C2D" },
  { key: "copper", label: "Cuivré", color: "#C46B38" },
  { key: "blond", label: "Blond", color: "#D2AD63" },
  { key: "ash", label: "Cendré", color: "#8E887D" },
  { key: "silver", label: "Argent", color: "#BFC3C0" },
  { key: "white", label: "Blanc", color: "#E8E5DC" },
] as const;

export const AVATAR_EYEBROW_STYLES = [
  { key: "soft", label: "Doux" },
  { key: "straight", label: "Droits" },
  { key: "arched", label: "Arquées" },
  { key: "bold", label: "Épais" },
  { key: "angled", label: "Anguleux" },
  { key: "fine", label: "Fins" },
] as const;

export const AVATAR_EYE_SHAPES = [
  { key: "almond", label: "Amande" },
  { key: "round", label: "Ronds" },
  { key: "narrow", label: "Fins" },
  { key: "upturned", label: "Relevés" },
  { key: "relaxed", label: "Détendus" },
] as const;

export const AVATAR_EYE_COLORS = [
  { key: "dark", label: "Noir", color: "#1E2422" },
  { key: "brown", label: "Marron", color: "#70452F" },
  { key: "hazel", label: "Noisette", color: "#9A7A3E" },
  { key: "green", label: "Vert", color: "#4E7B64" },
  { key: "blue", label: "Bleu", color: "#4B789F" },
  { key: "gray", label: "Gris", color: "#788487" },
] as const;

export const AVATAR_NOSE_SHAPES = [
  { key: "straight", label: "Droit" },
  { key: "fine", label: "Fin" },
  { key: "round", label: "Arrondi" },
  { key: "wide", label: "Large" },
  { key: "aquiline", label: "Aquilin" },
] as const;

export const AVATAR_MOUTH_SHAPES = [
  { key: "neutral", label: "Neutre" },
  { key: "smile", label: "Souriant" },
  { key: "soft", label: "Doux" },
  { key: "full", label: "Lèvres pleines" },
  { key: "determined", label: "Déterminé" },
] as const;

export const AVATAR_EAR_SHAPES = [
  { key: "small", label: "Petites" },
  { key: "round", label: "Rondes" },
  { key: "long", label: "Allongées" },
  { key: "pronounced", label: "Prononcées" },
] as const;

export const NIGHT_AUCTION_AVATAR_CHEEK_KEY = "dark-circles";

export const AVATAR_CHEEK_STYLES = [
  { key: "none", label: "Naturelles" },
  { key: "soft", label: "Douces" },
  { key: "defined", label: "Marquées" },
  { key: "high", label: "Hautes" },
  { key: "freckles", label: "Taches de rousseur" },
  { key: "rosy", label: "Rosées" },
  { key: "beauty-mark", label: "Grain de beauté" },
  { key: NIGHT_AUCTION_AVATAR_CHEEK_KEY, label: "Cernes" },
] as const;

const STANDARD_AVATAR_CHEEK_STYLES = AVATAR_CHEEK_STYLES.filter(
  ({ key }) => key !== NIGHT_AUCTION_AVATAR_CHEEK_KEY,
) as readonly (typeof AVATAR_CHEEK_STYLES)[number][];

export function getAvailableAvatarCheekStyles({
  hasNightAuctionTrophy,
}: {
  hasNightAuctionTrophy: boolean;
}) {
  return hasNightAuctionTrophy
    ? AVATAR_CHEEK_STYLES
    : STANDARD_AVATAR_CHEEK_STYLES;
}

export const AVATAR_FACIAL_HAIR_STYLES = [
  { key: "none", label: "Aucune" },
  { key: "stubble", label: "Barbe de trois jours" },
  { key: "moustache", label: "Moustache" },
  { key: "goatee", label: "Bouc" },
  { key: "short", label: "Barbe courte" },
  { key: "full", label: "Barbe fournie" },
] as const;

export const ASSIDU_AVATAR_GLASSES_KEY = "honor-roll";
export const HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY = "spy-glasses";
export const SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY = "ambassador";
export const PATRON_HAT_AVATAR_OUTFIT_KEY = "patron-hat";
export const INVETERATE_PLAYER_AVATAR_OUTFIT_KEY = "poker-chips";
export const EL_PRESIDENTE_AVATAR_OUTFIT_KEY = "el-presidente";
export const GALA_MC_AVATAR_OUTFIT_KEY = "gala-micro-mc";
const GALA_AVATAR_FRAME_TOKEN = "gala-lights";

const STANDARD_AVATAR_GLASSES_STYLES = [
  { key: "none", label: "Sans lunettes" },
  { key: "round", label: "Rondes" },
  { key: "square", label: "Carrées" },
  { key: "aviator", label: "Aviateur" },
  { key: "cat-eye", label: "Papillon" },
] as const;

export const AVATAR_GLASSES_STYLES = [
  ...STANDARD_AVATAR_GLASSES_STYLES,
  { key: ASSIDU_AVATAR_GLASSES_KEY, label: "Premier de la classe" },
  { key: HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY, label: "Lunettes d’espion" },
] as const;

export function getAvailableAvatarGlassesStyles({
  hasAssiduTrophy,
  hasHiddenSwitchbackTrophy,
}: {
  hasAssiduTrophy: boolean;
  hasHiddenSwitchbackTrophy: boolean;
}) {
  return AVATAR_GLASSES_STYLES.filter(
    ({ key }) =>
      (key !== ASSIDU_AVATAR_GLASSES_KEY || hasAssiduTrophy) &&
      (key !== HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY ||
        hasHiddenSwitchbackTrophy),
  );
}

export const AVATAR_OUTFITS = [
  { key: "forest", label: "Vert équipe", jacket: "#176951", shirt: "#FFFDF4" },
  { key: "navy", label: "Bleu nuit", jacket: "#263B5A", shirt: "#F2C94C" },
  { key: "charcoal", label: "Anthracite", jacket: "#303A39", shirt: "#F3F5EF" },
  { key: "sand", label: "Sable", jacket: "#A97B42", shirt: "#173F37" },
  { key: "burgundy", label: "Bordeaux", jacket: "#713C48", shirt: "#FFF8EB" },
  { key: "teal", label: "Sarcelle", jacket: "#14736A", shirt: "#F2C94C" },
  { key: "rust", label: "Terracotta", jacket: "#A85F3C", shirt: "#FFF8E5" },
  { key: "violet", label: "Prune", jacket: "#62445F", shirt: "#F7F3E8" },
  { key: "career-shopkeeper", label: "Boutique bien tenue · tablier du commerçant", jacket: "#315F56", shirt: "#FFF7DF" },
  { key: "career-mentor", label: "Maître d’apprentissage · tenue du mentor", jacket: "#293856", shirt: "#FFF8DF" },
  { key: "career-homegrown", label: "Pur produit maison · école du club", jacket: "#176951", shirt: "#F2C94C" },
  { key: "patron", label: "Tenue du Parrain", jacket: "#171514", shirt: "#FFFDF4" },
  {
    key: PATRON_HAT_AVATAR_OUTFIT_KEY,
    label: "Le Don · costume et fedora",
    jacket: "#171514",
    shirt: "#FFFDF4",
  },
  {
    key: SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY,
    label: "Maillot d’Or des Ambassadeurs",
    jacket: "#123B34",
    shirt: "#FFF8DE",
  },
  {
    key: AMBULANCIER_AVATAR_OUTFIT_KEY,
    label: "Chapeau d’infirmière",
    jacket: "#F6F3E9",
    shirt: "#BFE8DF",
  },
  {
    key: EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
    label: "Docteur urgentiste",
    jacket: "#F7FAF8",
    shirt: "#5BB7A8",
  },
  {
    key: INVETERATE_PLAYER_AVATAR_OUTFIT_KEY,
    label: "Joueur invétéré · piles de jetons",
    jacket: "#26324A",
    shirt: "#F6E7C7",
  },
  {
    key: EL_PRESIDENTE_AVATAR_OUTFIT_KEY,
    label: "El Presidente · tenue officielle",
    jacket: "#172A3A",
    shirt: "#FFF8E8",
  },
  { key: GALA_MC_AVATAR_OUTFIT_KEY, label: "Micro du MC", jacket: "#203E36", shirt: "#FCF3D9" },
] as const;

const RANDOM_AVATAR_OUTFITS = AVATAR_OUTFITS.filter(
  ({ key }) =>
    !key.startsWith("career-") &&
    key !== "patron" &&
    key !== PATRON_HAT_AVATAR_OUTFIT_KEY &&
    key !== SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY &&
    key !== AMBULANCIER_AVATAR_OUTFIT_KEY &&
    key !== EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY &&
    key !== INVETERATE_PLAYER_AVATAR_OUTFIT_KEY &&
    key !== EL_PRESIDENTE_AVATAR_OUTFIT_KEY &&
    key !== GALA_MC_AVATAR_OUTFIT_KEY,
) as readonly (typeof AVATAR_OUTFITS)[number][];

export const AVATAR_BACKGROUNDS = [
  { key: "mint", label: "Menthe", color: "#DDF3EC", accent: "#8ACBB7" },
  { key: "sky", label: "Ciel", color: "#DCECF4", accent: "#91BFD5" },
  { key: "sand", label: "Sable", color: "#EEE3D1", accent: "#D2B985" },
  { key: "rose", label: "Rose", color: "#F4E1E3", accent: "#DDAEB5" },
  { key: "lavender", label: "Lavande", color: "#EAE3F3", accent: "#BEB0D8" },
  { key: "sage", label: "Sauge", color: "#E1EEE3", accent: "#A5C6A9" },
  { key: "sun", label: "Soleil", color: "#F7EBC7", accent: "#E4C55F" },
  { key: "coral", label: "Corail", color: "#F3DFD4", accent: "#DDA17F" },
] as const;

type OptionKey<T extends readonly { key: string }[]> = T[number]["key"];
type NationalFlagAvatarBackground = `flag-${string}`;

export function getNationalFlagAvatarBackground(countryCode: string | null | undefined): NationalFlagAvatarBackground | null {
  return countryCode && /^[a-z]{2}$/i.test(countryCode) ? `flag-${countryCode.toLowerCase()}` : null;
}

export function getAvatarFlagCountryCode(background: string | undefined): string | null {
  return /^flag-([a-z]{2})$/.exec(background ?? "")?.[1] ?? null;
}

export type LegacySportingDirectorAvatarKey =
  (typeof SPORTING_DIRECTOR_AVATARS)[number]["key"];

export type SportingDirectorAvatarConfig = {
  skinTone: OptionKey<typeof AVATAR_SKIN_TONES>;
  faceShape: OptionKey<typeof AVATAR_FACE_SHAPES>;
  hairStyle: OptionKey<typeof AVATAR_HAIR_STYLES>;
  hairColor: OptionKey<typeof AVATAR_HAIR_COLORS>;
  eyebrowStyle: OptionKey<typeof AVATAR_EYEBROW_STYLES>;
  eyeShape: OptionKey<typeof AVATAR_EYE_SHAPES>;
  eyeColor: OptionKey<typeof AVATAR_EYE_COLORS>;
  noseShape: OptionKey<typeof AVATAR_NOSE_SHAPES>;
  mouthShape: OptionKey<typeof AVATAR_MOUTH_SHAPES>;
  earShape: OptionKey<typeof AVATAR_EAR_SHAPES>;
  cheekStyle: OptionKey<typeof AVATAR_CHEEK_STYLES>;
  facialHair: OptionKey<typeof AVATAR_FACIAL_HAIR_STYLES>;
  glasses: OptionKey<typeof AVATAR_GLASSES_STYLES>;
  outfit: OptionKey<typeof AVATAR_OUTFITS>;
  background: OptionKey<typeof AVATAR_BACKGROUNDS> | NationalFlagAvatarBackground;
  galaFrame?: boolean;
};

const CUSTOM_AVATAR_PREFIX = "director_custom_v1:";
type BaseAvatarField = Exclude<keyof SportingDirectorAvatarConfig, "galaFrame">;

const avatarConfigFields: readonly BaseAvatarField[] = [
  "skinTone",
  "faceShape",
  "hairStyle",
  "hairColor",
  "eyebrowStyle",
  "eyeShape",
  "eyeColor",
  "noseShape",
  "mouthShape",
  "earShape",
  "cheekStyle",
  "facialHair",
  "glasses",
  "outfit",
  "background",
];

export const DEFAULT_SPORTING_DIRECTOR_AVATAR: SportingDirectorAvatarConfig = {
  skinTone: "golden",
  faceShape: "oval",
  hairStyle: "side",
  hairColor: "espresso",
  eyebrowStyle: "soft",
  eyeShape: "almond",
  eyeColor: "brown",
  noseShape: "straight",
  mouthShape: "smile",
  earShape: "round",
  cheekStyle: "soft",
  facialHair: "none",
  glasses: "none",
  outfit: "forest",
  background: "mint",
};

const legacyAvatarConfigs: Record<
  LegacySportingDirectorAvatarKey,
  SportingDirectorAvatarConfig
> = {
  director_m_01: DEFAULT_SPORTING_DIRECTOR_AVATAR,
  director_m_02: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "golden", faceShape: "square", hairStyle: "crop", hairColor: "silver", eyebrowStyle: "bold", eyeShape: "relaxed", noseShape: "wide", mouthShape: "neutral", cheekStyle: "defined", facialHair: "short", glasses: "square", outfit: "charcoal", background: "sand" },
  director_m_03: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "deep", faceShape: "long", hairStyle: "buzz", hairColor: "black", eyebrowStyle: "straight", eyeShape: "narrow", eyeColor: "dark", noseShape: "round", mouthShape: "determined", earShape: "small", cheekStyle: "high", outfit: "forest", background: "sky" },
  director_m_04: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "fair", faceShape: "round", hairStyle: "curls", hairColor: "auburn", eyebrowStyle: "arched", eyeShape: "round", eyeColor: "green", noseShape: "fine", mouthShape: "smile", cheekStyle: "freckles", facialHair: "stubble", outfit: "sand", background: "coral" },
  director_m_05: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "olive", faceShape: "heart", hairStyle: "crop", hairColor: "black", eyebrowStyle: "angled", eyeShape: "upturned", eyeColor: "hazel", noseShape: "aquiline", mouthShape: "soft", earShape: "small", cheekStyle: "high", glasses: "round", outfit: "navy", background: "lavender" },
  director_m_06: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "fair", faceShape: "square", hairStyle: "buzz", hairColor: "ash", eyebrowStyle: "bold", eyeShape: "relaxed", eyeColor: "gray", noseShape: "wide", mouthShape: "neutral", earShape: "pronounced", cheekStyle: "defined", facialHair: "full", outfit: "rust", background: "sage" },
  director_f_01: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "fair", faceShape: "oval", hairStyle: "long", hairColor: "espresso", eyebrowStyle: "arched", eyeShape: "almond", eyeColor: "hazel", noseShape: "fine", mouthShape: "soft", cheekStyle: "soft", outfit: "forest", background: "sage" },
  director_f_02: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "olive", faceShape: "heart", hairStyle: "bun", hairColor: "black", eyebrowStyle: "bold", eyeShape: "upturned", eyeColor: "dark", noseShape: "straight", mouthShape: "determined", earShape: "small", cheekStyle: "high", glasses: "square", outfit: "charcoal", background: "sand" },
  director_f_03: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "deep", faceShape: "round", hairStyle: "bob", hairColor: "black", eyebrowStyle: "straight", eyeShape: "round", eyeColor: "brown", noseShape: "round", mouthShape: "smile", cheekStyle: "defined", outfit: "teal", background: "sky" },
  director_f_04: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "porcelain", faceShape: "long", hairStyle: "ponytail", hairColor: "copper", eyebrowStyle: "soft", eyeShape: "almond", eyeColor: "blue", noseShape: "fine", mouthShape: "soft", cheekStyle: "freckles", outfit: "rust", background: "rose" },
  director_f_05: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "golden", faceShape: "heart", hairStyle: "curls", hairColor: "chestnut", eyebrowStyle: "arched", eyeShape: "upturned", eyeColor: "green", noseShape: "straight", mouthShape: "full", cheekStyle: "high", glasses: "cat-eye", outfit: "violet", background: "lavender" },
  director_f_06: { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, skinTone: "ebony", faceShape: "oval", hairStyle: "braids", hairColor: "black", eyebrowStyle: "bold", eyeShape: "relaxed", eyeColor: "dark", noseShape: "wide", mouthShape: "smile", earShape: "small", cheekStyle: "soft", outfit: "teal", background: "mint" },
};

const optionSets: Record<BaseAvatarField, ReadonlySet<string>> = {
  skinTone: new Set(AVATAR_SKIN_TONES.map(({ key }) => key)),
  faceShape: new Set(AVATAR_FACE_SHAPES.map(({ key }) => key)),
  hairStyle: new Set(AVATAR_HAIR_STYLES.map(({ key }) => key)),
  hairColor: new Set(AVATAR_HAIR_COLORS.map(({ key }) => key)),
  eyebrowStyle: new Set(AVATAR_EYEBROW_STYLES.map(({ key }) => key)),
  eyeShape: new Set(AVATAR_EYE_SHAPES.map(({ key }) => key)),
  eyeColor: new Set(AVATAR_EYE_COLORS.map(({ key }) => key)),
  noseShape: new Set(AVATAR_NOSE_SHAPES.map(({ key }) => key)),
  mouthShape: new Set(AVATAR_MOUTH_SHAPES.map(({ key }) => key)),
  earShape: new Set(AVATAR_EAR_SHAPES.map(({ key }) => key)),
  cheekStyle: new Set(AVATAR_CHEEK_STYLES.map(({ key }) => key)),
  facialHair: new Set(AVATAR_FACIAL_HAIR_STYLES.map(({ key }) => key)),
  glasses: new Set(AVATAR_GLASSES_STYLES.map(({ key }) => key)),
  outfit: new Set(AVATAR_OUTFITS.map(({ key }) => key)),
  background: new Set(AVATAR_BACKGROUNDS.map(({ key }) => key)),
};

export function encodeSportingDirectorAvatar(
  config: SportingDirectorAvatarConfig
): string {
  return `${CUSTOM_AVATAR_PREFIX}${avatarConfigFields
    .map((field) => config[field])
    .join(".")}${config.galaFrame ? `.${GALA_AVATAR_FRAME_TOKEN}` : ""}`;
}

export function decodeCustomSportingDirectorAvatar(
  value: string | null | undefined
): SportingDirectorAvatarConfig | null {
  if (!value?.startsWith(CUSTOM_AVATAR_PREFIX) || value.length > 512) {
    return null;
  }

  const parts = value.slice(CUSTOM_AVATAR_PREFIX.length).split(".");

  const galaFrame = parts.length === avatarConfigFields.length + 1 && parts.at(-1) === GALA_AVATAR_FRAME_TOKEN;
  if (parts.length !== avatarConfigFields.length && !galaFrame) {
    return null;
  }

  const config = {} as Record<BaseAvatarField, string>;

  for (const [index, field] of avatarConfigFields.entries()) {
    const part = parts[index];

    if (!part || (!optionSets[field].has(part) && !(field === "background" && getAvatarFlagCountryCode(part)))) {
      return null;
    }

    config[field] = part;
  }

  return { ...config, ...(galaFrame ? { galaFrame: true } : {}) } as SportingDirectorAvatarConfig;
}

export function resolveSportingDirectorAvatar(
  value: string | null | undefined
): SportingDirectorAvatarConfig {
  value = value?.split("~halloween~")[0] ?? value;
  const customConfig = decodeCustomSportingDirectorAvatar(value);

  if (customConfig) {
    return customConfig;
  }

  if (isLegacySportingDirectorAvatarKey(value)) {
    return legacyAvatarConfigs[value];
  }

  return DEFAULT_SPORTING_DIRECTOR_AVATAR;
}

export function isSportingDirectorAvatarKey(
  value: string | null | undefined
): value is string {
  value = value?.split("~halloween~")[0] ?? value;
  return Boolean(
    isLegacySportingDirectorAvatarKey(value) ||
      decodeCustomSportingDirectorAvatar(value)
  );
}

export function createRandomSportingDirectorAvatar(
  random: () => number = Math.random
): SportingDirectorAvatarConfig {
  return {
    skinTone: randomKey(AVATAR_SKIN_TONES, random),
    faceShape: randomKey(AVATAR_FACE_SHAPES, random),
    hairStyle: randomKey(AVATAR_HAIR_STYLES, random),
    hairColor: randomKey(AVATAR_HAIR_COLORS, random),
    eyebrowStyle: randomKey(AVATAR_EYEBROW_STYLES, random),
    eyeShape: randomKey(AVATAR_EYE_SHAPES, random),
    eyeColor: randomKey(AVATAR_EYE_COLORS, random),
    noseShape: randomKey(AVATAR_NOSE_SHAPES, random),
    mouthShape: randomKey(AVATAR_MOUTH_SHAPES, random),
    earShape: randomKey(AVATAR_EAR_SHAPES, random),
    cheekStyle: randomKey(STANDARD_AVATAR_CHEEK_STYLES, random),
    facialHair: randomKey(AVATAR_FACIAL_HAIR_STYLES, random),
    glasses: randomKey(STANDARD_AVATAR_GLASSES_STYLES, random),
    outfit: randomKey(RANDOM_AVATAR_OUTFITS, random),
    background: randomKey(AVATAR_BACKGROUNDS, random),
  };
}

export function getAvatarSkinTone(key: SportingDirectorAvatarConfig["skinTone"]) {
  return AVATAR_SKIN_TONES.find((option) => option.key === key) ?? AVATAR_SKIN_TONES[0];
}

export function getAvatarHairColor(key: SportingDirectorAvatarConfig["hairColor"]) {
  return AVATAR_HAIR_COLORS.find((option) => option.key === key) ?? AVATAR_HAIR_COLORS[0];
}

export function getAvatarEyeColor(key: SportingDirectorAvatarConfig["eyeColor"]) {
  return AVATAR_EYE_COLORS.find((option) => option.key === key) ?? AVATAR_EYE_COLORS[0];
}

export function getAvatarOutfit(key: SportingDirectorAvatarConfig["outfit"]) {
  return AVATAR_OUTFITS.find((option) => option.key === key) ?? AVATAR_OUTFITS[0];
}

export function getAvatarBackground(key: SportingDirectorAvatarConfig["background"]) {
  return AVATAR_BACKGROUNDS.find((option) => option.key === key) ?? AVATAR_BACKGROUNDS[0];
}

function isLegacySportingDirectorAvatarKey(
  value: string | null | undefined
): value is LegacySportingDirectorAvatarKey {
  return SPORTING_DIRECTOR_AVATARS.some((avatar) => avatar.key === value);
}

function randomKey<T extends readonly { key: string }[]>(
  options: T,
  random: () => number
): T[number]["key"] {
  const index = Math.min(
    options.length - 1,
    Math.max(0, Math.floor(random() * options.length))
  );

  return options[index].key;
}
