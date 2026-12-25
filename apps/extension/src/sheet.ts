// A table as a file, the same for every extension built from this directory: columns with a name in both languages, and
// the rows as Excel, CSV, Markdown, or what a spreadsheet pastes. A column nobody has a value in is left out.
import type { Item } from "./api.js";
import type { Text } from "./platforms.js";
import { zip } from "./zip.js";

export type Lang = "zh" | "en";
export type Cell = string | number | null;
export interface Column {
  name: Text;
  value: (row: Item) => Cell | undefined;
  // How wide it is in Excel, in characters.
  wide?: number;
  // Holds the platform's own number for a row, which may be too long for a spreadsheet to be pasted (forPaste).
  id?: true;
}
export interface Sheet {
  columns: { name: string; wide: number; id?: true }[];
  rows: Cell[][];
}

export const words = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
export const figure = (value: unknown): number | null => (typeof value === "number" ? value : null);
const two = (value: number): string => String(value).padStart(2, "0");
// A time in this computer's own time zone, as text a spreadsheet sorts.
export const when = (value: unknown): string | null => {
  const at = typeof value === "string" ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}` : null;
};
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};
export const c = (zh: string, en: string, value: Column["value"], wide = 12): Column => ({ name: { zh, en }, value, wide });
export const idOf = (zh: string, en: string, value: Column["value"], wide = 22): Column => ({ ...c(zh, en, value, wide), id: true });

// Room for the name of a column in bold: a Chinese character takes two.
const wideOf = (name: string): number => [...name].reduce((sum, char) => sum + (char > "\u2E80" ? 2.1 : 1.1), 1.5);

// The rows as the columns have them, in one language.
export function sheetFrom(columns: readonly Column[], rows: readonly Item[], lang: Lang): Sheet {
  const all = columns.map((column) => ({ column, cells: rows.map((row) => column.value(row) ?? null) }));
  const kept = all.filter(({ cells }) => cells.some((cell) => cell !== null));
  return { columns: kept.map(({ column }) => ({ name: column.name[lang], wide: Math.max(column.wide ?? 12, wideOf(column.name[lang])), ...(column.id ? { id: true as const } : {}) })), rows: rows.map((_, index) => kept.map(({ cells }) => cells[index]!)) };
}

// What other people wrote is never a formula: an apostrophe before what a spreadsheet would run.
const unrun = (value: Cell): string => (value === null ? "" : typeof value === "string" && /^\s*[=+\-@\t\r＝＋－＠]/.test(value) ? `'${value}` : String(value));

