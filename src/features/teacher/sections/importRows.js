import { GRADES } from "@/constants/grades";

export const MAX_ROWS = 1000;

// Template columns (English). Headers are matched loosely, so older Sinhala sheets still work.
export const TEMPLATE_HEADERS = ["Class", "No", "Name", "Grade", "Gender"];
const HEADER_WORDS = {
  class_code: ["පන්තිය", "class", "code", "කේතය"],
  number: ["අංකය", "number", "no", "index"],
  name: ["නම", "name"],
  grade: ["ශ්‍රේණිය", "grade", "වසර"],
  gender: ["ස්ත්‍රී", "පුරුෂ", "gender", "sex"],
};

// Finds which column holds which field from the header row.
// Returns null when the row does not look like a header (then the template order is assumed).
function mapHeader(row) {
  const cols = {};
  row.forEach((cell, i) => {
    const text = String(cell).trim().toLowerCase();
    for (const [field, words] of Object.entries(HEADER_WORDS)) {
      if (cols[field] === undefined && words.some((w) => text.includes(w))) cols[field] = i;
    }
  });
  return cols.name !== undefined ? cols : null;
}

const DEFAULT_COLS = { class_code: 0, number: 1, name: 2, grade: 3, gender: 4 };

// Only whole known words count, so a typo is reported instead of guessed.
const MALE = ["m", "male", "boy", "b", "පිරිමි", "පිරිමි ළමයා", "පුරුෂ", "ළමයා"];
const FEMALE = ["f", "female", "girl", "g", "ගැහැණු", "ගැහැණු ළමයා", "ස්ත්‍රී", "ළමයිනිය"];
function parseGender(value) {
  const v = String(value).trim().toLowerCase().replace(/\s+/g, " ");
  if (!v) return "";
  if (MALE.includes(v)) return "M";
  if (FEMALE.includes(v)) return "F";
  return "?";
}

// "5", "5 වසර", "Grade 5" -> 5
const parseGrade = (value) => {
  const m = String(value).match(/\d+/);
  return m ? +m[0] : NaN;
};

/**
 * Turns sheet rows into checked student rows.
 * classes: [{ code }], existing: [{ access_code, class_code, number, name }],
 * defaults: { class_code, grade } used when a cell is empty.
 * Each result: { line, class_code, number, name, grade, gender, code, errors[], warnings[] },
 * where every error or warning is a [sinhala, english] pair (screen / downloaded Excel).
 */
