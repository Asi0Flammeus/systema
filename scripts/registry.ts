// Loads and checks the registry. Shared by validate.ts, check-snippets.ts and build.ts.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dir, "..");
const DATA = join(ROOT, "data");
export const SPECIES_DIR = join(DATA, "species");

export type Taxon = {
  id: string;
  rank: string;
  name: string;
  character: string;
  children?: Taxon[];
  species?: string[];
};
export type Taxonomy = { version: number; ranks: string[]; kingdoms: Taxon[] };
export type Level = {
  id: string;
  kingdom: string;
  name: string;
  plural: string;
  status: "populated" | "provisional";
  definition: string;
  made_of: string;
  example?: string;
};
export type Levels = { version: number; principle: string; levels: Level[] };
export type Link = { id?: string; term?: string; role?: string; why?: string; difference?: string };
export type Species = {
  id: string;
  name: string;
  aliases: string[];
  family: string;
  level: string;
  nature?: string;
  tags?: string[];
  definition: string;
  diagnosis: string;
  choose_when: string;
  analogies: { title: string; text: string; breaks?: string }[];
  implementations: { language: string; code: string; check: string; note?: string }[];
  specimens: { system: string; where: string }[];
  primitives: Link[];
  operations: { name: string; time: string; space?: string; note?: string }[];
  space?: string;
  bit_layout?: { width_bits: number; width_note?: string; fields: { name: string; bits: number; meaning: string }[]; example: { value: string; bits: string; note?: string } };
  advantages: string[];
  disadvantages: string[];
  fulfilled_by?: Link[];
  often_used_with: Link[];
  confused_with: Link[];
  doubt?: string;
};

export type Registry = {
  taxonomy: Taxonomy;
  levels: Levels;
  species: Species[];
  errors: string[];
  counts: Record<string, number>;
  expected: Record<string, number>;
  levelCounts: Record<string, number>;
  doubts: { id: string; doubt: string }[];
  linkCount: number;
  brokenLinks: number;
};

// Errors that only mean "population is not finished"; --allow-missing reports them as pending.
export const isPending = (error: string) => error.startsWith("missing: ") || error.startsWith("unrooted: ") || error.endsWith("has no file yet");

// Drafts may still carry the older field `nature`; scripts/migrate-level.ts rewrites it.
export const LEVEL_OF_NATURE: Record<string, string> = {
  "primitive-type": "primitive",
  "abstract-type": "abstract",
  "concrete-structure": "concrete",
  algorithm: "algorithm",
  technique: "pattern",
  pattern: "pattern",
};

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

// A small JSON Schema interpreter covering the keywords the schemas in schema/ use.
type Schema = {
  $ref?: string;
  oneOf?: Schema[];
  enum?: unknown[];
  type?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  items?: Schema;
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean;
  $defs?: Record<string, Schema>;
};
function check(value: unknown, schema: Schema, root: Schema, path: string, out: string[]): void {
  if (schema.$ref) {
    const target = root.$defs?.[schema.$ref.replace("#/$defs/", "")];
    if (!target) throw new Error(`unresolved $ref ${schema.$ref}`);
    return check(value, target, root, path, out);
  }
  if (schema.oneOf) {
    const passing = schema.oneOf.filter((option) => {
      const errors: string[] = [];
      check(value, option, root, path, errors);
      return errors.length === 0;
    });
    if (passing.length !== 1) out.push(`${path}: matches ${passing.length} of the allowed shapes, expected exactly 1`);
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    out.push(`${path}: ${JSON.stringify(value)} is not one of ${schema.enum.join(", ")}`);
    return;
  }
  if (schema.type) {
    const actual = Array.isArray(value) ? "array" : value === null ? "null" : Number.isInteger(value) ? "integer" : typeof value;
    if (actual !== schema.type) {
      out.push(`${path}: expected ${schema.type}, got ${actual}`);
      return;
    }
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(`${path}: shorter than ${schema.minLength} characters (${value.length})`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) out.push(`${path}: longer than ${schema.maxLength} characters (${value.length})`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${path}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  } else if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${path}: fewer than ${schema.minItems} items (${value.length})`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${path}: more than ${schema.maxItems} items (${value.length})`);
    const { items } = schema;
    if (items) value.forEach((item, index) => check(item, items, root, `${path}[${index}]`, out));
  } else if (value && typeof value === "object") {
    for (const key of schema.required ?? []) if (!(key in value)) out.push(`${path}: missing required field "${key}"`);
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties?.[key];
      if (childSchema) check(child, childSchema, root, `${path}.${key}`, out);
      else if (schema.additionalProperties === false) out.push(`${path}: unknown field "${key}"`);
    }
  }
}

const DASHES = /[\u2013\u2014]/;
const ATOMS_CLASS = "atoms";
const LINK_FIELDS = ["primitives", "fulfilled_by", "often_used_with", "confused_with"] as const;

