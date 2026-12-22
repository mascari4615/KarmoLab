// 옛 karmolab-passkey*.test.ts 를 옮김: 진짜 P-256 열쇠 왕복 + 크롬 가상 인증기가 만든 자료
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coseToDer, decodeCbor, relyingParty, verifyAssertion, verifyRegistration } from './passkey.ts';
import { cborMap, cborInt, cborText, clientData, makeKey } from './testing-passkey.ts';

const rp = relyingParty({});

test('CBOR 은 우리가 쓰는 것만', () => {
  const { value } = decodeCbor(cborMap([[cborText('a'), cborInt(7)]]));
  assert.equal((value as Map<string, number>).get('a'), 7);
});

test('등록과 로그인 왕복, 막아야 할 것들', () => {
  const key = makeKey();
  const register = (challenge: string, origin?: string) =>
    verifyRegistration(rp, {
      challenge,
      clientDataJSON: clientData('webauthn.create', 'c1', origin),
      attestationObject: key.attestationObject,
      label: '시험 기기',
    });
  const stored = register('c1');
  assert.equal(stored.label, '시험 기기');
  assert.equal(stored.signCount, 0);
  assert.throws(() => register('다른 도전값'), /도전값/);
  assert.throws(() => register('c1', 'https://evil.example'), /출처/);
  assert.equal(verifyAssertion(rp, { challenge: 'c2', passkey: stored, ...key.sign('c2', 5) }), 5);
  assert.throws(() => verifyAssertion(rp, { challenge: 'c2', passkey: stored, ...makeKey().sign('c2', 1) }), /서명/);
  assert.throws(() => verifyAssertion(rp, { challenge: 'c2', passkey: { ...stored, signCount: 9 }, ...key.sign('c2', 3) }), /횟수/);
});

test('ES256 아닌 키는 거절', () => {
  const cose = new Map<unknown, unknown>([[1, 2], [3, -257], [-2, Buffer.alloc(32)], [-3, Buffer.alloc(32)]]);
  assert.throws(() => coseToDer(cose), /ES256/);
});

test('진짜 브라우저가 만든 패스키', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../fixtures/passkey-chrome.json', import.meta.url), 'utf8'));
  const local = relyingParty({ KARMOLAB_RP_ID: fixture.rpId, KARMOLAB_RP_ORIGINS: fixture.origin });
  const input = { ...fixture.register, label: '검사 기기' };
  const stored = verifyRegistration(local, input);
  assert.equal(stored.id, fixture.register.id);
  const assertion = { ...fixture.assert, passkey: stored };
  assert.ok(verifyAssertion(local, assertion) >= stored.signCount);
  const raw = Buffer.from(fixture.assert.signature, 'base64url');
  raw[raw.length - 1]! ^= 0x01;
  assert.throws(() => verifyAssertion(local, { ...assertion, signature: raw.toString('base64url') }));
  // 운영 도메인 설정으로는 로컬에서 만든 것이 안 통과
  assert.throws(() => verifyRegistration(rp, input));
});
