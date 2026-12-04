/* ============================================================
   オフライン対応の Service Worker

   このアプリは完全な静的サイトで、学習記録も localStorage にしか
   置いていない。つまりサーバーと通信する必要が一度もないので、
   一度読み込めば以後はネットなしで動かせる。
   （電車や車の中で信号が無くても学習を続けられるようにするため）

   方針:
   - ナビゲーション（ページを開く操作）は network-first。
     オンラインなら常に最新の index.html を取りに行き、
     失敗したときだけキャッシュを返す。
     こうしないと、新しくデプロイしても古い画面が出続ける。
   - /assets/ の中身はファイル名にハッシュが入っていて中身が変わらない。
     そのため cache-first にしてよい（同じ URL なら内容も必ず同じ）。
   - アイコンや manifest は stale-while-revalidate。
     すぐキャッシュを返しつつ、裏で新しいものを取り直す。

   CACHE_NAME を変えると古いキャッシュはすべて捨てられる。
   キャッシュの構造を変えたときはここを上げること。

   古いファイルの掃除（v1.51.1〜）:
   - sw.js そのものはデプロイのたびには変わらないので、install / activate は
     めったに走らない。いっぽう /assets/ はデプロイごとに名前（ハッシュ）が変わり、
     cache-first で使うたびに足されるだけだったので、古い版のファイルが端末に
     溜まり続けていた（1 回のデプロイで最大 8 MB ほど）。
   - そこで、ページを開いて新しい index.html が取れたときに（1 時間に 1 回まで）
     今の asset-manifest.json を読み、そこに無い /assets/ のファイルをキャッシュから消す。
     manifest と index.html が食いちがうとき（デプロイの途中など）・オフラインのときは何もしない。
   ============================================================ */

const CACHE_NAME = "eiken-app-v2";

/** 最低限これだけあればオフラインでも起動できる、という一式 */
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // 1つでも失敗すると addAll 全体が失敗するため、個別に入れて取りこぼしを許容する
      await Promise.all(
        APP_SHELL.map((url) => cache.add(url).catch(() => null))
      );

      // 初回訪問では、本体のJS/CSSはこの Service Worker が動き出す前に
      // 読み込まれてしまう。そのままだと「一度目はオフラインにできず、
      // 二度目の訪問でようやく使える」という分かりにくい挙動になる。
      // そこで index.html を自分で読んで、参照されている資産も今のうちに拾っておく。
      try {
        const html = await (await fetch("./index.html", { cache: "no-cache" })).text();
        const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((m) => m[1])
          .filter((u) => u.includes("/assets/"));
        await Promise.all(assets.map((u) => cache.add(u).catch(() => null)));
      } catch (e) {
        // 取れなくても致命的ではない。次回オンラインで開いたときに拾われる。
      }

      // コード分割した級ごとのチャンクは index.html から参照されない
      // （その級を開いて初めて読まれる）。上の走査だけでは拾えないので、
      // ビルド時に書き出した一覧を読んで、まだ開いていない級ぶんも入れておく。
      // これをしないと「一度も開いていない級だけオフラインで使えない」という
      // 分かりにくい状態になる。
      try {
        const res = await fetch("./asset-manifest.json", { cache: "no-cache" });
        const manifest = await res.json();
        const all = (manifest.files || []).filter((u) => !u.endsWith(".map"));
        // すでに持っているファイルは取り直さない（sw.js を更新したときに全部を落とし直さないように）
        const rest = [];
        for (const u of all) if (!(await cache.match(u, MATCH))) rest.push(u);
        // 全部同時に取りに行くと回線を埋めてしまうので、少しずつ入れる
        for (let i = 0; i < rest.length; i += 4) {
          await Promise.all(
            rest.slice(i, i + 4).map((u) => cache.add(u).catch(() => null))
          );
        }
      } catch (e) {
        // 一覧が無い古いビルドでも動くようにする。その場合は
        // 「開いた級だけオフライン可」という以前の挙動に戻るだけ。
      }
      // 新しい Service Worker を待たせない。
      // 待たせると、古い版のまま何日も使い続けてしまうことがある。
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      );
      await self.clients.claim();
      await pruneOldAssets(null, true);
    })()
  );
});

