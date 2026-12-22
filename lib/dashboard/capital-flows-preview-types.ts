import type { FlowMagnitudeReference } from './flow-magnitude';
import type { AggregatePoint, FundObservation, FlowInterpretation } from './sp500-etf-flows.mjs';

export type CapitalFlowAssetPreview = {
  id: 'sp500' | 'gold' | 'btc' | 'eth' | 'ewj';
  title: string;
  eyebrow: string;
  description: string;
  cutoffDate: string | null;
  points: AggregatePoint[];
  metricBasis: 'daily-sum' | 'ending-nav';
  observations?: FundObservation[];
  kind: 'estimated' | 'published';
  sources: { name: string; url: string }[];
  vehicles: string[];
  notes: string[];
  refreshMode?: 'snapshot' | 'automatic';
  operationStatus?: 'awaiting-first-receipt';
  refreshStatus?: 'current' | 'pending' | 'delayed' | 'unavailable';
  latestClosedSession?: string;
  closedSessionsBehind?: number | null;
  retrievedAt?: string;
  sourceHash?: string;
  methodology?: string;
  lastRefreshError?: string;
  interpretations?: Record<number,FlowInterpretation>;
  coverage?: {
    verification?:'fund-day-table';
    reported:number; expected:number; firstDate:string|null; sourceFirstDate:string|null;
    latestPartial:{date:string;reported:number;missing:string[];observedAt?:string}|null;
    funds:{ticker:string;flow:number|null}[]; updateNote:string;
  };
  referenceUniverses?: Record<string,string[]>;
  comparisonUniverse?: string[];
  magnitudeReferences?: {cutoff:string|null;daily:FlowMagnitudeReference;monthly:FlowMagnitudeReference};
  comparisons?: { sessions: number; current: number | null; average: number | null; samples: number; referenceStart: string | null; referenceEnd: string | null }[];
};

