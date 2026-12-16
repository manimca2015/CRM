import Papa from "papaparse"
import { describe, expect, it } from "vitest"
import type { CustomFieldDef } from "@/db/schema"
import {
  MAX_IMPORT_ROWS,
  applySkips,
  autoMapColumns,
  checkImportSize,
  csvCell,
  csvRow,
  flagFileDuplicates,
  importTargets,
  mappingProblems,
  mappingSample,
  mergeSuggestedMapping,
  neutralizeFormula,
  normalizeName,
  normalizePhone,
  parseTagCell,
  phoneMatchKey,
  validateImportRows,
  type ImportRecord,
} from "./csv"

const defs: CustomFieldDef[] = [
  { key: "lead_source", label: "Lead source", type: "select", options: ["Web", "Referral"] },
  { key: "score", label: "Score", type: "number" },
]

describe("neutralizeFormula", () => {
  it("prefixes cells a spreadsheet would evaluate", () => {
    expect(neutralizeFormula("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)")
    expect(neutralizeFormula("+1 415 555 0100")).toBe("'+1 415 555 0100")
    expect(neutralizeFormula("-2+3")).toBe("'-2+3")
    expect(neutralizeFormula("@cmd")).toBe("'@cmd")
    expect(neutralizeFormula("\t=1+1")).toBe("'\t=1+1")
    expect(neutralizeFormula("\r=1+1")).toBe("'\r=1+1")
  })

  it("leaves ordinary text alone", () => {
    expect(neutralizeFormula("Ava")).toBe("Ava")
    expect(neutralizeFormula("a=b")).toBe("a=b")
    expect(neutralizeFormula("ava@acme.com")).toBe("ava@acme.com")
    expect(neutralizeFormula("")).toBe("")
  })
})

describe("csvCell / csvRow", () => {
  it("quotes delimiters, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain")
    expect(csvCell("a,b")).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"')
    expect(csvCell(null)).toBe("")
    expect(csvCell(undefined)).toBe("")
    expect(csvCell(42)).toBe("42")
  })

  it("neutralizes before quoting, so a quoted formula is still inert", () => {
    expect(csvCell('=HYPERLINK("http://evil","x")')).toBe(`"'=HYPERLINK(""http://evil"",""x"")"`)
    expect(csvCell(-5)).toBe("'-5")
  })

  it("builds a CRLF-terminated row that a CSV parser reads back", () => {
    const row = csvRow(["Ava", "O'Neil, Jr.", "=1+1", 'x"y', null])
    expect(row.endsWith("\r\n")).toBe(true)
    const parsed = Papa.parse<string[]>(row.trimEnd()).data[0]
    expect(parsed).toEqual(["Ava", "O'Neil, Jr.", "'=1+1", 'x"y', ""])
  })
})

describe("importTargets / autoMapColumns", () => {
  const targets = importTargets(defs)

  it("lists built-in and custom targets", () => {
    expect(targets.map((t) => t.key)).toEqual([
      "firstName",
      "lastName",
      "fullName",
      "email",
      "phone",
      "company",
      "tags",
      "custom:lead_source",
      "custom:score",
    ])
  })

  it("maps a tags column", () => {
    expect(autoMapColumns(["Name", "Tags"], targets)).toEqual(["fullName", "tags"])
    expect(autoMapColumns(["Name", "Labels"], targets)).toEqual(["fullName", "tags"])
  })

  it("maps common header spellings", () => {
    expect(
      autoMapColumns(
        ["First Name", "last_name", "E-mail Address", "Mobile", "Organization", "Lead Source", "Notes"],
        targets
      )
    ).toEqual(["firstName", "lastName", "email", "phone", "company", "custom:lead_source", null])
  })

  it("maps a single name column to fullName and custom fields by key", () => {
    expect(autoMapColumns(["Name", "Email", "score"], targets)).toEqual([
      "fullName",
      "email",
      "custom:score",
    ])
  })

  it("never assigns one target to two columns", () => {
    expect(autoMapColumns(["Email", "email address", "Phone", "Tel"], targets)).toEqual([
      "email",
      null,
      "phone",
      null,
    ])
  })
})

