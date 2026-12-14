/**
 * Splits cleaned work order lines into prep sections (Larder, Sauce, Plated ...)
 * by Momentus PrepArea, and drops each business's unwanted items from the
 * sections only. Rules from ICC's "Separate into Larder or Sauce" script.
 */
import type { WorkOrderLine } from "./parse";
import { norm } from "./clean";

export interface SectionRule {
  section: string; // Larder
  prepAreas: string[]; // PrepArea fragments that route here, e.g. ["larder"]
}

export interface SectionConfig {
  sections: SectionRule[];
  /** PrepArea fragments that go to every section, e.g. Other and Combo. */
  everySection: string[];
  /** Sections the "every section" areas skip (ICC: Plated). */
  everySectionExcept?: string[];
  unwanted: string[];
}

export const ICC_SECTIONS: SectionConfig = {
  sections: [
    { section: "Larder", prepAreas: ["larder"] },
    { section: "Sauce", prepAreas: ["sauce", "sause"] },
    { section: "Plated", prepAreas: ["plated"] },
  ],
  everySection: ["other", "combo"],
  everySectionExcept: ["Plated"],
  unwanted: [],
};

export function routeSections(prepArea: string, cfg: SectionConfig): string[] {
  const p = norm(prepArea);
  if (!p) return [];
  const all = cfg.everySection.some((x) => p.includes(x));
  return cfg.sections
    .filter((s) => s.prepAreas.some((x) => p.includes(x)) || (all && !cfg.everySectionExcept?.includes(s.section)))
    .map((s) => s.section);
}

/** Whole-word match, apostrophes count as part of a word ("chef" does not match "chef's"). */
export function matchesKeyword(textValue: string, keyword: string): boolean {
  const k = norm(keyword);
  if (!k) return false;
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9'’])${esc}($|[^a-z0-9'’])`).test(norm(textValue));
}

export interface SectionResult {
  sections: Record<string, WorkOrderLine[]>;
  unwantedRemoved: WorkOrderLine[];
}

export function splitSections(lines: WorkOrderLine[], cfg: SectionConfig): SectionResult {
  const sections: Record<string, WorkOrderLine[]> = Object.fromEntries(cfg.sections.map((s) => [s.section, []]));
  const unwantedRemoved: WorkOrderLine[] = [];
  const isUnwanted = (l: WorkOrderLine) => cfg.unwanted.some((k) => matchesKeyword(l.description, k));

  // Group into packages (package row + its lines) and standalone lines, keeping order.
  type Block = { pkg: WorkOrderLine | null; lines: WorkOrderLine[] };
  const blocks: Block[] = [];
  const byPackage = new Map<number, Block>();
  for (const l of lines) {
    if (l.isPackage) { const b = { pkg: l, lines: [] }; blocks.push(b); byPackage.set(l.row, b); continue; }
    const b = l.packageRow != null ? byPackage.get(l.packageRow) : undefined;
    if (b) b.lines.push(l); else blocks.push({ pkg: null, lines: [l] });
  }

  for (const b of blocks) {
    if (b.pkg && isUnwanted(b.pkg)) { unwantedRemoved.push(b.pkg, ...b.lines); continue; }
    const wanted = b.lines.filter((l) => { if (isUnwanted(l)) { unwantedRemoved.push(l); return false; } return true; });
    // A package with no lines of its own is routed by its own PrepArea.
    const routed = b.pkg && b.lines.length === 0 ? [b.pkg] : wanted;
    for (const s of cfg.sections) {
      const mine = routed.filter((l) => routeSections(l.prepArea, cfg).includes(s.section));
      if (b.pkg && b.lines.length === 0) { if (mine.length) sections[s.section].push(b.pkg); continue; }
      if (mine.length === 0) continue;
      if (b.pkg) sections[s.section].push(b.pkg);
      sections[s.section].push(...mine);
    }
  }
  return { sections, unwantedRemoved };
}
