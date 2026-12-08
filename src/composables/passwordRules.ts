// Must match «Minimum password length» under Authentication in Supabase, which refuses shorter
// passwords when one is set (sign-up, reset, change). Signing in isn't checked against it:
// accounts made before the limit was raised can still have shorter passwords.
export const MIN_PASSWORD_LENGTH = 8;
