export const protocolVersion: string;
export const maxMessageBytes: 200;

export type Severity = 0 | 1 | 2 | 3;

export interface Gps {
  lat: number;
  lon: number;
}

export interface Conventions {
  appDesignator?: string;
  gps?: Gps;
  timestamp?: string;
  language?: string;
  callsign?: string;
  reference?: string;
  pax?: number;
  duration?: number;
}

export interface Message {
  severity: Severity;
  codes: string[];
  freetext: string;
}

export interface Claim {
  name: keyof Conventions;
  start: number;
  end: number;
  value: string | number | Gps;
}

export interface DecodeResult {
  raw: string;
  normalized: string;
  canonical: string;
  severity: Severity;
  codes: string[];
  conventions: Conventions;
  message: Message;
  remainder: string;
  claims: Claim[];
  freetext: string;
}

export interface EncodeFields {
  severity: Severity | number;
  codes: string[];
  appDesignator?: string;
  gps?: Gps;
  timestamp?: string;
  language?: string;
  callsign?: string;
  reference?: string;
  pax?: number;
  duration?: number;
  freetext?: string;
}

export type EncodeResult =
  | { ok: true; text: string; bytes: number }
  | { ok: false; error: string; text?: string; bytes?: number };

export function decode(input: string): DecodeResult | null;
export function encode(fields: EncodeFields, limit?: number): EncodeResult;
export function canonical(input: string): string | null;
export function canonicalDuration(minutes: number): string | null;
export function utf8Bytes(text: string): number;
