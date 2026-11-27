const xwfNormalize = (s) => s.normalize("NFKC").toLowerCase();

const XWF_MODES = {
  prefix: "前方一致",
  contains: "部分一致",
  suffix: "後方一致",
  regex: "正規表現",
};

const xwfRegexCache = new Map();

function xwfRegex(pattern) {
  if (!xwfRegexCache.has(pattern)) {
    let re = null;
    try {
      re = new RegExp(pattern.normalize("NFKC"), "iu");
    } catch {}
    xwfRegexCache.set(pattern, re);
  }
  return xwfRegexCache.get(pattern);
}

function xwfMatch(text, rules, context = {}) {
  const raw = text.normalize("NFKC").trim();
  if (!raw) return null;
  const body = raw.toLowerCase();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.threadOnly && !context.thread) continue;
    if (rule.mode === "regex") {
      if (rule.pattern && xwfRegex(rule.pattern)?.test(raw)) return rule;
      continue;
    }
    const p = xwfNormalize(rule.pattern).trim();
    if (!p) continue;
    if (
      (rule.mode === "prefix" && body.startsWith(p)) ||
      (rule.mode === "suffix" && body.endsWith(p)) ||
      (rule.mode === "contains" && body.includes(p))
    ) {
      return rule;
    }
  }
  return null;
}

if (typeof module !== "undefined") module.exports = { xwfNormalize, xwfMatch, xwfRegex, XWF_MODES };
