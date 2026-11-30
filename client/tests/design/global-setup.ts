// Starts one app per selected dataset (tests/design/apps.ts) for the layout
// checks and design shots; the returned function stops them after the run.
import { selectedDatasets, startApps } from "./apps";

export default async function globalSetup() {
  return startApps(selectedDatasets());
}
