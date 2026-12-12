"use client";
import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Loading } from "@/components/ui";
import type { BoardProps } from "./types";


/** One board component per game id. Boards are code-split. */
export const BOARDS: Record<string, ComponentType<BoardProps<any>>> = {
  "color-clash": dynamic(() => import("./color-clash/Board"), { ssr: false, loading: () => <Loading label="Chargement du jeu…" /> }),
  "blind-and-guide": dynamic(() => import("./blind-and-guide/Board"), { ssr: false, loading: () => <Loading label="Chargement du jeu…" /> }),
  "hidden-orders": dynamic(() => import("./hidden-orders/Board"), { ssr: false, loading: () => <Loading label="Chargement du jeu…" /> }),
  "detective-agency": dynamic(() => import("./detective-agency/Board"), { ssr: false, loading: () => <Loading label="Chargement du jeu…" /> }),
};

export const UNIVERSES: Record<string, { name: string; tagline: string; color: string }> = {
  paradox: { name: "Paradox", tagline: "Deux perceptions, une seule mission.", color: "#8b6cff" },
  "love-wars": { name: "Love Wars", tagline: "Stratégie et rivalité amicale.", color: "#3fa7ff" },
  "duo-arena": { name: "Duo Arena", tagline: "Des parties rapides, des revanches immédiates.", color: "#ff7a5c" },
  "secret-life": { name: "Secret Life", tagline: "Des aventures qui se jouent sur plusieurs jours.", color: "#f5b942" },
};

export const CATEGORY_LABELS: Record<string, string> = {
  coop: "Coopération",
  competition: "Compétition",
  strategy: "Stratégie",
  arcade: "Arcade",
  adventure: "Aventure",
  reflection: "Réflexion",
  quick: "Jeu rapide",
  async: "Asynchrone",
};

export const MODE_LABELS: Record<string, string> = {
  "duo-realtime": "En direct à deux",
  "duo-async": "À votre rythme",
  local: "Même appareil",
  "solo-training": "Entraînement solo",
  "2v2": "2 contre 2",
};
