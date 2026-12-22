// 시험 전용. 진짜 브라우저가 보내는 모양의 패스키 자료를 진짜 P-256 열쇠로 만듦
import crypto from 'node:crypto';

const b64 = (buf: Buffer) => buf.toString('base64url');
const u16 = (n: number) => Buffer.from([n >> 8, n & 0xff]);

function cborBytes(buf: Buffer): Buffer {
  if (buf.length < 24) return Buffer.concat([Buffer.from([0x40 + buf.length]), buf]);
  if (buf.length < 256) return Buffer.concat([Buffer.from([0x58, buf.length]), buf]);
  return Buffer.concat([Buffer.from([0x59]), u16(buf.length), buf]);
}
export const cborInt = (n: number): Buffer => Buffer.from([n >= 0 ? n : 0x20 + (-1 - n)]);
export const cborText = (s: string): Buffer => Buffer.concat([Buffer.from([0x60 + Buffer.byteLength(s)]), Buffer.from(s)]);
export const cborMap = (pairs: [Buffer, Buffer][]): Buffer => Buffer.concat([Buffer.from([0xa0 + pairs.length]), ...pairs.flat()]);

export const clientData = (type: string, challenge: string, origin = 'https://blog.mascari4615.com'): string =>
  b64(Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })));

export function makeKey(rpId = 'blog.mascari4615.com') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const point = (publicKey.export({ format: 'der', type: 'spki' }) as Buffer).subarray(-65);
  const cose = cborMap([
    [cborInt(1), cborInt(2)],
    [cborInt(3), cborInt(-7)],
    [cborInt(-1), cborInt(1)],
    [cborInt(-2), cborBytes(point.subarray(1, 33))],
    [cborInt(-3), cborBytes(point.subarray(33, 65))],
  ]);
  const credentialId = crypto.randomBytes(16);
  const rpIdHash = crypto.createHash('sha256').update(rpId).digest();
  const counter = (n: number) => {
    const out = Buffer.alloc(4);
    out.writeUInt32BE(n);
    return out;
  };
  const authData = Buffer.concat([rpIdHash, Buffer.from([0x41]), counter(0), Buffer.alloc(16), u16(16), credentialId, cose]);
  const attestationObject = b64(
    cborMap([
      [cborText('fmt'), cborText('none')],
      [cborText('attStmt'), Buffer.from([0xa0])],
      [cborText('authData'), cborBytes(authData)],
    ]),
  );
  return {
    id: b64(credentialId),
    attestationObject,
    sign(challenge: string, signCount: number) {
      const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x01]), counter(signCount)]);
      const clientDataJSON = clientData('webauthn.get', challenge);
      const hash = crypto.createHash('sha256').update(Buffer.from(clientDataJSON, 'base64url')).digest();
      const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, hash]), privateKey);
      return { clientDataJSON, authenticatorData: b64(authenticatorData), signature: b64(signature) };
    },
  };
}
