// agents.js
import { runSqlAgent } from "./sqlAgent.js";

export async function agent1(userQuery1, db, sqlTool) {
  return await runSqlAgent(userQuery1, db, sqlTool);
}

export async function agent2(userQuery2, db, sqlTool) {
  return await runSqlAgent(userQuery2, db, sqlTool);
}