describe("mappingProblems", () => {
  it("requires a name column and rejects duplicate or unknown targets", () => {
    const targets = importTargets(defs)
    expect(mappingProblems(["email", null], targets)).toMatch(/name/i)
    expect(mappingProblems(["firstName", "firstName"], targets)).toMatch(/more than one/i)
    expect(mappingProblems(["firstName", "custom:nope"], targets)).toMatch(/unknown/i)
    expect(mappingProblems(["firstName", "email", null], targets)).toBeNull()
    expect(mappingProblems(["fullName"], targets)).toBeNull()
  })
})

describe("checkImportSize", () => {
  it("caps bytes and rows with a clear message", () => {
    expect(checkImportSize({ bytes: 1024, rows: 10 })).toBeNull()
    expect(checkImportSize({ bytes: 6 * 1024 * 1024, rows: 10 })).toMatch(/5 MB/)
    expect(checkImportSize({ bytes: 1024, rows: MAX_IMPORT_ROWS + 1 })).toMatch(/10,000/)
    expect(checkImportSize({ bytes: 1024, rows: 0 })).toMatch(/no rows/i)
  })
})

describe("validateImportRows", () => {
  const columns = ["firstName", "lastName", "email", "phone", "company", "custom:lead_source", null]

  it("builds records from valid rows", () => {
    const { valid, errors } = validateImportRows({
      columns,
      rows: [[" Ava ", "Chen", "Ava.Chen@Acme.com ", "'+1 415 555 0100", " Acme ", "web", "ignored"]],
      defs,
    })
    expect(errors).toEqual([])
    expect(valid).toEqual([
      {
        line: 2,
        firstName: "Ava",
        lastName: "Chen",
        email: "ava.chen@acme.com",
        phone: "+14155550100",
        company: "Acme",
        customFields: { lead_source: "Web" },
        tags: [],
        original: { phone: "+1 415 555 0100" },
      },
    ])
  })

  it("cleans phones with the workspace default country", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "lastName", "phone"],
      rows: [["Ava", "Chen", "(212) 555-0199"]],
      defs,
      defaultCountry: "US",
    })
    expect(errors).toEqual([])
    expect(valid[0].phone).toBe("+12125550199")
  })

  it("skips malformed rows and reports the spreadsheet line", () => {
    const { valid, errors } = validateImportRows({
      columns,
      rows: [
        ["Ava", "Chen", "ava@acme.com", "", "", "", ""],
        ["Too", "few"],
        ["Too", "many", "", "", "", "", "", "extra"],
        ["", "NoFirst", "nofirst@acme.com", "", "", "", ""],
        ["Bad", "Email", "not-an-email", "", "", "", ""],
        ["Bad", "Source", "", "", "", "Billboard", ""],
      ],
      defs,
    })
    expect(valid.map((r) => r.line)).toEqual([2])
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6, 7])
    expect(errors[0].message).toMatch(/7 columns.*2/)
    expect(errors[1].message).toMatch(/7 columns.*8/)
    expect(errors[2].message).toMatch(/first name/i)
    expect(errors[3].message).toMatch(/email/i)
    expect(errors[4].message).toMatch(/Lead source/)
  })

  it("keeps the first of duplicate emails in the file, case-insensitively", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "email"],
      rows: [
        ["Ava", "ava@acme.com"],
        ["Ava again", "AVA@ACME.COM"],
        ["No email", ""],
        ["Also none", ""],
      ],
      defs,
    })
    expect(valid.map((r) => r.firstName)).toEqual(["Ava", "No email", "Also none"])
    expect(errors).toEqual([{ line: 3, message: "Duplicate email ava@acme.com (first seen on line 2)." }])
  })

  it("splits a full name column", () => {
    const { valid } = validateImportRows({
      columns: ["fullName"],
      rows: [["Ava Chen"], ["Cher"], ["Mary Jo van der Berg"]],
      defs,
    })
    expect(valid.map((r) => [r.firstName, r.lastName])).toEqual([
      ["Ava", "Chen"],
      ["Cher", ""],
      ["Mary", "Jo van der Berg"],
    ])
  })

  it("uses caller-supplied line numbers", () => {
    const { errors } = validateImportRows({
      columns: ["firstName"],
      rows: [[""]],
      lines: [42],
      defs,
    })
    expect(errors[0].line).toBe(42)
  })

  it("rejects over-long values instead of truncating them", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "phone"],
      rows: [["x".repeat(101), ""], ["Ok", "9".repeat(51)]],
      defs,
    })
    expect(valid).toEqual([])
    expect(errors).toHaveLength(2)
  })
})

