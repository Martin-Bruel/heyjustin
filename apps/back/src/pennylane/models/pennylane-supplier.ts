/** A supplier of the company in Pennylane. */
export interface PennylaneSupplier {
  id: number;
  name: string;
  vatNumber: string | null;
  /** SIREN, 9 digits */
  regNo: string | null;
}

/** What we know of a new supplier: identifiers only when printed. */
export interface NewPennylaneSupplier {
  name: string;
  vatNumber: string | null;
  regNo: string | null;
}
