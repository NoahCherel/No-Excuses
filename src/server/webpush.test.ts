import { describe, expect, it } from "vitest";
import { b64urlToBytes, bytesToB64url, encryptPayload, isValidPushEndpoint, sendPush, vapidAuthorization } from "./webpush";

/** Côté navigateur : déchiffrement aes128gcm, pour vérifier le chiffrement par aller-retour. */
const buf = (u: Uint8Array): BufferSource => new Uint8Array(u);

async function decrypt(body: Uint8Array, uaPriv: CryptoKey, uaPublic: Uint8Array, auth: Uint8Array) {
  const enc = new TextEncoder();
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", buf(asPublic), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, uaPriv, 256));
  const h = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: buf(s), info: buf(info) }, await crypto.subtle.importKey("raw", buf(ikm), "HKDF", false, ["deriveBits"]), n * 8));
  const info = new Uint8Array([...enc.encode("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await h(auth, ecdh, info, 32);
  const cek = await h(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await h(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", buf(cek), "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(nonce) }, key, buf(cipher)));
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe("Web Push", () => {
  it("chiffre un message que l'appareil sait déchiffrer", async () => {
    const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const msg = JSON.stringify({ title: "19 h 30, toujours d'actualité ?", body: "Sac prêt ou excuse prête ? Réponds maintenant." });
    const body = await encryptPayload({ endpoint: "https://push.example/x", p256dh: bytesToB64url(uaPublic), auth: bytesToB64url(auth) }, msg);
    expect(await decrypt(body, ua.privateKey, uaPublic, auth)).toBe(msg);
  });

  it("signe un jeton VAPID vérifiable avec la clé publique", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const publicKey = bytesToB64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    const h = await vapidAuthorization("https://web.push.apple.com/abc", { publicKey, privateKey: jwk.d!, subject: "mailto:moi@exemple.fr" }, Date.UTC(2026, 10, 9));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    expect(m[4]).toBe(publicKey);
    expect(JSON.parse(new TextDecoder().decode(b64urlToBytes(m[2]!)))).toMatchObject({ aud: "https://web.push.apple.com", sub: "mailto:moi@exemple.fr" });
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, buf(b64urlToBytes(m[3]!)), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  it("n'accepte que les services Web Push officiels en HTTPS et renvoie 410 sinon", async () => {
    expect(isValidPushEndpoint("https://web.push.apple.com/Qv123")).toBe(true);
    expect(isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isValidPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isValidPushEndpoint("https://db5p.notify.windows.com/w/?token=abc")).toBe(true);

    expect(isValidPushEndpoint("http://web.push.apple.com/Qv123")).toBe(false);
    expect(isValidPushEndpoint("https://web.push.apple.com:8443/Qv123")).toBe(false);
    expect(isValidPushEndpoint("https://user:pass@fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isValidPushEndpoint("https://127.0.0.1:8080/hook")).toBe(false);
    expect(isValidPushEndpoint("https://evil.example.com/web.push.apple.com")).toBe(false);
    expect(isValidPushEndpoint("not-a-url")).toBe(false);

    let called = false;
    const status = await sendPush(
      { endpoint: "https://evil.example.com/hook", p256dh: "x", auth: "y" },
      { title: "t" },
      { publicKey: "a", privateKey: "b", subject: "mailto:x@y.fr" },
      (async () => {
        called = true;
        return new Response(null, { status: 201 });
      }) as unknown as typeof fetch,
    );
    expect(status).toBe(410);
    expect(called).toBe(false);
  });
});
