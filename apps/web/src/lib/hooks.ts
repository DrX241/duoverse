"use client";
import type { DayStreak } from "@duoverse/engine";
import useSWR from "swr";
import { fetcher } from "./api";

export interface AvatarDTO {
  glyph: string;
  color: string;
  accent: string;
  frame: "round" | "squircle" | "hex";
}
export interface Level {
  level: number;
  into: number;
  needed: number;
}
export interface MeDTO {
  user: {
    id: string;
    email: string;
    displayName: string;
    bio: string;
    xp: number;
    level: Level;
    avatar: AvatarDTO;
    preferences: Record<string, any>;
    privacy: { showPresence: boolean; aiConsent: boolean };
    createdAt: string;
  };
  duo: { id: string; name: string; partnerId: string | null } | null;
}
export interface DuoMember {
  userId: string;
  displayName: string;
  bio: string;
  avatar: AvatarDTO;
  level: Level;
  online: boolean | null;
}
export interface DuoDTO {
  id: string;
  name: string;
  emblem: string;
  color: string;
  createdAt: string;
  xp: number;
  level: Level;
  coins: number;
  inventory: Record<string, number>;
  members: DuoMember[];
  achievements: { id: string; name: string; description: string; glyph: string; unlockedAt: string }[];
  legacy: { id: string; kind: string; title: string; detail: string; createdAt: string }[];
  streak: DayStreak;
}

export function useMe() {
  return useSWR<MeDTO>("/api/me", fetcher, { shouldRetryOnError: false });
}

export function useDuo() {
  return useSWR<{ duo: DuoDTO | null; pendingInvitation: { code: string; expiresAt: string } | null }>("/api/duo", fetcher);
}