export function checkRows(sheetRows, { classes, existing, defaults }) {
  if (!sheetRows.length) return { rows: [], tooMany: false };
  const header = mapHeader(sheetRows[0]);
  const cols = header || DEFAULT_COLS;
  const body = (header ? sheetRows.slice(1) : sheetRows)
    .map((cells, i) => ({ cells, line: i + (header ? 2 : 1) })) // Excel row number, for messages
    .filter(({ cells }) => cells.some((c) => String(c).trim()));
  const tooMany = body.length > MAX_ROWS;

  const classCodes = new Set(classes.map((c) => c.code));
  const taken = new Map(existing.map((s) => [s.access_code, s.name]));
  const sameName = new Map(existing.map((s) => [`${s.class_code}|${s.name.toLowerCase()}`, s.access_code]));
  const cell = (cells, field) => (cols[field] === undefined ? "" : String(cells[cols[field]] ?? "").trim());

  const rows = body.slice(0, MAX_ROWS).map(({ cells, line }) => {
    const errors = [];
    const warnings = [];
    const class_code = (cell(cells, "class_code") || defaults.class_code || "").toUpperCase().replace(/\s+/g, "");
    const numberText = cell(cells, "number");
    const number = numberText ? Number(numberText) : null; // null = give the next free number
    const name = cell(cells, "name").replace(/\s+/g, " ");
    const gradeText = cell(cells, "grade");
    const grade = gradeText ? parseGrade(gradeText) : defaults.grade;
    const gender = parseGender(cell(cells, "gender"));

    if (!class_code) errors.push(["පන්තිය නැහැ", "Class is missing"]);
    else if (!classCodes.has(class_code)) errors.push([`${class_code} පන්තිය තවම හදලා නැහැ`, `Class ${class_code} does not exist yet`]);
    if (number !== null && !(Number.isInteger(number) && number >= 1 && number <= 9999)) errors.push(["අංකය 1-9999 අතර පූර්ණ සංඛ්‍යාවක් වෙන්න ඕනෙ", "No must be a whole number from 1 to 9999"]);
    if (name.length < 2) errors.push(["නම නැහැ", "Name is missing"]);
    else if (name.length > 60) errors.push(["නම අකුරු 60ට වඩා දිගයි", "Name is longer than 60 letters"]);
    if (!GRADES.includes(grade)) errors.push([`ශ්‍රේණිය ${GRADES.join(", ")} එකක් වෙන්න ඕනෙ`, `Grade must be ${GRADES.join(", ")}`]);
    if (!gender) errors.push(["ස්ත්‍රී/පුරුෂ භාවය නැහැ", "Gender is missing"]);
    else if (gender === "?") errors.push(["ස්ත්‍රී/පුරුෂ භාවය M හෝ F ලෙස ලියන්න", "Gender must be M or F"]);

    const known = sameName.get(`${class_code}|${name.toLowerCase()}`);
    if (known) warnings.push([`මේ නමින් දැනටමත් ${known} ඉන්නවා`, `${known} already has this name`]);
    return { line, class_code, number, name, grade, gender, errors, warnings };
  });

  // Numbers given in the sheet: clash with registered children or with another row.
  const used = new Map(); // code -> line
  rows.forEach((r) => {
    if (r.errors.length || r.number === null) return;
    r.code = r.class_code + r.number;
    if (taken.has(r.code)) r.errors.push([`${r.code} දැනටමත් ${taken.get(r.code)} ට දීලා`, `${r.code} is already given to ${taken.get(r.code)}`]);
    else if (used.has(r.code)) r.errors.push([`${r.code} පේළි ${used.get(r.code)} එකේත් තියෙනවා`, `${r.code} is also on row ${used.get(r.code)}`]);
    else used.set(r.code, r.line);
  });

  // Empty numbers get the next free number of their class, after every number already in use.
  const next = {};
  const highest = (code) =>
    Math.max(
      0,
      ...existing.filter((s) => s.class_code === code).map((s) => s.number),
      ...rows.filter((r) => r.class_code === code && r.number !== null && !r.errors.length).map((r) => r.number),
    );
  rows.forEach((r) => {
    if (r.errors.length || r.number !== null) return;
    next[r.class_code] = (next[r.class_code] ?? highest(r.class_code)) + 1;
    r.number = next[r.class_code];
    r.code = r.class_code + r.number;
    r.autoNumber = true;
  });

  return { rows, tooMany };
}

const row = (values) => Object.fromEntries(TEMPLATE_HEADERS.map((h, i) => [h, values[i]]));

export const templateRows = (classCode = "TC") => [
  row([classCode, 1, "Kamal Perera", 5, "M"]),
  row([classCode, 2, "Nimali Silva", 5, "F"]),
  row([classCode, "", "Sahan Fernando", 5, "M"]),
];

export const TEMPLATE_HELP = [
  { Instructions: "One child per row. Do not change the column names in the first row." },
  { Instructions: "Class: the 2-letter class code created in the teacher dashboard (e.g. TC)." },
  { Instructions: "No: the child's number in that class. Leave it empty to get the next free number." },
  { Instructions: "Name: the child's full name in English." },
  { Instructions: "Grade: 3, 4 or 5." },
  { Instructions: "Gender: M for boys, F for girls." },
  { Instructions: "Access number = Class + No, e.g. TC + 25 = TC25." },
];
