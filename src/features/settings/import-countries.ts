// Countries offered for cleaning phone numbers on import. IN first (the default).
export const IMPORT_COUNTRIES = [
  { code: "IN", label: "India (+91)" },
  { code: "AE", label: "United Arab Emirates (+971)" },
  { code: "AU", label: "Australia (+61)" },
  { code: "BD", label: "Bangladesh (+880)" },
  { code: "CA", label: "Canada (+1)" },
  { code: "DE", label: "Germany (+49)" },
  { code: "FR", label: "France (+33)" },
  { code: "GB", label: "United Kingdom (+44)" },
  { code: "LK", label: "Sri Lanka (+94)" },
  { code: "MY", label: "Malaysia (+60)" },
  { code: "NP", label: "Nepal (+977)" },
  { code: "NZ", label: "New Zealand (+64)" },
  { code: "PK", label: "Pakistan (+92)" },
  { code: "QA", label: "Qatar (+974)" },
  { code: "SA", label: "Saudi Arabia (+966)" },
  { code: "SG", label: "Singapore (+65)" },
  { code: "US", label: "United States (+1)" },
] as const

export const IMPORT_COUNTRY_CODES: string[] = IMPORT_COUNTRIES.map((c) => c.code)
