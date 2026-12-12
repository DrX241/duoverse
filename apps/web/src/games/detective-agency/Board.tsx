"use client";
import clsx from "clsx";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { DetectiveAgency } from "@duoverse/engine";
import { Button, Chip, EmptyState, ErrorBox, Modal, Panel } from "@/components/ui";
import { SEAT_COLORS, timeAgo } from "@/lib/format";
import type { BoardProps } from "../types";

type View = DetectiveAgency.DAView;
type Doc = DetectiveAgency.DADocumentView;
type Question = DetectiveAgency.DAQuestionView;
type DocKind = DetectiveAgency.DADocKind;
type Tab = "dossier" | "board" | "questions";

const MAX_NOTE = DetectiveAgency.DA_MAX_NOTE_LENGTH;
const HINT_COST = DetectiveAgency.DA_HINT_COST;

const KIND: Record<DocKind, { icon: string; label: string }> = {
  testimony: { icon: "🗣️", label: "Témoignage" },
  report: { icon: "🧪", label: "Rapport" },
  photo: { icon: "📷", label: "Photo" },
  record: { icon: "📒", label: "Registre" },
  letter: { icon: "✉️", label: "Lettre" },
  schedule: { icon: "🕰️", label: "Horaires" },
};

const ROLE_HOLDS: Record<DetectiveAgency.DARole, string> = {
  field: "Tu détiens les témoignages, les photos et les notes de scène.",
  analyst: "Tu détiens les registres, rapports de labo, horaires et relevés techniques.",
};

const TABS: { id: Tab; label: string }[] = [
  { id: "dossier", label: "Mon dossier" },
  { id: "board", label: "Tableau commun" },
  { id: "questions", label: "Questions" },
];