/* キャッシュ照合時は必ず ignoreVary を付ける。
   Vite の module script は crossorigin 付きで読み込まれるため Origin ヘッダが付き、
   サーバーの Vary と組み合わさると「同じURLなのに別物」と判定されて
   キャッシュに当たらなくなる（実際にこれでオフライン化が失敗した）。 */
const MATCH = { ignoreVary: true };

/* ---------- 古い /assets/ の掃除 ---------- */

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
let lastPrune = 0;

/**
 * 今の asset-manifest.json に無い /assets/ のファイルをキャッシュから消す。
 * html：いま取れた index.html の中身（あれば、manifest と食いちがっていないかを確かめる）。
 * 失敗しても何もしない（消しすぎるよりは残すほうを選ぶ）。
 */
async function pruneOldAssets(html, force = false) {
  const now = Date.now();
  if (!force && now - lastPrune < PRUNE_INTERVAL_MS) return 0;
  lastPrune = now;
  try {
    const res = await fetch("./asset-manifest.json", { cache: "no-cache" });
    if (!res.ok) return 0;
    const manifest = await res.json();
    const files = (manifest && Array.isArray(manifest.files) ? manifest.files : []).filter((u) => typeof u === "string");
    if (!files.some((u) => u.includes("/assets/"))) return 0;
    const keep = new Set(files.map((u) => new URL(u, self.location.href).pathname));
    // index.html が指すファイルが manifest に無い＝デプロイの途中などで食いちがっている。消さない
    if (html) {
      const referenced = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((u) => u.includes("/assets/"))
        .map((u) => new URL(u, self.location.href).pathname);
      if (referenced.some((p) => !keep.has(p))) return 0;
    }
    const cache = await caches.open(CACHE_NAME);
    const requests = await cache.keys();
    let removed = 0;
    for (const req of requests) {
      const path = new URL(req.url).pathname;
      if (path.includes("/assets/") && !keep.has(path)) {
        if (await cache.delete(req, MATCH)) removed += 1;
      }
    }
    return removed;
  } catch (e) {
    return 0;
  }
}

/** ネットを試し、だめならキャッシュ。ページを開く操作に使う。 */
async function networkFirst(request, event) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(request);
    // 取得できたら次のオフラインに備えて保存しておく
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone());
      // 新しい index.html が取れた＝オンライン。古い版のファイルを裏で掃除する
      const html = fresh.clone().text().catch(() => null);
      const job = html.then((h) => pruneOldAssets(h));
      if (event && event.waitUntil) event.waitUntil(job);
    }
    return fresh;
  } catch (e) {
    // オフライン。まずそのURL、無ければアプリの入口を返す
    return (
      (await cache.match(request, MATCH)) ||
      (await cache.match("./index.html", MATCH)) ||
      (await cache.match("./", MATCH))
    );
  }
}

/** キャッシュ優先。ハッシュ付きで中身が変わらないファイル向け。 */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, MATCH);
  if (cached) return cached;
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch (e) {
    // オフラインで未キャッシュ。ここで例外を投げると読み込み失敗になるため、
    // 明示的にエラー応答を返す。
    return new Response("", { status: 504, statusText: "offline" });
  }
}

/** すぐキャッシュを返しつつ、裏で更新しておく。 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, MATCH);
  const updating = fetch(request)
    .then((fresh) => {
      if (fresh && fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    })
    .catch(() => null);
  return cached || (await updating) || Response.error();
}

/* 家族の伝言板の通知を押したら、アプリ（伝言板）を開く（v1.63.0〜） */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "./?app=board";
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) {
        if ("focus" in c) {
          await c.focus();
          if ("navigate" in c) await c.navigate(url).catch(() => null);
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(url);
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // GET 以外と、他サイトへの通信には一切関与しない
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, event));
    return;
  }

  if (url.pathname.includes("/assets/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (/\.(?:png|svg|ico|webmanifest|css|js)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
