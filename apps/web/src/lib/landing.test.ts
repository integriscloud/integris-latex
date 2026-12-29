import type { PublicPlan } from '@integris/shared';
import { describe, expect, it } from 'vitest';
import { landingAction, safeHost, trialDaysShown, welcomeOfferShown } from './landing';

const plan = (code: string, trialDays: number | null = null) => ({ code, trialDays }) as PublicPlan;

describe('landingAction', () => {
  it('leads a signed-in person to the projects, whatever the beta', () => {
    expect(landingAction('closed', true)).toBe('myProjects');
    expect(landingAction('off', true)).toBe('myProjects');
  });

  it('asks for access in closed beta, starts for free otherwise', () => {
    expect(landingAction('closed', false)).toBe('requestAccess');
    expect(landingAction('off', false)).toBe('start');
    expect(landingAction(null, false)).toBe('start');
  });
});

describe('welcomeOfferShown', () => {
  it('announces the offer in closed beta while Standard is on sale', () => {
    expect(welcomeOfferShown('closed', [plan('FREE'), plan('STANDARD')])).toBe(true);
    expect(welcomeOfferShown('closed', [plan('FREE')])).toBe(false);
    expect(welcomeOfferShown('off', [plan('STANDARD')])).toBe(false);
    expect(welcomeOfferShown('closed', null)).toBe(false);
  });
});

describe('trialDaysShown', () => {
  it('announces the trial of the Standard plan, with its length, out of the closed beta only', () => {
    const plans = [plan('FREE'), plan('STANDARD', 14)];
    expect(trialDaysShown('off', plans)).toBe(14);
    expect(trialDaysShown('off', [plan('FREE'), plan('STANDARD', 21)])).toBe(21);
    // In closed beta the welcome offer is announced instead; unknown mode: nothing.
    expect(trialDaysShown('closed', plans)).toBeNull();
    expect(trialDaysShown(null, plans)).toBeNull();
    // No trial on the plan, or Standard not on sale.
    expect(trialDaysShown('off', [plan('STANDARD')])).toBeNull();
    expect(trialDaysShown('off', [plan('FREE')])).toBeNull();
    expect(trialDaysShown('off', null)).toBeNull();
  });
});

describe('safeHost', () => {
  it('keeps a host name and its port, refuses anything else', () => {
    expect(safeHost('Latex.IntegrisCloud.com')).toBe('latex.integriscloud.com');
    expect(safeHost('127.0.0.1:3000')).toBe('127.0.0.1:3000');
    expect(safeHost('evil.com/"><script>')).toBeNull();
    expect(safeHost(null)).toBeNull();
  });
});
