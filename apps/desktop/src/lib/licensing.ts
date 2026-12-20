// Format ST1.<charge JSON en base64url>.<signature P-256 brute en base64url>.
// Seule la clé publique SPKI de l'éditeur appartient à l'application.
export const licensingEnabled = import.meta.env?.VITE_LICENSING_ENABLED === "true";

function decode(value: string) {
  if (!/^[\w-]+$/.test(value)) throw Error("Encodage invalide");
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

export async function verifyProductKey(key: string, publicKey: string): Promise<boolean> {
  try {
    const parts = key.trim().split(".");
    if (parts.length !== 3 || parts[0] !== "ST1") return false;
    const [, data, signature] = parts;
    const verifier = await crypto.subtle.importKey("spki", decode(publicKey),
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifier,
      decode(signature), new TextEncoder().encode("ST1." + data))) return false;
    const payload = JSON.parse(new TextDecoder().decode(decode(data)));
    return payload?.product === "com.soustitres.app" && typeof payload.id === "string" && !!payload.id.trim();
  } catch {
    return false;
  }
}

// Diagnostic uniquement. Aucune fonctionnalité ne dépend de ce résultat.
export async function licenseStatus(key: string) {
  if (!licensingEnabled) return "Désactivée";
  return await verifyProductKey(key, import.meta.env.VITE_LICENSE_PUBLIC_KEY ?? "")
    ? "Clé valide" : "Clé non reconnue";
}