export default function DetectiveBoard(props: BoardProps<View>) {
  const { view, sendAction, actionError, clearActionError, paused } = props;
  const [tab, setTab] = useState<Tab>("dossier");
  const baseId = useId();
  const readOnly = view.finished || paused || !view.me;
  const partner = view.players.find((p) => p.id !== view.me?.id) ?? null;
  const openQuestions = view.questions.filter((q) => q.status === "open");
  const waitingOnMe = openQuestions.filter((q) => q.myProposal === null).length;

  async function act(action: DetectiveAgency.DAAction): Promise<void> {
    clearActionError();
    try {
      await sendAction(action);
    } catch {
      // Errors are surfaced through actionError.
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = TABS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setTab(TABS[n].id);
    document.getElementById(`${baseId}-tab-${TABS[n].id}`)?.focus();
  }

  const panelProps = (id: Tab) => ({
    id: `${baseId}-panel-${id}`,
    role: "tabpanel" as const,
    "aria-labelledby": `${baseId}-tab-${id}`,
    className: clsx("min-w-0 flex-col gap-4", tab === id ? "flex" : "hidden", "lg:flex"),
  });

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* ───────── Header ───────── */}
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted">Affaire</p>
            <h2 className="font-display text-lg font-semibold leading-tight">{view.title}</h2>
          </div>
          <Chip tone="tide">Chapitre {view.chapter}</Chip>
        </div>
        {view.me && (
          <p className="text-sm">
            <span className="font-semibold" style={{ color: SEAT_COLORS[view.me.seat] }}>
              {view.me.roleName}
            </span>{" "}
            <span className="text-muted">— {ROLE_HOLDS[view.me.role]}</span>
            {partner && (
              <span className="block text-xs text-faint">
                {partner.name} est {partner.roleName.toLowerCase()} et voit d'autres pièces que toi.
              </span>
            )}
          </p>
        )}
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Score" value={view.score} />
          <Stat label={view.chapter === 1 ? "Tentatives" : "Tentatives (ch. 1)"} value={`${view.attemptsLeft}/${view.maxAttempts}`} />
          <Stat label="Indices utilisés" value={view.hintsUsed} />
        </dl>
        {!view.finished && (
          <p className="text-xs text-faint">Vous pouvez avancer chacun à votre rythme, tout est sauvegardé.</p>
        )}
        {paused && !view.finished && <p className="text-xs text-gold">Partie en pause.</p>}
      </Panel>

      {actionError && (
        <div className="flex flex-col gap-2">
          <ErrorBox message={actionError} />
          <button className="self-end text-xs text-muted underline hover:text-ink" onClick={clearActionError}>
            Masquer l'erreur
          </button>
        </div>
      )}

      {view.finished && <FinishedSummary view={view} />}

      {/* ───────── Tabs (mobile) ───────── */}
      <div role="tablist" aria-label="Sections de l'enquête" className="flex gap-1 rounded-full border border-line bg-abyss-2 p-1 lg:hidden" onKeyDown={onTabKey}>
        {TABS.map((t) => {
          const badge = t.id === "questions" ? waitingOnMe : t.id === "board" ? view.board.notes.length + view.board.shared.length : 0;
          return (
            <button
              key={t.id}
              id={`${baseId}-tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              aria-controls={`${baseId}-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={clsx(
                "flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-2 py-2 text-[13px] font-semibold transition-colors",
                tab === t.id ? "bg-panel-2 text-ink" : "text-muted hover:text-ink",
              )}
            >
              <span className="truncate">{t.label}</span>
              {badge > 0 && <span className="rounded-full bg-tide/20 px-1.5 text-[11px] text-[#9edcff]">{badge}</span>}
            </button>
          );
        })}
      </div>

      {/* ───────── Columns (desktop) / panels (mobile) ───────── */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <section {...panelProps("dossier")}>
          <h3 className="hidden font-display text-base font-semibold lg:block">Mon dossier</h3>
          <Dossier view={view} readOnly={readOnly} onShare={(id) => act({ type: "share", documentId: id })} />
        </section>
        <section {...panelProps("board")}>
          <h3 className="hidden font-display text-base font-semibold lg:block">Tableau commun</h3>
          <SharedBoard
            view={view}
            readOnly={readOnly}
            onNote={(text) => act({ type: "note", text })}
            onDelete={(noteId) => act({ type: "deleteNote", noteId })}
          />
        </section>
        <section {...panelProps("questions")}>
          <h3 className="hidden font-display text-base font-semibold lg:block">Questions</h3>
          <Questions
            view={view}
            partnerName={partner?.name ?? "Ton duo"}
            readOnly={readOnly}
            onAnswer={(questionId, optionId) => act({ type: "answer", questionId, optionId })}
            onHint={(questionId) => act({ type: "hint", questionId })}
          />
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-line bg-abyss-2 px-2 py-2">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="font-display text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/* ───────────────────────── Dossier ───────────────────────── */

function Dossier({ view, readOnly, onShare }: { view: View; readOnly: boolean; onShare: (id: string) => Promise<void> }) {
  const [openId, setOpenId] = useState<string | null>(view.documents[0]?.id ?? null);
  const [confirm, setConfirm] = useState<Doc | null>(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    if (!openId && view.documents[0]) setOpenId(view.documents[0].id);
  }, [openId, view.documents]);
  const doc = view.documents.find((d) => d.id === openId) ?? null;

  if (view.documents.length === 0)
    return <EmptyState glyph="🗂️" title="Dossier vide">Aucun document n'est encore disponible pour ton rôle.</EmptyState>;

  return (
    <>
      <ul className="flex flex-col gap-1.5" aria-label="Documents de mon dossier">
        {view.documents.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => setOpenId(d.id)}
              aria-current={d.id === openId ? "true" : undefined}
              className={clsx(
                "flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                d.id === openId ? "border-tide/60 bg-tide/10" : "border-line bg-panel/60 hover:border-muted",
              )}
            >
              <span aria-hidden className="text-base leading-5">{KIND[d.kind].icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-5">{d.title}</span>
                <span className="text-xs text-muted">
                  {KIND[d.kind].label} · chapitre {d.chapter}
                </span>
              </span>
              {d.shared && <Chip tone="tide">Partagé</Chip>}
            </button>
          </li>
        ))}
      </ul>
      {view.lockedDocuments > 0 && (
        <p className="text-xs text-faint">
          🔒 {view.lockedDocuments} document{view.lockedDocuments > 1 ? "s" : ""} se débloquer{view.lockedDocuments > 1 ? "ont" : "a"} au chapitre 2.
        </p>
      )}

      {doc && (
        <Panel as="article" className="flex flex-col gap-3">
          <header className="flex flex-col gap-1">
            <p className="text-xs text-muted">
              <span aria-hidden>{KIND[doc.kind].icon}</span> {KIND[doc.kind].label}
              {doc.shared && <> · <span className="text-[#9edcff]">sur le tableau commun</span></>}
            </p>
            <h4 className="text-base font-semibold leading-snug">{doc.title}</h4>
          </header>
          <DocBody body={doc.body} />
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            {doc.shared ? (
              <Chip tone="tide">Déjà partagé avec ton duo</Chip>
            ) : (
              <Button size="sm" variant="secondary" disabled={readOnly || view.sharesLeft <= 0} onClick={() => setConfirm(doc)}>
                Partager avec mon duo
              </Button>
            )}
            <span className="text-xs text-muted">
              {view.sharesLeft > 0
                ? `${view.sharesLeft} partage${view.sharesLeft > 1 ? "s" : ""} restant${view.sharesLeft > 1 ? "s" : ""}`
                : "Plus de partage possible : résume tes pièces avec tes mots."}
            </span>
          </div>
        </Panel>
      )}

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Partager ce document ?">
        <p className="text-sm">
          « {confirm?.title} » sera visible en entier par ton duo sur le tableau commun.
        </p>
        <p className="mt-2 text-sm text-muted">
          Les partages sont limités : il t'en restera {Math.max(0, view.sharesLeft - 1)} pour toute l'affaire. Ce choix est définitif.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            Annuler
          </Button>
          <Button
            loading={sharing}
            onClick={async () => {
              if (!confirm) return;
              setSharing(true);
              await onShare(confirm.id);
              setSharing(false);
              setConfirm(null);
            }}
          >
            Partager
          </Button>
        </div>
      </Modal>
    </>
  );
}