// --- CSV: opened by Excel as UTF-8, no cell read as a formula ----------------------------------------------------------
function csvCell(value: Cell): string {
  const safe = unrun(value);
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const csvOf = (sheet: Sheet): string => `\uFEFF${[sheet.columns.map((column) => column.name), ...sheet.rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;

// The table without its columns of IDs that are long numbers. A spreadsheet that is pasted a number of sixteen digits or
// more keeps fifteen of them and shows the rest as noughts, however the cell is marked; the link beside it has the number
// whole. In a file it stays as it is. Only columns of IDs: a comment of nothing but sixes is still a comment.
export function forPaste({ columns, rows }: Sheet): Sheet {
  const kept = columns.map((column, at) => !(column.id && rows.some((row) => /^\d{16,}$/.test(String(row[at] ?? "")))));
  return { columns: columns.filter((_, at) => kept[at]), rows: rows.map((row) => row.filter((_, at) => kept[at])) };
}

// --- pasted into a spreadsheet: the same table twice, as text and as HTML, and each takes the one it reads best -------
// A cell stays one cell: line breaks and tabs in it are a space.
const oneLine = (value: Cell): string => unrun(typeof value === "string" ? value.replace(/\s*[\t\n\v\f\r\u0085\u2028\u2029]+\s*/g, " ").trim() : value);
// A quote at its start would open a cell that runs on over the ones after it.
const tsvCell = (value: Cell): string => oneLine(value).replace(/^"[\s\S]*$/, (text) => `"${text.replaceAll('"', '""')}"`);
export const tsvOf = (sheet: Sheet): string => [sheet.columns.map((column) => column.name), ...sheet.rows].map((row) => row.map(tsvCell).join("\t")).join("\n");
export function htmlOf(given: Sheet, on = "+"): string {
  const sheet = spread(given, on);
  // Text is said to be text: an ID of twenty digits is not a number to be rounded.
  const cell = (value: Cell): string => (typeof value === "string" ? `<td style="mso-number-format:'\\@'">${xml(oneLine(value))}</td>` : `<td>${oneLine(value)}</td>`);
  const rows = [sheet.columns.map((column) => column.name), ...sheet.rows].map((row) => `<tr>${row.map(cell).join("")}</tr>`);
  return `<meta charset="utf-8"><table>${rows.join("")}</table>`;
}

// --- Excel: the least an .xlsx has to hold. Text is written as text, so nothing in it is a formula, and an ID of many
// digits stays the ID ------------------------------------------------------------------------------------------------
// What XML 1.0 has no place for, and halves of a character cut in two.
const UNFIT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const xml = (text: string): string => text.replace(UNFIT, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const CELL_MOST = 32_767;
const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));
function sheetXml(rows: readonly (readonly Cell[])[], widths: readonly number[]): string {
  const cell = (value: Cell, row: number, column: number): string => {
    if (value === null) return "";
    const at = `${columnName(column)}${row + 1}`;
    if (typeof value === "number") return `<c r="${at}"><v>${value}</v></c>`;
    // Lines show as lines; not where the text is so long that its row would fill the screen.
    const style = row === 0 ? ' s="1"' : value.length <= 1_000 && value.includes("\n") ? ' s="2"' : "";
    return `<c r="${at}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((value, column) => cell(value, r, column)).join("")}</row>`).join("")}</sheetData></worksheet>`;
}
// A cell holds so much and no more: what is longer goes on in a column of its own beside it, cut at a character.
function spread(sheet: Sheet, on: string): Sheet {
  const columns: Sheet["columns"] = [];
  const rows: Cell[][] = sheet.rows.map(() => []);
  sheet.columns.forEach((column, at) => {
    const cut = sheet.rows.map((row) => (typeof row[at] === "string" && row[at].length > CELL_MOST ? pieces(row[at]) : [row[at] ?? null]));
    const wide = Math.max(1, ...cut.map((each) => each.length));
    for (let n = 0; n < wide; n += 1) {
      columns.push(n === 0 ? column : { ...column, name: `${column.name} ${on} ${n + 1}` });
      cut.forEach((each, row) => rows[row]!.push(each[n] ?? null));
    }
  });
  return { columns, rows };
}
function pieces(text: string): string[] {
  const out: string[] = [];
  for (let from = 0; from < text.length; ) {
    let to = Math.min(text.length, from + CELL_MOST);
    if (to < text.length && /[\uD800-\uDBFF]/.test(text[to - 1]!)) to -= 1;
    out.push(text.slice(from, to));
    from = to;
  }
  return out;
}
export async function xlsxOf(given: Sheet, about: readonly (readonly [string, string])[], names: readonly [string, string], on = "+"): Promise<Uint8Array> {
  const sheet = spread(given, on);
  const relation = (id: number, type: string, target: string): string => `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const relations = (inner: string): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`;
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${[1, 2].map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", relations(relation(1, "officeDocument", "xl/workbook.xml"))],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name, index) => `<sheet name="${xml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", relations(relation(1, "worksheet", "worksheets/sheet1.xml") + relation(2, "worksheet", "worksheets/sheet2.xml") + relation(3, "styles", "styles.xml"))],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/><xf fontId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheetXml([sheet.columns.map((column) => column.name), ...sheet.rows], sheet.columns.map((column) => column.wide))],
    ["xl/worksheets/sheet2.xml", sheetXml(about, [18, 60])],
  ]);
}

// --- Markdown ------------------------------------------------------------------------------------------------------------
// What people wrote stays text: no tag of theirs is one in the file.
export const plain = (text: string): string => text.replace(/<(?=[a-z/!])/gi, "&lt;");
const inRow = (value: Cell): string => (value === null ? "" : plain(String(value)).replace(/\s*[\r\n]+\s*/g, " ").replaceAll("|", "\\|"));
export const tableOf = (sheet: Sheet): string => [sheet.columns.map((column) => column.name), sheet.columns.map(() => "---"), ...sheet.rows].map((row) => `| ${row.map(inRow).join(" | ")} |`).join("\n");

export const line = (text: string | null | undefined): string => String(text ?? "").replace(/\s+/g, " ").trim();

// A name every system takes for a file.
export const fileName = (parts: readonly (string | undefined)[]): string => {
  const day = new Date();
  return [...parts.map((part) => line(part).replace(/[\\/:*?"<>|#%&{}$!'`@+=~^\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)), `${day.getFullYear()}${two(day.getMonth() + 1)}${two(day.getDate())}`].filter(Boolean).join("_");
};
