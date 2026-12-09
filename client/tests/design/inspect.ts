// Runs inside the page (page.evaluate), so the function is self-contained: no
// imports, no outer helpers. Returns three things:
//   violations   measurable breakage, which fails the layout checks
//   advisories   what the designer should look at (owner thresholds, docs/design-principles.md)
//   metrics      the page's type, spacing, colour and icon inventory, for the design review

export type Finding = { check: string; selector: string; text: string; detail: string };
export type Count = { value: string; count: number; sample?: string };
export type Inspection = {
  viewport: { width: number; height: number; pageHeight: number };
  violations: Finding[];
  advisories: Finding[];
  /** Sizes are at a 16px root: the root font scales up on wide screens (globals.css), which would put every size off the grid. */
  metrics: { rootFontSize: number; type: Count[]; spacing: Count[]; colors: Count[]; backgrounds: Count[]; radii: Count[]; icons: Finding[] };
};

export function inspectPage({ touch }: { touch: boolean }): Inspection {
  const vw = document.documentElement.clientWidth;
  const violations: Finding[] = [];
  const advisories: Finding[] = [];
  const icons: Finding[] = [];

  const describe = (el: Element) => {
    const parts: string[] = [];
    for (let node: Element | null = el, depth = 0; node && node !== document.body && depth < 4; node = node.parentElement, depth++) {
      let part = node.tagName.toLowerCase();
      const slot = node.getAttribute("data-slot") ?? node.getAttribute("data-name");
      const stableId = node.id && !/^radix-|[:_]R/.test(node.id) ? node.id : "";
      if (stableId) part += `#${stableId}`;
      else if (slot) part += `[data-${node.hasAttribute("data-slot") ? "slot" : "name"}="${slot}"]`;
      else {
        const classes = [...node.classList].filter((c) => /^[\w-]+$/.test(c)).slice(0, 2);
        if (classes.length) part += `.${classes.join(".")}`;
      }
      parts.unshift(part);
      if (stableId) break;
    }
    return parts.join(" > ");
  };
  const textOf = (el: Element) =>
    (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 80);
  const add = (list: Finding[], check: string, el: Element, detail: string) =>
    list.push({ check, selector: describe(el), text: textOf(el), detail });

  const style = (el: Element) => getComputedStyle(el);
  const painted = (el: Element) => {
    const s = style(el);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    // sr-only: its 1px box grows past 1px on a scaled page (the tournament display), the clip doesn't.
    if (s.clipPath === "inset(50%)") return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const scrolls = (s: CSSStyleDeclaration) => s.overflowX === "auto" || s.overflowX === "scroll";
  const clips = (s: CSSStyleDeclaration) => s.overflowX === "hidden" || s.overflowX === "clip";
  const root = (el: Element | null) => !el || el === document.body || el === document.documentElement;
  /** Nearest ancestor that scrolls or clips horizontally (body and html count as none). */
  const container = (el: Element) => {
    for (let a = el.parentElement; !root(a); a = a!.parentElement) {
      const s = style(a!);
      if (scrolls(s) || clips(s)) return { el: a!, scrolls: scrolls(s) };
    }
    return null;
  };

  // An open dialog or menu is the only thing that should be checked: it covers the page on purpose.
  const scope =
    document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu][data-state=open]") ??
    document.body;
  const elements = [...scope.querySelectorAll("*")].filter(
    (el) => !el.closest("nextjs-portal, script, style, template, svg") && painted(el),
  );
  const ownText = (el: Element) =>
    [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) as Text[];
  const textEls = elements.filter((el) => ownText(el).length > 0);
  const CONTROLS = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=combobox], [role=checkbox], [role=switch], [role=menuitem], [role=option]";
  const controls = elements.filter((el) => el.matches(CONTROLS));

  // 1. Nothing sticks out past the viewport (WCAG 1.4.10 reflow), unless a scroll container holds it.
  const beyond = elements.filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 && r.left >= -1) return false;
    if (style(el).position === "fixed") return r.left < vw && r.right > 0;
    return container(el) === null;
  });
  const outermost = (list: Element[]) => list.filter((el) => !list.includes(el.parentElement!));
  for (const el of outermost(beyond).slice(0, 5)) {
    const r = el.getBoundingClientRect();
    add(violations, "beyond-viewport", el, `spans ${Math.round(r.left)}–${Math.round(r.right)}px in a ${vw}px viewport`);
  }
  const pageWidth = document.documentElement.scrollWidth;
  if (pageWidth > vw + 1) {
    // Name the widest things that stick out, even inside a scroll container that grew instead of scrolling.
    const wide = outermost(elements.filter((el) => el.getBoundingClientRect().right > vw + 1))
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)
      .slice(0, 3)
      .map((el) => `${describe(el)} "${textOf(el).slice(0, 40)}" to ${Math.round(el.getBoundingClientRect().right)}px`);
    violations.push({ check: "horizontal-scroll", selector: "html", text: "", detail: `page is ${pageWidth}px wide in a ${vw}px viewport; widest: ${wide.join("; ") || "none found"}` });
  }

  // 2. Text is never cut off without an ellipsis. An ellipsis or line clamp is a choice: advisory.
  for (const el of textEls) {
    const s = style(el);
    const ellipsis = (node: Element) => style(node).textOverflow === "ellipsis";
    if (clips(s) && el.scrollWidth > el.clientWidth + 1) {
      add(ellipsis(el) ? advisories : violations, ellipsis(el) ? "truncated" : "clipped-text", el, `${el.scrollWidth}px of text in ${el.clientWidth}px`);
      continue;
    }
    if ((s.overflowY === "hidden" || s.overflowY === "clip") && el.scrollHeight > el.clientHeight + 2) {
      const clamped = s.webkitLineClamp && s.webkitLineClamp !== "none";
      add(clamped ? advisories : violations, clamped ? "truncated" : "clipped-text", el, `${el.scrollHeight}px tall text in ${el.clientHeight}px`);
      continue;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    const t = range.getBoundingClientRect();
    // Only the element's own text: a child's sr-only text lays out at full width inside its 1px box.
    const own = el.getBoundingClientRect();
    const spans = ownText(el).flatMap((node) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      return [...r.getClientRects()];
    });
    const left = Math.min(...spans.map((r) => r.left));
    const right = Math.max(...spans.map((r) => r.right));
    if (s.overflowX === "visible" && (right > own.right + 2 || left < own.left - 2)) {
      add(violations, "text-spill", el, `text spans ${Math.round(left)}–${Math.round(right)}px, its box ${Math.round(own.left)}–${Math.round(own.right)}px (long word? add break-words or truncate)`);
      continue;
    }
    const c = container(el);
    if (!c || c.scrolls) continue;
    const box = c.el.getBoundingClientRect();
    if (t.right > box.right + 1 || t.left < box.left - 1) {
      const cut = ellipsis(el) || ellipsis(c.el);
      add(cut ? advisories : violations, cut ? "truncated" : "clipped-text", el, `text spans ${Math.round(t.left)}–${Math.round(t.right)}px, clipped at ${Math.round(box.left)}–${Math.round(box.right)}px`);
    }
  }

  // 3. Text and controls never overlap each other (nested elements don't count).
  type Box = { left: number; right: number; top: number; bottom: number };
  type Item = { owner: Element; r: Box };
  /** A rect cut down to what its clipping ancestors (and the element itself) let through. */
  const visibleBox = (el: Element, r: Box): Box | null => {
    let box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    for (let a: Element | null = el; !root(a); a = a!.parentElement) {
      const s = style(a!);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const c = a!.getBoundingClientRect();
      box = { left: Math.max(box.left, c.left), right: Math.min(box.right, c.right), top: Math.max(box.top, c.top), bottom: Math.min(box.bottom, c.bottom) };
    }
    return box.right - box.left > 1 && box.bottom - box.top > 1 ? box : null;
  };
  const items: Item[] = [];
  for (const el of textEls)
    for (const node of ownText(el)) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        const box = visibleBox(el, r);
        if (box) items.push({ owner: el, r: box });
      }
    }
  for (const el of controls) {
    const box = visibleBox(el, el.getBoundingClientRect());
    if (box) items.push({ owner: el, r: box });
  }
  /** An icon button placed on a field on purpose (clear ×, show password): absolute, same wrapper. */
  const adorns = (a: Item, b: Item) => {
    const control = a.owner.closest(CONTROLS) as HTMLElement | null;
    if (!control || style(control).position !== "absolute") return false;
    return Boolean(control.offsetParent?.contains(b.owner) && b.owner.matches("input, textarea, select, [role=combobox]"));
  };
  /** The fixed or sticky element an element rides with (the header, the tab bar, a dialog), or null. */
  const pinnedBy = (el: Element) => {
    for (let a: Element | null = el; !root(a); a = a!.parentElement) {
      const p = style(a!).position;
      if (p === "fixed" || p === "sticky") return a;
    }
    return null;
  };
  // Content scrolls under a pinned bar on purpose. It only covers content for
  // good at its own end of the page: a top bar at the top, a bottom bar
  // (the tab bar) at the bottom. layout.spec.ts checks both ends.
  const scrollEnd = { top: window.scrollY <= 0, bottom: window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1 };
  const coversForGood = (a: Item, b: Item) => {
    const [pa, pb] = [pinnedBy(a.owner), pinnedBy(b.owner)];
    if (pa === pb || (pa && pb)) return true;
    const r = (pa ?? pb)!.getBoundingClientRect();
    return (r.top + r.bottom) / 2 < window.innerHeight / 2 ? scrollEnd.top : scrollEnd.bottom;
  };
  items.sort((a, b) => a.r.top - b.r.top);
  const reported = new Set<string>();
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length && items[j].r.top < items[i].r.bottom - 2; j++) {
      const [a, b] = [items[i], items[j]];
      if (a.owner === b.owner || a.owner.contains(b.owner) || b.owner.contains(a.owner)) continue;
      if (adorns(a, b) || adorns(b, a) || !coversForGood(a, b)) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      const key = `${describe(a.owner)}|${describe(b.owner)}`;
      if (x > 2 && y > 2 && !reported.has(key)) {
        reported.add(key);
        add(violations, "overlap", a.owner, `overlaps ${describe(b.owner)} ("${textOf(b.owner)}") by ${Math.round(x)}×${Math.round(y)}px`);
      }
    }

  // Advisories: owner thresholds, the designer judges them.
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    const inline = style(el).display === "inline" && (el.parentElement?.textContent?.trim().length ?? 0) > (el.textContent?.trim().length ?? 0);
    if (touch && !inline && (r.width < 44 || r.height < 44))
      add(advisories, "small-target", el, `${Math.round(r.width)}×${Math.round(r.height)}px, owner minimum on touch is 44×44`);
  }
  for (const el of elements) {
    const s = style(el);
    if (scrolls(s) && el.scrollWidth > el.clientWidth + 1)
      add(advisories, "scrolls-sideways", el, `${el.scrollWidth}px of content in ${el.clientWidth}px; owner prefers dropping secondary columns on phones`);
  }
  const NUMBER = /^[+\-−]?\d[\d\s.,:%–-]*$/;
  for (const el of textEls) {
    const s = style(el);
    const text = ownText(el).map((n) => n.textContent!.trim()).join(" ");
    if (parseFloat(s.fontSize) < 12) add(advisories, "small-text", el, `${s.fontSize}`);
    if (NUMBER.test(text)) {
      // A monospace face (font-stats is DM Mono) has tabular digits already.
      if (!s.fontVariantNumeric.includes("tabular-nums") && !/mono/i.test(s.fontFamily)) add(advisories, "proportional-digits", el, "digits are not tabular-nums");
      if (/\d\.0+%?$/.test(text)) add(advisories, "needless-decimal", el, `"${text}"`);
      if (el.closest("td, [role=cell]") && (s.textAlign === "left" || s.textAlign === "start"))
        add(advisories, "numeric-alignment", el, "number in a table cell is left-aligned");
    }
    if (s.display === "block" && text.length > 120) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      if (lines > 1 && text.length / lines > 90) add(advisories, "long-lines", el, `about ${Math.round(text.length / lines)} characters per line`);
    }
  }
  if (vw >= 1600 && textEls.length) {
    const left = Math.min(...textEls.map((el) => el.getBoundingClientRect().left));
    const right = Math.max(...textEls.map((el) => el.getBoundingClientRect().right));
    if (right - left > 1320) add(advisories, "wide-content", document.body, `content spans ${Math.round(right - left)}px; owner wants it capped near 1200–1280px`);
  }

  // Metrics: the inventory a designer reads to spot an off-scale size, spacing or colour.
  const counts = (values: [string, string?][]) => {
    const map = new Map<string, Count>();
    for (const [value, sample] of values) {
      const entry = map.get(value) ?? { value, count: 0, sample };
      entry.count++;
      map.set(value, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 30);
  };
  const rootFontSize = parseFloat(style(document.documentElement).fontSize);
  /** "18.2502px" at an 18.25px root → "16px". */
  const at16 = (value: string) => value.replace(/[\d.]+px/g, (v) => `${Math.round((parseFloat(v) * 16 * 100) / rootFontSize) / 100}px`);
  const type = counts(
    textEls.map((el) => {
      const s = style(el);
      const first = s.fontFamily.split(",")[0].replace(/["']/g, "").trim();
      const family = /^(-apple-system|system-ui|BlinkMacSystemFont)$/.test(first) ? "system sans" : first;
      return [`${family} ${at16(s.fontSize)}/${at16(s.lineHeight)} w${s.fontWeight}${s.textTransform === "none" ? "" : ` ${s.textTransform}`}`, textOf(el).slice(0, 30)];
    }),
  );
  const spacing = counts(
    elements.flatMap((el) => {
      const s = style(el);
      return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft, s.marginTop, s.marginBottom, s.rowGap, s.columnGap]
        .filter((v) => v && v !== "0px" && v !== "normal" && v !== "auto")
        .map((v) => [at16(v)] as [string]);
    }),
  );
  const colors = counts(textEls.map((el) => [style(el).color, textOf(el).slice(0, 30)]));
  const backgrounds = counts(
    elements.map((el) => style(el).backgroundColor).filter((c) => c !== "rgba(0, 0, 0, 0)").map((c) => [c] as [string]),
  );
  const radii = counts(
    elements
      .map((el) => style(el).borderRadius)
      .filter((r) => r !== "0px")
      .map((r) => [parseFloat(r) > 9999 ? "full" : at16(r)] as [string]),
  );
  for (const svg of scope.querySelectorAll("svg")) {
    if (!painted(svg) || svg.parentElement?.closest("svg")) continue;
    const control = svg.closest(CONTROLS);
    const named = Boolean(svg.getAttribute("aria-label") || svg.querySelector("title") || (control && textOf(control)));
    const tooltip = Boolean(svg.closest("[title], [aria-describedby], [data-slot=tooltip-trigger]"));
    const label = textOf(svg.parentElement!).slice(0, 40);
    if (icons.length < 40) add(icons, "icon", svg, `${named ? "named" : "no accessible name"}, ${tooltip ? "tooltip" : "no tooltip"}, next to "${label}"`);
  }

  return {
    viewport: { width: vw, height: window.innerHeight, pageHeight: document.documentElement.scrollHeight },
    violations,
    advisories,
    metrics: { rootFontSize, type, spacing, colors, backgrounds, radii, icons },
  };
}