function DocBody({ body }: { body: string }) {
  return (
    <div className="max-w-[70ch] space-y-3 font-serif text-[15px] leading-relaxed text-ink/90 [hyphens:auto]" lang="fr">
      {body.split(/\n{2,}/).map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

/* ───────────────────────── Shared board ───────────────────────── */

type BoardItem =
  | { type: "note"; order: number; note: DetectiveAgency.DANoteView }
  | { type: "doc"; order: number; shared: DetectiveAgency.DASharedDocView };

function SharedBoard({
  view,
  readOnly,
  onNote,
  onDelete,
}: {
  view: View;
  readOnly: boolean;
  onNote: (text: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const fieldId = useId();
  const seatOf = (id: string) => view.players.find((p) => p.id === id)?.seat ?? 0;
  const items: BoardItem[] = [
    ...view.board.notes.map((note) => ({ type: "note" as const, order: note.order, note })),
    ...view.board.shared.map((shared) => ({ type: "doc" as const, order: shared.order, shared })),
  ].sort((a, b) => b.order - a.order);
  const trimmed = text.trim();

  // sendAction never rejects (errors surface via actionError), so the draft is cleared
  // only once the server-confirmed note shows up on the board.
  const [pending, setPending] = useState<{ text: string; known: number } | null>(null);
  useEffect(() => {
    if (!pending) return;
    if (view.board.notes.some((n) => n.mine && n.text === pending.text && n.id > pending.known)) {
      setText((t) => (t.trim() === pending.text ? "" : t));
      setPending(null);
    }
  }, [view.board.notes, pending]);

  async function submit() {
    if (!trimmed || trimmed.length > MAX_NOTE) return;
    setSending(true);
    setPending({ text: trimmed, known: Math.max(0, ...view.board.notes.map((n) => n.id)) });
    await onNote(trimmed);
    setSending(false);
  }

  return (
    <>
      {!readOnly && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor={fieldId} className="text-sm font-medium">
            Ajouter une note pour ton duo
          </label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_NOTE}
            rows={3}
            placeholder="Ex. : le phare s'éteint juste après le départ du dernier bateau."
            aria-describedby={`${fieldId}-count`}
            className="w-full resize-y rounded-xl border border-line bg-abyss-2 px-3 py-2 text-[15px] text-ink outline-none placeholder:text-faint focus:border-tide"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <span id={`${fieldId}-count`} className={clsx("text-xs tabular-nums", text.length >= MAX_NOTE ? "text-gold" : "text-faint")}>
              {text.length}/{MAX_NOTE} caractères
            </span>
            <Button size="sm" type="submit" loading={sending} disabled={!trimmed}>
              Épingler la note
            </Button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <EmptyState glyph="📌" title="Le tableau est vide">
          Notez ici vos déductions et partagez vos pièces clés : c'est votre mémoire commune.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Notes et documents partagés">
          {items.map((it) =>
            it.type === "note" ? (
              <li
                key={`n-${it.note.id}`}
                className="rounded-xl border border-line bg-panel/70 px-3 py-2"
                style={{ borderLeft: `3px solid ${SEAT_COLORS[seatOf(it.note.authorId)]}` }}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    {it.note.mine ? "Toi" : it.note.authorName} · {timeAgo(new Date(it.note.at))}
                  </span>
                  {it.note.mine && !readOnly && (
                    <button
                      type="button"
                      onClick={() => void onDelete(it.note.id)}
                      className="rounded px-1 text-muted hover:text-danger"
                      aria-label="Supprimer ma note"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-sm">{it.note.text}</p>
              </li>
            ) : (
              <li key={`d-${it.shared.document.id}`} className="rounded-xl border border-tide/40 bg-tide/5 px-3 py-2">
                <p className="text-xs text-muted">
                  <span aria-hidden>{KIND[it.shared.document.kind].icon}</span> Partagé par {it.shared.sharedByName} ·{" "}
                  {timeAgo(new Date(it.shared.at))}
                </p>
                <p className="mt-1 text-sm font-semibold">{it.shared.document.title}</p>
                <button
                  type="button"
                  className="mt-1 text-xs text-[#9edcff] underline"
                  aria-expanded={expanded === it.shared.document.id}
                  onClick={() => setExpanded((e) => (e === it.shared.document.id ? null : it.shared.document.id))}
                >
                  {expanded === it.shared.document.id ? "Replier le document" : "Lire le document"}
                </button>
                {expanded === it.shared.document.id && (
                  <div className="mt-2">
                    <DocBody body={it.shared.document.body} />
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}

/* ───────────────────────── Questions ───────────────────────── */

function Questions({
  view,
  partnerName,
  readOnly,
  onAnswer,
  onHint,
}: {
  view: View;
  partnerName: string;
  readOnly: boolean;
  onAnswer: (q: string, o: string) => Promise<void>;
  onHint: (q: string) => Promise<void>;
}) {
  const [hintFor, setHintFor] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const open = view.questions.filter((q) => q.status === "open");
  const locked = view.questions.filter((q) => q.status === "locked");

  return (
    <>
      {open.length === 0 && !view.finished && (
        <EmptyState glyph="🔎" title="Aucune question ouverte">En attente de la suite de l'enquête.</EmptyState>
      )}
      {open.map((q) => (
        <QuestionCard key={q.id} q={q} view={view} partnerName={partnerName} readOnly={readOnly} onAnswer={onAnswer} onHint={() => setHintFor(q)} />
      ))}

      {locked.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold text-muted">Réponses verrouillées</h4>
          <ul className="flex flex-col gap-2">
            {locked.map((q) => {
              const opt = q.options.find((o) => o.id === q.lockedOptionId);
              return (
                <li key={q.id} className="rounded-xl border border-line bg-panel/60 px-3 py-2 text-sm">
                  <p className="text-muted">{q.prompt}</p>
                  <p className="mt-1 font-medium">
                    🔒 {opt?.label ?? (q.result === "exhausted" ? "Tentatives épuisées" : "—")}
                  </p>
                  {q.result === "exhausted" && <p className="text-xs text-gold">Chapitre 2 débloqué avec pénalité.</p>}
                  {q.result === "correct" && q.stage === "intermediate" && <p className="text-xs text-ok">Bonne réponse : chapitre 2 débloqué.</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Modal open={!!hintFor} onClose={() => setHintFor(null)} title="Révéler un indice ?">
        <p className="text-sm">
          Un indice coûte <strong>{HINT_COST} points</strong> au score commun. Il sera visible par vous deux.
        </p>
        {hintFor && (
          <p className="mt-2 text-sm text-muted">
            Indices déjà révélés pour cette question : {hintFor.hints.length}/{hintFor.hintsTotal}.
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setHintFor(null)}>
            Annuler
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              if (!hintFor) return;
              setBusy(true);
              await onHint(hintFor.id);
              setBusy(false);
              setHintFor(null);
            }}
          >
            Révéler (−{HINT_COST})
          </Button>
        </div>
      </Modal>
    </>
  );
}

function QuestionCard({
  q,
  view,
  partnerName,
  readOnly,
  onAnswer,
  onHint,
}: {
  q: Question;
  view: View;
  partnerName: string;
  readOnly: boolean;
  onAnswer: (q: string, o: string) => Promise<void>;
  onHint: () => void;
}) {
  const [choice, setChoice] = useState<string | null>(q.myProposal);
  const [sending, setSending] = useState(false);
  useEffect(() => setChoice(q.myProposal), [q.myProposal]);
  const name = useId();
  const labelOf = (id: string | null) => q.options.find((o) => o.id === id)?.label ?? "";

  return (
    <Panel as="article" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={q.stage === "intermediate" ? "tide" : "gold"}>{q.stage === "intermediate" ? "Question intermédiaire" : "Accusation finale"}</Chip>
        {q.stage === "intermediate" && (
          <span className="text-xs text-muted">
            {view.attemptsLeft} tentative{view.attemptsLeft > 1 ? "s" : ""} restante{view.attemptsLeft > 1 ? "s" : ""}
          </span>
        )}
      </div>
      <fieldset className="flex flex-col gap-2" disabled={readOnly}>
        <legend className="mb-2 text-[15px] font-semibold leading-snug">{q.prompt}</legend>
        {q.options.map((o) => {
          const rejected = q.rejectedOptionIds.includes(o.id);
          const isMine = q.myProposal === o.id;
          const isPartner = q.partnerProposal === o.id;
          return (
            <label
              key={o.id}
              className={clsx(
                "flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-tide",
                rejected && "cursor-not-allowed opacity-50 line-through",
                choice === o.id ? "border-tide bg-tide/10" : "border-line bg-abyss-2 hover:border-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.id}
                checked={choice === o.id}
                disabled={rejected}
                onChange={() => setChoice(o.id)}
                className="mt-0.5 accent-[var(--color-tide)]"
              />
              <span className="min-w-0 flex-1">{o.label}</span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {isMine && <Chip tone="ion">Toi</Chip>}
                {isPartner && <Chip tone="ember">{partnerName}</Chip>}
                {rejected && <Chip tone="danger">Écartée</Chip>}
              </span>
            </label>
          );
        })}
      </fieldset>

      {!readOnly && (
        <Button
          size="sm"
          className="self-start"
          loading={sending}
          disabled={!choice || choice === q.myProposal}
          onClick={async () => {
            if (!choice) return;
            setSending(true);
            await onAnswer(q.id, choice);
            setSending(false);
          }}
        >
          {q.myProposal ? "Changer ma proposition" : "Proposer cette réponse"}
        </Button>
      )}

      <div className="text-xs text-muted" aria-live="polite">
        {q.myProposal ? <p>Ta proposition : {labelOf(q.myProposal)}.</p> : <p>Tu n'as pas encore proposé de réponse.</p>}
        {q.partnerProposed ? (
          q.partnerProposal ? (
            <p>
              {partnerName} propose : {labelOf(q.partnerProposal)}.
            </p>
          ) : (
            <p>{partnerName} a déjà fait une proposition : elle te sera révélée après la tienne.</p>
          )
        ) : (
          <p>{partnerName} n'a pas encore proposé.</p>
        )}
      </div>
      {q.disagreement && (
        <p role="status" className="rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
          Vous n'êtes pas d'accord : discutez-en dans le chat.
        </p>
      )}
      <p className="text-xs text-faint">
        La réponse est validée quand vous proposez tous les deux la même option
        {q.stage === "final" ? " (définitif)." : "."}
      </p>

      {(q.hints.length > 0 || q.hintsTotal > 0) && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          {q.hints.length > 0 && (
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
              {q.hints.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ol>
          )}
          {!readOnly && q.hints.length < q.hintsTotal && (
            <Button size="sm" variant="secondary" className="self-start" onClick={onHint}>
              Demander un indice ({q.hints.length}/{q.hintsTotal}) · −{HINT_COST} pts
            </Button>
          )}
        </div>
      )}
    </Panel>
  );
}

/* ───────────────────────── Finished ───────────────────────── */

function FinishedSummary({ view }: { view: View }) {
  const finals = view.questions.filter((q) => q.stage === "final");
  return (
    <Panel className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-base font-semibold">Enquête terminée</h3>
        {view.forfeitedBy ? (
          <Chip tone="danger">Abandon</Chip>
        ) : view.success ? (
          <Chip tone="ok">Affaire résolue</Chip>
        ) : (
          <Chip tone="danger">Affaire non résolue</Chip>
        )}
        <Chip tone="tide">Score {view.score}</Chip>
      </div>
      {finals.length > 0 && (
        <ul className="flex flex-col gap-2">
          {finals.map((q) => {
            const mine = q.options.find((o) => o.id === q.lockedOptionId)?.label;
            const right = q.options.find((o) => o.id === q.correctOptionId)?.label;
            const ok = q.lockedOptionId !== null && q.lockedOptionId === q.correctOptionId;
            return (
              <li key={q.id} className="rounded-xl border border-line bg-abyss-2 px-3 py-2 text-sm">
                <p className="text-muted">{q.prompt}</p>
                <p className="mt-1">
                  <span className={ok ? "text-ok" : "text-danger"}>{ok ? "✓" : "✗"}</span> Votre réponse : {mine ?? "aucune"}
                </p>
                {!ok && right && <p className="text-ok">Bonne réponse : {right}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {view.epilogue && (
        <div>
          <h4 className="mb-2 text-sm font-semibold">Épilogue</h4>
          <DocBody body={view.epilogue} />
        </div>
      )}
    </Panel>
  );
}
