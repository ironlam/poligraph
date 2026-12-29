/**
 * Generates the secret of the admin second factor and the link to add it to an authenticator app.
 *
 *   npm run admin:totp
 *
 * 1. Put the printed secret in the ADMIN_TOTP_SECRET variable of the production environment
 *    (Vercel, type « Sensitive »), then redeploy.
 * 2. Add the account to the app: paste the otpauth link, or type the secret by hand
 *    (time-based, 6 digits, 30 seconds).
 * Nothing is written to disk or sent anywhere. Run it again to replace a lost or exposed secret.
 */
import { generateTotpSecret, totpProvisioningUri } from "../src/lib/totp";

const secret = generateTotpSecret();
console.log("ADMIN_TOTP_SECRET=" + secret);
console.log("");
console.log("Lien pour l'application d'authentification :");
console.log(totpProvisioningUri(secret, "admin", "Poligraph"));
