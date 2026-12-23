import { vi } from "vitest";

/**
 * Boots the real app in jsdom with a fake clock and a hand-cranked animation loop,
 * so tests can drive it like a user and advance time exactly.
 */
export interface App {
  /** Run the animation loop for `ms` of fake time. */
  advance(ms: number): void;
  /** Change the size of the stage, as a window resize or a rotated phone would. */
  resize(w: number, h: number): void;
  $<T extends HTMLElement = HTMLElement>(sel: string): T;
  button(text: string, scope?: string): HTMLButtonElement;
  /** Click the way a mouse does (detail = 1, and the button takes focus first). */
  mouseClick(el: HTMLElement): void;
  key(key: string, init?: KeyboardEventInit): KeyboardEvent;
  pointer(type: string, x: number, y: number, init?: PointerEventInit): void;
  stats(): Record<string, string>;
  /** Timeline position: [cursor, total]. */
  timeline(): [number, number];
  /** The board or array as the share link describes it. */
  shared(): URLSearchParams;
  wallCount(): number;
}

/** Listeners the running app put on the page, so the next boot starts clean. */
let attached: (() => void)[] = [];
const listen = new Map<Window | Document, typeof window.addEventListener>([
  [window, window.addEventListener],
  [document, document.addEventListener as typeof window.addEventListener],
]);

/** Load the page. Calling it again is like closing the tab and opening it anew: storage stays, memory does not. */
export async function boot(hash = "", { size = { w: 640, h: 480 }, reducedMotion = false } = {}): Promise<App> {
  if (attached.length) window.dispatchEvent(new Event("pagehide"));
  for (const off of attached) off();
  attached = [];
  vi.resetModules();
  for (const [target, add] of listen) {
    target.addEventListener = ((type: string, fn: EventListener, opts?: boolean) => {
      add.call(target, type, fn, opts);
      attached.push(() => target.removeEventListener(type, fn, opts));
    }) as typeof target.addEventListener;
  }
  let now = 1000;
  let nextId = 1;
  let queue = new Map<number, FrameRequestCallback>();
  let onResize: (() => void) | null = null;
  const g = globalThis as unknown as Record<string, unknown>;

  let calls = 0;
  const ctx = new Proxy(
    {},
    {
      get: (_t, prop) => (calls++, prop === "measureText" ? () => ({ width: 0 }) : prop === "canvas" ? {} : () => ({ addColorStop() {} })),
      set: () => true,
    },
  );
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  HTMLCanvasElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, size.w, size.h);
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => size.w });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => size.h });
  g.matchMedia = (q: string) => ({ matches: reducedMotion && q === "(prefers-reduced-motion: reduce)", addEventListener() {}, removeEventListener() {} });
  g.ResizeObserver = class {
    constructor(cb: () => void) {
      onResize = cb;
    }
    observe() {}
    disconnect() {}
  };
  g.requestAnimationFrame = (cb: FrameRequestCallback) => {
    queue.set(nextId, cb);
    return nextId++;
  };
  g.cancelAnimationFrame = (id: number) => queue.delete(id);
  performance.now = () => now;
  if (!("PointerEvent" in globalThis)) {
    g.PointerEvent = class extends MouseEvent {
      pointerId: number;
      isPrimary: boolean;
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.isPrimary = init.isPrimary ?? true;
        this.pointerType = init.pointerType ?? "mouse";
      }
    };
  }

  history.replaceState(null, "", hash || location.pathname);
  document.body.innerHTML = '<div id="app" class="app"></div>';
  await import("../src/main");

  const advance = (ms: number): void => {
    const until = now + ms;
    while (now < until) {
      now += 16;
      const frame = queue;
      queue = new Map();
      for (const cb of frame.values()) cb(now);
    }
  };
  advance(50);

  const $ = <T extends HTMLElement>(sel: string): T => {
    const el = document.querySelector<T>(sel);
    if (!el) throw new Error(`no element matches ${sel}`);
    return el;
  };
  const shared = (): URLSearchParams => {
    $('button[aria-label^="Share"]').click();
    return new URLSearchParams(location.hash.slice(1));
  };
  return {
    advance,
    resize(w, h) {
      size.w = w;
      size.h = h;
      calls = 0;
      onResize?.();
      advance(16); // the observer's frame: the canvas must already be redrawn when it ends
      if (calls < 20) throw new Error("the stage was left blank after a resize");
      advance(50);
    },
    $,
    button(text, scope = "body") {
      const all = [...$(scope).querySelectorAll<HTMLButtonElement>("button")];
      const hit = all.find((b) => b.textContent?.trim() === text) ?? all.find((b) => b.textContent?.includes(text));
      if (!hit) throw new Error(`no button "${text}"`);
      return hit;
    },
    mouseClick(el) {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1 }));
      el.focus();
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    },
    key(key, init = {}) {
      const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
      (document.activeElement ?? document.body).dispatchEvent(e);
      return e;
    },
    pointer(type, x, y, init = {}) {
      const held = type === "pointerdown" || type === "pointermove";
      $("#gridCanvas").dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, buttons: held ? 1 : 0, clientX: x, clientY: y, ...init }),
      );
    },
    stats: () =>
      Object.fromEntries([...document.querySelectorAll(".chip")].map((c) => [c.querySelector(".k")!.textContent!, c.querySelector(".v")!.textContent!])),
    timeline() {
      const s = $<HTMLInputElement>('input[aria-label="Scrub timeline"]');
      return [+s.value, +s.max];
    },
    shared,
    wallCount() {
      const q = shared();
      const [r, c] = q.get("g")!.split(".").map(Number);
      const bytes = atob(q.get("b")!.replace(/-/g, "+").replace(/_/g, "/"));
      let n = 0;
      for (let i = 0; i < r * c; i++) if ((bytes.charCodeAt((i * 2) >> 3) >> ((i * 2) & 7)) & 1) n++;
      return n;
    },
  };
}
