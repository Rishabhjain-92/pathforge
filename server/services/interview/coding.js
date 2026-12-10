const { setTimeout: delay } = require("node:timers/promises");
const { requireThat } = require("../forgeai/errors");
const { levels } = require("./plan");

// Every problem uses JSON stdin and one JSON value on stdout. Hidden cases stay on the server.
const problems = [
  [
    "distinct",
    "Arrays",
    0,
    "Count the distinct integers in an array.",
    "[1,2,1]",
    "2",
    [
      ["[]", "0"],
      ["[-1,-1,0]", "2"],
    ],
  ],
  [
    "palindrome",
    "Strings",
    0,
    "Return whether the given lowercase ASCII string reads the same backwards.",
    '"level"',
    "true",
    [
      ['""', "true"],
      ['"forge"', "false"],
    ],
  ],
  [
    "first-single",
    "Hash maps",
    0,
    "Return the first integer occurring exactly once, or null if none exists.",
    "[1,1,2,3]",
    "2",
    [
      ["[]", "null"],
      ["[0,1,0,1]", "null"],
      ["[-1,2,2]", "-1"],
    ],
  ],
  [
    "runs",
    "Strings",
    0,
    "Return the length of the longest contiguous run of identical characters in the ASCII string.",
    '"aabbbaa"',
    "3",
    [
      ['""', "0"],
      ['"ababa"', "1"],
    ],
  ],
  [
    "window",
    "Sliding window",
    1,
    "Given [array,k], return the greatest sum of a contiguous window of k integers. Assume 1 ≤ k ≤ array length.",
    "[[2,-1,4,0],2]",
    "4",
    [
      ["[[-3,-2],1]", "-2"],
      ["[[3,2,1],3]", "6"],
    ],
  ],
  [
    "brackets",
    "Stacks",
    1,
    "Check whether a string containing only (), [] and {} is correctly nested.",
    '"([])"',
    "true",
    [
      ['"([)]"', "false"],
      ['"("', "false"],
      ['""', "true"],
    ],
  ],
  [
    "merge",
    "Intervals",
    1,
    "Return the number of disjoint intervals after merging overlapping closed integer intervals (touching endpoints overlap).",
    "[[3,6],[1,3],[9,10]]",
    "2",
    [
      ["[]", "0"],
      ["[[2,2],[1,5],[5,8]]", "1"],
    ],
  ],
  [
    "mincoins",
    "Dynamic programming",
    1,
    "Given [positive coin denominations,amount], return the fewest coins summing to the nonnegative amount with unlimited copies, or -1.",
    "[[1,3,4],6]",
    "2",
    [
      ["[[2],3]", "-1"],
      ["[[2,3],0]", "0"],
    ],
  ],
  [
    "subarrays",
    "Prefix sums",
    2,
    "Given [integer array,target], count nonempty contiguous subarrays whose sum equals target.",
    "[[1,1,1],2]",
    "2",
    [
      ["[[0,0,0],0]", "6"],
      ["[[-1,1,2,-2],0]", "3"],
    ],
  ],
  [
    "chain",
    "Dynamic programming",
    2,
    "Return the length of the longest strictly increasing subsequence in an integer array.",
    "[3,1,2,5,4]",
    "3",
    [
      ["[]", "0"],
      ["[2,2,2]", "1"],
      ["[4,1,3,2,5,7]", "4"],
    ],
  ],
  [
    "paths",
    "Graphs",
    2,
    "Given [n,directed edges,start,end], return the minimum edge count from start to end, or -1. Vertices are numbered 0 through n-1.",
    "[4,[[0,1],[1,3]],0,3]",
    "2",
    [
      ["[2,[[1,0]],0,1]", "-1"],
      ["[1,[],0,0]", "0"],
      ["[3,[[0,1],[1,0],[0,2]],0,2]", "1"],
    ],
  ],
  [
    "rain",
    "Two pointers",
    2,
    "Given nonnegative integer bar heights of unit width, return the total units of trapped rainwater.",
    "[3,0,2,0,4]",
    "7",
    [
      ["[]", "0"],
      ["[1,2,3]", "0"],
      ["[2,0,2]", "2"],
    ],
  ],
  [
    "evens",
    "Arrays",
    0,
    "Return the count of even integers in the array.",
    "[0,1,-2]",
    "2",
    [
      ["[]", "0"],
      ["[-1,3]", "0"],
    ],
  ],
  [
    "prefix",
    "Strings",
    0,
    "Given two ASCII strings as an array, return the length of their common prefix.",
    '["flower","flow"]',
    "4",
    [
      ['["","abc"]', "0"],
      ['["axe","ace"]', "1"],
    ],
  ],
  [
    "sumpositive",
    "Arrays",
    0,
    "Return the sum of all strictly positive integers in an array.",
    "[-1,2,3]",
    "5",
    [
      ["[]", "0"],
      ["[-4,0]", "0"],
    ],
  ],
  [
    "lastmax",
    "Arrays",
    0,
    "Return the last zero-based index of the greatest integer in an array, or -1 for an empty array.",
    "[9,2,9]",
    "2",
    [
      ["[]", "-1"],
      ["[-4,-2,-3]", "1"],
    ],
  ],
  [
    "transitions",
    "Strings",
    0,
    "Count adjacent pairs of different characters in the input ASCII string.",
    '"abbc"',
    "2",
    [
      ['""', "0"],
      ['"aaaa"', "0"],
    ],
  ],
  [
    "digits",
    "Strings",
    0,
    "Count the ASCII digits in the input string.",
    '"a1b23"',
    "3",
    [
      ['""', "0"],
      ['"0 0"', "2"],
    ],
  ],
  [
    "isordered",
    "Arrays",
    0,
    "Return whether the integer array is in nondecreasing order.",
    "[1,1,3]",
    "true",
    [
      ["[]", "true"],
      ["[1,0]", "false"],
    ],
  ],
  [
    "common",
    "Sets",
    0,
    "Given two integer arrays, count the distinct integers present in both arrays.",
    "[[1,1,2],[1,3]]",
    "1",
    [
      ["[[],[1]]", "0"],
      ["[[0,-1],[-1,0]]", "2"],
    ],
  ],
  [
    "paircount",
    "Hash maps",
    1,
    "Given [integer array,target], count index pairs i < j whose values sum to target.",
    "[[1,1,2,2],3]",
    "4",
    [
      ["[[0,0,0],0]", "3"],
      ["[[],1]", "0"],
    ],
  ],
  [
    "floorindex",
    "Binary search",
    1,
    "Given [sorted integer array,target], return the last index with value at most target, or -1.",
    "[[1,3,3,5],3]",
    "2",
    [
      ["[[],0]", "-1"],
      ["[[2,3],1]", "-1"],
    ],
  ],
  [
    "distinctwindow",
    "Sliding window",
    1,
    "Return the length of the longest substring of distinct ASCII characters.",
    '"abca"',
    "3",
    [
      ['""', "0"],
      ['"abba"', "2"],
    ],
  ],
  [
    "rotations",
    "Strings",
    1,
    "Given two ASCII strings, decide if the second can be obtained by cyclically rotating the first.",
    '["abc","cab"]',
    "true",
    [
      ['["abc","acb"]', "false"],
      ['["",""]', "true"],
    ],
  ],
  [
    "nearzero",
    "Prefix sums",
    1,
    "Return whether any nonempty contiguous subarray sums to zero.",
    "[2,-1,-1]",
    "true",
    [
      ["[]", "false"],
      ["[1,2,3]", "false"],
    ],
  ],
  [
    "islands",
    "Graphs",
    1,
    "Count four-directionally connected groups of ones in a rectangular binary matrix.",
    "[[1,0],[0,1]]",
    "2",
    [
      ["[]", "0"],
      ["[[1,1],[1,0]]", "1"],
    ],
  ],
  [
    "rooms",
    "Intervals",
    1,
    "Return the smallest number of rooms needed for half-open meeting intervals [start,end), with start < end.",
    "[[1,3],[2,4],[3,5]]",
    "2",
    [
      ["[]", "0"],
      ["[[1,2],[2,3]]", "1"],
    ],
  ],
  [
    "nextgreater",
    "Stacks",
    1,
    "For each array value, output the first strictly greater value to its right, or null.",
    "[2,1,3]",
    "[3,3,null]",
    [
      ["[]", "[]"],
      ["[2,2]", "[null,null]"],
    ],
  ],
  [
    "distance",
    "Dynamic programming",
    2,
    "Given two ASCII strings, return the minimum count of insertions, deletions or substitutions to transform the first into the second.",
    '["cat","cut"]',
    "1",
    [
      ['["","abc"]', "3"],
      ['["kitten","sitting"]', "3"],
    ],
  ],
  [
    "cycle",
    "Graphs",
    2,
    "Given [n,directed edges], determine whether the graph contains a directed cycle. Vertices are numbered 0 to n-1.",
    "[3,[[0,1],[1,2],[2,0]]]",
    "true",
    [
      ["[2,[[0,1]]]", "false"],
      ["[1,[[0,0]]]", "true"],
    ],
  ],
  [
    "maxproduct",
    "Dynamic programming",
    2,
    "Return the largest product of a nonempty contiguous subarray in the nonempty integer array. All products fit a signed 32-bit integer.",
    "[-2,3,-4]",
    "24",
    [
      ["[-2]", "-2"],
      ["[-2,0,-1]", "0"],
    ],
  ],
  [
    "inversions",
    "Merge sort",
    2,
    "Count pairs of indices i < j such that array[i] > array[j].",
    "[3,1,2]",
    "2",
    [
      ["[]", "0"],
      ["[2,2,1]", "2"],
    ],
  ],
  [
    "histogram",
    "Stacks",
    2,
    "Return the area of the largest axis-aligned rectangle under adjacent unit-width histogram bars of nonnegative integer heights.",
    "[2,1,5,6,2,3]",
    "10",
    [
      ["[]", "0"],
      ["[2,2,2]", "6"],
    ],
  ],
  [
    "longcommon",
    "Dynamic programming",
    2,
    "Given two ASCII strings, return the length of their longest common subsequence.",
    '["abcde","ace"]',
    "3",
    [
      ['["","abc"]', "0"],
      ['["abc","cba"]', "1"],
    ],
  ],
  [
    "minwindow",
    "Sliding window",
    2,
    "Given [text,pattern], return the minimum substring length containing every character of pattern with multiplicity. Return -1 if impossible or 0 for an empty pattern.",
    '["ADOBECODEBANC","ABC"]',
    "4",
    [
      ['["ab","aa"]', "-1"],
      ['["aaaa","aa"]', "2"],
    ],
  ],
  [
    "jumps",
    "Greedy algorithms",
    2,
    "In a nonempty array of nonnegative maximum forward jump lengths, return the fewest jumps from index zero to the last index, or -1 if unreachable.",
    "[2,3,1,1,4]",
    "2",
    [
      ["[0]", "0"],
      ["[1,0,1]", "-1"],
    ],
  ],
].map(([id, topic, level, statement, input, output, hidden]) => ({
  id,
  topic,
  level,
  statement,
  example: { input, output },
  hidden,
}));
const languages = { JavaScript: 63, Python: 71, "C++": 54 };
function available() {
  try {
    const url = new URL(process.env.INTERVIEW_JUDGE_URL);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}
function chooseProblem(session, topic, difficulty) {
  const words = topic
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
  const previous = new Set(session.context?.previousProblems || []);
  const rank = (p) =>
    Number(previous.has(p.id)) * 2 - Number(words.some((w) => p.topic.toLowerCase().includes(w)));
  const used = new Set(session.questions.map((q) => q.problem));
  return problems
    .filter((p) => !used.has(p.id) && p.level === levels.indexOf(difficulty))
    .sort((a, b) => rank(a) - rank(b))[0];
}
function problemView(id) {
  const p = problems.find((x) => x.id === id);
  return (
    p && {
      statement: p.statement,
      example: p.example,
      topic: p.topic,
      constraints:
        "Read a single JSON value from stdin and print one JSON value. Arrays and strings have at most 1,000 entries. Integer magnitudes and coin amounts are at most 10,000.",
      languages: Object.keys(languages),
      runnable: available(),
    }
  );
}
function submission(body) {
  requireThat(
    typeof body?.language === "string" &&
      Object.hasOwn(languages, body.language) &&
      typeof body.source === "string" &&
      body.source.trim() &&
      body.source.length <= 14000,
    400,
    "Select a supported language and enter up to 14,000 characters of code.",
  );
  return { language: body.language, source: body.source };
}
async function executeCase(code, input, expected, signal, hidden) {
  const base = process.env.INTERVIEW_JUDGE_URL?.replace(/\/$/, "");
  requireThat(
    base && new URL(base).protocol === "https:",
    503,
    "Configure a separate HTTPS Judge0 service to run code.",
  );
  const headers = { "Content-Type": "application/json" };
  if (process.env.INTERVIEW_JUDGE_TOKEN) headers["X-Auth-Token"] = process.env.INTERVIEW_JUDGE_TOKEN;
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(16000)]);
  async function request(path, options) {
    const response = await fetch(base + path, { ...options, headers, signal: timeout, redirect: "error" });
    requireThat(response.ok, 503, "The code runner is unavailable. Please retry.");
    return response.json();
  }
  const encode = (s) => Buffer.from(s).toString("base64");
  const decode = (s) =>
    Buffer.from(s || "", "base64")
      .toString()
      .slice(0, 3500);
  const { token } = await request("/submissions?base64_encoded=true&wait=false", {
    method: "POST",
    body: JSON.stringify({
      language_id: languages[code.language],
      source_code: encode(code.source),
      stdin: encode(input),
      cpu_time_limit: 2,
      wall_time_limit: 4,
      memory_limit: 128000,
      max_file_size: 8,
      enable_network: false,
    }),
  });
  requireThat(
    typeof token === "string" && /^[a-z0-9-]{1,100}$/i.test(token),
    503,
    "Code runner did not accept the submission.",
  );
  while (!timeout.aborted) {
    await delay(500, undefined, { signal: timeout });
    const result = await request(
      "/submissions/" + token + "?base64_encoded=true&fields=status,stdout,stderr,compile_output",
    );
    if ([1, 2].includes(result.status?.id)) continue;
    requireThat(
      Number.isInteger(result.status?.id) && result.status.id !== 13,
      503,
      "The code runner could not grade this submission.",
    );
    const output = decode(result.stdout).trim();
    let passed = null;
    if (expected !== null) {
      try {
        passed =
          result.status.id === 3 &&
          JSON.stringify(JSON.parse(output)) === JSON.stringify(JSON.parse(expected));
      } catch {
        passed = false;
      }
    }
    if (hidden) return passed;
    return {
      status: result.status.description,
      output,
      error: decode(result.compile_output || result.stderr),
      passed,
    };
  }
  requireThat(false, 503, "Code execution timed out.");
}
async function runCode(id, code, input, signal, expected) {
  const p = problems.find((x) => x.id === id);
  requireThat(p && available(), 409, "Code execution is unavailable for this question.");
  requireThat(
    input == null || (typeof input === "string" && input.length <= 4000),
    400,
    "Custom input is limited to 4,000 characters.",
  );
  const custom = input != null && input !== p.example.input;
  if (custom) {
    try {
      JSON.parse(input);
    } catch {
      requireThat(false, 400, "Custom input must be valid JSON.");
    }
  }
  if (expected != null && expected !== "") {
    requireThat(
      typeof expected === "string" && expected.length <= 4000,
      400,
      "Expected output is limited to 4,000 characters.",
    );
    try {
      JSON.parse(expected);
    } catch {
      requireThat(false, 400, "Expected output must be valid JSON.");
    }
  }
  return executeCase(
    code,
    custom ? input : p.example.input,
    expected || (custom ? null : p.example.output),
    signal,
    false,
  );
}
async function gradeCode(id, code, signal) {
  if (!available()) return null;
  const p = problems.find((x) => x.id === id);
  const cases = [[p.example.input, p.example.output], ...p.hidden];
  const results = await Promise.all(cases.map(([i, o]) => executeCase(code, i, o, signal, true)));
  return { passed: results.filter(Boolean).length, total: results.length };
}
module.exports = { chooseProblem, problemView, submission, runCode, gradeCode };