describe("parseTagCell", () => {
  it("splits on semicolons and commas, tidies and de-duplicates case-insensitively", () => {
    expect(parseTagCell(" VIP;  Lead ,vip , ;;Hot  lead ")).toEqual(["VIP", "Lead", "Hot lead"])
  })

  it("returns nothing for an empty cell", () => {
    expect(parseTagCell("  ")).toEqual([])
  })
})

describe("validateImportRows tags", () => {
  it("puts parsed tags on the record", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "tags"],
      rows: [["Ava", "vip; lead"], ["Ben", ""]],
      defs,
    })
    expect(errors).toEqual([])
    expect(valid.map((r) => r.tags)).toEqual([["vip", "lead"], []])
  })

  it("rejects a tag over 40 characters", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "tags"],
      rows: [["Ava", `ok; ${"x".repeat(41)}`]],
      defs,
    })
    expect(valid).toEqual([])
    expect(errors[0].message).toMatch(/40 characters/)
  })

  it("rejects more than 20 tags on one row", () => {
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`).join(";")
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "tags"],
      rows: [["Ava", many]],
      defs,
    })
    expect(valid).toEqual([])
    expect(errors[0].message).toMatch(/20 tags/)
  })
})

describe("cleaning", () => {
  it("normalizes names", () => {
    expect(normalizeName("RAVI KUMAR")).toBe("Ravi Kumar")
    expect(normalizeName("ravi   kumar")).toBe("Ravi Kumar")
    expect(normalizeName("MARY-JANE O'NEIL")).toBe("Mary-Jane O'Neil")
    expect(normalizeName("McDonald")).toBe("McDonald")
    expect(normalizeName("DeSouza")).toBe("DeSouza")
  })

  it("normalizes phones to E.164 when valid", () => {
    expect(normalizePhone("98765 43210", "IN")).toBe("+919876543210")
    expect(normalizePhone("+91-98765-43210", "IN")).toBe("+919876543210")
    expect(normalizePhone("044 2345 6789", "IN")).toBe("+914423456789")
    expect(normalizePhone("+1 415 555 0100", "IN")).toBe("+14155550100")
    expect(normalizePhone("9.19876E+11", "IN")).toBe("9.19876E+11")
    expect(normalizePhone("  call later ", "IN")).toBe("call later")
  })

  it("builds a phone match key", () => {
    expect(phoneMatchKey("+919876543210")).toBe("9876543210")
    expect(phoneMatchKey("98765-43210")).toBe("9876543210")
    expect(phoneMatchKey("12345")).toBeNull()
    expect(phoneMatchKey(null)).toBeNull()
    expect(phoneMatchKey("9.19876E+11")).toBeNull()
    expect(phoneMatchKey("98765 43210 ext 12")).toBeNull()
  })

  it("cleans rows and records originals", () => {
    const { valid, errors } = validateImportRows({
      columns: ["fullName", "phone"],
      rows: [["RAVI KUMAR", "98765 43210"]],
      defs: [],
    })
    expect(errors).toEqual([])
    expect(valid[0]).toMatchObject({ firstName: "Ravi", lastName: "Kumar", phone: "+919876543210" })
    expect(valid[0].original).toEqual({ firstName: "RAVI", lastName: "KUMAR", phone: "98765 43210" })
  })

  it("leaves scientific-notation phones unchanged without error", () => {
    const { valid, errors } = validateImportRows({
      columns: ["firstName", "phone"],
      rows: [["Ravi", "9.19876E+11"]],
      defs: [],
    })
    expect(errors).toEqual([])
    expect(valid[0].phone).toBe("9.19876E+11")
    expect(valid[0].original.phone).toBeUndefined()
  })
})

describe("mergeSuggestedMapping", () => {
  const targets = importTargets(defs)

  it("never changes a rule-mapped column", () => {
    const r = mergeSuggestedMapping(["email", null], [{ column: 0, target: "phone", confidence: "high" }], targets)
    expect(r.columns).toEqual(["email", null])
    expect(r.suggested.size).toBe(0)
  })

  it("drops unknown targets, null targets and out-of-range columns", () => {
    const r = mergeSuggestedMapping(
      [null, null],
      [
        { column: 0, target: "bogus", confidence: "high" },
        { column: 1, target: null, confidence: "high" },
        { column: 5, target: "phone", confidence: "high" },
        { column: -1, target: "phone", confidence: "high" },
      ],
      targets,
    )
    expect(r.columns).toEqual([null, null])
    expect(r.suggested.size).toBe(0)
  })

  it("keeps only the lowest column for a duplicated target", () => {
    const r = mergeSuggestedMapping(
      [null, null],
      [
        { column: 1, target: "phone", confidence: "low" },
        { column: 0, target: "phone", confidence: "high" },
      ],
      targets,
    )
    expect(r.columns).toEqual(["phone", null])
  })

  it("drops a suggestion for a target the rules already used", () => {
    const r = mergeSuggestedMapping(["email", null], [{ column: 1, target: "email", confidence: "high" }], targets)
    expect(r.columns).toEqual(["email", null])
  })

  it("reports only filled columns with their confidence", () => {
    const r = mergeSuggestedMapping(
      ["email", null, null],
      [{ column: 2, target: "phone", confidence: "low" }],
      targets,
    )
    expect(r.columns).toEqual(["email", null, "phone"])
    expect([...r.suggested]).toEqual([[2, "low"]])
  })
})

describe("mappingSample", () => {
  it("caps rows at 5 and cells at 100 chars, excludes blank headers from unmapped", () => {
    const rows = Array.from({ length: 8 }, () => ["x".repeat(300), "b", "c"])
    const s = mappingSample(["A", "  ", "C"], rows, ["email", null, null])
    expect(s.headers).toEqual(["A", "  ", "C"])
    expect(s.rows).toHaveLength(5)
    expect(s.rows[0][0]).toHaveLength(100)
    expect(s.unmapped).toEqual([2])
  })
})

describe("flagFileDuplicates", () => {
  function record(line: number, phone: string | null): ImportRecord {
    return { line, firstName: "A", lastName: "B", email: null, phone, company: null, customFields: {}, tags: [], original: {} }
  }

  it("flags a later row whose phone matches an earlier row", () => {
    const rows = [
      record(2, normalizePhone("+919876543210", "IN")),
      record(3, "+14155550100"),
      record(5, normalizePhone("98765 43210", "IN")),
    ]
    expect(flagFileDuplicates(rows)).toEqual([{ line: 5, reason: "phone", match: "row 2" }])
  })

  it("flags every repeat against the first row, not the previous repeat", () => {
    const rows = [record(2, "9876543210"), record(3, "98765-43210"), record(4, "+91 98765 43210")]
    expect(flagFileDuplicates(rows)).toEqual([
      { line: 3, reason: "phone", match: "row 2" },
      { line: 4, reason: "phone", match: "row 2" },
    ])
  })

  it("never flags rows with null or short phones", () => {
    const rows = [record(2, null), record(3, null), record(4, "12345"), record(5, "12345")]
    expect(flagFileDuplicates(rows)).toEqual([])
  })

  it("never flags Excel scientific-notation phones", () => {
    const rows = [record(2, "9.19876E+11"), record(3, "9.19876E+11")]
    expect(flagFileDuplicates(rows)).toEqual([])
  })
})

describe("applySkips", () => {
  const rec = (line: number): ImportRecord => ({
    line,
    firstName: "A",
    lastName: "B",
    email: null,
    phone: null,
    company: null,
    customFields: {},
    tags: [],
    original: {},
  })

  it("drops the skipped lines and reports each one", () => {
    const { kept, skipped } = applySkips([rec(2), rec(3), rec(4)], [3])
    expect(kept.map((r) => r.line)).toEqual([2, 4])
    expect(skipped).toEqual([{ line: 3, message: "Skipped as a possible duplicate." }])
  })

  it("ignores skip lines that match no record", () => {
    const { kept, skipped } = applySkips([rec(2)], [9])
    expect(kept).toHaveLength(1)
    expect(skipped).toEqual([])
  })
})
