/**
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { test, expect, type Page } from "@playwright/test";

function tick(page: Page) {
  return page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

test.beforeEach(async ({ page }) => {
  await page.goto("http://localhost:7357/tests/test-page.html");

  // Force register the mock
  await page.evaluate(() => {
    (window as any).register({ forced: true });
  });
});

test.describe("View Transitions Mock Basics", () => {
  test("It should create a ViewTransition when calling document.startViewTransition", async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      const updateCallback = () => {};
      const t = document.startViewTransition(updateCallback);
      return t instanceof ViewTransition;
    });

    expect(result).toBe(true);
  });

  test("It should execute the DOM update callback", async ({ page }) => {
    let callbackCalled = false;
    await page.exposeFunction("onCallback", () => {
      callbackCalled = true;
    });

    await page.evaluate(async () => {
      const updateCallback = () => (window as any).onCallback();
      document.startViewTransition(updateCallback);
    });

    // We need to wait for the next tick in the browser
    await tick(page);

    expect(callbackCalled).toBe(true);
  });

  test("It should set/unset document.activeViewTransition", async ({
    page,
  }) => {
    // No VT started yet
    // ~> document.activeViewTransition should NOT be set
    const initialState = await page.evaluate(
      () => document.activeViewTransition,
    );
    expect(initialState).toBeNull();

    // Start a VT
    // ~> document.activeViewTransition should be set
    const viewTransitionStarted = await page.evaluate(async () => {
      const updateCallback = () => {};
      const t = document.startViewTransition(updateCallback);
      return t === document.activeViewTransition;
    });
    expect(viewTransitionStarted).toBe(true);

    // VT has finished
    // ~> document.activeViewTransition should NOT be set
    const viewTransitionFinished = await page.evaluate(async () => {
      if (document.activeViewTransition) {
        await (document.activeViewTransition as ViewTransition).finished;
      }
      return document.activeViewTransition;
    });
    expect(viewTransitionFinished).toBeNull();

    // Start and await the VT to be finished
    // ~> document.activeViewTransition should NOT be set
    const startAndAwaitFinished = await page.evaluate(async () => {
      const updateCallback = () => {};
      const t = document.startViewTransition(updateCallback);
      await t.finished;
      return document.activeViewTransition;
    });
    expect(startAndAwaitFinished).toBeNull();
  });

  test("It should skip the transition when skipTransition() is called", async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      const transition = document.startViewTransition(() => {});
      transition.skipTransition();

      let readyRejected = false;
      try {
        await transition.ready;
      } catch (e) {
        readyRejected = e instanceof DOMException;
      }

      await transition.finished;

      return { readyRejected };
    });

    expect(result.readyRejected).toBe(true);
  });

  test("It should resolve finished with ViewTransitionResult indicating skipped state", async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      const tNormal = document.startViewTransition(() => {});
      const normalResult = await tNormal.finished;

      const tSkippedBeforeReady = document.startViewTransition(() => {});
      tSkippedBeforeReady.skipTransition();
      await tSkippedBeforeReady.ready.catch(() => {});
      const skippedBeforeReadyResult = await tSkippedBeforeReady.finished;

      const tSkippedAfterReady = document.startViewTransition(() => {});
      await tSkippedAfterReady.ready;
      tSkippedAfterReady.skipTransition();
      const skippedAfterReadyResult = await tSkippedAfterReady.finished;

      const tRejected = document.startViewTransition(() => {
        throw new Error("boom");
      });
      let rejectedMessage: string | null = null;
      await tRejected.ready.catch(() => {});
      try {
        await tRejected.finished;
      } catch (e: any) {
        rejectedMessage = e.message;
      }

      return {
        normalResult,
        skippedBeforeReadyResult,
        skippedAfterReadyResult,
        rejectedMessage,
      };
    });

    expect(result.normalResult).toEqual({ skipped: false });
    expect(result.skippedBeforeReadyResult).toEqual({ skipped: true });
    expect(result.skippedAfterReadyResult).toEqual({ skipped: true });
    expect(result.rejectedMessage).toBe("boom");
  });

  test("It should resolve finished in its own task via pending-done phase and handle skipTransition during pending-done", async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      // 1. Verify finished is not resolved synchronously during the animation frame,
      //    and instead resolves in a subsequent task.
      const events: string[] = [];
      const t1 = document.startViewTransition(() => {});
      t1.finished.then((res) => {
        events.push(`finished:${res.skipped}`);
      });

      await t1.ready;

      let activeDuringRaf = false;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          // Mock's rAF ran first and moved t1 to "pending-done" + queued a task
          activeDuringRaf = document.activeViewTransition === t1;
          events.push("raf");
          queueMicrotask(() => {
            events.push("raf-microtask");
            resolve();
          });
        });
      });

      const res1 = await t1.finished;

      // 2. Calling skipTransition() while in "pending-done" skips cleanly with { skipped: true }
      const t2 = document.startViewTransition(() => {});
      await t2.ready;

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          t2.skipTransition();
          resolve();
        });
      });

      const res2 = await t2.finished;

      return {
        activeDuringRaf,
        events,
        res1,
        res2,
        finalActive: document.activeViewTransition,
      };
    });

    expect(result.activeDuringRaf).toBe(true);
    expect(result.events).toEqual(["raf", "raf-microtask", "finished:false"]);
    expect(result.res1).toEqual({ skipped: false });
    expect(result.res2).toEqual({ skipped: true });
    expect(result.finalActive).toBeNull();
  });
});
