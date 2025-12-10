// geminiWithSQL.js
import mysql from "mysql2/promise";
import * as readline from "readline";
import dotenv from "dotenv";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { DynamicTool } from "langchain/tools";
import { HumanMessage } from "@langchain/core/messages";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

dotenv.config();

// ---------------------------
// MySQL Connection
// ---------------------------
const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

// ---------------------------
// Helpers
// ---------------------------
function cosineSimilarityVec(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;

  let dot = 0,
    normA = 0,
    normB = 0;
  for (let i = 0; i < n; i++) {
    const ai = Number(a[i]) || 0;
    const bi = Number(b[i]) || 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function extractEmbedding(obj) {
  if (!obj) return [];
  if (Array.isArray(obj) && typeof obj[0] === "number") return obj;
  if (Array.isArray(obj.embedding)) return obj.embedding;
  if (obj?.data && Array.isArray(obj.data)) {
    const first = obj.data[0];
    if (first?.embedding) return first.embedding;
    if (Array.isArray(first) && typeof first[0] === "number") return first;
  }
  if (Array.isArray(obj.result) && typeof obj.result[0] === "number")
    return obj.result;
  return [];
}

// ---------------------------
// Fetch DB schema dynamically
// ---------------------------
async function getSchema() {
  const [rows] = await db.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = ?`,
    [process.env.DB_NAME]
  );

  const schema = {};
  rows.forEach((r) => {
    if (!schema[r.table_name]) schema[r.table_name] = [];
    schema[r.table_name].push(r.column_name);
  });

  return schema;
}

// ---------------------------
// Semantic cache + history
// ---------------------------
const sqlCache = []; // { query, sql, result, embedding }
const chatHistory = []; // conversation turns
const MAX_CACHE_SIZE = 50;
const SIMILARITY_THRESHOLD = 0.95;

const embeddings = new GoogleGenerativeAIEmbeddings({
  model: "text-embedding-004",
  apiKey: process.env.GOOGLE_API_KEY,
});

// ---------------------------
// SQL Tool (with context)
// ---------------------------
const sqlTool = new DynamicTool({
  name: "sql_tool",
  description:
    "Generates and executes SQL queries using Gemini API with retries, caching, and chat context.",
  func: async (nlQuery) => {
    // Add user query to history
    chatHistory.push({ role: "user", content: nlQuery });

    // Embedding for semantic cache
    let newEmbedding = [];
    try {
      const rawEmb = await embeddings.embedQuery(nlQuery);
      newEmbedding = extractEmbedding(rawEmb);
    } catch (err) {
      console.warn("Embedding failed:", err.message);
    }

    // Cache check
    for (const cached of sqlCache) {
      if (!cached.embedding?.length || !newEmbedding.length) continue;
      const sim = cosineSimilarityVec(newEmbedding, cached.embedding);
      if (sim >= SIMILARITY_THRESHOLD) {
        console.log(`✅ Using cached result (similarity ${sim.toFixed(2)})`);
        cached.result.forEach((r) => console.log(r));

        chatHistory.push({
          role: "assistant",
          content: JSON.stringify(cached.result, null, 2),
        });

        return cached.result; // ✅ return actual rows, not string
      }
    }

    // Build schema
    const schema = await getSchema();
    let schemaStr = "";
    for (const [table, cols] of Object.entries(schema)) {
      schemaStr += `TABLE ${table} (\n  ${cols.join(", ")}\n);\n\n`;
    }

    // Prepare context from last 4 turns
    const historyStr = chatHistory
      .slice(-4)
      .map((h) => `${h.role.toUpperCase()}: ${h.content}`)
      .join("\n");

    const llm = new ChatGoogleGenerativeAI({
      model: "gemini-2.5-flash", //"gemini-2.5-pro",
      apiKey: process.env.GOOGLE_API_KEY,
      temperature: 0,
    });

    /* const MAX_RETRIES = 3;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      console.log(`\n🔄 Attempt ${attempt}: Generating SQL for "${nlQuery}"`);

      try {
        const response = await llm.invoke([
          new HumanMessage({
            content: `
You are an expert MySQL assistant.
Use the schema below to generate a valid SQL query.
Respect conversation context if relevant.

Schema:
${schemaStr}

Conversation so far:
${historyStr}

Request: "${nlQuery}"

Return only SQL.
            `,
          }),
        ]);

        let sqlQueryRaw = response?.content ?? "";
        const match = sqlQueryRaw.match(/```sql([\s\S]*?)```/i);
        let sqlQuery = (match ? match[1] : sqlQueryRaw)
          .trim()
          .replace(/`/g, "");

        if (!sqlQuery) throw new Error("Empty SQL from model");

        console.log("\n🔄 Executing SQL:\n" + sqlQuery);
        const [rows] = await db.query(sqlQuery);

        // Save to cache + history
        sqlCache.push({
          query: nlQuery,
          sql: sqlQuery,
          result: rows,
          embedding: newEmbedding,
        });
        if (sqlCache.length > MAX_CACHE_SIZE) sqlCache.shift();

        chatHistory.push({
          role: "assistant",
          content: JSON.stringify(rows, null, 2),
        });

        if (!rows.length) console.log("✅ Executed. No results.");
        else {
          console.log("✅ Executed. Results:");
          rows.forEach((r) => console.log(r));
        }

        //return "SQL query executed.";
        return rows;
      } catch (err) {
        console.log(`⚠️ Error: ${err.message}`);
        if (attempt === MAX_RETRIES) return null;
        console.log("💡 Retrying...");
      }
    } */
    const MAX_RETRIES = 3;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      // ✅ use flash for first attempt, pro for retries
      const modelName = attempt === 1 ? "gemini-2.5-flash" : "gemini-2.5-pro";
      const llm = new ChatGoogleGenerativeAI({
        model: modelName,
        apiKey: process.env.GOOGLE_API_KEY,
        temperature: 0,
      });

      console.log(
        `\n🔄 Attempt ${attempt} (${modelName}): Generating SQL for "${nlQuery}"`
      );

      try {
        const response = await llm.invoke([
          new HumanMessage({
            content: `
You are an expert MySQL assistant.
Use the schema below to generate a valid SQL query.
Respect conversation context if relevant.

Schema:
${schemaStr}

Conversation so far:
${historyStr}

Request: "${nlQuery}"

Return only SQL.
            `,
          }),
        ]);

        let sqlQueryRaw = response?.content ?? "";
        const match = sqlQueryRaw.match(/```sql([\s\S]*?)```/i);
        let sqlQuery = (match ? match[1] : sqlQueryRaw)
          .trim()
          .replace(/`/g, "");

        if (!sqlQuery) throw new Error("Empty SQL from model");

        console.log("\n🔄 Executing SQL:\n" + sqlQuery);
        const [rows] = await db.query(sqlQuery);

        // Save to cache + history
        sqlCache.push({
          query: nlQuery,
          sql: sqlQuery,
          result: rows,
          embedding: newEmbedding,
        });
        if (sqlCache.length > MAX_CACHE_SIZE) sqlCache.shift();

        chatHistory.push({
          role: "assistant",
          content: JSON.stringify(rows, null, 2),
        });

        if (!rows.length) console.log("✅ Executed. No results.");
        else {
          console.log("✅ Executed. Results:");
          rows.forEach((r) => console.log(r));
        }

        return rows; // ✅ success
      } catch (err) {
        console.log(`⚠️ Error: ${err.message}`);
        if (attempt === MAX_RETRIES) return null;
        console.log("💡 Retrying with stronger model...");
      }
    }
  },
});

// ---------------------------
// CLI (run only when direct)
// ---------------------------
// ✅ FIX: only run CLI if file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(
    "🤖 Gemini SQL Agent (type 'exit' to quit, ':schema' to show schema, ':clearcache' to reset cache)"
  );

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  async function ask(question) {
    const q = question.trim();

    if (q.toLowerCase() === "exit") {
      console.log("👋 Bye!");
      await db.end();
      rl.close();
      process.exit(0);
    }

    if (q === ":clearcache") {
      sqlCache.length = 0;
      console.log("🗑️ Cache cleared.");
      rl.prompt();
      return;
    }

    if (q === ":schema") {
      const schema = await getSchema();
      console.log("📊 Database Schema:");
      for (const [table, cols] of Object.entries(schema)) {
        console.log(`\n📂 ${table}`);
        cols.forEach((c) => console.log(`   - ${c}`));
      }
      rl.prompt();
      return;
    }

    const result = await sqlTool.func(q);
    if (result === null) {
      // fallback to text answer
      const llm = new ChatGoogleGenerativeAI({
        model: "gemini-2.5-flash", //"gemini-2.5-pro",
        apiKey: process.env.GOOGLE_API_KEY,
        temperature: 0.4,
      });
      const answer = await llm.invoke([new HumanMessage({ content: q })]);
      console.log("\n" + (answer?.content ?? "No answer") + "\n");
      chatHistory.push({
        role: "assistant",
        content: answer?.content ?? "No answer",
      });
    }

    rl.prompt();
  }

  rl.setPrompt("You: ");
  rl.prompt();
  rl.on("line", ask);
}

// ✅ Export for orchestrator
export { sqlTool, db };