import { test, expect } from "./support/fixtures";

// A toast never covers the header's buttons or the phone tab bar (#441). It sits
// at the bottom centre: above the tab bar below lg, near the bottom edge from lg.
// Toasts last 2s and a loaded machine can stall for longer, so the measuring
// happens inside the page, in the frame where the toast has finished sliding in.

const secret = () => process.env.PONGHUB_SHARED_SECRET!;

const SIZES = [
  { name: "phone", size: { width: 390, height: 844 }, tabBar: true },
  { name: "tablet", size: { width: 768, height: 1024 }, tabBar: true },
  { name: "laptop", size: { width: 1280, height: 800 }, tabBar: false },
];

type Measure = { toast: DOMRect; covered: string[]; tabBarTop: number | null };

for (const { name, size, tabBar } of SIZES) {
  test(`on a ${name} a toast covers no header button${tabBar ? " and no tab" : ""}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click();
    const dialog = page.getByRole("dialog", { name: "Enter access code" });
    await dialog.getByLabel("Access code").fill(secret());
    // Start watching before the click: the toast is gone 2s after it shows.
    const measured = page.waitForFunction(
      () =>
        new Promise<Measure | false>((resolve) => {
          const look = () => {
            const toast = document.querySelector<HTMLElement>("[data-sonner-toast][data-mounted=true]:not([data-removed=true])");
            if (!toast?.textContent?.includes("Signed in")) return void requestAnimationFrame(look);
            // The slide-in is a CSS transition (0.4s): measure once it has finished.
            const at = toast.getBoundingClientRect();
            if (toast.getAnimations().length > 0) return void requestAnimationFrame(look);
            setTimeout(() => {
              const now = toast.getBoundingClientRect();
              if (now.top !== at.top) return void requestAnimationFrame(look);
              const bar = document.querySelector("[data-tab-bar]");
              const covered = [...document.querySelectorAll("header a, header button, [data-tab-bar] a, [data-tab-bar] button")]
                .filter((el) => {
                  const r = el.getBoundingClientRect();
                  return r.width > 0 && r.left < now.right && now.left < r.right && r.top < now.bottom && now.top < r.bottom;
                })
                .map((el) => el.getAttribute("aria-label") ?? el.textContent ?? el.tagName);
              resolve({ toast: now.toJSON(), covered, tabBarTop: bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : null });
            }, 100);
          };
          look();
        }),
      undefined,
      { polling: "raf", timeout: 20_000 },
    );
    await dialog.getByRole("button", { name: "Sign in" }).click();
    const { toast, covered, tabBarTop } = (await (await measured).jsonValue()) as Measure;

    expect(covered).toEqual([]);
    expect(toast.left).toBeGreaterThanOrEqual(0);
    expect(toast.right).toBeLessThanOrEqual(size.width);
    expect(toast.bottom).toBeLessThanOrEqual(size.height);
    if (tabBar) expect(toast.bottom).toBeLessThanOrEqual(tabBarTop!);
    else expect(tabBarTop).toBeNull();
  });
}
