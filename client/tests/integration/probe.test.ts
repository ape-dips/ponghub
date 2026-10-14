import { it } from "vitest";
import { anonymous, login } from "./harness/api";
import { seedSeasons } from "./harness/seed";
it("probe", async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  const api = await login();
  await api.post("/backend/players", { name: "Pam" }); await api.post("/backend/players", { name: "Jim" });
  console.log(JSON.stringify((await api.post("/backend/matches", { playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 7] }))));
  console.log(JSON.stringify((await anonymous.get("/backend/players")).body));
  console.log(JSON.stringify((await anonymous.get("/backend/stats")).body));
  console.log(JSON.stringify((await api.post("/backend/tournaments", { name: "Cup", participantIds: [1, 2] }))).slice(0,1500));
});
