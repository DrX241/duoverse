"use client";
import clsx from "clsx";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import type { AvatarDTO } from "@/lib/hooks";
import { Avatar, Button, ErrorBox } from "./ui";

const GLYPHS = ["🦊", "🐼", "🦉", "🐙", "🦄", "🐯", "🐸", "🐧", "🦁", "🐨", "🐲", "👾", "🤖", "🧙", "🌵", "🪐"];
const COLORS = ["#8b6cff", "#4cc2ff", "#ff7a5c", "#f5b942", "#4fe0a5", "#e76bff", "#5b6cff", "#ff5470"];
const FRAMES: AvatarDTO["frame"][] = ["round", "squircle", "hex"];

export function AvatarEditor({ initial, onSaved, cta = "Enregistrer" }: { initial: AvatarDTO; onSaved?: () => void; cta?: string }) {
  const [a, setA] = useState<AvatarDTO>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { mutate } = useSWRConfig();

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api("/api/me/avatar", { method: "PATCH", body: a });
      await Promise.all([mutate("/api/me"), mutate("/api/duo")]);
      onSaved?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex justify-center py-2">
        <Avatar avatar={a} size={112} />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Personnage</legend>
        <div className="grid grid-cols-8 gap-2">
          {GLYPHS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setA({ ...a, glyph: g })}
              aria-pressed={a.glyph === g}
              aria-label={`Personnage ${g}`}
              className={clsx("grid aspect-square place-items-center rounded-xl text-2xl", a.glyph === g ? "bg-panel-2 ring-2 ring-tide" : "bg-abyss-2 hover:bg-panel-2")}
            >
              {g}
            </button>
          ))}
        </div>
      </fieldset>
      {(["color", "accent"] as const).map((key) => (
        <fieldset key={key}>
          <legend className="mb-2 text-sm font-medium">{key === "color" ? "Couleur principale" : "Reflet"}</legend>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setA({ ...a, [key]: c })}
                aria-pressed={a[key] === c}
                aria-label={`Couleur ${c}`}
                className={clsx("h-9 w-9 rounded-full", a[key] === c && "ring-2 ring-ink ring-offset-2 ring-offset-panel")}
                style={{ background: c }}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cadre</legend>
        <div className="flex gap-2">
          {FRAMES.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setA({ ...a, frame: f })}
              aria-pressed={a.frame === f}
              className={clsx("press rounded-full px-4 py-2 text-sm font-bold", a.frame === f ? "bg-ink text-white" : "bg-abyss-2 text-ink")}
            >
              {f === "round" ? "Rond" : f === "squircle" ? "Arrondi" : "Hexagone"}
            </button>
          ))}
        </div>
      </fieldset>
      {error && <ErrorBox message={error} />}
      <Button onClick={save} loading={saving}>
        {cta}
      </Button>
    </div>
  );
}
