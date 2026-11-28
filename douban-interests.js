var WidgetMetadata = {
  id: "local.douban.film.interests",
  title: "豆瓣影视片单",
  version: "1.1.0",
  requiredVersion: "0.0.1",
  modules: [{
    id: "interests",
    title: "豆瓣我看",
    functionName: "loadInterestItems",
    cacheDuration: 3600,
    params: [
      { name: "user_id", title: "豆瓣用户 ID", type: "input", description: "填写公开豆瓣主页的用户 ID" },
      { name: "status", title: "片单", type: "enumeration", enumOptions: [
        { title: "想看", value: "mark" }, { title: "在看", value: "doing" },
        { title: "看过", value: "done" }, { title: "随机想看（9 部）", value: "random_mark" }
      ] },
      { name: "page", title: "页码", type: "page" }
    ]
  }]
};

async function fetchPage(user, status, start, count) {
  const url = `https://m.douban.com/rexxar/api/v2/user/${encodeURIComponent(user)}/interests?status=${status}&start=${start}&count=${count}&type=movie`;
  const response = await Widget.http.get(url, { headers: { Referer: "https://m.douban.com/mine/movie" } });
  const data = response.data;
  if (!data || !Array.isArray(data.interests)) throw new Error("豆瓣未返回片单，请检查用户 ID 和公开状态。");
  return data;
}

function toCards(interests, seen) {
  const cards = [];
  for (const interest of interests) {
    const item = interest && interest.subject;
    if (!item || !item.id || !item.title || !["movie", "tv"].includes(item.type)) continue;
    const id = String(item.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const poster = item.pic?.large || item.cover_url || item.pic?.normal;
    const date = (item.pubdate || []).join(" ").match(/\d{4}-\d{2}-\d{2}/);
    cards.push({
      id, subjectYear: String(item.year || ""), type: "douban", mediaType: item.type, title: item.title,
      subtitle: item.card_subtitle || item.year, genreTitle: (item.genres || []).join(" / "),
      posterPath: poster, coverUrl: poster, releaseDate: date ? date[0] : item.year,
      rating: item.rating?.value, customHeaders: { Referer: "https://movie.douban.com/" }
    });
  }
  return cards;
}

function normalizeTitle(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[\s·:：.／/—-]+/g, "");
}

function seasonNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const digits = "零一二三四五六七八九";
  const parts = text.split("十");
  if (parts.length === 1) return digits.indexOf(text);
  return (parts[0] ? digits.indexOf(parts[0]) : 1) * 10 + (parts[1] ? digits.indexOf(parts[1]) : 0);
}

async function matchTitle(card, title, year, season) {
  const response = await Widget.tmdb.get(`search/${card.mediaType}`, {
    params: { query: title, language: "zh-CN", page: 1 }
  });
  const key = normalizeTitle(title);
  const matches = (response?.results || []).filter(item => Number.isSafeInteger(item.id) &&
    [item.title, item.original_title, item.name, item.original_name].some(name => normalizeTitle(name) === key));
  const confirmed = [];
  for (const item of matches) {
    if (season > 1) {
      const detail = await Widget.tmdb.get(`tv/${item.id}`, { params: { language: "zh-CN" } });
      if (!detail?.seasons?.some(s => s.season_number === season && s.air_date?.slice(0, 4) === year)) continue;
    } else if ((item.release_date || item.first_air_date || "").slice(0, 4) !== year) continue;
    confirmed.push(item);
  }
  return confirmed.length === 1 ? confirmed[0] : null;
}

async function resolveCard(card) {
  const cacheKey = `tmdb-v1:${card.mediaType}:${card.id}`;
  const suffix = card.mediaType === "tv" && card.title.match(/\s*第([零一二三四五六七八九十\d]+)季\s*$/);
  const season = suffix ? seasonNumber(suffix[1]) : 0;
  const year = card.subjectYear;
  delete card.subjectYear;
  if (!/^\d{4}$/.test(year)) return card;
  try {
    let identity = Widget.storage.get(cacheKey);
    if (!Number.isSafeInteger(identity?.id)) {
      const title = suffix ? card.title.slice(0, suffix.index).trim() : card.title;
      let matched = await matchTitle(card, title, year, season);
      if (!matched) {
        const detail = await Widget.http.get(`https://m.douban.com/rexxar/api/v2/${card.mediaType}/${card.id}`, {
          headers: { Referer: "https://movie.douban.com/" }
        });
        const original = detail.data?.original_title?.replace(/\s+Season\s+\d+$/i, "").trim();
        if (original && normalizeTitle(original) !== normalizeTitle(title)) matched = await matchTitle(card, original, year, season);
      }
      if (!matched) return card;
      identity = { id: matched.id, poster: matched.poster_path, backdrop: matched.backdrop_path };
      Widget.storage.set(cacheKey, identity);
    }
    card.type = "tmdb";
    card.id = identity.id;
    if (season > 0) card.season = season;
    if (identity.poster) card.posterPath = identity.poster;
    if (identity.backdrop) card.backdropPath = identity.backdrop;
  } catch (error) {
    console.warn(`影片 ${card.title} 的 TMDB 匹配未完成`, String(error));
  }
  return card;
}

async function resolveCards(cards) {
  // 保持豆瓣顺序，限制并发，单张卡片的匹配失败时继续显示海报。
  let next = 0;
  async function worker() {
    while (next < cards.length) await resolveCard(cards[next++]);
  }
  await Promise.all(Array.from({ length: Math.min(4, cards.length) }, worker));
  return cards;
}

async function loadInterestItems(params = {}) {
  const user = String(params.user_id || "").trim();
  if (!user) throw new Error("请填写豆瓣用户 ID。");
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const status = params.status || "mark";
  const seen = new Set();
  if (status !== "random_mark") {
    const data = await fetchPage(user, status, (page - 1) * 20, 20);
    return resolveCards(toCards(data.interests, seen));
  }
  if (page > 1) return [];
  const cards = [];
  for (let start = 0; ; start += 50) {
    const data = await fetchPage(user, "mark", start, 50);
    cards.push(...toCards(data.interests, seen));
    if (typeof data.total === "number" ? start + 50 >= data.total : data.interests.length < 50) break;
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return resolveCards(cards.slice(0, 9));
}
