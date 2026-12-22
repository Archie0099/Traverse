import type { Controller } from "../core/types";
import type { Store } from "../core/store";
import type { Player } from "../core/player";
import type { PathController } from "../controllers/path";
import type { SortController } from "../controllers/sort";
import type { Quiz } from "../learn/quiz";

export type Mode = "path" | "sort";
export type Tab = "setup" | "explain" | "compare";

export interface AppState {
  mode: Mode;
  instant: boolean;
  sound: boolean;
  theme: string;
  speed: number;
  tab: Tab;
}

/** What the UI pieces share. main.ts builds it; each piece only calls into it. */
export interface App {
  store: Store<AppState>;
  player: Player;
  path: PathController;
  sort: SortController;
  quiz: Quiz;
  ctrl(): Controller;
  /** The algorithm, race or array changed: rebuild the run and everything that describes it. */
  rerun(): void;
  /** The board changed under the user's hands: show the new result right away. */
  boardEdited(): void;
  showMode(m: Mode): void;
  setTab(t: Tab): void;
  setRace(on: boolean): void;
  setQuiz(on: boolean): void;
  setInstant(on: boolean): void;
  toast(text: string): void;
}
