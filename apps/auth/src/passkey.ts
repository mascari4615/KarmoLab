/**
 * 패스키 (WebAuthn) 검증. 봇의 karmolab-passkey.ts 를 옮김.
 * 라이브러리 없이: ES256 서명 검증 하나와 CBOR 의 일부 (지도, 배열, 바이트열, 글자, 정수) 만 쓰임
 *
 * 확인하는 것: type, challenge (방금 낸 것, 한 번), origin, rpIdHash, 서명, signCount 가 뒤로 안 감
 */
import crypto from 'node:crypto';

export interface RelyingParty {
  id: string;
  name: string;
  origins: ReadonlySet<string>;
}

/** 패스키는 rpId 에 묶임. 바꾸면 이미 만든 패스키가 안 열림. 로컬 확인은 KARMOLAB_RP_ID=localhost */
export function relyingParty(env: NodeJS.ProcessEnv = process.env): RelyingParty {
  return {
    id: env.KARMOLAB_RP_ID?.trim() || 'blog.mascari4615.com',
    name: 'KarmoLab',
    origins: new Set([
      ...(env.KARMOLAB_RP_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? []),
      'https://blog.mascari4615.com',
      'http://127.0.0.1:8813',
      'http://localhost:8813',
    ]),
  };
}

export const CHALLENGE_TTL_MS = 3 * 60 * 1000;

export interface StoredPasskey {
  /** 브라우저가 준 자격증명 id (base64url) */
  id: string;
  /** DER SubjectPublicKeyInfo (base64) */
  publicKey: string;
  signCount: number;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface CborCursor {
  buf: Buffer;
  at: number;
}

function readHead(c: CborCursor): { major: number; value: number } {
  const first = c.buf[c.at]!;
  c.at += 1;
  const major = first >> 5;
  const small = first & 0x1f;
  if (small < 24) return { major, value: small };
  if (small === 24) {
    const value = c.buf[c.at]!;
    c.at += 1;
    return { major, value };
  }
  if (small === 25) {
    const value = c.buf.readUInt16BE(c.at);
    c.at += 2;
    return { major, value };
  }
  if (small === 26) {
    const value = c.buf.readUInt32BE(c.at);
    c.at += 4;
    return { major, value };
  }
  throw new Error('CBOR: 우리가 안 쓰는 길이 형식');
}

function readValue(c: CborCursor): unknown {
  const { major, value } = readHead(c);
  switch (major) {
    case 0:
      return value;
    case 1:
      return -1 - value;
    case 2: {
      const out = c.buf.subarray(c.at, c.at + value);
      c.at += value;
      return out;
    }
    case 3: {
      const out = c.buf.subarray(c.at, c.at + value).toString('utf8');
      c.at += value;
      return out;
    }
    case 4: {
      const arr: unknown[] = [];
      for (let i = 0; i < value; i += 1) arr.push(readValue(c));
      return arr;
    }
    case 5: {
      const map = new Map<unknown, unknown>();
      for (let i = 0; i < value; i += 1) {
        const key = readValue(c);
        map.set(key, readValue(c));
      }
      return map;
    }
    default:
      throw new Error(`CBOR: 모르는 형식 ${major}`);
  }
}

export function decodeCbor(buf: Buffer): { value: unknown; rest: number } {
  const cursor: CborCursor = { buf, at: 0 };
  const value = readValue(cursor);
  return { value, rest: buf.length - cursor.at };
}

/** COSE (EC2/P-256, ES256 만) 를 DER SubjectPublicKeyInfo 로 */
export function coseToDer(cose: Map<unknown, unknown>): Buffer {
  if (cose.get(1) !== 2) throw new Error('패스키: EC2 키만 받는다');
  if (cose.get(3) !== -7) throw new Error('패스키: ES256 만 받는다');
  const x = cose.get(-2) as Buffer;
  const y = cose.get(-3) as Buffer;
  if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) {
    throw new Error('패스키: 좌표가 이상하다');
  }
  const prefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  return Buffer.concat([prefix, Buffer.from([0x04]), x, y]);
}

interface AuthData {
  rpIdHash: Buffer;
  flags: number;
  signCount: number;
  credentialId: Buffer | null;
  publicKeyDer: Buffer | null;
}

