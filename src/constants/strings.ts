import { en } from "./i18n/en";
import { ko } from "./i18n/ko";

export type AppLanguage = "en" | "ko";
export type AppStrings = typeof en;

const dictionaries = {
  en,
  ko,
} satisfies Record<AppLanguage, AppStrings>;

let activeLanguage: AppLanguage = "en";

export const languageOptions = [
  { id: "en", label: en.settings.languageOptions.en },
  { id: "ko", label: en.settings.languageOptions.ko },
] as const satisfies Array<{ id: AppLanguage; label: string }>;

export function getActiveLanguage() {
  return activeLanguage;
}

export function setActiveLanguage(language: AppLanguage) {
  activeLanguage = language;
}

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === "en" || value === "ko";
}

export const strings = new Proxy({} as AppStrings, {
  get(_target, key: keyof AppStrings) {
    return dictionaries[activeLanguage][key];
  },
});
