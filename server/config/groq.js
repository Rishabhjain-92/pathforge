const Groq = require("groq-sdk");

let client;
module.exports = {
  get chat() {
    if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is required for AI features.");
    client ??= new Groq({ apiKey: process.env.GROQ_API_KEY });
    return client.chat;
  },
};
