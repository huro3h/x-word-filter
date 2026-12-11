(() => {
  const ARTICLE = 'article[data-testid="tweet"]';
  const selfReplied = new Set();

  function tweetOf(article) {
    const key = Object.keys(article).find((k) => k.startsWith("__reactFiber"));
    let fiber = key && article[key];
    for (let i = 0; i < 40 && fiber; i++, fiber = fiber.return) {
      const tweet = fiber.memoizedProps?.tweet;
      if (tweet?.id_str) return tweet.retweeted_status || tweet;
    }
    return null;
  }

  const mediaCount = (tweet) => (tweet?.extended_entities?.media || tweet?.entities?.media || []).length;
  const num = (n) => (n > 0 ? String(n) : null);
  const isSpace = (tweet) => /:audiospace$/.test(tweet?.card?.legacy?.name || tweet?.card?.name || "");

  function gifOnly(tweet) {
    const media = tweet.extended_entities?.media || tweet.entities?.media || [];
    if (!media.length || !media.every((m) => m.type === "animated_gif")) return false;
    if (tweet.quoted_status || tweet.note_tweet || typeof tweet.full_text !== "string") return false;
    const range = tweet.display_text_range || [0, Infinity];
    let text = Array.from(tweet.full_text).slice(range[0], range[1]).join("");
    for (const u of [...(tweet.entities?.urls || []), ...media]) if (u.url) text = text.split(u.url).join("");
    return text.trim() === "";
  }

  // X の文字数の数え方: ラテン文字や一部の記号は 1、日本語・絵文字などは 2、URL は一律 23（上限 280）
  const LIGHT = [[0x0000, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  const URL_MARK = "\u0000";
  function weightedLength(tweet) {
    // 長文投稿の full_text は途中で切られているので数えない
    if (tweet.note_tweet || typeof tweet.full_text !== "string") return null;
    const range = tweet.display_text_range || [0, Infinity];
    let text = Array.from(tweet.full_text).slice(range[0], range[1]).join("");
    for (const u of tweet.entities?.urls || []) if (u.url) text = text.split(u.url).join(URL_MARK);
    let n = 0;
    for (const { segment } of segmenter.segment(text.normalize("NFC"))) {
      if (segment === URL_MARK) n += 23;
      else {
        const c = segment.codePointAt(0);
        n += LIGHT.some(([lo, hi]) => c >= lo && c <= hi) ? 1 : 2;
      }
    }
    return n;
  }

  function setAttr(el, name, value) {
    if (value === null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
    }
  }

  function scan() {
    scheduled = false;
    const found = [];
    for (const article of document.querySelectorAll(ARTICLE)) {
      const tweet = tweetOf(article);
      if (!tweet) {
        setAttr(article, "data-xwf-tid", null);
        setAttr(article, "data-xwf-thread", null);
        setAttr(article, "data-xwf-self-parent", null);
        setAttr(article, "data-xwf-lang", null);
        setAttr(article, "data-xwf-quote-lang", null);
        setAttr(article, "data-xwf-media", null);
        setAttr(article, "data-xwf-quote-media", null);
        setAttr(article, "data-xwf-len", null);
        setAttr(article, "data-xwf-gif-only", null);
        setAttr(article, "data-xwf-space", null);
        setAttr(article, "data-xwf-quote-space", null);
        setAttr(article, "data-xwf-blue", null);
        setAttr(article, "data-xwf-reply-to", null);
        setAttr(article, "data-xwf-author", null);
        continue;
      }
      const user = tweet.user?.id_str || tweet.user_id_str || null;
      const parent = tweet.in_reply_to_status_id_str || null;
      const selfParent = parent && user && tweet.in_reply_to_user_id_str === user ? parent : null;
      if (selfParent) selfReplied.add(selfParent);
      const replyTo = parent && !selfParent && tweet.in_reply_to_user_id_str !== user ? tweet.in_reply_to_screen_name || null : null;
      found.push([
        article,
        tweet.id_str,
        selfParent,
        tweet.lang || null,
        tweet.quoted_status?.lang || null,
        num(mediaCount(tweet)),
        num(mediaCount(tweet.quoted_status)),
        num(weightedLength(tweet)),
        gifOnly(tweet) ? "1" : null,
        isSpace(tweet) ? "1" : null,
        isSpace(tweet.quoted_status) ? "1" : null,
        tweet.user?.is_blue_verified && !tweet.user.verified_type && !tweet.user.following ? "1" : null,
        replyTo,
        replyTo ? tweet.user?.screen_name || null : null,
      ]);
    }
    for (const [article, id, selfParent, lang, quoteLang, media, quoteMedia, len, gif, space, quoteSpace, blue, replyTo, author] of found) {
      setAttr(article, "data-xwf-author", author);
      setAttr(article, "data-xwf-reply-to", replyTo);
      setAttr(article, "data-xwf-blue", blue);
      setAttr(article, "data-xwf-len", len);
      setAttr(article, "data-xwf-gif-only", gif);
      setAttr(article, "data-xwf-space", space);
      setAttr(article, "data-xwf-quote-space", quoteSpace);
      setAttr(article, "data-xwf-media", media);
      setAttr(article, "data-xwf-quote-media", quoteMedia);
      setAttr(article, "data-xwf-lang", lang);
      setAttr(article, "data-xwf-quote-lang", quoteLang);
      setAttr(article, "data-xwf-tid", id);
      setAttr(article, "data-xwf-thread", selfReplied.has(id) && !selfParent ? "1" : null);
      setAttr(article, "data-xwf-self-parent", selfParent);
    }
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(scan);
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  schedule();
})();
