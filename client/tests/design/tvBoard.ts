// The tournament TV board (/tournament/<id>/display) is read from across the
// room, so its text is measured as drawn: the CSS font size times every zoom
// and transform scale above it (FitToScreen scales the whole board). Runs in
// the page (page.evaluate), so it stays self-contained.

export type TextSizes = {
  /** FitToScreen's scale. */
  scale: number;
  /** Smallest rendered size, in px, of each kind of text, and how many there are. */
  names: { min: number; count: number };
  roundLabels: { min: number; count: number };
  tableHeaders: { min: number; count: number };
};

export function renderedTextSizes(): TextSizes {
  const scaleAbove = (el: Element) => {
    let scale = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const transform = getComputedStyle(node).transform;
      if (transform && transform !== "none") scale *= new DOMMatrix(transform).a;
    }
    return scale;
  };
  // currentCSSZoom: the zoom of the element and its ancestors (CSS zoom, standardized in Chrome 128).
  const rendered = (el: Element) =>
    parseFloat(getComputedStyle(el).fontSize) * ((el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1) * scaleAbove(el);
  const summary = (els: Element[]) => ({
    min: els.length ? Math.round(Math.min(...els.map(rendered)) * 10) / 10 : 0,
    count: els.length,
  });
  const main = document.querySelector("main")!;
  // A player's name carries its full text as a tooltip (it may be truncated); the abbreviations' tooltips spell out something else.
  const names = [...main.querySelectorAll("[title]")].filter((el) => el.textContent?.trim() === el.getAttribute("title"));
  const roundLabels = [...main.querySelectorAll("[data-testid=bracket] h3, [data-testid=third-place] h3")];
  const tableHeaders = [...main.querySelectorAll("thead th")];
  const fit = [...main.querySelectorAll<HTMLElement>("*")].find((el) => getComputedStyle(el).transform !== "none");
  return {
    scale: fit ? Math.round(new DOMMatrix(getComputedStyle(fit).transform).a * 1000) / 1000 : 1,
    names: summary(names),
    roundLabels: summary(roundLabels),
    tableHeaders: summary(tableHeaders),
  };
}
