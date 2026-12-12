import { z } from "zod";
import { clone } from "../../sdk/util";
import type { GameDefinition, GameEvent, Outcome, PlayerId, SetupContext } from "../../sdk/types";
import { KERBRUME_CASE, type DACase, type DADocKind, type DADocument, type DAQuestion, type DARole } from "./case-kerbrume";

/**
 * ENQUÊTE À DEUX — Secret Life. Turn-based, coop, asymmetric (20–45 min).
 * Two investigators with different dossiers (terrain / analyse) must pool their
 * clues to answer an intermediate question (unlocking chapter 2) and then agree
 * on a final accusation (culprit, motive, decisive evidence).
 *
 * Information hiding:
 * - The state only stores ids and progress; case content is imported statically.
 * - getView only exposes the viewer's OWN unlocked documents, plus documents that
 *   were explicitly shared to the board.
 * - Correct option ids, the epilogue and final results are only exposed once finished.
 *   (The intermediate result is exposed once resolved, since unlocking chapter 2 reveals it anyway.)
 * - The partner's proposal for a question is revealed ONLY once the viewer has made
 *   a proposal of their own on that question (so nobody can simply copy the other);
 *   before that, the viewer only knows whether the partner has proposed.
 */

export const DETECTIVE_AGENCY_ID = "detective-agency";

export type { DACase, DADocKind, DADocument, DAQuestion, DARole } from "./case-kerbrume";

export const DA_CASES: Record<string, DACase> = { [KERBRUME_CASE.id]: KERBRUME_CASE };

export const DA_MAX_NOTE_LENGTH = 500;
export const DA_MAX_NOTES = 60;
export const DA_MAX_SHARES = 2;
export const DA_START_SCORE = 1000;
export const DA_HINT_COST = 100;
export const DA_WRONG_INTERMEDIATE_COST = 150;
/** Extra penalty when chapter 2 is unlocked because all attempts were used. */
export const DA_EXHAUSTED_COST = 100;
export const DA_WRONG_FINAL_COST = 250;

export interface DAPlayer {
  id: PlayerId;
  seat: number;
  name: string;
  role: DARole;
  sharesUsed: number;
}

export interface DANote {
  id: number;
  authorId: PlayerId;
  /** Order on the shared board (shared counter with shared documents). */
  order: number;
  text: string;
  at: number;
}

export interface DASharedDoc {
  documentId: string;
  sharedBy: PlayerId;
  order: number;
  at: number;
}

export interface DAQuestionProgress {
  /** Current (unlocked) proposals, by player id. */
  proposals: Record<PlayerId, string>;
  /** Option both players agreed on (locked in). */
  lockedOptionId: string | null;
  hintsRevealed: number;
  /** Intermediate only: options agreed on but rejected. */
  rejectedOptionIds: string[];
  /** Intermediate only: unlocked by exhausting all attempts. */
  exhausted: boolean;
}

export interface DAState {
  caseId: string;
  players: DAPlayer[];
  chapter: 1 | 2;
  attemptsLeft: number;
  maxAttempts: number;
  notes: DANote[];
  nextNoteId: number;
  nextOrder: number;
  shared: DASharedDoc[];
  questions: Record<string, DAQuestionProgress>;
  hintsUsed: number;
  wrongIntermediate: number;
  finished: boolean;
  forfeitedBy?: PlayerId;
  log: string[];
}

export interface DAConfig {
  /** Number of agreed attempts on the intermediate question. */
  attempts: number;
}

export type DAAction =
  | { type: "note"; text: string }
  | { type: "deleteNote"; noteId: number }
  | { type: "share"; documentId: string }
  | { type: "answer"; questionId: string; optionId: string }
  | { type: "hint"; questionId: string };

export interface DADocumentView {
  id: string;
  chapter: 1 | 2;
  role: DARole;
  title: string;
  kind: DADocKind;
  body: string;
  /** Whether this document has been shared on the board. */
  shared: boolean;
}

export interface DANoteView {
  id: number;
  authorId: PlayerId;
  authorName: string;
  order: number;
  text: string;
  at: number;
  mine: boolean;
}

