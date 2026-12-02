import { describe, expect, it } from 'vitest';
import { emailView, passwordView } from './account-view';

describe('emailView', () => {
  it('shows a confirmed address with its change button, no empty field', () => {
    expect(emailView({ email: 'awa@example.com', pendingEmail: null }, false)).toEqual({
      confirmed: 'awa@example.com',
      canChange: true,
      waiting: null,
      form: false,
      canCloseForm: false,
    });
  });

  it('opens the field with « Annuler » only after « Modifier l’adresse »', () => {
    expect(emailView({ email: 'awa@example.com', pendingEmail: null }, true)).toMatchObject({
      canChange: false,
      form: true,
      canCloseForm: true,
    });
  });

  it('keeps the confirmed address while a new one waits for its link', () => {
    expect(emailView({ email: 'awa@example.com', pendingEmail: 'new@example.com' }, false)).toEqual(
      {
        confirmed: 'awa@example.com',
        canChange: false,
        waiting: 'new@example.com',
        form: false,
        canCloseForm: false,
      },
    );
  });

  it('shows the form, without « Annuler », when there is no address', () => {
    expect(emailView({ email: null, pendingEmail: null }, false)).toEqual({
      confirmed: null,
      canChange: false,
      waiting: null,
      form: true,
      canCloseForm: false,
    });
  });

  it('shows the waiting address of an account without a confirmed one', () => {
    expect(emailView({ email: null, pendingEmail: 'new@example.com' }, false)).toMatchObject({
      confirmed: null,
      waiting: 'new@example.com',
      form: false,
    });
  });
});

describe('passwordView', () => {
  it('asks for a confirmed address first', () => {
    expect(passwordView({ email: null, hasPassword: false }, false)).toMatchObject({
      needsEmail: true,
      isSet: false,
      form: false,
    });
  });

  it('shows « Mot de passe défini » once set, and the field only after « Changer »', () => {
    expect(passwordView({ email: 'awa@example.com', hasPassword: true }, false)).toEqual({
      needsEmail: false,
      isSet: true,
      form: false,
      optionalText: false,
      canCloseForm: false,
    });
    expect(passwordView({ email: 'awa@example.com', hasPassword: true }, true)).toMatchObject({
      isSet: false,
      form: true,
      canCloseForm: true,
    });
  });

  it('shows the optional form when no password is set', () => {
    expect(passwordView({ email: 'awa@example.com', hasPassword: false }, false)).toEqual({
      needsEmail: false,
      isSet: false,
      form: true,
      optionalText: true,
      canCloseForm: false,
    });
  });
});
