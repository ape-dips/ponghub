// Node preload (`node --import`) for the visual-regression server and seed:
// freezes Date at VISUAL_NOW and replaces Math.random with a seeded PRNG, so
// the seed data and every server-rendered date/countdown are identical on
// every run. Never loaded by the real app.
import { VISUAL_NOW } from "./clock.mjs";

const RealDate = Date;
class FrozenDate extends RealDate {
  constructor(...args) {
    super(...(args.length === 0 ? [VISUAL_NOW] : args));
  }
  static now() {
    return VISUAL_NOW;
  }
}
// Own copies of the statics: code that clones Date (Next does) copies only own props.
FrozenDate.UTC = RealDate.UTC;
FrozenDate.parse = RealDate.parse;
globalThis.Date = FrozenDate;

// mulberry32
let state = 0x5eed;
Math.random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
