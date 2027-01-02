/* Orkin Proposal Studio service worker — offline app shell. API routes are never cached. */
// scripts/stamp-sw.cjs fills in the release and its files after the static build.
const BUILD = "1c3526e-01020508";
const FILES = ["/_next/static/chunks/0-0_6-oui0v9d.js","/_next/static/chunks/0-88socew2wtz.js","/_next/static/chunks/0-tyam8y-02vp.js","/_next/static/chunks/00w72odwz2wh1.js","/_next/static/chunks/04ppose96mmab.js","/_next/static/chunks/0567x4mgzqphc.js","/_next/static/chunks/061hug67z8-wg.js","/_next/static/chunks/08o_k-4cvafb7.js","/_next/static/chunks/0a0l7u4ib-z1d.js","/_next/static/chunks/0bgk0qf8yq1gj.js","/_next/static/chunks/0cz1d0mv5g_q7.js","/_next/static/chunks/0e2v49p7zt9bq.js","/_next/static/chunks/0g6zfuzn9exmq.css","/_next/static/chunks/0ga9s513xei6c.js","/_next/static/chunks/0gpcn3lczar37.js","/_next/static/chunks/0ihnws5fx0_cv.js","/_next/static/chunks/0jky9hod-itpt.js","/_next/static/chunks/0rgkc-53hair3.js","/_next/static/chunks/0s4mcjmxvbjrt.js","/_next/static/chunks/0scmbgfnqua-x.js","/_next/static/chunks/0soat60pcmakd.js","/_next/static/chunks/0sy6hk5v6nyu8.js","/_next/static/chunks/0t4xdq7iuseqi.js","/_next/static/chunks/0yz1vp2k0o50z.js","/_next/static/chunks/108a_kgfxhwt0.js","/_next/static/chunks/11icmsybybcir.js","/_next/static/chunks/11r2r6bxeivsg.js","/_next/static/chunks/12pkoviw3go32.js","/_next/static/chunks/139x0khbvl873.js","/_next/static/chunks/13k4itu3en-8_.js","/_next/static/chunks/16mtah0c0328v.js","/_next/static/chunks/17u-v8yiumi4u.js","/_next/static/chunks/18rmkkm_8nj9e.js","/_next/static/chunks/1_t8cxik6j-jm.js","/_next/static/chunks/1c-_id6nd_ik1.js","/_next/static/chunks/1d-3ziz_810o8.js","/_next/static/chunks/1drfsirg3ybx1.js","/_next/static/chunks/1ehtpj8y1659s.js","/_next/static/chunks/1gujhyd71tdq0.js","/_next/static/chunks/1jrwjwj1x3tog.js","/_next/static/chunks/1k1k1ci7lmbli.js","/_next/static/chunks/1l5c-v1eipdzd.js","/_next/static/chunks/1lz6s8x7b62l3.js","/_next/static/chunks/1m2ihtxbfi_rg.js","/_next/static/chunks/1mtvygpz0hjm7.js","/_next/static/chunks/1ouxwf_lg3b7f.js","/_next/static/chunks/1q02xv2_7il3t.js","/_next/static/chunks/1qfzbwyh6co0l.js","/_next/static/chunks/1rf-i24mozey4.css","/_next/static/chunks/1vbn3lr62eown.js","/_next/static/chunks/1xnwhoohq2weg.js","/_next/static/chunks/1y94tfxs1o0q8.js","/_next/static/chunks/1z7cq7gdb9dsj.js","/_next/static/chunks/1zkic89vvs-u0.js","/_next/static/chunks/2-r57pwf5a387.js","/_next/static/chunks/20-rklhzzdaa0.js","/_next/static/chunks/21p-af-mrb7u6.js","/_next/static/chunks/21zed7wcreqwe.js","/_next/static/chunks/23t08njmzm8k-.js","/_next/static/chunks/245a22h1muyln.js","/_next/static/chunks/27x1n96w6lrs9.js","/_next/static/chunks/29xfsxn-9-m1c.js","/_next/static/chunks/2_03l7u7174j9.js","/_next/static/chunks/2a7qytc18usgx.js","/_next/static/chunks/2be64ls19u9r_.css","/_next/static/chunks/2cm19m6hm55mc.js","/_next/static/chunks/2dpaa7mj4iqbo.js","/_next/static/chunks/2dz5tlu0qz8cj.js","/_next/static/chunks/2exxgwp_rtq6n.js","/_next/static/chunks/2eybbblla6pzw.js","/_next/static/chunks/2gr87upamnuc4.js","/_next/static/chunks/2ifjisdt4eli6.js","/_next/static/chunks/2ksoa7dx31vok.js","/_next/static/chunks/2lur6n9q__02n.js","/_next/static/chunks/2mqmbvx4zt01t.js","/_next/static/chunks/2owkt83p8m-n_.js","/_next/static/chunks/2r-zpgk1lnp_c.css","/_next/static/chunks/2s5v54h3vypgm.js","/_next/static/chunks/2s_g-17a1fps5.js","/_next/static/chunks/2sdhjisn88hp1.js","/_next/static/chunks/2tt-xjvkfak09.js","/_next/static/chunks/2uzmjht_q3yg3.js","/_next/static/chunks/2v8vai_wyqf92.js","/_next/static/chunks/2vz4cc8fy2qbs.js","/_next/static/chunks/310vm2bl3xxpt.js","/_next/static/chunks/31ehefn-0_rjn.js","/_next/static/chunks/31g40tjhnz6lm.js","/_next/static/chunks/32q38sj5zo3jz.js","/_next/static/chunks/34kt-_ksp2tuz.js","/_next/static/chunks/35eovhn6u8i2x.css","/_next/static/chunks/35jryr7xstgr6.js","/_next/static/chunks/37c-5lztmh1ob.js","/_next/static/chunks/37xvaf9adix0o.js","/_next/static/chunks/38ekezb7pn9m2.js","/_next/static/chunks/39b1a7xcne60y.js","/_next/static/chunks/3aja4r5ih6q16.js","/_next/static/chunks/3bquqm10ubuyx.js","/_next/static/chunks/3cg4fpr-tvfim.js","/_next/static/chunks/3eyhzqzzyt9l-.js","/_next/static/chunks/3ipjzl_66ffz7.js","/_next/static/chunks/3ipl81tm33g7o.js","/_next/static/chunks/3iq0jj01ssyot.js","/_next/static/chunks/3j03iogzf88g7.js","/_next/static/chunks/3k9m03--d2x4v.js","/_next/static/chunks/3qfy96eoyh-ek.js","/_next/static/chunks/3rb27u_u8czhk.js","/_next/static/chunks/3rmeaqz94m5zu.js","/_next/static/chunks/3rnh5ttxovn9f.js","/_next/static/chunks/3t91ydg1izolc.js","/_next/static/chunks/3unpq_kg65cyz.js","/_next/static/chunks/3v1sntrgw2-th.js","/_next/static/chunks/3w2lypn98phev.js","/_next/static/chunks/3w33h1_e6te-v.js","/_next/static/chunks/3w5coznme6fh4.js","/_next/static/chunks/3xafppupr19aj.js","/_next/static/chunks/3xdcepaznz-rh.js","/_next/static/chunks/3xutnx4ff4665.js","/_next/static/chunks/3ze0oqz6da67g.js","/_next/static/chunks/40j2fknqkietp.js","/_next/static/chunks/40n8uj5bbq6jh.js","/_next/static/chunks/417f9h-tztq-u.js","/_next/static/chunks/43hgyxi3h30-r.js","/_next/static/chunks/turbopack-1cyqfnkoau_qa.js","/_next/static/media/sRGB_IEC61966_2_1.1iebxwmttmmy4.icc","/_next/static/wZqC0GdC3yYjjqpZfDFFu/_buildManifest.js","/_next/static/wZqC0GdC3yYjjqpZfDFFu/_clientMiddlewareManifest.js","/_next/static/wZqC0GdC3yYjjqpZfDFFu/_ssgManifest.js"];
// Field Intelligence: its page and the dated records are stored with the app, its outlines and map pictures when it is first opened.
const FIELD = ["/intelligence/display-700.f6b32c5e.woff","/intelligence/index.html","/intelligence/inter-400.8909904a.woff2","/intelligence/inter-500.f3779f1e.woff2","/intelligence/inter-600.f9a06e79.woff2","/intelligence/inter-700.6f56409f.woff2","/intelligence/records.8550f805.json","/intelligence/reports.81795680.json"];
const FIELD_LATER = ["/intelligence/map/aerial-16-24240-17620.33054424.jpg","/intelligence/map/aerial-16-24240-17621.41f57020.jpg","/intelligence/map/aerial-16-24240-17622.16ead381.jpg","/intelligence/map/aerial-16-24240-17623.f1f717e0.jpg","/intelligence/map/aerial-16-24240-17624.6e36358e.jpg","/intelligence/map/aerial-16-24241-17620.a696e3ab.jpg","/intelligence/map/aerial-16-24241-17621.e7df66c7.jpg","/intelligence/map/aerial-16-24241-17622.71997a0e.jpg","/intelligence/map/aerial-16-24241-17623.456fea90.jpg","/intelligence/map/aerial-16-24241-17624.0ad92321.jpg","/intelligence/map/aerial-16-24242-17620.85f56986.jpg","/intelligence/map/aerial-16-24242-17621.5cd1f11f.jpg","/intelligence/map/aerial-16-24242-17622.41795ff8.jpg","/intelligence/map/aerial-16-24242-17623.6960a819.jpg","/intelligence/map/aerial-16-24242-17624.5cfc761a.jpg","/intelligence/map/aerial-16-24246-17641.ab671db3.jpg","/intelligence/map/aerial-16-24246-17642.f6c4e411.jpg","/intelligence/map/aerial-16-24246-17643.01820f79.jpg","/intelligence/map/aerial-16-24246-17644.e71803f8.jpg","/intelligence/map/aerial-16-24247-17641.e0229a7d.jpg","/intelligence/map/aerial-16-24247-17642.38a5589c.jpg","/intelligence/map/aerial-16-24247-17643.b39b5073.jpg","/intelligence/map/aerial-16-24247-17644.4b289fa8.jpg","/intelligence/map/aerial-16-24248-17641.0105d13b.jpg","/intelligence/map/aerial-16-24248-17642.333a59b1.jpg","/intelligence/map/aerial-16-24248-17643.ca35d89e.jpg","/intelligence/map/aerial-16-24248-17644.a07a7df9.jpg","/intelligence/map/aerial-16-24252-17636.9c5e68f7.jpg","/intelligence/map/aerial-16-24252-17637.e1babd55.jpg","/intelligence/map/aerial-16-24252-17638.e4b01260.jpg","/intelligence/map/aerial-16-24252-17639.9922377f.jpg","/intelligence/map/aerial-16-24252-17640.e5b363c2.jpg","/intelligence/map/aerial-16-24253-17636.97fe3daf.jpg","/intelligence/map/aerial-16-24253-17637.6f66abfe.jpg","/intelligence/map/aerial-16-24253-17638.5757bb5d.jpg","/intelligence/map/aerial-16-24253-17639.8a55b6e1.jpg","/intelligence/map/aerial-16-24253-17640.8cd574f3.jpg","/intelligence/map/aerial-16-24254-17636.40173003.jpg","/intelligence/map/aerial-16-24254-17637.5cc7ba73.jpg","/intelligence/map/aerial-16-24254-17638.81b93dc7.jpg","/intelligence/map/aerial-16-24254-17639.f86ae58d.jpg","/intelligence/map/aerial-16-24254-17640.990dea07.jpg","/intelligence/map/topo-10-376-272.c7854494.webp","/intelligence/map/topo-10-376-273.4c4d3117.webp","/intelligence/map/topo-10-376-274.c2a6c3ef.webp","/intelligence/map/topo-10-376-275.bb32b822.webp","/intelligence/map/topo-10-376-276.525e779a.webp","/intelligence/map/topo-10-376-277.c7c2d380.webp","/intelligence/map/topo-10-376-278.bd963673.webp","/intelligence/map/topo-10-377-272.4987dd5f.webp","/intelligence/map/topo-10-377-273.d6b69dc6.webp","/intelligence/map/topo-10-377-274.c7bf5693.webp","/intelligence/map/topo-10-377-275.b5c960fa.webp","/intelligence/map/topo-10-377-276.63d5eb10.webp","/intelligence/map/topo-10-377-277.4e8d444f.webp","/intelligence/map/topo-10-377-278.65ae1c45.webp","/intelligence/map/topo-10-378-272.98cfd1ed.webp","/intelligence/map/topo-10-378-273.7d85cc40.webp","/intelligence/map/topo-10-378-274.92b53af1.webp","/intelligence/map/topo-10-378-275.5117d784.webp","/intelligence/map/topo-10-378-276.4fc4e168.webp","/intelligence/map/topo-10-378-277.67a46589.webp","/intelligence/map/topo-10-378-278.503a4516.webp","/intelligence/map/topo-10-379-272.c086c023.webp","/intelligence/map/topo-10-379-273.264a8f5b.webp","/intelligence/map/topo-10-379-274.c047bd41.webp","/intelligence/map/topo-10-379-275.2b5d4690.webp","/intelligence/map/topo-10-379-276.36833617.webp","/intelligence/map/topo-10-379-277.62980636.webp","/intelligence/map/topo-10-379-278.5f7fa9d5.webp","/intelligence/map/topo-10-380-272.48d2b382.webp","/intelligence/map/topo-10-380-273.4b8e548c.webp","/intelligence/map/topo-10-380-274.6374de3a.webp","/intelligence/map/topo-10-380-275.b9a10faa.webp","/intelligence/map/topo-10-380-276.4d4cb2d2.webp","/intelligence/map/topo-10-380-277.2d190e25.webp","/intelligence/map/topo-10-380-278.fb1f96a7.webp","/intelligence/map/topo-11-755-548.e4584734.webp","/intelligence/map/topo-11-755-549.7f1b7797.webp","/intelligence/map/topo-11-755-550.6890432a.webp","/intelligence/map/topo-11-755-551.c5634faa.webp","/intelligence/map/topo-11-755-552.ba5b4fe5.webp","/intelligence/map/topo-11-755-553.e0389a30.webp","/intelligence/map/topo-11-755-554.316028e9.webp","/intelligence/map/topo-11-756-548.e19a625a.webp","/intelligence/map/topo-11-756-549.5693db33.webp","/intelligence/map/topo-11-756-550.bba80ee9.webp","/intelligence/map/topo-11-756-551.c0d6b049.webp","/intelligence/map/topo-11-756-552.7a4f6eee.webp","/intelligence/map/topo-11-756-553.d33d4b86.webp","/intelligence/map/topo-11-756-554.e8ff8340.webp","/intelligence/map/topo-11-757-548.fe430e27.webp","/intelligence/map/topo-11-757-549.b42b66d5.webp","/intelligence/map/topo-11-757-550.9d927b71.webp","/intelligence/map/topo-11-757-551.7b84d660.webp","/intelligence/map/topo-11-757-552.3e3a471a.webp","/intelligence/map/topo-11-757-553.492bc6c3.webp","/intelligence/map/topo-11-757-554.d3a5daaa.webp","/intelligence/map/topo-11-758-548.1af0e92d.webp","/intelligence/map/topo-11-758-549.ed83ccbe.webp","/intelligence/map/topo-11-758-550.31a8bc52.webp","/intelligence/map/topo-11-758-551.cbeea8e7.webp","/intelligence/map/topo-11-758-552.0698d8a3.webp","/intelligence/map/topo-11-758-553.5f0d43e5.webp","/intelligence/map/topo-11-758-554.739a535a.webp","/intelligence/map/topo-11-759-548.e304122b.webp","/intelligence/map/topo-11-759-549.61520107.webp","/intelligence/map/topo-11-759-550.6f660b62.webp","/intelligence/map/topo-11-759-551.075ac46d.webp","/intelligence/map/topo-11-759-552.2196c009.webp","/intelligence/map/topo-11-759-553.ccdf3943.webp","/intelligence/map/topo-11-759-554.52b63176.webp","/intelligence/map/topo-12-1512-1099.35ffc990.webp","/intelligence/map/topo-12-1512-1100.4411948c.webp","/intelligence/map/topo-12-1512-1101.f73bd406.webp","/intelligence/map/topo-12-1512-1102.db7d93e8.webp","/intelligence/map/topo-12-1512-1103.c32c08d0.webp","/intelligence/map/topo-12-1512-1104.81b698d6.webp","/intelligence/map/topo-12-1512-1105.dcc786a2.webp","/intelligence/map/topo-12-1513-1099.9ac001b2.webp","/intelligence/map/topo-12-1513-1100.4b433d0d.webp","/intelligence/map/topo-12-1513-1101.be649541.webp","/intelligence/map/topo-12-1513-1102.3e777b2a.webp","/intelligence/map/topo-12-1513-1103.e094c1da.webp","/intelligence/map/topo-12-1513-1104.744f33bf.webp","/intelligence/map/topo-12-1513-1105.1713dd47.webp","/intelligence/map/topo-12-1514-1099.1b9162bf.webp","/intelligence/map/topo-12-1514-1100.cacb7100.webp","/intelligence/map/topo-12-1514-1101.bbca2ac7.webp","/intelligence/map/topo-12-1514-1102.a4607ead.webp","/intelligence/map/topo-12-1514-1103.cb5f8b66.webp","/intelligence/map/topo-12-1514-1104.56470254.webp","/intelligence/map/topo-12-1514-1105.50068193.webp","/intelligence/map/topo-12-1515-1099.107a8456.webp","/intelligence/map/topo-12-1515-1100.e4700f0f.webp","/intelligence/map/topo-12-1515-1101.b4505bb9.webp","/intelligence/map/topo-12-1515-1102.d14f903a.webp","/intelligence/map/topo-12-1515-1103.984df4a8.webp","/intelligence/map/topo-12-1515-1104.06fa560f.webp","/intelligence/map/topo-12-1515-1105.d6e8d24a.webp","/intelligence/map/topo-12-1516-1099.76b5e84f.webp","/intelligence/map/topo-12-1516-1100.073b7264.webp","/intelligence/map/topo-12-1516-1101.6377adbb.webp","/intelligence/map/topo-12-1516-1102.1dba69a3.webp","/intelligence/map/topo-12-1516-1103.9826786d.webp","/intelligence/map/topo-12-1516-1104.5af316ae.webp","/intelligence/map/topo-12-1516-1105.98f6ae74.webp","/intelligence/parcels.926991e5.json"];
const VERSION = `ops-${BUILD}`;
// Works at the domain root or under a sub-path (e.g. GitHub Pages /Aa/).
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const SHELL = ["/", "/new", "/compose", "/intel", "/residential", "/proposal", "/estimates", "/maps", "/field", "/library", "/import", "/knowledge", "/settings", "/manifest.webmanifest", "/pdf.worker.6.2.108.min.mjs", "/sounds/intro-reveal-strings.mp3"].map((p) => BASE + p);
// The map editor: one page, and two parts it fetches when they are needed. maps/build.mjs writes them.
const EDITOR = ["/map-editor/index.html", "/map-editor/pdf.js", "/map-editor/plan.js"].map((p) => BASE + p);
const NO_EDITOR = '<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;display:grid;place-items:center;height:100vh;background:#0a0a0c;color:#f5f5f7;font:16px/1.5 sans-serif"><p style="max-width:320px;padding:24px;text-align:center">The map editor isn\'t on this device yet. Connect to the internet once, then open the map again.</p>';
// Behind this empty page the app itself says that the workspace isn't on the device yet.
const NO_FIELD = '<!doctype html><meta name="color-scheme" content="dark"><title>Field Intelligence</title><body style="background:#0b0b0d">';
// The stars behind Pest Intelligence on a computer. Stored when they are first used, so a phone never loads them. A new picture needs a new name.
const SKY = "/stellar/starlight.png";
/** A file with its content in its name never changes, so a stored one is right for every release. */
const FIXED = /[.-][0-9a-f]{8,}\.\w+$/;
const FONTS = ["roboto-condensed-latin-400-normal.woff", "roboto-condensed-latin-500-normal.woff", "roboto-condensed-latin-700-normal.woff", "roboto-condensed-latin-800-normal.woff", "lato-latin-400-normal.woff", "lato-latin-400-italic.woff", "lato-latin-700-normal.woff", "lato-latin-900-normal.woff"].map((f) => `${BASE}/fonts/${f}`);

