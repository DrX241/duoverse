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

export { UNIVERSES, COVERS, CATEGORY_LABELS, MODE_LABELS } from "./meta";
