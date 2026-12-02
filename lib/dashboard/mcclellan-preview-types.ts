export type McClellanPreviewPoint = {
  date: string;
  advances: number;
  declines: number;
  oscillator: number;
  summation: number;
};

export type McClellanPreviewData = {
  publicationHash?: string;
  points: McClellanPreviewPoint[];
  declaredTotal: number;
  cutoffDate: string;
  sourceGeneratedAt: string;
  sourceRetrievedAt?: string | null;
  sourceCommit: string;
  sourceBlob: string;
  sourceRows: number;
  closedCandidates: number;
  excludedDates: string[];
  stale: boolean;
  retained?: boolean;
};

