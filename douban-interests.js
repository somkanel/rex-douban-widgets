var WidgetMetadata = {
  id: "local.douban.film.interests",
  title: "豆瓣影视片单",
  version: "1.0.0",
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
      id, type: "douban", mediaType: item.type, title: item.title,
      subtitle: item.card_subtitle || item.year, genreTitle: (item.genres || []).join(" / "),
      posterPath: poster, coverUrl: poster, releaseDate: date ? date[0] : item.year,
      rating: item.rating?.value, customHeaders: { Referer: "https://movie.douban.com/" }
    });
  }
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
    return toCards(data.interests, seen);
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
  return cards.slice(0, 9);
}
