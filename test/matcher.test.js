const assert = require("node:assert/strict");
const { xwfMatch } = require("../matcher.js");

const r = (pattern, mode, enabled = true) => ({ pattern, mode, enabled });

assert.ok(xwfMatch("【PR】新商品のお知らせ", [r("【PR】", "prefix")]));
assert.equal(xwfMatch("新商品【PR】", [r("【PR】", "prefix")]), null);
assert.ok(xwfMatch("今日のまとめ #PR", [r("#pr", "suffix")]));
assert.equal(xwfMatch("#PR 今日のまとめ", [r("#pr", "suffix")]), null);
assert.ok(xwfMatch("今日はネタバレ注意です", [r("ネタバレ", "contains")]));
assert.equal(xwfMatch("今日は晴れ", [r("ネタバレ", "contains")]), null);
assert.ok(xwfMatch("  ＡＢＣ  ", [r("abc", "prefix")]));
assert.ok(xwfMatch("ｶﾀｶﾅです", [r("カタカナ", "prefix")]));
assert.equal(xwfMatch("ネタバレ", [r("ネタバレ", "contains", false)]), null);
assert.equal(xwfMatch("なんでも", [r("  ", "contains")]), null);

assert.ok(xwfMatch("続きはリプ欄で👇", [r("(続き|詳細).{0,8}(リプ|コメント)", "regex")]));
assert.ok(xwfMatch("ＡＢＣ", [r("^abc$", "regex")]));
assert.equal(xwfMatch("今日は晴れ", [r("(続き|詳細).{0,8}リプ", "regex")]), null);
assert.equal(xwfMatch("なんでも", [r("(", "regex")]), null);

const threadRule = { ...r("↓", "suffix"), threadOnly: true };
assert.equal(xwfMatch("続きは↓", [threadRule]), null);
assert.ok(xwfMatch("続きは↓", [threadRule], { thread: true }));

console.log("matcher: ok");
