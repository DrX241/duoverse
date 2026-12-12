import { describe, expect, it } from "vitest";
import { KERBRUME_CASE } from "./case-kerbrume";
import {
  DA_HINT_COST,
  DA_EXHAUSTED_COST,
  DA_START_SCORE,
  DA_WRONG_FINAL_COST,
  DA_WRONG_INTERMEDIATE_COST,
  DETECTIVE_AGENCY_ID,
  detectiveAgency as g,
  type DAAction,
  type DAState,
} from "./index";

const seats = [
  { playerId: "a", seat: 0, role: "field", displayName: "Alice" },
  { playerId: "b", seat: 1, role: "analyst", displayName: "Bob" },
];

const C = KERBRUME_CASE;
const INTER = C.intermediate;
const [Q_CULPRIT, Q_MOTIVE, Q_EVIDENCE] = C.finals;
const WRONG_INTER = INTER.options.filter((o) => o.id !== INTER.correctOptionId).map((o) => o.id);

function setup(s = seats, attempts = 3): DAState {
  return g.setup({ seats: s, seed: 1, config: { attempts }, now: 0 });
}

function act(s: DAState, pid: string, a: DAAction): DAState {
  const parsed = g.actionSchema.safeParse(a);
  expect(parsed.success).toBe(true);
  const r = g.applyAction(s, pid, a, { now: 1000 });
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function fail(s: DAState, pid: string, a: DAAction): string {
  const r = g.applyAction(s, pid, a, { now: 1000 });
  expect(r.ok).toBe(false);
  return r.ok ? "" : r.error;
}

function both(s: DAState, questionId: string, optionId: string): DAState {
  s = act(s, "a", { type: "answer", questionId, optionId });
  return act(s, "b", { type: "answer", questionId, optionId });
}

function toChapter2(s = setup()): DAState {
  return both(s, INTER.id, INTER.correctOptionId);
}

function assertNoLeak(s: DAState, pid: string) {
  const view = g.getView(s, pid);
  const json = JSON.stringify(view);
  const myRole = s.players.find((p) => p.id === pid)!.role;
  const sharedIds = new Set(s.shared.map((sd) => sd.documentId));
  for (const d of C.documents) {
    if (d.role !== myRole && !sharedIds.has(d.id)) {
      expect(json).not.toContain(`"${d.id}"`);
      expect(json).not.toContain(d.body.slice(0, 60));
      expect(json).not.toContain(d.title);
    }
  }
  if (!s.finished) {
    expect(view.epilogue).toBeNull();
    expect(json).not.toContain(C.epilogue.slice(0, 60));
    for (const q of view.questions) {
      expect(q.correctOptionId).toBeNull();
      if (q.stage === "final") expect(q.result).toBeNull();
    }
    expect(json).not.toContain("correctOptionId\":\"");
  }
  return view;
}

describe("Detective Agency", () => {
  it("exposes a coherent manifest", () => {
    expect(g.manifest.id).toBe(DETECTIVE_AGENCY_ID);
    expect(g.manifest.timing).toBe("turn-based");
    expect(g.manifest.relation).toBe("coop");
    expect(g.tick).toBeUndefined();
    expect(g.configSchema.safeParse(g.defaultConfig).success).toBe(true);
  });

  it("assigns roles from seats, or seat 0 field / seat 1 analyst by default", () => {
    const swapped = setup([
      { playerId: "a", seat: 0, role: "analyst", displayName: "A" },
      { playerId: "b", seat: 1, role: "field", displayName: "B" },
    ]);
    expect(swapped.players.map((p) => p.role)).toEqual(["analyst", "field"]);
    const dup = setup([
      { playerId: "a", seat: 0, role: "analyst", displayName: "A" },
      { playerId: "b", seat: 1, role: "analyst", displayName: "B" },
    ]);
    expect(dup.players.map((p) => p.role)).toEqual(["field", "analyst"]);
    const missing = setup([
      { playerId: "a", seat: 0, role: "player", displayName: "A" },
      { playerId: "b", seat: 1, role: "", displayName: "B" },
    ]);
    expect(missing.players.map((p) => p.role)).toEqual(["field", "analyst"]);
  });

  it("keeps case content out of the persisted state", () => {
    const json = JSON.stringify(toChapter2());
    for (const d of C.documents) expect(json).not.toContain(d.body.slice(0, 40));
    expect(json).not.toContain(C.epilogue.slice(0, 40));
  });

  it("each role only sees its own documents and never the solution (both chapters)", () => {
    let s = setup();
    const va = assertNoLeak(s, "a");
    const vb = assertNoLeak(s, "b");
    expect(va.me?.role).toBe("field");
    expect(vb.me?.role).toBe("analyst");
    expect(va.documents.every((d) => d.role === "field" && d.chapter === 1)).toBe(true);
    expect(vb.documents.every((d) => d.role === "analyst" && d.chapter === 1)).toBe(true);
    expect(va.documents.length).toBeGreaterThan(0);
    // A spectator / unknown player sees no documents.
    expect(g.getView(s, "zzz").documents).toEqual([]);

    s = toChapter2(s);
    const va2 = assertNoLeak(s, "a");
    assertNoLeak(s, "b");
    expect(va2.documents.some((d) => d.chapter === 2)).toBe(true);
    expect(va2.questions.map((q) => q.id)).toEqual([INTER.id, ...C.finals.map((q) => q.id)]);
    // Lock one final answer: still no result/correct answer leak.
    s = both(s, Q_CULPRIT.id, "c-gwenael");
    assertNoLeak(s, "a");
    assertNoLeak(s, "b");
  });

  it("chapter 2 documents and final questions are locked until the intermediate is solved", () => {
    const s = setup();
    const v = g.getView(s, "a");
    expect(v.chapter).toBe(1);
    expect(v.lockedDocuments).toBeGreaterThan(0);
    expect(v.questions.map((q) => q.id)).toEqual([INTER.id]);
    const ch2Field = C.documents.find((d) => d.role === "field" && d.chapter === 2)!;
    expect(JSON.stringify(v)).not.toContain(ch2Field.id);
    fail(s, "a", { type: "answer", questionId: Q_CULPRIT.id, optionId: Q_CULPRIT.correctOptionId });
    fail(s, "a", { type: "share", documentId: ch2Field.id });
    fail(s, "a", { type: "hint", questionId: Q_CULPRIT.id });

    const s2 = toChapter2(s);
    expect(s2.chapter).toBe(2);
    const v2 = g.getView(s2, "a");
    expect(v2.lockedDocuments).toBe(0);
    expect(v2.documents.some((d) => d.id === ch2Field.id)).toBe(true);
    expect(v2.questions[0].result).toBe("correct");
    expect(v2.score).toBe(DA_START_SCORE);
  });

  it("handles disagreement and reveals the partner's proposal only after proposing", () => {
    let s = setup();
    s = act(s, "a", { type: "answer", questionId: INTER.id, optionId: WRONG_INTER[0] });
    let vb = g.getView(s, "b").questions[0];
    expect(vb.partnerProposed).toBe(true);
    expect(vb.partnerProposal).toBeNull();
    expect(JSON.stringify(g.getView(s, "b"))).not.toContain(`"myProposal":"${WRONG_INTER[0]}"`);
    s = act(s, "b", { type: "answer", questionId: INTER.id, optionId: INTER.correctOptionId });
    vb = g.getView(s, "b").questions[0];
    const va = g.getView(s, "a").questions[0];
    expect(vb.disagreement).toBe(true);
    expect(va.disagreement).toBe(true);
    expect(vb.partnerProposal).toBe(WRONG_INTER[0]);
    expect(va.partnerProposal).toBe(INTER.correctOptionId);
    expect(s.chapter).toBe(1);
    expect(s.attemptsLeft).toBe(3);
    // Alice changes her mind -> agreement.
    s = act(s, "a", { type: "answer", questionId: INTER.id, optionId: INTER.correctOptionId });
    expect(s.chapter).toBe(2);
  });

  it("a wrong agreed intermediate answer costs one attempt and resets proposals", () => {
    let s = both(setup(), INTER.id, WRONG_INTER[0]);
    expect(s.attemptsLeft).toBe(2);
    expect(s.chapter).toBe(1);
    const v = g.getView(s, "a");
    expect(v.questions[0].myProposal).toBeNull();
    expect(v.questions[0].rejectedOptionIds).toEqual([WRONG_INTER[0]]);
    expect(v.score).toBe(DA_START_SCORE - DA_WRONG_INTERMEDIATE_COST);
    fail(s, "a", { type: "answer", questionId: INTER.id, optionId: WRONG_INTER[0] });
  });

  it("exhausting attempts still unlocks chapter 2 with a penalty", () => {
    let s = setup();
    for (const opt of WRONG_INTER) s = both(s, INTER.id, opt);
    expect(s.attemptsLeft).toBe(0);
    expect(s.chapter).toBe(2);
    const v = g.getView(s, "a");
    expect(v.questions[0].result).toBe("exhausted");
    expect(v.questions[0].status).toBe("locked");
    expect(v.questions[0].correctOptionId).toBeNull();
    expect(v.score).toBe(DA_START_SCORE - 3 * DA_WRONG_INTERMEDIATE_COST - DA_EXHAUSTED_COST);
    fail(s, "a", { type: "answer", questionId: INTER.id, optionId: INTER.correctOptionId });
    // Can continue with the finals.
    s = act(s, "a", { type: "answer", questionId: Q_CULPRIT.id, optionId: Q_CULPRIT.correctOptionId });
  });

  it("limits shares to 2 per player and makes shared docs visible to the partner", () => {
    let s = toChapter2();
    const fieldDocs = C.documents.filter((d) => d.role === "field");
    const analystDoc = C.documents.find((d) => d.role === "analyst")!;
    fail(s, "a", { type: "share", documentId: analystDoc.id }); // partner's doc
    fail(s, "a", { type: "share", documentId: "nope" });
    s = act(s, "a", { type: "share", documentId: fieldDocs[0].id });
    fail(s, "a", { type: "share", documentId: fieldDocs[0].id }); // already shared
    s = act(s, "a", { type: "share", documentId: fieldDocs[1].id });
    expect(fail(s, "a", { type: "share", documentId: fieldDocs[2].id })).toContain("2");
    const vb = g.getView(s, "b");
    expect(vb.board.shared.map((sd) => sd.document.id)).toEqual([fieldDocs[0].id, fieldDocs[1].id]);
    expect(vb.board.shared[0].document.body).toBe(fieldDocs[0].body);
    expect(vb.board.shared[0].sharedByName).toBe("Alice");
    expect(vb.players.find((p) => p.id === "a")!.sharesLeft).toBe(0);
    expect(vb.sharesLeft).toBe(2);
    expect(g.getView(s, "a").documents.find((d) => d.id === fieldDocs[0].id)!.shared).toBe(true);
    // Unshared field docs still hidden from Bob.
    assertNoLeak(s, "b");
    expect(JSON.stringify(vb)).not.toContain(fieldDocs[2].body.slice(0, 60));
  });

  it("manages shared notes", () => {
    let s = setup();
    s = act(s, "a", { type: "note", text: "  Le phare s'éteint après la corne du dernier bateau  " });
    s = act(s, "b", { type: "note", text: "Dernier bateau le 14 : 21h50" });
    const v = g.getView(s, "b");
    expect(v.board.notes.map((n) => [n.text, n.authorId, n.order, n.mine])).toEqual([
      ["Le phare s'éteint après la corne du dernier bateau", "a", 1, false],
      ["Dernier bateau le 14 : 21h50", "b", 2, true],
    ]);
    fail(s, "b", { type: "deleteNote", noteId: 1 });
    s = act(s, "a", { type: "deleteNote", noteId: 1 });
    expect(s.notes.length).toBe(1);
    fail(s, "a", { type: "note", text: "   " });
    expect(g.actionSchema.safeParse({ type: "note", text: "x".repeat(501) }).success).toBe(false);
    for (let i = s.notes.length; i < 60; i++) s = act(s, "a", { type: "note", text: `n${i}` });
    fail(s, "a", { type: "note", text: "une de trop" });
  });

  it("hints are progressive, shared and cost points", () => {
    let s = setup();
    s = act(s, "a", { type: "hint", questionId: INTER.id });
    expect(g.getView(s, "b").questions[0].hints).toEqual([INTER.hints[0]]);
    s = act(s, "b", { type: "hint", questionId: INTER.id });
    s = act(s, "a", { type: "hint", questionId: INTER.id });
    expect(g.getView(s, "a").questions[0].hints).toEqual(INTER.hints);
    fail(s, "a", { type: "hint", questionId: INTER.id });
    expect(g.getView(s, "a").score).toBe(DA_START_SCORE - 3 * DA_HINT_COST);
    expect(g.getView(s, "a").hintsUsed).toBe(3);
  });

  it("full successful solve path", () => {
    let s = toChapter2();
    s = act(s, "a", { type: "hint", questionId: Q_MOTIVE.id });
    s = both(s, Q_CULPRIT.id, Q_CULPRIT.correctOptionId);
    s = both(s, Q_MOTIVE.id, Q_MOTIVE.correctOptionId);
    expect(s.finished).toBe(false);
    expect(g.getOutcome(s)).toBeNull();
    s = both(s, Q_EVIDENCE.id, Q_EVIDENCE.correctOptionId);
    expect(s.finished).toBe(true);
    const o = g.getOutcome(s)!;
    expect(o.relation).toBe("coop");
    expect(o.success).toBe(true);
    expect(o.scores).toEqual({ a: DA_START_SCORE - DA_HINT_COST, b: DA_START_SCORE - DA_HINT_COST });
    expect(o.stats).toEqual({ hintsUsed: 1, wrongAttempts: 0, correctFinal: 3, notes: 0, shares: 0 });
    expect(o.highlights.length).toBeGreaterThan(0);
    const v = g.getView(s, "a");
    expect(v.epilogue).toBe(C.epilogue);
    expect(v.success).toBe(true);
    expect(v.questions.find((q) => q.id === Q_CULPRIT.id)!.correctOptionId).toBe(Q_CULPRIT.correctOptionId);
    expect(v.questions.every((q) => q.result === "correct")).toBe(true);
    fail(s, "a", { type: "note", text: "trop tard" });
    expect(g.awaiting!(s)).toEqual([]);
  });

  it("wrong final answers are kept and reduce the score", () => {
    let s = toChapter2();
    s = both(s, Q_CULPRIT.id, Q_CULPRIT.correctOptionId);
    s = both(s, Q_MOTIVE.id, "m-debt");
    fail(s, "a", { type: "answer", questionId: Q_MOTIVE.id, optionId: Q_MOTIVE.correctOptionId });
    s = both(s, Q_EVIDENCE.id, Q_EVIDENCE.correctOptionId);
    let o = g.getOutcome(s)!;
    expect(o.success).toBe(true); // culprit + 2/3
    expect(o.scores.a).toBe(DA_START_SCORE - DA_WRONG_FINAL_COST);
    expect(g.getView(s, "b").questions.find((q) => q.id === Q_MOTIVE.id)!.result).toBe("wrong");

    let t = toChapter2();
    t = both(t, Q_CULPRIT.id, "c-solene");
    t = both(t, Q_MOTIVE.id, Q_MOTIVE.correctOptionId);
    t = both(t, Q_EVIDENCE.id, Q_EVIDENCE.correctOptionId);
    o = g.getOutcome(t)!;
    expect(o.success).toBe(false); // wrong culprit
    expect(o.scores.b).toBe(DA_START_SCORE - DA_WRONG_FINAL_COST);
    expect(o.stats.correctFinal).toBe(2);
  });

  it("score never goes below 0", () => {
    let s = setup();
    for (let i = 0; i < 3; i++) s = act(s, "a", { type: "hint", questionId: INTER.id });
    for (const opt of WRONG_INTER) s = both(s, INTER.id, opt);
    for (const q of C.finals) for (let i = 0; i < 3; i++) s = act(s, "b", { type: "hint", questionId: q.id });
    for (const q of C.finals) s = both(s, q.id, q.options.find((o) => o.id !== q.correctOptionId)!.id);
    const o = g.getOutcome(s)!;
    expect(o.scores).toEqual({ a: 0, b: 0 });
    expect(o.success).toBe(false);
  });

  it("awaiting lists players who have not proposed on open questions", () => {
    let s = setup();
    expect(g.awaiting!(s).sort()).toEqual(["a", "b"]);
    s = act(s, "a", { type: "answer", questionId: INTER.id, optionId: WRONG_INTER[0] });
    expect(g.awaiting!(s)).toEqual(["b"]);
    s = toChapter2(setup());
    expect(g.awaiting!(s).sort()).toEqual(["a", "b"]);
    for (const q of C.finals) s = act(s, "a", { type: "answer", questionId: q.id, optionId: q.correctOptionId });
    expect(g.awaiting!(s)).toEqual(["b"]);
  });

  it("forfeit ends the case without success", () => {
    const s = g.forfeit(setup(), "b", { now: 5 });
    expect(s.finished).toBe(true);
    const o = g.getOutcome(s)!;
    expect(o.success).toBe(false);
    expect(o.forfeitedBy).toBe("b");
    expect(o.relation).toBe("coop");
    expect(g.awaiting!(s)).toEqual([]);
  });

  it("rejects invalid actions", () => {
    const s = setup();
    fail(s, "x", { type: "note", text: "intrus" });
    fail(s, "a", { type: "answer", questionId: "nope", optionId: "x" });
    fail(s, "a", { type: "answer", questionId: INTER.id, optionId: "nope" });
    expect(g.actionSchema.safeParse({ type: "teleport" }).success).toBe(false);
  });

  it("content sanity", () => {
    const ids = C.documents.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const role of ["field", "analyst"] as const)
      for (const ch of [1, 2] as const) {
        const n = C.documents.filter((d) => d.role === role && d.chapter === ch).length;
        expect(n).toBeGreaterThanOrEqual(4);
      }
    expect(INTER.options.length).toBe(4);
    expect(C.finals.length).toBe(3);
    const qids = [INTER, ...C.finals].map((q) => q.id);
    expect(new Set(qids).size).toBe(qids.length);
    for (const q of [INTER, ...C.finals]) {
      expect(q.options.some((o) => o.id === q.correctOptionId)).toBe(true);
      expect(new Set(q.options.map((o) => o.id)).size).toBe(q.options.length);
      expect(q.hints.length).toBe(3);
      if (q.stage === "final") expect(q.options.length).toBeGreaterThanOrEqual(4);
    }
    for (const d of C.documents) expect(d.body.length).toBeGreaterThan(200);
    expect(C.epilogue.length).toBeGreaterThan(200);
  });

  it("is deterministic", () => {
    const play = () => {
      let s = setup();
      s = act(s, "a", { type: "note", text: "hello" });
      s = toChapter2(s);
      return g.getView(s, "a");
    };
    expect(play()).toEqual(play());
  });
});
