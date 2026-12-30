// Mechanical checks against the last accepted proposal. Never write to the draft,
// infer a new price, or treat a vendor figure as a customer authorization.
type Service = { name: string; code: string; price: string; bullets: string[] };
function services(raw: string): Service[] {
  const result: Service[] = [];
  let current: Service | undefined;
  for (const line of raw.split(/\r?\n/)) {
    const h = line.match(/^♦\uFE0F? (.+?) - (.+?) - (\$[^\n]+)$/);
    if (h) {
      current = {
        name: h[1].replace(/^Option \d+: /, ""),
        code: h[2],
        price: h[3],
        bullets: [],
      };
      result.push(current);
    } else if (line.startsWith("•")) current?.bullets.push(line);
    else if (line.startsWith("```") || line.startsWith("RAC "))
      current = undefined;
  }
  return result;
}

function money(s: string) {
  return s
    .replace(/[$,\s]/g, "")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}
function figures(s: string) {
  return [...s.matchAll(/\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)].map(
    (m) => money(m[0]),
  );
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function targets(s: Service) {
  const names = [escape(s.code), escape(s.name)];
  if (s.code === "WR") names.push("(?:structural )?(?:wood )?repairs?");
  return new RegExp(
    "(?:^|[^\\w/])(?:" + names.join("|") + ")(?=$|[^\\w/])",
    "i",
  );
}

function permitsPriceChange(
  s: Service,
  next: Service,
  user: string,
  count: number,
) {
  const target = targets(s);
  // A number in a different service, internal vendor note or renewal is not
  // authority to reprice this service. Compare exact cents without floats.
  const clauses = user.split(/[;!\n]|[.,](?!\d)|\band\b/i);
  return clauses.some((clause) => {
    if (count > 1 && !target.test(clause)) return false;
    if (
      /\b(?:vendor|cost basis|wholesale|contractor cost|renewal|deposit)\b/i.test(
        clause,
      )
    )
      return false;
    if (
      /\b(?:unchanged|keep|same|do not|don['’]t|wording only)\b/i.test(clause)
    )
      return false;
    const input = figures(clause);
    if (input.length) return input.at(-1) === money(next.price);
    const amount = clause.match(
      /(?:\b(?:price|to|charge|quote|at|is)|=)\s*[:=]?\s*([\d,]+(?:\.\d+)?)(?=\s*(?:dollars?|usd)?\s*$)/i,
    );
    if (amount) return money(amount[1]) === money(next.price);
    // A changed measurement may require a dependent rate calculation. A WR
    // change always needs an explicit approved repair price.
    return (
      s.code !== "WR" &&
      /\b(?:recalculate|reprice|recompute|correct|change|update)\b/i.test(
        clause,
      ) &&
      /\d\s*(?:LF|SQ\.?\s*FT|CU\.?\s*FT|feet|sqft|linear feet|square feet|cubic feet)\b/i.test(
        clause,
      )
    );
  });
}

/** The services a request names. A combined code also counts when every part of it is named: "EX and SAN". */
const mentions = (s: Service, text: string) =>
  targets(s).test(text) ||
  (s.code.includes("/") &&
    s.code
      .split("/")
      .every((c) =>
        new RegExp("(?:^|[^\\w])" + escape(c.trim()) + "(?=$|[^\\w])", "i").test(
          text,
        ),
      ));

/**
 * Master 2 and 6: a corrected measurement changes the prices that are calculated from it. Fumigation and localized
 * termite prices go by M, others by LF or square feet. "The house is 42 M, not 38" is such a correction.
 */
const measurement =
  /\d\s*(?:M|LF|SQ\.?\s*FT|CU\.?\s*FT|feet|sqft|linear feet|square feet|cubic feet)\b/i;
const correction =
  /\b(?:recalculate|reprice|recompute|correct(?:ed|ion)?|change[ds]?|update[ds]?|adjust|should be|actually|instead|not|measure[ds]?|measurements?|footage|make it)\b|^\W*\d[\d,.]*\s*[a-z. ]{1,14}$/i;
const resized = (user: string) =>
  measurement.test(user) && correction.test(user) && !holdsPrice.test(user);
const holdsPrice =
  /\b(?:keep|same|unchanged|hold)\b[^.;\n]*\bprices?\b|\bprices?\b[^.;\n]*\b(?:unchanged|the same|as (?:it|they) (?:is|are))\b/i;

/** Master 6: a discount or an increase is applied when the inspector asks for it. The new price has to match it. */
function adjusted(s: Service, next: Service, user: string): boolean {
  const before = Number(money(s.price)),
    after = Number(money(next.price));
  if (!Number.isFinite(before) || !Number.isFinite(after)) return false;
  const down = /\b(?:off|discount(?:ed)?|reduce[ds]?|lower(?:ed)?|knock|deduct|less|subtract)\b/i.test(user),
    up = /\b(?:increase[ds]?|raise[ds]?|bump|add|plus|more)\b/i.test(user);
  if (!down && !up) return false;
  const percent = user.match(/(\d+(?:\.\d+)?)\s*(?:%|percent\b)/i);
  if (percent) {
    const exact = before * (1 + ((down ? -1 : 1) * Number(percent[1])) / 100);
    return down === after < before && Math.abs(after - exact) < 100;
  }
  return [...user.matchAll(/\$\s*([\d,]+(?:\.\d+)?)/g)].some(
    (m) =>
      Math.abs(
        before + (down ? -1 : 1) * Number(m[1].replaceAll(",", "")) - after,
      ) < 0.005,
  );
}

/** "Change EX to EX/OT", "they want AR instead": one service takes the place of another. */
const replaces =
  /\b(?:change|switch|convert|upgrade|downgrade|turn|make|move|use|go with|wants?|prefers?|instead|rather|replace|swap|combine|split|bundle)\b/i;

const door = /\b(?:crawl[ -]?space\s+)?access door\b/i;
function checkDoor(
  before: Service,
  after: Service,
  user: string,
  builder: string,
): string[] {
  const had = before.bullets.some((b) => door.test(b));
  const has = after.bullets.some((b) => door.test(b));
  const mentioned = door.test(user);
  const removed =
    mentioned &&
    /\b(?:remove|omit|exclude|delete|drop|without|do not include|do not add|don['’]t add)\s+(?:(?:the|a|new|existing|original)\s+)*(?:crawl[ -]?space\s+)?access door\b|\baccess door\s+(?:is\s+)?(?:removed|excluded|not included)\b/i.test(
      user,
    );
  const added =
    mentioned &&
    !removed &&
    /\b(?:add|adding|include[ds]?|including|install(?:ing)?|approved|confirmed|plus)\b/i.test(
      user,
    );
  if (has && (removed || (!had && !added)))
    return ["The repair includes an unconfirmed access door."];
  if (!added && (!had || removed)) return [];
  // Pull exact wording from the verified authority, never from a demo price or
  // an earlier generated response.
  const standard = services(builder).find((s) => s.code === "WR")?.bullets;
  const extra = builder
    .split(/\r?\n/)
    .find((s) => s.startsWith("• Install ") && door.test(s));
  if (standard?.length !== 3 || !extra)
    return ["Cannot verify the repair template in Builder."];
  const expected = [...standard, extra];
  if (
    expected.some(
      (b, i) =>
        after.bullets[i] !== b ||
        after.bullets.filter((x) => x === b).length !== 1,
    ) ||
    after.bullets.filter((b) => door.test(b)).length !== 1
  )
    return [
      "Keep the three Builder repair bullets, including the concealed damage exclusion, and append the exact access door task fourth.",
    ];
  return [];
}

export function revisionErrors(
  previous: string,
  raw: string,
  user: string,
  builder: string,
  priceLocked: boolean,
): string[] {
  const before = services(previous),
    remaining = services(raw);
  const errors: string[] = [];
  const count = Math.max(before.length, remaining.length);
  // LOCK PRICE holds from the next reply on: "Change WR to $3,600. LOCK PRICE" sets the price first.
  const hold =
    priceLocked ||
    /\b(?:wording only|same price|unchanged price|prices? unchanged|do not (?:change|alter) (?:the )?prices?)\b/i.test(
      user,
    );
  const named = before.filter((s) => mentions(s, user));
  const about = (s: Service) => !named.length || named.includes(s);
  const added = remaining.filter((n) => !before.some((s) => s.code === n.code));
  for (const s of before) {
    const i = remaining.findIndex((n) => n.code === s.code);
    if (i < 0) {
      const removal = user
        .split(/[;.!\n]/)
        .some(
          (c) =>
            /\b(?:remove|drop|omit|delete|replace|swap|combine|split)\b/i.test(
              c,
            ) &&
            !/\b(?:do not|don['’]t|never)\b/i.test(c) &&
            targets(s).test(c),
        );
      const replaced =
        about(s) &&
        (named.length > 0 || before.length === 1) &&
        replaces.test(user) &&
        !/\b(?:do not|don['’]t|never)\b/i.test(user) &&
        added.some((n) => mentions(n, user));
      if (!removal && !replaced)
        errors.push(
          "The revised proposal dropped or renamed a service without an explicit request.",
        );
      continue;
    }
    const [next] = remaining.splice(i, 1);
    const changed = money(s.price) !== money(next.price);
    const allowed =
      permitsPriceChange(s, next, user, count) ||
      (about(s) &&
        ((s.code !== "WR" && resized(user)) || adjusted(s, next, user)));
    if (changed && (hold || !allowed))
      errors.push(
        "A service price changed without a matching unlocked customer price correction.",
      );
    const terms = (x: Service) => figures(x.bullets.join("\n")).join("|");
    if (
      terms(s) !== terms(next) &&
      (hold ||
        (!changed &&
          !(
            /\b(?:renewals?|extension|terms?|plan|discount|warranty|(?:5|five)[ -]years?)\b/i.test(
              user,
            ) &&
            (before.length === 1 || targets(s).test(user))
          )))
    )
      errors.push(
        "Check the service amounts and renewal terms against the approved revision.",
      );
    if (s.code === "WR") errors.push(...checkDoor(s, next, user, builder));
  }
  if (
    door.test(user) &&
    before.some((s) => s.code === "WR") &&
    remaining.length &&
    !remaining.every((s) => targets(s).test(user) && s.code !== "WR")
  ) {
    errors.push(
      "Include the access door under the existing repair, without a separate unapproved line item.",
    );
  }
  return [...new Set(errors)];
}

export function workOrderErrors(
  previous: string,
  raw: string,
  user = "",
): string[] {
  const quoted = services(previous);
  const wr = quoted.find((s) => s.code === "WR");
  if (!wr || !wr.bullets.some((b) => door.test(b))) return [];
  const explicit =
    /\b(?:WR|wood repairs?|all (?:sold )?(?:services|scope)|entire (?:proposal|scope))\b/i;
  if (
    quoted.length > 1 &&
    !explicit.test(user) &&
    !/\b(?:WR|repairs?|prime and paint|new lumber)\b/i.test(raw)
  )
    return [];
  const tasks = raw
    .split(/\r?\n/)
    .filter(
      (s) =>
        door.test(s) &&
        /\b(?:install(?:ation)?|fit|replace|build|add)\b/i.test(s) &&
        !/\b(?:no|not|omit|skip|excluded?|optional)\b/i.test(s),
    );
  return tasks.length === 1
    ? []
    : [
        "The sold repair requires exactly one access door installation task in the work order.",
      ];
}
