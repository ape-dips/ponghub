import path from "node:path";

/** Where design shots go: client/design-shots/<label>/ (gitignored). Label: DESIGN_LABEL, default "current". */
export const shotsRoot = () => path.resolve(__dirname, "..", "..", "design-shots");
export const shotsDir = (label = process.env.DESIGN_LABEL || "current") => path.join(shotsRoot(), label);
