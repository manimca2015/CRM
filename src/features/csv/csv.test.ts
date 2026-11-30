import Papa from "papaparse"
import { describe, expect, it } from "vitest"
import type { CustomFieldDef } from "@/db/schema"
import {
  MAX_IMPORT_ROWS,
  autoMapColumns,
  checkImportSize,
  csvCell,
  csvRow,
  importTargets,
  mappingProblems,
  neutralizeFormula,
  validateImportRows,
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
      "custom:lead_source",
      "custom:score",
    ])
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
        phone: "+1 415 555 0100",
        company: "Acme",
        customFields: { lead_source: "Web" },
      },
    ])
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
