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
        continue;
      }
      const user = tweet.user?.id_str || tweet.user_id_str || null;
      const parent = tweet.in_reply_to_status_id_str || null;
      const selfParent = parent && user && tweet.in_reply_to_user_id_str === user ? parent : null;
      if (selfParent) selfReplied.add(selfParent);
      found.push([
        article,
        tweet.id_str,
        selfParent,
        tweet.lang || null,
        tweet.quoted_status?.lang || null,
        num(mediaCount(tweet)),
        num(mediaCount(tweet.quoted_status)),
      ]);
    }
    for (const [article, id, selfParent, lang, quoteLang, media, quoteMedia] of found) {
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
