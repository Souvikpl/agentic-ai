/* // orchestrator.js
import readline from "readline";
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import { sqlTool } from "./geminiWithSQL.js";
import { agent1, agent2 } from "./agents.js";
import { agent3 } from "./agent3.js";

dotenv.config();

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function orchestrate() {
  console.log("🤖 Multi-Agent SQL System");
  console.log("Enter two queries (Agent 1 & Agent 2). Type 'exit' to quit.\n");

  async function loop() {
    const q1 = await ask("📝 Enter query for Agent 1: ");
    if (q1.toLowerCase() === "exit") {
      console.log("👋 Exiting... Goodbye!");
      rl.close();
      await db.end();
      process.exit(0);
    }

    const q2 = await ask("📝 Enter query for Agent 2: ");
    if (q2.toLowerCase() === "exit") {
      console.log("👋 Exiting... Goodbye!");
      rl.close();
      await db.end();
      process.exit(0);
    }

    try {
      // Run Agent 1 + Agent 2 simultaneously
      const [result1, result2] = await Promise.all([
        agent1(q1, db, sqlTool),
        agent2(q2, db, sqlTool),
      ]);

      // Send to Agent 3 (CSV writer)
      await agent3([result1, result2]);

      console.log("🎉 All agents finished!\n");
    } catch (err) {
      console.error("❌ Error during orchestration:", err);
    }

    // Keep CLI alive
    loop();
  }

  loop();
}

orchestrate(); */

// orchestrator.js
import readline from "readline";
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import fs from "fs";
import { sqlTool } from "./geminiWithSQL.js";
import { agent1, agent2 } from "./agents.js";
import { agent3 } from "./agent3.js";

dotenv.config();

// ---------------------------
// Logger (console + file, like pm2 logs)
// ---------------------------
const logFile = fs.createWriteStream("agent.log", { flags: "a" });

function log(...args) {
  const message = args.join(" ");
  const timestamp = new Date().toISOString();
  const fullMsg = `[${timestamp}] ${message}\n`;

  // Console
  process.stdout.write(fullMsg);

  // File
  logFile.write(fullMsg);
}

// ---------------------------
// DB Connection
// ---------------------------
const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

// ---------------------------
// CLI Setup
// ---------------------------
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

// ---------------------------
// Orchestration Loop
// ---------------------------
async function orchestrate() {
  log("🤖 Multi-Agent SQL System started");
  console.log("Enter two queries (Agent 1 & Agent 2). Type 'exit' to quit.\n");

  async function loop() {
    const q1 = await ask("📝 Enter query for Agent 1: ");
    if (q1.toLowerCase() === "exit") {
      log("👋 Exiting... Goodbye!");
      rl.close();
      await db.end();
      process.exit(0);
    }

    const q2 = await ask("📝 Enter query for Agent 2: ");
    if (q2.toLowerCase() === "exit") {
      log("👋 Exiting... Goodbye!");
      rl.close();
      await db.end();
      process.exit(0);
    }

    try {
      log(`🚀 Running Agent 1 with query: "${q1}"`);
      log(`🚀 Running Agent 2 with query: "${q2}"`);

      // Run Agent 1 + Agent 2 simultaneously
      const [result1, result2] = await Promise.all([
        agent1(q1, db, sqlTool),
        agent2(q2, db, sqlTool),
      ]);

      log("📥 Agent 1 result:", JSON.stringify(result1));
      log("📥 Agent 2 result:", JSON.stringify(result2));

      // Send to Agent 3 (CSV writer)
      await agent3([result1, result2]);

      log("🎉 All agents finished!");
    } catch (err) {
      log("❌ Error during orchestration:", err.message);
    }

    // Keep CLI alive
    loop();
  }

  loop();
}

orchestrate();