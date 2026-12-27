import { describe, expect, it } from 'vitest';
import { formatShortDate, formatThb, statusThaiLabel, statusTextStyle } from './format';

describe('format utilities', () => {
  it('formats THB currency with two decimal places', () => {
    expect(formatThb(38500)).toBe('38,500.00');
    expect(formatThb(0)).toBe('0.00');
    expect(formatThb(5601.75)).toBe('5,601.75');
  });

  it('handles empty or invalid dates gracefully', () => {
    expect(formatShortDate('')).toBe('-');
    expect(formatShortDate('not-a-date')).toBe('not-a-date');
  });

  it('returns expected status text styles', () => {
    expect(statusTextStyle('APPROVED')).toContain('text-emerald-700');
    expect(statusTextStyle('PENDING_APPROVAL')).toContain('text-amber-700');
    expect(statusTextStyle('REJECTED')).toContain('text-red-700');
    expect(statusTextStyle('UNKNOWN_STATUS')).toContain('text-slate-700');
  });

  it('maps status codes to Thai labels with fallback', () => {
    expect(statusThaiLabel('WON')).toBe('ปิดการขาย');
    expect(statusThaiLabel('PENDING_APPROVAL')).toBe('รออนุมัติ (Admin)');
    expect(statusThaiLabel('CUSTOM_CODE')).toBe('CUSTOM_CODE');
  });
});