export function loadRegistry(): Registry {
  const errors: string[] = [];
  const schemaOf = (name: string) => readJson(join(ROOT, "schema", `${name}.schema.json`)) as Schema;
  const speciesSchema = schemaOf("species");

  // The files are checked against their schema on the next lines; the casts only name the shape being checked.
  const taxonomy = readJson(join(DATA, "taxonomy.json")) as Taxonomy;
  const levels = readJson(join(DATA, "levels.json")) as Levels;
  const taxonomySchema = schemaOf("taxonomy");
  const levelsSchema = schemaOf("levels");
  check(taxonomy, taxonomySchema, taxonomySchema, "taxonomy", errors);
  check(levels, levelsSchema, levelsSchema, "levels", errors);
  if (errors.length) return { taxonomy, levels, species: [], errors, counts: {}, expected: {}, levelCounts: {}, doubts: [], linkCount: 0, brokenLinks: 0 };

  // Walk the tree: unique ids, descending ranks, roster per family, kingdom of each family.
  const holders = new Map<string, string>(); // id -> what holds it
  const claim = (id: string, holder: string) => {
    if (holders.has(id)) errors.push(`duplicate id "${id}": ${holder} and ${holders.get(id)}`);
    else holders.set(id, holder);
  };
  const familyKingdom = new Map<string, string>();
  const atomFamilies = new Set<string>();
  const roster = new Map<string, string>(); // species id -> family id
  const expected: Record<string, number> = {};
  const walk = (taxon: Taxon, parentRank: number, kingdom: string, inAtoms: boolean) => {
    claim(taxon.id, `taxon ${taxon.id}`);
    const rank = taxonomy.ranks.indexOf(taxon.rank);
    if (rank === -1) errors.push(`taxon ${taxon.id}: rank "${taxon.rank}" is not declared in ranks`);
    else if (rank <= parentRank) errors.push(`taxon ${taxon.id}: rank "${taxon.rank}" is not below its parent's`);
    if (taxon.children?.length && taxon.species) errors.push(`taxon ${taxon.id}: has both children and species`);
    if (taxon.species) {
      familyKingdom.set(taxon.id, kingdom);
      if (inAtoms) atomFamilies.add(taxon.id);
      for (const id of taxon.species) {
        if (roster.has(id)) errors.push(`species "${id}" is on two rosters: ${roster.get(id)} and ${taxon.id}`);
        roster.set(id, taxon.id);
        expected[kingdom]++;
      }
    }
    for (const child of taxon.children ?? []) walk(child, rank, kingdom, inAtoms || taxon.id === ATOMS_CLASS);
  };
  for (const kingdom of taxonomy.kingdoms) {
    expected[kingdom.id] = 0;
    if (kingdom.rank !== taxonomy.ranks[0]) errors.push(`taxon ${kingdom.id}: top-level taxa must be of rank ${taxonomy.ranks[0]}`);
    walk(kingdom, -1, kingdom.id, false);
  }

  // The chain of levels.
  const levelById = new Map(levels.levels.map((level) => [level.id, level]));
  if (levelById.size !== levels.levels.length) errors.push("levels.json: duplicate level id");
  for (const level of levels.levels) {
    if (!(level.kingdom in expected)) errors.push(`level ${level.id}: kingdom "${level.kingdom}" is not in the taxonomy`);
    if (level.example && !roster.has(level.example)) errors.push(`level ${level.id}: example "${level.example}" is not a species`);
  }

  // Load species files.
  const species: Species[] = [];
  const counts: Record<string, number> = Object.fromEntries(taxonomy.kingdoms.map((kingdom) => [kingdom.id, 0]));
  const levelCounts: Record<string, number> = Object.fromEntries(levels.levels.map((level) => [level.id, 0]));
  const families = existsSync(SPECIES_DIR) ? readdirSync(SPECIES_DIR).filter((name) => statSync(join(SPECIES_DIR, name)).isDirectory()) : [];
  for (const family of families.sort()) {
    const kingdom = familyKingdom.get(family);
    if (!kingdom) errors.push(`data/species/${family}/: no family with this id in the taxonomy`);
    for (const file of readdirSync(join(SPECIES_DIR, family)).sort()) {
      const where = `data/species/${family}/${file}`;
      if (!file.endsWith(".json")) {
        errors.push(`${where}: not a .json file`);
        continue;
      }
      let raw: unknown;
      try {
        raw = readJson(join(SPECIES_DIR, family, file));
      } catch (error) {
        errors.push(`${where}: invalid JSON (${(error as Error).message})`);
        continue;
      }
      const before = errors.length;
      check(raw, speciesSchema, speciesSchema, where, errors);
      if (errors.length > before) continue; // shape is wrong: the checks below would only add noise
      const entry = raw as Species; // schema-checked just above
      if (!entry.level) {
        if (entry.nature) entry.level = LEVEL_OF_NATURE[entry.nature];
        else errors.push(`${where}: carries neither level nor nature`);
      }
      if (entry.id !== file.slice(0, -5)) errors.push(`${where}: id "${entry.id}" does not equal the file name`);
      if (entry.family !== family) errors.push(`${where}: family "${entry.family}" does not equal the directory`);
      claim(entry.id, where);
      if (roster.get(entry.id) !== family) errors.push(`${where}: unplaced, "${entry.id}" is not on the roster of family ${family}`);
      if (kingdom) {
        counts[kingdom]++;
        const level = levelById.get(entry.level);
        if (level) {
          levelCounts[level.id]++;
          if (level.kingdom !== kingdom) errors.push(`${where}: level "${entry.level}" does not belong to kingdom ${kingdom}`);
          if (level.status === "provisional") errors.push(`${where}: level "${entry.level}" is provisional and takes no species yet`);
        }
        const isAtom = atomFamilies.has(family);
        if (isAtom !== (entry.level === "primitive")) errors.push(`${where}: level primitive and the atoms class go together`);
        if (isAtom !== Boolean(entry.bit_layout)) errors.push(`${where}: bit_layout is required for atoms and only allowed there`);
        if (entry.bit_layout) {
          const { width_bits, fields, example } = entry.bit_layout;
          const total = fields.reduce((sum, field) => sum + field.bits, 0);
          if (total !== width_bits) errors.push(`${where}: bit_layout fields add up to ${total} bits, width_bits is ${width_bits}`);
          const groups = example.bits.split(" ").filter(Boolean);
          if (groups.length !== fields.length || groups.some((group, index) => group.length !== fields[index].bits)) {
            errors.push(`${where}: bit_layout.example.bits must have one group per field, each as wide as its field`);
          }
        }
      }
      for (const language of ["typescript", "python"]) {
        if (!entry.implementations.some((implementation) => implementation.language === language)) errors.push(`${where}: no ${language} implementation`);
      }
      if (DASHES.test(JSON.stringify(entry))) errors.push(`${where}: contains an em or en dash`);
      species.push(entry);
    }
  }
  if (DASHES.test(JSON.stringify(taxonomy)) || DASHES.test(JSON.stringify(levels))) errors.push("taxonomy.json or levels.json contains an em or en dash");

  // Roster ids without a file.
  const byId = new Map(species.map((entry) => [entry.id, entry]));
  for (const [id, family] of roster) if (!byId.has(id)) errors.push(`missing: data/species/${family}/${id}.json (on the roster, no file)`);

  // Links.
  let linkCount = 0;
  let brokenLinks = 0;
  for (const entry of species) {
    for (const field of LINK_FIELDS) {
      const seen = new Set<string>();
      if (field === "fulfilled_by" && entry.fulfilled_by && entry.level !== "abstract") errors.push(`${entry.id}: fulfilled_by is for abstract types only`);
      for (const link of entry[field] ?? []) {
        if (!link.id) continue;
        linkCount++;
        let problem = "";
        if (link.id === entry.id) problem = "links to itself";
        else if (!roster.has(link.id)) problem = `-> "${link.id}" is not a species`;
        else if (!byId.has(link.id)) problem = `-> "${link.id}" has no file yet`;
        if (problem) {
          brokenLinks++;
          errors.push(`broken link: ${entry.id}.${field} ${problem}`);
        }
        if (field === "fulfilled_by" && link.id && byId.has(link.id) && byId.get(link.id)?.level !== "concrete") {
          errors.push(`${entry.id}.fulfilled_by: "${link.id}" is not a concrete structure`);
        }
        if (seen.has(link.id)) errors.push(`${entry.id}.${field}: "${link.id}" listed twice`);
        seen.add(link.id);
      }
    }
  }

  // Every data species rests on at least one atom: through what it is built from (primitives) or, for a contract,
  // through a layout that fulfils it (fulfilled_by).
  const reachesAtom = new Set<string>();
  const rooted = (id: string, trail: Set<string>): boolean => {
    if (reachesAtom.has(id)) return true;
    const entry = byId.get(id);
    if (!entry || trail.has(id)) return false;
    trail.add(id);
    const below = [...entry.primitives, ...(entry.fulfilled_by ?? [])];
    const result = entry.level === "primitive" || below.some((link) => link.id !== undefined && rooted(link.id, trail));
    trail.delete(id);
    if (result) reachesAtom.add(id); // a "no" found inside a cycle is not final, so only "yes" is remembered
    return result;
  };
  for (const entry of species) {
    if (atomFamilies.has(entry.family) || familyKingdom.get(entry.family) !== levelById.get("primitive")?.kingdom) continue;
    if (!rooted(entry.id, new Set())) errors.push(`unrooted: ${entry.id} does not reach an atom through its primitives`);
  }

  const doubts = species.flatMap((entry) => (entry.doubt ? [{ id: entry.id, doubt: entry.doubt }] : []));
  return { taxonomy, levels, species, errors, counts, expected, levelCounts, doubts, linkCount, brokenLinks };
}
