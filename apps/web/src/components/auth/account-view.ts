/** What « Mon compte » shows for the e-mail address and the password (AccountForms.tsx). */

export interface EmailView {
  /** The confirmed address, in its box with the « Confirmée » badge. */
  confirmed: string | null;
  /** « Modifier l'adresse » (a confirmed address, nothing waiting, form closed). */
  canChange: boolean;
  /** « En attente de confirmation : … » with « Renvoyer le lien » and « Annuler ». */
  waiting: string | null;
  /** The address field and « Envoyer le lien de confirmation ». */
  form: boolean;
  /** « Annuler » next to the send button: only when a confirmed address stays. */
  canCloseForm: boolean;
}

export function emailView(
  user: { email: string | null; pendingEmail: string | null },
  editing: boolean,
): EmailView {
  const form = editing || (!user.email && !user.pendingEmail);
  return {
    confirmed: user.email,
    canChange: Boolean(user.email) && !user.pendingEmail && !form,
    waiting: form ? null : user.pendingEmail,
    form,
    canCloseForm: form && Boolean(user.email),
  };
}

export interface PasswordView {
  /** « Confirmez d'abord une adresse e-mail » instead of anything else. */
  needsEmail: boolean;
  /** « Mot de passe défini » with « Changer le mot de passe ». */
  isSet: boolean;
  /** The password field (with the « Facultatif » text when none is set yet). */
  form: boolean;
  optionalText: boolean;
  canCloseForm: boolean;
}

export function passwordView(
  user: { email: string | null; hasPassword: boolean },
  editing: boolean,
): PasswordView {
  const needsEmail = !user.email;
  const form = !needsEmail && (editing || !user.hasPassword);
  return {
    needsEmail,
    isSet: !needsEmail && user.hasPassword && !form,
    form,
    optionalText: !user.hasPassword,
    canCloseForm: form && user.hasPassword,
  };
}