function parseAuthData(buf: Buffer): AuthData {
  if (buf.length < 37) throw new Error('패스키: authData 가 너무 짧다');
  const rpIdHash = buf.subarray(0, 32);
  const flags = buf[32]!;
  const signCount = buf.readUInt32BE(33);
  if ((flags & 0x40) === 0) return { rpIdHash, flags, signCount, credentialId: null, publicKeyDer: null };
  // AAGUID(16) 다음에 자격증명 id 길이(2)
  const idLen = buf.readUInt16BE(53);
  const credentialId = buf.subarray(55, 55 + idLen);
  const { value } = decodeCbor(buf.subarray(55 + idLen));
  return { rpIdHash, flags, signCount, credentialId, publicKeyDer: coseToDer(value as Map<unknown, unknown>) };
}

const b64urlToBuf = (value: string): Buffer => Buffer.from(String(value), 'base64url');
export const bufToB64url = (buf: Buffer): string => buf.toString('base64url');

function checkClientData(rp: RelyingParty, clientDataJSON: string, expected: { type: string; challenge: string }): void {
  const data = JSON.parse(b64urlToBuf(clientDataJSON).toString('utf8')) as { type?: string; challenge?: string; origin?: string };
  if (data.type !== expected.type) throw new Error('패스키: 단계가 다르다');
  if (data.challenge !== expected.challenge) throw new Error('패스키: 도전값이 다르다');
  if (!data.origin || !rp.origins.has(data.origin)) throw new Error('패스키: 모르는 출처');
}

function checkRpIdHash(rp: RelyingParty, authData: AuthData): void {
  if (!authData.rpIdHash.equals(crypto.createHash('sha256').update(rp.id).digest())) throw new Error('패스키: 다른 도메인의 것');
  // 사용자가 실제로 기기를 만졌나 (UP)
  if ((authData.flags & 0x01) === 0) throw new Error('패스키: 사람 확인이 없다');
}

export function verifyRegistration(
  rp: RelyingParty,
  input: { challenge: string; clientDataJSON: string; attestationObject: string; label: string; now?: Date },
): StoredPasskey {
  checkClientData(rp, input.clientDataJSON, { type: 'webauthn.create', challenge: input.challenge });
  const { value } = decodeCbor(b64urlToBuf(input.attestationObject));
  const authData = parseAuthData((value as Map<string, unknown>).get('authData') as Buffer);
  checkRpIdHash(rp, authData);
  if (!authData.credentialId || !authData.publicKeyDer) throw new Error('패스키: 키가 안 들어 있다');
  return {
    id: bufToB64url(authData.credentialId),
    publicKey: authData.publicKeyDer.toString('base64'),
    signCount: authData.signCount,
    label: String(input.label || '패스키').slice(0, 24),
    createdAt: (input.now ?? new Date()).toISOString(),
    lastUsedAt: null,
  };
}

/** 로그인. 돌려주는 값은 저장할 새 사용 횟수 */
export function verifyAssertion(
  rp: RelyingParty,
  input: { challenge: string; clientDataJSON: string; authenticatorData: string; signature: string; passkey: StoredPasskey },
): number {
  checkClientData(rp, input.clientDataJSON, { type: 'webauthn.get', challenge: input.challenge });
  const authDataBuf = b64urlToBuf(input.authenticatorData);
  const authData = parseAuthData(authDataBuf);
  checkRpIdHash(rp, authData);

  const clientHash = crypto.createHash('sha256').update(b64urlToBuf(input.clientDataJSON)).digest();
  const key = crypto.createPublicKey({ key: Buffer.from(input.passkey.publicKey, 'base64'), format: 'der', type: 'spki' });
  if (!crypto.verify('sha256', Buffer.concat([authDataBuf, clientHash]), key, b64urlToBuf(input.signature))) {
    throw new Error('패스키: 서명이 안 맞는다');
  }
  // 횟수가 뒤로 가면 복제 신호. 둘 다 0 (안 세는 기기) 만 통과
  if ((authData.signCount !== 0 || input.passkey.signCount !== 0) && authData.signCount <= input.passkey.signCount) {
    throw new Error('패스키: 사용 횟수가 뒤로 갔다');
  }
  return authData.signCount;
}
