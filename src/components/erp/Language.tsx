"use client";

import { Languages } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import arabic from "./arabic";

type Language = "en" | "ar";
type Translate = (message: string, values?: Record<string, string | number>) => string;
const key = "fmic-language";
const LanguageContext = createContext<{ language: Language; change: (language: Language) => void }>({
  language: "en", change: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>("en");
  useEffect(() => {
    try { if (localStorage.getItem(key) === "ar") setLanguage("ar"); } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = language === "ar" ? "FMIC | شؤون الموظفين" : "FMIC Workforce";
  }, [language]);

  function change(next: Language) {
    setLanguage(next);
    try { localStorage.setItem(key, next); } catch {}
  }

  return <LanguageContext.Provider value={{ language, change }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext).language;
}

export function useTranslation(): Translate {
  const language = useLanguage();
  return useCallback((message, values) => {
    const translated = language === "ar" && Object.hasOwn(arabic, message) ? arabic[message] : message;
    return values ? translated.replace(/\{(\w+)\}/g, (token, name) => String(values[name] ?? token)) : translated;
  }, [language]);
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { language, change } = useContext(LanguageContext);
  const target = language === "ar" ? "en" : "ar";
  return <button type="button" className={`fmic-secondary fmic-language ${className}`}
    onClick={() => change(target)} lang={target} dir={target === "ar" ? "rtl" : "ltr"}>
    <Languages size={17} aria-hidden="true" /> {target === "ar" ? "العربية" : "English"}
  </button>;
}
