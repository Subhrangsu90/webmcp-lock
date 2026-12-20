/** What the shim does with a registration that does not match the lock. */
export type Mode = 'enforce' | 'quarantine' | 'report-only';

/** Lowercase hex SHA-256, or null when the tool was registered without that field. */
export type FieldHash = string | null;

export interface LockedTool {
  name: string;
  titleSha256: FieldHash;
  descriptionSha256: FieldHash;
  inputSchemaSha256: FieldHash;
  outputSchemaSha256: FieldHash;
  annotationsSha256: FieldHash;
  /** Other origins the tool is exposed to. Empty means same-origin only. */
  exposedTo: string[];
  /**
   * Script URL patterns allowed to register the tool. Omitted means any script that is not
   * known to come from another origin.
   */
  allowedScripts?: string[];
}

/** Contents of `webmcp.lock.json`; `schema/webmcp.lock.schema.json` is the matching JSON Schema. */
export interface Lockfile {
  version: 1;
  origin: string;
  mode: Mode;
  reportUri?: string;
  tools: LockedTool[];
}
