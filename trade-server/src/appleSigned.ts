/**
 * Checking that a StoreKit 2 AppTransaction (the app's jwsRepresentation) really comes from Apple:
 * a JWS signed with the leaf key of a three-certificate chain in its header (x5c) that ends at
 * Apple Root CA - G3. Apple's own server library does the same; this is the minimum, with Web
 * Crypto and a tiny DER reader, so the Worker needs no packages.
 *
 * Checked: the root is Apple Root CA - G3 (pinned by fingerprint); the intermediate is signed by
 * the root and the leaf by the intermediate; both carry Apple's marker for App Store signing
 * certificates (so another Apple-issued certificate, e.g. Apple Pay's, can't be used); the JWS is
 * signed by the leaf. Returns the payload, or throws.
 */

/** SHA-256 of Apple Root CA - G3 (as in the macOS system keychain and apple.com/certificateauthority). */
export const APPLE_ROOT_G3_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';

/** Apple's certificate markers: App Store receipt signing (leaf) and its intermediate. */
const LEAF_MARKER = '060a2a864886f76364060b01'; // OID 1.2.840.113635.100.6.11.1
const INTERMEDIATE_MARKER = '060a2a864886f76364060201'; // OID 1.2.840.113635.100.6.2.1

const CURVES: Record<string, { name: string; size: number }> = {
  '2a8648ce3d030107': { name: 'P-256', size: 32 },
  '2b81040022': { name: 'P-384', size: 48 },
};
const HASHES: Record<string, string> = { '2a8648ce3d040302': 'SHA-256', '2a8648ce3d040303': 'SHA-384' };

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** One DER element: where it starts, where its value starts, and where it ends. */
interface Tlv {
  tag: number;
  start: number;
  value: number;
  end: number;
}

function tlv(b: Uint8Array, pos: number): Tlv {
  let len = b[pos + 1];
  let head = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[pos + 2 + i];
    head += n;
  }
  return { tag: b[pos], start: pos, value: pos + head, end: pos + head + len };
}

function children(b: Uint8Array, t: Tlv): Tlv[] {
  const out: Tlv[] = [];
  for (let p = t.value; p < t.end; ) {
    const c = tlv(b, p);
    out.push(c);
    p = c.end;
  }
  return out;
}

/** What a certificate's checks need: the signed part, its signature and algorithm, and its key. */
interface Cert {
  der: Uint8Array;
  tbs: Uint8Array;
  hash: string;
  signature: Uint8Array;
  spki: Uint8Array;
  curve: { name: string; size: number };
}

function parseCert(der: Uint8Array): Cert {
  const [tbs, alg, sig] = children(der, tlv(der, 0));
  const fields = children(der, tbs);
  const spki = fields[fields[0].tag === 0xa0 ? 6 : 5]; // after version, serial, algorithm, issuer, validity, subject
  const algOid = children(der, alg)[0];
  const keyAlg = children(der, children(der, spki)[0]);
  const hash = HASHES[hex(der.slice(algOid.value, algOid.end))];
  const curve = CURVES[hex(der.slice(keyAlg[1].value, keyAlg[1].end))];
  if (!hash || !curve) throw new Error('unsupported certificate');
  return { der, tbs: der.slice(tbs.start, tbs.end), hash, signature: der.slice(sig.value + 1, sig.end), spki: der.slice(spki.start, spki.end), curve };
}

/** A DER ECDSA signature (SEQUENCE of r and s) as the raw r || s Web Crypto wants. */
function rawSignature(der: Uint8Array, size: number): Uint8Array {
  const [r, s] = children(der, tlv(der, 0));
  const out = new Uint8Array(size * 2);
  for (const [i, t] of [r, s].entries()) {
    let v = der.slice(t.value, t.end);
    while (v.length > size && v[0] === 0) v = v.slice(1);
    out.set(v, i * size + size - v.length);
  }
  return out;
}

const key = (c: Cert) => crypto.subtle.importKey('spki', c.spki, { name: 'ECDSA', namedCurve: c.curve.name }, false, ['verify']);

/** Whether `cert` is signed by `issuer`. */
async function signedBy(cert: Cert, issuer: Cert) {
  return crypto.subtle.verify({ name: 'ECDSA', hash: cert.hash }, await key(issuer), rawSignature(cert.signature, issuer.curve.size), cert.tbs);
}

/** The payload of an Apple-signed JWS (see the top of the file); throws when it isn't Apple's. */
export async function verifyAppleJws<T>(jws: string, rootSha256 = APPLE_ROOT_G3_SHA256): Promise<T> {
  const [h, p, s] = jws.split('.');
  if (!h || !p || !s) throw new Error('not a JWS');
  const header = JSON.parse(new TextDecoder().decode(b64(h))) as { alg?: string; x5c?: string[] };
  if (header.alg !== 'ES256' || header.x5c?.length !== 3) throw new Error('unexpected header');
  const [leafDer, midDer, rootDer] = header.x5c.map((c) => Uint8Array.from(atob(c), (x) => x.charCodeAt(0)));
  if (hex(new Uint8Array(await crypto.subtle.digest('SHA-256', rootDer))) !== rootSha256) throw new Error('not Apple’s root');
  const [leaf, mid, root] = [leafDer, midDer, rootDer].map(parseCert);
  if (!hex(midDer).includes(INTERMEDIATE_MARKER) || !hex(leafDer).includes(LEAF_MARKER)) throw new Error('not an App Store certificate');
  if (!(await signedBy(mid, root)) || !(await signedBy(leaf, mid))) throw new Error('broken chain');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await key(leaf), b64(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error('bad signature');
  return JSON.parse(new TextDecoder().decode(b64(p))) as T;
}