export interface DASharedDocView {
  order: number;
  sharedBy: PlayerId;
  sharedByName: string;
  at: number;
  document: Omit<DADocumentView, "shared">;
}

export interface DAQuestionView {
  id: string;
  stage: "intermediate" | "final";
  prompt: string;
  options: { id: string; label: string }[];
  status: "open" | "locked";
  myProposal: string | null;
  partnerProposed: boolean;
  /** Only revealed once the viewer has proposed too. */
  partnerProposal: string | null;
  /** Both proposed different options. */
  disagreement: boolean;
  lockedOptionId: string | null;
  /** Intermediate: set once resolved. Finals: only set when the case is finished. */
  result: "correct" | "wrong" | "exhausted" | null;
  rejectedOptionIds: string[];
  hints: string[];
  hintsTotal: number;
  /** Only when the case is finished. */
  correctOptionId: string | null;
}

export interface DAView {
  caseId: string;
  title: string;
  intro: string;
  me: { id: PlayerId; seat: number; role: DARole; roleName: string } | null;
  players: { id: PlayerId; name: string; seat: number; role: DARole; roleName: string; sharesLeft: number }[];
  chapter: 1 | 2;
  attemptsLeft: number;
  maxAttempts: number;
  /** The viewer's own unlocked documents only. */
  documents: DADocumentView[];
  /** Number of the viewer's own documents still locked (chapter 2). */
  lockedDocuments: number;
  sharesLeft: number;
  board: { notes: DANoteView[]; shared: DASharedDocView[] };
  questions: DAQuestionView[];
  score: number;
  hintsUsed: number;
  finished: boolean;
  forfeitedBy: PlayerId | null;
  success: boolean | null;
  /** Only when finished. */
  epilogue: string | null;
}

const ROLE_NAMES: Record<DARole, string> = {
  field: "Enquêteur·rice de terrain",
  analyst: "Analyste",
};

function getCase(s: Pick<DAState, "caseId">): DACase {
  const c = DA_CASES[s.caseId];
  if (!c) throw new Error(`Unknown case ${s.caseId}`);
  return c;
}

function allQuestions(c: DACase): DAQuestion[] {
  return [c.intermediate, ...c.finals];
}

function findQuestion(c: DACase, id: string): DAQuestion | undefined {
  return allQuestions(c).find((q) => q.id === id);
}

/** Questions on which players may currently propose / request hints. */
function openQuestions(s: DAState): DAQuestion[] {
  if (s.finished) return [];
  const c = getCase(s);
  if (s.chapter === 1) return [c.intermediate];
  return c.finals.filter((q) => s.questions[q.id].lockedOptionId === null);
}

function wrongFinals(s: DAState): number {
  const c = getCase(s);
  return c.finals.filter((q) => {
    const locked = s.questions[q.id].lockedOptionId;
    return locked !== null && locked !== q.correctOptionId;
  }).length;
}

function correctFinals(s: DAState): number {
  const c = getCase(s);
  return c.finals.filter((q) => s.questions[q.id].lockedOptionId === q.correctOptionId).length;
}

export function daScore(s: DAState): number {
  const exhausted = s.questions[getCase(s).intermediate.id].exhausted;
  const raw =
    DA_START_SCORE -
    DA_HINT_COST * s.hintsUsed -
    DA_WRONG_INTERMEDIATE_COST * s.wrongIntermediate -
    (exhausted ? DA_EXHAUSTED_COST : 0) -
    DA_WRONG_FINAL_COST * wrongFinals(s);
  return Math.max(0, raw);
}

/** Success: culprit correct AND at least 2 of the 3 final answers correct. */
function isSuccess(s: DAState): boolean {
  if (!s.finished || s.forfeitedBy) return false;
  const c = getCase(s);
  const culprit = c.finals[0];
  return s.questions[culprit.id].lockedOptionId === culprit.correctOptionId && correctFinals(s) >= 2;
}

function assignRoles(seats: SetupContext<DAConfig>["seats"]): DARole[] {
  const sorted = [...seats].sort((a, b) => a.seat - b.seat);
  const roles = sorted.map((s) => s.role);
  const valid = roles.every((r) => r === "field" || r === "analyst") && roles[0] !== roles[1];
  if (valid) return roles as DARole[];
  return sorted.map((_, i) => (i === 0 ? "field" : "analyst"));
}