self.addEventListener("install", (e) => {
  const field = FIELD.map((f) => BASE + f);
  const fresh = [...SHELL, ...EDITOR, ...FONTS, ...field.filter((f) => !FIXED.test(f))].map((u) => new Request(u, { cache: "reload" }));
  const fixed = [...FILES.map((f) => BASE + f), ...field.filter((f) => FIXED.test(f))];
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => Promise.all([...[...fresh, ...fixed].map((u) => c.add(u).catch(() => null)), ...[...FIELD_LATER, SKY].map((f) => keep(c, BASE + f))]))
      // Beside a version in use this one waits until the page says that nothing is going on (src/lib/shell/version.ts).
      .then(() => (self.registration.active ? undefined : self.skipWaiting())),
  );
});

// The files of the release before this one stay: a window that is still open from it needs them until the rep taps Update.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => keys.filter((k) => k.startsWith("ops-") && k !== VERSION))
      .then((old) => Promise.all(old.slice(0, -1).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** What was loaded once goes along to the new release, so it isn't loaded again. */
const keep = (c, key) => caches.match(key).then((old) => old && c.put(key, old)).catch(() => null);

/** What this release stored comes first, then what the last one left. */
const find = (req) => caches.open(VERSION).then((c) => c.match(req)).then((hit) => hit || caches.match(req));
/** The copy is made before the page reads the answer. Afterwards it can't be copied any more. */
const store = (key, res) => {
  if (!res.ok) return res;
  const copy = res.clone();
  void caches.open(VERSION).then((c) => c.put(key, copy)).catch(() => null);
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith(BASE + "/api/")) return;
  const rel = url.pathname.slice(BASE.length);

  // These carry their version in the name, so a stored one is always right, also one from the last release.
  if (rel.startsWith("/_next/static/") || rel.startsWith("/pdf.worker.")) {
    e.respondWith(find(req).then((hit) => (hit ? hit : fetch(req).then((res) => store(req, res)))));
    return;
  }

  // The motion scripts carry their release in the address.
  if (rel.startsWith("/stellar/")) {
    e.respondWith(find(req).then((hit) => hit || fetch(req).then((res) => store(req, res))));
    return;
  }

  // Fonts, icons, sounds: what this release stored, then the network.
  if (rel.startsWith("/fonts/") || rel.startsWith("/icons/") || rel.startsWith("/sounds/")) {
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(req))
        .then((hit) => hit || fetch(req).then((res) => store(req, res)).catch(() => caches.match(req).then((old) => old || Response.error()))),
    );
    return;
  }

  // The map editor belongs to its release: what was stored with it, then the network, then what the last release left.
  // Never a page of the app instead, which would open inside the editor's frame.
  if (rel.startsWith("/map-editor/")) {
    const page = !rel.endsWith(".js");
    const key = BASE + (page ? "/map-editor/index.html" : rel);
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(key))
        .then((hit) => hit || fetch(key, { cache: "no-cache" }).then((res) => store(key, res)).catch(() => caches.match(key).then((old) => old || (page ? new Response(NO_EDITOR, { headers: { "Content-Type": "text/html" } }) : Response.error())))),
    );
    return;
  }

  // Field Intelligence, the same way. What it loads when somebody opens it is kept from then on.
  if (rel.startsWith("/intelligence/")) {
    const page = /\/(?:index\.html)?$/.test(rel);
    const key = BASE + (page ? "/intelligence/index.html" : rel);
    const load = () => fetch(key, { cache: "no-cache" }).then((res) => store(key, res));
    const last = () => caches.match(key);
    e.respondWith(
      caches
        .open(VERSION)
        .then((c) => c.match(key))
        .then((hit) => hit || (FIXED.test(rel) ? last().then((old) => (old ? store(key, old) : load())) : load().catch(() => last().then((old) => old || Promise.reject()))))
        .catch(() => (page ? new Response(NO_FIELD, { headers: { "Content-Type": "text/html" } }) : Response.error())),
    );
    return;
  }

  // Dated copies of agency files: the newest one there is, and without internet the last one that was read.
  if (rel.startsWith("/field-data/")) {
    e.respondWith(FIXED.test(rel) ? find(req).then((hit) => hit || fetch(req).then((res) => store(req, res))) : fetch(req).then((res) => store(req, res)).catch(() => find(req).then((hit) => hit || Response.error())));
    return;
  }

  // Pages: network-first, fall back to cached page (query strings ignored so /proposal?id=… works offline).
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => store(url.pathname, res)).catch(() => find(url.pathname).then((hit) => hit || find(BASE + "/"))));
    return;
  }

  // Other same-origin GETs (RSC payloads etc.): network, then cache.
  e.respondWith(
    fetch(req)
      .then((res) => (rel.startsWith("/_next/") ? store(req, res) : res))
      .catch(() => find(req).then((hit) => hit || Response.error())),
  );
});

// The page sends the same-origin assets it already loaded (before this worker controlled it) so they work offline.
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "take-over") return void self.skipWaiting();
  if (!e.data || e.data.type !== "cache-urls" || !Array.isArray(e.data.urls)) return;
  const urls = e.data.urls.filter((u) => {
    try {
      const x = new URL(u);
      // Field Intelligence has its own rule above. Asked for here, its page would be stored a second time under another name.
      return x.origin === self.location.origin && !["/api/", "/intelligence/", "/field-data/"].some((p) => x.pathname.startsWith(BASE + p));
    } catch {
      return false;
    }
  });
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(urls.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => null)))));
});
