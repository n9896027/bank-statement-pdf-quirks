// PDF 1.4 Standard security handler, revision 2. For this public fixture only.
// Fixed file ID and identical user/owner passwords make the bytes reproducible.
import { createHash } from "node:crypto";

export const demoPassword = "statement-demo-2026";
const padding = Buffer.from("28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a", "hex");
const md5 = (...parts) => createHash("md5").update(Buffer.concat(parts)).digest();

// No dependency on the OpenSSL legacy cipher provider.
function arc4(key, input) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.from(input);
  j = 0;
  for (let n = 0; n < out.length; n++) {
    const i = (n + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] ^= s[(s[i] + s[j]) & 255];
  }
  return out;
}

export function demoSecurity() {
  const id = md5(Buffer.from("bank-statement-pdf-quirks/case-20"));
  const padded = Buffer.concat([Buffer.from(demoPassword, "ascii"), padding]).subarray(0, 32);
  const owner = arc4(md5(padded).subarray(0, 5), padded);
  const permissions = Buffer.alloc(4);
  permissions.writeInt32LE(-4);
  const key = md5(padded, owner, permissions, id).subarray(0, 5);
  const user = arc4(key, padding);
  return {
    id: id.toString("hex"),
    dictionary: `<< /Filter /Standard /V 1 /R 2 /O <${owner.toString("hex")}> /U <${user.toString("hex")}> /P -4 >>`,
    transform(objectNumber, bytes) {
      const suffix = Buffer.alloc(5); // Three object bytes and two generation bytes (zero).
      suffix.writeUIntLE(objectNumber, 0, 3);
      return arc4(md5(key, suffix).subarray(0, 10), bytes);
    }
  };
}