export const detectiveAgency: GameDefinition<DAState, DAAction, DAConfig, DAView> = {
  manifest: {
    id: DETECTIVE_AGENCY_ID,
    version: "1.0.0",
    universe: "secret-life",
    name: "Enquête à deux",
    tagline: "Chacun a la moitié des indices. Résolvez l'affaire ensemble.",
    description:
      "Une enquête coopérative à deux : l'un·e travaille sur le terrain (témoignages, photos, notes de scène), l'autre épluche les registres (horaires, rapports de labo, relevés). Aucun·e ne peut résoudre l'affaire seul·e : partagez vos indices, mettez-vous d'accord et désignez le ou la coupable.",
    rules: [
      "Chaque joueur·se possède son propre dossier : vous ne voyez pas les documents de votre partenaire.",
      "Échangez par le chat et le tableau partagé (notes). Vous pouvez aussi épingler au tableau 2 de vos documents au maximum pour toute l'affaire.",
      "Une réponse n'est validée que lorsque vous proposez TOUS LES DEUX la même option. La proposition de votre partenaire ne vous est montrée qu'après avoir fait la vôtre.",
      "Chapitre 1 : répondez à la question intermédiaire pour débloquer le chapitre 2. Vous avez 3 tentatives ; une mauvaise réponse commune coûte 150 points. Même si toutes les tentatives échouent, le chapitre 2 s'ouvre (avec une pénalité supplémentaire).",
      "Chapitre 2 : accusation finale en 3 questions (coupable, mobile, preuve décisive). Une réponse commune est définitive ; une mauvaise réponse coûte 250 points.",
      "Les indices sont partagés et coûtent 100 points chacun (3 par question).",
      "Score de départ : 1000. L'affaire est résolue si le ou la coupable est trouvé·e et qu'au moins 2 réponses finales sur 3 sont justes.",
    ],
    durationMinutes: [20, 45],
    difficulty: 2,
    players: { min: 2, max: 2 },
    relation: "coop",
    timing: "turn-based",
    modes: ["duo-async", "duo-realtime"],
    categories: ["coop", "adventure", "reflection", "async"],
    roles: [
      {
        id: "field",
        name: "Enquêteur·rice de terrain",
        description: "Recueille les témoignages, décrit les photos et rédige les notes de scène.",
      },
      {
        id: "analyst",
        name: "Analyste",
        description: "Épluche les registres, les rapports de labo, les horaires et les relevés techniques.",
      },
    ],
    startRequirements: ["Deux joueurs", "Chaque joueur choisit un rôle différent (sinon attribution automatique)"],
    material: "clue_fragment",
    accent: "#0e8a43",
  },
  configSchema: z.object({ attempts: z.number().int().min(1).max(5) }),
  defaultConfig: { attempts: 3 },
  actionSchema: z.discriminatedUnion("type", [
    z.object({ type: z.literal("note"), text: z.string().min(1).max(DA_MAX_NOTE_LENGTH) }),
    z.object({ type: z.literal("deleteNote"), noteId: z.number().int().nonnegative() }),
    z.object({ type: z.literal("share"), documentId: z.string().min(1).max(64) }),
    z.object({ type: z.literal("answer"), questionId: z.string().min(1).max(64), optionId: z.string().min(1).max(64) }),
    z.object({ type: z.literal("hint"), questionId: z.string().min(1).max(64) }),
  ]),

  setup({ seats, config }: SetupContext<DAConfig>): DAState {
    if (seats.length !== 2) throw new Error("Enquête à deux needs exactly 2 players");
    const c = KERBRUME_CASE;
    const roles = assignRoles(seats);
    const questions: Record<string, DAQuestionProgress> = {};
    for (const q of allQuestions(c))
      questions[q.id] = { proposals: {}, lockedOptionId: null, hintsRevealed: 0, rejectedOptionIds: [], exhausted: false };
    return {
      caseId: c.id,
      players: [...seats]
        .sort((a, b) => a.seat - b.seat)
        .map((seat, i) => ({ id: seat.playerId, seat: seat.seat, name: seat.displayName, role: roles[i], sharesUsed: 0 })),
      chapter: 1,
      attemptsLeft: config.attempts,
      maxAttempts: config.attempts,
      notes: [],
      nextNoteId: 1,
      nextOrder: 1,
      shared: [],
      questions,
      hintsUsed: 0,
      wrongIntermediate: 0,
      finished: false,
      log: [],
    };
  },

  applyAction(state, playerId, action, { now }) {
    if (state.finished) return { ok: false, error: "L'enquête est terminée." };
    const me = state.players.find((p) => p.id === playerId);
    if (!me) return { ok: false, error: "Joueur inconnu." };
    const c = getCase(state);
    const s = clone(state);
    const p = s.players.find((pl) => pl.id === playerId)!;
    const events: GameEvent[] = [];

    switch (action.type) {
      case "note": {
        const text = action.text.trim();
        if (!text) return { ok: false, error: "La note est vide." };
        if (text.length > DA_MAX_NOTE_LENGTH) return { ok: false, error: `Une note fait au plus ${DA_MAX_NOTE_LENGTH} caractères.` };
        if (s.notes.length >= DA_MAX_NOTES) return { ok: false, error: "Le tableau est plein : supprimez une note." };
        const note: DANote = { id: s.nextNoteId++, authorId: playerId, order: s.nextOrder++, text, at: now };
        s.notes.push(note);
        events.push({ type: "note", payload: { noteId: note.id, by: playerId } });
        break;
      }
      case "deleteNote": {
        const i = s.notes.findIndex((n) => n.id === action.noteId);
        if (i < 0) return { ok: false, error: "Note introuvable." };
        if (s.notes[i].authorId !== playerId) return { ok: false, error: "Vous ne pouvez supprimer que vos propres notes." };
        s.notes.splice(i, 1);
        events.push({ type: "noteDeleted", payload: { noteId: action.noteId, by: playerId } });
        break;
      }
      case "share": {
        const doc = c.documents.find((d) => d.id === action.documentId);
        if (!doc || doc.role !== p.role) return { ok: false, error: "Ce document ne fait pas partie de votre dossier." };
        if (doc.chapter > s.chapter) return { ok: false, error: "Ce document n'est pas encore débloqué." };
        if (s.shared.some((sd) => sd.documentId === doc.id)) return { ok: false, error: "Ce document est déjà sur le tableau." };
        if (p.sharesUsed >= DA_MAX_SHARES)
          return { ok: false, error: `Vous avez déjà partagé ${DA_MAX_SHARES} documents : décrivez les autres avec vos mots.` };
        p.sharesUsed++;
        s.shared.push({ documentId: doc.id, sharedBy: playerId, order: s.nextOrder++, at: now });
        s.log.push(`${p.name} a épinglé « ${doc.title} »`);
        events.push({ type: "share", payload: { documentId: doc.id, by: playerId } });
        break;
      }
      case "hint": {
        const q = findQuestion(c, action.questionId);
        if (!q) return { ok: false, error: "Question inconnue." };
        if (!openQuestions(s).some((oq) => oq.id === q.id)) return { ok: false, error: "Cette question n'est pas ouverte." };
        const prog = s.questions[q.id];
        if (prog.hintsRevealed >= q.hints.length) return { ok: false, error: "Tous les indices de cette question sont révélés." };
        prog.hintsRevealed++;
        s.hintsUsed++;
        events.push({ type: "hint", payload: { questionId: q.id, index: prog.hintsRevealed - 1, by: playerId } });
        break;
      }
      case "answer": {
        const q = findQuestion(c, action.questionId);
        if (!q) return { ok: false, error: "Question inconnue." };
        if (!openQuestions(s).some((oq) => oq.id === q.id)) return { ok: false, error: "Cette question n'est pas ouverte." };
        if (!q.options.some((o) => o.id === action.optionId)) return { ok: false, error: "Option inconnue." };
        const prog = s.questions[q.id];
        if (q.stage === "intermediate" && prog.rejectedOptionIds.includes(action.optionId))
          return { ok: false, error: "Cette réponse a déjà été écartée." };
        prog.proposals[playerId] = action.optionId;
        const partner = s.players.find((pl) => pl.id !== playerId)!;
        const theirs = prog.proposals[partner.id];
        events.push({ type: "proposal", payload: { questionId: q.id, by: playerId } });
        if (theirs === undefined) break;
        if (theirs !== action.optionId) {
          events.push({ type: "disagreement", payload: { questionId: q.id } });
          break;
        }
        // Both agree: lock in.
        if (q.stage === "intermediate") {
          if (action.optionId === q.correctOptionId) {
            prog.lockedOptionId = action.optionId;
            s.chapter = 2;
            s.log.push("Question intermédiaire résolue : chapitre 2 débloqué");
            events.push({ type: "intermediateSolved", payload: { questionId: q.id } });
            events.push({ type: "chapterUnlocked", payload: { chapter: 2 } });
          } else {
            s.attemptsLeft--;
            s.wrongIntermediate++;
            prog.rejectedOptionIds.push(action.optionId);
            prog.proposals = {};
            events.push({ type: "intermediateWrong", payload: { questionId: q.id, attemptsLeft: s.attemptsLeft } });
            if (s.attemptsLeft <= 0) {
              prog.exhausted = true;
              s.chapter = 2;
              s.log.push("Tentatives épuisées : chapitre 2 débloqué avec pénalité");
              events.push({ type: "chapterUnlocked", payload: { chapter: 2, exhausted: true } });
            }
          }
        } else {
          prog.lockedOptionId = action.optionId;
          events.push({ type: "locked", payload: { questionId: q.id } });
          if (c.finals.every((fq) => s.questions[fq.id].lockedOptionId !== null)) {
            s.finished = true;
            s.log.push("Accusation finale déposée");
            events.push({ type: "finished", payload: {} });
          }
        }
        break;
      }
      default:
        return { ok: false, error: "Action inconnue." };
    }
    return { ok: true, state: s, events };
  },

  getView(s, playerId): DAView {
    const c = getCase(s);
    const me = s.players.find((p) => p.id === playerId) ?? null;
    const partner = me ? s.players.find((p) => p.id !== me.id) ?? null : null;
    const nameOf = (id: PlayerId) => s.players.find((p) => p.id === id)?.name ?? "?";
    const sharedIds = new Set(s.shared.map((sd) => sd.documentId));
    const docView = (d: DADocument): DADocumentView => ({
      id: d.id,
      chapter: d.chapter,
      role: d.role,
      title: d.title,
      kind: d.kind,
      body: d.body,
      shared: sharedIds.has(d.id),
    });
    const myDocs = me ? c.documents.filter((d) => d.role === me.role) : [];

    const visibleQuestions = s.chapter === 2 || s.finished ? allQuestions(c) : [c.intermediate];
    const questions: DAQuestionView[] = visibleQuestions.map((q) => {
      const prog = s.questions[q.id];
      const mine = me ? prog.proposals[me.id] ?? null : null;
      const theirs = partner ? prog.proposals[partner.id] ?? null : null;
      let result: DAQuestionView["result"] = null;
      if (q.stage === "intermediate") {
        if (prog.exhausted) result = "exhausted";
        else if (prog.lockedOptionId !== null) result = "correct";
      } else if (s.finished && prog.lockedOptionId !== null) {
        result = prog.lockedOptionId === q.correctOptionId ? "correct" : "wrong";
      }
      return {
        id: q.id,
        stage: q.stage,
        prompt: q.prompt,
        options: q.options.map((o) => ({ id: o.id, label: o.label })),
        status: prog.lockedOptionId !== null || prog.exhausted ? "locked" : "open",
        myProposal: mine,
        partnerProposed: theirs !== null,
        partnerProposal: mine !== null ? theirs : null,
        disagreement: mine !== null && theirs !== null && mine !== theirs,
        lockedOptionId: prog.lockedOptionId,
        result,
        rejectedOptionIds: [...prog.rejectedOptionIds],
        hints: q.hints.slice(0, prog.hintsRevealed),
        hintsTotal: q.hints.length,
        correctOptionId: s.finished ? q.correctOptionId : null,
      };
    });

    return {
      caseId: c.id,
      title: c.title,
      intro: c.intro,
      me: me ? { id: me.id, seat: me.seat, role: me.role, roleName: ROLE_NAMES[me.role] } : null,
      players: s.players.map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        role: p.role,
        roleName: ROLE_NAMES[p.role],
        sharesLeft: DA_MAX_SHARES - p.sharesUsed,
      })),
      chapter: s.chapter,
      attemptsLeft: s.attemptsLeft,
      maxAttempts: s.maxAttempts,
      documents: myDocs.filter((d) => d.chapter <= s.chapter).map(docView),
      lockedDocuments: myDocs.filter((d) => d.chapter > s.chapter).length,
      sharesLeft: me ? DA_MAX_SHARES - me.sharesUsed : 0,
      board: {
        notes: s.notes.map((n) => ({
          id: n.id,
          authorId: n.authorId,
          authorName: nameOf(n.authorId),
          order: n.order,
          text: n.text,
          at: n.at,
          mine: n.authorId === playerId,
        })),
        shared: s.shared.map((sd) => {
          const d = c.documents.find((doc) => doc.id === sd.documentId)!;
          const { shared: _s, ...document } = docView(d);
          return { order: sd.order, sharedBy: sd.sharedBy, sharedByName: nameOf(sd.sharedBy), at: sd.at, document };
        }),
      },
      questions,
      score: daScore(s),
      hintsUsed: s.hintsUsed,
      finished: s.finished,
      forfeitedBy: s.forfeitedBy ?? null,
      success: s.finished ? isSuccess(s) : null,
      epilogue: s.finished ? c.epilogue : null,
    };
  },

  getOutcome(s): Outcome | null {
    if (!s.finished) return null;
    const c = getCase(s);
    const stats = {
      hintsUsed: s.hintsUsed,
      wrongAttempts: s.wrongIntermediate,
      correctFinal: correctFinals(s),
      notes: s.notes.length,
      shares: s.shared.length,
    };
    if (s.forfeitedBy) {
      return {
        relation: "coop",
        success: false,
        scores: Object.fromEntries(s.players.map((p) => [p.id, 0])),
        reason: "Enquête abandonnée",
        highlights: [],
        forfeitedBy: s.forfeitedBy,
        stats,
      };
    }
    const score = daScore(s);
    const success = isSuccess(s);
    const culprit = c.finals[0];
    const culpritFound = s.questions[culprit.id].lockedOptionId === culprit.correctOptionId;
    const highlights: string[] = [];
    highlights.push(`${stats.correctFinal} réponse(s) finale(s) juste(s) sur ${c.finals.length}`);
    if (culpritFound) highlights.push("Coupable démasqué·e !");
    else highlights.push("Le ou la coupable vous a filé entre les doigts");
    if (s.questions[c.intermediate.id].exhausted) highlights.push("Chapitre 2 débloqué après épuisement des tentatives");
    else if (s.wrongIntermediate === 0) highlights.push("Question intermédiaire trouvée du premier coup");
    highlights.push(s.hintsUsed === 0 ? "Aucun indice utilisé" : `${s.hintsUsed} indice(s) utilisé(s)`);
    highlights.push(`${stats.notes} note(s) et ${stats.shares} document(s) partagé(s) sur le tableau`);
    return {
      relation: "coop",
      success,
      scores: Object.fromEntries(s.players.map((p) => [p.id, score])),
      reason: success ? "Affaire résolue" : culpritFound ? "Accusation trop fragile" : "Affaire non résolue",
      highlights,
      stats,
    };
  },

  forfeit(state, playerId) {
    const s = clone(state);
    s.finished = true;
    s.forfeitedBy = playerId;
    return s;
  },

  awaiting(s) {
    if (s.finished) return [];
    const open = openQuestions(s);
    return s.players
      .filter((p) => open.some((q) => s.questions[q.id].proposals[p.id] === undefined))
      .map((p) => p.id);
  },
};
