// agent3.js
import fs from "fs";
import path from "path";
import { parse } from "json2csv";

export async function agent3(results) {
  console.log("📥 Agent 3 received results");

  // Normalize results (handle both {rows:[]} and [])
  const agent1Rows = results[0]?.rows || results[0] || [];
  const agent2Rows = results[1]?.rows || results[1] || [];

  // Dynamically detect keys
  const agent1Keys = agent1Rows.length ? Object.keys(agent1Rows[0]) : [];
  const agent2Keys = agent2Rows.length ? Object.keys(agent2Rows[0]) : [];

  // Prepare merged rows
  const merged = [];
  const maxLen = Math.max(agent1Rows.length, agent2Rows.length);

  for (let i = 0; i < maxLen; i++) {
    const row = {};

    // Copy Agent1 fields
    if (agent1Rows[i]) {
      agent1Keys.forEach((k) => {
        row[`${k}`] = agent1Rows[i][k] ?? "";
      });
    } else {
      agent1Keys.forEach((k) => (row[`${k}`] = ""));
    }

    // Copy Agent2 fields
    if (agent2Rows[i]) {
      agent2Keys.forEach((k) => {
        row[`${k}`] = agent2Rows[i][k] ?? "";
      });
    } else {
      agent2Keys.forEach((k) => (row[`${k}`] = ""));
    }

    merged.push(row);
  }

  // --- Console Table Output ---
  console.log("\n📊 Combined Results Table:");
  console.table(merged);

  // Ensure exports folder exists
  const exportDir = path.resolve("exports");
  if (!fs.existsSync(exportDir)) {
    fs.mkdirSync(exportDir);
  }

  // Generate timestamped filename
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = path.join(exportDir, `results_${timestamp}.csv`);

  // --- Save CSV ---
  if (merged.length > 0) {
    const fields = Object.keys(merged[0]);
    const csv = parse(merged, { fields });
    fs.writeFileSync(filename, csv);
    console.log(`✅ Results written to ${filename}`);
  } else {
    console.log("⚠️ No results to save.");
  }
}
