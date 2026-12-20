import type { ToolMetadata } from '@webmcp-lock/core';

/** One successful `registerTool` call, as sent from the page. */
export interface Registration {
  name: string;
  metadata?: ToolMetadata;
  exposedTo: string[];
  /** Null when the calling script could not be identified. */
  script: string | null;
  /** Origin and URL of the document the call was made in. */
  origin: string;
  page: string;
}
