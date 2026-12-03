const GSM7_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM7_EXTENDED = "^{}\\[~]|€";

export type SmsEncoding = "GSM7" | "UCS2";

export interface SegmentInfo {
  encoding: SmsEncoding;
  length: number;
  segments: number;
  charsPerSegment: number;
}

function isGsm7Char(ch: string): boolean {
  return GSM7_BASIC.includes(ch) || GSM7_EXTENDED.includes(ch);
}

function isExtendedChar(ch: string): boolean {
  return GSM7_EXTENDED.includes(ch);
}

/**
 * Segment counting: 160 chars per segment for plain GSM-7 text (153 when
 * concatenated), 70 for text containing emoji or other special characters
 * (67 when concatenated). Extended GSM-7 characters count as two.
 */
export function analyzeSms(text: string): SegmentInfo {
  const chars = Array.from(text);
  const ucs2 = chars.some((ch) => !isGsm7Char(ch));
  const length = chars.reduce((n, ch) => n + (isExtendedChar(ch) ? 2 : 1), 0);

  if (ucs2) {
    return {
      encoding: "UCS2",
      length,
      charsPerSegment: length <= 70 ? 70 : 67,
      segments: length === 0 ? 0 : length <= 70 ? 1 : Math.ceil(length / 67),
    };
  }
  return {
    encoding: "GSM7",
    length,
    charsPerSegment: length <= 160 ? 160 : 153,
    segments: length === 0 ? 0 : length <= 160 ? 1 : Math.ceil(length / 153),
  };
}
