// Mechanical checks only. No source text, names, customer facts or prices are
// inserted into the result. Verified scope and channel wrapping need a separate review.
type Kind = "proposal" | "workOrder" | "bms" | "forms" | "general";
type Review = { errors: string[]; warnings: string[] };
const fence = String.fromCharCode(96).repeat(3);
const header =
  /^♦\uFE0F? (.+?) - (.+?) - (\$(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\[[^\]]+\]))$/u;
const bullet = /^•\s*\S/u;
const figures = (s: string): string[] =>
  s.match(/\$(?:\d+(?:,\d+)*(?:\.\d+)?|\[[^\]\n]+\])/g) ?? [];
const optionLabel = /\b(?:option|alternative)\s+\d+\b/i;
const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

function cents(value: string): bigint | null {
  if (!/^\$(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.slice(1).replaceAll(",", "").split(".");
  return BigInt(whole + fraction.padEnd(2, "0"));
}

function renewal(line: string, initial: string, out: Review) {
  if (!/^•\s*Annual renewal\b/i.test(line)) return;
  const values = figures(line);
  if (values.length !== 3 || !/\|\s*Extend 5-Years:.*\|\s*Total:/i.test(line)) {
    out.errors.push(
      "Keep the annual renewal, five-year extension and plan total on one line.",
    );
    return;
  }
  const [base, annual, extension, total] = [initial, ...values].map(cents);
  if (annual !== null && extension !== null && 3n * annual !== extension)
    out.errors.push(
      "The displayed extension does not equal three annual renewals.",
    );
  if (
    base !== null &&
    extension !== null &&
    total !== null &&
    base + extension !== total
  )
    out.errors.push(
      "The displayed plan total does not equal the initial price plus the extension.",
    );
}

function proposal(lines: string[], out: Review, previous?: string) {
  const { errors, warnings } = out;
  if (lines.length > 32)
    errors.push(
      "The proposal exceeds 32 lines before screen wrapping. Count blank lines too.",
    );
  const rac = lines.findIndex((line) => /^RAC\b/i.test(line));
  if (rac >= 0) {
    const block = lines.slice(rac);
    if (
      block.length !== 4 ||
      !/^RAC Financing (?:\d+|\[[^\]]+\]) mo$/.test(block[0]) ||
      !/^\d+ MONTHS NO INTEREST$/.test(block[1]) ||
      !/^Estimated Monthly Cost: \$[\d[]/.test(block[2]) ||
      !/^\*.*\bcredit approval\.$/.test(block[3])
    )
      errors.push(
        "Check the four financing lines at the end. Keep the term, promotion, monthly estimate and credit qualifier in order.",
      );
    lines = lines.slice(0, rac);
  }
  const starts = lines.flatMap((line, i) => (line.startsWith("♦") ? [i] : []));
  if (!starts.length) {
    errors.push(
      "Include a diamond service heading with a name, code and price.",
    );
    return;
  }
  const summary = lines.slice(0, starts[0]).filter((line) => line.trim());
  if (
    summary.length !== 1 ||
    !lines[0].trim() ||
    /^(?:#+\s*)?(?:\*+)?Summary\b|^•/i.test(lines[0])
  )
    errors.push(
      "Start with one findings paragraph. Omit a Summary heading and manual line breaks.",
    );
  if (/\b(?:DT|ST)\b/.test(lines[0]) || /\bactive\b/i.test(lines[0]))
    warnings.push(
      "Check the findings for prohibited shorthand or an unsupported activity claim.",
    );
  if (
    lines.some((line) =>
      /^(?:•\s*)?(?:grand total|combined (?:initial )?total|total(?: (?:price|investment|cost))?)\s*[:$]/i.test(
        line,
      ),
    )
  )
    errors.push(
      "Remove the cross-service total from the proposal. Keep applicable plan totals with their services.",
    );

  const codes: string[] = [];
  const optionNumbers: number[] = [];
  for (const [index, start] of starts.entries()) {
    const match = lines[start].match(header);
    if (!match || !match[1].trim() || !match[2].trim()) {
      errors.push(
        "Check the service heading on line " +
          (start + 1) +
          ". Include the name, code and dollar price.",
      );
      continue;
    }
    const [, name, code, price] = match;
    codes.push(code);
    if (/\b(?:DDT[2-5]|BB_LOCAL|BB_FUME)\b/.test(code))
      errors.push(
        "Use the approved customer display code in the service heading.",
      );
    if (/\bTop[- ]Off\b/i.test(name))
      errors.push("Use the approved insulation name in the heading.");
    if (/\d\s*(?:sq\.?\s*ft\.?|LF|M)\b|\[(?:size|measurement)\b/i.test(name))
      warnings.push(
        "Confirm the inspector requested measurements in this heading.",
      );
    const option = name.match(/^Option (\d+): /);
    if (option) optionNumbers.push(Number(option[1]));
    if (index && (lines[start - 1].trim() || !lines[start - 2]?.trim()))
      errors.push("Use exactly one blank line between service templates.");
    if (!bullet.test(lines[start + 1] ?? ""))
      errors.push(
        "Place the first scope bullet directly below heading " +
          (index + 1) +
          ".",
      );
    const next = starts[index + 1] ?? lines.length;
    const scope = lines.slice(start + 1, next);
    let count = 0;
    for (const [offset, line] of scope.entries()) {
      if (!line.trim()) continue;
      if (!bullet.test(line)) {
        // A financed plan inclusion may appear immediately before the RAC block.
        if (
          rac >= 0 &&
          index === starts.length - 1 &&
          /(?:5|five)[ -]year/i.test(line) &&
          !scope.slice(offset + 1).some((s) => s.trim())
        )
          continue;
        errors.push(
          "Begin every service detail with a bullet. Check line " +
            (start + offset + 2) +
            ".",
        );
        continue;
      }
      count++;
      let length = 0;
      for (const _ of segmenter.segment(line)) if (++length > 70) break;
      if (length > 70)
        errors.push(
          "The bullet on line " +
            (start + offset + 2) +
            " exceeds 70 visible characters.",
        );
      renewal(line, price, out);
    }
    if (count > 3) {
      const expanded =
        count === 4 &&
        (code === "COMBO" ||
          code.includes("/") ||
          (code === "WR" &&
            scope.some((s) => /crawl\s*space access door/i.test(s))) ||
          (code === "EX" && scope.some((s) => /xcluder/i.test(s))));
      if (!expanded)
        warnings.push(
          "Confirm that extra bullets preserve approved scope or a critical disclosure.",
        );
    }
  }
  if (optionNumbers.some((n, i) => n !== i + 1))
    warnings.push(
      "Check that genuine alternatives are numbered consecutively.",
    );
  const groups = codes.map((code) =>
    code.split("/").map((part) => part.trim()),
  );
  const ar = groups.findIndex((g) => g.includes("AR"));
  if (ar >= 0 && groups.findIndex((g) => g.includes("OT")) > ar)
    warnings.push("Check the option order. OT normally precedes AR.");
  const termite = /^(?:FUME|TENT|DDT|DDT_ODD|PDDT|COMBO|PP|CPP|DLB|SEN)$/;
  if (
    groups.some(
      (g, i) =>
        g.some((c) => termite.test(c)) &&
        groups
          .slice(0, i)
          .some((earlier) => !earlier.some((c) => termite.test(c))),
    )
  )
    warnings.push(
      "Confirm the job calls for an exception to placing termite services first.",
    );
  if (previous) {
    const priorCodes = previous
      .split(/\r?\n/)
      .flatMap((line) => line.match(header)?.slice(2, 3) ?? []);
    if (
      priorCodes.length &&
      JSON.stringify(priorCodes) !== JSON.stringify(codes)
    )
      warnings.push(
        "Service codes or their order changed. Check against the requested revision.",
      );
  }
}

function bms(lines: string[], out: Review) {
  const paragraphs = lines
    .join("\n")
    .trim()
    .split(/\n[ \t]*\n+/);
  const body = paragraphs.slice(1, -1);
  if (paragraphs.length < 3 || !body.length)
    out.errors.push(
      "Separate findings, each service and the closing contact line with blank lines.",
    );
  if (lines.some((s) => /^\s*[♦•]/u.test(s)))
    out.errors.push(
      "Use short BMS paragraphs without proposal headings or scope bullets.",
    );
  if (
    lines.some((s) =>
      /(?:^|\s|\()(?:FUME|DDT|PDDT|DDT_ODD|COMBO|DLB|CPP|PP|SEN|CEX|EX|OT|SOT|AR|SAN|WR|CCO|OSB|OS|PC|BEE_RR)(?=[:/)\s]|$)/.test(
        s,
      ),
    )
  )
    out.warnings.push("Check for service shorthand. BMS uses full names.");
  // The exact approved wording is private and must be checked against Builder.
  if (
    lines.filter((s) => /^Contact\b/i.test(s)).length !== 1 ||
    !/^Contact .+ at .+$/i.test(paragraphs.at(-1) ?? "") ||
    paragraphs.at(-1)?.includes("\n")
  )
    out.errors.push(
      "Include the approved closing contact line once, as the final paragraph.",
    );
  const combined = body.filter((p) =>
    /^(?:combined (?:initial )?total|grand total|total)\b/i.test(p),
  );
  const services = body.filter((p) => !combined.includes(p));
  const alternatives = services.some((p) => optionLabel.test(p));
  if (
    combined.length &&
    (services.length < 2 ||
      alternatives ||
      combined.length > 1 ||
      body.at(-1) !== combined[0])
  )
    out.errors.push(
      "Use one combined initial total only for stacked services, immediately before the closing line.",
    );
  if (
    !combined.length &&
    services.length > 1 &&
    !alternatives &&
    !services.some((p) => /\brenewal\b/i.test(p))
  )
    out.warnings.push(
      "If these services are stacked, check for a combined initial total.",
    );
  if (services.some((p) => figures(p).length !== 1))
    out.warnings.push(
      "Check that each service paragraph gives its price once and keeps applicable terms concise.",
    );
  if (
    combined.length === 1 &&
    services.length > 1 &&
    !alternatives &&
    !services.some((p) => /\brenewal\b/i.test(p)) &&
    body.every((p) => figures(p).length === 1)
  ) {
    const parts = services.map((p) => cents(figures(p)[0]));
    const total = cents(figures(combined[0])[0]);
    if (
      total !== null &&
      parts.every((n) => n !== null) &&
      parts.reduce((a, b) => a + b, 0n) !== total
    )
      out.errors.push(
        "The combined initial total does not match the displayed service prices.",
      );
  }
}

function workOrder(lines: string[], out: Review) {
  if (lines[0] !== "WORK ORDER")
    out.errors.push("Use WORK ORDER as the first line.");
  if (lines.some((line) => /^\s*(?:♦|RAC Financing\b)/iu.test(line)))
    out.errors.push(
      "Remove customer sales headings and financing from technician tasks.",
    );
  const tasks = lines
    .slice(1)
    .filter((line) => line.trim())
    .map((line) =>
      line
        .replace(/^\s*(?:[•*-]|\d+[.)])\s*/, "")
        .trim()
        .toLowerCase()
        .replace(/\.$/, "")
        .replace(/\s+/g, " "),
    );
  const closeout = [
    /\bbefore[- ]and[- ]after photos\b/,
    /\bverify completion\b/,
    /\bcheck out with (?:the )?customer to ensure satisfaction$/,
  ];
  if (
    closeout.some(
      (re, i) =>
        tasks.filter((t) => re.test(t)).length !== 1 ||
        !re.test(tasks.at(i - 3) ?? ""),
    )
  )
    out.errors.push(
      "End with separate tasks for before and after photos, completion verification and customer checkout, once in order.",
    );
  if (new Set(tasks).size !== tasks.length)
    out.errors.push(
      "A work order line is repeated. Keep each technician task once.",
    );
  if (tasks.length <= closeout.length)
    out.errors.push("Include the sold technician tasks before closeout.");
}

function forms(lines: string[], out: Review) {
  const numbered = lines.filter((line) =>
    /\b(?:(?:AG|FM)\s*\d{4}|\d{6})\b/i.test(line),
  );
  if (!numbered.length)
    out.warnings.push(
      "Check each agreement name and identifier against the current matrix.",
    );
  // A form may be named again below the list, for example with where it goes.
  const ids = (line: string) =>
    (line.match(/\b(?:(?:AG|FM)\s*\d{4}|\d{6})\b/gi) ?? []).map((id) =>
      id.toUpperCase().replace(/\s+/g, ""),
    );
  const listed = new Set(
    numbered
      .filter((line) => /^\s*(?:[•*-]|\d+[.)])\s*\S/.test(line))
      .flatMap(ids),
  );
  if (numbered.flatMap(ids).some((id) => !listed.has(id)))
    out.warnings.push(
      "Put each agreement identifier and its full name in a bullet.",
    );
  const separate = [
    /\bwork orders?\b/i,
    /\bgraphs?\b/i,
    /\b(?:routing|send (?:documents )?to|recipients?)\b/i,
  ];
  const sections = separate.map((re) =>
    lines.findIndex((line) => re.test(line)),
  );
  if (sections.includes(-1) || new Set(sections).size < sections.length)
    out.warnings.push(
      "List work orders, graph requirements and routing separately.",
    );
}

export function review(kind: Kind, raw: string, previous?: string): Review {
  const out: Review = { errors: [], warnings: [] };
  if (!raw.trim()) return { errors: ["The reply is empty."], warnings: [] };
  if (kind === "general") return out;
  if (/^[^?\n♦•]+[?]$/.test(raw.trim()) && !raw.includes(fence)) {
    out.warnings.push(
      "This looks like a clarification. Resolve the missing detail before reviewing the requested document.",
    );
    return out;
  }
  let lines = raw.split(/\r?\n/);
  if (kind !== "forms" || raw.includes(fence)) {
    if (
      lines[0] !== fence ||
      lines.at(-1) !== fence ||
      lines.length < 3 ||
      lines.slice(1, -1).some((line) => line.includes(fence)) ||
      !lines.slice(1, -1).join("").trim()
    ) {
      out.errors.push(
        "Review one complete document in a single bare fenced block, with no label or outside text.",
      );
      return out;
    }
    lines = lines.slice(1, -1);
  }
  if (/\$(?![ \t]*(?:\d|\[[^\]\n]+\]))/.test(raw))
    out.errors.push(
      "Replace a bare dollar sign with a verified amount or an explicit price placeholder.",
    );
  if (/\[[^\]\n]+\]/.test(raw))
    out.warnings.push("Resolve outstanding placeholders before release.");
  if (
    kind === "proposal" &&
    previous &&
    JSON.stringify(figures(previous)) !== JSON.stringify(figures(raw))
  )
    out.warnings.push(
      "Displayed prices or their order changed. Verify each requested change and its dependent amounts.",
    );
  if (kind === "proposal") proposal(lines, out, previous);
  else if (kind === "workOrder") workOrder(lines, out);
  else if (kind === "bms") bms(lines, out);
  else forms(lines, out);
  return {
    errors: [...new Set(out.errors)],
    warnings: [...new Set(out.warnings)],
  };
}
