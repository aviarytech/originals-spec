// Spec-Up plugin for spec/originals.md. The text stays plain Markdown: a part is
// `## 3. The log`, a rule is a paragraph starting `**3.1 File.**`, and a reference is
// just `3.1`, `part 6` or `Parts 6, 7 and 8`. This gives parts and rules anchors
// (#part-3, #rule-3-1) and links every reference to them.
//
// It works on the text before rendering, and stops the build when a part or rule is
// out of order or a reference points at nothing.
import fs from 'node:fs';

const CSS = fs.readFileSync(new URL('./rules.css', import.meta.url), 'utf8');

const PART = /^## (\d+)\. (.+)$/;
const RULE = /^\*\*(\d+)\.(\d+) /;
const FENCE = /^```/;
// Text the references are not looked for in: inline code and links.
const SKIP = /(`+[^`]+`+|\[[^\]]*\]\([^)]*\))/;
const REFERENCE = /\b[Pp]arts?\s\d+(?:(?:,\s|\sand\s)\d+)*\b|(?<![\w.:-])\d+\.\d+(?![\w-]|\.\d)/g;

const partId = part => `part-${part}`;
const ruleId = rule => `rule-${rule.replace('.', '-')}`;

function fail(message) {
  throw new Error(`spec/originals.md: ${message}`);
}

// Calls visit(line, lineNumber) for each line outside code blocks and joins the results.
function mapLines(markdown, visit) {
  let fenced = false;
  return markdown.split('\n').map((line, index) => {
    if (FENCE.test(line)) {
      fenced = !fenced;
      return line;
    }
    return fenced ? line : visit(line, index + 1);
  }).join('\n');
}

function collect(markdown) {
  const parts = new Set();
  const rules = new Set();
  let part = 0;
  let rule = 0;
  mapLines(markdown, (line, number) => {
    const partMatch = PART.exec(line);
    const ruleMatch = RULE.exec(line);
    if (line.startsWith('## ')) {
      if (!partMatch || Number(partMatch[1]) !== part + 1) {
        fail(`line ${number}: expected part ${part + 1}, found "${line}"`);
      }
      part += 1;
      rule = 0;
      parts.add(String(part));
    }
    if (ruleMatch) {
      if (Number(ruleMatch[1]) !== part || Number(ruleMatch[2]) !== rule + 1) {
        fail(`line ${number}: expected rule ${part}.${rule + 1}, found ${ruleMatch[1]}.${ruleMatch[2]}`);
      }
      rule += 1;
      rules.add(`${part}.${rule}`);
    }
    return line;
  });
  return { parts, rules };
}

function linkText(text, { parts, rules }, lineNumber) {
  const link = (label, id, known) => {
    if (!known) fail(`line ${lineNumber}: "${label}" points at nothing`);
    return `[${label}](#${id})`;
  };
  return text.replace(REFERENCE, match => {
    if (!/^p/i.test(match)) return link(match, ruleId(match), rules.has(match));
    const numbers = match.match(/\d+/g);
    if (numbers.length === 1) return link(match, partId(numbers[0]), parts.has(numbers[0]));
    return match.replace(/\d+/g, number => link(number, partId(number), parts.has(number)));
  });
}

function linkLine(line, known, lineNumber) {
  return line.split(SKIP)
    .map((piece, index) => (index % 2 ? piece : linkText(piece, known, lineNumber)))
    .join('');
}

export function transform(markdown) {
  const known = collect(markdown);
  return mapLines(markdown, (line, number) => {
    const part = PART.exec(line);
    // Spec-Up numbers the headings itself, so the number is left out here.
    if (part) return `<div id="${partId(part[1])}" class="part-anchor"></div>\n\n## ${part[2]}`;
    if (line.startsWith('#')) return line;
    const rule = RULE.exec(line);
    if (!rule) return linkLine(line, known, number);
    const id = `${rule[1]}.${rule[2]}`;
    const rest = line.slice(rule[0].length);
    return `<a id="${ruleId(id)}" class="rule-id" href="#${ruleId(id)}">${id}</a> **${linkLine(rest, known, number)}`;
  });
}

// The page at this address used to be draft 3, whose anchors look like #p5.3, #d2 and
// #src-s4. Links to those go on to the same place in draft 3.
const OLD_LINKS = `<script>
if (/^#(p\\d|d\\d|src-)/i.test(location.hash) && !document.getElementById(location.hash.slice(1))) {
  location.replace('draft-3/index.html' + location.hash);
}
</script>`;

export default function rulesPlugin() {
  return {
    name: 'rules',
    transformMarkdown({ markdown }) {
      return transform(markdown);
    },
    transformPageHtml({ html }) {
      return html
        .replace('</head>', () => `<style>${CSS}</style></head>`)
        .replace(/<\/body>(?![\s\S]*<\/body>)/, () => `${OLD_LINKS}</body>`);
    }
  };
}
