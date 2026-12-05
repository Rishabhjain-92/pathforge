const { spawn } = require("node:child_process");

function dimensions(b) {
  if (
    b.length >= 24 &&
    b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    b.toString("ascii", 12, 16) === "IHDR"
  )
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.readUInt16BE(0) !== 0xffd8) return [];
  for (let i = 2; i + 9 < b.length && b[i] === 255;) {
    const marker = b[i + 1];
    if (marker === 255) {
      i++;
      continue;
    }
    const size = b.readUInt16BE(i + 2);
    if (size < 2 || i + 2 + size > b.length) break;
    if ([192, 193, 194].includes(marker)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + size;
  }
  return [];
}

let active = false;
async function transcribe(buffer) {
  const [w, h] = buffer.length > 24 ? dimensions(buffer) : [];
  if (!w || !h || w * h > 8000000)
    throw Object.assign(new Error("Choose a PNG or JPEG of up to 8 megapixels."), { status: 400 });
  if (active) throw Object.assign(new Error("Image reader is busy. Try again shortly."), { status: 429 });
  active = true;
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn("tesseract", ["stdin", "stdout", "-l", "eng+hin"], {
        stdio: ["pipe", "pipe", "ignore"],
        env: { ...process.env, OMP_THREAD_LIMIT: "1" },
      });
      let output = "";
      const timer = setTimeout(() => child.kill("SIGKILL"), 12000);
      child.once("error", () => {
        clearTimeout(timer);
        reject(
          Object.assign(new Error("Screenshot OCR requires Tesseract with English and Hindi data on the API server."), {
            status: 503,
          }),
        );
      });
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        if (output.length < 20000) output += chunk.toString();
      });
      child.stdin.on("error", () => {});
      child.once("close", (code) => {
        clearTimeout(timer);
        if (code !== 0 || !output.trim())
          reject(
            Object.assign(new Error("No readable text found. Paste the posting instead."), { status: 422 }),
          );
        else resolve(output.trim().slice(0, 16000));
      });
      child.stdin.end(buffer);
    });
  } finally {
    active = false;
  }
}
module.exports = { transcribe };
