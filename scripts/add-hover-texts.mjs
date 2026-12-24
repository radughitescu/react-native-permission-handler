import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const SITE = "https://radughitescu.github.io/react-native-permission-handler/";
const TEXT_COLUMNS = ["Description", "Meaning", "Access to"];
const SECTION_TYPES = new Map([["Names", "KnownPermission"]]);
const SHARED_SECTIONS = new Map([
  ["ButtonLabels", "PromptOptions"],
  ["PromptTexts", "PromptOptions"],
  ["PrePromptWithTexts", "PromptOptions"],
  ["PrePromptWithRender", "PromptOptions"],
]);

const [dist = "dist", docs = "docs"] = process.argv.slice(2);

function readName(heading) {
  const codes = [...heading.matchAll(/`(\w+)[^`]*`/g)].map(([, name]) => name);
  return SECTION_TYPES.get(heading) ?? (codes.length === 1 ? codes[0] : undefined);
}

function anchorOf(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function cellsOf(line) {
  return line
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function readTable(lines) {
  const start = lines.findIndex((line) => line.startsWith("|"));
  if (start < 0) return new Map();
  const [header, , ...rows] = lines.slice(start);
  const column = cellsOf(header).findIndex((title) => TEXT_COLUMNS.includes(title));
  const end = rows.findIndex((line) => !line.startsWith("|"));
  const texts = new Map();
  if (column < 0) return texts;
  for (const row of end < 0 ? rows : rows.slice(0, end)) {
    const cells = cellsOf(row);
    for (const [, name] of cells[0].matchAll(/`([^`]+)`/g)) texts.set(name, cells[column]);
  }
  return texts;
}

function readSections(folder) {
  const sections = new Map();
  for (const file of readdirSync(join(docs, folder)).sort()) {
    const page = new URL(`${folder}/${file}`, SITE);
    const absolute = (text) =>
      text.replace(/\]\(([^)]+)\)/g, (_, link) => {
        const { href } = new URL(link, page);
        return `](${href.replace(/\.md(?=#|$)/, "")})`;
      });
    const parts = readFileSync(join(docs, folder, file), "utf8").split(/^(?=#{1,4} )/m);
    for (const part of parts) {
      const [first = "", ...lines] = part.split("\n");
      const level = first.indexOf(" ");
      const heading = first.slice(level + 1);
      const name = readName(heading);
      if (!name || sections.has(name)) continue;
      const [intro = ""] = lines.join("\n").trim().split("\n\n");
      const link = level === 1 ? `./${file}` : `#${anchorOf(heading)}`;
      sections.set(name, {
        intro: absolute(intro.replaceAll("\n", " ")),
        rows: new Map([...readTable(lines)].map(([key, text]) => [key, absolute(text)])),
        link: absolute(`[Documentation](${link})`),
        members: new Set(),
      });
    }
  }
  return sections;
}

function comment(paragraphs, indent) {
  const lines = paragraphs.join("\n\n").replaceAll("*/", "*\\/").split("\n");
  if (lines.length === 1) return `/** ${lines[0]} */\n${indent}`;
  const body = lines.map((line) => `${indent} * ${line}`.trimEnd());
  return `/**\n${body.join("\n")}\n${indent} */\n${indent}`;
}

const sections = new Map([...readSections("api")]);
if (dist === "dist" || docs === "docs") {
  for (const [name, section] of readSections("guide")) {
    if (!sections.has(name)) sections.set(name, section);
  }
}

const problems = [];

function describeMembers(owner, names) {
  const section = sections.get(SHARED_SECTIONS.get(owner) ?? owner);
  if (!section || section.rows.size === 0) return null;
  for (const name of names) {
    section.members.add(name);
    if (!section.rows.has(name)) problems.push(`${owner}.${name} has no description`);
  }
  return section;
}

function literalsOf(type) {
  const types = ts.isUnionTypeNode(type) ? type.types : [type];
  const literals = types.map((each) =>
    ts.isLiteralTypeNode(each) && ts.isStringLiteral(each.literal) ? each.literal.text : null,
  );
  return literals.includes(null) ? null : literals;
}

function addTexts(path) {
  const code = readFileSync(path, "utf8");
  const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const edits = [];
  const add = (node, paragraphs) => {
    const position = node.getStart();
    const { character } = file.getLineAndCharacterOfPosition(position);
    edits.push({ position, text: comment(paragraphs, " ".repeat(character)) });
  };

  for (const node of file.statements) {
    if (ts.isInterfaceDeclaration(node)) {
      const members = new Map(node.members.map((member) => [member.name.getText(), member]));
      const section = describeMembers(node.name.text, members.keys());
      for (const [name, member] of section ? members : []) {
        const text = section.rows.get(name);
        if (text) add(member, [text]);
      }
    } else if (ts.isTypeAliasDeclaration(node)) {
      const literals = literalsOf(node.type);
      const section = literals && describeMembers(node.name.text, literals);
      if (!section) continue;
      const list = literals.map((name) => `- \`${name}\`: ${section.rows.get(name)}`);
      add(node, [list.join("\n"), section.link]);
    } else if (ts.isFunctionDeclaration(node)) {
      const section = sections.get(node.name.text);
      if (section) add(node, [section.intro, section.link]);
      else problems.push(`${node.name.text} has no description`);
    }
  }

  let result = code;
  for (const { position, text } of edits.sort((a, b) => b.position - a.position)) {
    result = result.slice(0, position) + text + result.slice(position);
  }
  writeFileSync(path, result);
}

for (const file of readdirSync(dist).filter((name) => name.endsWith(".d.ts"))) {
  addTexts(join(dist, file));
}
for (const [owner, { members, rows }] of sections) {
  if (members.size === 0) continue;
  for (const name of rows.keys()) {
    if (!members.has(name)) problems.push(`${owner}.${name} does not exist`);
  }
}
if (problems.length > 0) {
  console.error(`The API pages and the types differ:\n${problems.join("\n")}`);
  process.exit(1);
}
