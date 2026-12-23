import type { App } from "./app";
import type { Tutorial, Director } from "../learn/tutorials";
import { h, mount } from "../core/util/dom";
import { icon } from "./widgets";
import { icons } from "./icons";

/** The card right under the stage. It hosts either a guided tutorial or the quiz, never both. */
export function createCoach(app: App, director: Director) {
  const el = h("section", { class: "coach hidden", "aria-label": "Coach" });
  let tut: { t: Tutorial; step: number } | null = null;
  let onExit: (() => void) | null = null;

  /* ----- tutorials ----- */
  // these stay put between steps, so a keyboard user's focus does not get lost on every Next
  const back = h("button", { class: "btn", onclick: () => go(-1) }, "Back");
  const next = h("button", { class: "btn primary", onclick: () => go(1) }, "Next");
  const tutTitle = h("span", { class: "coach-title" });
  const tutStep = h("span", { class: "coach-side" });
  const tutText = h("p", { class: "coach-text", "aria-live": "polite" });
  const tutCard = [
    h("div", { class: "coach-head" }, tutTitle, tutStep, h("button", { class: "coach-x", "aria-label": "Exit tutorial", onclick: () => exit() }, icon(icons.cross))),
    tutText,
    h("div", { class: "coach-nav tut-nav" }, back, next),
  ];

  function start(t: Tutorial, whenDone: () => void): void {
    tut = { t, step: 0 };
    onExit = whenDone;
    mount(el, ...tutCard);
    el.classList.remove("hidden");
    showStep();
    next.focus({ preventScroll: true });
  }
  function showStep(): void {
    if (!tut) return;
    const { t, step } = tut;
    tutTitle.textContent = t.title;
    tutStep.textContent = `Step ${step + 1} / ${t.steps.length}`;
    tutText.textContent = t.steps[step].text;
    back.disabled = step === 0;
    next.textContent = step === t.steps.length - 1 ? "Finish" : "Next";
    t.steps[step].run?.(director);
  }
  function go(d: 1 | -1): void {
    if (!tut) return;
    if (tut.step + d >= tut.t.steps.length) return exit();
    tut.step = Math.max(0, tut.step + d);
    showStep();
  }
  function exit(): void {
    if (!tut) return;
    tut = null;
    el.classList.add("hidden");
    const done = onExit;
    onExit = null;
    done?.();
  }

  /* ----- quiz ----- */
  let shown: unknown = null;
  /** Redraw the quiz card if anything about it changed. Cheap enough to call every frame. */
  function update(): void {
    if (tut) return;
    const { quiz } = app;
    el.classList.toggle("hidden", !quiz.on);
    const hadFocus = el.contains(document.activeElement);
    const refocus = (to: HTMLElement | null): void => {
      // the button just pressed is about to disappear, so hand the keyboard to the next useful one
      if (hadFocus) (to ?? document.getElementById("playBtn"))?.focus({ preventScroll: true });
    };
    if (!quiz.on) {
      refocus(null);
      app.sort.showNext = false;
      shown = null;
      return;
    }
    const c = app.ctrl();
    quiz.sync(c);
    const q = quiz.current;
    const state = q ? (quiz.result ?? q) : `${c.info().id}|${c.isComplete()}|${quiz.asked}`;
    if (state === shown) return;
    shown = state;

    const { mode } = app.store.get();
    app.sort.showNext = q?.kind === "choice";
    if (mode === "sort") app.player.requestRender();
    else {
      const r = quiz.result;
      app.path.marks = { right: r && q?.kind === "cell" ? q.answer : null, wrong: r && !r.right ? r.pick : null };
      app.player.requestRender();
    }
    const score = quiz.asked ? `${quiz.right} of ${quiz.asked} right${quiz.streak > 2 ? ` · ${quiz.streak} in a row` : ""}` : "Quiz";
    const head = h(
      "div",
      { class: "coach-head" },
      h("span", { class: "coach-title" }, "What happens next?"),
      h("span", { class: "coach-side" }, score),
      h("button", { class: "coach-x", "aria-label": "End quiz", onclick: () => app.setQuiz(false) }, icon(icons.cross)),
    );
    const body: HTMLElement[] = [];
    if (!q) {
      const mute = mode === "sort" && !app.sort.canAsk;
      const text = mute
        ? `${c.info().name} never compares two values, so there is nothing to predict. Pick another algorithm.`
        : c.isComplete()
          ? `Run finished${quiz.asked ? `: ${quiz.right} of ${quiz.asked} right` : ""}. Play again or switch algorithm.`
          : "Press play. The run stops at a few decisions and asks you to make them.";
      body.push(h("p", { class: "coach-text" }, text));
    } else if (!quiz.result) {
      body.push(h("p", { class: "coach-text", role: "status" }, q.prompt));
      const show = h("button", { class: "btn", onclick: () => answered(() => quiz.reveal()) }, "Show me");
      if (q.kind === "choice") {
        body.push(
          h(
            "div",
            { class: "coach-nav" },
            show,
            ...q.options.map((o, i) => h("button", { class: "btn primary", onclick: () => answered(() => quiz.answerChoice(i as 0 | 1)) }, o)),
          ),
        );
      } else body.push(h("div", { class: "coach-nav" }, show));
    } else {
      const good = quiz.result.right;
      const choice = q.kind === "choice" ? `${q.options[q.answer]}. ` : "";
      body.push(
        h(
          "p",
          { class: `coach-text verdict ${good ? "good" : "bad"}`, role: "status" },
          icon(good ? icons.check : icons.cross),
          h("span", null, h("b", null, good ? "Right. " : quiz.result.gaveUp ? "The answer: " : "Not this time. "), quiz.result.gaveUp ? choice : "", q.because),
        ),
        h("div", { class: "coach-nav" }, h("button", { class: "btn primary", onclick: () => proceed() }, "Continue")),
      );
    }
    mount(el, head, ...body);
    refocus(q ? el.querySelector<HTMLElement>(".btn.primary, .btn") : null);
  }
  function answered(act: () => void): void {
    act();
    update();
  }
  function proceed(): void {
    app.quiz.proceed(app.ctrl());
    update();
    app.player.play();
  }

  return { el, start, exit, update, answered, proceed, inTutorial: () => tut !== null };
}
