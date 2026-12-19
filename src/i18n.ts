import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en/translation.json";
import fr from "./locales/fr/translation.json";

const stored = typeof window === "undefined" ? null : window.localStorage.getItem("athar-language");
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: stored === "fr" ? "fr" : "en", fallbackLng: "en", interpolation: { escapeValue: false },
});

if (typeof document !== "undefined") {
  i18n.on("languageChanged", (language) => {
    document.documentElement.lang = language === "fr" ? "fr" : "en";
    window.localStorage.setItem("athar-language", language === "fr" ? "fr" : "en");
  });
  document.documentElement.lang = i18n.language === "fr" ? "fr" : "en";
}

export default i18n;
