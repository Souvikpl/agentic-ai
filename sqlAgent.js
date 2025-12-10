// sqlAgent.js
export async function runSqlAgent(query, db, sqlTool) {
  console.log(`🚀 Running SQL Agent for query: "${query}"`);
  const result = await sqlTool.func(query);
  return result;
}